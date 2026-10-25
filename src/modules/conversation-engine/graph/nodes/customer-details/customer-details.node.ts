import { isValidAlgerianPhone } from '../../../../../utils/phone.utils';
import { AIMessage, SystemMessage, ToolMessage } from '@langchain/core/messages';
import { ConversationState, ConversationPhase } from '../../state';
import { ConversationContext } from '../../context';
import { buildCustomerDetailsPrompt } from './customer-details.prompt';
import { createCustomerTools } from './customer-details.tools';
import { safeTruncateMessages } from '../shared/utils';
import {
  createSearchProductsTool,
  createGetProductDetailsTool,
  createAddToCartTool,
  createRemoveFromCartTool,
  createModifyCartItemTool,
  CartToolDeps
} from '../../../tools/cart-tools';

export async function customerDetailsNode(
  state: typeof ConversationState.State,
  config: any
) {
  const { llm, store, agent, customersService, productsService, shopifyService, debugLog } = config.configurable;
  
  debugLog?.(`Entering customerDetailsNode`, { incomingCartLength: state.cart?.length || 0, incomingCart: state.cart?.map(i => ({ prod: i.productId, qty: i.quantity })) });

  // AUTO-TRANSITION: If customer details are already collected, skip directly to delivery
  if (state.customerId && state.customerName && state.customerPhone) {
    debugLog?.(`customerDetailsNode: Customer already identified (${state.customerName}), auto-transitioning to DELIVERY_SELECTION`);
    return {
      currentPhase: ConversationPhase.DELIVERY_SELECTION,
      transitionContext: `Customer ${state.customerName} already identified. Now ask for wilaya and delivery details.`,
      messages: [],
      customerId: state.customerId,
      customerName: state.customerName,
      customerPhone: state.customerPhone,
      isReturningCustomer: state.isReturningCustomer,
      cart: state.cart,
    };
  }

  const products = await productsService.findCatalog(config.configurable.storeId);
  const cart: any[] = [...state.cart];
  const cartDeps: CartToolDeps = {
    cart,
    products,
    refKeyMap: state.refKeyMap,
  };

  const customerTools = createCustomerTools();
  const cartTools = [
    createSearchProductsTool(cartDeps),
    createGetProductDetailsTool(cartDeps),
    createAddToCartTool(cartDeps),
    createRemoveFromCartTool(cartDeps),
    createModifyCartItemTool(cartDeps),
  ];

  const tools = [...customerTools, ...cartTools];
  const boundLlm = (llm as any).bindTools(tools);
  const prompt = buildCustomerDetailsPrompt(
    store.name, 
    agent.language, 
    state.transitionContext,
    config.configurable.promptOverrides?.['customer_details'],
    config.configurable.promptOverrides?.['shared:humanization'],
    config.configurable.promptOverrides?.['shared:safety']
  );

  // Truncate message history safely to reduce token usage
  const recentMessages = safeTruncateMessages(state.messages, 8);
  let currentMessages = [new SystemMessage(prompt), ...recentMessages];

  debugLog?.(`customerDetailsNode: invoking LLM with ${recentMessages.length} recent messages...`);
  let response: any;
  try {
    response = await boundLlm.invoke(currentMessages);
  } catch (error: any) {
    debugLog?.(`customerDetailsNode: LLM invocation failed`, { error: error.message });
    throw error;
  }

  debugLog?.(`customerDetailsNode: LLM response received`, { hasToolCalls: !!response.tool_calls });

  const allGeneratedMessages = [response];
  let nextPhase = ConversationPhase.CUSTOMER_DETAILS;
  let transitionCtx = state.transitionContext;
  let customerId = state.customerId;
  let customerName = state.customerName;
  let customerPhone = state.customerPhone;
  let isReturningCustomer = state.isReturningCustomer;

  if (response.tool_calls && response.tool_calls.length > 0) {
    for (const tc of response.tool_calls) {
      debugLog?.(`customerDetailsNode tool call: ${tc.name}`, { args: tc.args });
      if (tc.name === 'lookup_customer' || tc.name === 'register_customer') {
        const { phone, name } = tc.args as { phone: string; name?: string };

        // CRITICAL: must be a real Algerian number (couriers call it), not a placeholder
        const isNumeric = /^[0-9+ ]+$/.test(phone) && isValidAlgerianPhone(phone);

        if (!isNumeric) {
          debugLog?.(`customerDetailsNode: Invalid phone number blocked`, { phone });
          allGeneratedMessages.push(new ToolMessage({
            tool_call_id: tc.id,
            name: tc.name,
            content: `Error: "${phone}" is not a valid Algerian phone number (mobiles look like 0555 12 34 56). You MUST ask the user for their actual phone number before calling this tool. DO NOT use placeholders.`
          }));
          continue;
        }

        let customer = await customersService.findOneByPhone(phone, config.configurable.storeId);
        let isReturning = !!customer;

        if (customer) {
          debugLog?.(`customerDetailsNode: Found existing customer`, { id: customer.id });
          // If customer exists but name is different, update it
          if (name && customer.name !== name) {
            customer = await customersService.update(customer.id, { name }, store.owner);
          }
        } else if (name) {
          debugLog?.(`customerDetailsNode: Creating new customer`, { name, phone });
          // Register new
          customer = await customersService.create({
            name,
            phone,
            storeId: config.configurable.storeId
          }, store.owner);
        }

        if (customer) {
          customerId = customer.id;
          customerName = customer.name;
          customerPhone = customer.phone;
          isReturningCustomer = isReturning;

          // Push to Shopify if integrated
          if (store.shopifyConnected && store.shopifyDomain) {
            shopifyService.refreshTokenIfNeeded(store).then((freshToken: string) => {
              return shopifyService.pushCustomerToShopify(
                store.shopifyDomain,
                freshToken,
                customer
              );
            }).then((shopifyId: string) => {
              if (shopifyId) {
                customersService.updateFromShopify(customer.id, { shopifyCustomerId: shopifyId });
                debugLog?.(`Customer pushed to Shopify: ${shopifyId}`);
              }
            }).catch((err: any) => {
              debugLog?.(`Failed to push customer to Shopify: ${err.message}`);
            });
          }

          allGeneratedMessages.push(new ToolMessage({
            tool_call_id: tc.id,
            name: tc.name,
            content: `Customer ${customer.name} identified/saved.`
          }));

          nextPhase = ConversationPhase.DELIVERY_SELECTION;
          transitionCtx = `Customer identified. Now ask for wilaya and delivery details.`;
          debugLog?.(`Transitioning to DELIVERY_SELECTION`, { customerId });
          
          // CRITICAL: Add dummy responses for any remaining tool calls so OpenAI
          // doesn't complain about missing tool_call_id responses, then break.
          const remainingCalls = response.tool_calls.filter((t: any) => t.id !== tc.id && !allGeneratedMessages.some((m: any) => m.tool_call_id === t.id));
          for (const remaining of remainingCalls) {
            allGeneratedMessages.push(new ToolMessage({
              tool_call_id: remaining.id,
              name: remaining.name,
              content: `Skipped: customer registration already completed, proceeding to delivery.`
            }));
          }
          break;
        } else {
          allGeneratedMessages.push(new ToolMessage({
            tool_call_id: tc.id,
            name: tc.name,
            content: `Failed to identify customer. Need both name and phone.`
          }));
        }
      } else {
        // Handle Cart Tools
        const tool = cartTools.find(t => t.name === tc.name);
        if (tool) {
          try {
            const result = await (tool as any).invoke(tc.args);
            allGeneratedMessages.push(new ToolMessage({
              tool_call_id: tc.id,
              name: tc.name,
              content: typeof result === 'string' ? result : JSON.stringify(result)
            }));
            
            // If cart was modified, we MUST transition back to NEW_ORDER
            nextPhase = ConversationPhase.NEW_ORDER;
            transitionCtx = `Customer decided to modify their cart. Current items: ${cart.length}. Return to ordering to finalize items.`;
          } catch (error: any) {
            allGeneratedMessages.push(new ToolMessage({
              tool_call_id: tc.id,
              name: tc.name,
              content: `Error: ${error.message}`
            }));
          }
        }
      }
    }

    if (nextPhase !== ConversationPhase.CUSTOMER_DETAILS) {
      return {
        currentPhase: nextPhase,
        transitionContext: transitionCtx,
        messages: allGeneratedMessages,
        customerId,
        customerName,
        customerPhone,
        isReturningCustomer,
        cart,
      };
    } else {
      // If no transition, extract response from the final LLM response (no re-invocation needed)
      let responseText = typeof response.content === 'string' ? response.content : 'Please provide your phone number to continue.';
      responseText = responseText.replace(/<function=[^>]*>[\s\S]*?<\/function>/g, '').trim();

      if (!responseText) {
        responseText = 'I need a valid phone number to identify you. Could you please provide it?';
      }

      return {
        currentPhase: nextPhase,
        transitionContext: transitionCtx,
        responseText,
        messages: allGeneratedMessages,
        customerId,
        customerName,
        customerPhone,
        isReturningCustomer,
        cart: state.cart,
      };
    }
  }

  // Extract responseText from the final response
  let responseText = typeof response.content === 'string' ? response.content : '';

  // Remove XML function call markers that might be embedded in the response
  responseText = responseText.replace(/<function=[^>]*>[\s\S]*?<\/function>/g, '').trim();

  if (!responseText) {
    responseText = 'Please provide your phone number to continue.';
  }

  debugLog?.(`customerDetailsNode finishing`, { responseText, nextPhase, returnCartLength: state.cart?.length || 0, returnCart: state.cart?.map(i => ({ prod: i.productId, qty: i.quantity })) });

  return {
    currentPhase: nextPhase,
    transitionContext: transitionCtx,
    responseText,
    messages: allGeneratedMessages,
    customerId,
    customerName,
    customerPhone,
    isReturningCustomer,
    cart,
  };
}
