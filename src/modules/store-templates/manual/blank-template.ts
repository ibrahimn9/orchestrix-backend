/**
 * Blank starting config for the manual (Type-2) visual editor.
 *
 * Deliberately minimal but VALID against `aiTemplateConfigSchema` (a hero +
 * featured_products section, full color palette, fonts). The seller builds up
 * from here in the Shopify-style editor. Every text field is a multilingual
 * `{en,fr,ar,default_lang}` object so it works in all three languages.
 */

function ml(en: string, fr: string, ar: string) {
  return { en, fr, ar, default_lang: 'fr' as const };
}

export function buildBlankTemplateConfig(storeName: string): any {
  return {
    storeName: storeName || 'My Store',
    currency: 'DZD',
    layout: 'modern',

    // Design tokens (see the storefront's theme/theme.ts)
    style: {
      radius: 'md',
      buttonShape: 'rounded',
      buttonStyle: 'solid',
      buttonCase: 'none',
      cardStyle: 'plain',
      density: 'comfortable',
      container: 'standard',
      headingCase: 'none',
      headingWeight: 700,
      headingTracking: 'tight',
    },

    colors: {
      primary: '#1A1A1A',
      primaryDark: '#000000',
      primaryLight: '#333333',
      secondary: '#F3F3F3',
      accent: '#2563EB',
      background: '#FFFFFF',
      backgroundSecondary: '#FAFAFA',
      backgroundTertiary: '#F5F5F5',
      text: '#121212',
      textSecondary: '#5C5C5C',
      textLight: '#868686',
      border: '#E5E5E5',
      borderLight: '#F0F0F0',
      buttonPrimary: '#1A1A1A',
      buttonPrimaryHover: '#000000',
      buttonSecondary: '#FFFFFF',
      buttonSecondaryHover: '#F5F5F5',
      success: '#198754',
      warning: '#FFC107',
      error: '#DC3545',
      info: '#0DCAF0',
      overlay: 'rgba(0, 0, 0, 0.5)',
      shadow: 'rgba(0, 0, 0, 0.08)',
    },

    fonts: {
      heading: 'Poppins',
      body: 'Inter',
      headingWeight: 'bold',
      bodyWeight: 'normal',
      baseFontSize: 16,
      scaleRatio: 1.25,
      headingLetterSpacing: 'normal',
      bodyLetterSpacing: 'normal',
      headingLineHeight: 1.2,
      bodyLineHeight: 1.6,
    },

    spacing: {
      containerWidth: 'wide',
      sectionPaddingY: 'large',
      sectionPaddingX: 'medium',
      gridGap: 'medium',
      cardPadding: 'medium',
      borderRadius: 'medium',
    },

    buttons: {
      primaryStyle: 'solid',
      secondaryStyle: 'outline',
      cornerRadius: 'medium',
      size: 'medium',
      textTransform: 'none',
    },

    effects: {
      pageTransition: 'fade',
      scrollAnimation: true,
      parallax: false,
      hoverEffects: true,
      loadingAnimation: 'spinner',
    },

    header: {
      layout: 'classic',
      sticky: true,
      transparent: false,
      transparentOverHero: false,
      height: 'standard',
      showCategories: true,
      showSearch: true,
      showCart: true,
      showAccount: false,
      announcementBar: {
        enabled: false,
        text: ml('Welcome!', 'Bienvenue !', 'مرحباً!'),
        backgroundColor: '#1A1A1A',
        textColor: '#FFFFFF',
        dismissible: true,
      },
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
        showNewsletter: false,
      },
      social: { facebook: '', instagram: '', twitter: '' },
      copyright: ml(
        `© ${new Date().getFullYear()} ${storeName || 'My Store'}. All rights reserved.`,
        `© ${new Date().getFullYear()} ${storeName || 'My Store'}. Tous droits réservés.`,
        `© ${new Date().getFullYear()} ${storeName || 'My Store'}. جميع الحقوق محفوظة.`,
      ),
      paymentIcons: true,
    },

    sections: [
      {
        type: 'hero',
        visible: true,
        layout: 'minimal',
        height: 'large',
        heading: ml(
          `Welcome to ${storeName || 'our store'}`,
          `Bienvenue chez ${storeName || 'notre boutique'}`,
          `مرحباً بكم في ${storeName || 'متجرنا'}`,
        ),
        headingSize: 'xxlarge',
        subheading: ml('', '', ''),
        description: ml(
          'Discover our products.',
          'Découvrez nos produits.',
          'اكتشف منتجاتنا.',
        ),
        backgroundImage: '',
        mobileBackgroundImage: '',
        backgroundPosition: 'center',
        backgroundSize: 'cover',
        backgroundOverlay: true,
        overlayOpacity: 40,
        overlayColor: '#000000',
        primaryButton: {
          text: ml('Shop Now', 'Acheter', 'تسوق الآن'),
          link: '#products',
          style: 'solid',
          size: 'large',
        },
        contentPosition: 'center',
        textAlign: 'center',
        parallax: false,
        animation: 'fade',
      },
      {
        type: 'featured_products',
        visible: true,
        heading: ml('Featured Products', 'Produits Vedettes', 'منتجات مميزة'),
        description: ml('', '', ''),
        columns: { mobile: 2, tablet: 3, desktop: 4 },
        count: 8,
        cardStyle: 'standard',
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
        loadMoreStyle: 'button',
      },
      {
        type: 'categories',
        visible: true,
        heading: ml('Browse by Category', 'Parcourir par Catégorie', 'تصفح حسب الفئة'),
        layout: 'tiles',
        columns: { mobile: 2, tablet: 3, desktop: 4 },
        style: 'minimal',
        imageRatio: 'square',
        showCount: false,
        hoverEffect: 'zoom',
      },
    ],
  };
}
