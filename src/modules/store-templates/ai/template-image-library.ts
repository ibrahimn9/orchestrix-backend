/**
 * Curated stock photos for themes (presets and AI).
 *
 * The AI never writes image URLs (it invents broken links). It either names a
 * key from this library or describes the picture it wants (`imageQuery`), and
 * `ImageLibraryService` resolves that: curated photos matched by tags, photos
 * found earlier on Unsplash/Pexels (cached in the database), or a fresh search.
 *
 * Every photo id below was checked to load and to show what its description
 * says. Avoid shots with visible brand logos. Add freely: keys must stay unique.
 */

export type ImageSector =
  | 'fashion'
  | 'beauty'
  | 'electronics'
  | 'food'
  | 'home'
  | 'sport'
  | 'kids'
  | 'jewelry'
  | 'perfume'
  | 'craft'
  | 'general';

export const IMAGE_SECTORS: ImageSector[] = ['fashion', 'beauty', 'electronics', 'food', 'home', 'sport', 'kids', 'jewelry', 'perfume', 'craft', 'general'];

/** hero = wide background, banner = promo band, editorial = image beside text, about = brand story */
export type ImageRole = 'hero' | 'banner' | 'editorial' | 'about';

export interface LibraryImage {
  key: string;
  sector: ImageSector;
  role: ImageRole;
  photoId: string;
  description: string;
  /** Extra words used to match `imageQuery` requests */
  tags: string[];
}

export const unsplashUrl = (photoId: string, width = 1920) =>
  `https://images.unsplash.com/photo-${photoId}?auto=format&fit=crop&w=${width}&q=80`;

const img = (key: string, sector: ImageSector, role: ImageRole, photoId: string, description: string, tags: string[] = []): LibraryImage => ({
  key,
  sector,
  role,
  photoId,
  description,
  tags,
});

