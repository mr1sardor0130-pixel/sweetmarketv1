import type {
  CategoryItem,
  PartnerRestaurant,
  Product,
  ReviewRecord,
  StoreSettingsData,
} from "../types/storefront";

export const DEFAULT_SEO_IMAGE_PATH = "/assets/aistudio/sweetmarket_icon_trimmed.png";

export interface PageSeoPayload {
  title: string;
  description: string;
  canonicalPath?: string;
  keywords?: string;
  ogType?: "website" | "product" | "article" | "profile";
  imageUrl?: string | null;
  noindex?: boolean;
  robots?: string;
  jsonLd?: Record<string, any> | null;
}

export function getClientOrigin(): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    const host = (window.location.hostname || "").toLowerCase();
    if (host === "sweetmarket.uz" || host === "www.sweetmarket.uz") {
      return "https://www.sweetmarket.uz";
    }
    return window.location.origin;
  }
  return "https://www.sweetmarket.uz";
}

export function resolveAbsoluteSeoUrl(
  pathOrUrl: string | null | undefined,
  origin: string = getClientOrigin()
): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const raw = String(pathOrUrl || "").trim();
  if (!raw || raw.length > 1800) return `${cleanOrigin}${DEFAULT_SEO_IMAGE_PATH}`;
  if (/^(?:data|blob|javascript|mailto):/i.test(raw)) {
    return `${cleanOrigin}${DEFAULT_SEO_IMAGE_PATH}`;
  }
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("//")) return `https:${raw}`;
  if (raw.startsWith("/")) return `${cleanOrigin}${raw}`;
  return `${cleanOrigin}/${raw}`;
}

export function clampSeoText(text: string, maxLen: number): string {
  const normalized = String(text || "").replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLen) return normalized;
  const sliced = normalized.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(" ");
  if (lastSpace > Math.floor(maxLen * 0.6)) {
    return `${sliced.slice(0, lastSpace)}…`;
  }
  return `${sliced}…`;
}

export function formatSeoPriceUzs(price: number): string {
  return `${Math.max(0, Math.round(Number(price) || 0)).toLocaleString("ru-RU")} so'm`;
}

function upsertMetaTag(attr: "name" | "property", key: string, content: string): void {
  if (typeof document === "undefined") return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function upsertCanonicalLink(href: string): void {
  if (typeof document === "undefined") return;
  let el = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", "canonical");
    document.head.appendChild(el);
  }
  el.setAttribute("href", href);
}

export function applyPageSeo(payload: PageSeoPayload): void {
  if (typeof document === "undefined") return;
  const origin = getClientOrigin();
  const cleanPath = payload.canonicalPath
    ? payload.canonicalPath.startsWith("/")
      ? payload.canonicalPath
      : `/${payload.canonicalPath}`
    : window.location.pathname || "/";
  const canonicalUrl = `${origin}${cleanPath}`;
  const resolvedImage = resolveAbsoluteSeoUrl(payload.imageUrl, origin);
  const robotsValue =
    payload.robots ||
    (payload.noindex
      ? "noindex, nofollow"
      : "index, follow, max-image-preview:large, max-snippet:-1");

  document.title = payload.title;
  upsertCanonicalLink(canonicalUrl);
  upsertMetaTag("name", "description", payload.description);
  if (payload.keywords) {
    upsertMetaTag("name", "keywords", payload.keywords);
  }
  upsertMetaTag("name", "robots", robotsValue);

  upsertMetaTag("property", "og:type", payload.ogType || "website");
  upsertMetaTag("property", "og:locale", "uz_UZ");
  upsertMetaTag("property", "og:site_name", "SweetMarket");
  upsertMetaTag("property", "og:url", canonicalUrl);
  upsertMetaTag("property", "og:title", payload.title);
  upsertMetaTag("property", "og:description", payload.description);
  upsertMetaTag("property", "og:image", resolvedImage);

  upsertMetaTag("name", "twitter:card", "summary_large_image");
  upsertMetaTag("name", "twitter:title", payload.title);
  upsertMetaTag("name", "twitter:description", payload.description);
  upsertMetaTag("name", "twitter:image", resolvedImage);

  // Remove any legacy inline/route-specific JSON-LD script blocks to avoid duplicate conflicting schemas
  const stalePartnerScript = document.getElementById("partner-apply-jsonld");
  if (stalePartnerScript) {
    stalePartnerScript.remove();
  }

  let jsonLdScript = document.head.querySelector(
    'script[type="application/ld+json"]'
  ) as HTMLScriptElement | null;

  if (payload.jsonLd) {
    if (!jsonLdScript) {
      jsonLdScript = document.createElement("script");
      jsonLdScript.type = "application/ld+json";
      document.head.appendChild(jsonLdScript);
    }
    jsonLdScript.id = "sweetmarket-seo-jsonld";
    jsonLdScript.textContent = JSON.stringify(payload.jsonLd);
  } else if (jsonLdScript) {
    jsonLdScript.remove();
  }
}

