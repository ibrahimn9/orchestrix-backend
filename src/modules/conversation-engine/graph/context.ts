//import { BaseLanguageModel } from '@langchain/core/language_models/base';
import { OrdersService } from '../../orders/orders.service';
import { CustomersService } from '../../customers/customers.service';
import { ProductsService } from '../../products/products.service';
import { ShopifyService } from '../../shopify/shopify.service';
import { AiAgent } from '../../ai-agents/entities/ai-agent.entity';
import { Store } from '../../stores/entities/store.entity';

export interface ConversationContext {
  llm: any;
  store: Store;
  agent: AiAgent;
  ordersService: OrdersService;
  customersService: CustomersService;
  productsService: ProductsService;
  shopifyService: ShopifyService;
  // Optional metadata for tracing
  sessionId: string;
  storeId: string;
  debugLog?: (message: string, data?: any) => void;
  isImageSearch?: boolean;
  imageQuery?: string;
  promptOverrides?: Record<string, string>;
}
