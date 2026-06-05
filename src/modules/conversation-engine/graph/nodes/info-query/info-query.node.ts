import { AIMessage, SystemMessage, ToolMessage } from '@langchain/core/messages';
import { ConversationState, ConversationPhase, CartItem } from '../../state';
import { ConversationContext } from '../../context';
import { buildInfoQueryPrompt } from './info-query.prompt';
import { safeTruncateMessages } from '../shared/utils';
import {
  createSearchProductsTool,
  createGetProductDetailsTool,
  CartToolDeps
} from '../../../tools/cart-tools';

export async function infoQueryNode(
  state: typeof ConversationState.State,
  config: any
) {
  const { llm, store, agent, productsService, debugLog } = config.configurable;
  
  debugLog?.(`Entering infoQueryNode`);

  const products = await productsService.findAll(store.owner, config.configurable.storeId);
  const deps: CartToolDeps = {
    cart: [...state.cart],
    products,
    refKeyMap: state.refKeyMap,
    onSearch: (productIds: string[]) => {
      debugLog?.(`infoQueryNode: tracking search for products`, { productIds });
      productIds.forEach(id => productsService.incrementAskAbout(id));
    }
  };

  const tools = [
    createSearchProductsTool(deps),
    createGetProductDetailsTool(deps)
  ];
  const boundLlm = (llm as any).bindTools(tools);

  const prompt = buildInfoQueryPrompt(
    store.name,
    store.location,
    store.workingTime,
    state.catalogForPrompt || 'No products available.',
    agent.language,
    config.configurable.promptOverrides?.['info_query'],
    config.configurable.promptOverrides?.['shared:humanization'],
    config.configurable.promptOverrides?.['shared:safety']
  );
  
  // Truncate message history to last 8 messages to reduce token usage
  // Truncate message history safely
  const recentMessages = safeTruncateMessages(state.messages, 8);
  let currentMessages = [new SystemMessage(prompt), ...recentMessages];
  
  debugLog?.(`infoQueryNode: invoking LLM with ${tools.length} tools, ${recentMessages.length} recent messages`);
  let response: any;
  try {
    response = await boundLlm.invoke(currentMessages);
  } catch (error: any) {
    debugLog?.(`infoQueryNode: LLM invocation failed`, { error: error.message });
    throw error;
  }
  
  debugLog?.(`infoQueryNode: LLM response received`, { hasToolCalls: !!response.tool_calls, toolCallCount: response.tool_calls?.length || 0 });
  
  const allGeneratedMessages = [response];
  let loopCount = 0;
  const extractedImageLines: string[] = [];

  while (response.tool_calls && response.tool_calls.length > 0 && loopCount < 3) {
    loopCount++;
    debugLog?.(`infoQueryNode: tool loop iteration ${loopCount}`);
    for (const tc of response.tool_calls) {
      debugLog?.(`infoQueryNode: executing tool ${tc.name}`, { args: tc.args });
      const tool = tools.find(t => t.name === tc.name);
      if (tool) {
        try {
          debugLog?.(`infoQueryNode: invoking tool ${tc.name}...`);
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

          debugLog?.(`infoQueryNode: tool ${tc.name} completed`);
          allGeneratedMessages.push(new ToolMessage({
            tool_call_id: tc.id,
            name: tc.name,
            content: cleanResult
          }));
        } catch (error: any) {
          debugLog?.(`infoQueryNode: tool ${tc.name} failed`, { error: error.message });
          allGeneratedMessages.push(new ToolMessage({
            tool_call_id: tc.id,
            name: tc.name,
            content: `Error: ${error.message}`
          }));
        }
      } else {
        debugLog?.(`infoQueryNode: tool ${tc.name} not found`);
      }
    }
    debugLog?.(`infoQueryNode: re-invoking LLM...`);
    try {
      response = await boundLlm.invoke([new SystemMessage(prompt), ...recentMessages, ...allGeneratedMessages]);
      debugLog?.(`infoQueryNode: LLM re-invocation completed`);
      allGeneratedMessages.push(response);
    } catch (error: any) {
      debugLog?.(`infoQueryNode: LLM re-invocation failed`, { error: error.message });
      throw error;
    }
  }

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

  debugLog?.(`infoQueryNode finishing`, { responseText });
  
  return {
    currentPhase: ConversationPhase.INTENT_ROUTING,
    responseText,
    messages: allGeneratedMessages,
  };
}