export const IMAGE_LIBRARY: LibraryImage[] = [
  // ── FASHION ───────────────────────────────────────────────────────────────
  img('fashion_hero_1', 'fashion', 'hero', '1441984904996-e0b6ba687e04', 'Bright boutique interior with clothing racks', ['store', 'boutique', 'shop', 'clothes']),
  img('fashion_hero_2', 'fashion', 'hero', '1490481651871-ab68de25d43d', 'Clothes on hangers on a white rail, airy and minimal', ['minimal', 'rail', 'neutral', 'women']),
  img('fashion_hero_3', 'fashion', 'hero', '1483985988355-763728e1935b', 'Woman in a red coat carrying shopping bags', ['shopping', 'woman', 'coat', 'winter']),
  img('fashion_hero_4', 'fashion', 'hero', '1567401893414-76b7b1e5a7a5', 'Wide shop wall of colorful dresses and shirts', ['store', 'dresses', 'colorful', 'collection']),
  img('fashion_hero_5', 'fashion', 'hero', '1445205170230-053b83016050', 'Warm-lit clothing store racks seen through a window', ['store', 'warm', 'night', 'racks']),
  img('fashion_banner_1', 'fashion', 'banner', '1525507119028-ed4c629a60a3', 'Flat lay of jeans, white shirts and red sandals', ['flat lay', 'denim', 'summer', 'casual']),
  img('fashion_banner_2', 'fashion', 'banner', '1489987707025-afc232f7ea0f', 'Row of plain t-shirts in many colors on a rail', ['t-shirts', 'basics', 'colors', 'men']),
  img('fashion_banner_3', 'fashion', 'banner', '1512436991641-6745cdb1723f', 'Rail of neutral-toned shirts and jackets', ['neutral', 'rail', 'jackets']),
  img('fashion_banner_4', 'fashion', 'banner', '1555529669-e69e7aa0ba9a', 'Man browsing jackets on a clothing rail', ['men', 'jackets', 'shopping']),
  img('fashion_editorial_1', 'fashion', 'editorial', '1469334031218-e382a71b716b', 'Woman in a yellow wall portrait, playful summer look', ['woman', 'summer', 'yellow', 'young']),
  img('fashion_editorial_2', 'fashion', 'editorial', '1515886657613-9f3515b0c78f', 'Model in a mustard tracksuit on a sunny court', ['streetwear', 'sport', 'yellow', 'women']),
  img('fashion_editorial_3', 'fashion', 'editorial', '1539109136881-3be0616acf4b', 'Woman in a pastel coat on a city square', ['coat', 'city', 'elegant', 'women']),
  img('fashion_editorial_4', 'fashion', 'editorial', '1485968579580-b6d095142e6e', 'Woman walking in a tartan coat, autumn street', ['coat', 'autumn', 'street']),
  img('fashion_editorial_5', 'fashion', 'editorial', '1496747611176-843222e1e57c', 'Floral summer dress by the sea', ['dress', 'floral', 'summer', 'beach']),
  img('fashion_editorial_6', 'fashion', 'editorial', '1581044777550-4cfa60707c03', 'Woman in a pink ruffled blouse in a field', ['blouse', 'romantic', 'pink', 'women']),
  img('fashion_editorial_7', 'fashion', 'editorial', '1617137968427-85924c800a22', 'Man in a navy suit walking, office building', ['men', 'suit', 'formal', 'office']),
  img('fashion_editorial_8', 'fashion', 'editorial', '1617127365659-c47fa864d8bc', 'Man in a black blazer and sunglasses', ['men', 'blazer', 'black', 'chic']),
  img('fashion_editorial_9', 'fashion', 'editorial', '1503342217505-b0a15ec3261c', 'Young woman in a graphic tee against a pink wall', ['streetwear', 'tee', 'pink', 'youth']),
  img('fashion_editorial_10', 'fashion', 'editorial', '1529139574466-a303027c1d8b', 'Bold street-style portrait with red sweater on teal', ['streetwear', 'bold', 'colorful']),
  img('fashion_about_1', 'fashion', 'about', '1558769132-cb1aea458c5e', 'Knitwear on hangers beside dried pampas grass', ['knitwear', 'neutral', 'cozy', 'minimal']),
  img('fashion_about_2', 'fashion', 'about', '1434389677669-e08b4cac3105', 'Cream knitted top on a hanger, soft light', ['knit', 'handmade', 'cream']),
  img('fashion_about_3', 'fashion', 'about', '1523381210434-271e8be1f52b', 'Sage green shirts on wooden hangers', ['shirts', 'green', 'hangers']),
  img('fashion_about_4', 'fashion', 'about', '1620799140408-edc6dcb6d633', 'White sweatshirt flat lay with sneakers', ['sweatshirt', 'basics', 'flat lay']),
  img('fashion_about_5', 'fashion', 'about', '1542272604-787c3835535d', 'Stacked denim jeans on dark background', ['jeans', 'denim', 'men']),
  img('fashion_about_6', 'fashion', 'about', '1543163521-1bf539c55dd2', 'Patterned high heels on a pastel set', ['shoes', 'heels', 'women', 'colorful']),

  // ── BEAUTY ────────────────────────────────────────────────────────────────
  img('beauty_hero_1', 'beauty', 'hero', '1596462502278-27bfdc403348', 'Makeup brushes and cosmetics flat lay on beige', ['makeup', 'brushes', 'flat lay', 'beige']),
  img('beauty_hero_2', 'beauty', 'hero', '1522335789203-aabd1fc54bc9', 'Eyeshadow palette, powder and lipstick on marble', ['makeup', 'palette', 'marble']),
  img('beauty_hero_3', 'beauty', 'hero', '1612817288484-6f916006741a', 'Natural skincare bottles with herbs and stones', ['skincare', 'natural', 'organic', 'herbs']),
  img('beauty_banner_1', 'beauty', 'banner', '1598440947619-2c35fc9aa908', 'Skincare jars and tubes flat lay', ['skincare', 'creams', 'flat lay']),
  img('beauty_banner_2', 'beauty', 'banner', '1631729371254-42c2892f0e6e', 'Row of white cosmetic bottles with a plant', ['minimal', 'bottles', 'white', 'clean']),
  img('beauty_editorial_1', 'beauty', 'editorial', '1487412947147-5cebf100ffc2', 'Makeup artist applying lipstick, close-up portrait', ['makeup', 'portrait', 'lipstick']),
  img('beauty_editorial_2', 'beauty', 'editorial', '1570172619644-dfd03ed5d881', 'Facial treatment with a clay mask at a spa', ['spa', 'facial', 'mask', 'care']),
  img('beauty_editorial_3', 'beauty', 'editorial', '1608571423902-eed4a5ad8108', 'Amber serum dropper bottle in soft shadows', ['serum', 'oil', 'minimal', 'amber']),
  img('beauty_editorial_4', 'beauty', 'editorial', '1620916566398-39f1143ab7be', 'White cream tube on soft linen', ['cream', 'minimal', 'white']),
  img('beauty_about_1', 'beauty', 'about', '1600857544200-b2f666a9a2ec', 'Handmade soap bars with lavender', ['soap', 'handmade', 'lavender', 'natural']),
  img('beauty_about_2', 'beauty', 'about', '1556228720-195a672e8a03', 'Purple cosmetic tube with a cream swatch', ['cream', 'tube', 'purple']),

  // ── ELECTRONICS ───────────────────────────────────────────────────────────
  img('electronics_hero_1', 'electronics', 'hero', '1498049794561-7780e7231661', 'Headphones, phone and laptop on a white desk', ['gadgets', 'desk', 'minimal', 'white']),
  img('electronics_hero_2', 'electronics', 'hero', '1517336714731-489689fd1ca8', 'Laptop keyboard glowing in purple light', ['laptop', 'neon', 'dark', 'purple']),
  img('electronics_hero_3', 'electronics', 'hero', '1525547719571-a2d4ac8945e2', 'Laptop lid opening with colorful light', ['laptop', 'colorful', 'dark']),
  img('electronics_hero_4', 'electronics', 'hero', '1531297484001-80022131f5a1', 'Laptop half-open in a dark room, glowing edge', ['laptop', 'dark', 'moody']),
  img('electronics_banner_1', 'electronics', 'banner', '1526738549149-8e07eca6c147', 'Phone, cards and accessories flat lay on black', ['accessories', 'flat lay', 'dark']),
  img('electronics_banner_2', 'electronics', 'banner', '1550009158-9ebf69173e03', 'Blue headphones, keyboard and mouse on a desk', ['headphones', 'keyboard', 'desk', 'blue']),
  img('electronics_editorial_1', 'electronics', 'editorial', '1511707171634-5f897ff02aa9', 'Smartphone with apps on a white desk', ['phone', 'smartphone', 'white']),
  img('electronics_editorial_2', 'electronics', 'editorial', '1546868871-7041f2a55e12', 'Smartwatch on a white background', ['watch', 'smartwatch', 'wearable']),
  img('electronics_editorial_3', 'electronics', 'editorial', '1606220945770-b5b6c2c55bf1', 'Wireless earbuds and case in moody light', ['earbuds', 'audio', 'dark']),
  img('electronics_editorial_4', 'electronics', 'editorial', '1583394838336-acd977736f90', 'Black headphones on white', ['headphones', 'audio', 'minimal']),
  img('electronics_editorial_5', 'electronics', 'editorial', '1610945415295-d9bbf067e59c', 'Black smartphone on a dark slate surface', ['phone', 'dark', 'premium']),
  img('electronics_about_1', 'electronics', 'about', '1588872657578-7efd1f1555ed', 'Silver laptop on a white table', ['laptop', 'computer', 'white']),
  img('electronics_about_2', 'electronics', 'about', '1593642634367-d91a135587b5', 'Person working on a laptop in a cafe', ['laptop', 'work', 'lifestyle']),
  img('electronics_about_3', 'electronics', 'about', '1593642632823-8f785ba67e45', 'Laptop with an abstract screen on a desk', ['laptop', 'screen', 'desk']),

  // ── FOOD ──────────────────────────────────────────────────────────────────
  img('food_hero_1', 'food', 'hero', '1498837167922-ddd27525d352', 'Market display of fresh vegetables and pulses', ['market', 'vegetables', 'fresh', 'grocery']),
  img('food_hero_2', 'food', 'hero', '1504674900247-0877df9cc836', 'Plates of grilled meat and salads from above', ['meal', 'restaurant', 'grill']),
  img('food_hero_3', 'food', 'hero', '1517433670267-08bbd4be890f', 'Bakery counter full of bread and pastries', ['bakery', 'bread', 'pastries', 'shop']),
  img('food_hero_4', 'food', 'hero', '1506368249639-73a05d6f6488', 'Spices in wooden spoons with chillies and herbs', ['spices', 'herbs', 'cooking']),
  img('food_banner_1', 'food', 'banner', '1490645935967-10de6ba17061', 'Healthy bowl with eggs and avocado on wood', ['healthy', 'bowl', 'breakfast']),
  img('food_banner_2', 'food', 'banner', '1558961363-fa8fdf82db35', 'Chocolate chip cookies in a basket', ['cookies', 'sweets', 'baking']),
  img('food_banner_3', 'food', 'banner', '1546069901-ba9599a7e63c', 'Colorful salad bowl with salmon', ['salad', 'healthy', 'bowl']),
  img('food_editorial_1', 'food', 'editorial', '1509440159596-0249088772ff', 'Rustic loaves of bread with wheat', ['bread', 'artisan', 'wheat', 'bakery']),
  img('food_editorial_2', 'food', 'editorial', '1578985545062-69928b1d9587', 'Chocolate layer cake with ganache drip', ['cake', 'chocolate', 'pastry']),
  img('food_editorial_3', 'food', 'editorial', '1488477181946-6428a0291777', 'Strawberry desserts in small jars', ['dessert', 'strawberry', 'sweet']),
  img('food_editorial_4', 'food', 'editorial', '1484723091739-30a097e8f929', 'French toast with banana and blueberries', ['breakfast', 'sweet', 'brunch']),
  img('food_editorial_5', 'food', 'editorial', '1551024506-0bccd828d307', 'Caramel poured over ice cream on black', ['dessert', 'caramel', 'dark']),
  img('food_about_1', 'food', 'about', '1556909114-f6e7ad7d3136', 'Couple cooking together in a bright kitchen', ['kitchen', 'cooking', 'family']),
  img('food_about_2', 'food', 'about', '1577219491135-ce391730fb2c', 'Chef plating a dish under copper lamps', ['chef', 'restaurant', 'craft']),
  img('food_about_3', 'food', 'about', '1467003909585-2f8a72700288', 'Plated salmon with salsa, restaurant style', ['dish', 'fish', 'gourmet']),

  // ── HOME & DECOR ──────────────────────────────────────────────────────────
  img('home_hero_1', 'home', 'hero', '1586023492125-27b2c045efd7', 'Living room with a yellow armchair and art', ['living room', 'armchair', 'modern', 'interior']),
  img('home_hero_2', 'home', 'hero', '1616486338812-3dadae4b4ace', 'Bright beige living room with sofa and decor', ['living room', 'neutral', 'sofa']),
  img('home_hero_3', 'home', 'hero', '1513694203232-719a280e022f', 'Airy room with plants, sofa and floor lamp', ['room', 'plants', 'minimal']),
  img('home_banner_1', 'home', 'banner', '1555041469-a586c61ea9bc', 'Green velvet sofa against a white wall', ['sofa', 'furniture', 'green']),
  img('home_banner_2', 'home', 'banner', '1524758631624-e2822e304c36', 'Modern lounge with chairs and big windows', ['furniture', 'chairs', 'office']),
  img('home_editorial_1', 'home', 'editorial', '1493663284031-b7e3aefcae8e', 'Grey sofa with teal cushions in a sunlit room', ['sofa', 'cushions', 'cozy']),
  img('home_editorial_2', 'home', 'editorial', '1578749556568-bc2c40e68b61', 'Stacked blue ceramic plates and bowls', ['tableware', 'ceramics', 'kitchen']),
  img('home_about_1', 'home', 'about', '1565193566173-7a0ee3dbe261', 'Grey ceramic vases with dried flowers', ['vases', 'decor', 'minimal']),

  // ── SPORT ─────────────────────────────────────────────────────────────────
  img('sport_hero_1', 'sport', 'hero', '1517649763962-0c623066013b', 'Cycling race pack on a road', ['cycling', 'race', 'outdoor']),
  img('sport_hero_2', 'sport', 'hero', '1571019613454-1cb2f99b2d8b', 'Woman doing crunches on a mat at home', ['fitness', 'home workout', 'women']),
  img('sport_hero_3', 'sport', 'hero', '1461896836934-ffe607ba8211', 'Sprinter in the starting blocks on a track', ['running', 'track', 'athlete']),
  img('sport_hero_4', 'sport', 'hero', '1534438327276-14e5300c3a48', 'Gym floor with rows of dumbbells', ['gym', 'dumbbells', 'equipment']),
  img('sport_banner_1', 'sport', 'banner', '1556817411-31ae72fa3ea0', 'Athlete lifting a barbell on a dark floor', ['weightlifting', 'barbell', 'strength']),
  img('sport_banner_2', 'sport', 'banner', '1517836357463-d25dfeac3438', 'Close-up of a barbell deadlift', ['gym', 'barbell', 'training']),
  img('sport_editorial_1', 'sport', 'editorial', '1534258936925-c58bed479fcb', 'Battle ropes training in a gym', ['training', 'crossfit', 'gym']),
  img('sport_editorial_2', 'sport', 'editorial', '1544367567-0f2fcb009e0b', 'Yoga pose silhouette at sunset by the sea', ['yoga', 'wellness', 'sunset']),
  img('sport_editorial_3', 'sport', 'editorial', '1460353581641-37baddab0fa2', 'Grey running sneaker on asphalt', ['sneakers', 'shoes', 'running']),
  img('sport_about_1', 'sport', 'about', '1517838277536-f5f99be501cd', 'Hands gripping a barbell, gym close-up', ['gym', 'strength', 'grip']),

  // ── KIDS ──────────────────────────────────────────────────────────────────
  img('kids_hero_1', 'kids', 'hero', '1558060370-d644479cb6f7', 'Shelves crowded with colorful toys and figures', ['toys', 'colorful', 'play']),
  img('kids_editorial_1', 'kids', 'editorial', '1503454537195-1dcabb73ffb9', 'Smiling little girl with painted face', ['child', 'happy', 'play']),
  img('kids_editorial_2', 'kids', 'editorial', '1515488042361-ee00e0ddd4e4', 'Baby playing with soft toys on a white rug', ['baby', 'toys', 'soft']),

  // ── JEWELRY & ACCESSORIES ─────────────────────────────────────────────────
  img('jewelry_hero_1', 'jewelry', 'hero', '1515562141207-7a88fb7ce338', 'Pearl necklace in an open jewelry box', ['pearls', 'necklace', 'luxury', 'gift']),
  img('jewelry_banner_1', 'jewelry', 'banner', '1608042314453-ae338d80c427', 'Gold rings with colored stones on a pebble', ['rings', 'gold', 'stones']),
  img('jewelry_editorial_1', 'jewelry', 'editorial', '1535632066927-ab7c9ab60908', 'Sapphire earrings on a green leaf', ['earrings', 'sapphire', 'luxury']),
  img('jewelry_editorial_2', 'jewelry', 'editorial', '1599643478518-a784e5dc4c8f', 'Gold necklace pendant in warm light', ['necklace', 'gold', 'pendant']),
  img('jewelry_editorial_3', 'jewelry', 'editorial', '1611591437281-460bfbe1220a', 'Rose-gold bracelet on a pink background', ['bracelet', 'rose gold', 'pink']),
  img('jewelry_editorial_4', 'jewelry', 'editorial', '1522312346375-d1a52e2b99b3', 'Rose-gold watch on a teal knit', ['watch', 'accessories', 'rose gold']),
  img('jewelry_about_1', 'jewelry', 'about', '1584917865442-de89df76afd3', 'Red leather handbag on a stand', ['handbag', 'bag', 'leather', 'red']),
  img('jewelry_about_2', 'jewelry', 'about', '1523275335684-37898b6baf30', 'White minimalist watch on white', ['watch', 'minimal', 'white']),

  // ── PERFUME ───────────────────────────────────────────────────────────────
  img('perfume_hero_1', 'perfume', 'hero', '1608571423902-eed4a5ad8108', 'Amber glass bottle on a wooden stand, soft shadows', ['fragrance', 'oil', 'amber', 'minimal']),
  img('perfume_editorial_1', 'perfume', 'editorial', '1631729371254-42c2892f0e6e', 'Minimal white bottles with a green plant', ['fragrance', 'minimal', 'white']),

  // ── CRAFT & ALGERIAN HERITAGE ─────────────────────────────────────────────
  img('craft_hero_1', 'craft', 'hero', '1539020140153-e479b8c22e70', 'Ornate zellige fountain arches, North African tilework', ['zellige', 'tiles', 'heritage', 'maghreb', 'traditional']),
  img('craft_hero_2', 'craft', 'hero', '1489749798305-4fea3ae63d43', 'Desert kasbah village with mountains and palms', ['desert', 'sahara', 'village', 'heritage']),
  img('craft_editorial_1', 'craft', 'editorial', '1610701596007-11502861dcfa', 'Handmade ceramic cups in cream and sand tones', ['ceramics', 'handmade', 'pottery', 'cups']),
  img('craft_editorial_2', 'craft', 'editorial', '1565193566173-7a0ee3dbe261', 'Matte ceramic vases with dried stems', ['ceramics', 'vases', 'handmade']),
  img('craft_about_1', 'craft', 'about', '1578749556568-bc2c40e68b61', 'Handmade blue ceramic plates stacked on wood', ['ceramics', 'tableware', 'artisan']),
  img('craft_about_2', 'craft', 'about', '1600857544200-b2f666a9a2ec', 'Handmade soap bars tied with string and lavender', ['soap', 'handmade', 'artisan']),

  // ── GENERAL ───────────────────────────────────────────────────────────────
  img('general_hero_1', 'general', 'hero', '1441986300917-64674bd600d8', 'Concept store with clothing, shelves and lamps', ['store', 'retail', 'shop']),
  img('general_hero_2', 'general', 'hero', '1556740738-b6a63e27c4df', 'Shop owner at a modern checkout counter', ['small business', 'checkout', 'shop']),
  img('general_banner_1', 'general', 'banner', '1472851294608-062f824d29cc', 'Open sign hanging on a shop door', ['open', 'shop', 'store front']),
  img('general_banner_2', 'general', 'banner', '1549465220-1a8b9238cd48', 'Pink gift box with gold ribbon and confetti', ['gift', 'present', 'celebration', 'offer']),
  img('general_banner_3', 'general', 'banner', '1607082348824-0a96f2a4b9da', 'Black and red shopping bags from above', ['shopping', 'bags', 'sale']),
  img('general_banner_4', 'general', 'banner', '1607083206869-4c7672e72a8a', 'Sale tags with gift bows on black', ['sale', 'promotion', 'discount', 'black friday']),
  img('general_editorial_1', 'general', 'editorial', '1486312338219-ce68d2c6f44d', 'Hands typing on a laptop', ['online', 'laptop', 'work']),
  img('general_editorial_2', 'general', 'editorial', '1563013544-824ae1b704d3', 'Hand holding a card while shopping online on a laptop', ['online shopping', 'order', 'laptop']),
  img('general_editorial_3', 'general', 'editorial', '1556742049-0cfed4f6a45d', 'Customer paying by phone at a shop counter', ['shop', 'customer', 'service']),
  img('general_about_1', 'general', 'about', '1556761175-b413da4baf72', 'Small team working together in an office', ['team', 'office', 'business']),
  img('general_about_2', 'general', 'about', '1580913428735-bd3c269d6a82', 'Grocery store aisle with fresh produce', ['grocery', 'supermarket', 'produce']),
];

