import { SystemMessage, ToolMessage } from '@langchain/core/messages';
import { ConversationState, ConversationPhase } from '../../state';
import { buildManageOrderPrompt } from './manage-order.prompt';
import { createOrderManagementTools } from './manage-order.tools';
import { safeTruncateMessages } from '../shared/utils';

/**
 * Derives the set of cancellable status keys for this store based on the
 * seller-configured cancellation boundary position.
 * All statuses at position <= cancellationBoundaryPosition are cancellable.
 * Falls back to ['pending', 'confirmed', 'preparing'] if not configured.
 */
function getCancellableStatuses(store: any): string[] {
  const configs: any[] = store.statusConfigs ?? [];
  if (configs.length === 0 || store.cancellationBoundaryPosition == null) {
    return ['pending', 'confirmed', 'preparing'];
  }
  const sorted = [...configs].sort((a: any, b: any) => a.position - b.position);
  return sorted
    .filter((c: any) => c.position <= store.cancellationBoundaryPosition)
    .map((c: any) => c.key);
}

export async function manageOrderNode(
  state: typeof ConversationState.State,
  config: any
) {
  const { llm, store, agent, ordersService } = config.configurable;

  const cancellableStatuses = getCancellableStatuses(store);
  const tools = createOrderManagementTools();
  const boundLlm = (llm as any).bindTools(tools);

  let managedOrderId = state.managedOrderId;
  let managedOrderNumber = state.managedOrderNumber;
  let cancelledOrder = state.cancelledOrder;

  const prompt = buildManageOrderPrompt(
    store.name,
    agent.language,
    state.customerPhone,
    state.transitionContext,
    managedOrderNumber,
    managedOrderId,
    config.configurable.promptOverrides?.['manage_order'],
    config.configurable.promptOverrides?.['shared:humanization'],
    config.configurable.promptOverrides?.['shared:safety']
  );

  // Build message history safely
  const recentMessages = safeTruncateMessages(state.messages, 20);

  // This accumulates all messages generated in this node invocation
  const allGeneratedMessages: any[] = [];

  // Agentic loop: invoke → handle tool calls → re-invoke, up to 5 times
  let currentMessages = [new SystemMessage(prompt), ...recentMessages];
  let response: any;
  let loopCount = 0;

  while (loopCount < 5) {
    loopCount++;

    try {
      response = await boundLlm.invoke(currentMessages);
    } catch (error: any) {
      console.error(`manageOrderNode: LLM invocation failed`, { error: error.message });
      throw error;
    }

    allGeneratedMessages.push(response);

    // No tool calls → the LLM produced a plain text reply, we're done
    if (!response.tool_calls || response.tool_calls.length === 0) {
      break;
    }

    // ── Process each tool call ────────────────────────────────────────────
    const toolMessages: ToolMessage[] = [];
    let shouldTransitionToFarewell = false;

    for (const tc of response.tool_calls) {
      if (tc.name === 'lookup_order') {
        const { orderNumber, phone } = tc.args as { orderNumber?: string; phone?: string };

        const orders = await ordersService.findAll(
          store.owner,
          config.configurable.storeId,
          undefined,
          undefined
        ) as any[];

        const order = orders.find((o: any) =>
          (orderNumber && o.orderNumber === orderNumber) ||
          (phone && o.customer?.phone === phone)
        );

        if (order) {
          managedOrderId = order.id;
          managedOrderNumber = order.orderNumber;
          const cancellable = cancellableStatuses.includes(order.status);
          
          const itemsList = (order.items || []).map((item: any) => {
            const variantStr = item.variantCharacteristics 
              ? ` (${Object.values(item.variantCharacteristics).join(', ')})` 
              : '';
            return `- ${item.quantity}x ${item.productName}${variantStr}`;
          }).join('\n');

          const msg =
            `Order ${order.orderNumber} found (ID: ${order.id}).\n` +
            `Status: ${order.status}.\n` +
            `Total Amount: ${order.totalAmount} DA.\n` +
            `Items:\n${itemsList || 'No items listed'}\n` +
            `Cancellable: ${cancellable ? 'Yes' : 'No - it is too late to cancel this order'}.`;
            
          toolMessages.push(new ToolMessage({ tool_call_id: tc.id, name: tc.name, content: msg }));
        } else {
          toolMessages.push(new ToolMessage({
            tool_call_id: tc.id,
            name: tc.name,
            content: `No order found for ${orderNumber || phone}.`
          }));
        }
      }

      if (tc.name === 'cancel_order') {
        const { orderId, reason } = tc.args as { orderId: string; reason?: string };

        try {
          const order = await ordersService.findOne(orderId, store.owner);

          if (!cancellableStatuses.includes(order.status)) {
            toolMessages.push(new ToolMessage({
              tool_call_id: tc.id,
              name: tc.name,
              content: `Cannot cancel: order is in '${order.status}' status. Cancellation is only allowed when the order is 'confirmed' or 'preparing'.`
            }));
          } else {
            await ordersService.cancel(orderId, reason || 'Cancelled by customer via AI', store.owner);
            toolMessages.push(new ToolMessage({
              tool_call_id: tc.id,
              name: tc.name,
              content: `Order ${order.orderNumber} has been cancelled successfully.`
            }));
            cancelledOrder = true;
            shouldTransitionToFarewell = true;
          }
        } catch (error: any) {
          toolMessages.push(new ToolMessage({
            tool_call_id: tc.id,
            name: tc.name,
            content: `Failed to process cancellation: ${error.message}`
          }));
        }
      }
      if (tc.name === 'update_order_item_quantity') {
        const { orderId, productName, newQuantity } = tc.args as { orderId: string; productName: string; newQuantity: number };

        try {
          const order = await ordersService.findOne(orderId, store.owner);
          
          // Match the product name to an order item
          const item = order.items.find((i: any) => 
            i.productName.toLowerCase().includes(productName.toLowerCase())
          );

          if (!item) {
            toolMessages.push(new ToolMessage({
              tool_call_id: tc.id,
              name: tc.name,
              content: `Could not find product "${productName}" in order ${order.orderNumber}. Available products: ${order.items.map((i: any) => i.productName).join(', ')}`
            }));
          } else {
            const updatedOrder = await ordersService.updateItemQuantity(orderId, item.id, newQuantity, store.owner);
            
            // Format the new totals for the AI
            const msg = `Quantity of "${item.productName}" updated to ${newQuantity}. ` +
                        `New Order Total: ${updatedOrder.totalAmount} DA. ` +
                        `Status: ${updatedOrder.status}.`;
            
            toolMessages.push(new ToolMessage({
              tool_call_id: tc.id,
              name: tc.name,
              content: msg
            }));
          }
        } catch (error: any) {
          toolMessages.push(new ToolMessage({
            tool_call_id: tc.id,
            name: tc.name,
            content: `Failed to update quantity: ${error.message}`
          }));
        }
      }
    }

    // Add tool result messages
    allGeneratedMessages.push(...toolMessages);

    // If cancellation succeeded, transition immediately without re-invoking
    if (shouldTransitionToFarewell) {
      return {
        currentPhase: ConversationPhase.FAREWELL,
        transitionContext: `Order cancelled successfully. Say a warm goodbye to the customer.`,
        messages: allGeneratedMessages,
        managedOrderId,
        managedOrderNumber,
        cancelledOrder,
      };
    }

    // Re-invoke the LLM with the tool results appended so it can formulate a reply
    currentMessages = [new SystemMessage(prompt), ...recentMessages, ...allGeneratedMessages];
  }

  // Extract final text response from the last LLM reply
  let responseText = typeof response?.content === 'string' ? response.content : '';
  responseText = responseText.replace(/<function=[^>]*>[\s\S]*?<\/function>/g, '').trim();

  if (!responseText) {
    responseText = 'I can help you with your order. What would you like to do?';
  }

  return {
    currentPhase: ConversationPhase.MANAGE_ORDER,
    transitionContext: state.transitionContext,
    responseText,
    messages: allGeneratedMessages,
    managedOrderId,
    managedOrderNumber,
    cancelledOrder,
  };
}
