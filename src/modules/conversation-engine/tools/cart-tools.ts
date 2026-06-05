import { z } from 'zod';
import { tool } from '@langchain/core/tools';
import { CartItem } from '../graph/state';
import { Product } from '../../products/entities/product.entity';

export interface CartToolDeps {
  cart: CartItem[];
  products: Product[];
  refKeyMap: Record<string, { productId: string; variantId?: string }>;
  onSearch?: (productIds: string[]) => void;
}

/**
 * Tool to search the product catalog.
 */
export function createSearchProductsTool(deps: CartToolDeps) {
  return tool(
    async ({ query }: { query: string }) => {
      const keywords = query.toLowerCase().split(/\s+/).filter(k => k.length > 2);

      const scored = deps.products.map(p => {
        const searchText = `${p.name} ${p.description || ''} ${p.imageDescription || ''}`.toLowerCase();
        const matches = keywords.filter(k => searchText.includes(k)).length;
        return { product: p, matches, ratio: keywords.length > 0 ? matches / keywords.length : 0 };
      });

      // Require at least 50% keyword match to filter out weak/irrelevant results
      const minRatio = keywords.length <= 2 ? 0.5 : 0.5;
      const results = scored
        .filter(r => r.matches > 0 && r.ratio >= minRatio)
        .sort((a, b) => b.matches - a.matches)
        .slice(0, 3)
        .map(r => r.product);

      if (results.length === 0) return "No products found matching that search.";

      // Increment inquiry counter
      if (deps.onSearch) {
        deps.onSearch(results.map(p => p.id));
      }

      return results.map(p => {
        const ref = Object.entries(deps.refKeyMap).find(([k, v]) => v.productId === p.id && !v.variantId)?.[0] || 'unknown';
        const imageList = (p.images || []).map((img: string) => 
          (img.startsWith('http') || img.startsWith('/')) ? img : `/uploads/products/${img}`
        ).join(',');
        
        return `[${ref}] ${p.name}: ${p.price} DA - ${p.description || 'No description'}${imageList ? `\nIMAGES:${imageList}` : ''}`;
      }).join('\n');
    },
    {
      name: 'search_products',
      description: 'Search the product catalog for specific items or categories.',
      schema: z.object({
        query: z.string().describe('The search query (e.g., "red dress", "iphone")'),
      }),
    }
  );
}

/**
 * Tool to get detailed information about a product or variant.
 */
export function createGetProductDetailsTool(deps: CartToolDeps) {
  return tool(
    async ({ ref }: { ref: string }) => {
      const mapping = deps.refKeyMap[ref];
      if (!mapping) return `Error: Invalid product reference "${ref}".`;

      const product = deps.products.find(p => p.id === mapping.productId);
      if (!product) return `Error: Product not found.`;

      // Increment inquiry counter
      if (deps.onSearch) {
        deps.onSearch([product.id]);
      }

      let details = `Product: ${product.name}\nDescription: ${product.description || 'N/A'}\nBase Price: ${product.price} DA`;

      if (product.offer && product.discount > 0) {
        const discountStr = product.discountType === 'percentage' ? `${product.discount}%` : `${product.discount} DA`;
        details += `\nSpecial Offer: ${discountStr} off`;
      }

      if (product.variants && product.variants.length > 0) {
        details += `\nAvailable Variants:`;
        product.variants.forEach((v, idx) => {
          const charStr = Object.entries(v.characteristics).map(([k, val]) => `${k}: ${val}`).join(', ');
          details += `\n- [${ref}.v${idx + 1}] ${charStr}: ${v.price} DA (${v.available ? 'Available' : 'Out of Stock'})`;
        });
      }

      const imageList = (product.images || []).map((img: string) => 
        (img.startsWith('http') || img.startsWith('/')) ? img : `/uploads/products/${img}`
      ).join(',');
      
      if (imageList) {
        details += `\nIMAGES:${imageList}`;
      }

      return details;
    },
    {
      name: 'get_product_details',
      description: 'Get full details about a product including variants, prices, and availability using its reference (e.g., p1, p2).',
      schema: z.object({
        ref: z.string().describe('The product reference code (e.g., p1, p2)'),
      }),
    }
  );
}

