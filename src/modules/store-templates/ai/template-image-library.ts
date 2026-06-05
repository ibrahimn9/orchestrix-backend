/**
 * Curated image library for AI-generated templates.
 *
 * gpt-4o-mini cannot reliably produce working image URLs — it hallucinates
 * broken / non-existent Unsplash links. To avoid that, the AI is only allowed to
 * reference an image by its KEY (e.g. "fashion_hero_1"). The backend then resolves
 * that key to a real, verified Unsplash URL here. If the AI ever returns a key we
 * don't know, we fall back to a sane default for its sector.
 *
 * All URLs use the stable Unsplash CDN form:
 *   https://images.unsplash.com/photo-<id>?auto=format&fit=crop&w=<w>&q=80
 * Photo IDs below are real, long-lived Unsplash photos.
 */

export type ImageSector =
  | 'fashion'
  | 'electronics'
  | 'food'
  | 'beauty'
  | 'sport'
  | 'general';

export type ImageRole = 'hero' | 'banner' | 'editorial' | 'about';

interface LibraryImage {
  /** Stable key the AI references. */
  key: string;
  sector: ImageSector;
  role: ImageRole;
  /** Raw Unsplash photo id (the part after `photo-`). */
  photoId: string;
  /** Short human description to help the AI choose. */
  description: string;
}

const UNSPLASH = (photoId: string, width = 1920) =>
  `https://images.unsplash.com/photo-${photoId}?auto=format&fit=crop&w=${width}&q=80`;

/**
 * The verified pool. Every photoId here has been chosen as a long-lived,
 * topically-relevant Unsplash photo. Add more freely — keys must stay unique.
 */
export const IMAGE_LIBRARY: LibraryImage[] = [
  // ── FASHION / MODE ────────────────────────────────────────────────────────
  { key: 'fashion_hero_1', sector: 'fashion', role: 'hero', photoId: '1441984904996-e0b6ba687e04', description: 'Clothing rack in a bright boutique' },
  { key: 'fashion_hero_2', sector: 'fashion', role: 'hero', photoId: '1490481651871-ab68de25d43d', description: 'Two models in stylish outfits' },
  { key: 'fashion_hero_3', sector: 'fashion', role: 'hero', photoId: '1483985988355-763728e1935b', description: 'Woman shopping with bags' },
  { key: 'fashion_banner_1', sector: 'fashion', role: 'banner', photoId: '1445205170230-053b83016050', description: 'Folded clothes and accessories flat lay' },
  { key: 'fashion_editorial_1', sector: 'fashion', role: 'editorial', photoId: '1469334031218-e382a71b716b', description: 'Minimal fashion editorial portrait' },
  { key: 'fashion_about_1', sector: 'fashion', role: 'about', photoId: '1567401893414-76b7b1e5a7a5', description: 'Tailor working on garment' },

  // ── ELECTRONICS / ÉLECTRONIQUE ────────────────────────────────────────────
  { key: 'electronics_hero_1', sector: 'electronics', role: 'hero', photoId: '1498049794561-7780e7231661', description: 'Modern gadgets on a desk' },
  { key: 'electronics_hero_2', sector: 'electronics', role: 'hero', photoId: '1517336714731-489689fd1ca8', description: 'Laptop and devices workspace' },
  { key: 'electronics_hero_3', sector: 'electronics', role: 'hero', photoId: '1593642632823-8f785ba67e45', description: 'Person using sleek laptop' },
  { key: 'electronics_banner_1', sector: 'electronics', role: 'banner', photoId: '1526738549149-8e07eca6c147', description: 'Smartphone close-up dark background' },
  { key: 'electronics_editorial_1', sector: 'electronics', role: 'editorial', photoId: '1550009158-9ebf69173e03', description: 'Tech accessories arranged neatly' },
  { key: 'electronics_about_1', sector: 'electronics', role: 'about', photoId: '1531297484001-80022131f5a1', description: 'Modern tech product on gradient' },

  // ── FOOD / ALIMENTATION ───────────────────────────────────────────────────
  { key: 'food_hero_1', sector: 'food', role: 'hero', photoId: '1498837167922-ddd27525d352', description: 'Fresh vegetables and groceries' },
  { key: 'food_hero_2', sector: 'food', role: 'hero', photoId: '1504674900247-0877df9cc836', description: 'Plated gourmet meal' },
  { key: 'food_hero_3', sector: 'food', role: 'hero', photoId: '1467003909585-2f8a72700288', description: 'Healthy bowl of food' },
  { key: 'food_banner_1', sector: 'food', role: 'banner', photoId: '1490645935967-10de6ba17061', description: 'Colorful healthy food flat lay' },
  { key: 'food_editorial_1', sector: 'food', role: 'editorial', photoId: '1556910103-1c02745aae4d', description: 'Artisan bakery bread' },
  { key: 'food_about_1', sector: 'food', role: 'about', photoId: '1556909114-f6e7ad7d3136', description: 'Fresh ingredients on table' },

  // ── BEAUTY / BEAUTÉ ───────────────────────────────────────────────────────
  { key: 'beauty_hero_1', sector: 'beauty', role: 'hero', photoId: '1596462502278-27bfdc403348', description: 'Cosmetic bottles soft tones' },
  { key: 'beauty_hero_2', sector: 'beauty', role: 'hero', photoId: '1522335789203-aabd1fc54bc9', description: 'Skincare products and flowers' },
  { key: 'beauty_hero_3', sector: 'beauty', role: 'hero', photoId: '1571781926291-c477ebfd024b', description: 'Woman applying skincare' },
  { key: 'beauty_banner_1', sector: 'beauty', role: 'banner', photoId: '1556228720-195a672e8a03', description: 'Makeup palette flat lay' },
  { key: 'beauty_editorial_1', sector: 'beauty', role: 'editorial', photoId: '1487412947147-5cebf100ffc2', description: 'Elegant beauty portrait' },
  { key: 'beauty_about_1', sector: 'beauty', role: 'about', photoId: '1570172619644-dfd03ed5d881', description: 'Natural cosmetics ingredients' },

  // ── SPORT ─────────────────────────────────────────────────────────────────
  { key: 'sport_hero_1', sector: 'sport', role: 'hero', photoId: '1517649763962-0c623066013b', description: 'Athlete running outdoors' },
  { key: 'sport_hero_2', sector: 'sport', role: 'hero', photoId: '1571019613454-1cb2f99b2d8b', description: 'Gym workout equipment' },
  { key: 'sport_hero_3', sector: 'sport', role: 'hero', photoId: '1461896836934-ffe607ba8211', description: 'Running shoes in motion' },
  { key: 'sport_banner_1', sector: 'sport', role: 'banner', photoId: '1556817411-31ae72fa3ea0', description: 'Sport gear flat lay' },
  { key: 'sport_editorial_1', sector: 'sport', role: 'editorial', photoId: '1534258936925-c58bed479fcb', description: 'Fitness lifestyle action shot' },
  { key: 'sport_about_1', sector: 'sport', role: 'about', photoId: '1517838277536-f5f99be501cd', description: 'Team sport training' },

  // ── GENERAL / AUTRE (fallback, store-agnostic) ────────────────────────────
  { key: 'general_hero_1', sector: 'general', role: 'hero', photoId: '1441986300917-64674bd600d8', description: 'Bright modern retail store' },
  { key: 'general_hero_2', sector: 'general', role: 'hero', photoId: '1556740738-b6a63e27c4df', description: 'Clean product display' },
  { key: 'general_banner_1', sector: 'general', role: 'banner', photoId: '1472851294608-062f824d29cc', description: 'Shopping bags promotional' },
  { key: 'general_editorial_1', sector: 'general', role: 'editorial', photoId: '1486312338219-ce68d2c6f44d', description: 'Minimal workspace lifestyle' },
  { key: 'general_about_1', sector: 'general', role: 'about', photoId: '1556761175-b413da4baf72', description: 'Small business team at work' },
];