export function buildBreadcrumbSchema(
  items: Array<{ name: string; path: string }>,
  origin: string = getClientOrigin()
) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: `${origin}${item.path.startsWith("/") ? item.path : `/${item.path}`}`,
    })),
  };
}

export function buildBaseOrgAndSiteGraph(
  storeSettings: Partial<StoreSettingsData> | null | undefined,
  origin: string = getClientOrigin()
) {
  const storeName = storeSettings?.storeName || "SweetMarket";
  const tagline = storeSettings?.tagline || "Pishiriqchilar, Restoranlar va Tortlar Bozori";
  const supportPhone = storeSettings?.supportPhone || "+998 71 200 45 45";
  const logoUrl = resolveAbsoluteSeoUrl(DEFAULT_SEO_IMAGE_PATH, origin);

  return [
    {
      "@type": "Organization",
      "@id": `${origin}/#organization`,
      name: storeName,
      description: `${storeName} — ${tagline}. O'zbekiston pishiriqchilari, restoranlari va qandolat sexlari markazlashgan raqamli bozori.`,
      url: `${origin}/`,
      logo: {
        "@type": "ImageObject",
        url: logoUrl,
      },
      contactPoint: [
        {
          "@type": "ContactPoint",
          telephone: supportPhone,
          contactType: "customer service",
          availableLanguage: ["uz", "ru"],
        },
      ],
    },
    {
      "@type": "WebSite",
      "@id": `${origin}/#website`,
      name: storeName,
      url: `${origin}/`,
      inLanguage: "uz",
      publisher: { "@id": `${origin}/#organization` },
      potentialAction: {
        "@type": "SearchAction",
        target: `${origin}/katalog?q={search_term_string}`,
        "query-input": "required name=search_term_string",
      },
    },
  ];
}

export function buildHomeJsonLd(params: {
  products: Product[];
  storeSettings?: Partial<StoreSettingsData> | null;
  origin?: string;
}) {
  const origin = params.origin || getClientOrigin();
  const base = buildBaseOrgAndSiteGraph(params.storeSettings, origin);
  const topProducts = params.products.slice(0, 12);

  const itemList = {
    "@type": "ItemList",
    name: "SweetMarket — Ommabop tortlar va shirinliklar",
    itemListOrder: "https://schema.org/ItemListOrderDescending",
    numberOfItems: topProducts.length,
    itemListElement: topProducts.map((p, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      url: `${origin}/product/${p.id}`,
      name: p.name,
      image: resolveAbsoluteSeoUrl(p.image, origin),
    })),
  };

  const faq = {
    "@type": "FAQPage",
    mainEntity: [
      {
        "@type": "Question",
        name: "SweetMarket orqali tort va shirinliklar qancha vaqtda yetkazib beriladi?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Tayyor tortlar va shirinliklar Toshkent bo'ylab 45 daqiqadan boshlab ekspress yoki belgilangan vaqt oralig'ida yetkazib beriladi.",
        },
      },
      {
        "@type": "Question",
        name: "AI Tort Konstruktori orqali maxsus dizayn buyurtma qilish mumkinmi?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Ha. AI Tort Konstruktorida ta'm, bezak, vazn va tabrik yozuvini tanlab, sun'iy intellekt yordamida vizual dizayn yaratishingiz va hamkor qandolatxonalardan aniq narx olishingiz mumkin.",
        },
      },
    ],
  };

  return {
    "@context": "https://schema.org",
    "@graph": [...base, itemList, faq],
  };
}

