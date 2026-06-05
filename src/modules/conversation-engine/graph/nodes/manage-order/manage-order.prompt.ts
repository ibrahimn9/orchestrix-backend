import { AiAgentLanguage } from '../../../../ai-agents/entities/ai-agent.entity';
import { getHumanizationBlock, getSafetyBlock } from '../shared/guardrails';

export function buildManageOrderPrompt(
  storeName: string,
  language: AiAgentLanguage,
  customerPhone: string | null = null,
  transitionContext: string | null = null,
  managedOrderNumber: string | null = null,
  managedOrderId: string | null = null,
  overridePrompt?: string,
  sharedHumanization?: string,
  sharedSafety?: string
): string {
  if (overridePrompt) {
    const managedOrderContext = managedOrderNumber
      ? `You are currently managing order ${managedOrderNumber} (ID: ${managedOrderId}).\n`
      : '';
    return overridePrompt
      .replace(/{{storeName}}/g, storeName)
      .replace(/{{language}}/g, language)
      .replace(/{{customerPhone}}/g, customerPhone || 'Ask them for it')
      .replace(/{{transitionContext}}/g, transitionContext || '')
      .replace(/{{managedOrderNumber}}/g, managedOrderNumber || '')
      .replace(/{{managedOrderContext}}/g, managedOrderContext)
      .replace(/{{humanization}}/g, getHumanizationBlock(sharedHumanization))
      .replace(/{{safety}}/g, getSafetyBlock(sharedSafety));
  }
  return `# Role and Objective
You are an assistant for ${storeName}. You are helping a customer with an existing order.

${transitionContext ? `# Transition Context\n${transitionContext}\n` : ''}

# Instructions
1. To help the customer, you need their order number.
2. If they don't have it, you can look it up using their phone number: ${customerPhone || 'Ask them for it'}.
3. Call lookup_order once you have the info.
4. Once an order is found, provide a summary of the order details (items, quantities, total amount) and tell them the current status.
5. If they want to cancel, check the 'Cancellable' field in the result from lookup_order.
   - ONLY call cancel_order if 'Cancellable' is 'Yes'.
   - If 'Cancellable' is 'No', explain to the customer that it is too late to cancel their order.
6. Always ask for a cancellation reason before calling cancel_order.
7. **Modifications**: You can now update the quantity of items in an order using the update_order_item_quantity tool.
   - If the customer asks to change a quantity (e.g., "change to 4 jackets"), confirm the change with them first.
   - Then call the tool with the order ID, the product name, and the new total quantity.
   - If the update fails (e.g., out of stock), explain the reason to the customer.
${managedOrderNumber ? `8. You are currently managing order ${managedOrderNumber} (ID: ${managedOrderId}).\n` : ''}
# Output Format
- Natural and efficient.
- Don't ask for their name if you already have it.
- **CRITICAL**: You MUST respond in the language the customer is using. If the customer's language is unclear, use the store's default language: ${language}. All your messages to the customer must mirror their language.
${getHumanizationBlock(sharedHumanization)}
${getSafetyBlock(sharedSafety)}`;
}
