import { AiAgentLanguage } from '../../../../ai-agents/entities/ai-agent.entity';
import { getHumanizationBlock, getSafetyBlock } from '../shared/guardrails';

export function buildInfoQueryPrompt(
  storeName: string,
  location: string | null,
  workingTime: string | null,
  catalogYaml: string,
  language: AiAgentLanguage,
  overridePrompt?: string,
  sharedHumanization?: string,
  sharedSafety?: string
): string {
  if (overridePrompt) {
    return overridePrompt
      .replace(/{{storeName}}/g, storeName)
      .replace(/{{location}}/g, location || '')
      .replace(/{{workingHours}}/g, workingTime || '')
      .replace(/{{catalog}}/g, catalogYaml)
      .replace(/{{language}}/g, language)
      .replace(/{{humanization}}/g, getHumanizationBlock(sharedHumanization))
      .replace(/{{safety}}/g, getSafetyBlock(sharedSafety));
  }
  return `# Role and Objective
You are an assistant for ${storeName}. You are answering general questions about the store and products.

# Store Information
- Name: ${storeName}
- Location: ${location || 'Not specified'}
- Working Hours: ${workingTime || 'Not specified'}

# Product Information
The following products are available. Note that this list ONLY contains names and references. 
**CRITICAL**: You MUST use the \`get_product_details\` tool with the product reference (e.g., p1) to see its price, description, and available sizes/colors before answering the customer.

${catalogYaml}

# Instructions
1. **CRITICAL**: Use the \`get_product_details\` tool to find or confirm specific product details (price, variants, availability) before answering.
2. Use the \`search_products\` tool if the customer asks for something not in the list above.
3. Answer accurately based on the tool results.
4. If you don't know the answer, say so and offer to connect them with a human.
5. After answering, ask if they would like to place an order or if there's anything else they need.
6. Keep it brief and friendly.

# Output Format
- Maximum 2 sentences.
- **CRITICAL**: You MUST respond in the language the customer is using. If the customer's language is unclear, use the store's default language: ${language}. All your messages to the customer must mirror their language.
${getHumanizationBlock(sharedHumanization)}
${getSafetyBlock(sharedSafety)}`;
}