export function buildCatalogJsonLd(params: {
  categoryName: string;
  canonicalPath: string;
  products: Product[];
  storeSettings?: Partial<StoreSettingsData> | null;
  origin?: string;
}) {
  const origin = params.origin || getClientOrigin();
  const base = buildBaseOrgAndSiteGraph(params.storeSettings, origin);
  const listed = params.products.slice(0, 20);
  const isRootCatalog = params.canonicalPath === "/katalog";

  const breadcrumbs = isRootCatalog
    ? buildBreadcrumbSchema(
        [
          { name: "Bosh sahifa", path: "/" },
          { name: "Katalog", path: "/katalog" },
        ],
        origin
      )
    : buildBreadcrumbSchema(
        [
          { name: "Bosh sahifa", path: "/" },
          { name: "Katalog", path: "/katalog" },
          { name: params.categoryName, path: params.canonicalPath },
        ],
        origin
      );

  const collection = {
    "@type": "CollectionPage",
    name: `${params.categoryName} — SweetMarket katalogi`,
    url: `${origin}${params.canonicalPath}`,
    inLanguage: "uz",
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: listed.length,
      itemListElement: listed.map((p, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        url: `${origin}/product/${p.id}`,
        name: p.name,
        image: resolveAbsoluteSeoUrl(p.image, origin),
      })),
    },
  };

  return {
    "@context": "https://schema.org",
    "@graph": [...base, breadcrumbs, collection],
  };
}

export function buildProductJsonLd(params: {
  product: Product;
  restaurant?: PartnerRestaurant | null;
  reviews?: ReviewRecord[];
  categories?: CategoryItem[];
  storeSettings?: Partial<StoreSettingsData> | null;
  origin?: string;
}) {
  const origin = params.origin || getClientOrigin();
  const { product, restaurant } = params;
  const base = buildBaseOrgAndSiteGraph(params.storeSettings, origin);
  const productUrl = `${origin}/product/${product.id}`;
  const productImage = resolveAbsoluteSeoUrl(product.image, origin);
  const sellerName = restaurant?.name || product.seller || "SweetMarket Hamkori";
  const matchedCat = (params.categories || []).find(
    (c) => c.name.trim().toLowerCase() === product.category.trim().toLowerCase()
  );
  const categoryPath = matchedCat ? `/katalog/${matchedCat.slug}` : "/katalog";

  const matchingReviews = (params.reviews || []).filter(
    (r) =>
      (r.productId && Number(r.productId) === Number(product.id)) ||
      (product.restaurantId &&
        r.restaurantId &&
        Number(r.restaurantId) === Number(product.restaurantId))
  );

  const numericRating = Number(product.rating || restaurant?.rating || 4.9);
  const reviewCount = Math.max(matchingReviews.length, Number(product.salesCount || 0) > 0 ? 1 : 0);

  const productSchema: Record<string, any> = {
    "@type": "Product",
    "@id": `${productUrl}#product`,
    name: product.name,
    description:
      product.description ||
      `${product.name} — ${sellerName} tomonidan tayyorlangan ${product.category.toLowerCase()}.`,
    image: [productImage],
    sku: `SM-${product.id}`,
    category: product.category,
    brand: {
      "@type": "Brand",
      name: sellerName,
    },
    offers: {
      "@type": "Offer",
      url: productUrl,
      priceCurrency: "UZS",
      price: Math.max(0, Math.round(Number(product.price) || 0)),
      availability:
        Number(product.stock ?? 1) > 0
          ? "https://schema.org/InStock"
          : "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/NewCondition",
      seller: {
        "@type": "Organization",
        name: sellerName,
      },
    },
  };

  if (Number.isFinite(numericRating) && numericRating > 0 && reviewCount > 0) {
    productSchema.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: numericRating.toFixed(1),
      reviewCount: Math.max(1, reviewCount),
      bestRating: "5",
      worstRating: "1",
    };
  }

  if (matchingReviews.length > 0) {
    productSchema.review = matchingReviews.slice(0, 5).map((r) => ({
      "@type": "Review",
      author: {
        "@type": "Person",
        name: r.authorName || "Mijoz",
      },
      reviewRating: {
        "@type": "Rating",
        ratingValue: String(r.rating || 5),
        bestRating: "5",
        worstRating: "1",
      },
      reviewBody: r.comment || "Ajoyib ta'm va tezkor yetkazib berish!",
    }));
  }

  const breadcrumbs = buildBreadcrumbSchema(
    [
      { name: "Bosh sahifa", path: "/" },
      { name: product.category || "Katalog", path: categoryPath },
      { name: product.name, path: `/product/${product.id}` },
    ],
    origin
  );

  return {
    "@context": "https://schema.org",
    "@graph": [...base, breadcrumbs, productSchema],
  };
}

