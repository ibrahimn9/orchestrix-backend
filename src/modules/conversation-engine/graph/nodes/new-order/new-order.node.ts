import { AIMessage, SystemMessage, ToolMessage } from '@langchain/core/messages';
import { getHumanizationBlock, getSafetyBlock } from '../shared/guardrails';
import { ConversationState, ConversationPhase, CartItem } from '../../state';
import { ConversationContext } from '../../context';
import { buildNewOrderPrompt } from './new-order.prompt';
import { createFinishOrderingTool } from './new-order.tools';
import { safeTruncateMessages } from '../shared/utils';
import {
  createSearchProductsTool,
  createGetProductDetailsTool,
  createAddToCartTool,
  createRemoveFromCartTool,
  createModifyCartItemTool,
  CartToolDeps
} from '../../../tools/cart-tools';

export async function newOrderNode(
  state: typeof ConversationState.State,
  config: any
) {
  const { llm, store, agent, productsService, debugLog } = config.configurable;
  
  debugLog?.(`Entering newOrderNode`, { incomingCartLength: state.cart?.length || 0, incomingCart: state.cart?.map(i => ({ prod: i.productId, qty: i.quantity })) });

  // We need to re-fetch products to ensure fresh data if needed, 
  // but we can use catalogForPrompt from state if it exists.
  const products = await productsService.findAll(store.owner, config.configurable.storeId);

  const cart: CartItem[] = [...state.cart];
  const deps: CartToolDeps = {
    cart,
    products,
    refKeyMap: state.refKeyMap,
    onSearch: (productIds: string[]) => {
      debugLog?.(`newOrderNode: tracking search for products`, { productIds });
      productIds.forEach(id => productsService.incrementAskAbout(id));
    }
  };

  const tools = [
    createSearchProductsTool(deps),
    createGetProductDetailsTool(deps),
    createAddToCartTool(deps),
    createRemoveFromCartTool(deps),
    createModifyCartItemTool(deps),
    createFinishOrderingTool()
  ];

  if (config.configurable.isImageSearch) {
    const imageQuery = config.configurable.imageQuery || state.messages[state.messages.length - 1].content as string;
    // Extract the customer's actual text (strip the [Image description: ...] tag)
    const rawMessage = typeof state.messages[state.messages.length - 1].content === 'string' 
      ? state.messages[state.messages.length - 1].content as string 
      : '';
    const customerText = rawMessage.replace(/\n?\[Image description:.*\]$/s, '').trim();
    
    debugLog?.(`newOrderNode: performing direct image search for "${imageQuery}"`);
    debugLog?.(`newOrderNode: customer's original text: "${customerText}"`);
    const searchTool = tools.find(t => t.name === 'search_products');
    
    if (searchTool) {
      const results = await (searchTool as any).invoke({ query: imageQuery });
      
      // Extract IMAGES: lines before LLM sees it
      const extractedImageLines: string[] = [];
      const cleanResults = results.split('\n').filter((line: string) => {
        if (line.startsWith('IMAGES:')) {
          extractedImageLines.push(line);
          return false;
        }
        return true;
      }).join('\n');

      const humanizationPrompt = `### ROLE
You are a sales assistant for ${store.name}.

### CRITICAL: LANGUAGE MIRRORING
The customer just said: "${customerText || 'Is this product available?'}"
You MUST respond in the EXACT same language as the customer (e.g., if they spoke English, you respond in English). 
Do NOT use French if the customer spoke English. Do NOT use English if the customer spoke French.

### CONTEXT
A customer sent a photo of a product. Our system matched it to these items in our catalog:
${cleanResults}

### INSTRUCTIONS
1. Confirm availability: Since these items were found in our catalog, they ARE available.
2. Present the matches: List the product names and prices.
3. Call to action: Ask if they want to add them to their cart or need more details.
4. Tone: Natural, helpful, and concise (max 3 sentences).
5. References: NEVER show internal codes like p1, p2.
${getHumanizationBlock(config.configurable.promptOverrides?.['shared:humanization'])}
${getSafetyBlock(config.configurable.promptOverrides?.['shared:safety'])}`;
      
      debugLog?.(`newOrderNode: humanizing search results...`);
      const response = await llm.invoke([new SystemMessage(humanizationPrompt)]);
      let responseText = typeof response.content === 'string' ? response.content : '';

      // Re-append extracted image lines (with deduplication against recent history)
      if (extractedImageLines.length > 0) {
        const recentHistoryText = state.messages
          .slice(-5)
          .map(m => typeof m.content === 'string' ? m.content : '')
          .join('\n');

        const uniqueImages = [...new Set(extractedImageLines)].filter(line => {
          return !recentHistoryText.includes(line);
        });

        if (uniqueImages.length > 0) {
          responseText = responseText + '\n' + uniqueImages.join('\n');
        }
      }

      return {
        currentPhase: ConversationPhase.NEW_ORDER,
        responseText,
        messages: [new AIMessage(responseText)],
        cart: deps.cart,
      };
    }
  }

  const boundLlm = (llm as any).bindTools(tools);
  const prompt = buildNewOrderPrompt(
    store.name, 
    state.catalogForPrompt || '', 
    agent.language, 
    state.transitionContext,
    config.configurable.promptOverrides?.['new_order'],
    config.configurable.promptOverrides?.['shared:humanization'],
    config.configurable.promptOverrides?.['shared:safety']
  );

  // Truncate message history safely to reduce token usage
  const recentMessages = safeTruncateMessages(state.messages, 8);
  
  let currentMessages = [new SystemMessage(prompt), ...recentMessages];
  
  debugLog?.(`newOrderNode: invoking LLM with ${tools.length} tools, ${recentMessages.length} recent messages`);
  let response: any;
  try {
    response = await boundLlm.invoke(currentMessages);
  } catch (error: any) {
    debugLog?.(`newOrderNode: LLM invocation failed`, { error: error.message });
    throw error;
  }
  
  debugLog?.(`newOrderNode: LLM response received`, { hasToolCalls: !!response.tool_calls, toolCallCount: response.tool_calls?.length || 0 });

  const allGeneratedMessages = [response];
  let nextPhase = ConversationPhase.NEW_ORDER;
  let transitionCtx = state.transitionContext;
  const extractedImageLines: string[] = [];

  let loopCount = 0;
  while (response.tool_calls && response.tool_calls.length > 0 && loopCount < 5) {
    loopCount++;
    debugLog?.(`newOrderNode: tool loop iteration ${loopCount}, tool calls: ${response.tool_calls.length}`);
    const finishCall = response.tool_calls.find((tc: any) => tc.name === 'finish_ordering');

    for (const tc of response.tool_calls) {
      debugLog?.(`newOrderNode: executing tool ${tc.name}`, { args: tc.args });
      if (tc.name === 'finish_ordering') {
        allGeneratedMessages.push(new ToolMessage({
          tool_call_id: tc.id,
          name: tc.name,
          content: 'Order finalized.'
        }));
        nextPhase = ConversationPhase.CUSTOMER_DETAILS;
        transitionCtx = 'Order items finalized. Now collect customer details.';
      } else {
        const tool = tools.find(t => t.name === tc.name);
        if (tool) {
          try {
            debugLog?.(`newOrderNode: invoking tool ${tc.name}...`);
            const result = await (tool as any).invoke(tc.args);
            const resultStr = typeof result === 'string' ? result : JSON.stringify(result);
            
            // Extract IMAGES: lines before LLM sees it
            const cleanResult = resultStr.split('\n').filter((line: string) => {
              if (line.startsWith('IMAGES:')) {
                extractedImageLines.push(line);
                return false;
              }
              return true;
            }).join('\n');

            debugLog?.(`newOrderNode: tool ${tc.name} completed`, { resultLength: cleanResult.length, cartAfterTool: deps.cart.length, cartItems: deps.cart.map(i => ({ prod: i.productId, qty: i.quantity })) });
            allGeneratedMessages.push(new ToolMessage({
              tool_call_id: tc.id,
              name: tc.name,
              content: cleanResult
            }));
          } catch (error: any) {
            debugLog?.(`newOrderNode: tool ${tc.name} failed`, { error: error.message });
            allGeneratedMessages.push(new ToolMessage({
              tool_call_id: tc.id,
              name: tc.name,
              content: `Error executing tool: ${error.message}`
            }));
          }
        } else {
          debugLog?.(`newOrderNode: tool ${tc.name} not found in tools array`);
        }
      }
    }

    if (finishCall) {
      debugLog?.(`newOrderNode finishing via finish_ordering`, { nextPhase, returnCartLength: deps.cart.length, returnCart: deps.cart.map(i => ({ prod: i.productId, qty: i.quantity })) });
      return {
        currentPhase: nextPhase,
        transitionContext: transitionCtx,
        messages: allGeneratedMessages,
        cart: deps.cart,
        responseText: '',
      };
    }

    // Re-invoke LLM to get a text response or another tool call
    debugLog?.(`newOrderNode: re-invoking LLM for next iteration...`);
    try {
      response = await boundLlm.invoke([new SystemMessage(prompt), ...recentMessages, ...allGeneratedMessages]);
      debugLog?.(`newOrderNode: LLM re-invocation completed`, { hasToolCalls: !!response.tool_calls, toolCallCount: response.tool_calls?.length || 0 });
      allGeneratedMessages.push(response);
    } catch (error: any) {
      debugLog?.(`newOrderNode: LLM re-invocation failed`, { error: error.message });
      throw error;
    }
  }
  
  debugLog?.(`newOrderNode: exited tool loop after ${loopCount} iterations`);

  // Extract responseText, removing any XML function call syntax
  let responseText = typeof response.content === 'string' ? response.content : '';
  
  // Remove XML function call markers that might be embedded in the response
  // (e.g., "<function=search_products>{...}</function>")
  responseText = responseText.replace(/<function=[^>]*>[\s\S]*?<\/function>/g, '').trim();
  
  // Re-append extracted image lines (with deduplication against recent history)
  if (extractedImageLines.length > 0) {
    const recentHistoryText = state.messages
      .slice(-5)
      .map(m => typeof m.content === 'string' ? m.content : '')
      .join('\n');

    const uniqueImages = [...new Set(extractedImageLines)].filter(line => {
      // Only include the image if it hasn't been sent in the very recent history
      return !recentHistoryText.includes(line);
    });

    if (uniqueImages.length > 0) {
      responseText = responseText + '\n' + uniqueImages.join('\n');
    }
  }

  debugLog?.(`newOrderNode finishing`, { responseText, nextPhase, returnCartLength: deps.cart.length, returnCart: deps.cart.map(i => ({ prod: i.productId, qty: i.quantity })) });
  
  return {
    currentPhase: nextPhase,
    transitionContext: transitionCtx,
    responseText,
    messages: allGeneratedMessages,
    cart: deps.cart,
  };
}
