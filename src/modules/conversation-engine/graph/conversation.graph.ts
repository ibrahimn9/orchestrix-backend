import { StateGraph, START, END, MemorySaver } from '@langchain/langgraph';
import { ConversationState, ConversationPhase } from './state';
import { initializationNode } from './nodes/initialization/initialization.node';
import { greetingNode } from './nodes/greeting/greeting.node';
import { intentRoutingNode } from './nodes/intent-routing/intent-routing.node';
import { newOrderNode } from './nodes/new-order/new-order.node';
import { customerDetailsNode } from './nodes/customer-details/customer-details.node';
import { deliverySelectionNode } from './nodes/delivery-selection/delivery-selection.node';
import { orderReviewNode } from './nodes/order-review/order-review.node';
import { manageOrderNode } from './nodes/manage-order/manage-order.node';
import { infoQueryNode } from './nodes/info-query/info-query.node';
import { farewellNode } from './nodes/farewell/farewell.node';

/**
 * Route based on the current phase in the state.
 */
function routeByPhase(state: typeof ConversationState.State) {
  if (state.sessionEnded) {
    return 'initialization';
  }

  const phase = state.currentPhase;

  switch (phase) {
    case ConversationPhase.INITIALIZATION: return 'initialization';
    case ConversationPhase.GREETING: return 'greeting';
    case ConversationPhase.INTENT_ROUTING: return 'intent_routing';
    case ConversationPhase.NEW_ORDER: return 'new_order';
    case ConversationPhase.CUSTOMER_DETAILS: return 'customer_details';
    case ConversationPhase.DELIVERY_SELECTION: return 'delivery_selection';
    case ConversationPhase.ORDER_REVIEW: return 'order_review';
    case ConversationPhase.MANAGE_ORDER: return 'manage_order';
    case ConversationPhase.INFO_QUERY: return 'info_query';
    case ConversationPhase.FAREWELL: return 'farewell';
    default: return END;
  }
}

export function buildConversationGraph() {
  const workflow = new StateGraph(ConversationState)
    .addNode('initialization', initializationNode)
    .addNode('greeting', greetingNode)
    .addNode('intent_routing', intentRoutingNode)
    .addNode('new_order', newOrderNode)
    .addNode('customer_details', customerDetailsNode)
    .addNode('delivery_selection', deliverySelectionNode)
    .addNode('order_review', orderReviewNode)
    .addNode('manage_order', manageOrderNode)
    .addNode('info_query', infoQueryNode)
    .addNode('farewell', farewellNode);

  // Define edges
  workflow.addConditionalEdges(START, routeByPhase);

  // From initialization, we route to the next phase (INTENT_ROUTING)
  workflow.addConditionalEdges('initialization', (state) => routeByPhase(state));

  // For all other nodes, we use the phase-based router to determine where to go next
  // BUT we want to stop and wait for user input after each node that produces a response.
  // In LangGraph, we achieve this by having the node return the next phase but then stop.

  workflow.addConditionalEdges('greeting', (state) => END);
  workflow.addConditionalEdges('intent_routing', (state) => {
    if (state.currentPhase === ConversationPhase.INTENT_ROUTING) return END;
    return routeByPhase(state);
  });

  workflow.addConditionalEdges('new_order', (state) => {
    if (state.currentPhase === ConversationPhase.NEW_ORDER) return END;
    return routeByPhase(state);
  });

  workflow.addConditionalEdges('customer_details', (state) => {
    if (state.currentPhase === ConversationPhase.CUSTOMER_DETAILS) return END;
    return routeByPhase(state);
  });

  workflow.addConditionalEdges('delivery_selection', (state) => {
    if (state.currentPhase === ConversationPhase.DELIVERY_SELECTION) return END;
    return routeByPhase(state);
  });

  workflow.addConditionalEdges('order_review', (state) => {
    if (state.currentPhase === ConversationPhase.ORDER_REVIEW) return END;
    return routeByPhase(state);
  });

  workflow.addConditionalEdges('manage_order', (state) => {
    if (state.currentPhase === ConversationPhase.MANAGE_ORDER) return END;
    return routeByPhase(state);
  });

  workflow.addConditionalEdges('info_query', (state) => {
    // After processing info query and returning response, stop and wait for next message.
    // Next message will start fresh from START and route based on current phase.
    return END;
  });

  workflow.addConditionalEdges('farewell', (state) => END);

  return workflow.compile({
    checkpointer: new MemorySaver(),
  });
}