export function buildPartnerStoreJsonLd(params: {
  restaurant: PartnerRestaurant;
  products: Product[];
  reviews?: ReviewRecord[];
  storeSettings?: Partial<StoreSettingsData> | null;
  origin?: string;
}) {
  const origin = params.origin || getClientOrigin();
  const { restaurant } = params;
  const storeSlugOrId = restaurant.slug || String(restaurant.id);
  const storePath = `/partner-store/${storeSlugOrId}`;
  const storeUrl = `${origin}${storePath}`;
  const base = buildBaseOrgAndSiteGraph(params.storeSettings, origin);

  const storeProducts = params.products.filter(
    (p) =>
      (restaurant.id > 0 && p.restaurantId && Number(p.restaurantId) === Number(restaurant.id)) ||
      p.seller.trim().toLowerCase() === restaurant.name.trim().toLowerCase()
  );

  const matchingReviews = (params.reviews || []).filter(
    (r) => restaurant.id > 0 && r.restaurantId && Number(r.restaurantId) === Number(restaurant.id)
  );

  const numericRating = Number(restaurant.rating || 4.9);

  const bakerySchema: Record<string, any> = {
    "@type": "Bakery",
    "@id": `${storeUrl}#bakery`,
    name: restaurant.name,
    description:
      restaurant.description ||
      `${restaurant.name} — SweetMarket hamkor qandolatxonasi va shirinliklar ustaxonasi.`,
    url: storeUrl,
    image: resolveAbsoluteSeoUrl(restaurant.bannerImageUrl || restaurant.logoUrl, origin),
    telephone: restaurant.phone || params.storeSettings?.supportPhone || "+998 71 200 45 45",
    address: {
      "@type": "PostalAddress",
      streetAddress: restaurant.address || "Toshkent shahri",
      addressLocality: "Toshkent",
      addressCountry: "UZ",
    },
    openingHours: restaurant.workingHours || "Mo-Su 09:00-22:00",
    servesCuisine: "Tortlar, Qandolat mahsulotlari, Shirinliklar",
    priceRange: "$$",
    aggregateRating: {
      "@type": "AggregateRating",
      ratingValue: (Number.isFinite(numericRating) ? numericRating : 4.9).toFixed(1),
      reviewCount: Math.max(1, matchingReviews.length || storeProducts.length || 1),
      bestRating: "5",
      worstRating: "1",
    },
  };

  const menuSchema = {
    "@type": "ItemList",
    name: `${restaurant.name} menyusi`,
    numberOfItems: storeProducts.slice(0, 20).length,
    itemListElement: storeProducts.slice(0, 20).map((p, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      url: `${origin}/product/${p.id}`,
      name: p.name,
      image: resolveAbsoluteSeoUrl(p.image, origin),
    })),
  };

  const breadcrumbs = buildBreadcrumbSchema(
    [
      { name: "Bosh sahifa", path: "/" },
      { name: "Hamkor qandolatxonalar", path: "/restoranlar" },
      { name: restaurant.name, path: storePath },
    ],
    origin
  );

  return {
    "@context": "https://schema.org",
    "@graph": [...base, breadcrumbs, bakerySchema, menuSchema],
  };
}

