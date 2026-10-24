import { Product } from '../../products/entities/product.entity';
import { CartItem } from '../graph/state';

/**
 * Formats the store's product catalog into a YAML-like string for the LLM prompt.
 * Also returns a mapping of ref keys (p1, p2, etc.) to actual product/variant IDs.
 */
/**
 * Formats a light version of the product catalog (refs and names only) for the LLM prompt.
 * This FORCES the agent to use the get_product_details tool to see prices, descriptions, 
 * and availability, ensuring we can track inquiries in the database.
 */
export function formatCatalogAsYaml(products: Product[]) {
  let yaml = 'available_products:\n';
  const refKeyMap: Record<string, { productId: string; variantId?: string }> = {};
  
  products.forEach((product, pIdx) => {
    const pRef = `p${pIdx + 1}`;
    const isSimple = !(product.options?.length) && product.variants?.length === 1;
    // Simple products point straight at their single default variant
    refKeyMap[pRef] = { productId: product.id, variantId: isSimple ? product.variants[0].id : undefined };
    
    yaml += `  - ref: ${pRef}\n`;
    yaml += `    name: "${product.name}"\n`;
    
    // Add variant mappings to refKeyMap (p1.v1, p1.v2, etc.) for products with options
    if (!isSimple && product.variants && product.variants.length > 0) {
      product.variants.forEach((variant, vIdx) => {
        const variantRef = `${pRef}.v${vIdx + 1}`;
        refKeyMap[variantRef] = { productId: product.id, variantId: variant.id };
      });
    }
    
    // We don't list variants or details here to force tool usage
  });
  
  return { yaml, refKeyMap };
}

/**
 * Formats the current cart for a natural language readback.
 */
export function formatCartForReadback(cart: CartItem[]): string {
  if (cart.length === 0) return 'Your cart is empty.';
  
  return cart.map(item => {
    let desc = `${item.quantity}x ${item.productName}`;
    if (item.variantName) {
      desc += ` (${item.variantName})`;
    }
    desc += ` - ${item.lineTotal} DA`;
    return desc;
  }).join('\n');
}
