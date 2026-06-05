import { ConversationState, ConversationPhase } from '../../state';
import { ConversationContext } from '../../context';
import { formatCatalogAsYaml } from '../../../tools/catalog.tools';

export async function initializationNode(
  state: typeof ConversationState.State,
  config: any
) {
  const { store, agent, productsService, debugLog } = config.configurable;
  debugLog?.(`Entering initializationNode`, { storeId: config.configurable.storeId });

  // Load products for the store
  const products = await productsService.findAll(store.owner, config.configurable.storeId);
  debugLog?.(`initializationNode: loaded ${products.length} products`);

  const { yaml, refKeyMap } = formatCatalogAsYaml(products);
  
  const baseUpdate: any = {
    currentPhase: config.configurable.isImageSearch ? ConversationPhase.NEW_ORDER : ConversationPhase.INTENT_ROUTING,
    catalogForPrompt: yaml,
    refKeyMap,
    responseText: '',
    sessionEnded: false,
  };

  // If the previous session ended, we start completely fresh
  if (state.sessionEnded) {
    debugLog?.(`initializationNode: session was ended, resetting state`);
    return {
      ...baseUpdate,
      messages: [], // Clear history
      cart: [],
      customerId: null,
      customerName: null,
      customerPhone: null,
      deliveryInfo: null,
      deliveryFee: 0,
      managedOrderId: null,
      managedOrderNumber: null,
      createdOrderId: null,
      cancelledOrder: false,
      transitionContext: null,
    };
  }

  return {
    ...baseUpdate,
    cart: state.cart,
  };
}