export function buildRestaurantsDirectoryJsonLd(params: {
  restaurants: PartnerRestaurant[];
  storeSettings?: Partial<StoreSettingsData> | null;
  origin?: string;
}) {
  const origin = params.origin || getClientOrigin();
  const base = buildBaseOrgAndSiteGraph(params.storeSettings, origin);
  const active = params.restaurants.filter((r) => r.isActive !== false).slice(0, 30);

  const breadcrumbs = buildBreadcrumbSchema(
    [
      { name: "Bosh sahifa", path: "/" },
      { name: "Hamkor qandolatxonalar", path: "/restoranlar" },
    ],
    origin
  );

  const listSchema = {
    "@type": "CollectionPage",
    name: "SweetMarket Hamkor Qandolatxonalari va Restoranlari",
    url: `${origin}/restoranlar`,
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: active.length,
      itemListElement: active.map((r, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        url: `${origin}/partner-store/${r.slug || r.id}`,
        name: r.name,
        image: resolveAbsoluteSeoUrl(r.logoUrl || r.bannerImageUrl, origin),
      })),
    },
  };

  return {
    "@context": "https://schema.org",
    "@graph": [...base, breadcrumbs, listSchema],
  };
}

export function buildAiCakeStudioJsonLd(params: {
  storeSettings?: Partial<StoreSettingsData> | null;
  origin?: string;
}) {
  const origin = params.origin || getClientOrigin();
  const base = buildBaseOrgAndSiteGraph(params.storeSettings, origin);

  const breadcrumbs = buildBreadcrumbSchema(
    [
      { name: "Bosh sahifa", path: "/" },
      { name: "AI Tort Konstruktori", path: "/ai-tort" },
    ],
    origin
  );

  const appSchema = {
    "@type": "WebApplication",
    name: "SweetMarket AI Tort Konstruktori",
    url: `${origin}/ai-tort`,
    applicationCategory: "DesignApplication",
    operatingSystem: "All",
    inLanguage: "uz",
    description:
      "Sun'iy intellekt yordamida shaxsiy tort dizaynini yaratish va tasdiqlangan qandolatxonalardan aniq narx taklifi olish xizmati.",
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "UZS",
    },
  };

  return {
    "@context": "https://schema.org",
    "@graph": [...base, breadcrumbs, appSchema],
  };
}

export function buildPartnerApplyJsonLd(params: {
  storeSettings?: Partial<StoreSettingsData> | null;
  origin?: string;
  canonicalPath?: string;
  pageName?: string;
  mainSiteOrigin?: string;
}) {
  const origin = (params.origin || getClientOrigin()).replace(/\/+$/, "");
  const pagePath = params.canonicalPath || "/hamkor-bolish";
  const isSellerSubdomain = pagePath === "/" && /^https?:\/\/seller\./i.test(origin);
  const orgOrigin = (
    params.mainSiteOrigin ||
    (isSellerSubdomain ? "https://www.sweetmarket.uz" : origin)
  ).replace(/\/+$/, "");
  const pageLabel = params.pageName || (isSellerSubdomain ? "Hamkor (Seller) bo'lish" : "Hamkor bo'lish");
  const pageUrl = `${origin}${pagePath === "/" ? "/" : pagePath}`;
  const base = buildBaseOrgAndSiteGraph(params.storeSettings, orgOrigin);

  const breadcrumbs = {
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Bosh sahifa",
        item: `${orgOrigin}/`,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: pageLabel,
        item: pageUrl,
      },
    ],
  };

  const webPage = {
    "@type": "WebPage",
    "@id": `${pageUrl}#webpage`,
    name: `${pageLabel} | ${params.storeSettings?.storeName || "SweetMarket"}`,
    url: pageUrl,
    inLanguage: "uz",
    isPartOf: { "@id": `${orgOrigin}/#website` },
    about: { "@id": `${orgOrigin}/#organization` },
  };

  const faq = {
    "@type": "FAQPage",
    mainEntity: [
      {
        "@type": "Question",
        name: "SweetMarket hamkori bo'lish uchun YaTT yoki MChJ hujjatlari himoyalanganmi?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Ha. Barcha YaTT / MChJ, STIR (INN), bank MFO va hisob raqamlari bazaga AES-256-GCM shifrlash algoritmi bilan yoziladi va faqat vakolatli administrator tasdig'idan so'ng rasmiy cheklarda qo'llaniladi.",
        },
      },
      {
        "@type": "Question",
        name: "Ariza tasdiqlangandan keyin hamkor kabineti qanday beriladi?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Administrator arizani tekshirib tasdiqlagan zahoti sizning brendingiz uchun maxsus himoyalangan aralash havola, login va parol avtomatik yaratiladi hamda Telegram orqali yuboriladi.",
        },
      },
      {
        "@type": "Question",
        name: "Qanday toifadagi hamkorlar ulana oladi?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Xususiy pishiriqchilar, uy qandolatchilari, qandolat sexlari (sexchilar) hamda kafe va restoranlar ariza topshirib hamkorlikni boshlashi mumkin.",
        },
      },
    ],
  };

  return {
    "@context": "https://schema.org",
    "@graph": [...base, webPage, breadcrumbs, faq],
  };
}

