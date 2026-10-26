/**
 * Ready-made themes shown in the theme gallery. Each one is a distinct design
 * (palette, type pairing, shape language, header/footer and section mix), not
 * a recolor. Texts use "{store}" for the store name; on activation the AI
 * rewrites every text for the seller's store (see personalizeTexts).
 *
 * Configs must pass validateAiTemplateConfig (a hero and a featured_products
 * section are required). Images are curated library keys.
 */
import { unsplashUrl, libraryImage } from '../ai/template-image-library';

type Ml = { en: string; fr: string; ar: string; default_lang: 'fr' };
const ml = (en: string, fr: string, ar: string): Ml => ({ en, fr, ar, default_lang: 'fr' });
const btn = (text: Ml, link = '#products') => ({ text, link });
const photo = (key: string, width = 1920) => {
  const image = libraryImage(key);
  if (!image) throw new Error(`Unknown library image ${key}`);
  return unsplashUrl(image.photoId, width);
};

interface Palette {
  primary: string;
  accent: string;
  background: string;
  backgroundSecondary: string;
  text: string;
  textSecondary: string;
  border: string;
  buttonPrimary?: string;
}

const colors = (p: Palette) => ({
  ...p,
  primaryDark: p.primary,
  primaryLight: p.accent,
  secondary: p.backgroundSecondary,
  backgroundTertiary: p.backgroundSecondary,
  textLight: p.textSecondary,
  borderLight: p.border,
  buttonPrimary: p.buttonPrimary ?? p.primary,
  buttonPrimaryHover: p.buttonPrimary ?? p.primary,
  buttonSecondary: p.background,
  buttonSecondaryHover: p.backgroundSecondary,
  success: '#16a34a',
  warning: '#f59e0b',
  error: '#dc2626',
  info: '#0284c7',
  overlay: 'rgba(0,0,0,0.45)',
  shadow: 'rgba(0,0,0,0.08)',
});

// Shared copy blocks
const COD_BADGES = [
  { icon: 'cash', label: ml('Cash on delivery', 'Paiement à la livraison', 'الدفع عند الاستلام') },
  { icon: 'truck', label: ml('Delivery to 58 wilayas', 'Livraison 58 wilayas', 'توصيل إلى 58 ولاية') },
  { icon: 'return', label: ml('Easy exchanges', 'Échange facile', 'استبدال سهل') },
  { icon: 'support', label: ml('Support on WhatsApp', 'Support WhatsApp', 'دعم عبر واتساب') },
];

const FAQ_ITEMS = [
  {
    question: ml('How do I pay?', 'Comment payer ?', 'كيف أدفع؟'),
    answer: ml(
      'You pay in cash when your order arrives. No card needed.',
      'Vous payez en espèces à la réception de votre commande. Aucune carte nécessaire.',
      'تدفع نقدًا عند استلام طلبك. لا حاجة لبطاقة بنكية.',
    ),
  },
  {
    question: ml('How long does delivery take?', 'Quels sont les délais de livraison ?', 'كم يستغرق التوصيل؟'),
    answer: ml(
      'Usually 24 to 72 hours depending on your wilaya. We call you to confirm before shipping.',
      'Généralement 24 à 72 heures selon votre wilaya. Nous vous appelons pour confirmer avant l’envoi.',
      'عادة من 24 إلى 72 ساعة حسب ولايتك. نتصل بك لتأكيد الطلب قبل الشحن.',
    ),
  },
  {
    question: ml('Can I exchange an item?', 'Puis-je échanger un article ?', 'هل يمكنني استبدال منتج؟'),
    answer: ml(
      'Yes. Contact us within 7 days and we will arrange the exchange.',
      'Oui. Contactez-nous sous 7 jours et nous organisons l’échange.',
      'نعم. تواصل معنا خلال 7 أيام وسنقوم بترتيب الاستبدال.',
    ),
  },
  {
    question: ml('Do you deliver to my wilaya?', 'Livrez-vous dans ma wilaya ?', 'هل توصلون إلى ولايتي؟'),
    answer: ml(
      'We deliver across Algeria, to your home or to the nearest office. The fee is shown at checkout.',
      'Nous livrons partout en Algérie, à domicile ou au bureau le plus proche. Les frais s’affichent à la commande.',
      'نوصل إلى كل الجزائر، إلى المنزل أو إلى أقرب مكتب. تظهر الرسوم عند الطلب.',
    ),
  },
];

const REVIEWS = [
  {
    quote: ml('Received in two days, exactly like the photos. I will order again.', 'Reçu en deux jours, exactement comme sur les photos. Je recommande !', 'وصلني في يومين، تمامًا كما في الصور. سأطلب مرة أخرى.'),
    author: 'Amina',
    location: ml('Algiers', 'Alger', 'الجزائر العاصمة'),
    rating: 5,
  },
  {
    quote: ml('They called to confirm and the delivery was fast. Great quality.', 'Ils ont appelé pour confirmer et la livraison était rapide. Très bonne qualité.', 'اتصلوا لتأكيد الطلب والتوصيل كان سريعًا. جودة ممتازة.'),
    author: 'Yacine',
    location: ml('Oran', 'Oran', 'وهران'),
    rating: 5,
  },
  {
    quote: ml('Paying on delivery made it easy to trust them. Very happy.', 'Le paiement à la livraison m’a mise en confiance. Très satisfaite.', 'الدفع عند الاستلام جعلني أثق بهم. سعيدة جدًا.'),
    author: 'Sarah',
    location: ml('Constantine', 'Constantine', 'قسنطينة'),
    rating: 5,
  },
];

