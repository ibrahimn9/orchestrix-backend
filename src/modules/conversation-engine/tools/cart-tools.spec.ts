import { createAddToCartTool, createGetProductDetailsTool, CartToolDeps } from './cart-tools';
import { formatCatalogAsYaml } from './catalog.tools';
import { Product } from '../../products/entities/product.entity';

const variant = (id: string, characteristics: Record<string, string>, price: number, quantity: number, compareAtPrice: number | null = null) =>
  ({ id, characteristics, price, quantity, compareAtPrice, available: quantity > 0 }) as any;

const perfume = {
  id: 'perfume',
  name: 'Parfum Oud',
  description: 'Oriental',
  price: 2500,
  compareAtPrice: 3200,
  options: [],
  trackInventory: true,
  images: [],
  variants: [variant('perfume-default', {}, 2500, 2, 3200)],
} as unknown as Product;

const shirt = {
  id: 'shirt',
  name: 'T-shirt',
  description: 'Coton',
  price: 1800,
  compareAtPrice: null,
  options: [{ name: 'Taille', values: ['M', 'L'] }],
  trackInventory: true,
  images: [],
  variants: [variant('shirt-m', { Taille: 'M' }, 1800, 0), variant('shirt-l', { Taille: 'L' }, 1900, 5)],
} as unknown as Product;

const dropship = {
  id: 'dropship',
  name: 'Montre',
  description: '',
  price: 900,
  compareAtPrice: null,
  options: [],
  trackInventory: false,
  images: [],
  variants: [variant('dropship-default', {}, 900, 0)],
} as unknown as Product;

function setup() {
  const products = [perfume, shirt, dropship];
  const { refKeyMap } = formatCatalogAsYaml(products);
  const deps: CartToolDeps = { cart: [], products, refKeyMap };
  return { deps, add: createAddToCartTool(deps), details: createGetProductDetailsTool(deps) };
}

describe('AI agent cart tools', () => {
  it('maps a simple product ref straight to its default variant', () => {
    const { deps } = setup();
    expect(deps.refKeyMap.p1).toEqual({ productId: 'perfume', variantId: 'perfume-default' });
    expect(deps.refKeyMap['p1.v1']).toBeUndefined();
    expect(deps.refKeyMap['p2.v2']).toEqual({ productId: 'shirt', variantId: 'shirt-l' });
  });

  it('adds a simple product at its sale price without an extra discount', async () => {
    const { deps, add } = setup();
    await add.invoke({ ref: 'p1', quantity: 1 });
    expect(deps.cart[0]).toMatchObject({ variantId: 'perfume-default', unitPrice: 2500, discountAmount: 0, lineTotal: 2500, hadOffer: true });
  });

  it('asks for a choice when the product has options', async () => {
    const { deps, add } = setup();
    const res = await add.invoke({ ref: 'p2', quantity: 1 });
    expect(res).toContain('Taille');
    expect(deps.cart).toHaveLength(0);
  });

  it('refuses out-of-stock and over-stock quantities, counting what is already in the cart', async () => {
    const { deps, add } = setup();
    expect(await add.invoke({ ref: 'p2.v1', quantity: 1 })).toContain('out of stock');
    await add.invoke({ ref: 'p1', quantity: 2 });
    expect(await add.invoke({ ref: 'p1', quantity: 1 })).toContain('out of stock');
    expect(deps.cart).toHaveLength(1);
  });

  it('never blocks untracked (dropshipping) products', async () => {
    const { deps, add } = setup();
    await add.invoke({ ref: 'p3', quantity: 10 });
    expect(deps.cart[0]).toMatchObject({ productId: 'dropship', quantity: 10 });
  });

  it('describes the sale price and stock to the agent', async () => {
    const { details } = setup();
    const text = await details.invoke({ ref: 'p1' });
    expect(text).toContain('2500 DA (on sale, was 3200 DA)');
    expect(text).toContain('Only 2 left');
    const shirtText = await details.invoke({ ref: 'p2' });
    expect(shirtText).toContain('[p2.v1] Taille: M');
    expect(shirtText).toContain('Out of Stock');
  });
});
