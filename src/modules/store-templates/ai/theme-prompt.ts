/**
 * Prompt for AI-generated themes.
 *
 * Variety comes from three things: the full design system is described (every
 * layout of every section, shape and type tokens), each generation is given a
 * randomly chosen art direction that fits the seller's mood and sector, and
 * images are described by the AI (imageQuery) instead of picked from a short
 * fixed list.
 */
import { ImageSector } from './template-image-library';

export interface DesignDirection {
  id: string;
  /** Moods (seller "ambiance" answer) this direction suits */
  moods: string[];
  /** Sectors it suits best (others still possible) */
  sectors: ImageSector[];
  brief: string;
}

export const DESIGN_DIRECTIONS: DesignDirection[] = [
  {
    id: 'editorial-luxury',
    moods: ['luxurious', 'classic', 'minimalist'],
    sectors: ['jewelry', 'perfume', 'fashion', 'beauty'],
    brief:
      'Editorial luxury. High-contrast serif display (Bodoni Moda, Playfair Display or Cormorant Garamond) with Montserrat or Inter body, headingCase uppercase, headingTracking wide, headingWeight 400-500. Ivory or near-black background, one metallic or deep accent. radius none, buttonShape square, buttonStyle outline, cardStyle plain, density airy. Centered header transparent over a fullscreen overlay hero. Few words, lots of space: rich_text statements, image_banner contained, split_editorial.',
  },
  {
    id: 'bold-street',
    moods: ['modern', 'colorful'],
    sectors: ['sport', 'fashion', 'electronics'],
    brief:
      'Bold street energy. Heavy grotesk headings (Archivo, Unbounded or Syne) weight 800, headingCase uppercase, tracking tight; Inter body. White or black background with ONE loud accent (neon lime, electric orange or hot pink) used in a marquee band. radius none, buttonShape square, buttonCase uppercase, density compact, container wide. Split or classic header transparent over a fullscreen hero with content bottom-left. Product carousel with overlay cards, categories mosaic, full-width image_banner.',
  },
  {
    id: 'soft-natural',
    moods: ['minimalist', 'classic', 'modern'],
    sectors: ['beauty', 'food', 'home', 'craft'],
    brief:
      'Soft and natural. Soft serif headings (Fraunces or Lora, weight 400-500) with DM Sans or Manrope body. Warm off-white background, muted earthy or blush primary, gentle accent. radius lg, buttonShape pill, cardStyle soft, density comfortable. Centered header. Split hero with the image on one side and scheme alt. Testimonials cards, two-column FAQ, split_editorial about ingredients or materials.',
  },
  {
    id: 'clean-minimal',
    moods: ['minimalist', 'modern'],
    sectors: ['fashion', 'electronics', 'home', 'general'],
    brief:
      'Clean Scandinavian minimal. Inter, Manrope or DM Sans for everything, headingWeight 500-600, tracking tight. Pure white background, black or charcoal primary, at most one muted accent. radius none or sm, buttonShape square, buttonCase uppercase, cardStyle plain, density airy. Classic header with an announcement bar. Overlay or minimal hero, minimal product cards in portrait, tiles categories, rich_text, minimal trust badges.',
  },
  {
    id: 'warm-artisanal',
    moods: ['classic', 'luxurious'],
    sectors: ['craft', 'food', 'home', 'beauty'],
    brief:
      'Warm North-African artisanal. Elegant serif (Cormorant Garamond or El Messiri style) headings with Lato or DM Sans body. Sand, cream and terracotta palette, deep brown text, ochre or saffron accent. radius sm, buttonShape rounded, density airy. Centered header transparent over a fullscreen overlay hero (content bottom-left). Large marquee of brand words, split_editorial about makers, about section with feature icons, quote testimonial.',
  },
  {
    id: 'playful-color',
    moods: ['colorful', 'modern'],
    sectors: ['kids', 'food', 'beauty', 'general'],
    brief:
      'Playful and colorful. Chunky rounded headings (Unbounded or Poppins weight 700) with Outfit or DM Sans body. Cream background, two bright complementary colors (e.g. coral + teal, sunflower + violet). radius xl, buttonShape pill, cardStyle soft or shadow, density comfortable. Classic header with an announcement bar. Split hero, marquee with scheme primary, pill categories, boxed product cards, FAQ, whatsapp_cta with scheme accent.',
  },
  {
    id: 'tech-dark',
    moods: ['modern', 'luxurious'],
    sectors: ['electronics', 'sport', 'general'],
    brief:
      'Dark tech. Near-black background (#0b0d12 to #14161c), light text, one electric accent (blue, violet or cyan) as primary. Space Grotesk or Manrope headings, Inter body. radius lg, buttonShape rounded, cardStyle bordered, container wide. Classic header. Overlay hero with a dark photo, minimal trust badges, boxed square product cards, split_editorial with checklist features, pill categories, two-column FAQ.',
  },
  {
    id: 'market-conversion',
    moods: ['modern', 'colorful', 'classic'],
    sectors: ['general', 'fashion', 'electronics', 'home', 'kids'],
    brief:
      'Conversion-first marketplace. Poppins or Plus Jakarta Sans headings weight 700, Inter body. White background, trustworthy primary (green, teal or royal blue) and a warm accent (amber or orange) for offers. radius md, buttonShape rounded, cardStyle bordered, density compact, container wide. Classic header with an announcement bar about delivery and cash on delivery. Banner hero, boxed trust badges right after it, 5-column product grid, tiles categories, testimonials, FAQ, whatsapp_cta.',
  },
  {
    id: 'calm-home',
    moods: ['minimalist', 'classic'],
    sectors: ['home', 'craft', 'beauty'],
    brief:
      'Calm interior magazine. Fraunces or Lora headings weight 400 with Manrope body. Linen, sage and sand palette. radius md, buttonShape rounded, buttonStyle soft, cardStyle plain, density airy. Minimal (drawer) header transparent over a large overlay hero. Left-aligned rich_text statement, mosaic categories, landscape product cards in 3 columns, contained image_banner, about with image.',
  },
  {
    id: 'pastel-modern',
    moods: ['colorful', 'modern', 'minimalist'],
    sectors: ['beauty', 'food', 'kids', 'fashion'],
    brief:
      'Modern pastel. DM Serif Display or Instrument Serif headings with DM Sans body. Pastel background (powder pink, mint, butter or lilac) with a saturated primary of the same family. radius lg, buttonShape pill, cardStyle shadow, density comfortable. Classic header. Collage hero (3 images), circle categories, standard product cards in squares, testimonials cards, whatsapp_cta.',
  },
];

