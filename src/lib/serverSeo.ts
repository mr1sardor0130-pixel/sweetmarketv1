import type express from "express";
import { and, desc, eq } from "drizzle-orm";
import { ensureDatabaseReady, getCanonicalStoreSettings, getDb, isDatabaseConfigured } from "../db/index.ts";
import { categories, products, restaurants, reviews } from "../db/schema.ts";
import type {
  CategoryItem,
  PartnerRestaurant,
  Product,
  ReviewRecord,
  StoreSettingsData,
} from "../types/storefront";
import {
  buildAiCakeStudioJsonLd,
  buildBaseOrgAndSiteGraph,
  buildCatalogJsonLd,
  buildHomeJsonLd,
  buildLegalJsonLd,
  buildPartnerApplyJsonLd,
  buildPartnerStoreJsonLd,
  buildProductJsonLd,
  buildRestaurantsDirectoryJsonLd,
  clampSeoText,
  DEFAULT_SEO_IMAGE_PATH,
  formatSeoPriceUzs,
  resolveAbsoluteSeoUrl,
} from "./seoClient.ts";
import { resolvePublicHttpsOrigin } from "./telegram.ts";

export interface ResolvedServerSeo {
  title: string;
  description: string;
  keywords: string;
  canonicalUrl: string;
  ogType: string;
  imageUrl: string;
  robots: string;
  jsonLd: Record<string, any> | null;
}

const RESERVED_TOP_ROUTES = new Set([
  "admin",
  "api",
  "assets",
  "src",
  "public",
  "index.html",
  "favicon.ico",
  "robots.txt",
  "robot.txt",
  "sitemap.xml",
  "hamkor-bolish",
  "become-partner",
  "privacy",
  "maxfiylik",
  "offer",
  "oferta",
  "katalog",
  "ai-tort",
  "restoranlar",
  "product",
  "partner-store",
  "courier",
  "partner",
]);

function escapeHtmlAttr(value: string): string {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeHtmlText(value: string): string {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function serializeJsonLdSafe(data: Record<string, any>): string {
  return JSON.stringify(data).replace(/<\/script/gi, "<\\/script");
}

function extractSafePublicOriginFromHostHeader(hostHeader?: string): string | null {
  const cleanHost = String(hostHeader || "")
    .split(",")[0]
    .trim()
    .toLowerCase()
    .replace(/:(80|443)$/, "");
  if (!cleanHost || cleanHost.includes("@") || !/^[a-z0-9.-]+(?::\d{1,5})?$/.test(cleanHost)) {
    return null;
  }
  const hostname = cleanHost.split(":")[0];
  if (
    !hostname ||
    hostname === "localhost" ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(hostname) ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)
  ) {
    return null;
  }
  return `https://${cleanHost}`;
}

export function resolveOriginFromSeoRequest(req: express.Request): string {
  const host = req.get("x-forwarded-host") || req.get("host");
  const reqOrigin = extractSafePublicOriginFromHostHeader(host);
  if (reqOrigin) return reqOrigin;

  const proto = req.get("x-forwarded-proto") || req.protocol;
  const fromEnvOrReq = resolvePublicHttpsOrigin(host, proto);
  if (fromEnvOrReq) return fromEnvOrReq.replace(/\/+$/, "");

  const envUrl = String(process.env.APP_URL || "").trim();
  if (/^https?:\/\//i.test(envUrl) && envUrl !== "MY_APP_URL") {
    return envUrl.replace(/\/+$/, "");
  }
  return "https://sweetmarket.uz";
}

function mapDbProductToStorefront(row: typeof products.$inferSelect, restLogoMap: Map<number, { logoUrl: string | null; isVerified: boolean }>): Product {
  const restMeta = row.restaurantId ? restLogoMap.get(row.restaurantId) : undefined;
  return {
    id: String(row.id),
    slug: row.slug,
    name: row.name,
    category: row.category,
    price: Number(row.price || 0),
    rating: Number(row.rating || 4.9) || 4.9,
    image: row.imageUrl || DEFAULT_SEO_IMAGE_PATH,
    seller: row.seller,
    restaurantId: row.restaurantId ?? null,
    sellerLogoUrl: restMeta?.logoUrl ?? null,
    sellerVerified: Boolean(restMeta?.isVerified),
    description: row.description || "",
    weight: row.weight || "1.0 kg",
    prepTime: row.prepTime || "40 daqiqa",
    tags: Array.isArray(row.tags) ? row.tags : [],
    stock: Number(row.stock ?? 0),
    salesCount: Number(row.salesCount ?? 0),
    targetGender: (row.targetGender as Product["targetGender"]) || "unisex",
    targetRecipients: Array.isArray(row.targetRecipients) ? row.targetRecipients : ["all"],
    isSpecialOffer: Boolean(row.isSpecialOffer),
  };
}

function mapDbRestaurantToStorefront(row: typeof restaurants.$inferSelect): PartnerRestaurant {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    partnerCategory: row.partnerCategory || "Restoran",
    description: row.description || "",
    address: row.address || "Toshkent sh.",
    phone: row.phone,
    logoUrl: row.logoUrl,
    bannerImageUrl: row.bannerImageUrl,
    isVerified: Boolean(row.isVerified),
    workingHours: row.workingHours || "09:00 – 22:00",
    isAcceptingOrders: Boolean(row.isAcceptingOrders),
    minOrderAmount: Number(row.minOrderAmount || 0),
    pickupAddressNote: row.pickupAddressNote,
    selfDeliveryEnabled: Boolean(row.selfDeliveryEnabled),
    customDeliveryHoursMin: Number(row.customDeliveryHoursMin || 3),
    acceptsCustomAiCakes: Boolean(row.acceptsCustomAiCakes),
    specialties: Array.isArray(row.specialties) ? row.specialties : [],
    rating: row.rating || "4.9",
    isActive: Boolean(row.isActive),
  };
}