const BY_KEY = new Map(IMAGE_LIBRARY.map((i) => [i.key, i]));

/** Map free-form seller sector answers (any language) to an ImageSector. */
export function normalizeSector(sectorAnswer?: string): ImageSector {
  const s = (sectorAnswer || '').toLowerCase();
  if (/(bijou|jewel|accessoir|montre|watch|مجوهرات|إكسسوار)/.test(s)) return 'jewelry';
  if (/(parfum|perfume|fragrance|عطر|عطور)/.test(s)) return 'perfume';
  if (/(enfant|kid|child|bébé|baby|jouet|toy|أطفال|ألعاب)/.test(s)) return 'kids';
  if (/(maison|home|décor|decor|meuble|furniture|cuisine|منزل|ديكور|أثاث)/.test(s)) return 'home';
  if (/(artisan|craft|handmade|tradition|poterie|céramique|حرف|تقليدي)/.test(s)) return 'craft';
  if (/(mode|fashion|cloth|vêtement|hijab|chaussure|shoe|أزياء|ملابس)/.test(s)) return 'fashion';
  if (/(electro|électro|tech|gadget|phone|téléphone|إلكترون|هاتف)/.test(s)) return 'electronics';
  if (/(food|aliment|grocery|épicerie|pâtisserie|bakery|sweet|طعام|أغذية|مواد غذائية|حلويات)/.test(s)) return 'food';
  if (/(beaut|cosmet|cosmétique|skincare|soin|تجميل|جمال)/.test(s)) return 'beauty';
  if (/(sport|fitness|gym|رياضة)/.test(s)) return 'sport';
  return 'general';
}