const BY_KEY = new Map(IMAGE_LIBRARY.map((img) => [img.key, img]));

/** Map free-form seller sector answers (any language) to an ImageSector. */
export function normalizeSector(sectorAnswer?: string): ImageSector {
  const s = (sectorAnswer || '').toLowerCase();
  if (/(mode|fashion|cloth|vêtement|أزياء|ملابس)/.test(s)) return 'fashion';
  if (/(electro|électro|tech|gadget|إلكترون)/.test(s)) return 'electronics';
  if (/(food|aliment|grocery|épicerie|طعام|أغذية|مواد غذائية)/.test(s)) return 'food';
  if (/(beaut|cosmet|cosmétique|skincare|تجميل|جمال)/.test(s)) return 'beauty';
  if (/(sport|fitness|gym|رياضة)/.test(s)) return 'sport';
  return 'general';
}

/**
 * Build the catalogue the AI is allowed to choose from, scoped to the seller's
 * sector (plus general fallbacks). Returned as compact lines for the prompt.
 */
export function getImageCatalogueForPrompt(sector: ImageSector): string {
  const relevant = IMAGE_LIBRARY.filter(
    (img) => img.sector === sector || img.sector === 'general',
  );
  return relevant
    .map((img) => `- ${img.key} (${img.role}): ${img.description}`)
    .join('\n');
}

/**
 * Resolve an AI-provided image key to a real URL. Falls back to a sane default
 * for the role/sector if the key is unknown or missing, so the storefront never
 * gets a broken image.
 */
export function resolveImageKey(
  key: string | undefined,
  sector: ImageSector,
  role: ImageRole,
  width = 1920,
): string {
  if (key && BY_KEY.has(key)) {
    return UNSPLASH(BY_KEY.get(key)!.photoId, width);
  }
  // Fallback: first image matching sector+role, then sector+hero, then general.
  const fallback =
    IMAGE_LIBRARY.find((i) => i.sector === sector && i.role === role) ||
    IMAGE_LIBRARY.find((i) => i.sector === sector && i.role === 'hero') ||
    IMAGE_LIBRARY.find((i) => i.sector === 'general' && i.role === role) ||
    IMAGE_LIBRARY.find((i) => i.sector === 'general' && i.role === 'hero')!;
  return UNSPLASH(fallback.photoId, width);
}

/** True if a key exists in the library. */
export function isKnownImageKey(key: string | undefined): boolean {
  return !!key && BY_KEY.has(key);
}
