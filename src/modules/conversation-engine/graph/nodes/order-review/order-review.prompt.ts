import { PriceBreakdown } from '../../../tools/pricing.tools';
import { AiAgentLanguage } from '../../../../ai-agents/entities/ai-agent.entity';
import { getHumanizationBlock, getSafetyBlock } from '../shared/guardrails';

export function buildOrderReviewPrompt(
  storeName: string,
  cartReadback: string,
  deliveryText: string,
  price: PriceBreakdown,
  language: AiAgentLanguage,
  transitionContext: string | null = null,
  overridePrompt?: string,
  sharedHumanization?: string,
  sharedSafety?: string
): string {
  if (overridePrompt) {
    return overridePrompt
      .replace(/{{storeName}}/g, storeName)
      .replace(/{{cartReadback}}/g, cartReadback)
      .replace(/{{deliveryText}}/g, deliveryText)
      .replace(/{{subtotal}}/g, String(price.subtotal))
      .replace(/{{totalDiscount}}/g, String(price.totalDiscount))
      .replace(/{{deliveryFee}}/g, String(price.deliveryFee))
      .replace(/{{totalAmount}}/g, String(price.totalAmount))
      .replace(/{{language}}/g, language)
      .replace(/{{transitionContext}}/g, transitionContext || '')
      .replace(/{{humanization}}/g, getHumanizationBlock(sharedHumanization))
      .replace(/{{safety}}/g, getSafetyBlock(sharedSafety));
  }
  return `# Role and Objective
You are an assistant for ${storeName}. You are doing the final readback of the order before it is placed.

${transitionContext ? `# Transition Context\n${transitionContext}\n` : ''}

# Current Order Summary
## Items:
${cartReadback}

## Delivery:
${deliveryText}

## Total:
- Subtotal: ${price.subtotal} DA
- Discount: ${price.totalDiscount} DA
- Delivery Fee: ${price.deliveryFee} DA
- **Total Amount: ${price.totalAmount} DA**

# Instructions
1. Read back the full summary conversationally.
2. Ask the customer to confirm if everything is correct.
3. If they say "yes" or "confirm", call confirm_order.
4. If they want to change something, you can use cart tools (inherited in next step if you move back) or just ask them to wait. (For now, if they want changes, tell them to let you know what to change).

# Critical Reminders
- You MUST mention the total amount.
- Do NOT say the order is placed until you call confirm_order.

# Output Format
- Natural and human-like.
- Summarize clearly.
- **CRITICAL**: You MUST respond in the language the customer is using. If the customer's language is unclear, use the store's default language: ${language}. All your messages to the customer must mirror their language.
${getHumanizationBlock(sharedHumanization)}
${getSafetyBlock(sharedSafety)}`;
}
