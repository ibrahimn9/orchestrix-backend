import { z } from 'zod';
import { tool } from '@langchain/core/tools';
import { CartItem } from '../graph/state';
import { Product } from '../../products/entities/product.entity';
import { ProductVariant } from '../../products/entities/product-variant.entity';

export interface CartToolDeps {
  cart: CartItem[];
  products: Product[];
  refKeyMap: Record<string, { productId: string; variantId?: string }>;
  onSearch?: (productIds: string[]) => void;
}

const hasOptions = (p: Product) => (p.options?.length ?? 0) > 0;

/** "2 500 DA" or "2 500 DA (au lieu de 3 200 DA)" */
function priceLabel(price: number | string, compareAt?: number | string | null) {
  const p = Number(price);
  const c = compareAt != null ? Number(compareAt) : 0;
  return c > p ? `${p} DA (on sale, was ${c} DA)` : `${p} DA`;
}

function stockLabel(product: Product, v: ProductVariant) {
  if (!product.trackInventory) return 'Available';
  if (v.quantity <= 0) return 'Out of Stock';
  return v.quantity <= 5 ? `Only ${v.quantity} left` : 'Available';
}

/** The variant a ref points to: an explicit variant, or the single default variant of a simple product */
function resolveVariant(product: Product, variantId?: string): ProductVariant | undefined {
  if (variantId) return product.variants?.find((v) => v.id === variantId);
  return !hasOptions(product) && product.variants?.length === 1 ? product.variants[0] : undefined;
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
        const ref = Object.entries(deps.refKeyMap).find(([k, v]) => v.productId === p.id && !k.includes('.'))?.[0] || 'unknown';
        const imageList = (p.images || []).map((img: string) => 
          (img.startsWith('http') || img.startsWith('/')) ? img : `/uploads/products/${img}`
        ).join(',');
        
        return `[${ref}] ${p.name}: ${hasOptions(p) ? 'from ' : ''}${priceLabel(p.price, p.compareAtPrice)} - ${p.description || 'No description'}${imageList ? `\nIMAGES:${imageList}` : ''}`;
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

      let details = `Product: ${product.name}\nDescription: ${product.description || 'N/A'}`;

      if (hasOptions(product)) {
        details += `\nThe customer must choose: ${product.options.map((o) => `${o.name} (${o.values.join(', ')})`).join('; ')}`;
        details += `\nVariants:`;
        product.variants.forEach((v, idx) => {
          const charStr = Object.entries(v.characteristics).map(([k, val]) => `${k}: ${val}`).join(', ');
          details += `\n- [${ref.split('.')[0]}.v${idx + 1}] ${charStr}: ${priceLabel(v.price, v.compareAtPrice)} (${stockLabel(product, v)})`;
        });
      } else {
        const v = resolveVariant(product);
        details += `\nPrice: ${priceLabel(v?.price ?? product.price, v?.compareAtPrice ?? product.compareAtPrice)}`;
        if (v) details += `\nStock: ${stockLabel(product, v)}`;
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

      // Force variant selection if the product has options (size, color...)
      if (!mapping.variantId && hasOptions(product)) {
        return `Error: "${product.name}" comes in several options (${product.options.map((o) => o.name).join(', ')}). You MUST ask the customer for their preference first, then use the specific variant reference (like ${ref}.v1) once they choose.`;
      }

      const variant = resolveVariant(product, mapping.variantId);
      if (!variant) return `Error: Variant not found.`;

      // Check stock now rather than failing when the order is placed
      const alreadyInCart = deps.cart
        .filter((i) => i.variantId === variant.id)
        .reduce((sum, i) => sum + i.quantity, 0);
      if (product.trackInventory && variant.quantity < alreadyInCart + quantity) {
        const left = Math.max(0, variant.quantity - alreadyInCart);
        return left === 0
          ? `Error: "${product.name}" is out of stock in this option. Suggest another option or product.`
          : `Error: Only ${left} left of "${product.name}" in this option. Ask the customer if ${left} is OK.`;
      }

      const unitPrice = Number(variant.price);
      const variantName = Object.values(variant.characteristics).join(', ');
      // Sale prices are already in the price (compare-at = old price), no extra discount
      const discountAmount = 0;
      const hadOffer = variant.compareAtPrice != null && Number(variant.compareAtPrice) > unitPrice;
      const lineTotal = unitPrice * quantity;

      const newItem: CartItem = {
        productId: product.id,
        variantId: variant.id,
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

      const product = deps.products.find((p) => p.id === item.productId);
      const variant = product && resolveVariant(product, item.variantId);
      if (product?.trackInventory && variant && variant.quantity < quantity) {
        return `Error: Only ${variant.quantity} left of "${item.productName}". Ask the customer if ${variant.quantity} is OK.`;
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