export function buildLegalJsonLd(params: {
  doc: "privacy" | "offer";
  title: string;
  storeSettings?: Partial<StoreSettingsData> | null;
  origin?: string;
}) {
  const origin = params.origin || getClientOrigin();
  const path = params.doc === "privacy" ? "/privacy" : "/offer";
  const base = buildBaseOrgAndSiteGraph(params.storeSettings, origin);

  const breadcrumbs = buildBreadcrumbSchema(
    [
      { name: "Bosh sahifa", path: "/" },
      { name: params.title, path },
    ],
    origin
  );

  const webPage = {
    "@type": "WebPage",
    name: params.title,
    url: `${origin}${path}`,
    inLanguage: "uz",
    isPartOf: { "@id": `${origin}/#website` },
  };

  return {
    "@context": "https://schema.org",
    "@graph": [...base, breadcrumbs, webPage],
  };
}

export function buildGroupJsonLd(params: {
  origin?: string;
  companyName?: string;
  description?: string;
  member?: {
    username: string;
    displayName: string;
    title?: string | null;
    department?: string | null;
    bio?: string | null;
    avatarUrl?: string | null;
  } | null;
  members?: Array<{ username: string; displayName: string; title?: string | null }>;
}) {
  const origin = params.origin || getClientOrigin();
  const companyName = params.companyName || "Wentric";
  const pagePath = params.member
    ? `/group/${encodeURIComponent(params.member.username)}`
    : "/group";

  const org = {
    "@type": "Organization",
    "@id": `${origin}/group#organization`,
    name: companyName,
    url: `${origin}/group`,
    description:
      params.description ||
      `${companyName} — SweetMarket bosh kompaniyasi, jamoa, tariflar, yangiliklar va rasmiy aloqa sahifasi.`,
  };

  if (params.member) {
    const person = {
      "@type": "Person",
      name: params.member.displayName,
      jobTitle: params.member.title || "Jamoa a'zosi",
      worksFor: { "@id": `${origin}/group#organization` },
      description: params.member.bio || `${params.member.displayName} — ${companyName} jamoasi a'zosi.`,
      url: `${origin}${pagePath}`,
      ...(params.member.avatarUrl
        ? { image: resolveAbsoluteSeoUrl(params.member.avatarUrl, origin) }
        : {}),
    };
    const breadcrumbs = buildBreadcrumbSchema(
      [
        { name: "Bosh sahifa", path: "/" },
        { name: companyName, path: "/group" },
        { name: params.member.displayName, path: pagePath },
      ],
      origin
    );
    return {
      "@context": "https://schema.org",
      "@graph": [org, person, breadcrumbs],
    };
  }

  const breadcrumbs = buildBreadcrumbSchema(
    [
      { name: "Bosh sahifa", path: "/" },
      { name: `${companyName} jamoasi`, path: "/group" },
    ],
    origin
  );
  const memberList = params.members?.length
    ? {
        "@type": "ItemList",
        name: `${companyName} jamoasi`,
        itemListElement: params.members.map((m, idx) => ({
          "@type": "ListItem",
          position: idx + 1,
          name: m.displayName,
          url: `${origin}/group/${encodeURIComponent(m.username)}`,
        })),
      }
    : null;

  return {
    "@context": "https://schema.org",
    "@graph": [org, breadcrumbs, ...(memberList ? [memberList] : [])],
  };
}