async function loadPublicSeoCatalogSnapshot() {
  const fallback = {
    dbAvailable: false,
    storeSettings: null as Partial<StoreSettingsData> | null,
    categories: [] as CategoryItem[],
    products: [] as Product[],
    restaurants: [] as PartnerRestaurant[],
    reviews: [] as ReviewRecord[],
  };

  if (!isDatabaseConfigured()) return fallback;

  const task = (async () => {
    const dbReady = await ensureDatabaseReady();
    if (!dbReady) return fallback;
    const db = getDb();

    const [settingsRow, catRows, prodRows, restRows, reviewRows] = await Promise.all([
      getCanonicalStoreSettings(db),
      db.select().from(categories).where(eq(categories.isActive, true)).orderBy(categories.sortOrder),
      db
        .select()
        .from(products)
        .where(and(eq(products.isActive, true), eq(products.isDraft, false)))
        .orderBy(desc(products.salesCount), desc(products.id))
        .limit(80),
      db.select().from(restaurants).where(eq(restaurants.isActive, true)).orderBy(desc(restaurants.id)).limit(60),
      db.select().from(reviews).orderBy(desc(reviews.createdAt)).limit(60),
    ]);

    const restMetaMap = new Map<number, { logoUrl: string | null; isVerified: boolean }>();
    const mappedRests = restRows.map((r) => {
      restMetaMap.set(r.id, { logoUrl: r.logoUrl, isVerified: Boolean(r.isVerified) });
      return mapDbRestaurantToStorefront(r);
    });

    return {
      dbAvailable: true,
      storeSettings: settingsRow
        ? {
            storeName: settingsRow.storeName,
            tagline: settingsRow.tagline,
            supportPhone: settingsRow.supportPhone,
            workingHours: settingsRow.workingHours,
          }
        : null,
      categories: catRows.map((c) => ({
        id: c.id,
        slug: c.slug,
        name: c.name,
        description: c.description || "",
        sortOrder: c.sortOrder,
        isActive: c.isActive,
      })),
      products: prodRows.map((p) => mapDbProductToStorefront(p, restMetaMap)),
      restaurants: mappedRests,
      reviews: reviewRows.map((r) => ({
        id: r.id,
        userId: r.userId,
        orderId: r.orderId,
        productId: r.productId,
        restaurantId: r.restaurantId,
        authorName: r.reviewerName,
        rating: r.rating,
        comment: r.comment,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  })();

  try {
    const timeout = new Promise<typeof fallback>((resolve) => setTimeout(() => resolve(fallback), 1800));
    return await Promise.race([task, timeout]);
  } catch (err) {
    console.error("SSR SEO DB snapshot error:", err);
    return fallback;
  }
}

export async function resolveRouteSeoMetadata(
  req: express.Request,
  origin: string = resolveOriginFromSeoRequest(req)
): Promise<ResolvedServerSeo> {
  const rawPath = (req.path || "/").replace(/\/+$/, "") || "/";
  const lowerPath = rawPath.toLowerCase();
  const defaultImage = resolveAbsoluteSeoUrl(DEFAULT_SEO_IMAGE_PATH, origin);
  const defaultKeywords =
    "SweetMarket, tortlar Toshkent, tug'ilgan kun torti, pishiriqchilar, qandolat sexi, restoranlar, AI tort dizayn, shirinliklar yetkazib berish";

  // 1. Private admin & partner portal routes => always noindex, nofollow
  if (lowerPath.startsWith("/admin") || req.query?.admin === "1" || lowerPath.startsWith("/partner/")) {
    const isAdmin = lowerPath.startsWith("/admin") || req.query?.admin === "1";
    return {
      title: isAdmin ? "Boshqaruv Paneli | SweetMarket" : "Hamkor Kabineti | SweetMarket",
      description: isAdmin
        ? "SweetMarket administrator boshqaruv paneli."
        : "SweetMarket hamkor qandolatxona va restoran kabineti.",
      keywords: "SweetMarket",
      canonicalUrl: `${origin}${rawPath}`,
      ogType: "website",
      imageUrl: defaultImage,
      robots: "noindex, nofollow",
      jsonLd: null,
    };
  }

  // Single-segment private partner portal login route (e.g. /zira-pastry when not a reserved public slug)
  const singleSeg = rawPath.match(/^\/([a-z0-9][a-z0-9_-]{1,78})$/i);
  if (singleSeg && !RESERVED_TOP_ROUTES.has(singleSeg[1].toLowerCase())) {
    return {
      title: "Hamkor Kabineti | SweetMarket",
      description: "SweetMarket hamkor qandolatxona va restoranlar uchun himoyalangan kirish sahifasi.",
      keywords: "SweetMarket hamkor",
      canonicalUrl: `${origin}${rawPath}`,
      ogType: "website",
      imageUrl: defaultImage,
      robots: "noindex, nofollow",
      jsonLd: null,
    };
  }

  const snapshot = await loadPublicSeoCatalogSnapshot();
  const storeName = snapshot.storeSettings?.storeName || "SweetMarket";

  // 2. Partner Application (/hamkor-bolish or /become-partner)
  if (lowerPath === "/hamkor-bolish" || lowerPath === "/become-partner") {
    const title = clampSeoText(`Hamkor bo'lish – Qandolatxonalar | ${storeName}`, 60);
    const description = clampSeoText(
      `${storeName} hamkori bo'ling: AI tort buyurtmalari, rasmiy QR cheklar va bepul raqamli kabinet orqali savdongizni oshiring.`,
      160
    );
    return {
      title,
      description,
      keywords: `${defaultKeywords}, qandolatxona hamkorlik, SweetMarket hamkor`,
      canonicalUrl: `${origin}/hamkor-bolish`,
      ogType: "website",
      imageUrl: defaultImage,
      robots: "index, follow, max-image-preview:large, max-snippet:-1",
      jsonLd: buildPartnerApplyJsonLd({ storeSettings: snapshot.storeSettings, origin }),
    };
  }

  // 3. Legal Pages (/privacy, /maxfiylik, /offer, /oferta)
  if (lowerPath === "/privacy" || lowerPath === "/maxfiylik") {
    const title = clampSeoText(`Maxfiylik siyosati | ${storeName}`, 60);
    const description = clampSeoText(
      `${storeName} foydalanuvchilari va hamkorlarining shaxsiy ma'lumotlarini ISO 27001 va SOC 2 standartidagi bulutli markazlarda AES-256 shifrlash bilan saqlash qoidalari.`,
      160
    );
    return {
      title,
      description,
      keywords: `${storeName}, maxfiylik siyosati, shaxsiy ma'lumotlar himoyasi`,
      canonicalUrl: `${origin}/privacy`,
      ogType: "article",
      imageUrl: defaultImage,
      robots: "index, follow, max-snippet:-1",
      jsonLd: buildLegalJsonLd({
        doc: "privacy",
        title: `Maxfiylik siyosati | ${storeName}`,
        storeSettings: snapshot.storeSettings,
        origin,
      }),
    };
  }

  if (lowerPath === "/offer" || lowerPath === "/oferta") {
    const title = clampSeoText(`Ommaviy oferta shartnomasi | ${storeName}`, 60);
    const description = clampSeoText(
      `${storeName} platformasida tort va shirinlik buyurtma berish, yetkazib berish va hamkorlik shartlari bo'yicha rasmiy ommaviy oferta.`,
      160
    );
    return {
      title,
      description,
      keywords: `${storeName}, ommaviy oferta, foydalanish shartlari`,
      canonicalUrl: `${origin}/offer`,
      ogType: "article",
      imageUrl: defaultImage,
      robots: "index, follow, max-snippet:-1",
      jsonLd: buildLegalJsonLd({
        doc: "offer",
        title: `Ommaviy oferta shartnomasi | ${storeName}`,
        storeSettings: snapshot.storeSettings,
        origin,
      }),
    };
  }

  // 4. AI Cake Studio (/ai-tort)
  if (lowerPath === "/ai-tort") {
    const title = clampSeoText(`AI Tort Konstruktori – Shaxsiy Dizayn | ${storeName}`, 60);
    const description = clampSeoText(
      `Sun'iy intellekt yordamida orzuingizdagi tort dizaynini yarating, ta'm va bezak tanlang hamda qandolatxonalardan tezkor narx oling.`,
      160
    );
    return {
      title,
      description,
      keywords: `${defaultKeywords}, AI tort yaratish, buyurtma tort dizayni`,
      canonicalUrl: `${origin}/ai-tort`,
      ogType: "website",
      imageUrl: defaultImage,
      robots: "index, follow, max-image-preview:large, max-snippet:-1",
      jsonLd: buildAiCakeStudioJsonLd({ storeSettings: snapshot.storeSettings, origin }),
    };
  }

  // 5. Partner Bakeries Directory (/restoranlar)
  if (lowerPath === "/restoranlar") {
    const title = clampSeoText(`Hamkor Qandolatxonalar va Restoranlar | ${storeName}`, 60);
    const description = clampSeoText(
      `Toshkent va O'zbekistondagi tasdiqlangan pishiriqchilar, qandolat sexlari va mualliflik restoranlarining to'liq katalogi.`,
      160
    );
    return {
      title,
      description,
      keywords: `${defaultKeywords}, qandolatxonalar katalogi, pishiriqchilar ro'yxati`,
      canonicalUrl: `${origin}/restoranlar`,
      ogType: "website",
      imageUrl: defaultImage,
      robots: "index, follow, max-image-preview:large, max-snippet:-1",
      jsonLd: buildRestaurantsDirectoryJsonLd({
        restaurants: snapshot.restaurants,
        storeSettings: snapshot.storeSettings,
        origin,
      }),
    };
  }

  // 6. Catalog & Category Pages (/katalog or /katalog/:slug)
  if (lowerPath === "/katalog" || lowerPath.startsWith("/katalog/")) {
    const catSlug = lowerPath.startsWith("/katalog/")
      ? decodeURIComponent(lowerPath.slice("/katalog/".length)).split("/")[0]
      : "";
    const matchedCat = catSlug
      ? snapshot.categories.find((c) => c.slug.toLowerCase() === catSlug.toLowerCase())
      : null;

    const categoryName = matchedCat?.name || (catSlug ? catSlug : "Barcha Tort va Shirinliklar");
    const canonicalPath = matchedCat ? `/katalog/${matchedCat.slug}` : "/katalog";
    const catProducts = matchedCat
      ? snapshot.products.filter(
          (p) => p.category.trim().toLowerCase() === matchedCat.name.trim().toLowerCase()
        )
      : snapshot.products;

    const title = clampSeoText(
      matchedCat
        ? `${matchedCat.name} – Katalog va Narxlar | ${storeName}`
        : `Tort va Shirinliklar Katalogi | ${storeName}`,
      60
    );
    const description = clampSeoText(
      matchedCat
        ? `${matchedCat.name} toifasidagi eng sara shirinliklar va tortlarni ${storeName} katalogidan tanlang va tezkor yetkazib berish bilan buyurtma qiling.`
        : `${storeName} katalogidan tug'ilgan kun tortlari, shokoladlar, milliy pishiriqlar va sovg'a savatlarini qulay narxlarda buyurtma qiling.`,
      160
    );

    return {
      title,
      description,
      keywords: `${categoryName}, ${defaultKeywords}`,
      canonicalUrl: `${origin}${canonicalPath}`,
      ogType: "website",
      imageUrl: catProducts[0] ? resolveAbsoluteSeoUrl(catProducts[0].image, origin) : defaultImage,
      robots: "index, follow, max-image-preview:large, max-snippet:-1",
      jsonLd: buildCatalogJsonLd({
        categoryName,
        canonicalPath,
        products: catProducts,
        storeSettings: snapshot.storeSettings,
        origin,
      }),
    };
  }

  // 7. Product Detail Page (/product/:idOrSlug)
  if (lowerPath.startsWith("/product/")) {
    const rawIdentifier = decodeURIComponent(rawPath.slice("/product/".length)).split("/")[0];
    let matchedProd =
      snapshot.products.find(
        (p) => p.id === rawIdentifier || (p.slug && p.slug.toLowerCase() === rawIdentifier.toLowerCase())
      ) || null;

    // Fallback direct DB query if product wasn't in top 80 snapshot
    if (!matchedProd && isDatabaseConfigured()) {
      try {
        const dbReady = await ensureDatabaseReady();
        if (dbReady) {
          const db = getDb();
          const numId = Number(rawIdentifier);
          const rows = Number.isInteger(numId) && numId > 0
            ? await db
                .select()
                .from(products)
                .where(and(eq(products.id, numId), eq(products.isActive, true)))
                .limit(1)
            : await db
                .select()
                .from(products)
                .where(and(eq(products.slug, rawIdentifier), eq(products.isActive, true)))
                .limit(1);
          if (rows[0]) {
            matchedProd = mapDbProductToStorefront(rows[0], new Map());
          }
        }
      } catch {
        // ignore direct lookup failure
      }
    }

    if (matchedProd) {
      const matchedRest =
        (matchedProd.restaurantId
          ? snapshot.restaurants.find((r) => r.id === matchedProd!.restaurantId)
          : null) ||
        snapshot.restaurants.find(
          (r) => r.name.trim().toLowerCase() === matchedProd!.seller.trim().toLowerCase()
        ) ||
        null;
      const priceText = formatSeoPriceUzs(matchedProd.price);
      const sellerName = matchedRest?.name || matchedProd.seller;
      const title = clampSeoText(`${matchedProd.name} – ${priceText} | ${storeName}`, 60);
      const description = clampSeoText(
        `${matchedProd.description || matchedProd.name} — ${sellerName} (${matchedProd.weight}, ${matchedProd.prepTime}). ${storeName} orqali buyurtma bering!`,
        160
      );

      return {
        title,
        description,
        keywords: `${matchedProd.name}, ${matchedProd.category}, ${sellerName}, ${defaultKeywords}`,
        canonicalUrl: `${origin}/product/${matchedProd.id}`,
        ogType: "product",
        imageUrl: resolveAbsoluteSeoUrl(matchedProd.image, origin),
        robots: "index, follow, max-image-preview:large, max-snippet:-1",
        jsonLd: buildProductJsonLd({
          product: matchedProd,
          restaurant: matchedRest,
          reviews: snapshot.reviews,
          categories: snapshot.categories,
          storeSettings: snapshot.storeSettings,
          origin,
        }),
      };
    }

    return {
      title: clampSeoText(`Mahsulot katalogi | ${storeName}`, 60),
      description: clampSeoText(
        `${storeName} katalogidagi tortlar va shirinliklar bilan tanishing hamda tezkor buyurtma bering.`,
        160
      ),
      keywords: defaultKeywords,
      canonicalUrl: `${origin}${rawPath}`,
      ogType: "website",
      imageUrl: defaultImage,
      robots: snapshot.dbAvailable
        ? "noindex, follow"
        : "index, follow, max-image-preview:large, max-snippet:-1",
      jsonLd: {
        "@context": "https://schema.org",
        "@graph": buildBaseOrgAndSiteGraph(snapshot.storeSettings, origin),
      },
    };
  }

  // 8. Partner Store Portfolio (/partner-store/:slugOrId)
  if (lowerPath.startsWith("/partner-store/")) {
    const rawIdentifier = decodeURIComponent(rawPath.slice("/partner-store/".length)).split("/")[0];
    let matchedRest =
      snapshot.restaurants.find(
        (r) =>
          (r.slug && r.slug.toLowerCase() === rawIdentifier.toLowerCase()) ||
          String(r.id) === rawIdentifier
      ) || null;

    if (!matchedRest && isDatabaseConfigured()) {
      try {
        const dbReady = await ensureDatabaseReady();
        if (dbReady) {
          const db = getDb();
          const numId = Number(rawIdentifier);
          const rows =
            Number.isInteger(numId) && numId > 0
              ? await db
                  .select()
                  .from(restaurants)
                  .where(and(eq(restaurants.id, numId), eq(restaurants.isActive, true)))
                  .limit(1)
              : await db
                  .select()
                  .from(restaurants)
                  .where(and(eq(restaurants.slug, rawIdentifier), eq(restaurants.isActive, true)))
                  .limit(1);
          if (rows[0]) {
            matchedRest = mapDbRestaurantToStorefront(rows[0]);
          }
        }
      } catch {
        // ignore direct lookup failure
      }
    }

    if (matchedRest) {
      const storeSlugOrId = matchedRest.slug || String(matchedRest.id);
      const title = clampSeoText(
        `${matchedRest.name} – ${matchedRest.partnerCategory || "Qandolatxona"} | ${storeName}`,
        60
      );
      const description = clampSeoText(
        `${matchedRest.description || `${matchedRest.name} mualliflik tortlari va shirinliklar menyusi`}. Manzil: ${matchedRest.address}. Tezkor yetkazib berish!`,
        160
      );

      return {
        title,
        description,
        keywords: `${matchedRest.name}, ${matchedRest.partnerCategory}, ${matchedRest.address}, ${defaultKeywords}`,
        canonicalUrl: `${origin}/partner-store/${storeSlugOrId}`,
        ogType: "website",
        imageUrl: resolveAbsoluteSeoUrl(
          matchedRest.bannerImageUrl || matchedRest.logoUrl,
          origin
        ),
        robots: "index, follow, max-image-preview:large, max-snippet:-1",
        jsonLd: buildPartnerStoreJsonLd({
          restaurant: matchedRest,
          products: snapshot.products,
          reviews: snapshot.reviews,
          storeSettings: snapshot.storeSettings,
          origin,
        }),
      };
    }

    return {
      title: clampSeoText(`Hamkor Qandolatxonalar | ${storeName}`, 60),
      description: clampSeoText(
        `${storeName} hamkor qandolatxonalari va restoranlarining menyusi bilan tanishing.`,
        160
      ),
      keywords: defaultKeywords,
      canonicalUrl: `${origin}${rawPath}`,
      ogType: "website",
      imageUrl: defaultImage,
      robots: snapshot.dbAvailable
        ? "noindex, follow"
        : "index, follow, max-image-preview:large, max-snippet:-1",
      jsonLd: {
        "@context": "https://schema.org",
        "@graph": buildBaseOrgAndSiteGraph(snapshot.storeSettings, origin),
      },
    };
  }

  // 9. Homepage (/) and fallback public routes
  const homeTitle = clampSeoText(`${storeName} – Pishiriqchilar, Restoranlar va AI Tortlar`, 60);
  const homeDescription = clampSeoText(
    `O'zbekistondagi pishiriqchilar, restoranlar va qandolat sexlaridan AI tortlar va shirinliklarga buyurtma bering. Tezkor yetkazib berish!`,
    160
  );

  return {
    title: homeTitle,
    description: homeDescription,
    keywords: defaultKeywords,
    canonicalUrl: `${origin}/`,
    ogType: "website",
    imageUrl: defaultImage,
    robots: "index, follow, max-image-preview:large, max-snippet:-1",
    jsonLd: buildHomeJsonLd({
      products: snapshot.products,
      storeSettings: snapshot.storeSettings,
      origin,
    }),
  };
}

export function injectSeoMetadataIntoHtml(html: string, seo: ResolvedServerSeo): string {
  const safeTitle = escapeHtmlText(seo.title);
  const safeDesc = escapeHtmlAttr(seo.description);
  const safeKeywords = escapeHtmlAttr(seo.keywords);
  const safeCanonical = escapeHtmlAttr(seo.canonicalUrl);
  const safeOgType = escapeHtmlAttr(seo.ogType || "website");
  const safeImage = escapeHtmlAttr(seo.imageUrl);
  const safeRobots = escapeHtmlAttr(seo.robots);

  const seoHeadBlock = [
    `<title>${safeTitle}</title>`,
    `<link rel="canonical" href="${safeCanonical}"/>`,
    `<meta name="description" content="${safeDesc}"/>`,
    `<meta name="keywords" content="${safeKeywords}"/>`,
    `<meta name="robots" content="${safeRobots}"/>`,
    `<meta property="og:type" content="${safeOgType}"/>`,
    `<meta property="og:locale" content="uz_UZ"/>`,
    `<meta property="og:site_name" content="SweetMarket"/>`,
    `<meta property="og:url" content="${safeCanonical}"/>`,
    `<meta property="og:title" content="${escapeHtmlAttr(seo.title)}"/>`,
    `<meta property="og:description" content="${safeDesc}"/>`,
    `<meta property="og:image" content="${safeImage}"/>`,
    `<meta name="twitter:card" content="summary_large_image"/>`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(seo.title)}"/>`,
    `<meta name="twitter:description" content="${safeDesc}"/>`,
    `<meta name="twitter:image" content="${safeImage}"/>`,
    seo.jsonLd
      ? `<script id="sweetmarket-seo-jsonld" type="application/ld+json">${serializeJsonLdSafe(
          seo.jsonLd
        )}</script>`
      : "",
  ]
    .filter(Boolean)
    .join("\n    ");

  let result = html;

  // Strip existing static SEO tags that we replace dynamically per-route
  result = result
    .replace(/<title>[\s\S]*?<\/title>/i, "")
    .replace(/<link[^>]*rel=["']canonical["'][^>]*>/gi, "")
    .replace(/<meta[^>]*name=["'](?:description|keywords|robots|twitter:card|twitter:title|twitter:description|twitter:image)["'][^>]*>/gi, "")
    .replace(/<meta[^>]*property=["']og:(?:type|locale|site_name|url|title|description|image)["'][^>]*>/gi, "")
    .replace(/<script[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi, "");

  if (/<head[^>]*>/i.test(result)) {
    result = result.replace(/<head([^>]*)>/i, `<head$1>\n    ${seoHeadBlock}`);
  }

  return result;
}