/**
 * Tool to add an item to the cart.
 */
export function createAddToCartTool(deps: CartToolDeps) {
  return tool(
    async ({ ref, quantity }: { ref: string; quantity: number }) => {
      const mapping = deps.refKeyMap[ref];
      if (!mapping) return `Error: Invalid product reference "${ref}".`;

      const product = deps.products.find(p => p.id === mapping.productId);
      if (!product) return `Error: Product not found.`;

      // NEW: Force variant selection if product has variants
      if (!mapping.variantId && product.variants && product.variants.length > 0) {
        return `Error: "${product.name}" has multiple variants (e.g., sizes, colors). You MUST ask the customer for their preference first, then use the specific variant reference (like ${ref}.v1) once they choose.`;
      }

      let unitPrice = Number(product.price);
      let variantName = '';
      let discountAmount = 0;
      let hadOffer = false;

      if (mapping.variantId) {
        const variant = product.variants?.find(v => v.id === mapping.variantId);
        if (!variant) return `Error: Variant not found.`;
        unitPrice = Number(variant.price);
        variantName = Object.values(variant.characteristics).join(', ');
      }

      // Calculate discount
      if (product.offer && product.discount > 0) {
        hadOffer = true;
        if (product.discountType === 'percentage') {
          discountAmount = (unitPrice * Number(product.discount)) / 100;
        } else {
          discountAmount = Math.min(Number(product.discount), unitPrice);
        }
      }

      const lineTotal = (unitPrice - discountAmount) * quantity;

      const newItem: CartItem = {
        productId: product.id,
        variantId: mapping.variantId,
        productName: product.name,
        variantName,
        quantity,
        unitPrice,
        discountAmount,
        lineTotal,
        hadOffer
      };

      deps.cart.push(newItem);
      return `Added ${quantity}x ${product.name} ${variantName ? `(${variantName})` : ''} to cart.`;
    },
    {
      name: 'add_to_cart',
      description: 'Add a product or variant to the cart using its reference code (e.g., p1, p1.v1).',
      schema: z.object({
        ref: z.string().describe('The reference code from the catalog (e.g., p1, p2.v1)'),
        quantity: z.number().default(1).describe('How many to add'),
      }),
    }
  );
}

/**
 * Tool to remove an item from the cart.
 */
export function createRemoveFromCartTool(deps: CartToolDeps) {
  return tool(
    async ({ index }: { index: number }) => {
      if (index < 0 || index >= deps.cart.length) return `Error: Invalid cart index ${index}.`;
      const removed = deps.cart.splice(index, 1)[0];
      return `Removed ${removed.productName} from cart.`;
    },
    {
      name: 'remove_from_cart',
      description: 'Remove an item from the cart by its index (0-based).',
      schema: z.object({
        index: z.number().describe('The 0-based index of the item to remove'),
      }),
    }
  );
}

/**
 * Tool to modify an item in the cart.
 */
export function createModifyCartItemTool(deps: CartToolDeps) {
  return tool(
    async ({ index, quantity }: { index: number; quantity: number }) => {
      if (index < 0 || index >= deps.cart.length) return `Error: Invalid cart index ${index}.`;
      const item = deps.cart[index];

      if (quantity === 0) {
        deps.cart.splice(index, 1);
        return `Removed ${item.productName} from cart.`;
      }

      item.quantity = quantity;
      item.lineTotal = (item.unitPrice - item.discountAmount) * quantity;
      return `Updated ${item.productName} quantity to ${quantity}.`;
    },
    {
      name: 'modify_cart_item',
      description: 'Change the quantity of an item already in the cart. Set quantity to 0 to remove it.',
      schema: z.object({
        index: z.number().describe('The 0-based index of the item to modify'),
        quantity: z.number().min(0).describe('The new quantity (0 to remove)'),
      }),
    }
  );
}