/** Random direction that suits the mood, preferring ones made for the sector. */
export function pickDirection(ambiance: string | undefined, sector: ImageSector): DesignDirection {
  const mood = (ambiance || '').toLowerCase();
  const byMood = DESIGN_DIRECTIONS.filter((d) => d.moods.some((m) => mood.includes(m)));
  const pool = byMood.length ? byMood : DESIGN_DIRECTIONS;
  // Sector matches count twice, so they are likelier but never the only option
  const weighted = pool.flatMap((d) => (d.sectors.includes(sector) ? [d, d] : [d]));
  return weighted[Math.floor(Math.random() * weighted.length)];
}

export const SECTION_CATALOGUE = `Every section is an object with "type" and "visible": true plus its fields, for example:
{"type":"hero","visible":true,"layout":"split","imagePosition":"right","scheme":"alt","imageQuery":"woman in a linen dress, soft morning light","eyebrow":ML,"heading":ML,"subheading":ML,"primaryButton":{"text":ML,"link":"#products"}}
{"type":"featured_products","visible":true,"heading":ML,"layout":"grid","cardStyle":"minimal","imageRatio":"portrait","columns":{"mobile":2,"desktop":4},"count":8}

ML = {"en":"...","fr":"...","ar":"...","default_lang":"fr"} (every visible text, all three languages filled).
IMAGE = set "imageQuery": a short English description of the photo you want (subject, mood, colors; e.g. "linen dresses on a rail, soft daylight"), OR "imageKey": a key from the library list, OR "product:N" to use the store's own product photo N. Never write URLs.
scheme (any section) = "default" | "alt" | "inverse" | "primary" | "accent": alternate schemes to give the page rhythm (do not use the same non-default scheme twice in a row).

hero (REQUIRED, first) layouts:
  "overlay": full-bleed photo with text on it. Fields: height "medium"|"large"|"fullscreen", contentPosition "center"|"bottom-left"|"left"|"bottom-center", overlayOpacity 20-60, IMAGE.
  "split": photo on one side, text on the other. imagePosition "left"|"right", scheme, IMAGE.
  "banner": photo card inside the page width (good for offers). contentPosition, overlayOpacity, IMAGE.
  "collage": text + 3 photos. IMAGE for the main one, plus "imageQueries": [2 more descriptions].
  "minimal": big type only, no photo. textAlign "center"|"left", scheme.
  Common: eyebrow ML, heading ML (short, punchy), subheading ML, primaryButton {"text":ML,"link":"#products"}, secondaryButton (optional), features [ML x2-3] (optional short promises).
featured_products (REQUIRED): heading ML, description ML (optional), eyebrow ML (optional), headingAlign "center"|"start", layout "grid"|"carousel", cardStyle "standard"|"minimal"|"overlay"|"boxed", imageRatio "square"|"portrait"|"landscape", columns {"mobile":1|2,"desktop":2-5}, count 4-12.
categories: heading ML, layout "tiles"|"circles"|"pills"|"mosaic", imageRatio (tiles).
trust_badges: variant "minimal"|"icons"|"boxed", badges [{"icon":"cash"|"truck"|"return"|"support"|"shield"|"star"|"hand"|"leaf"|"package"|"badge"|"heart"|"sparkles","label":ML,"description":ML optional}] (3-4).
split_editorial: eyebrow ML, heading ML, description ML, features [ML x3] (optional), button {"text":ML,"link":"#about"} (optional), imagePosition "left"|"right", imageRatio "portrait"|"square"|"landscape", IMAGE.
image_banner: promo band. width "full"|"contained", height "small"|"medium"|"large", contentAlign "start"|"center"|"end", eyebrow ML, heading ML, description ML, button, IMAGE.
rich_text: a brand statement. eyebrow ML, heading ML, text ML, align "center"|"start", size "normal"|"large", width "narrow"|"wide".
marquee: scrolling band of 3-5 short phrases. items [ML], size "small"|"large", speed "slow"|"normal"|"fast", scheme (inverse/primary/accent look best).
testimonials: heading ML, layout "cards"|"quote"|"scroller", items [{"quote":ML,"author":"first name","location":ML (Algerian city),"rating":5}] x3. Believable, modest, about delivery/quality/service.
faq: heading ML, layout "stacked"|"two-column", items [{"question":ML,"answer":ML}] x4 about payment on delivery, delivery times by wilaya, exchanges, product care.
about: heading ML, content ML (2-3 sentences of brand story), layout "image-left"|"image-right"|"centered", features [{"icon":...,"title":ML,"description":ML}] x3 (optional), IMAGE (optional).
whatsapp_cta: heading ML, description ML, scheme (primary/accent/inverse). The store's number is filled in by the system.
contact: heading ML, description ML. ONLY if real contact info is on file; never write contact details yourself.`;

