import { AIMessage, SystemMessage, ToolMessage } from '@langchain/core/messages';
import { ConversationState, ConversationPhase } from '../../state';
import { ConversationContext } from '../../context';
import { safeTruncateMessages } from '../shared/utils';
import { buildOrderReviewPrompt } from './order-review.prompt';
import { createOrderReviewTools } from './order-review.tools';
import { formatCartForReadback } from '../../../tools/catalog.tools';
import { calculateOrderTotal } from '../../../tools/pricing.tools';
import { DeliveryType } from '../../../../orders/entities/order.entity';
import {
  createSearchProductsTool,
  createGetProductDetailsTool,
  createAddToCartTool,
  createRemoveFromCartTool,
  createModifyCartItemTool,
  CartToolDeps
} from '../../../tools/cart-tools';

export async function orderReviewNode(
  state: typeof ConversationState.State,
  config: any
) {
  const { llm, store, ordersService, productsService, agent, debugLog } = config.configurable;

  debugLog?.(`Entering orderReviewNode`, { incomingCartLength: state.cart?.length || 0, incomingCart: state.cart?.map(i => ({ prod: i.productId, qty: i.quantity })) });

  const products = await productsService.findAll(store.owner, config.configurable.storeId);
  const cart: any[] = [...state.cart];
  const cartDeps: CartToolDeps = {
    cart,
    products,
    refKeyMap: state.refKeyMap,
  };

  const reviewTools = createOrderReviewTools();
  const cartTools = [
    createSearchProductsTool(cartDeps),
    createGetProductDetailsTool(cartDeps),
    createAddToCartTool(cartDeps),
    createRemoveFromCartTool(cartDeps),
    createModifyCartItemTool(cartDeps),
  ];

  const tools = [...reviewTools, ...cartTools];
  const boundLlm = (llm as any).bindTools(tools);

  const price = calculateOrderTotal(state.cart, state.deliveryInfo, store);
  const cartReadback = formatCartForReadback(state.cart);
  const deliveryText = state.deliveryInfo
    ? `${state.deliveryInfo.type === 'a_domicile' ? 'Home Delivery' : 'Office/Pickup'} to ${state.deliveryInfo.communeName}, ${state.deliveryInfo.wilayaName}`
    : 'Not set';

  const prompt = buildOrderReviewPrompt(
    store.name, 
    cartReadback, 
    deliveryText, 
    price, 
    agent.language, 
    state.transitionContext,
    config.configurable.promptOverrides?.['order_review'],
    config.configurable.promptOverrides?.['shared:humanization'],
    config.configurable.promptOverrides?.['shared:safety']
  );

  // Truncate message history safely
  const recentMessages = safeTruncateMessages(state.messages, 20);
  let response: any;
  try {
    response = await boundLlm.invoke([
      new SystemMessage(prompt),
      ...recentMessages
    ]);
  } catch (error: any) {
    console.error(`orderReviewNode: LLM invocation failed`, { error: error.message });
    throw error;
  }

  const allGeneratedMessages = [response];
  let nextPhase = ConversationPhase.ORDER_REVIEW;
  let transitionCtx = state.transitionContext;

  if (response.tool_calls && response.tool_calls.length > 0) {
    for (const tc of response.tool_calls) {
      if (tc.name === 'confirm_order') {
        // PLACE THE ORDER
        try {
          const order = await ordersService.create({
            storeId: config.configurable.storeId,
            customerId: state.customerId || undefined,
            deliveryType: state.deliveryInfo?.type as DeliveryType,
            deliveryLocation: state.deliveryInfo ? {
              wilayaId: state.deliveryInfo.wilayaId,
              wilayaName: state.deliveryInfo.wilayaName,
              communeId: state.deliveryInfo.communeId,
              communeName: state.deliveryInfo.communeName,
              street: state.deliveryInfo.street,
              additionalInfo: state.deliveryInfo.additionalInfo,
            } : undefined,
            deliveryFee: state.deliveryFee,
            items: cart.map(item => ({
              productId: item.productId,
              variantId: item.variantId,
              quantity: item.quantity
            })),
            notes: `Placed via AI Agent: ${agent.name}`
          }, store.owner); 

          return {
            currentPhase: ConversationPhase.FAREWELL,
            managedOrderId: order.id,
            managedOrderNumber: order.orderNumber,
            createdOrderId: order.id,
            messages: [
              ...allGeneratedMessages,
              new ToolMessage({
                tool_call_id: tc.id,
                name: tc.name,
                content: `Order ${order.orderNumber} placed successfully.`
              })
            ],
            transitionContext: `Order ${order.orderNumber} placed successfully. Total: ${price.totalAmount} DA.`,
            cart,
          };
        } catch (error) {
          console.error('Order placement failed:', error);
          allGeneratedMessages.push(new ToolMessage({
            tool_call_id: tc.id,
            name: tc.name,
            content: `Failed to place order. Error: ${(error as any).message}`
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
            
            // Transition back to NEW_ORDER
            nextPhase = ConversationPhase.NEW_ORDER;
            transitionCtx = `Customer decided to modify their cart during review. Return to ordering phase.`;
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

    if (nextPhase !== ConversationPhase.ORDER_REVIEW) {
      return {
        currentPhase: nextPhase,
        transitionContext: transitionCtx,
        messages: allGeneratedMessages,
        cart,
      };
    }
  }

  // Extract responseText, removing any XML function call syntax
  let responseText = typeof response.content === 'string' ? response.content : '';
  responseText = responseText.replace(/<function=[^>]*>[\s\S]*?<\/function>/g, '').trim();

  debugLog?.(`orderReviewNode finishing`, { responseText, returnCartLength: state.cart?.length || 0, returnCart: state.cart?.map(i => ({ prod: i.productId, qty: i.quantity })) });

  return {
    currentPhase: ConversationPhase.ORDER_REVIEW,
    responseText,
    messages: allGeneratedMessages,
    cart,
  };
}
