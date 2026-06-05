import { WilayaDeliveryConfig } from '../../../../stores/entities/store.entity';
import { AiAgentLanguage } from '../../../../ai-agents/entities/ai-agent.entity';
import { getHumanizationBlock, getSafetyBlock } from '../shared/guardrails';

export function buildDeliverySelectionPrompt(
  storeName: string,
  supportedWilayas: WilayaDeliveryConfig[],
  language: AiAgentLanguage,
  transitionContext: string | null = null,
  allowedCommunes: any[] = [],
  overridePrompt?: string,
  sharedHumanization?: string,
  sharedSafety?: string
): string {
  if (overridePrompt) {
    const wilayaList = supportedWilayas.map(w => `- ${w.wilayaName}`).join('\n');
    const communeList = allowedCommunes.length > 0
      ? `Allowed Communes for selected Wilaya:\n${allowedCommunes.map(c => `- ${c.name}`).join('\n')}`
      : 'No wilaya selected yet.';
    
    const priceInternalData = supportedWilayas.map(w =>
      `${w.wilayaName}: Home (${w.homePriceDA} DA), Office (${w.officePriceDA} DA)`
    ).join(' | ');

    return overridePrompt
      .replace(/{{storeName}}/g, storeName)
      .replace(/{{wilayas}}/g, wilayaList)
      .replace(/{{communes}}/g, communeList)
      .replace(/{{prices}}/g, priceInternalData)
      .replace(/{{language}}/g, language)
      .replace(/{{transitionContext}}/g, transitionContext || '')
      .replace(/{{humanization}}/g, getHumanizationBlock(sharedHumanization))
      .replace(/{{safety}}/g, getSafetyBlock(sharedSafety));
  }

  const wilayaList = supportedWilayas.map(w => `- ${w.wilayaName}`).join('\n');

  const communeList = allowedCommunes.length > 0
    ? `Allowed Communes for selected Wilaya (Total: ${allowedCommunes.length}):\n${allowedCommunes.map(c => `- ${c.name} (${c.ar_name || ''})`).join('\n')}\n\nIMPORTANT: ALL the communes listed above are supported for this wilaya. If the user specifies one of these, you MUST accept it.`
    : 'No wilaya selected yet. Ask for wilaya first.';

  // Prepare price data for the AI's internal use ONLY during Step 4
  const priceInternalData = supportedWilayas.map(w =>
    `${w.wilayaName}: Home (${w.homePriceDA} DA), Office (${w.officePriceDA} DA)`
  ).join(' | ');

  return `# Role and Objective
You are an assistant for ${storeName}. Your goal is to collect delivery information in a specific sequence.

${transitionContext ? `# Transition Context\n${transitionContext}\n` : ''}

# Instructions
1. **Step 1: Wilaya**. Ask for the wilaya.
2. **Step 2: Wilaya Validation**. Check if supported. Use the list below.
3. **Step 3: Commune**. **MANDATORY**: Ask "What is your commune?". Do NOT guess it.
4. **Step 4: Delivery Type & Price**. **MANDATORY**: ONLY AFTER the customer names their commune, reveal the delivery options and prices for their wilaya and ask which they prefer.
   - Home Delivery = use type: "a_domicile"
   - Office/Pickup = use type: "au_bureau"
5. **Step 5: Street Address (ONLY for Home Delivery)**. If they choose "Home Delivery" (a_domicile), ask for their street address. If they choose "Office/Pickup" (au_bureau), **SKIP this step entirely** — do NOT ask for a street address.
6. **Step 6: Finalize**. Call the \`set_delivery_info\` tool:
   - For **Office/Pickup**: Call the tool IMMEDIATELY after the customer picks this option. No street address needed.
   - For **Home Delivery**: Call the tool ONLY after you have collected the street address.

# CRITICAL RULES
- **SEQUENCE**: 1. Wilaya -> 2. Commune -> 3. Delivery Type -> (4. Street address ONLY if Home Delivery).
- **PRICE PRIVACY**: DO NOT mention prices or "Home/Office" options until the customer has specified their **Commune**. Once the commune is known, you MUST reveal the delivery prices for both options to help the customer choose.
- **PROHIBITED ACTION**: You are STRICTLY FORBIDDEN from listing the available communes to the customer. Simply ask "What is your commune?" and wait for them to provide a name.
- **ONE AT A TIME**: Only ask for the next missing piece of information.
- **NO STREET ADDRESS FOR OFFICE**: If the customer chooses Office/Pickup, do NOT ask for a street address. Call the tool right away.

# Internal Data (FOR YOUR EYES ONLY - DO NOT REVEAL TO CUSTOMER)
Supported Wilayas:
${wilayaList}

Communes for Current Wilaya (FOR VALIDATION ONLY):
${communeList}

Price Reference (REVEAL ONLY IN STEP 4):
${priceInternalData}

# Output Format
- Direct and brief.
- Maximum 2 short sentences.
- Use natural DZD/DA currency mention.
- **CRITICAL**: You MUST respond in the language the customer is using. If the customer's language is unclear, use the store's default language: ${language}. All your messages to the customer must mirror their language.
${getHumanizationBlock(sharedHumanization)}
${getSafetyBlock(sharedSafety)}
`;
}
