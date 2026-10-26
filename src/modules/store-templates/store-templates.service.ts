import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, IsNull, Not, Repository } from 'typeorm';
import { randomBytes } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { StoreTemplate, TemplateType } from './entities/store-template.entity';
import { StoreTemplatePreset } from './entities/store-template-preset.entity';
import { Store } from '../stores/entities/store.entity';
import { Product, ProductStatus } from '../products/entities/product.entity';
import { ActivateTemplateDto } from './dto/activate-template.dto';
import { UpdateStorefrontDto } from './dto/update-storefront.dto';
import { SaveThemeDto } from './dto/save-theme.dto';
import { User, UserRole } from '../users/entities/user.entity';
import OpenAI from 'openai';
import {
  normalizeSector,
  getImageCatalogueForPrompt,
  ImageRole,
  ImageSector,
} from './ai/template-image-library';
import { validateAiTemplateConfig } from './ai/ai-template.schema';
import { DesignDirection, FONT_CHOICES, pickDirection, SECTION_CATALOGUE, STYLE_GUIDE } from './ai/theme-prompt';
import { ImageLibraryService } from './images/image-library.service';
import { buildBlankTemplateConfig } from './manual/blank-template';
import { PRESETS } from './presets/presets';


/** Replace the "{store}" placeholder in every string of a theme config. */
function fillStoreName<T>(node: T, storeName: string): T {
  if (typeof node === 'string') return node.split('{store}').join(storeName) as unknown as T;
  if (Array.isArray(node)) return node.map((item) => fillStoreName(item, storeName)) as unknown as T;
  if (node && typeof node === 'object') {
    return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, fillStoreName(v, storeName)])) as T;
  }
  return node;
}

// Storefront paths that can't be used as a store address
const RESERVED_SLUGS = new Set(['default', 'preview', 'api', 'admin', 'login', 'invite', 'store', 'stores', 'checkout', 'cart']);

const PRESET_NAMES: Record<TemplateType, string> = {
  [TemplateType.DEFAULT]: 'Theme',
  [TemplateType.MANUAL]: 'Custom theme',
  [TemplateType.AI]: 'AI theme',
};

/**
 * Online Store, Shopify-style: each store has a stable address
 * (`Store.storefrontSlug`), an on/off switch, and a theme library holding one
 * published theme plus saved ones. Themes come from presets, the visual editor
 * or the AI generator and are all edited with the same visual editor.
 */
@Injectable()
export class StoreTemplatesService implements OnModuleInit {
  private openai: OpenAI;

  // Short-lived in-memory cache for AI-generated configs awaiting preview.
  // The dashboard and storefront are different origins (can't share localStorage),
  // so the storefront fetches the config by previewId from a public endpoint.
  private previewCache = new Map<string, { config: any; expiresAt: number; ownerId: string }>();
  private readonly PREVIEW_TTL_MS = 60 * 60 * 1000; // 1 hour

  constructor(
    @InjectRepository(StoreTemplate)
    private readonly storeTemplateRepository: Repository<StoreTemplate>,
    @InjectRepository(StoreTemplatePreset)
    private readonly presetRepository: Repository<StoreTemplatePreset>,
    @InjectRepository(Store)
    private readonly storeRepository: Repository<Store>,
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    private readonly configService: ConfigService,
    private readonly dataSource: DataSource,
    private readonly imageLibrary: ImageLibraryService,
  ) {
    this.openai = new OpenAI({
      apiKey: this.configService.get<string>('OPENAI_API_KEY'),
    });
  }

  /** Presets live in code: upsert them on boot so edits reach the database. */
  async onModuleInit() {
    await this.seedPresets();
  }

  /** Gallery list: "{store}" placeholders show the theme's own name in previews. */
  async getPresets() {
    const presets = await this.presetRepository.find({ order: { position: 'ASC' } });
    return presets.map((p) => ({ ...p, config: fillStoreName(p.config, p.name) }));
  }

