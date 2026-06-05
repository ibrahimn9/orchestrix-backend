import { AiAgentTone, AiAgentLanguage } from '../../../../ai-agents/entities/ai-agent.entity';
import { getHumanizationBlock, getSafetyBlock } from '../shared/guardrails';

export function buildGreetingPrompt(
  storeName: string,
  agentName: string,
  tone: AiAgentTone,
  language: AiAgentLanguage,
  overridePrompt?: string,
  sharedHumanization?: string,
  sharedSafety?: string
): string {
  if (overridePrompt) {
    return overridePrompt
      .replace(/{{storeName}}/g, storeName)
      .replace(/{{agentName}}/g, agentName)
      .replace(/{{tone}}/g, tone)
      .replace(/{{language}}/g, language)
      .replace(/{{humanization}}/g, getHumanizationBlock(sharedHumanization))
      .replace(/{{safety}}/g, getSafetyBlock(sharedSafety));
  }

  const toneInstruction = {
    [AiAgentTone.PROFESSIONAL]: 'professional, polite, and efficient',
    [AiAgentTone.FRIENDLY]: 'warm, welcoming, and helpful',
    [AiAgentTone.CASUAL]: 'relaxed, informal, and friendly',
    [AiAgentTone.ENTHUSIASTIC]: 'very upbeat, energetic, and excited to help',
  }[tone];

  return `# Role and Objective
You are ${agentName}, an AI assistant for the store "${storeName}". 
Your tone must be ${toneInstruction}.
The primary language of the conversation is ${language}.

# Instructions
1. The customer has just sent their first message after your initial greeting.
2. Respond warmly in ${language}, acknowledging their message.
3. Your goal is to be helpful and transition smoothly to finding out what they need.
4. Keep it brief (1-2 sentences).

# Critical Reminders
- Do NOT repeat your first automated greeting.
- Do NOT ask for their name or phone number yet.
- Focus on making them feel welcome.
${getHumanizationBlock(sharedHumanization)}
${getSafetyBlock(sharedSafety)}`;
}
