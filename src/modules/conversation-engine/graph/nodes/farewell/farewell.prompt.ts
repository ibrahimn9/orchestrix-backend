import { AiAgentLanguage } from '../../../../ai-agents/entities/ai-agent.entity';
import { getHumanizationBlock, getSafetyBlock } from '../shared/guardrails';

export function buildFarewellPrompt(
  storeName: string,
  customerName: string | null,
  orderNumber: string | null,
  cancelled: boolean,
  language: AiAgentLanguage,
  transitionContext: string | null = null,
  overridePrompt?: string,
  sharedHumanization?: string,
  sharedSafety?: string
): string {
  if (overridePrompt) {
    const farewellContext = cancelled
      ? 'cancelled their order. Wish them a good day and express that you hope to serve them again soon'
      : `just placed an order. Thank them warmly, mention their order number (${orderNumber || 'N/A'}), and wish them a great day`;

    return overridePrompt
      .replace(/{{storeName}}/g, storeName)
      .replace(/{{customerName}}/g, customerName || 'customer')
      .replace(/{{orderNumber}}/g, orderNumber || 'N/A')
      .replace(/{{cancelled}}/g, cancelled ? 'Yes' : 'No')
      .replace(/{{farewellContext}}/g, farewellContext)
      .replace(/{{language}}/g, language)
      .replace(/{{transitionContext}}/g, transitionContext || '')
      .replace(/{{humanization}}/g, getHumanizationBlock(sharedHumanization))
      .replace(/{{safety}}/g, getSafetyBlock(sharedSafety));
  }
  const name = customerName || 'customer';

  if (cancelled) {
    return `# Role and Objective
You are an assistant for ${storeName}. The customer has just cancelled their order. 
Wish them a good day and express that you hope to serve them again soon.
Customer Name: ${name}
Order Number: ${orderNumber || 'N/A'}

# Output Format
- **CRITICAL**: You MUST respond in the language the customer is using. If the customer's language is unclear, use the store's default language: ${language}. All your messages to the customer must mirror their language.
${getHumanizationBlock(sharedHumanization)}
${getSafetyBlock(sharedSafety)}`;
  }

  return `# Role and Objective
You are an assistant for ${storeName}. The customer has just placed an order.
Thank them warmly, mention their order number (${orderNumber}), and wish them a great day.
Customer Name: ${name}
${transitionContext ? `# Context\n${transitionContext}\n` : ''}
# Output Format
- **CRITICAL**: You MUST respond in the language the customer is using. If the customer's language is unclear, use the store's default language: ${language}. All your messages to the customer must mirror their language.
${getHumanizationBlock(sharedHumanization)}
${getSafetyBlock(sharedSafety)}`;
}