const whatsapp = (scheme = 'primary') => ({
  type: 'whatsapp_cta',
  visible: true,
  scheme,
  heading: ml('Prefer to order on WhatsApp?', 'Vous préférez commander sur WhatsApp ?', 'تفضل الطلب عبر واتساب؟'),
  description: ml('Send us a message and we will take your order in minutes.', 'Envoyez-nous un message, nous prenons votre commande en quelques minutes.', 'أرسل لنا رسالة وسنسجل طلبك في دقائق.'),
});

const footerBase = (layout: 'columns' | 'centered' | 'minimal', scheme: string) => ({
  layout,
  scheme,
  description: ml('{store}: quality products, delivered across Algeria with cash on delivery.', '{store} : des produits de qualité, livrés partout en Algérie avec paiement à la livraison.', '{store}: منتجات عالية الجودة، توصيل لكل الجزائر والدفع عند الاستلام.'),
  social: {},
});

export interface PresetDefinition {
  id: string;
  name: string;
  description: string;
  descriptions: Ml;
  previewImage: string;
  config: any;
}

const preset = (id: string, name: string, descriptions: Ml, previewKey: string, config: any): PresetDefinition => ({
  id,
  name,
  description: descriptions.en,
  descriptions,
  previewImage: photo(previewKey, 900),
  config: { storeName: '{store}', currency: 'DZD', ...config },
});

