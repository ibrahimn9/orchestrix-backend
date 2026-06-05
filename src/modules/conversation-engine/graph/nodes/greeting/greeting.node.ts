import { AIMessage, SystemMessage } from '@langchain/core/messages';
import { ConversationState, ConversationPhase } from '../../state';
import { ConversationContext } from '../../context';
import { buildGreetingPrompt } from './greeting.prompt';
import { safeTruncateMessages } from '../shared/utils';

export async function greetingNode(
  state: typeof ConversationState.State,
  config: any
) {
  const { llm, store, agent, debugLog } = config.configurable;
  
  debugLog?.(`Entering greetingNode`);

  const prompt = buildGreetingPrompt(
    store.name,
    agent.name,
    agent.tone,
    agent.language,
    config.configurable.promptOverrides?.['greeting'],
    config.configurable.promptOverrides?.['shared:humanization'],
    config.configurable.promptOverrides?.['shared:safety']
  );
  
  // Truncate message history safely
  const recentMessages = safeTruncateMessages(state.messages, 4);
  const response = await llm.invoke([
    new SystemMessage(prompt),
    ...recentMessages
  ]);
  
  const responseText = typeof response.content === 'string' ? response.content : '';
  debugLog?.(`greetingNode finishing`, { responseText });
  
  return {
    currentPhase: ConversationPhase.INTENT_ROUTING,
    responseText,
    messages: [new AIMessage(responseText)],
    cart: state.cart,
  };
}
