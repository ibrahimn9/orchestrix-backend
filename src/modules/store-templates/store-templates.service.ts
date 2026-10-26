import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Not, Repository } from 'typeorm';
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
  resolveImageKey,
  ImageSector,
} from './ai/template-image-library';
import { validateAiTemplateConfig } from './ai/ai-template.schema';
import { buildBlankTemplateConfig } from './manual/blank-template';

// Helper to create multilingual text objects
function ml(en: string, fr: string, ar: string, default_lang: 'en' | 'fr' | 'ar' = 'fr') {
  return { en, fr, ar, default_lang };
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
  ) {
    this.openai = new OpenAI({
      apiKey: this.configService.get<string>('OPENAI_API_KEY'),
    });
  }

  /** Presets live in code: upsert them on boot so edits reach the database. */
  async onModuleInit() {
    await this.seedPresets();
  }

  async getPresets() {
    return this.presetRepository.find({ order: { name: 'ASC' } });
  }

  async seedPresets() {
    const presets = [
      // 1. DAWN - Minimalist, content-first (like Shopify Dawn)
      {
        id: 'dawn',
        name: 'Dawn',
        description: 'Clean, fast, minimalist theme perfect for any store. Shopify\'s signature style.',
        previewImage: 'https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=800&q=80',
        config: {
          storeName: 'Dawn Store',
          currency: 'DZD',
          layout: 'minimal',

          colors: {
            primary: '#1A1A1A',
            primaryDark: '#000000',
            primaryLight: '#333333',
            secondary: '#F3F3F3',
            accent: '#121212',
            background: '#FFFFFF',
            backgroundSecondary: '#FAFAFA',
            backgroundTertiary: '#F5F5F5',
            text: '#121212',
            textSecondary: '#5C5C5C',
            textLight: '#868686',
            border: '#E5E5E5',
            borderLight: '#F0F0F0',
            buttonPrimary: '#121212',
            buttonPrimaryHover: '#000000',
            buttonSecondary: '#FFFFFF',
            buttonSecondaryHover: '#F5F5F5',
            success: '#198754',
            warning: '#FFC107',
            error: '#DC3545',
            info: '#0DCAF0',
            overlay: 'rgba(0, 0, 0, 0.6)',
            shadow: 'rgba(0, 0, 0, 0.08)'
          },

          fonts: {
            heading: 'Assistant',
            body: 'Assistant',
            headingWeight: 'bold',
            bodyWeight: 'normal',
            baseFontSize: 16,
            scaleRatio: 1.25,
            headingLetterSpacing: 'tight',
            bodyLetterSpacing: 'normal',
            headingLineHeight: 1.2,
            bodyLineHeight: 1.6
          },

          spacing: {
            containerWidth: 'wide',
            sectionPaddingY: 'large',
            sectionPaddingX: 'medium',
            gridGap: 'medium',
            cardPadding: 'medium',
            borderRadius: 'none'
          },

          buttons: {
            primaryStyle: 'solid',
            secondaryStyle: 'outline',
            cornerRadius: 'none',
            size: 'medium',
            textTransform: 'uppercase'
          },

          effects: {
            pageTransition: 'none',
            scrollAnimation: false,
            parallax: false,
            hoverEffects: true,
            loadingAnimation: 'spinner'
          },

          header: {
            layout: 'center-logo',
            sticky: true,
            transparent: false,
            transparentOverHero: true,
            height: 'standard',
            showCategories: true,
            showSearch: true,
            showCart: true,
            showAccount: false,
            announcementBar: {
              enabled: true,
              text: ml(
                'Free shipping on all orders',
                'Livraison gratuite pour toutes les commandes',
                'شحن مجاني على جميع الطلبات'
              ),
              backgroundColor: '#121212',
              textColor: '#FFFFFF',
              dismissible: true
            }
          },

          footer: {
            layout: 'columns',
            backgroundColor: '#FAFAFA',
            textColor: '#121212',
            columns: {
              showAbout: true,
              showLinks: true,
              showContact: true,
              showSocial: true,
              showNewsletter: true
            },
            social: {
              facebook: '',
              instagram: '',
              twitter: ''
            },
            copyright: ml(
              '© 2026 All rights reserved',
              '© 2026 Tous droits réservés',
              '© 2026 جميع الحقوق محفوظة'
            ),
            paymentIcons: true
          },

          sections: [
            {
              type: 'hero',
              visible: true,
              layout: 'minimal-centered',
              height: 'large',
              heading: ml(
                'Welcome to Dawn Store',
                'Bienvenue chez Dawn Store',
                'مرحباً بك في متجر Dawn'
              ),
              headingSize: 'xxlarge',
              subheading: ml('', '', ''),
              description: ml(
                'Discover our latest collection of carefully selected products for you.',
                'Découvrez notre dernière collection de produits soigneusement sélectionnés pour vous.',
                'اكتشف أحدث مجموعتنا من المنتجات المختارة بعناية من أجلك.'
              ),
              backgroundImage: 'https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1920&q=80',
              mobileBackgroundImage: 'https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=800&q=80',
              backgroundPosition: 'center',
              backgroundSize: 'cover',
              backgroundOverlay: true,
              overlayOpacity: 50,
              overlayColor: '#000000',
              overlayGradient: 'linear-gradient(to bottom, rgba(0,0,0,0.5), rgba(0,0,0,0.7))',
              primaryButton: {
                text: ml('Shop Now', 'Acheter maintenant', 'تسوق الآن'),
                link: '#products',
                style: 'solid',
                size: 'large'
              },
              secondaryButton: {
                text: ml('Learn More', 'En savoir plus', 'اعرف المزيد'),
                link: '/about',
                style: 'outline',
                size: 'large'
              },
              contentPosition: 'center',
              textAlign: 'center',
              parallax: true,
              animation: 'fade',
              showScrollIndicator: false
            },
            {
              type: 'featured_products',
              visible: true,
              heading: ml('Featured Products', 'Produits Vedettes', 'منتجات مميزة'),
              description: ml(
                'Discover our selection of popular products',
                'Découvrez notre sélection de produits populaires',
                'اكتشف مجموعتنا من المنتجات الشائعة'
              ),
              columns: { mobile: 2, tablet: 3, desktop: 4 },
              count: 8,
              cardStyle: 'minimal',
              imageRatio: 'portrait',
              showVendor: false,
              showPrice: true,
              showComparePrice: true,
              showRating: false,
              showQuickView: true,
              showAddToCart: true,
              hoverEffect: 'lift',
              showSecondImage: true,
              enableFilters: false,
              enableSort: false,
              loadMoreStyle: 'button'
            },
            {
              type: 'categories',
              visible: true,
              heading: ml('Browse by Category', 'Parcourir par Catégorie', 'تصفح حسب الفئة'),
              layout: 'grid',
              columns: { mobile: 2, tablet: 3, desktop: 4 },
              style: 'minimal',
              imageRatio: 'square',
              showCount: false,
              hoverEffect: 'zoom'
            }
          ]
        }
      },

      // 2. SENSE - Soft, calming, for beauty & wellness
      {
        id: 'sense',
        name: 'Sense',
        description: 'Soft and calming theme designed for beauty, wellness, and self-care brands.',
        previewImage: 'https://images.unsplash.com/photo-1556228578-8c89e6adf883?auto=format&fit=crop&w=800&q=80',
        config: {
          storeName: 'Sense Beauty',
          currency: 'DZD',
          layout: 'modern',

          colors: {
            primary: '#C9A37D',
            primaryDark: '#A68661',
            primaryLight: '#D4B594',
            secondary: '#E8DDD0',
            accent: '#9B7556',
            background: '#FFFEF9',
            backgroundSecondary: '#FAF7F2',
            backgroundTertiary: '#F5F0E8',
            text: '#2C2420',
            textSecondary: '#6B5D52',
            textLight: '#9B8B7E',
            border: '#E8DDD0',
            borderLight: '#F0E8DD',
            buttonPrimary: '#C9A37D',
            buttonPrimaryHover: '#A68661',
            buttonSecondary: '#FFFFFF',
            buttonSecondaryHover: '#FAF7F2',
            success: '#7FA86F',
            warning: '#E8B963',
            error: '#C97D7D',
            info: '#8BA6C9',
            overlay: 'rgba(44, 36, 32, 0.5)',
            shadow: 'rgba(201, 163, 125, 0.15)'
          },

          fonts: {
            heading: 'Cormorant Garamond',
            body: 'Work Sans',
            headingWeight: 'semibold',
            bodyWeight: 'normal',
            baseFontSize: 16,
            scaleRatio: 1.333,
            headingLetterSpacing: 'normal',
            bodyLetterSpacing: 'normal',
            headingLineHeight: 1.3,
            bodyLineHeight: 1.7
          },

          spacing: {
            containerWidth: 'medium',
            sectionPaddingY: 'xlarge',
            sectionPaddingX: 'large',
            gridGap: 'large',
            cardPadding: 'large',
            borderRadius: 'medium'
          },

          buttons: {
            primaryStyle: 'solid',
            secondaryStyle: 'outline',
            cornerRadius: 'full',
            size: 'medium',
            textTransform: 'capitalize'
          },

          effects: {
            pageTransition: 'fade',
            scrollAnimation: true,
            parallax: true,
            hoverEffects: true,
            loadingAnimation: 'spinner'
          },

          header: {
            layout: 'center-logo',
            sticky: true,
            transparent: true,
            transparentOverHero: true,
            height: 'tall',
            showCategories: true,
            showSearch: true,
            showCart: true,
            showAccount: false,
            announcementBar: {
              enabled: true,
              text: ml(
                'Get -20% on your first order',
                'Profitez de -20% sur votre première commande',
                'احصل على خصم 20% على طلبك الأول'
              ),
              backgroundColor: '#C9A37D',
              textColor: '#FFFFFF',
              dismissible: true
            }
          },

          footer: {
            layout: 'columns',
            backgroundColor: '#FAF7F2',
            textColor: '#2C2420',
            columns: {
              showAbout: true,
              showLinks: true,
              showContact: true,
              showSocial: true,
              showNewsletter: true
            },
            social: {
              instagram: '',
              facebook: ''
            },
            copyright: ml(
              '© 2026 Sense Beauty',
              '© 2026 Sense Beauty',
              '© 2026 Sense Beauty'
            ),
            paymentIcons: true
          },

          sections: [
            {
              type: 'hero',
              visible: true,
              layout: 'asymmetric-split',
              height: 'fullscreen',
              heading: ml('Natural Beauty', 'Beauté Naturelle', 'جمال طبيعي'),
              headingSize: 'xxlarge',
              subheading: ml('Authentic Care', 'Soins Authentiques', 'عناية أصيلة'),
              description: ml(
                'Discover our range of natural products to enhance your beauty. Gentle and effective formulas for all skin types.',
                'Découvrez notre gamme de produits naturels pour sublimer votre beauté. Des formules douces et efficaces pour tous les types de peau.',
                'اكتشف مجموعتنا من المنتجات الطبيعية لتعزيز جمالك. تركيبات لطيفة وفعالة لجميع أنواع البشرة.'
              ),
              backgroundImage: 'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=1920&q=80',
              mobileBackgroundImage: 'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=800&q=80',
              backgroundPosition: 'right center',
              backgroundSize: 'cover',
              backgroundOverlay: false,
              splitRatio: '40/60',
              contentBackgroundColor: '#FBF4EE',
              contentBackgroundOpacity: 95,
              primaryButton: {
                text: ml('Discover the Collection', 'Découvrir la Collection', 'اكتشف المجموعة'),
                link: '#products',
                style: 'solid',
                size: 'large'
              },
              secondaryButton: {
                text: ml('Our Values', 'Nos Valeurs', 'قيمنا'),
                link: '/values',
                style: 'text'
              },
              contentPosition: 'left',
              textAlign: 'left',
              paddingLeft: 'large',
              parallax: false,
              animation: 'slide-left',
              badge: { text: ml('100% Natural', '100% Naturel', '100% طبيعي'), style: 'pill' }
            },
            {
              type: 'about',
              visible: true,
              heading: ml('Philosophy', 'Philosophie', 'الفلسفة'),
              description: ml('Beauty comes from within', 'La beauté vient de l\'intérieur', 'الجمال يأتي من الداخل'),
              content: ml(
                'We believe in authentic and lasting beauty. Our products are formulated with natural and ethical ingredients to enhance your natural beauty.',
                'Nous croyons en la beauté authentique et durable. Nos produits sont formulés avec des ingrédients naturels et éthiques pour sublimer votre beauté naturelle.',
                'نؤمن بالجمال الأصيل والدائم. منتجاتنا مصنوعة من مكونات طبيعية وأخلاقية لتعزيز جمالك الطبيعي.'
              ),
              layout: 'feature-grid',
              image: 'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=1200&q=80',
              backgroundColor: '#F9F7F4',
              textColor: '#2C2420',
              features: [
                { icon: 'leaf', title: ml('Natural Ingredients', 'Ingrédients Naturels', 'مكونات طبيعية'), description: ml('100% plant-based', '100% d\'origine végétale', '100% نباتي') },
                { icon: 'recycle', title: ml('Eco-Responsible', 'Éco-responsable', 'صديق للبيئة'), description: ml('Recyclable packaging', 'Emballages recyclables', 'تغليف قابل لإعادة التدوير') },
                { icon: 'sparkles', title: ml('Visible Results', 'Résultats Visibles', 'نتائج واضحة'), description: ml('Within 7 days of use', 'Dès 7 jours d\'utilisation', 'خلال 7 أيام من الاستخدام') },
                { icon: 'heart', title: ml('Cruelty-Free', 'Cruelty-Free', 'غير مختبر على الحيوانات'), description: ml('Not tested on animals', 'Non testé sur les animaux', 'غير مختبر على الحيوانات') }
              ],
              button: {
                text: ml('Learn More', 'En savoir plus', 'اعرف المزيد'),
                link: '/about',
                style: 'solid'
              }
            },
            {
              type: 'featured_products',
              visible: true,
              heading: ml('Our Essentials', 'Nos Essentiels', 'منتجاتنا الأساسية'),
              description: ml('Products that take care of you', 'Des produits qui prennent soin de vous', 'منتجات تعتني بك'),
              columns: { mobile: 1, tablet: 2, desktop: 3 },
              count: 6,
              cardStyle: 'shadow',
              imageRatio: 'square',
              showVendor: true,
              showPrice: true,
              showComparePrice: false,
              showRating: true,
              showQuickView: true,
              showAddToCart: true,
              hoverEffect: 'lift',
              showSecondImage: true,
              enableFilters: true,
              enableSort: true,
              loadMoreStyle: 'button'
            },
            {
              type: 'categories',
              visible: true,
              heading: ml('Collections', 'Collections', 'المجموعات'),
              description: ml('Explore our product ranges', 'Explorez nos gammes de produits', 'استكشف مجموعات منتجاتنا'),
              layout: 'grid',
              columns: { mobile: 2, tablet: 3, desktop: 4 },
              style: 'overlay',
              imageRatio: 'portrait',
              showCount: true,
              hoverEffect: 'overlay'
            }
          ]
        }
      },

      // 3. CRAFT - Editorial, storytelling, warm tones
      {
        id: 'craft',
        name: 'Craft',
        description: 'Editorial theme for brands that tell a story. Warm, authentic, artisanal.',
        previewImage: 'https://images.unsplash.com/photo-1555529902-5261145633bf?auto=format&fit=crop&w=800&q=80',
        config: {
          storeName: 'Craft Goods',
          currency: 'DZD',
          layout: 'editorial',

          colors: {
            primary: '#8B6F47',
            primaryDark: '#6B5537',
            primaryLight: '#A38A67',
            secondary: '#C9B5A0',
            accent: '#D4A574',
            background: '#FBF8F3',
            backgroundSecondary: '#F5F0E8',
            backgroundTertiary: '#EDE6DA',
            text: '#3A3128',
            textSecondary: '#6B5D4F',
            textLight: '#9B8B7A',
            border: '#D4C9BB',
            borderLight: '#E8DDD0',
            buttonPrimary: '#8B6F47',
            buttonPrimaryHover: '#6B5537',
            buttonSecondary: '#FBF8F3',
            buttonSecondaryHover: '#F5F0E8',
            success: '#7A9B6F',
            warning: '#D4A574',
            error: '#B87D6F',
            info: '#7A8B9B',
            overlay: 'rgba(58, 49, 40, 0.6)',
            shadow: 'rgba(139, 111, 71, 0.2)'
          },

          fonts: {
            heading: 'Libre Baskerville',
            body: 'Source Sans Pro',
            headingWeight: 'bold',
            bodyWeight: 'normal',
            baseFontSize: 17,
            scaleRatio: 1.414,
            headingLetterSpacing: 'tight',
            bodyLetterSpacing: 'normal',
            headingLineHeight: 1.25,
            bodyLineHeight: 1.7
          },

          spacing: {
            containerWidth: 'narrow',
            sectionPaddingY: 'xlarge',
            sectionPaddingX: 'large',
            gridGap: 'large',
            cardPadding: 'large',
            borderRadius: 'small'
          },

          buttons: {
            primaryStyle: 'solid',
            secondaryStyle: 'ghost',
            cornerRadius: 'small',
            size: 'large',
            textTransform: 'none'
          },

          effects: {
            pageTransition: 'fade',
            scrollAnimation: true,
            parallax: true,
            hoverEffects: true,
            loadingAnimation: 'bar'
          },

          header: {
            layout: 'left-logo',
            sticky: true,
            transparent: false,
            transparentOverHero: false,
            height: 'tall',
            showCategories: true,
            showSearch: true,
            showCart: true,
            showAccount: false,
            announcementBar: {
              enabled: true,
              text: ml(
                'Handmade with love | Delivery within 48h',
                'Fait main avec amour | Livraison sous 48h',
                'صنع يدوي بحب | التوصيل خلال 48 ساعة'
              ),
              backgroundColor: '#8B6F47',
              textColor: '#FBF8F3',
              dismissible: false
            }
          },

          footer: {
            layout: 'columns',
            backgroundColor: '#3A3128',
            textColor: '#FBF8F3',
            columns: {
              showAbout: true,
              showLinks: true,
              showContact: true,
              showSocial: true,
              showNewsletter: true
            },
            social: {
              instagram: '',
              facebook: '',
              twitter: ''
            },
            copyright: ml(
              '© 2026 Craft Goods — Made with passion',
              '© 2026 Craft Goods — Fait avec passion',
              '© 2026 Craft Goods — صنع بشغف'
            ),
            paymentIcons: true
          },

          sections: [
            {
              type: 'hero',
              visible: true,
              layout: 'editorial',
              height: 'large',
              heading: ml('The Art of Craftsmanship', 'L\'Art de l\'Artisanat', 'فن الحرفية'),
              headingSize: 'xxxlarge',
              subheading: ml('Every piece tells a story', 'Chaque pièce raconte une histoire', 'كل قطعة تحكي قصة'),
              description: ml(
                'Discover unique creations, handmade by passionate artisans. Authenticity and exceptional quality.',
                'Découvrez des créations uniques, fabriquées à la main par des artisans passionnés. Authenticité et qualité exceptionnelle.',
                'اكتشف إبداعات فريدة، مصنوعة يدوياً من قبل حرفيين شغوفين. أصالة وجودة استثنائية.'
              ),
              backgroundImage: 'https://images.unsplash.com/photo-1555529902-5261145633bf?auto=format&fit=crop&w=1920&q=80',
              mobileBackgroundImage: 'https://images.unsplash.com/photo-1555529902-5261145633bf?auto=format&fit=crop&w=800&q=80',
              backgroundPosition: 'center',
              backgroundSize: 'cover',
              backgroundOverlay: true,
              overlayOpacity: 45,
              overlayColor: '#3A3128',
              overlayGradient: 'linear-gradient(135deg, rgba(58,49,40,0.6), rgba(58,49,40,0.3))',
              primaryButton: {
                text: ml('Explore the Collection', 'Explorer la Collection', 'استكشف المجموعة'),
                link: '#products',
                style: 'solid',
                size: 'large'
              },
              contentPosition: 'bottom-left',
              textAlign: 'left',
              maxContentWidth: '600px',
              parallax: true,
              animation: 'fade-up',
              showTrust: true,
              trustElements: [
                ml('Rated 4.9/5', 'Noté 4.9/5', 'تقييم 4.9/5'),
                ml('500+ Clients', '500+ Clients', '500+ عميل'),
                ml('Handmade', 'Fait Main', 'صنع يدوي')
              ]
            },
            {
              type: 'trust_badges',
              visible: true,
              variant: 'minimal',
              badges: [
                { icon: 'hand', label: ml('Handmade', 'Fait Main', 'صنع يدوي') },
                { icon: 'truck', label: ml('48h Delivery', 'Livraison 48h', 'توصيل 48 ساعة') },
                { icon: 'return', label: ml('30-Day Returns', 'Retour 30 jours', 'إرجاع 30 يوم') },
                { icon: 'support', label: ml('Dedicated Support', 'Support Dédié', 'دعم مخصص') }
              ]
            },
            {
              type: 'split_editorial',
              visible: true,
              heading: ml('Artisanal Excellence', 'L\'Excellence Artisanale', 'التميز الحرفي'),
              eyebrow: ml('Our Philosophy', 'Notre Philosophie', 'فلسفتنا'),
              description: ml(
                'Each creation is the result of know-how passed down from generation to generation. We perpetuate traditional techniques while adding a touch of modernity.',
                'Chaque création est le fruit d\'un savoir-faire transmis de génération en génération. Nous perpétuons les techniques traditionnelles tout en apportant une touche de modernité.',
                'كل إبداع هو نتيجة خبرة متوارثة عبر الأجيال. نحافظ على التقنيات التقليدية مع إضافة لمسة من الحداثة.'
              ),
              image: 'https://images.unsplash.com/photo-1452860606245-08befc0ff44b?auto=format&fit=crop&w=1200&q=80',
              imagePosition: 'left',
              features: [
                ml('Noble and durable materials', 'Matériaux nobles et durables', 'مواد نبيلة ومتينة'),
                ml('Ancestral techniques', 'Techniques ancestrales', 'تقنيات تقليدية'),
                ml('Numbered unique pieces', 'Pièces uniques numérotées', 'قطع فريدة مرقمة')
              ],
              button: {
                text: ml('Discover', 'Découvrir', 'اكتشف'),
                link: '/about',
                style: 'solid'
              }
            },
            {
              type: 'categories',
              visible: true,
              heading: ml('Our Collections', 'Nos Collections', 'مجموعاتنا'),
              layout: 'grid',
              columns: { mobile: 2, tablet: 3, desktop: 4 },
              style: 'featured',
              imageRatio: 'square',
              showCount: false,
              hoverEffect: 'lift'
            },
            {
              type: 'featured_products',
              visible: true,
              heading: ml('Signature Pieces', 'Pièces Signature', 'قطع مميزة'),
              description: ml('Our most appreciated creations', 'Nos créations les plus appréciées', 'إبداعاتنا الأكثر تقديراً'),
              columns: { mobile: 1, tablet: 2, desktop: 3 },
              count: 6,
              cardStyle: 'standard',
              imageRatio: 'portrait',
              showVendor: true,
              showPrice: true,
              showComparePrice: false,
              showRating: false,
              showQuickView: false,
              showAddToCart: true,
              hoverEffect: 'zoom',
              showSecondImage: false,
              enableFilters: false,
              enableSort: false,
              loadMoreStyle: 'button'
            },
            {
              type: 'split_editorial',
              visible: true,
              heading: ml('A Sustainable Commitment', 'Un Engagement Durable', 'التزام مستدام'),
              eyebrow: ml('Responsibility', 'Responsabilité', 'المسؤولية'),
              description: ml(
                'We work hand in hand with local artisans, guaranteeing fair working conditions and responsible production.',
                'Nous travaillons main dans la main avec des artisans locaux, garantissant des conditions de travail équitables et une production responsable.',
                'نعمل جنباً إلى جنب مع الحرفيين المحليين، مما يضمن ظروف عمل عادلة وإنتاج مسؤول.'
              ),
              image: 'https://images.unsplash.com/photo-1544367567-0f2fcb009e0b?auto=format&fit=crop&w=1200&q=80',
              imagePosition: 'right',
              features: [
                ml('Fair trade', 'Commerce équitable', 'تجارة عادلة'),
                ml('Local production', 'Production locale', 'إنتاج محلي'),
                ml('Eco-responsible materials', 'Matériaux éco-responsables', 'مواد صديقة للبيئة')
              ],
              button: {
                text: ml('Our Values', 'Nos Valeurs', 'قيمنا'),
                link: '/values',
                style: 'outline'
              }
            },
            {
              type: 'about',
              visible: true,
              heading: ml('Our Craftsmanship', 'Notre Savoir-Faire', 'حرفيتنا'),
              description: ml('A perpetuated tradition', 'Une tradition perpétuée', 'تقليد متوارث'),
              content: ml(
                'Each product is the result of meticulous work, carried out in respect of traditional techniques. We work with local artisans to offer you authentic and durable pieces.',
                'Chaque produit est le fruit d\'un travail minutieux, réalisé dans le respect des techniques traditionnelles. Nous travaillons avec des artisans locaux pour vous offrir des pièces authentiques et durables.',
                'كل منتج هو نتيجة عمل دقيق، تم تنفيذه مع احترام التقنيات التقليدية. نعمل مع الحرفيين المحليين لنقدم لك قطعاً أصيلة ومتينة.'
              ),
              layout: 'image-showcase',
              image: 'https://images.unsplash.com/photo-1452860606245-08befc0ff44b?auto=format&fit=crop&w=1200&q=80',
              gallery: [
                'https://images.unsplash.com/photo-1544367567-0f2fcb009e0b?auto=format&fit=crop&w=400&q=80',
                'https://images.unsplash.com/photo-1586495777744-4413f21062fa?auto=format&fit=crop&w=400&q=80',
                'https://images.unsplash.com/photo-1590736969955-71cc94901144?auto=format&fit=crop&w=400&q=80'
              ],
              backgroundColor: '#FBF8F3',
              textColor: '#3A3128',
              stats: [
                { value: '15+', label: ml('Years of experience', 'Années d\'expérience', 'سنوات من الخبرة') },
                { value: '100%', label: ml('Handmade', 'Fait main', 'صنع يدوي') },
                { value: '50+', label: ml('Partner artisans', 'Artisans partenaires', 'حرفيون شركاء') }
              ],
              button: {
                text: ml('Discover our story', 'Découvrir notre histoire', 'اكتشف قصتنا'),
                link: '/about',
                style: 'solid'
              }
            }
          ]
        }
      },

      // 4. REFRESH - Clean, modern, fashion-forward
      {
        id: 'refresh',
        name: 'Refresh',
        description: 'Modern and fresh theme for fashion and lifestyle brands. Clean and bold.',
        previewImage: 'https://images.unsplash.com/photo-1469334031218-e382a71b716b?auto=format&fit=crop&w=800&q=80',
        config: {
          storeName: 'Refresh',
          currency: 'DZD',
          layout: 'modern',

          colors: {
            primary: '#2D2D2D',
            primaryDark: '#1A1A1A',
            primaryLight: '#424242',
            secondary: '#EFEFEF',
            accent: '#FF6B6B',
            background: '#FFFFFF',
            backgroundSecondary: '#FAFAFA',
            backgroundTertiary: '#F0F0F0',
            text: '#1A1A1A',
            textSecondary: '#6B6B6B',
            textLight: '#9B9B9B',
            border: '#DEDEDE',
            borderLight: '#EFEFEF',
            buttonPrimary: '#2D2D2D',
            buttonPrimaryHover: '#1A1A1A',
            buttonSecondary: '#FF6B6B',
            buttonSecondaryHover: '#E65555',
            success: '#4ECDC4',
            warning: '#FFE66D',
            error: '#FF6B6B',
            info: '#95E1D3',
            overlay: 'rgba(26, 26, 26, 0.7)',
            shadow: 'rgba(0, 0, 0, 0.1)'
          },

          fonts: {
            heading: 'Montserrat',
            body: 'Open Sans',
            headingWeight: 'extrabold',
            bodyWeight: 'normal',
            baseFontSize: 16,
            scaleRatio: 1.25,
            headingLetterSpacing: 'tight',
            bodyLetterSpacing: 'normal',
            headingLineHeight: 1.2,
            bodyLineHeight: 1.6
          },

          spacing: {
            containerWidth: 'wide',
            sectionPaddingY: 'medium',
            sectionPaddingX: 'medium',
            gridGap: 'medium',
            cardPadding: 'medium',
            borderRadius: 'none'
          },

          buttons: {
            primaryStyle: 'solid',
            secondaryStyle: 'solid',
            cornerRadius: 'none',
            size: 'medium',
            textTransform: 'uppercase'
          },

          effects: {
            pageTransition: 'slide',
            scrollAnimation: true,
            parallax: false,
            hoverEffects: true,
            loadingAnimation: 'bar'
          },

          header: {
            layout: 'split',
            sticky: true,
            transparent: false,
            transparentOverHero: true,
            height: 'compact',
            showCategories: true,
            showSearch: true,
            showCart: true,
            showAccount: true,
            announcementBar: {
              enabled: true,
              text: ml(
                'New Collection | Free Delivery from 5000 DA',
                'Nouvelle Collection | Livraison Offerte dès 5000 DA',
                'مجموعة جديدة | توصيل مجاني من 5000 دينار'
              ),
              backgroundColor: '#FF6B6B',
              textColor: '#FFFFFF',
              dismissible: true
            }
          },

          footer: {
            layout: 'columns',
            backgroundColor: '#2D2D2D',
            textColor: '#FFFFFF',
            columns: {
              showAbout: true,
              showLinks: true,
              showContact: true,
              showSocial: true,
              showNewsletter: true
            },
            social: {
              instagram: '',
              facebook: '',
              tiktok: ''
            },
            copyright: ml(
              '© 2026 Refresh — Modern style',
              '© 2026 Refresh — Style moderne',
              '© 2026 Refresh — أسلوب عصري'
            ),
            paymentIcons: true
          },

          sections: [
            {
              type: 'hero',
              visible: true,
              layout: 'magazine-style',
              height: 'fullscreen',
              heading: ml('New Collection', 'Nouvelle Collection', 'مجموعة جديدة'),
              headingSize: 'xxxlarge',
              subheading: ml('Spring / Summer 2026', 'Printemps / Été 2026', 'ربيع / صيف 2026'),
              description: ml(
                'Trendy pieces for a bold style. Discover the latest fashion trends.',
                'Des pièces tendance pour un style affirmé. Découvrez les dernières tendances mode.',
                'قطع عصرية لأسلوب جريء. اكتشف أحدث اتجاهات الموضة.'
              ),
              backgroundImage: 'https://images.unsplash.com/photo-1469334031218-e382a71b716b?auto=format&fit=crop&w=1920&q=80',
              mobileBackgroundImage: 'https://images.unsplash.com/photo-1469334031218-e382a71b716b?auto=format&fit=crop&w=800&q=80',
              backgroundPosition: 'center',
              backgroundSize: 'cover',
              backgroundOverlay: true,
              overlayOpacity: 40,
              overlayColor: '#000000',
              overlayGradient: 'radial-gradient(circle at 50% 50%, rgba(0,0,0,0.2), rgba(0,0,0,0.6))',
              primaryButton: {
                text: ml('Shop Now', 'Acheter maintenant', 'تسوق الآن'),
                link: '#products',
                style: 'solid',
                size: 'xlarge',
                fullWidth: false
              },
              secondaryButton: {
                text: ml('Lookbook', 'Lookbook', 'ألبوم الصور'),
                link: '/lookbook',
                style: 'outline',
                size: 'xlarge'
              },
              contentPosition: 'center',
              textAlign: 'center',
              parallax: true,
              animation: 'scale-in',
              videoBackground: false,
              showNewBadge: true
            },
            {
              type: 'trust_badges',
              visible: true,
              variant: 'boxed',
              badges: [
                { icon: 'cash', label: ml('Cash on Delivery', 'Paiement à la livraison', 'الدفع عند الاستلام') },
                { icon: 'truck', label: ml('Express Delivery', 'Livraison Express', 'توصيل سريع') },
                { icon: 'return', label: ml('Free Returns', 'Retours Gratuits', 'إرجاع مجاني') },
                { icon: 'star', label: ml('Premium Quality', 'Qualité Premium', 'جودة ممتازة') }
              ]
            },
            {
              type: 'categories',
              visible: true,
              heading: ml('Shop by Category', 'Acheter par Catégorie', 'تسوق حسب الفئة'),
              layout: 'grid',
              columns: { mobile: 2, tablet: 3, desktop: 4 },
              style: 'overlay',
              imageRatio: 'square',
              showCount: false,
              hoverEffect: 'zoom'
            },
            {
              type: 'featured_products',
              visible: true,
              heading: ml('Best Sellers', 'Meilleures Ventes', 'الأكثر مبيعاً'),
              description: ml('The season\'s must-haves', 'Les incontournables de la saison', 'أساسيات الموسم'),
              columns: { mobile: 2, tablet: 3, desktop: 4 },
              count: 8,
              cardStyle: 'minimal',
              imageRatio: 'portrait',
              showVendor: false,
              showPrice: true,
              showComparePrice: true,
              showRating: false,
              showQuickView: true,
              showAddToCart: true,
              hoverEffect: 'fade',
              showSecondImage: true,
              enableFilters: true,
              enableSort: true,
              loadMoreStyle: 'infinite'
            },
            {
              type: 'split_editorial',
              visible: true,
              heading: ml('Style Without Compromise', 'Style Sans Compromis', 'أسلوب بدون تنازلات'),
              eyebrow: ml('Our Vision', 'Notre Vision', 'رؤيتنا'),
              description: ml(
                'We believe that fashion should be accessible to everyone. Trendy creations that combine quality, style and fair prices.',
                'Nous croyons que la mode doit être accessible à tous. Des créations tendance qui allient qualité, style et prix justes.',
                'نؤمن بأن الموضة يجب أن تكون متاحة للجميع. إبداعات عصرية تجمع بين الجودة والأسلوب والأسعار العادلة.'
              ),
              image: 'https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=1200&q=80',
              imagePosition: 'right',
              features: [
                ml('Exclusive collections', 'Collections exclusives', 'مجموعات حصرية'),
                ml('Timeless styles', 'Styles intemporels', 'أساليب خالدة'),
                ml('Affordable prices', 'Prix accessibles', 'أسعار معقولة')
              ],
              button: {
                text: ml('View Lookbook', 'Voir le Lookbook', 'عرض ألبوم الصور'),
                link: '/lookbook',
                style: 'solid'
              }
            }
          ]
        }
      },

      // 5. STUDIO - Bold, creative, for design-focused brands
      {
        id: 'studio',
        name: 'Studio',
        description: 'Bold and creative theme for design-forward brands. Make a statement.',
        previewImage: 'https://images.unsplash.com/photo-1558618666-fcd25c85cd64?auto=format&fit=crop&w=800&q=80',
        config: {
          storeName: 'Studio',
          currency: 'DZD',
          layout: 'bold',

          colors: {
            primary: '#0F0F0F',
            primaryDark: '#000000',
            primaryLight: '#2A2A2A',
            secondary: '#F5F5F5',
            accent: '#FF3B30',
            background: '#FFFFFF',
            backgroundSecondary: '#F9F9F9',
            backgroundTertiary: '#EFEFEF',
            text: '#0F0F0F',
            textSecondary: '#505050',
            textLight: '#8A8A8A',
            border: '#D4D4D4',
            borderLight: '#E8E8E8',
            buttonPrimary: '#FF3B30',
            buttonPrimaryHover: '#E6342A',
            buttonSecondary: '#0F0F0F',
            buttonSecondaryHover: '#2A2A2A',
            success: '#34C759',
            warning: '#FF9500',
            error: '#FF3B30',
            info: '#007AFF',
            overlay: 'rgba(0, 0, 0, 0.85)',
            shadow: 'rgba(0, 0, 0, 0.12)'
          },

          fonts: {
            heading: 'Inter',
            body: 'Inter',
            headingWeight: 'extrabold',
            bodyWeight: 'normal',
            baseFontSize: 16,
            scaleRatio: 1.333,
            headingLetterSpacing: 'tight',
            bodyLetterSpacing: 'normal',
            headingLineHeight: 1.1,
            bodyLineHeight: 1.6
          },

          spacing: {
            containerWidth: 'full',
            sectionPaddingY: 'large',
            sectionPaddingX: 'small',
            gridGap: 'small',
            cardPadding: 'small',
            borderRadius: 'none'
          },

          buttons: {
            primaryStyle: 'solid',
            secondaryStyle: 'outline',
            cornerRadius: 'full',
            size: 'large',
            textTransform: 'none'
          },

          effects: {
            pageTransition: 'slide',
            scrollAnimation: true,
            parallax: true,
            hoverEffects: true,
            loadingAnimation: 'bar'
          },

          header: {
            layout: 'drawer',
            sticky: false,
            transparent: true,
            transparentOverHero: true,
            height: 'compact',
            showCategories: false,
            showSearch: true,
            showCart: true,
            showAccount: false,
            announcementBar: {
              enabled: false,
              text: ml('', '', ''),
              backgroundColor: '#0F0F0F',
              textColor: '#FFFFFF',
              dismissible: false
            }
          },

          footer: {
            layout: 'minimal',
            backgroundColor: '#0F0F0F',
            textColor: '#FFFFFF',
            columns: {
              showAbout: false,
              showLinks: true,
              showContact: false,
              showSocial: true,
              showNewsletter: false
            },
            social: {
              instagram: '',
              behance: '',
              dribbble: ''
            },
            copyright: ml('© Studio 2026', '© Studio 2026', '© Studio 2026'),
            paymentIcons: false
          },

          sections: [
            {
              type: 'hero',
              visible: true,
              layout: 'bold-statement',
              height: 'fullscreen',
              heading: ml('Design Without Limits', 'Design Sans Limites', 'تصميم بلا حدود'),
              headingSize: 'ultra',
              subheading: ml('Creative Studio Collection', 'Collection Studio Créatif', 'مجموعة الاستوديو الإبداعي'),
              description: ml(
                'Bold products for creative minds. Curated selection of design-forward pieces.',
                'Produits audacieux pour esprits créatifs. Sélection de pièces au design avant-gardiste.',
                'منتجات جريئة للعقول الإبداعية. مجموعة مختارة من القطع ذات التصميم المتقدم.'
              ),
              backgroundImage: 'https://images.unsplash.com/photo-1558618666-fcd25c85cd64?auto=format&fit=crop&w=1920&q=80',
              mobileBackgroundImage: 'https://images.unsplash.com/photo-1558618666-fcd25c85cd64?auto=format&fit=crop&w=800&q=80',
              backgroundPosition: 'center',
              backgroundSize: 'cover',
              backgroundOverlay: true,
              overlayOpacity: 60,
              overlayColor: '#000000',
              overlayGradient: 'linear-gradient(to right, rgba(0,0,0,0.8), rgba(0,0,0,0.3))',
              primaryButton: {
                text: ml('Explore', 'Explorer', 'استكشف'),
                link: '#products',
                style: 'solid',
                size: 'xlarge',
                animated: true
              },
              secondaryButton: {
                text: ml('View Portfolio', 'Voir le Portfolio', 'عرض المعرض'),
                link: '/portfolio',
                style: 'text'
              },
              contentPosition: 'left-middle',
              textAlign: 'left',
              maxContentWidth: '700px',
              parallax: true,
              animation: 'slide-right',
              glassEffect: true,
              showMouseFollow: true
            },
            {
              type: 'split_editorial',
              visible: true,
              heading: ml('Bold By Design', 'Audacieux par Nature', 'جريء بالتصميم'),
              eyebrow: ml('Our Philosophy', 'Notre Philosophie', 'فلسفتنا'),
              description: ml(
                'We curate products that challenge conventions and inspire creativity. Every piece in our collection is selected for its design excellence and bold aesthetic.',
                'Nous sélectionnons des produits qui défient les conventions et inspirent la créativité. Chaque pièce est choisie pour son excellence de design et son esthétique audacieuse.',
                'نختار منتجات تتحدى التقاليد وتلهم الإبداع. كل قطعة في مجموعتنا مختارة لتميز تصميمها وجمالها الجريء.'
              ),
              image: 'https://images.unsplash.com/photo-1561070791-2526d30994b5?auto=format&fit=crop&w=1200&q=80',
              imagePosition: 'right',
              backgroundColor: '#0F0F0F',
              textColor: '#FFFFFF',
              features: [
                ml('Award-winning designs', 'Designs primés', 'تصاميم حائزة على جوائز'),
                ml('Limited editions', 'Éditions limitées', 'إصدارات محدودة'),
                ml('Curated excellence', 'Excellence sélectionnée', 'تميز مختار')
              ],
              button: {
                text: ml('Discover', 'Découvrir', 'اكتشف'),
                link: '/about',
                style: 'solid'
              }
            },
            {
              type: 'featured_products',
              visible: true,
              heading: ml('Featured Work', 'Travaux Sélectionnés', 'أعمال مميزة'),
              columns: { mobile: 1, tablet: 2, desktop: 3 },
              count: 9,
              cardStyle: 'overlay',
              imageRatio: 'landscape',
              showVendor: false,
              showPrice: true,
              showComparePrice: false,
              showRating: false,
              showQuickView: false,
              showAddToCart: true,
              hoverEffect: 'zoom',
              showSecondImage: false,
              enableFilters: false,
              enableSort: false,
              loadMoreStyle: 'button'
            },
            {
              type: 'trust_badges',
              visible: true,
              variant: 'default',
              backgroundColor: '#0F0F0F',
              textColor: '#FFFFFF',
              badges: [
                { icon: 'palette', label: ml('Premium Design', 'Design Premium', 'تصميم راقي') },
                { icon: 'package', label: ml('Careful Packaging', 'Emballage Soigné', 'تغليف متقن') },
                { icon: 'globe', label: ml('Worldwide Delivery', 'Livraison Mondiale', 'توصيل عالمي') },
                { icon: 'secure', label: ml('Secure Payment', 'Paiement Sécurisé', 'دفع آمن') }
              ]
            },
            {
              type: 'split_editorial',
              visible: true,
              heading: ml('The Creative Process', 'Le Processus Créatif', 'العملية الإبداعية'),
              eyebrow: ml('Behind The Scenes', 'Coulisses', 'خلف الكواليس'),
              description: ml(
                'From concept to creation, every product tells a story. We work with visionary designers to bring you pieces that are as unique as your imagination.',
                'Du concept à la création, chaque produit raconte une histoire. Nous travaillons avec des designers visionnaires pour vous offrir des pièces aussi uniques que votre imagination.',
                'من المفهوم إلى الإبداع، كل منتج يحكي قصة. نعمل مع مصممين ذوي رؤية لنقدم لك قطعاً فريدة مثل خيالك.'
              ),
              image: 'https://images.unsplash.com/photo-1558618666-fcd25c85cd64?auto=format&fit=crop&w=1200&q=80',
              imagePosition: 'left',
              features: [
                ml('Collaborative design', 'Design collaboratif', 'تصميم تعاوني'),
                ml('Artisan craftsmanship', 'Artisanat', 'حرفية فنية'),
                ml('Sustainable materials', 'Matériaux durables', 'مواد مستدامة')
              ],
              button: {
                text: ml('Our Story', 'Notre Histoire', 'قصتنا'),
                link: '/story',
                style: 'outline'
              }
            },
            {
              type: 'about',
              visible: true,
              heading: ml('Creativity First', 'La Créativité Avant Tout', 'الإبداع أولاً'),
              description: ml('Designed for the bold and authentic', 'Conçu pour les audacieux et authentiques', 'مصمم للجريئين والأصيلين'),
              content: ml(
                'We believe in bold design and authentic expression. Every product is carefully curated to inspire your creative journey. Our studio brings together art, design, and innovation.',
                'Nous croyons au design audacieux et à l\'expression authentique. Chaque produit est soigneusement sélectionné pour inspirer votre parcours créatif. Notre studio réunit art, design et innovation.',
                'نؤمن بالتصميم الجريء والتعبير الأصيل. كل منتج مختار بعناية لإلهام رحلتك الإبداعية. استوديونا يجمع بين الفن والتصميم والابتكار.'
              ),
              layout: 'split-content',
              image: 'https://images.unsplash.com/photo-1558618666-fcd25c85cd64?auto=format&fit=crop&w=1200&q=80',
              backgroundColor: '#0F0F0F',
              textColor: '#FFFFFF',
              highlights: [
                { title: ml('Design Excellence', 'Excellence de Design', 'تميز التصميم'), description: ml('Award-winning creative direction', 'Direction créative primée', 'توجيه إبداعي حائز على جوائز') },
                { title: ml('Curated Selection', 'Sélection Soignée', 'مجموعة مختارة'), description: ml('Hand-picked by experts', 'Choisi par des experts', 'مختارة من قبل خبراء') },
                { title: ml('Limited Editions', 'Éditions Limitées', 'إصدارات محدودة'), description: ml('Exclusive collections', 'Collections exclusives', 'مجموعات حصرية') }
              ],
              button: {
                text: ml('Learn More', 'En savoir plus', 'اعرف المزيد'),
                link: '/about',
                style: 'solid'
              }
            }
          ]
        }
      },

      // 6. TASTE - For food & beverage brands
      {
        id: 'taste',
        name: 'Taste',
        description: 'Appetizing theme designed for food, beverage, and specialty product brands.',
        previewImage: 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=800&q=80',
        config: {
          storeName: 'Taste',
          currency: 'DZD',
          layout: 'modern',

          colors: {
            primary: '#E85D04',
            primaryDark: '#D55200',
            primaryLight: '#F17623',
            secondary: '#F48C06',
            accent: '#DC2F02',
            background: '#FFFCF7',
            backgroundSecondary: '#FFF7EB',
            backgroundTertiary: '#FFEFD1',
            text: '#370617',
            textSecondary: '#6A040F',
            textLight: '#9D0208',
            border: '#FFE4C4',
            borderLight: '#FFF0DB',
            buttonPrimary: '#E85D04',
            buttonPrimaryHover: '#DC2F02',
            buttonSecondary: '#F48C06',
            buttonSecondaryHover: '#E85D04',
            success: '#588157',
            warning: '#F48C06',
            error: '#DC2F02',
            info: '#457B9D',
            overlay: 'rgba(55, 6, 23, 0.6)',
            shadow: 'rgba(232, 93, 4, 0.15)'
          },

          fonts: {
            heading: 'Playfair Display',
            body: 'Lato',
            headingWeight: 'bold',
            bodyWeight: 'normal',
            baseFontSize: 16,
            scaleRatio: 1.333,
            headingLetterSpacing: 'normal',
            bodyLetterSpacing: 'normal',
            headingLineHeight: 1.3,
            bodyLineHeight: 1.7
          },

          spacing: {
            containerWidth: 'medium',
            sectionPaddingY: 'large',
            sectionPaddingX: 'medium',
            gridGap: 'medium',
            cardPadding: 'medium',
            borderRadius: 'medium'
          },

          buttons: {
            primaryStyle: 'solid',
            secondaryStyle: 'outline',
            cornerRadius: 'large',
            size: 'medium',
            textTransform: 'capitalize'
          },

          effects: {
            pageTransition: 'fade',
            scrollAnimation: true,
            parallax: false,
            hoverEffects: true,
            loadingAnimation: 'spinner'
          },

          header: {
            layout: 'center-logo',
            sticky: true,
            transparent: false,
            transparentOverHero: false,
            height: 'standard',
            showCategories: true,
            showSearch: true,
            showCart: true,
            showAccount: false,
            announcementBar: {
              enabled: true,
              text: ml(
                'Freshness guaranteed | Express delivery available',
                'Fraîcheur garantie | Livraison express disponible',
                'نضارة مضمونة | توصيل سريع متاح'
              ),
              backgroundColor: '#E85D04',
              textColor: '#FFFCF7',
              dismissible: true
            }
          },

          footer: {
            layout: 'columns',
            backgroundColor: '#370617',
            textColor: '#FFFCF7',
            columns: {
              showAbout: true,
              showLinks: true,
              showContact: true,
              showSocial: true,
              showNewsletter: true
            },
            social: {
              instagram: '',
              facebook: '',
              youtube: ''
            },
            copyright: ml(
              '© 2026 Taste — Authentic flavor',
              '© 2026 Taste — Saveur authentique',
              '© 2026 Taste — نكهة أصيلة'
            ),
            paymentIcons: true
          },

          sections: [
            {
              type: 'hero',
              visible: true,
              layout: 'product-showcase',
              height: 'fullscreen',
              heading: ml('Taste Excellence', 'Savourez l\'Excellence', 'تذوق التميز'),
              headingSize: 'xxxlarge',
              subheading: ml('Artisan Products', 'Produits artisanaux', 'منتجات حرفية'),
              description: ml(
                'Discover our gourmet products, prepared with passion and premium ingredients. Freshness guaranteed.',
                'Découvrez nos produits gourmands, préparés avec passion et des ingrédients de qualité supérieure. Fraîcheur garantie.',
                'اكتشف منتجاتنا الفاخرة، محضرة بشغف ومكونات عالية الجودة. نضارة مضمونة.'
              ),
              backgroundImage: 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=1920&q=80',
              mobileBackgroundImage: 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=800&q=80',
              backgroundPosition: 'left center',
              backgroundSize: 'cover',
              backgroundOverlay: true,
              overlayOpacity: 35,
              overlayColor: '#370617',
              overlayGradient: 'linear-gradient(to left, rgba(55,6,23,0.7), rgba(55,6,23,0.2))',
              productImage: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=600&q=80',
              primaryButton: {
                text: ml('View Products', 'Voir les Produits', 'عرض المنتجات'),
                link: '#products',
                style: 'solid',
                size: 'xlarge'
              },
              secondaryButton: {
                text: ml('Our Recipes', 'Nos Recettes', 'وصفاتنا'),
                link: '/recipes',
                style: 'outline',
                size: 'xlarge'
              },
              contentPosition: 'right',
              textAlign: 'left',
              parallax: false,
              animation: 'fade-slide',
              showFeatures: true,
              features: [
                ml('Local Ingredients', 'Ingrédients Locaux', 'مكونات محلية'),
                ml('Handmade', 'Fait Main', 'صنع يدوي'),
                ml('Fast Delivery', 'Livraison Rapide', 'توصيل سريع')
              ]
            },
            {
              type: 'trust_badges',
              visible: true,
              variant: 'default',
              badges: [
                { icon: 'leaf', label: ml('Fresh Ingredients', 'Ingrédients Frais', 'مكونات طازجة') },
                { icon: 'truck', label: ml('Express Delivery', 'Livraison Express', 'توصيل سريع') },
                { icon: 'cash', label: ml('Cash on Delivery', 'Paiement à la Livraison', 'الدفع عند الاستلام') },
                { icon: 'star', label: ml('Quality Guaranteed', 'Qualité Garantie', 'جودة مضمونة') }
              ]
            },
            {
              type: 'categories',
              visible: true,
              heading: ml('Our Ranges', 'Nos Gammes', 'مجموعاتنا'),
              description: ml('Explore our different categories', 'Explorez nos différentes catégories', 'استكشف فئاتنا المختلفة'),
              layout: 'carousel',
              columns: { mobile: 2, tablet: 3, desktop: 4 },
              style: 'cards',
              imageRatio: 'circle',
              showCount: true,
              hoverEffect: 'lift'
            },
            {
              type: 'split_editorial',
              visible: true,
              heading: ml('From Producer to Your Table', 'Du Producteur à Votre Table', 'من المنتج إلى طاولتك'),
              eyebrow: ml('Our Promise', 'Notre Promesse', 'وعدنا'),
              description: ml(
                'We work directly with local producers to guarantee you products of incomparable freshness. Each ingredient is carefully selected.',
                'Nous travaillons directement avec les producteurs locaux pour vous garantir des produits d\'une fraîcheur incomparable. Chaque ingrédient est sélectionné avec soin.',
                'نعمل مباشرة مع المنتجين المحليين لنضمن لك منتجات بنضارة لا مثيل لها. كل مكون مختار بعناية.'
              ),
              image: 'https://images.unsplash.com/photo-1556910103-1c02745aae4d?auto=format&fit=crop&w=1200&q=80',
              imagePosition: 'left',
              features: [
                ml('Short supply chain', 'Circuit court', 'سلسلة توريد قصيرة'),
                ml('Local producers', 'Producteurs locaux', 'منتجون محليون'),
                ml('Full traceability', 'Traçabilité totale', 'قابلية تتبع كاملة')
              ],
              button: {
                text: ml('Our Producers', 'Nos Producteurs', 'منتجونا'),
                link: '/producers',
                style: 'solid'
              }
            },
            {
              type: 'featured_products',
              visible: true,
              heading: ml('Our Specialties', 'Nos Spécialités', 'تخصصاتنا'),
              description: ml('Products that will delight your taste buds', 'Des produits qui raviront vos papilles', 'منتجات ستسعد ذوقك'),
              columns: { mobile: 2, tablet: 3, desktop: 4 },
              count: 8,
              cardStyle: 'shadow',
              imageRatio: 'square',
              showVendor: false,
              showPrice: true,
              showComparePrice: false,
              showRating: true,
              showQuickView: true,
              showAddToCart: true,
              hoverEffect: 'lift',
              showSecondImage: false,
              enableFilters: true,
              enableSort: true,
              loadMoreStyle: 'pagination'
            },
            {
              type: 'split_editorial',
              visible: true,
              heading: ml('The Taste of Authenticity', 'Le Goût de l\'Authenticité', 'طعم الأصالة'),
              eyebrow: ml('Craftsmanship', 'Savoir-Faire', 'الحرفية'),
              description: ml(
                'Our chefs perpetuate traditional recipes while adding their creative touch. Each product is an invitation to a taste journey.',
                'Nos chefs perpétuent les recettes traditionnelles tout en y apportant leur touche créative. Chaque produit est une invitation au voyage gustatif.',
                'طهاتنا يحافظون على الوصفات التقليدية مع إضافة لمستهم الإبداعية. كل منتج هو دعوة لرحلة طعم.'
              ),
              image: 'https://images.unsplash.com/photo-1577219491135-ce391730fb2c?auto=format&fit=crop&w=1200&q=80',
              imagePosition: 'right',
              features: [
                ml('Traditional recipes', 'Recettes traditionnelles', 'وصفات تقليدية'),
                ml('Passionate chefs', 'Chefs passionnés', 'طهاة شغوفون'),
                ml('Homemade', 'Fait maison', 'صنع منزلي')
              ],
              button: {
                text: ml('Discover our Recipes', 'Découvrir nos Recettes', 'اكتشف وصفاتنا'),
                link: '/recipes',
                style: 'outline'
              }
            },
            {
              type: 'about',
              visible: true,
              heading: ml('Our Quality Commitment', 'Notre Engagement Qualité', 'التزامنا بالجودة'),
              description: ml('Exceptional products', 'Des produits exceptionnels', 'منتجات استثنائية'),
              content: ml(
                'We rigorously select our ingredients from local producers. Each product is carefully prepared to offer you an unforgettable taste experience.',
                'Nous sélectionnons rigoureusement nos ingrédients auprès de producteurs locaux. Chaque produit est préparé avec soin pour vous offrir une expérience gustative inoubliable.',
                'نختار مكوناتنا بدقة من المنتجين المحليين. كل منتج محضر بعناية لنقدم لك تجربة طعم لا تُنسى.'
              ),
              layout: 'card-grid',
              image: 'https://images.unsplash.com/photo-1556910103-1c02745aae4d?auto=format&fit=crop&w=1200&q=80',
              backgroundColor: '#FFF7EB',
              textColor: '#370617',
              cards: [
                {
                  icon: 'leaf',
                  title: ml('Local Ingredients', 'Ingrédients Locaux', 'مكونات محلية'),
                  description: ml('Selected from regional producers', 'Sélectionnés auprès de producteurs de la région', 'مختارة من منتجي المنطقة'),
                  image: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=400&q=80'
                },
                {
                  icon: 'hand',
                  title: ml('Artisan Craftsmanship', 'Savoir-Faire Artisanal', 'حرفية فنية'),
                  description: ml('Traditional preparation by our chefs', 'Préparation traditionnelle par nos chefs', 'تحضير تقليدي من قبل طهاتنا'),
                  image: 'https://images.unsplash.com/photo-1577219491135-ce391730fb2c?auto=format&fit=crop&w=400&q=80'
                },
                {
                  icon: 'truck',
                  title: ml('Guaranteed Freshness', 'Fraîcheur Garantie', 'نضارة مضمونة'),
                  description: ml('Express delivery within 24h', 'Livraison express sous 24h', 'توصيل سريع خلال 24 ساعة'),
                  image: 'https://images.unsplash.com/photo-1606787620819-8bdf0c44c293?auto=format&fit=crop&w=400&q=80'
                }
              ],
              button: {
                text: ml('Our Story', 'Notre Histoire', 'قصتنا'),
                link: '/about',
                style: 'solid'
              }
            }
          ]
        }
      }
    ];

    for (const p of presets) {
      // Save will update if exists, insert if new
      await this.presetRepository.save(p);
    }
  }

  // ── Public storefront ──────────────────────────────────────────────────────

  /** Public: what the storefront needs to render a store. Never leaks owner data. */
  async findBySlug(slug: string) {
    let store = await this.storeRepository.findOne({ where: { storefrontSlug: slug } });
    if (!store) {
      // Addresses created before they moved to the store lived on the template
      const legacy = await this.storeTemplateRepository.findOne({ where: { slug }, relations: ['store'] });
      if (legacy?.store && !legacy.store.storefrontSlug) store = legacy.store;
    }
    if (!store) throw new NotFoundException({ message: 'Store not found', code: 'STORE_NOT_FOUND' });
    if (!store.storefrontEnabled) {
      throw new NotFoundException({ message: 'This store is currently unavailable', code: 'STORE_OFFLINE' });
    }

    const template = await this.storeTemplateRepository.findOne({ where: { storeId: store.id, isActive: true } });
    if (!template) throw new NotFoundException({ message: 'Store not found', code: 'STORE_NOT_FOUND' });

    return {
      storeId: store.id,
      slug,
      defaultLanguage: template.defaultLanguage,
      config: template.config,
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

  async removeTheme(user: User, id: string) {
    const theme = await this.ownedTheme(user, id);
    if (theme.isActive) {
      throw new ConflictException('This theme is live. Publish another theme before deleting it.');
    }
    await this.storeTemplateRepository.delete(theme.id);
    return { id };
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
          attempt > 0, // stricter reminder on retry
        );
        // 3. Resolve image keys → real URLs, inject REAL contact info (never AI
        //    invented), normalize multilingual objects, then validate with Zod.
        const resolved = this.resolveTemplateImages(raw, sector, store?.image);
        this.injectContactInfo(resolved, contactInfo);
        this.normalizeMultilingual(resolved, answers?.defaultLang || 'fr');
        config = validateAiTemplateConfig(resolved);
      } catch (err) {
        lastError = err;
        console.error(`AI template generation attempt ${attempt + 1} failed:`, err);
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

  /** Construct the prompt and call GPT-4o-mini, returning parsed JSON. */
  private async callAiForTemplate(
    answers: any,
    storeContext: any,
    imageCatalogue: string,
    isRetry: boolean,
  ): Promise<any> {
    const productList =
      storeContext.products
        .slice(0, 10)
        .map((p: any) => `- ${p.name}${p.category ? ` (${p.category})` : ''}`)
        .join('\n') || '(no products yet)';
    const categoryList = storeContext.categories.join(', ') || 'general products';

    // How rich the page should be, driven by the seller's "length" choice.
    const lengthGuidance: Record<string, string> = {
      simple:
        'Keep it SHORT and focused: 3–4 sections total. Use ONLY: hero, featured_products, categories, and optionally trust_badges. Do NOT add split_editorial or about sections.',
      medium:
        'Make it BALANCED: 5–6 sections total. Include hero, featured_products, categories, trust_badges, and ONE split_editorial storytelling section. Optionally add an about section.',
      long:
        'Make it RICH and editorial: 7–9 sections total. Include hero, trust_badges, featured_products, categories, TWO split_editorial storytelling sections (alternate imagePosition left/right), an about section, and a contact section. Vary the content so the page tells a full brand story.',
    };
    const lengthKey = (answers?.length || 'medium').toLowerCase();
    const sectionGuidance = lengthGuidance[lengthKey] || lengthGuidance.medium;

    // Real contact info we actually have (may be empty). The backend fills the
    // contact section's real values itself — the AI must NOT invent any.
    const ci = storeContext.contactInfo || {};
    const knownContact =
      [
        ci.address ? `address: ${ci.address}` : null,
        ci.phone ? `phone: ${ci.phone}` : null,
        ci.email ? `email: ${ci.email}` : null,
        ci.hours ? `hours: ${ci.hours}` : null,
      ]
        .filter(Boolean)
        .join(', ') || 'none provided';

    const prompt = `You are an expert e-commerce web designer and copywriter. Design a complete, coherent storefront theme configuration as JSON for an Algerian online store.

═══════════════ STORE BRIEF (seller's answers) ═══════════════
- Store name: ${storeContext.storeName}
- Location: ${storeContext.location}
- Sector: ${answers?.sector || 'General'}
- Seller's description: ${answers?.description || '(none)'}
- Desired ambiance/mood: ${answers?.ambiance || 'Modern'}
- Preferred color: ${answers?.color || '(none — choose what fits best)'}
- Target audience: ${answers?.audience || 'Everyone'}
- Existing categories: ${categoryList}
- Real contact info on file: ${knownContact}
- Sample products:
${productList}

═══════════════ REQUIRED JSON STRUCTURE ═══════════════
Return ONE JSON object with EXACTLY this top-level shape. Follow it precisely:

{
  "storeName": string,                  // use the store name above
  "currency": "DZD",
  "layout": "modern" | "classic" | "minimal" | "editorial" | "bold",
  "colors": {
    "primary": hex, "primaryDark": hex, "primaryLight": hex,
    "secondary": hex, "accent": hex,
    "background": hex, "backgroundSecondary": hex, "backgroundTertiary": hex,
    "text": hex, "textSecondary": hex, "textLight": hex,
    "border": hex, "borderLight": hex,
    "buttonPrimary": hex, "buttonPrimaryHover": hex,
    "buttonSecondary": hex, "buttonSecondaryHover": hex,
    "success": hex, "warning": hex, "error": hex, "info": hex,
    "overlay": "rgba(...)", "shadow": "rgba(...)"
  },
  "fonts": {
    "heading": google-font-name, "body": google-font-name,
    "headingWeight": "normal"|"semibold"|"bold", "bodyWeight": "normal",
    "baseFontSize": 16, "scaleRatio": 1.25,
    "headingLetterSpacing": "tight"|"normal", "bodyLetterSpacing": "normal",
    "headingLineHeight": 1.2, "bodyLineHeight": 1.6
  },
  "spacing": { "containerWidth":"wide"|"medium", "sectionPaddingY":"large"|"xlarge", "sectionPaddingX":"medium"|"large", "gridGap":"medium"|"large", "cardPadding":"medium"|"large", "borderRadius":"none"|"small"|"medium"|"large" },
  "buttons": { "primaryStyle":"solid", "secondaryStyle":"outline", "cornerRadius":"none"|"small"|"medium"|"full", "size":"medium"|"large", "textTransform":"none"|"uppercase"|"capitalize" },
  "effects": { "pageTransition":"none"|"fade", "scrollAnimation":bool, "parallax":bool, "hoverEffects":true, "loadingAnimation":"spinner"|"bar" },
  "header": {
    "layout": "center-logo" | "left-logo",
    "sticky": true, "transparent": bool, "transparentOverHero": bool, "height": "standard"|"tall",
    "showCategories": true, "showSearch": true, "showCart": true, "showAccount": false,
    "announcementBar": { "enabled": true, "text": ML, "backgroundColor": hex, "textColor": hex, "dismissible": true }
  },
  "footer": {
    "layout": "columns", "backgroundColor": hex, "textColor": hex,
    "columns": { "showAbout":true,"showLinks":true,"showContact":true,"showSocial":true,"showNewsletter":true },
    "social": { "facebook":"", "instagram":"", "twitter":"" },
    "copyright": ML, "paymentIcons": true
  },
  "sections": [ ... ordered array, see below ... ]
}

ML = a multilingual object: {"en": "...", "fr": "...", "ar": "...", "default_lang": "fr"}.
EVERY piece of human-readable text MUST be an ML object with all three languages translated naturally (never leave a language empty, never hardcode one language).

═══════════════ SECTIONS (use ONLY these types) ═══════════════
Order them sensibly. ALWAYS include "hero" first and "featured_products".
LENGTH REQUIREMENT: ${sectionGuidance}

1) hero (REQUIRED, first):
{ "type":"hero", "visible":true, "layout":"minimal-centered"|"editorial"|"split", "height":"large"|"fullscreen",
  "heading":ML, "headingSize":"xlarge"|"xxlarge"|"xxxlarge", "subheading":ML, "description":ML,
  "imageKey":"<one hero key from catalogue>", "backgroundPosition":"center", "backgroundSize":"cover",
  "backgroundOverlay":true, "overlayOpacity":45, "overlayColor":hex, "overlayGradient":"linear-gradient(...)",
  "primaryButton":{"text":ML,"link":"#products","style":"solid","size":"large"},
  "secondaryButton":{"text":ML,"link":"/about","style":"outline","size":"large"},
  "contentPosition":"center"|"bottom-left", "textAlign":"center"|"left", "parallax":true, "animation":"fade"|"fade-up" }

2) featured_products (REQUIRED):
{ "type":"featured_products", "visible":true, "heading":ML, "description":ML,
  "columns":{"mobile":2,"tablet":3,"desktop":4}, "count":8, "cardStyle":"minimal"|"standard",
  "imageRatio":"portrait"|"square", "showVendor":false, "showPrice":true, "showComparePrice":true,
  "showRating":false, "showQuickView":true, "showAddToCart":true, "hoverEffect":"lift"|"zoom",
  "showSecondImage":true, "enableFilters":false, "enableSort":false, "loadMoreStyle":"button" }

3) categories:
{ "type":"categories", "visible":true, "heading":ML, "layout":"grid", "columns":{"mobile":2,"tablet":3,"desktop":4},
  "style":"minimal"|"featured", "imageRatio":"square", "showCount":false, "hoverEffect":"zoom"|"lift" }

4) trust_badges (great for building confidence):
{ "type":"trust_badges", "visible":true, "variant":"minimal",
  "badges":[ {"icon":"truck","label":ML}, {"icon":"return","label":ML}, {"icon":"support","label":ML}, {"icon":"shield","label":ML} ] }
  // allowed icons: truck, return, support, shield, hand, star

5) split_editorial (storytelling block with an image on one side):
{ "type":"split_editorial", "visible":true, "eyebrow":ML, "heading":ML, "description":ML,
  "imageKey":"<editorial/banner key from catalogue>", "imagePosition":"left"|"right",
  "features":[ML, ML, ML], "button":{"text":ML,"link":"/about","style":"solid"} }

6) about (the store's story; right side shows the store's own image automatically):
{ "type":"about", "visible":true, "heading":ML, "description":ML, "content":ML,
  "layout":"image-showcase", "backgroundColor":hex, "textColor":hex,
  "button":{"text":ML,"link":"/about","style":"solid"} }
  // Write only genuine, non-numeric brand story copy. Do NOT add a "stats" array with
  // invented numbers (years in business, customers, etc.) — we don't have that data.

7) contact:
{ "type":"contact", "visible":true, "heading":ML, "description":ML }
   // ONLY heading + description. The backend fills the real address/phone/email itself.
   // Do NOT add any contact fields, do NOT invent address/phone/email, do NOT add a contact form.
   // Only include a contact section if real contact info is on file (see brief above).

═══════════════ IMAGES (CRITICAL) ═══════════════
You may ONLY set images by choosing an "imageKey" from this catalogue. NEVER write an image URL yourself. Pick keys whose description matches the store sector/mood:
${imageCatalogue}

═══════════════ DESIGN RULES ═══════════════
- Make colors/fonts/layout reflect the ambiance "${answers?.ambiance || 'Modern'}" and audience "${answers?.audience || 'Everyone'}".
${answers?.color ? `- Build the palette around the seller's preferred color ${answers.color} (use it as primary or accent, derive harmonious shades).` : '- Choose a tasteful palette that fits the sector.'}
- Copy must feel specific to THIS store (reference its products/sector), professional, and natural in all 3 languages. Arabic must be real Arabic, French real French.
- NEVER invent factual/contact data: no fake addresses, phone numbers, emails, opening hours, prices, statistics, reviews, customer counts, or "years in business". Only real contact info (on file above) is shown, and the backend inserts it — not you. Write marketing/brand copy only.
- Keep it coherent: the announcement bar, hero, and footer should share the palette.
${isRetry ? '\n- IMPORTANT: Your previous output was invalid. Strictly follow the structure above, include a hero AND featured_products, and make every text an ML object with en+fr+ar all filled.' : ''}

Return ONLY the JSON object. No markdown, no commentary.`;

    const response = await this.openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: prompt }],
      temperature: isRetry ? 0.5 : 0.8,
      max_tokens: 4000,
      response_format: { type: 'json_object' },
    });

    const content = response.choices[0]?.message?.content || '{}';
    const clean = content.replace(/```json\n?|\n?```/g, '').trim();
    return JSON.parse(clean);
  }

  /**
   * Walk the AI config and replace every `imageKey` with a real resolved URL.
   * - hero: imageKey → backgroundImage + mobileBackgroundImage
   * - split_editorial: imageKey → image
   * - about: right-side image comes from the store's own uploaded image
   */
  private resolveTemplateImages(
    config: any,
    sector: ImageSector,
    storeImage?: string,
  ): any {
    const imageBaseUrl =
      process.env.IMAGE_BASE_URL || process.env.PUBLIC_BASE_URL || 'http://localhost:3000';
    const storeImageUrl = storeImage
      ? storeImage.startsWith('http')
        ? storeImage
        : `${imageBaseUrl}${storeImage}`
      : null;

    if (Array.isArray(config?.sections)) {
      for (const section of config.sections) {
        if (section.type === 'hero') {
          const url = resolveImageKey(section.imageKey, sector, 'hero', 1920);
          section.backgroundImage = url;
          section.mobileBackgroundImage = resolveImageKey(
            section.imageKey,
            sector,
            'hero',
            800,
          );
          delete section.imageKey;
        } else if (section.type === 'split_editorial') {
          section.image = resolveImageKey(section.imageKey, sector, 'editorial', 1200);
          delete section.imageKey;
        } else if (section.type === 'about') {
          // Right-side image uses the store's own uploaded image when available.
          if (storeImageUrl) section.storeImage = storeImageUrl;
          if (section.imageKey) {
            section.image = resolveImageKey(section.imageKey, sector, 'about', 1200);
            delete section.imageKey;
          }
        } else if (section.imageKey) {
          // Any other section that referenced a key — resolve as banner.
          section.image = resolveImageKey(section.imageKey, sector, 'banner', 1600);
          delete section.imageKey;
        }
      }
    }

    // Use the store image as logo if the store has one.
    if (storeImageUrl) config.logo = storeImageUrl;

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
      fashion: 'refresh',
      electronics: 'dawn',
      food: 'dawn',
      beauty: 'sense',
      sport: 'refresh',
      general: 'dawn',
    };
    const presetId = presetBySector[sector] || 'dawn';
    let preset = await this.presetRepository.findOne({ where: { id: presetId } });
    if (!preset) {
      const all = await this.getPresets();
      preset = all[0];
    }
    const config = JSON.parse(JSON.stringify(preset.config));
    config.storeName = storeContext.storeName;
    return this.resolveTemplateImages(config, sector, storeImage);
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
    const store = await this.ownedStore(user, storeId, ['categories']);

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

    // 5. Extract text fields that need personalization from the preset config
    const textFieldsToPersonalize = this.extractTextFields(preset.config);

    // 6. Call OpenAI to generate personalized text
    const personalizedTexts = await this.generatePersonalizedTexts(
      storeContext,
      textFieldsToPersonalize,
      defaultLanguage,
      preset.config,
    );

    // 7. Merge personalized texts into the config
    const personalizedConfig = this.mergePersonalizedTexts(
      JSON.parse(JSON.stringify(preset.config)), // Deep clone
      personalizedTexts,
      store.name,
      store.image, // store's uploaded image (relative path) for logo/about
    );

    // 8. Add it to the store's themes (published if the store has none yet)
    return this.addTheme(store, {
      name: preset.name,
      defaultLanguage,
      type: TemplateType.DEFAULT,
      presetId,
      config: personalizedConfig,
    });
  }

  private extractTextFields(config: any): string[] {
    const fields: string[] = [];

    // Extract key text fields that should be personalized
    const extractFromSections = (sections: any[]) => {
      if (!sections) return;
      for (const section of sections) {
        if (section.heading) fields.push('section_heading');
        if (section.subheading) fields.push('section_subheading');
        if (section.description) fields.push('section_description');
        if (section.primaryButton?.text) fields.push('primary_button');
        if (section.secondaryButton?.text) fields.push('secondary_button');
      }
    };

    if (config.sections) {
      extractFromSections(config.sections);
    }

    return [...new Set(fields)];
  }

  private async generatePersonalizedTexts(
    storeContext: any,
    _textFields: string[],
    _defaultLanguage: 'en' | 'fr' | 'ar',
    presetConfig?: any,
  ): Promise<any> {
    const productList = storeContext.products
      .slice(0, 10)
      .map((p: any) => `- ${p.name}${p.category ? ` (${p.category})` : ''}`)
      .join('\n');

    const categoryList = storeContext.categories.join(', ') || 'general products';
    const wilayaList = storeContext.wilayas.join(', ') || 'Algeria';

    // Count how many split_editorial sections this preset has so we ask the AI
    // to personalize each one individually (e.g. Craft has 2).
    const splitCount = Array.isArray(presetConfig?.sections)
      ? presetConfig.sections.filter((s: any) => s.type === 'split_editorial').length
      : 0;

    // Does this preset have an "about" story section with a long content body?
    const hasAbout = Array.isArray(presetConfig?.sections)
      ? presetConfig.sections.some((s: any) => s.type === 'about')
      : false;

    // Build the split sections part of the prompt/schema dynamically.
    const splitSchema = Array.from({ length: splitCount }, () => `    {
      "eyebrow": {"en": "...", "fr": "...", "ar": "..."},
      "heading": {"en": "...", "fr": "...", "ar": "..."},
      "description": {"en": "...", "fr": "...", "ar": "..."},
      "button": {"en": "...", "fr": "...", "ar": "..."},
      "features": [{"en": "...", "fr": "...", "ar": "..."}, {"en": "...", "fr": "...", "ar": "..."}, {"en": "...", "fr": "...", "ar": "..."}]
    }`).join(',\n');

    const aboutSchema = hasAbout
      ? `,
  "about_heading": {"en": "...", "fr": "...", "ar": "..."},
  "about_description": {"en": "...", "fr": "...", "ar": "..."},
  "about_content": {"en": "...", "fr": "...", "ar": "..."},
  "about_button": {"en": "...", "fr": "...", "ar": "..."}`
      : '';

    const splitSchemaBlock = splitCount > 0
      ? `,
  "split_sections": [
${splitSchema}
  ]`
      : '';

    const prompt = `You are a professional copywriter for e-commerce stores. Generate personalized, engaging marketing copy for an online store.

STORE CONTEXT:
- Store Name: ${storeContext.storeName}
- Location: ${storeContext.location}
- Delivery Areas: ${wilayaList}
- Product Categories: ${categoryList}
- Sample Products:
${productList}

TASK: Generate personalized text content for this store's website. The text should:
1. Feel authentic to this specific store (not generic) and reference their products/categories naturally.
2. Be professional, engaging, and appropriate for an Algerian e-commerce context.
3. Be written in ALL THREE languages (English, French, Arabic).

Generate this content:
- hero_heading (5-8 words), hero_subheading (3-5 words), hero_description (~30 words)
- hero_primary_button, hero_secondary_button (2-3 words each)
- featured_heading (3-5 words), featured_description (1 sentence)
- categories_heading (3-5 words)
- announcement_bar (5-10 words)${splitCount > 0 ? `\n- split_sections: an array of EXACTLY ${splitCount} objects. Each is an editorial section telling part of the store's story (philosophy, quality, commitment, etc.). "features" must have exactly 3 short bullet phrases.` : ''}${hasAbout ? `\n- about: heading (3-5 words), description (1 sentence), content (2-3 sentences telling the store's story), button (2-3 words).` : ''}

IMPORTANT: Return ONLY valid JSON in this exact format, no markdown code blocks:
{
  "hero_heading": {"en": "...", "fr": "...", "ar": "..."},
  "hero_subheading": {"en": "...", "fr": "...", "ar": "..."},
  "hero_description": {"en": "...", "fr": "...", "ar": "..."},
  "hero_primary_button": {"en": "...", "fr": "...", "ar": "..."},
  "hero_secondary_button": {"en": "...", "fr": "...", "ar": "..."},
  "featured_heading": {"en": "...", "fr": "...", "ar": "..."},
  "featured_description": {"en": "...", "fr": "...", "ar": "..."},
  "categories_heading": {"en": "...", "fr": "...", "ar": "..."},
  "announcement_bar": {"en": "...", "fr": "...", "ar": "..."}${splitSchemaBlock}${aboutSchema}
}`;

    try {
      const response = await this.openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.7,
        max_tokens: 2500,
        response_format: { type: 'json_object' },
      });

      const content = response.choices[0]?.message?.content || '{}';
      // Remove any markdown code blocks if present
      const cleanContent = content.replace(/```json\n?|\n?```/g, '').trim();
      return JSON.parse(cleanContent);
    } catch (error) {
      console.error('OpenAI API error:', error);
      // Return fallback texts if AI fails
      return this.getFallbackTexts(storeContext.storeName);
    }
  }

  private getFallbackTexts(storeName: string): any {
    return {
      hero_heading: {
        en: `Welcome to ${storeName}`,
        fr: `Bienvenue chez ${storeName}`,
        ar: `مرحباً بكم في ${storeName}`,
      },
      hero_subheading: {
        en: 'Quality Products',
        fr: 'Produits de Qualité',
        ar: 'منتجات عالية الجودة',
      },
      hero_description: {
        en: 'Discover our selection of quality products at the best prices.',
        fr: 'Découvrez notre sélection de produits de qualité aux meilleurs prix.',
        ar: 'اكتشف مجموعتنا من المنتجات عالية الجودة بأفضل الأسعار.',
      },
      hero_primary_button: {
        en: 'Shop Now',
        fr: 'Acheter',
        ar: 'تسوق الآن',
      },
      hero_secondary_button: {
        en: 'Learn More',
        fr: 'En savoir plus',
        ar: 'اعرف المزيد',
      },
      featured_heading: {
        en: 'Featured Products',
        fr: 'Produits Vedettes',
        ar: 'منتجات مميزة',
      },
      featured_description: {
        en: 'Our most popular products',
        fr: 'Nos produits les plus populaires',
        ar: 'منتجاتنا الأكثر شعبية',
      },
      categories_heading: {
        en: 'Shop by Category',
        fr: 'Parcourir par Catégorie',
        ar: 'تصفح حسب الفئة',
      },
      about_heading: {
        en: `About ${storeName}`,
        fr: `À propos de ${storeName}`,
        ar: `حول ${storeName}`,
      },
      about_description: {
        en: 'We are committed to providing quality products and excellent customer service.',
        fr: 'Nous nous engageons à fournir des produits de qualité et un excellent service client.',
        ar: 'نحن ملتزمون بتقديم منتجات عالية الجودة وخدمة عملاء ممتازة.',
      },
      announcement_bar: {
        en: 'Free shipping on all orders',
        fr: 'Livraison gratuite sur toutes les commandes',
        ar: 'شحن مجاني على جميع الطلبات',
      },
    };
  }

  private mergePersonalizedTexts(
    config: any,
    texts: any,
    storeName: string,
    storeImage?: string,
  ): any {
    // Update store name
    config.storeName = storeName;

    // Resolve the store's uploaded image to an absolute URL the storefront can load.
    // Use IMAGE_BASE_URL (the direct backend origin) rather than PUBLIC_BASE_URL,
    // because a tunneled URL (ngrok free) serves a browser interstitial page that
    // breaks <img> loading. Falls back to PUBLIC_BASE_URL then localhost.
    const imageBaseUrl =
      process.env.IMAGE_BASE_URL || process.env.PUBLIC_BASE_URL || 'http://localhost:3000';
    const storeImageUrl = storeImage
      ? (storeImage.startsWith('http') ? storeImage : `${imageBaseUrl}${storeImage}`)
      : null;

    // Helper to create ml object with default_lang
    const toMl = (textObj: any, defaultLang: string = 'fr') => {
      if (!textObj) return null;
      return {
        en: textObj.en || '',
        fr: textObj.fr || '',
        ar: textObj.ar || '',
        default_lang: defaultLang,
      };
    };

    // Track which split_editorial section we're on so each gets its own AI content.
    let splitIndex = 0;
    const splitSections = Array.isArray(texts.split_sections) ? texts.split_sections : [];

    // Update sections
    if (config.sections) {
      for (const section of config.sections) {
        if (section.type === 'hero') {
          if (texts.hero_heading) section.heading = toMl(texts.hero_heading);
          if (texts.hero_subheading) section.subheading = toMl(texts.hero_subheading);
          if (texts.hero_description) section.description = toMl(texts.hero_description);
          if (section.primaryButton && texts.hero_primary_button) {
            section.primaryButton.text = toMl(texts.hero_primary_button);
          }
          if (section.secondaryButton && texts.hero_secondary_button) {
            section.secondaryButton.text = toMl(texts.hero_secondary_button);
          }
        }
        if (section.type === 'featured_products') {
          if (texts.featured_heading) section.heading = toMl(texts.featured_heading);
          if (texts.featured_description) section.description = toMl(texts.featured_description);
        }
        if (section.type === 'categories') {
          if (texts.categories_heading) section.heading = toMl(texts.categories_heading);
        }
        if (section.type === 'split_editorial') {
          const split = splitSections[splitIndex];
          splitIndex++;
          if (split) {
            if (split.eyebrow) section.eyebrow = toMl(split.eyebrow);
            if (split.heading) section.heading = toMl(split.heading);
            if (split.description) section.description = toMl(split.description);
            if (section.button && split.button) {
              section.button.text = toMl(split.button);
            }
            // Replace feature bullets one-to-one with AI text, keeping the
            // original count so layout stays intact.
            if (Array.isArray(section.features) && Array.isArray(split.features)) {
              section.features = section.features.map((orig: any, i: number) =>
                split.features[i] ? toMl(split.features[i]) : orig,
              );
            }
          }
        }
        if (section.type === 'about') {
          if (texts.about_heading) section.heading = toMl(texts.about_heading);
          if (texts.about_description) section.description = toMl(texts.about_description);
          if (texts.about_content) section.content = toMl(texts.about_content);
          if (section.button && texts.about_button) {
            section.button.text = toMl(texts.about_button);
          }
          // Show the store's own uploaded image on the right side of the about section.
          if (storeImageUrl) {
            section.storeImage = storeImageUrl;
          }
        }
      }
    }

    // Update header announcement bar
    if (config.header?.announcementBar && texts.announcement_bar) {
      config.header.announcementBar.text = toMl(texts.announcement_bar);
    }

    // Update footer copyright with store name
    if (config.footer?.copyright) {
      const year = new Date().getFullYear();
      config.footer.copyright = {
        en: `© ${year} ${storeName}. All rights reserved.`,
        fr: `© ${year} ${storeName}. Tous droits réservés.`,
        ar: `© ${year} ${storeName}. جميع الحقوق محفوظة.`,
        default_lang: 'fr',
      };
    }

    return config;
  }
}