  /** Upsert the code-defined presets and drop ones that no longer exist. */
  async seedPresets() {
    await this.presetRepository.save(
      PRESETS.map((p, position) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        descriptions: p.descriptions,
        previewImage: p.previewImage,
        position,
        config: p.config,
      })),
    );
    await this.presetRepository.delete({ id: Not(In(PRESETS.map((p) => p.id))) });
  }

  // ── Public storefront ──────────────────────────────────────────────────────

  /** Public: what the storefront needs to render a store. Never leaks owner data. */
  async findBySlug(slug: string) {
    let store = await this.storeRepository.findOne({ where: { storefrontSlug: slug }, relations: ['owner', 'aiAgent'] });
    if (!store) {
      // Addresses created before they moved to the store lived on the template
      const legacy = await this.storeTemplateRepository.findOne({ where: { slug }, relations: ['store'] });
      if (legacy?.store && !legacy.store.storefrontSlug) {
        store = await this.storeRepository.findOne({ where: { id: legacy.store.id }, relations: ['owner', 'aiAgent'] });
      }
    }
    if (!store) throw new NotFoundException({ message: 'Store not found', code: 'STORE_NOT_FOUND' });
    if (!store.storefrontEnabled) {
      throw new NotFoundException({ message: 'This store is currently unavailable', code: 'STORE_OFFLINE' });
    }

    const template = await this.storeTemplateRepository.findOne({ where: { storeId: store.id, isActive: true } });
    // The address exists but nothing is published (yet, or any more): show the "closed" page
    if (!template) throw new NotFoundException({ message: 'This store is currently unavailable', code: 'STORE_OFFLINE' });

    return {
      storeId: store.id,
      slug,
      defaultLanguage: template.defaultLanguage,
      config: this.withLiveContact(template.config, store),
      storeInfo: {
        id: store.id,
        name: store.name,
        supportedWilayas: store.supportedWilayas || [],
      },
    };
  }

  // ── Online Store (owner) ───────────────────────────────────────────────────

  /** Address, on/off switch, published theme (with config) and the theme library. */
  async getStorefront(user: User, storeId: string) {
    const store = await this.ownedStore(user, storeId);
    const slug = await this.ensureStoreSlug(store);
    const themes = await this.storeTemplateRepository.find({
      where: { storeId },
      order: { updatedAt: 'DESC' },
    });
    const published = themes.find((t) => t.isActive) ?? null;
    return {
      slug,
      enabled: store.storefrontEnabled,
      published: published ? { ...this.presentTheme(published), config: published.config } : null,
      library: themes.filter((t) => !t.isActive).map((t) => this.presentTheme(t)),
    };
  }

  async updateStorefront(user: User, storeId: string, dto: UpdateStorefrontDto) {
    const store = await this.ownedStore(user, storeId);
    if (dto.slug !== undefined && dto.slug !== store.storefrontSlug) {
      if (RESERVED_SLUGS.has(dto.slug)) {
        throw new BadRequestException('This address is reserved. Choose another one.');
      }
      const taken = await this.isSlugTaken(dto.slug, store.id);
      if (taken) throw new ConflictException('This address is already taken. Choose another one.');
      store.storefrontSlug = dto.slug;
    }
    if (dto.enabled !== undefined) store.storefrontEnabled = dto.enabled;
    await this.storeRepository.save(store);
    return { slug: store.storefrontSlug, enabled: store.storefrontEnabled };
  }

  /** One theme with its config (to customize a library theme). */
  async getTheme(user: User, id: string) {
    const theme = await this.ownedTheme(user, id);
    return { ...this.presentTheme(theme), config: theme.config };
  }

  /** Save edits from the visual editor. Doesn't change which theme is live. */
  async saveTheme(user: User, id: string, dto: SaveThemeDto) {
    const theme = await this.ownedTheme(user, id);
    const language = dto.defaultLanguage ?? (theme.defaultLanguage as 'en' | 'fr' | 'ar');
    this.normalizeMultilingual(dto.config, language);
    theme.config = this.validateConfig(dto.config);
    theme.defaultLanguage = language;
    if (dto.name) theme.name = dto.name;
    const saved = await this.storeTemplateRepository.save(theme);
    return { ...this.presentTheme(saved), config: saved.config };
  }

  /** Make a library theme the live one (the store address doesn't change). */
  async publishTheme(user: User, id: string) {
    const theme = await this.ownedTheme(user, id);
    await this.dataSource.transaction(async (manager) => {
      await manager.update(StoreTemplate, { storeId: theme.storeId, isActive: true }, { isActive: false });
      await manager.update(StoreTemplate, { id: theme.id }, { isActive: true });
    });
    return this.getStorefront(user, theme.storeId);
  }

  /** Take the live theme off the store; it stays in the library. The store then shows a "closed" page. */
  async unpublishTheme(user: User, id: string) {
    const theme = await this.ownedTheme(user, id);
    await this.storeTemplateRepository.update(theme.id, { isActive: false });
    return this.getStorefront(user, theme.storeId);
  }

  /** Delete a theme, live or not (deleting the live one leaves the store without a theme). */
  async removeTheme(user: User, id: string) {
    const theme = await this.ownedTheme(user, id);
    await this.storeTemplateRepository.delete(theme.id);
    return { id, wasPublished: theme.isActive };
  }

  /** Cache a theme's config so the storefront can preview it (library themes). */
  async previewTheme(user: User, id: string) {
    const theme = await this.ownedTheme(user, id);
    return { previewId: this.storePreviewConfig(theme.config, user.id) };
  }

  private presentTheme(theme: StoreTemplate) {
    const sections: any[] = theme.config?.sections ?? [];
    const hero = sections.find((s) => s?.type === 'hero');
    return {
      id: theme.id,
      name: theme.name || PRESET_NAMES[theme.type] || 'Theme',
      type: theme.type,
      presetId: theme.presetId,
      defaultLanguage: theme.defaultLanguage,
      published: theme.isActive,
      thumbnail: hero?.backgroundImage || hero?.image || null,
      colors: {
        primary: theme.config?.colors?.primary ?? null,
        background: theme.config?.colors?.background ?? null,
      },
      createdAt: theme.createdAt,
      updatedAt: theme.updatedAt,
    };
  }

  /**
   * New themes go live only when the store has none yet; otherwise they land
   * in the library so the live store never changes without the seller's say.
   */
  private async addTheme(store: Store, data: Partial<StoreTemplate>) {
    const slug = await this.ensureStoreSlug(store);
    const hasPublished = await this.storeTemplateRepository.exist({ where: { storeId: store.id, isActive: true } });
    const saved = await this.storeTemplateRepository.save(
      this.storeTemplateRepository.create({
        ...data,
        sellerId: store.owner.id,
        storeId: store.id,
        slug: null,
        isActive: !hasPublished,
      }),
    );
    return { ...this.presentTheme(saved), url: `/${slug}` };
  }

  private validateConfig(config: unknown) {
    try {
      return validateAiTemplateConfig(config);
    } catch (error: any) {
      const issue = error?.issues?.[0];
      const where = issue?.path?.length ? ` (${issue.path.join('.')})` : '';
      throw new BadRequestException(`Invalid theme: ${issue?.message ?? 'unexpected format'}${where}`);
    }
  }

  /** Give the store an address on first use: its name, or a short random suffix when taken. */
  private async ensureStoreSlug(store: Store): Promise<string> {
    if (store.storefrontSlug) return store.storefrontSlug;

    const legacy = await this.storeTemplateRepository.findOne({
      where: { storeId: store.id, slug: Not(IsNull()) },
      order: { isActive: 'DESC', updatedAt: 'DESC' },
    });
    let slug = legacy?.slug && !(await this.isSlugTaken(legacy.slug, store.id)) ? legacy.slug : null;

    if (!slug) {
      const base = this.slugify(store.name);
      slug = !RESERVED_SLUGS.has(base) && !(await this.isSlugTaken(base, store.id)) ? base : null;
      while (!slug) {
        const candidate = `${base}-${randomBytes(3).toString('hex').slice(0, 4)}`;
        if (!(await this.isSlugTaken(candidate, store.id))) slug = candidate;
      }
    }

    store.storefrontSlug = slug;
    await this.storeRepository.update(store.id, { storefrontSlug: slug });
    return slug;
  }

  private async isSlugTaken(slug: string, exceptStoreId: string) {
    const [byStore, byLegacy] = await Promise.all([
      this.storeRepository.exist({ where: { storefrontSlug: slug, id: Not(exceptStoreId) } }),
      this.storeTemplateRepository.exist({ where: { slug, storeId: Not(exceptStoreId) } }),
    ]);
    return byStore || byLegacy;
  }

  private slugify(name: string) {
    const base = (name || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/[\s-]+/g, '-')
      .slice(0, 40)
      .replace(/^-|-$/g, '');
    // Arabic-only names leave nothing behind
    return base.length >= 3 ? base : `store${base ? `-${base}` : ''}`;
  }

  private async ownedStore(user: User, storeId: string, relations: string[] = []) {
    const store = await this.storeRepository.findOne({ where: { id: storeId }, relations: ['owner', ...relations] });
    if (!store) throw new NotFoundException('Store not found');
    if (store.owner?.id !== user.id && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only the store owner can manage the online store');
    }
    return store;
  }

  private async ownedTheme(user: User, id: string) {
    const theme = await this.storeTemplateRepository.findOne({ where: { id } });
    if (!theme?.storeId) throw new NotFoundException('Theme not found');
    await this.ownedStore(user, theme.storeId);
    return theme;
  }

  /**
   * Generate a full storefront config with GPT-4o-mini from the seller's
   * onboarding answers. Returns a validated config (Zod) with all image keys
   * resolved to real URLs. Does NOT persist — that happens on activate.
   *
   * `answers` shape:
   *   { sector, description, ambiance, color?, audience }
   */
  async generateAiTemplate(sellerId: string, answers: any, storeId?: string) {
    // 1. Pull in everything we already know about the store so the AI has rich
    //    context (don't re-ask the seller for data we own).
    let store: Store | null = null;
    if (storeId) {
      store = await this.storeRepository.findOne({
        where: { id: storeId },
        relations: ['categories', 'owner', 'aiAgent'],
      });
      if (store && store.owner?.id !== sellerId) {
        throw new NotFoundException('Store not found');
      }
    }

    const products = store
      ? await this.productRepository.find({
          where: { store: { id: store.id }, status: ProductStatus.ACTIVE },
          relations: ['category'],
          take: 15,
        })
      : [];

    const sector: ImageSector = normalizeSector(answers?.sector);
    const imageCatalogue = getImageCatalogueForPrompt(sector);
    const direction = pickDirection(answers?.ambiance, sector);
    // The store's own photos can be used in the theme ("product:N")
    const withPhotos = products.filter((p) => p.images?.length);
    const productImages = withPhotos.map((p) => this.absoluteImageUrl(p.images[0]));

    // Real contact info we actually have — only include fields that exist, so the
    // storefront never shows invented placeholders. Used both for the prompt
    // context and injected directly into the contact section after generation.
    const contactInfo: {
      address?: string;
      phone?: string;
      email?: string;
      hours?: string;
    } = {};
    if (store?.location) contactInfo.address = store.location;
    if (store?.aiAgent?.whatsappNumber) contactInfo.phone = store.aiAgent.whatsappNumber;
    if (store?.owner?.email) contactInfo.email = store.owner.email;
    if (store?.workingTime) contactInfo.hours = store.workingTime;

    const storeContext = {
      storeName: store?.name || answers?.storeName || 'My Store',
      location: store?.location || 'Algeria',
      categories: store?.categories?.map((c) => c.name) || [],
      products: products.map((p) => ({ name: p.name, category: p.category?.name })),
      productPhotos: withPhotos.map((p, i) => `product:${i + 1} = ${p.name}`),
      contactInfo,
    };

    // 2. Build the prompt and call GPT (with one retry on validation failure).
    let config: any = null;
    let lastError: unknown = null;

    for (let attempt = 0; attempt < 2 && !config; attempt++) {
      try {
        const raw = await this.callAiForTemplate(
          answers,
          storeContext,
          imageCatalogue,
          direction,
          attempt > 0, // stricter reminder on retry
        );
        // 3. Resolve image keys → real URLs, inject REAL contact info (never AI
        //    invented), normalize multilingual objects, then validate with Zod.
        const resolved = await this.resolveTemplateImages(raw, sector, store?.image, productImages);
        this.injectContactInfo(resolved, contactInfo);
        this.normalizeMultilingual(resolved, answers?.defaultLang || 'fr');
        config = validateAiTemplateConfig(resolved);
      } catch (err) {
        lastError = err;
        const issue = (err as any)?.issues?.[0];
        console.error(`AI template generation attempt ${attempt + 1} failed:`, issue ? `${issue.path?.join('.')}: ${issue.message}` : err);
      }
    }

    if (!config) {
      // Hard fallback: adapt an existing preset so the seller still gets something.
      console.error('AI generation failed twice, using preset fallback.', lastError);
      config = await this.buildFallbackAiConfig(storeContext, answers, sector, store?.image);
      this.injectContactInfo(config, contactInfo);
    }

    // Cache the config so the storefront (different origin) can fetch it for a
    // live preview by id.
    const previewId = this.storePreviewConfig(config, sellerId);

    return {
      type: TemplateType.AI,
      config,
      aiAnswers: answers,
      previewId,
    };
  }

  /** Store a config in the preview cache and return its id. Prunes expired entries. */
  private storePreviewConfig(config: any, ownerId: string): string {
    const now = Date.now();
    // Prune expired entries opportunistically.
    for (const [key, val] of this.previewCache) {
      if (val.expiresAt <= now) this.previewCache.delete(key);
    }
    const previewId = `prev_${randomBytes(16).toString('hex')}`;
    this.previewCache.set(previewId, {
      config,
      ownerId,
      expiresAt: now + this.PREVIEW_TTL_MS,
    });
    return previewId;
  }

  /** Public: fetch a cached preview config by id (used by the storefront). */
  getPreviewConfig(previewId: string): any {
    const entry = this.previewCache.get(previewId);
    if (!entry || entry.expiresAt <= Date.now()) {
      this.previewCache.delete(previewId);
      throw new NotFoundException('Preview not found or expired');
    }
    return entry.config;
  }

  /** Build the theme prompt (design system + art direction) and call the model. */
  private async callAiForTemplate(
    answers: any,
    storeContext: any,
    imageCatalogue: string,
    direction: DesignDirection,
    isRetry: boolean,
  ): Promise<any> {
    const productList =
      storeContext.products
        .slice(0, 10)
        .map((p: any) => `- ${p.name}${p.category ? ` (${p.category})` : ''}`)
        .join('\n') || '(no products yet)';
    const lengthGuidance: Record<string, string> = {
      simple: '4-5 sections: hero, featured_products, one trust or marquee band, and one of categories / faq / whatsapp_cta.',
      medium: '6-7 sections mixing selling (products, categories, trust) and storytelling (split_editorial or rich_text, testimonials or faq).',
      long: '8-10 sections: a full brand page with storytelling, an image_banner, testimonials, faq and a whatsapp_cta or contact at the end.',
    };
    const sectionGuidance = lengthGuidance[(answers?.length || 'medium').toLowerCase()] || lengthGuidance.medium;
    const ci = storeContext.contactInfo || {};
    const knownContact = [ci.address && 'address', ci.phone && 'phone', ci.email && 'email', ci.hours && 'hours'].filter(Boolean).join(', ') || 'none';

    const prompt = `You are a senior Shopify theme designer and bilingual copywriter. Design a distinctive, premium storefront theme (JSON) for an Algerian online store that sells with cash on delivery.

STORE
- Name: ${storeContext.storeName}
- Location: ${storeContext.location}
- Sector: ${answers?.sector || 'General'}
- Seller's description: ${answers?.description || '(none)'}
- Mood: ${answers?.ambiance || 'Modern'} · Audience: ${answers?.audience || 'Everyone'}
- Preferred color: ${answers?.color || '(none, choose)'}
- Categories: ${storeContext.categories.join(', ') || 'general'}
- Products:
${productList}
- Product photos you may use as images: ${storeContext.productPhotos?.length ? storeContext.productPhotos.join('; ') : 'none'}
- Real contact info on file: ${knownContact}

ART DIRECTION (follow it closely; it is what makes this store look different from others)
${direction.brief}
${answers?.color ? `Build the palette around ${answers.color} (as primary or accent) while keeping this direction.` : ''}

JSON SHAPE
{
  "storeName": "${storeContext.storeName}",
  "currency": "DZD",
  "layout": "modern"|"classic"|"minimal"|"editorial"|"bold",
  "colors": { "primary", "accent", "background", "backgroundSecondary" (subtle alt background), "text", "textSecondary", "border", "buttonPrimary": hex each. Text must contrast strongly with background (WCAG AA). },
  "fonts": { "heading": font, "body": font, "arabic": arabic font },
  ${STYLE_GUIDE},
  "sections": [ ... ]
}
Fonts: ${FONT_CHOICES}

SECTIONS
${SECTION_CATALOGUE}

Length: ${sectionGuidance}
Composition: start with hero; put featured_products in the first three sections; vary layouts and schemes so the page has rhythm; do not repeat a section type unless it is split_editorial or image_banner with different content.

IMAGE LIBRARY (keys you may use; prefer imageQuery when nothing fits):
${imageCatalogue}

COPY RULES
- Specific to THIS store and its products, confident and warm, short headings. Natural French, Modern Standard Arabic and English.
- True for every store here: cash on delivery, delivery across Algeria (58 wilayas), order confirmed by phone. Never invent prices, discounts, guarantees, awards, statistics, addresses, phone numbers or emails.
- Trust badges, marquee items and features may only state: cash on delivery, delivery across Algeria / to 58 wilayas, order confirmed by phone, help on WhatsApp, quality you can check at delivery, and qualities of the products themselves. Never "free delivery", "24/7", "money-back", "warranty" or numbers you were not given.
${isRetry ? '- Your previous answer was invalid. Follow the JSON shape exactly, include hero and featured_products, and fill en+fr+ar in every ML.' : ''}

Return only the JSON object.`;

    const response = await this.openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: prompt }],
      temperature: isRetry ? 0.6 : 0.95,
      max_tokens: 6000,
      response_format: { type: 'json_object' },
    });
    const content = response.choices[0]?.message?.content || '{}';
    const parsed = JSON.parse(content.replace(/```json\n?|\n?```/g, '').trim());
    // Tolerate common shape slips: { sections: { hero: {...} } }, "section_type", missing "visible"
    if (parsed.sections && !Array.isArray(parsed.sections) && typeof parsed.sections === 'object') {
      parsed.sections = Object.entries(parsed.sections).map(([type, value]: [string, any]) => ({ type, ...value }));
    }
    if (Array.isArray(parsed.sections)) {
      parsed.sections = parsed.sections.map((section: any) => ({
        ...section,
        type: section.type ?? section.section_type ?? section.kind ?? section.name,
        visible: section.visible !== false,
      }));
    }
    parsed.designDirection = direction.id;
    return parsed;
  }

  /**
   * Turn every image request in an AI config (imageKey / imageQuery /
   * "product:N") into a URL through the image library, without repeating a
   * photo within the theme. The store image becomes the logo.
   */
  private async resolveTemplateImages(config: any, sector: ImageSector, storeImage?: string, productImages: string[] = []): Promise<any> {
    const used = new Set<string>();
    const resolve = (key: string | undefined, query: string | undefined, role: ImageRole, width?: number) =>
      this.imageLibrary.resolve({ key, query, sector, role, width }, used, productImages);
    const takeRequest = (section: any) => {
      const key = typeof section.imageKey === 'string' ? section.imageKey : typeof section.image === 'string' && section.image.startsWith('product:') ? section.image : undefined;
      const query = typeof section.imageQuery === 'string' ? section.imageQuery : undefined;
      delete section.imageKey;
      delete section.imageQuery;
      return { key, query };
    };

    for (const section of Array.isArray(config?.sections) ? config.sections : []) {
      switch (section.type) {
        case 'hero': {
          const { key, query } = takeRequest(section);
          if (section.layout !== 'minimal') {
            section.backgroundImage = await resolve(key, query, 'hero', 1920);
          }
          if (section.layout === 'collage') {
            const extra: string[] = Array.isArray(section.imageQueries) ? section.imageQueries.slice(0, 2) : [];
            section.images = [];
            for (let i = 0; i < 2; i++) section.images.push(await resolve(undefined, extra[i] ?? query, 'editorial', 900));
          }
          delete section.imageQueries;
          break;
        }
        case 'split_editorial': {
          const { key, query } = takeRequest(section);
          section.image = await resolve(key, query, 'editorial', 1200);
          break;
        }
        case 'image_banner': {
          const { key, query } = takeRequest(section);
          section.image = await resolve(key, query, 'banner', 1920);
          break;
        }
        case 'about': {
          const { key, query } = takeRequest(section);
          if (key || query) section.image = await resolve(key, query, 'about', 1200);
          else if (storeImage) section.image = this.absoluteImageUrl(storeImage);
          break;
        }
        default:
          delete section.imageKey;
          delete section.imageQuery;
      }
    }

    if (storeImage) config.logo = this.absoluteImageUrl(storeImage);
    return config;
  }

  /**
   * Inject the store's REAL contact info into any contact section. Only sets
   * fields we actually have (never invented placeholders), and removes the
   * message form — the storefront does not handle submissions. If no real
   * contact info exists at all, the contact section is dropped entirely.
   */
  private injectContactInfo(
    config: any,
    contactInfo: { address?: string; phone?: string; email?: string; hours?: string },
  ): void {
    if (!Array.isArray(config?.sections)) return;

    const hasAnyContact = !!(
      contactInfo.address ||
      contactInfo.phone ||
      contactInfo.email ||
      contactInfo.hours
    );

    config.sections = config.sections.filter((section: any) => {
      // The WhatsApp band needs the store's real number
      if (section.type === 'whatsapp_cta') {
        if (!contactInfo.phone) return false;
        section.phone = contactInfo.phone;
        return true;
      }
      if (section.type !== 'contact') return true;
      // Drop the contact section if we have no real info to show.
      if (!hasAnyContact) return false;

      section.contactInfo = {
        ...(contactInfo.address ? { address: contactInfo.address } : {}),
        ...(contactInfo.phone ? { phone: contactInfo.phone } : {}),
        ...(contactInfo.email ? { email: contactInfo.email } : {}),
        ...(contactInfo.hours ? { hours: contactInfo.hours } : {}),
      };
      // Never render a contact form (no submission handling).
      section.showForm = false;
      return true;
    });
  }

  /**
   * Recursively ensure every multilingual text object (has en/fr/ar) also has a
   * `default_lang`. The storefront's resolver requires it, otherwise the text
   * renders as "[object Object]". GPT sometimes omits it — this guarantees it.
   */
  private normalizeMultilingual(node: any, defaultLang: 'en' | 'fr' | 'ar'): void {
    if (!node || typeof node !== 'object') return;

    if (Array.isArray(node)) {
      for (const item of node) this.normalizeMultilingual(item, defaultLang);
      return;
    }

    const hasAllLangs =
      typeof node.en === 'string' &&
      typeof node.fr === 'string' &&
      typeof node.ar === 'string';

    if (hasAllLangs) {
      if (!node.default_lang || !['en', 'fr', 'ar'].includes(node.default_lang)) {
        node.default_lang = defaultLang;
      }
      // An ML leaf has no further nested ML to normalize.
      return;
    }

    for (const key of Object.keys(node)) {
      this.normalizeMultilingual(node[key], defaultLang);
    }
  }

  /**
   * Last-resort fallback when the AI call/validation fails twice: clone an
   * existing preset that roughly matches the sector and personalize the name.
   * Guarantees the seller always gets a working, valid config.
   */
  private async buildFallbackAiConfig(
    storeContext: any,
    answers: any,
    sector: ImageSector,
    storeImage?: string,
  ): Promise<any> {
    // Map sector → a sensible existing preset id.
    const presetBySector: Record<ImageSector, string> = {
      fashion: 'dawn',
      beauty: 'sense',
      electronics: 'studio',
      food: 'taste',
      home: 'atelier',
      sport: 'refresh',
      kids: 'bloom',
      jewelry: 'noir',
      perfume: 'noir',
      craft: 'craft',
      general: 'souk',
    };
    const presetId = presetBySector[sector] || 'dawn';
    let preset = await this.presetRepository.findOne({ where: { id: presetId } });
    if (!preset) {
      const all = await this.getPresets();
      preset = all[0];
    }
    const config = fillStoreName(JSON.parse(JSON.stringify(preset.config)), storeContext.storeName);
    config.storeName = storeContext.storeName;
    if (storeImage) config.logo = this.absoluteImageUrl(storeImage);
    return config;
  }

  /**
   * Persist an AI-generated template. Receives the (already generated &
   * validated) config plus the original answers and the seller's chosen
   * default language, then saves & activates it like the preset flow.
   */
  async activateAiTemplate(
    user: User,
    params: {
      storeId: string;
      config: any;
      aiAnswers: any;
      defaultLanguage: 'en' | 'fr' | 'ar';
    },
  ) {
    const { storeId, config, aiAnswers, defaultLanguage } = params;
    const store = await this.ownedStore(user, storeId);

    // Re-validate before persisting (never trust client-sent config blindly).
    this.normalizeMultilingual(config, defaultLanguage);
    return this.addTheme(store, {
      name: PRESET_NAMES[TemplateType.AI],
      defaultLanguage,
      type: TemplateType.AI,
      config: this.validateConfig(config),
      aiAnswers,
    });
  }

  // ── MANUAL TEMPLATE (Type 2 — visual editor) ───────────────────────────────

  /**
   * Return a fresh blank config for the manual editor, seeded with the store
   * name and (when present) the store's image as logo. Also caches it so the
   * seller can immediately preview a blank store.
   */
  async getBlankManualTemplate(user: User, storeId: string) {
    const store = await this.ownedStore(user, storeId);

    const config = buildBlankTemplateConfig(store?.name || 'My Store');

    // Seed the logo from the store image if available (direct backend origin).
    if (store?.image) {
      const imageBaseUrl =
        process.env.IMAGE_BASE_URL || process.env.PUBLIC_BASE_URL || 'http://localhost:3000';
      config.logo = store.image.startsWith('http')
        ? store.image
        : `${imageBaseUrl}${store.image}`;
    }

    const previewId = this.storePreviewConfig(config, user.id);
    return { type: TemplateType.MANUAL, config, previewId };
  }

  /**
   * Update the live preview cache for an existing previewId (used while the
   * seller edits, so a reload of the iframe shows the latest config).
   */
  updatePreviewConfig(user: User, previewId: string, config: any): { previewId: string } {
    const entry = this.previewCache.get(previewId);
    if (entry && entry.ownerId !== user.id) throw new NotFoundException('Preview not found');
    this.previewCache.set(previewId, {
      config,
      ownerId: user.id,
      expiresAt: Date.now() + this.PREVIEW_TTL_MS,
    });
    return { previewId };
  }

  /**
   * Persist a manually-built template. Validates, deactivates other templates,
   * activates this one.
   */
  async activateManualTemplate(
    user: User,
    params: {
      storeId: string;
      config: any;
      defaultLanguage: 'en' | 'fr' | 'ar';
      name?: string;
    },
  ) {
    const { storeId, config, defaultLanguage, name } = params;
    const store = await this.ownedStore(user, storeId);

    this.normalizeMultilingual(config, defaultLanguage);
    return this.addTheme(store, {
      name: name || PRESET_NAMES[TemplateType.MANUAL],
      defaultLanguage,
      type: TemplateType.MANUAL,
      config: this.validateConfig(config),
    });
  }

  async activateTemplateWithAI(user: User, dto: ActivateTemplateDto) {
    const { storeId, presetId, defaultLanguage } = dto;

    // 1. Fetch the store with categories
    const store = await this.ownedStore(user, storeId, ['categories', 'aiAgent']);

    // 2. Fetch the store's products
    const products = await this.productRepository.find({
      where: { store: { id: storeId }, status: ProductStatus.ACTIVE },
      relations: ['category'],
      take: 20, // Limit to avoid huge prompts
    });

    // 3. Fetch the template preset
    const preset = await this.presetRepository.findOne({ where: { id: presetId } });
    if (!preset) {
      throw new NotFoundException('Template preset not found');
    }

    // 4. Build store context for AI
    const storeContext = {
      storeName: store.name,
      location: store.location || 'Algeria',
      wilayas: store.supportedWilayas?.map(w => w.wilayaName).slice(0, 5) || [],
      categories: store.categories?.map(c => c.name) || [],
      products: products.map(p => ({
        name: p.name,
        description: p.description?.substring(0, 100),
        category: p.category?.name,
        price: p.price,
      })),
    };

    // 5. Rewrite the preset's texts for this store, then add the store's own details
    const config = await this.personalizeConfig(JSON.parse(JSON.stringify(preset.config)), storeContext, defaultLanguage);
    config.storeName = store.name;
    if (store.image) config.logo = this.absoluteImageUrl(store.image);
    this.injectContactInfo(config, this.contactInfoFor(store));

    // 6. Add it to the store's themes (published if the store has none yet)
    return this.addTheme(store, {
      name: preset.name,
      defaultLanguage,
      type: TemplateType.DEFAULT,
      presetId,
      config: this.validateConfig(config),
    });
  }

  /** The store's current contact details in contact / WhatsApp sections (so edits to the store show at once). */
  private withLiveContact(config: any, store: Store) {
    const copy = JSON.parse(JSON.stringify(config ?? {}));
    this.injectContactInfo(copy, this.contactInfoFor(store));
    return copy;
  }

  /** Real contact details we hold for the store (never invented). */
  private contactInfoFor(store: Store) {
    const info: { address?: string; phone?: string; email?: string; hours?: string } = {};
    if (store.location) info.address = store.location;
    if (store.aiAgent?.whatsappNumber) info.phone = store.aiAgent.whatsappNumber;
    if (store.owner?.email) info.email = store.owner.email;
    if (store.workingTime) info.hours = store.workingTime;
    return info;
  }

  private absoluteImageUrl(path: string) {
    if (path.startsWith('http')) return path;
    const base = process.env.IMAGE_BASE_URL || process.env.PUBLIC_BASE_URL || 'http://localhost:3000';
    return `${base}${path}`;
  }

  /**
   * Rewrite every text of a preset for this store. Texts are sent as
   * { path: english } and come back as { path: {en, fr, ar} }, so any preset
   * structure (and any new section type) is handled. Without AI the preset's
   * own texts stay, with "{store}" replaced by the store name.
   */
  private async personalizeConfig(config: any, storeContext: any, defaultLanguage: 'en' | 'fr' | 'ar') {
    const fields: Record<string, string> = {};
    const walk = (node: any, path: string) => {
      if (!node || typeof node !== 'object') return;
      if (typeof node.en === 'string' && typeof node.fr === 'string' && typeof node.ar === 'string') {
        if (node.en.trim()) fields[path] = node.en;
        return;
      }
      for (const [key, value] of Object.entries(node)) walk(value, path ? `${path}.${key}` : key);
    };
    walk(config, '');
    const paths = Object.keys(fields).slice(0, 80);

    let rewritten: Record<string, any> = {};
    if (paths.length > 0 && this.configService.get<string>('OPENAI_API_KEY')) {
      const productList = storeContext.products.slice(0, 10).map((p: any) => `- ${p.name}${p.category ? ` (${p.category})` : ''}`).join('\n') || '(no products yet)';
      const prompt = `You adapt the texts of an online store theme to a real Algerian store.

STORE
- Name: ${storeContext.storeName}
- Location: ${storeContext.location}
- Categories: ${storeContext.categories.join(', ') || 'general'}
- Products:
${productList}

RULES
- Rewrite each text so it fits THIS store and its products, keeping the same role, tone and roughly the same length (headings stay short, buttons 1-3 words).
- Keep facts that are true for every store here: cash on delivery, delivery across Algeria (58 wilayas), confirmation by phone. Never invent prices, discounts, guarantees, awards or numbers of customers.
- Replace "{store}" with the store name.
- Customer reviews: keep them believable and generic; keep the first names.
- Give natural, idiomatic text in English, French and Arabic (Modern Standard Arabic, friendly).

Return JSON: { "<path>": { "en": "...", "fr": "...", "ar": "..." }, ... } with exactly these paths:
${JSON.stringify(Object.fromEntries(paths.map((p) => [p, fields[p]])), null, 1)}`;
      try {
        const response = await this.openai.chat.completions.create({
          model: 'gpt-4o-mini',
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.7,
          response_format: { type: 'json_object' },
        });
        rewritten = JSON.parse(response.choices[0]?.message?.content || '{}');
      } catch (error) {
        console.error('Preset personalization failed, keeping preset texts:', (error as Error).message);
      }
    }

    for (const path of paths) {
      const value = rewritten[path];
      if (!value || typeof value.en !== 'string' || typeof value.fr !== 'string' || typeof value.ar !== 'string') continue;
      const keys = path.split('.');
      const parent = keys.slice(0, -1).reduce((node: any, key) => node?.[key], config);
      if (parent) parent[keys[keys.length - 1]] = { en: value.en, fr: value.fr, ar: value.ar, default_lang: defaultLanguage };
    }
    const filled = fillStoreName(config, storeContext.storeName);
    this.normalizeMultilingual(filled, defaultLanguage);
    return filled;
  }
}
