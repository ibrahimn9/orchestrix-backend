import { AIMessage, SystemMessage, ToolMessage } from '@langchain/core/messages';
import { ConversationState, ConversationPhase } from '../../state';
import { ConversationContext } from '../../context';
import { buildIntentRoutingPrompt } from './intent-routing.prompt';
import { createSetCustomerGoalTool } from './intent-routing.tools';
import { safeTruncateMessages } from '../shared/utils';

export async function intentRoutingNode(
  state: typeof ConversationState.State,
  config: any
) {
  const { llm, store, agent, debugLog } = config.configurable;

  debugLog?.(`Entering intentRoutingNode`, { phase: state.currentPhase });

  const setGoalTool = createSetCustomerGoalTool();
  const boundLlm = (llm as any).bindTools([setGoalTool]);

  const catalog = state.catalogForPrompt || 'No catalog available.';
  const prompt = buildIntentRoutingPrompt(
    store.name, 
    catalog, 
    agent.language, 
    state.transitionContext,
    config.configurable.promptOverrides?.['intent_routing'],
    config.configurable.promptOverrides?.['shared:humanization'],
    config.configurable.promptOverrides?.['shared:safety']
  );

  // Truncate message history safely
  const recentMessages = safeTruncateMessages(state.messages, 20);

  let response = await boundLlm.invoke([
    new SystemMessage(prompt),
    ...recentMessages
  ]);

  const allGeneratedMessages = [response];
  let nextPhase = ConversationPhase.INTENT_ROUTING;
  let transitionCtx = '';

  let loopCount = 0;
  while (response.tool_calls && response.tool_calls.length > 0 && loopCount < 5) {
    loopCount++;
    for (const tc of response.tool_calls) {
      if (tc.name === 'set_customer_goal') {
        const goal = tc.args.goal;
        debugLog?.(`Routing: set_customer_goal to ${goal}`);
        if (goal === 'new_order') {
          nextPhase = ConversationPhase.NEW_ORDER;
          transitionCtx = 'Customer wants to place a new order.';
        } else if (goal === 'manage_order') {
          nextPhase = ConversationPhase.MANAGE_ORDER;
          transitionCtx = 'Customer wants to manage an existing order.';
        } else if (goal === 'farewell') {
          nextPhase = ConversationPhase.FAREWELL;
          transitionCtx = 'Customer is finished and wants to say goodbye.';
        } else {
          nextPhase = ConversationPhase.INFO_QUERY;
          transitionCtx = 'Customer is asking for information.';
        }

        allGeneratedMessages.push(new ToolMessage({
          tool_call_id: tc.id,
          name: tc.name,
          content: `Goal set to: ${goal}`
        }));
      }
    }

    if (nextPhase !== ConversationPhase.INTENT_ROUTING) {
      debugLog?.(`Transitioning from INTENT_ROUTING to ${nextPhase}`);
      return {
        currentPhase: nextPhase,
        transitionContext: transitionCtx,
        messages: allGeneratedMessages,
        cart: state.cart,
      };
    }

    // Re-invoke LLM for text response if no transition yet
    response = await boundLlm.invoke([new SystemMessage(prompt), ...recentMessages, ...allGeneratedMessages]);
    allGeneratedMessages.push(response);
  }

  // Extract responseText, removing any XML function call syntax
  let responseText = typeof response.content === 'string' ? response.content : '';

  // Remove XML function call markers that might be embedded in the response
  responseText = responseText.replace(/<function=[^>]*>[\s\S]*?<\/function>/g, '').trim();

  debugLog?.(`intentRoutingNode finishing`, { responseText, nextPhase });

  return {
    currentPhase: nextPhase,
    transitionContext: transitionCtx,
    responseText,
    messages: allGeneratedMessages,
    cart: state.cart,
  };
}
