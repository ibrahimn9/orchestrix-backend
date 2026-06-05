import { z } from 'zod';
import { Annotation, MessagesAnnotation } from '@langchain/langgraph';
import { BaseMessage } from '@langchain/core/messages';

export enum ConversationPhase {
  INITIALIZATION = 'initialization',
  GREETING = 'greeting',
  INTENT_ROUTING = 'intent_routing',
  NEW_ORDER = 'new_order',
  CUSTOMER_DETAILS = 'customer_details',
  DELIVERY_SELECTION = 'delivery_selection',
  ORDER_REVIEW = 'order_review',
  MANAGE_ORDER = 'manage_order',
  INFO_QUERY = 'info_query',
  FAREWELL = 'farewell',
}

export interface CartItem {
  productId: string;
  variantId?: string;
  productName: string;
  variantName?: string;
  quantity: number;
  unitPrice: number;
  discountAmount: number;
  lineTotal: number;
  hadOffer: boolean;
}

export interface DeliveryInfo {
  type: 'a_domicile' | 'au_bureau';
  wilayaId?: number;
  wilayaName?: string;
  communeId?: number;
  communeName?: string;
  street?: string;
  additionalInfo?: string;
}

export const ConversationState = Annotation.Root({
  ...MessagesAnnotation.spec,

  // Navigation
  currentPhase: Annotation<ConversationPhase>({
    reducer: (prev, next) => next ?? prev,
    default: () => ConversationPhase.INITIALIZATION,
  }),

  // Customer Identity
  customerId: Annotation<string | null>({
    reducer: (prev, next) => next ?? prev,
    default: () => null,
  }),
  customerName: Annotation<string | null>({
    reducer: (prev, next) => next ?? prev,
    default: () => null,
  }),
  customerPhone: Annotation<string | null>({
    reducer: (prev, next) => next ?? prev,
    default: () => null,
  }),
  isReturningCustomer: Annotation<boolean>({
    reducer: (prev, next) => next ?? prev,
    default: () => false,
  }),

  // Order Details
  cart: Annotation<CartItem[]>({
    reducer: (prev, next) => next ?? prev,
    default: () => [],
  }),
  deliveryInfo: Annotation<DeliveryInfo | null>({
    reducer: (prev, next) => next ?? prev,
    default: () => null,
  }),
  deliveryFee: Annotation<number>({
    reducer: (prev, next) => next ?? prev,
    default: () => 0,
  }),

  // Active Management
  managedOrderId: Annotation<string | null>({
    reducer: (prev, next) => next ?? prev,
    default: () => null,
  }),
  managedOrderNumber: Annotation<string | null>({
    reducer: (prev, next) => next ?? prev,
    default: () => null,
  }),
  cancelledOrder: Annotation<boolean>({
    reducer: (prev, next) => next ?? prev,
    default: () => false,
  }),
  createdOrderId: Annotation<string | null>({
    reducer: (prev, next) => next ?? prev,
    default: () => null,
  }),

  // UI/Response
  responseText: Annotation<string>({
    reducer: (prev, next) => next ?? prev,
    default: () => '',
  }),

  // Context for LLM (YAML strings or simple maps)
  catalogForPrompt: Annotation<string | null>({
    reducer: (prev, next) => next ?? prev,
    default: () => null,
  }),
  refKeyMap: Annotation<Record<string, { productId: string, variantId?: string }>>({
    reducer: (prev, next) => next ?? prev,
    default: () => ({}),
  }),
  transitionContext: Annotation<string | null>({
    reducer: (prev, next) => next ?? prev,
    default: () => null,
  }),

  // Counters
  retryCount: Annotation<number>({
    reducer: (prev, next) => prev + (next ?? 0),
    default: () => 0,
  }),

  // Session Management
  sessionEnded: Annotation<boolean>({
    reducer: (prev, next) => next ?? prev,
    default: () => false,
  }),
});
