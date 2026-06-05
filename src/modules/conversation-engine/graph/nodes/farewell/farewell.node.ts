import { AIMessage, SystemMessage } from '@langchain/core/messages';
import { ConversationState, ConversationPhase } from '../../state';
import { ConversationContext } from '../../context';
import { buildFarewellPrompt } from './farewell.prompt';
import { safeTruncateMessages } from '../shared/utils';

export async function farewellNode(
  state: typeof ConversationState.State,
  config: any
) {
  const { llm, store, agent, debugLog } = config.configurable;

  debugLog?.(`Entering farewellNode`);

  const prompt = buildFarewellPrompt(
    store.name,
    state.customerName,
    state.managedOrderNumber,
    state.cancelledOrder,
    agent.language,
    state.transitionContext,
    config.configurable.promptOverrides?.['farewell'],
    config.configurable.promptOverrides?.['shared:humanization'],
    config.configurable.promptOverrides?.['shared:safety']
  );

  const recentMessages = safeTruncateMessages(state.messages, 10);
  const response = await llm.invoke([
    new SystemMessage(prompt),
    ...recentMessages
  ]);

  const responseText = typeof response.content === 'string' ? response.content : '';
  debugLog?.(`farewellNode finishing`, { responseText });

  return {
    currentPhase: ConversationPhase.FAREWELL,
    responseText,
    messages: [new AIMessage(responseText)],
    cart: state.cart,
    sessionEnded: true,
  };
}
