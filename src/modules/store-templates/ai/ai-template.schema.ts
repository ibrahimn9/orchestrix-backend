/**
 * Zod schema for AI-generated storefront template configs.
 *
 * Goal: guarantee the config the AI returns is structurally usable by the
 * storefront (template-frontend) before we ever persist or preview it. We are
 * strict about the critical shape (colors, fonts, sections, multilingual text)
 * but permissive about extra/optional cosmetic fields via `.passthrough()`,
 * so the AI is free to "get inspired" and add supported extras without failing
 * validation.
 */
import { z } from 'zod';

// Multilingual text object used everywhere in the config.
export const mlSchema = z.object({
  en: z.string(),
  fr: z.string(),
  ar: z.string(),
  default_lang: z.enum(['en', 'fr', 'ar']).optional(),
});

const buttonSchema = z
  .object({
    text: mlSchema,
    link: z.string().optional(),
    style: z.string().optional(),
    size: z.string().optional(),
  })
  .passthrough();

const colorsSchema = z
  .object({
    primary: z.string(),
    background: z.string(),
    text: z.string(),
    accent: z.string(),
  })
  .passthrough(); // many optional color tokens allowed

const fontsSchema = z
  .object({
    heading: z.string(),
    body: z.string(),
  })
  .passthrough();

// A single section. We validate `type` against supported renderers and require
// `visible`. Everything else is section-specific and passed through.
const SUPPORTED_SECTION_TYPES = [
  'hero',
  'featured_products',
  'categories',
  'about',
  'contact',
  'trust_badges',
  'split_editorial',
  'testimonials',
  'faq',
  'marquee',
  'image_banner',
  'rich_text',
  'whatsapp_cta',
] as const;

const sectionSchema = z
  .object({
    type: z.enum(SUPPORTED_SECTION_TYPES),
    visible: z.boolean(),
    // Common optional text fields (validated as ml when present)
    heading: mlSchema.optional(),
    subheading: mlSchema.optional(),
    description: mlSchema.optional(),
    eyebrow: mlSchema.optional(),
    content: mlSchema.optional(),
    primaryButton: buttonSchema.optional(),
    secondaryButton: buttonSchema.optional(),
    button: buttonSchema.optional(),
  })
  .passthrough();

const announcementBarSchema = z
  .object({
    enabled: z.boolean().optional(),
    text: mlSchema.optional(),
    backgroundColor: z.string().optional(),
    textColor: z.string().optional(),
    dismissible: z.boolean().optional(),
  })
  .passthrough();

const headerSchema = z
  .object({
    layout: z.string().optional(),
    announcementBar: announcementBarSchema.optional(),
  })
  .passthrough();

const footerSchema = z
  .object({
    copyright: mlSchema.optional(),
  })
  .passthrough();

// Design tokens; unknown values fall back to defaults in the storefront
const styleSchema = z
  .object({
    radius: z.string().optional(),
    buttonShape: z.string().optional(),
    buttonStyle: z.string().optional(),
    cardStyle: z.string().optional(),
    density: z.string().optional(),
    container: z.string().optional(),
    headingCase: z.string().optional(),
    headingWeight: z.number().optional(),
  })
  .passthrough();

export const aiTemplateConfigSchema = z
  .object({
    style: styleSchema.optional(),
    storeName: z.string(),
    currency: z.string().optional(),
    layout: z.string(),
    colors: colorsSchema,
    fonts: fontsSchema,
    header: headerSchema.optional(),
    footer: footerSchema.optional(),
    sections: z
      .array(sectionSchema)
      .min(2, 'At least 2 sections required')
      .refine(
        (sections) => sections.some((s) => s.type === 'hero'),
        'A hero section is required',
      )
      .refine(
        (sections) => sections.some((s) => s.type === 'featured_products'),
        'A featured_products section is required',
      ),
  })
  .passthrough();

export type AiTemplateConfig = z.infer<typeof aiTemplateConfigSchema>;

/**
 * Validate a candidate config. Returns the parsed config on success, or throws
 * a ZodError with readable issues.
 */
export function validateAiTemplateConfig(config: unknown): AiTemplateConfig {
  return aiTemplateConfigSchema.parse(config);
}