export const PRESETS: PresetDefinition[] = [
  // 1. DAWN: monochrome minimal, square shapes, airy
  preset('dawn', 'Dawn', ml('Monochrome and minimal. Lets your products speak.', 'Monochrome et minimal. Vos produits au premier plan.', 'أحادي اللون وبسيط. منتجاتك في الواجهة.'), 'fashion_hero_2', {
    layout: 'minimal',
    colors: colors({ primary: '#111111', accent: '#111111', background: '#ffffff', backgroundSecondary: '#f5f5f4', text: '#111111', textSecondary: '#6b6b6b', border: '#e7e5e4' }),
    fonts: { heading: 'Inter', body: 'Inter', arabic: 'Cairo' },
    style: { radius: 'none', buttonShape: 'square', buttonStyle: 'solid', buttonCase: 'uppercase', cardStyle: 'plain', density: 'airy', container: 'standard', headingCase: 'none', headingWeight: 600, headingTracking: 'tight' },
    header: { layout: 'classic', sticky: true, announcementBar: { enabled: true, text: ml('Cash on delivery across Algeria', 'Paiement à la livraison partout en Algérie', 'الدفع عند الاستلام في كل الجزائر') } },
    footer: footerBase('columns', 'inverse'),
    sections: [
      { type: 'hero', visible: true, layout: 'overlay', height: 'large', contentPosition: 'bottom-left', backgroundImage: photo('fashion_hero_2'), overlayOpacity: 30,
        heading: ml('Essentials, made to last', 'L’essentiel, fait pour durer', 'الأساسيات، صُنعت لتدوم'),
        subheading: ml('A tight edit of pieces you will wear every day.', 'Une sélection resserrée de pièces à porter tous les jours.', 'تشكيلة مختارة من القطع التي سترتديها كل يوم.'),
        primaryButton: btn(ml('Shop the collection', 'Voir la collection', 'تسوق المجموعة')) },
      { type: 'featured_products', visible: true, heading: ml('New in', 'Nouveautés', 'وصل حديثًا'), headingAlign: 'start', cardStyle: 'minimal', imageRatio: 'portrait', columns: { mobile: 2, desktop: 4 }, count: 8 },
      { type: 'image_banner', visible: true, width: 'contained', height: 'medium', contentAlign: 'start', image: photo('fashion_banner_3', 1600),
        heading: ml('Neutral tones, every season', 'Des tons neutres, en toute saison', 'ألوان هادئة لكل المواسم'),
        button: btn(ml('Discover', 'Découvrir', 'اكتشف')) },
      { type: 'categories', visible: true, layout: 'tiles', imageRatio: 'portrait', heading: ml('Shop by category', 'Par catégorie', 'تسوق حسب الفئة') },
      { type: 'rich_text', visible: true, scheme: 'alt', heading: ml('Less, but better.', 'Moins, mais mieux.', 'أقل، لكن أفضل.'),
        text: ml('We choose every piece for its fabric, its cut and how long it lasts. Nothing more.', 'Nous choisissons chaque pièce pour sa matière, sa coupe et sa durée de vie. Rien de plus.', 'نختار كل قطعة لقماشها وقصتها ومدى تحملها. لا أكثر.') },
      { type: 'trust_badges', visible: true, variant: 'minimal', badges: COD_BADGES },
      { type: 'faq', visible: true, heading: ml('Questions', 'Questions fréquentes', 'أسئلة شائعة'), items: FAQ_ITEMS },
    ],
  }),

  // 2. SENSE: soft beauty, rounded and pill shapes, serif headings
  preset('sense', 'Sense', ml('Soft and caring. Made for beauty and skincare.', 'Doux et soigné. Pensé pour la beauté et les soins.', 'ناعم وأنيق. مصمم للتجميل والعناية.'), 'beauty_hero_3', {
    layout: 'modern',
    colors: colors({ primary: '#9d4b5f', accent: '#e6a4b0', background: '#fdf8f5', backgroundSecondary: '#f6ebe6', text: '#3a2a2d', textSecondary: '#80696d', border: '#ecdcd6' }),
    fonts: { heading: 'Fraunces', body: 'DM Sans', arabic: 'Tajawal' },
    style: { radius: 'lg', buttonShape: 'pill', buttonStyle: 'solid', buttonCase: 'none', cardStyle: 'soft', density: 'comfortable', container: 'standard', headingCase: 'none', headingWeight: 500, headingTracking: 'normal' },
    header: { layout: 'centered', sticky: true },
    footer: footerBase('centered', 'alt'),
    sections: [
      { type: 'hero', visible: true, layout: 'split', imagePosition: 'right', scheme: 'alt', backgroundImage: photo('beauty_hero_3', 1400),
        eyebrow: ml('Natural care', 'Soins naturels', 'عناية طبيعية'),
        heading: ml('Skin that feels like yours again', 'Une peau qui vous ressemble', 'بشرة تشبهك من جديد'),
        subheading: ml('Gentle formulas, chosen for Algerian weather.', 'Des formules douces, choisies pour notre climat.', 'تركيبات لطيفة مختارة لمناخنا.'),
        primaryButton: btn(ml('Shop skincare', 'Voir les soins', 'تسوق منتجات العناية')),
        secondaryButton: btn(ml('Our story', 'Notre histoire', 'قصتنا'), '#about') },
      { type: 'trust_badges', visible: true, variant: 'minimal', badges: COD_BADGES.slice(0, 3) },
      { type: 'featured_products', visible: true, heading: ml('Customer favourites', 'Les préférés', 'الأكثر طلبًا'), cardStyle: 'boxed', imageRatio: 'square', columns: { mobile: 2, desktop: 4 }, count: 8 },
      { type: 'split_editorial', visible: true, image: photo('beauty_editorial_3', 1200), imagePosition: 'left',
        eyebrow: ml('Ingredients', 'Ingrédients', 'المكونات'),
        heading: ml('Only what your skin needs', 'Juste ce dont votre peau a besoin', 'فقط ما تحتاجه بشرتك'),
        description: ml('Short ingredient lists, clear origins and textures you will love using.', 'Des listes d’ingrédients courtes, des origines claires et des textures agréables.', 'مكونات قليلة ومصادر واضحة وقوام ستحب استعماله.'),
        features: [ml('Gentle on sensitive skin', 'Doux pour les peaux sensibles', 'لطيف على البشرة الحساسة'), ml('Tested before we sell', 'Testé avant la vente', 'مجرّب قبل البيع'), ml('Advice on WhatsApp', 'Conseils sur WhatsApp', 'نصائح عبر واتساب')] },
      { type: 'testimonials', visible: true, layout: 'cards', heading: ml('Loved by our customers', 'Elles nous font confiance', 'زبوناتنا يثقن بنا'), items: REVIEWS },
      { type: 'faq', visible: true, layout: 'two-column', heading: ml('Good to know', 'Bon à savoir', 'معلومات مفيدة'), items: FAQ_ITEMS },
      whatsapp('primary'),
    ],
  }),

  // 3. CRAFT: Algerian heritage, terracotta and sand, elegant serif
  preset('craft', 'Craft', ml('Warm and authentic, for handmade and heritage brands.', 'Chaleureux et authentique, pour l’artisanat et le patrimoine.', 'دافئ وأصيل، للحرف اليدوية والتراث.'), 'craft_hero_1', {
    layout: 'editorial',
    colors: colors({ primary: '#a24b2a', accent: '#c9893f', background: '#f7f0e6', backgroundSecondary: '#efe3d2', text: '#33241b', textSecondary: '#7a6556', border: '#e2d2bd' }),
    fonts: { heading: 'Cormorant Garamond', body: 'Lato', arabic: 'El Messiri' },
    style: { radius: 'sm', buttonShape: 'rounded', buttonStyle: 'solid', buttonCase: 'none', cardStyle: 'plain', density: 'airy', container: 'standard', headingCase: 'none', headingWeight: 600, headingTracking: 'normal' },
    header: { layout: 'centered', sticky: true, transparentOverHero: true },
    footer: footerBase('columns', 'inverse'),
    sections: [
      { type: 'hero', visible: true, layout: 'overlay', height: 'fullscreen', contentPosition: 'bottom-left', backgroundImage: photo('craft_hero_1'), overlayOpacity: 45,
        eyebrow: ml('Handmade in Algeria', 'Fait main en Algérie', 'صنع يدوي في الجزائر'),
        heading: ml('Crafted by hand, made to be passed on', 'Façonné à la main, fait pour être transmis', 'مصنوع باليد ليُورَّث'),
        primaryButton: btn(ml('Explore the pieces', 'Découvrir les pièces', 'اكتشف القطع')) },
      { type: 'marquee', visible: true, scheme: 'primary', size: 'large', speed: 'slow', items: [ml('Handmade', 'Fait main', 'صنع يدوي'), ml('Heritage', 'Patrimoine', 'تراث'), ml('Natural materials', 'Matières naturelles', 'مواد طبيعية'), ml('Small batches', 'Petites séries', 'كميات محدودة')] },
      { type: 'split_editorial', visible: true, image: photo('craft_editorial_1', 1200), imagePosition: 'left',
        eyebrow: ml('The workshop', 'L’atelier', 'الورشة'),
        heading: ml('Every piece has a maker', 'Chaque pièce a son artisan', 'لكل قطعة حرفيّها'),
        description: ml('We work with artisans who learned their craft from their families. Each piece is unique.', 'Nous travaillons avec des artisans qui tiennent leur savoir-faire de leur famille. Chaque pièce est unique.', 'نعمل مع حرفيين ورثوا حرفتهم عن عائلاتهم. كل قطعة فريدة.'),
        button: btn(ml('Meet the artisans', 'Rencontrer les artisans', 'تعرّف على الحرفيين'), '#about') },
      { type: 'featured_products', visible: true, heading: ml('From the workshop', 'Sortis de l’atelier', 'من الورشة'), cardStyle: 'standard', imageRatio: 'portrait', columns: { mobile: 2, desktop: 3 }, count: 6 },
      { type: 'about', visible: true, layout: 'image-right', image: photo('craft_about_1', 1200),
        heading: ml('Our story', 'Notre histoire', 'قصتنا'),
        content: ml('{store} started with a simple idea: bring the best of Algerian craftsmanship to every home, at a fair price for the maker and for you.', '{store} est né d’une idée simple : faire entrer le meilleur de l’artisanat algérien dans chaque maison, à un prix juste pour l’artisan et pour vous.', 'بدأت {store} بفكرة بسيطة: إيصال أفضل ما في الحرف الجزائرية إلى كل بيت، بسعر عادل للحرفي ولك.'),
        features: [
          { icon: 'hand', title: ml('Made by hand', 'Fait main', 'صنع يدوي'), description: ml('No two pieces alike', 'Aucune pièce identique', 'لا توجد قطعتان متشابهتان') },
          { icon: 'leaf', title: ml('Natural materials', 'Matières naturelles', 'مواد طبيعية'), description: ml('Clay, wool, wood', 'Argile, laine, bois', 'طين، صوف، خشب') },
          { icon: 'heart', title: ml('Fair to makers', 'Juste pour les artisans', 'عادل للحرفيين'), description: ml('Paid fairly, always', 'Toujours payés justement', 'أجر عادل دائمًا') },
        ] },
      { type: 'testimonials', visible: true, layout: 'quote', scheme: 'alt', items: REVIEWS },
      { type: 'trust_badges', visible: true, variant: 'icons', badges: COD_BADGES },
    ],
  }),

  // 4. REFRESH: bold streetwear and sport, black with electric lime
  preset('refresh', 'Refresh', ml('Bold and energetic. Big type, black and electric lime.', 'Audacieux et énergique. Gros titres, noir et vert électrique.', 'جريء وحيوي. عناوين كبيرة، أسود وأخضر فاقع.'), 'sport_hero_3', {
    layout: 'bold',
    colors: colors({ primary: '#0a0a0a', accent: '#d4ff3a', background: '#ffffff', backgroundSecondary: '#f2f2f0', text: '#0a0a0a', textSecondary: '#5c5c5c', border: '#e3e3e0', buttonPrimary: '#0a0a0a' }),
    fonts: { heading: 'Archivo', body: 'Inter', arabic: 'Cairo' },
    style: { radius: 'none', buttonShape: 'square', buttonStyle: 'solid', buttonCase: 'uppercase', cardStyle: 'plain', density: 'compact', container: 'wide', headingCase: 'uppercase', headingWeight: 800, headingTracking: 'tight' },
    header: { layout: 'split', sticky: true, transparentOverHero: true },
    footer: footerBase('minimal', 'inverse'),
    sections: [
      { type: 'hero', visible: true, layout: 'overlay', height: 'fullscreen', contentPosition: 'bottom-left', backgroundImage: photo('sport_hero_3'), overlayOpacity: 40,
        heading: ml('Move first. Think later.', 'Bouge d’abord. Réfléchis après.', 'تحرّك أولًا. فكّر لاحقًا.'),
        subheading: ml('Gear built for the streets and the track.', 'L’équipement pour la rue et la piste.', 'معدات للشارع وللمضمار.'),
        primaryButton: btn(ml('Shop now', 'Acheter', 'تسوق الآن')),
        secondaryButton: btn(ml('New drops', 'Nouveautés', 'الجديد'), '#products') },
      { type: 'marquee', visible: true, scheme: 'accent', size: 'large', speed: 'fast', items: [ml('New drop', 'Nouveau drop', 'تشكيلة جديدة'), ml('Cash on delivery', 'Paiement à la livraison', 'الدفع عند الاستلام'), ml('58 wilayas', '58 wilayas', '58 ولاية')] },
      { type: 'featured_products', visible: true, layout: 'carousel', heading: ml('Just dropped', 'Tout juste sorti', 'وصل للتو'), headingAlign: 'start', cardStyle: 'overlay', imageRatio: 'portrait', columns: { mobile: 2, desktop: 4 }, count: 10 },
      { type: 'categories', visible: true, layout: 'mosaic', heading: ml('Pick your game', 'Choisis ton style', 'اختر أسلوبك') },
      { type: 'image_banner', visible: true, width: 'full', height: 'large', contentAlign: 'start', image: photo('sport_banner_1', 1920), overlayOpacity: 45,
        heading: ml('Train harder', 'Entraîne-toi plus fort', 'تدرّب بقوة أكبر'),
        description: ml('Pieces that keep up with you.', 'Des pièces qui suivent ton rythme.', 'قطع تواكب إيقاعك.'),
        button: btn(ml('See training', 'Voir l’entraînement', 'شاهد التدريب')) },
      { type: 'testimonials', visible: true, layout: 'scroller', heading: ml('Straight from the crew', 'La team en parle', 'آراء الزبائن'), items: REVIEWS },
      { type: 'trust_badges', visible: true, variant: 'minimal', scheme: 'inverse', badges: COD_BADGES },
    ],
  }),

  // 5. STUDIO: dark tech, electric blue, rounded bordered cards
  preset('studio', 'Studio', ml('Dark and precise, for electronics and gadgets.', 'Sombre et précis, pour l’électronique et les gadgets.', 'داكن ودقيق، للإلكترونيات والأجهزة.'), 'electronics_hero_2', {
    layout: 'modern',
    colors: colors({ primary: '#5b8cff', accent: '#5b8cff', background: '#0d0f13', backgroundSecondary: '#151820', text: '#eef1f6', textSecondary: '#97a0b0', border: '#262b36' }),
    fonts: { heading: 'Space Grotesk', body: 'Inter', arabic: 'Noto Kufi Arabic' },
    style: { radius: 'lg', buttonShape: 'rounded', buttonStyle: 'solid', buttonCase: 'none', cardStyle: 'bordered', density: 'comfortable', container: 'wide', headingCase: 'none', headingWeight: 600, headingTracking: 'tight' },
    header: { layout: 'classic', sticky: true },
    footer: footerBase('columns', 'alt'),
    sections: [
      { type: 'hero', visible: true, layout: 'overlay', height: 'large', contentPosition: 'center', backgroundImage: photo('electronics_hero_2'), overlayOpacity: 55,
        eyebrow: ml('Tech that just works', 'La tech qui marche', 'تقنية تعمل ببساطة'),
        heading: ml('The gear you will actually use', 'Le matériel que vous utiliserez vraiment', 'أجهزة ستستعملها فعلًا'),
        subheading: ml('Phones, audio and accessories, checked before they ship.', 'Téléphones, audio et accessoires, vérifiés avant l’envoi.', 'هواتف وسماعات وإكسسوارات، تُفحص قبل الشحن.'),
        primaryButton: btn(ml('Browse products', 'Voir les produits', 'تصفح المنتجات')) },
      { type: 'trust_badges', visible: true, variant: 'minimal', badges: [{ icon: 'badge', label: ml('Checked before shipping', 'Vérifié avant l’envoi', 'يُفحص قبل الشحن') }, ...COD_BADGES.slice(0, 2)] },
      { type: 'featured_products', visible: true, heading: ml('Best sellers', 'Meilleures ventes', 'الأكثر مبيعًا'), headingAlign: 'start', cardStyle: 'boxed', imageRatio: 'square', columns: { mobile: 2, desktop: 4 }, count: 8 },
      { type: 'split_editorial', visible: true, image: photo('electronics_editorial_2', 1200), imagePosition: 'right', imageRatio: 'square',
        eyebrow: ml('Why buy here', 'Pourquoi chez nous', 'لماذا نحن'),
        heading: ml('Checked before it ships', 'Vérifié avant l’envoi', 'نفحصه قبل الشحن'),
        description: ml('We check every order before it leaves, and you can inspect it when it arrives before paying.', 'Nous vérifions chaque commande avant l’envoi, et vous pouvez la contrôler à la livraison avant de payer.', 'نفحص كل طلب قبل إرساله، ويمكنك معاينته عند الاستلام قبل الدفع.'),
        features: [ml('Clear product details', 'Fiches produits claires', 'تفاصيل واضحة للمنتجات'), ml('Inspect before you pay', 'Contrôlez avant de payer', 'عاين قبل أن تدفع'), ml('Help to set it up on WhatsApp', 'Aide à la configuration sur WhatsApp', 'مساعدة في الإعداد عبر واتساب')] },
      { type: 'categories', visible: true, layout: 'pills', heading: ml('Shop by type', 'Par type', 'حسب النوع') },
      { type: 'faq', visible: true, layout: 'two-column', heading: ml('Before you buy', 'Avant d’acheter', 'قبل الشراء'), items: FAQ_ITEMS },
    ],
  }),

  // 6. TASTE: food and pastry, warm cream, round and friendly
  preset('taste', 'Taste', ml('Warm and appetising, for food, sweets and bakeries.', 'Chaleureux et gourmand, pour l’alimentaire et la pâtisserie.', 'دافئ وشهي، للأطعمة والحلويات والمخابز.'), 'food_hero_3', {
    layout: 'classic',
    colors: colors({ primary: '#b9471a', accent: '#f2a93b', background: '#fff8ef', backgroundSecondary: '#fbead5', text: '#2d1a10', textSecondary: '#7d6050', border: '#f0dcc4' }),
    fonts: { heading: 'DM Serif Display', body: 'DM Sans', arabic: 'Almarai' },
    style: { radius: 'xl', buttonShape: 'pill', buttonStyle: 'solid', buttonCase: 'none', cardStyle: 'shadow', density: 'comfortable', container: 'standard', headingCase: 'none', headingWeight: 400, headingTracking: 'normal' },
    header: { layout: 'classic', sticky: true, announcementBar: { enabled: true, text: ml('Made to order · Pay on delivery', 'Préparé à la commande · Paiement à la livraison', 'يُحضَّر عند الطلب · الدفع عند الاستلام') } },
    footer: footerBase('columns', 'primary'),
    sections: [
      { type: 'hero', visible: true, layout: 'collage', backgroundImage: photo('food_editorial_1', 1200), images: [photo('food_editorial_2', 900), photo('food_editorial_3', 900)],
        eyebrow: ml('Baked every morning', 'Préparé chaque matin', 'يُحضَّر كل صباح'),
        heading: ml('Made fresh, delivered warm', 'Fait frais, livré avec amour', 'طازج ويصلك بحب'),
        subheading: ml('Traditional recipes and new favourites, straight from our kitchen.', 'Recettes traditionnelles et nouvelles gourmandises, directement de notre cuisine.', 'وصفات تقليدية ومفضلات جديدة من مطبخنا مباشرة.'),
        primaryButton: btn(ml('Order now', 'Commander', 'اطلب الآن')) },
      { type: 'categories', visible: true, layout: 'circles', heading: ml('What are you craving?', 'Une envie de… ?', 'ماذا تشتهي؟') },
      { type: 'featured_products', visible: true, heading: ml('Today’s favourites', 'Les favoris du jour', 'مفضلات اليوم'), cardStyle: 'standard', imageRatio: 'square', columns: { mobile: 2, desktop: 3 }, count: 6 },
      whatsapp('accent'),
      { type: 'testimonials', visible: true, layout: 'cards', heading: ml('Our customers say', 'Nos clients en parlent', 'يقول زبائننا'), items: REVIEWS },
      { type: 'contact', visible: true, heading: ml('Visit or call us', 'Passez nous voir', 'زورونا أو اتصلوا بنا') },
    ],
  }),

  // 7. NOIR: luxury, ivory and gold, Bodoni uppercase
  preset('noir', 'Noir', ml('Luxury and restraint, for jewellery, watches and perfume.', 'Luxe et sobriété, pour bijoux, montres et parfums.', 'فخامة وبساطة، للمجوهرات والساعات والعطور.'), 'jewelry_hero_1', {
    layout: 'editorial',
    colors: colors({ primary: '#1b1814', accent: '#b08d57', background: '#f7f4ef', backgroundSecondary: '#efe9df', text: '#1b1814', textSecondary: '#6f665b', border: '#e1d9cc' }),
    fonts: { heading: 'Bodoni Moda', body: 'Montserrat', arabic: 'El Messiri' },
    style: { radius: 'none', buttonShape: 'square', buttonStyle: 'outline', buttonCase: 'uppercase', cardStyle: 'plain', density: 'airy', container: 'standard', headingCase: 'uppercase', headingWeight: 500, headingTracking: 'wide' },
    header: { layout: 'centered', sticky: true, transparentOverHero: true },
    footer: footerBase('centered', 'inverse'),
    sections: [
      { type: 'hero', visible: true, layout: 'overlay', height: 'fullscreen', contentPosition: 'center', backgroundImage: photo('jewelry_hero_1'), overlayOpacity: 35,
        eyebrow: ml('Fine jewellery', 'Haute joaillerie', 'مجوهرات راقية'),
        heading: ml('Timeless by design', 'Intemporel par nature', 'خالد بتصميمه'),
        primaryButton: btn(ml('Discover', 'Découvrir', 'اكتشف')) },
      { type: 'rich_text', visible: true, size: 'large', heading: ml('Pieces chosen to be worn for a lifetime', 'Des pièces choisies pour une vie entière', 'قطع مختارة لتُلبس مدى الحياة'),
        text: ml('Every piece is carefully packed, ready to be offered, and you check it at delivery before paying.', 'Chaque pièce est soigneusement emballée, prête à offrir, et vous la vérifiez à la livraison avant de payer.', 'كل قطعة مغلفة بعناية وجاهزة للإهداء، وتعاينها عند الاستلام قبل الدفع.') },
      { type: 'featured_products', visible: true, heading: ml('The collection', 'La collection', 'المجموعة'), cardStyle: 'minimal', imageRatio: 'portrait', columns: { mobile: 2, desktop: 3 }, count: 6 },
      { type: 'image_banner', visible: true, width: 'contained', height: 'large', contentAlign: 'center', image: photo('jewelry_banner_1', 1600), overlayOpacity: 30,
        heading: ml('The art of giving', 'L’art d’offrir', 'فن الإهداء'),
        button: btn(ml('Find a gift', 'Trouver un cadeau', 'اختر هدية')) },
      { type: 'split_editorial', visible: true, image: photo('jewelry_editorial_2', 1200), imagePosition: 'left',
        eyebrow: ml('Craftsmanship', 'Savoir-faire', 'الإتقان'),
        heading: ml('Gold that keeps its glow', 'Un or qui garde son éclat', 'ذهب يحتفظ ببريقه'),
        description: ml('Hallmarked metals, carefully set stones and finishing done by hand.', 'Métaux poinçonnés, pierres serties avec soin et finitions à la main.', 'معادن مدموغة وأحجار مرصعة بعناية وتشطيب يدوي.') },
      { type: 'trust_badges', visible: true, variant: 'minimal', badges: [{ icon: 'badge', label: ml('Checked before shipping', 'Vérifié avant l’envoi', 'يُفحص قبل الشحن') }, { icon: 'package', label: ml('Packed to gift', 'Emballé pour offrir', 'مغلف للإهداء') }, COD_BADGES[0]] },
    ],
  }),

  // 8. BLOOM: playful kids and gifts, coral and teal, chunky type
  preset('bloom', 'Bloom', ml('Playful and colourful, for kids, toys and gifts.', 'Ludique et coloré, pour enfants, jouets et cadeaux.', 'مرح وملوّن، للأطفال والألعاب والهدايا.'), 'kids_hero_1', {
    layout: 'bold',
    colors: colors({ primary: '#ff6b5b', accent: '#2ec4b6', background: '#fffdf7', backgroundSecondary: '#fff1d6', text: '#25234a', textSecondary: '#6b6a8c', border: '#f1e6cc' }),
    fonts: { heading: 'Unbounded', body: 'Outfit', arabic: 'Tajawal' },
    style: { radius: 'xl', buttonShape: 'pill', buttonStyle: 'solid', buttonCase: 'none', cardStyle: 'soft', density: 'comfortable', container: 'standard', headingCase: 'none', headingWeight: 700, headingTracking: 'tight' },
    header: { layout: 'classic', sticky: true, announcementBar: { enabled: true, text: ml('Gifts delivered across Algeria, pay on delivery', 'Cadeaux livrés partout en Algérie, paiement à la livraison', 'هدايا تصل لكل الجزائر والدفع عند الاستلام') } },
    footer: footerBase('columns', 'accent'),
    sections: [
      { type: 'hero', visible: true, layout: 'split', imagePosition: 'left', scheme: 'alt', backgroundImage: photo('kids_hero_1', 1400),
        heading: ml('Little joys, big smiles', 'Petits bonheurs, grands sourires', 'أفراح صغيرة وابتسامات كبيرة'),
        subheading: ml('Toys and gifts picked to spark imagination.', 'Jouets et cadeaux choisis pour éveiller l’imagination.', 'ألعاب وهدايا مختارة لتنمية الخيال.'),
        primaryButton: btn(ml('Shop toys', 'Voir les jouets', 'تسوق الألعاب')) },
      { type: 'marquee', visible: true, scheme: 'primary', items: [ml('Chosen with care', 'Choisis avec soin', 'مختارة بعناية'), ml('Ready to gift', 'Prêts à offrir', 'جاهزة للإهداء'), ml('Cash on delivery', 'Paiement à la livraison', 'الدفع عند الاستلام')] },
      { type: 'categories', visible: true, layout: 'pills', heading: ml('Shop by age and type', 'Par âge et par type', 'حسب العمر والنوع') },
      { type: 'featured_products', visible: true, heading: ml('Top picks', 'Coups de cœur', 'اختياراتنا'), cardStyle: 'boxed', imageRatio: 'square', columns: { mobile: 2, desktop: 4 }, count: 8 },
      { type: 'trust_badges', visible: true, variant: 'boxed', badges: [{ icon: 'heart', label: ml('Chosen with care', 'Choisis avec soin', 'مختارة بعناية') }, ...COD_BADGES.slice(0, 3)] },
      { type: 'faq', visible: true, heading: ml('Parents ask', 'Les parents demandent', 'يسأل الأولياء'), items: FAQ_ITEMS },
      whatsapp('accent'),
    ],
  }),

  // 9. SOUK: conversion-first general store, green and amber
  preset('souk', 'Souk', ml('Built to sell: clear offers, trust signals and fast ordering.', 'Pensé pour vendre : offres claires, réassurance et commande rapide.', 'مصمم للبيع: عروض واضحة وثقة وطلب سريع.'), 'general_banner_3', {
    layout: 'modern',
    colors: colors({ primary: '#0f766e', accent: '#f59e0b', background: '#ffffff', backgroundSecondary: '#f3f6f5', text: '#111827', textSecondary: '#5b6472', border: '#e3e8e7' }),
    fonts: { heading: 'Poppins', body: 'Inter', arabic: 'Cairo' },
    style: { radius: 'md', buttonShape: 'rounded', buttonStyle: 'solid', buttonCase: 'none', cardStyle: 'bordered', density: 'compact', container: 'wide', headingCase: 'none', headingWeight: 700, headingTracking: 'normal' },
    header: { layout: 'classic', sticky: true, announcementBar: { enabled: true, text: ml('Delivery to 58 wilayas · Pay when you receive', 'Livraison 58 wilayas · Payez à la réception', 'توصيل إلى 58 ولاية · ادفع عند الاستلام') } },
    footer: footerBase('columns', 'inverse'),
    sections: [
      { type: 'hero', visible: true, layout: 'banner', height: 'medium', contentPosition: 'left', backgroundImage: photo('general_banner_3', 1600), overlayOpacity: 55,
        eyebrow: ml('This week only', 'Cette semaine', 'هذا الأسبوع فقط'),
        heading: ml('Big savings, delivered to your door', 'Grosses économies, livrées chez vous', 'توفير كبير يصلك إلى بابك'),
        primaryButton: btn(ml('See the offers', 'Voir les offres', 'شاهد العروض')) },
      { type: 'trust_badges', visible: true, variant: 'boxed', badges: COD_BADGES },
      { type: 'featured_products', visible: true, heading: ml('Best deals', 'Meilleures offres', 'أفضل العروض'), headingAlign: 'start', cardStyle: 'standard', imageRatio: 'square', columns: { mobile: 2, desktop: 5 }, count: 10 },
      { type: 'categories', visible: true, layout: 'tiles', imageRatio: 'square', heading: ml('Shop by category', 'Par catégorie', 'تسوق حسب الفئة') },
      { type: 'testimonials', visible: true, layout: 'cards', scheme: 'alt', heading: ml('What our customers say', 'Ce que disent nos clients', 'ماذا يقول زبائننا'), items: REVIEWS },
      { type: 'faq', visible: true, heading: ml('Frequently asked questions', 'Questions fréquentes', 'الأسئلة الشائعة'), items: FAQ_ITEMS },
      whatsapp('primary'),
    ],
  }),

  // 10. ATELIER: calm home and decor, sage and sand, drawer header
  preset('atelier', 'Atelier', ml('Calm and refined, for home, decor and lifestyle.', 'Calme et raffiné, pour la maison et la décoration.', 'هادئ وراقٍ، للمنزل والديكور.'), 'home_hero_2', {
    layout: 'editorial',
    colors: colors({ primary: '#4f5e4c', accent: '#c4a07a', background: '#f4f1ec', backgroundSecondary: '#e9e4db', text: '#2c2925', textSecondary: '#716a60', border: '#dcd5ca' }),
    fonts: { heading: 'Fraunces', body: 'Manrope', arabic: 'Tajawal' },
    style: { radius: 'md', buttonShape: 'rounded', buttonStyle: 'soft', buttonCase: 'none', cardStyle: 'plain', density: 'airy', container: 'standard', headingCase: 'none', headingWeight: 400, headingTracking: 'tight' },
    header: { layout: 'minimal', sticky: true, transparentOverHero: true },
    footer: footerBase('columns', 'alt'),
    sections: [
      { type: 'hero', visible: true, layout: 'overlay', height: 'large', contentPosition: 'bottom-left', backgroundImage: photo('home_hero_2'), overlayOpacity: 30,
        heading: ml('A calmer home starts here', 'Une maison plus douce commence ici', 'بيت أهدأ يبدأ من هنا'),
        primaryButton: btn(ml('Shop the home', 'Voir la maison', 'تسوق للمنزل')) },
      { type: 'rich_text', visible: true, align: 'start', width: 'wide', eyebrow: ml('Our approach', 'Notre approche', 'نهجنا'),
        heading: ml('Simple objects, natural materials, made to live with.', 'Des objets simples, des matières naturelles, faits pour durer.', 'أغراض بسيطة ومواد طبيعية، صُنعت لتعيش معك.') },
      { type: 'categories', visible: true, layout: 'mosaic', heading: ml('Rooms', 'Pièces', 'الغرف') },
      { type: 'featured_products', visible: true, heading: ml('Selected for you', 'Sélectionnés pour vous', 'مختارة لك'), headingAlign: 'start', cardStyle: 'minimal', imageRatio: 'landscape', columns: { mobile: 1, desktop: 3 }, count: 6 },
      { type: 'image_banner', visible: true, width: 'contained', height: 'medium', contentAlign: 'start', image: photo('home_banner_1', 1600), overlayOpacity: 25,
        heading: ml('The living room edit', 'Spécial salon', 'تشكيلة الصالون'),
        button: btn(ml('Discover', 'Découvrir', 'اكتشف')) },
      { type: 'about', visible: true, layout: 'image-left', image: photo('home_about_1', 1200),
        heading: ml('Chosen slowly', 'Choisi avec soin', 'نختار بتأنٍّ'),
        content: ml('At {store}, we test every piece in a real home before it joins the collection.', 'Chez {store}, chaque pièce est testée dans une vraie maison avant d’entrer dans la collection.', 'في {store} نجرّب كل قطعة في بيت حقيقي قبل إضافتها إلى المجموعة.') },
      { type: 'trust_badges', visible: true, variant: 'minimal', badges: COD_BADGES },
    ],
  }),
];