export const STYLE_GUIDE = `"style": {
  "radius": "none"|"sm"|"md"|"lg"|"xl",
  "buttonShape": "square"|"rounded"|"pill",
  "buttonStyle": "solid"|"outline"|"soft",
  "buttonCase": "none"|"uppercase",
  "cardStyle": "plain"|"bordered"|"shadow"|"soft",
  "density": "compact"|"comfortable"|"airy",
  "container": "narrow"|"standard"|"wide",
  "headingCase": "none"|"uppercase",
  "headingWeight": 300-900,
  "headingTracking": "tight"|"normal"|"wide"
},
"header": { "layout": "classic"|"centered"|"split"|"minimal", "sticky": true, "transparentOverHero": bool (only with an overlay hero), "announcementBar": { "enabled": bool, "text": ML } },
"footer": { "layout": "columns"|"centered"|"minimal", "scheme": "inverse"|"alt"|"primary"|"accent"|"default", "description": ML }`;

export const FONT_CHOICES =
  'Headings: Inter, Manrope, DM Sans, Poppins, Plus Jakarta Sans, Outfit, Archivo, Space Grotesk, Syne, Unbounded, Josefin Sans, Montserrat, Raleway, Bebas Neue, Playfair Display, Cormorant Garamond, Bodoni Moda, Fraunces, Lora, Libre Baskerville, DM Serif Display, Instrument Serif, Marcellus, Italiana. Body: Inter, DM Sans, Manrope, Outfit, Lato, Montserrat, Work Sans, Plus Jakarta Sans, Raleway, Open Sans. Arabic (fonts.arabic): Cairo, Tajawal, Almarai, El Messiri, Noto Kufi Arabic.';