/** Library lines the AI may pick from: the seller's sector plus general shots. */
export function getImageCatalogueForPrompt(sector: ImageSector): string {
  return IMAGE_LIBRARY.filter((i) => i.sector === sector || i.sector === 'general')
    .map((i) => `- ${i.key} (${i.role}): ${i.description}`)
    .join('\n');
}

/**
 * Resolve a library key to a URL. Unknown keys fall back to the sector's image
 * for that role (then hero, then general), so the store never shows a broken image.
 */
export function resolveImageKey(key: string | undefined, sector: ImageSector, role: ImageRole, width = 1920): string {
  if (key && BY_KEY.has(key)) return unsplashUrl(BY_KEY.get(key)!.photoId, width);
  const fallback =
    IMAGE_LIBRARY.find((i) => i.sector === sector && i.role === role) ||
    IMAGE_LIBRARY.find((i) => i.sector === sector && i.role === 'hero') ||
    IMAGE_LIBRARY.find((i) => i.sector === 'general' && i.role === role) ||
    IMAGE_LIBRARY.find((i) => i.sector === 'general' && i.role === 'hero')!;
  return unsplashUrl(fallback.photoId, width);
}

export function isKnownImageKey(key: string | undefined): boolean {
  return !!key && BY_KEY.has(key);
}

export function libraryImage(key: string | undefined): LibraryImage | undefined {
  return key ? BY_KEY.get(key) : undefined;
}
