import type express from "express";
import { and, desc, eq, ilike } from "drizzle-orm";
import { ensureDatabaseReady, getCanonicalStoreSettings, getDb, isDatabaseConfigured } from "../db/index.ts";
import { categories, products, restaurants, reviews, teamMembers } from "../db/schema.ts";
import type {
  CategoryItem,
  PartnerRestaurant,
  Product,
  ReviewRecord,
  StoreSettingsData,
} from "../types/storefront";
import {
  buildAboutJsonLd,
  buildAiCakeStudioJsonLd,
  buildBaseOrgAndSiteGraph,
  buildCatalogJsonLd,
  buildGroupJsonLd,
  buildHomeJsonLd,
  buildLegalJsonLd,
  buildPartnerApplyJsonLd,
  buildPartnerStoreJsonLd,
  buildProductJsonLd,
  buildRestaurantsDirectoryJsonLd,
  buildViralCategoryKeywords,
  buildViralProductKeywords,
  buildViralStoreKeywords,
  clampSeoText,
  DEFAULT_SEO_IMAGE_PATH,
  formatSeoPriceUzs,
  FOUNDER_PROFILE,
  type FounderOverride,
  resolveAbsoluteSeoUrl,
  VIRAL_PAGE_KEYWORDS,
  VIRAL_SEO_CORE_KEYWORDS,
} from "./seoClient.ts";
import { resolvePublicHttpsOrigin } from "./telegram.ts";
import {
  DEFAULT_CABINET_DOMAIN,
  DEFAULT_SELLER_DOMAIN,
  isReservedOrPlatformDomain,
  normalizeCustomDomain,
  normalizeSellerPortalTargetMode,
} from "./customDomain.ts";
import { resolveLegalDocuments } from "./legalDocuments.ts";
import { SITE_DICTIONARY } from "./i18n.ts";

export interface ResolvedServerSeo {
  title: string;
  description: string;
  keywords: string;
  canonicalUrl: string;
  ogType: string;
  imageUrl: string;
  robots: string;
  jsonLd: Record<string, any> | null;
  bodyHtml?: string;
}

const RESERVED_TOP_ROUTES = new Set([
  "admin",
  "marketing",
  "team",
  "group",
  "about",
  "biz-haqimizda",
  "api",
  "assets",
  "src",
  "public",
  "index.html",
  "favicon.ico",
  "robots.txt",
  "robot.txt",
  "sitemap.xml",
  "llms.txt",
  "llms-full.txt",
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
  "kabinet",
  "login",
]);

interface PublicTeamMemberSeoRow {
  username: string;
  displayName: string;
  title: string;
  department: string;
  role: string;
  bio: string | null;
  avatarUrl: string | null;
}

async function loadPublicTeamMembersForSeo(): Promise<PublicTeamMemberSeoRow[]> {
  if (!isDatabaseConfigured()) return [];
  try {
    const dbReady = await ensureDatabaseReady().catch(() => false);
    if (!dbReady) return [];
    const db = getDb();
    return await db
      .select({
        username: teamMembers.username,
        displayName: teamMembers.displayName,
        title: teamMembers.title,
        department: teamMembers.department,
        role: teamMembers.role,
        bio: teamMembers.bio,
        avatarUrl: teamMembers.avatarUrl,
      })
      .from(teamMembers)
      .where(and(eq(teamMembers.isActive, true), eq(teamMembers.isPublicProfile, true)))
      .orderBy(teamMembers.id)
      .limit(40);
  } catch {
    return [];
  }
}

function pickFounderOverride(members: PublicTeamMemberSeoRow[]): FounderOverride | null {
  const match =
    members.find((m) => m.username.toLowerCase() === FOUNDER_PROFILE.username) ||
    members.find((m) => m.role === "owner") ||
    members.find((m) => m.displayName.toLowerCase().includes("sardor tuyginov"));
  if (!match) return null;
  return {
    name: match.displayName,
    username: match.username,
    jobTitle: match.title,
    bio: match.bio,
    avatarUrl: match.avatarUrl,
  };
}

function escapeHtmlAttr(value: string | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeHtmlText(value: string | null | undefined): string {
  return String(value ?? "")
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

function normalizeCanonicalSeoOrigin(origin: string): string {
  const clean = origin.replace(/\/+$/, "");
  try {
    const parsed = new URL(clean);
    if (parsed.hostname.toLowerCase() === "sweetmarket.uz") {
      parsed.protocol = "https:";
      parsed.hostname = "www.sweetmarket.uz";
      parsed.port = "";
      return parsed.origin;
    }
    return parsed.origin;
  } catch {
    return clean;
  }
}

export function resolveOriginFromSeoRequest(req: express.Request): string {
  const host = req.get("x-forwarded-host") || req.get("host");
  const reqOrigin = extractSafePublicOriginFromHostHeader(host);
  if (reqOrigin) return normalizeCanonicalSeoOrigin(reqOrigin);

  const proto = req.get("x-forwarded-proto") || req.protocol;
  const fromEnvOrReq = resolvePublicHttpsOrigin(host, proto);
  if (fromEnvOrReq) return normalizeCanonicalSeoOrigin(fromEnvOrReq);

  const envUrl = String(process.env.APP_URL || "").trim();
  if (/^https?:\/\//i.test(envUrl) && envUrl !== "MY_APP_URL") {
    return normalizeCanonicalSeoOrigin(envUrl);
  }
  return "https://www.sweetmarket.uz";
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
    customDomain: row.customDomain || null,
    customDomainTargetMode: row.customDomainTargetMode || "storefront",
    customDomainStatus: row.customDomainStatus || "none",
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
            sellerDomain: settingsRow.sellerDomain,
            sellerDomainEnabled: settingsRow.sellerDomainEnabled,
            sellerDomainTargetMode: settingsRow.sellerDomainTargetMode,
            cabinetDomain: settingsRow.cabinetDomain,
            cabinetDomainEnabled: settingsRow.cabinetDomainEnabled,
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
    const timeout = new Promise<typeof fallback>((resolve) => setTimeout(() => resolve(fallback), 6000));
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
  const defaultKeywords = VIRAL_PAGE_KEYWORDS.home || VIRAL_SEO_CORE_KEYWORDS;

  // 1. Private admin, marketing, team HQ, partner portal, & custom-domain cabinet routes => always noindex, nofollow
  if (
    lowerPath.startsWith("/admin") ||
    req.query?.admin === "1" ||
    lowerPath === "/marketing" ||
    lowerPath.startsWith("/marketing/") ||
    lowerPath === "/team" ||
    lowerPath.startsWith("/team/") ||
    lowerPath === "/partner" ||
    lowerPath.startsWith("/partner/") ||
    lowerPath === "/kabinet" ||
    lowerPath === "/login"
  ) {
    const isAdmin = lowerPath.startsWith("/admin") || req.query?.admin === "1";
    const isMarketing = lowerPath === "/marketing" || lowerPath.startsWith("/marketing/");
    const isTeam = lowerPath === "/team" || lowerPath.startsWith("/team/");
    return {
      title: isAdmin
        ? "Boshqaruv Paneli | SweetMarket"
        : isMarketing
        ? "Marketing & Growth Hub | SweetMarket"
        : isTeam
        ? "Wentric Group HQ | SweetMarket"
        : "Hamkor Kabineti | SweetMarket",
      description: isAdmin
        ? "SweetMarket administrator boshqaruv paneli."
        : isMarketing
        ? "SweetMarket marketing va mahsulot analitikasi boshqaruv paneli."
        : isTeam
        ? "Wentric bosh kompaniyasi va SweetMarket ichki jamoa boshqaruv markazi."
        : "SweetMarket hamkor qandolatxona va restoran kabineti.",
      keywords: "SweetMarket",
      canonicalUrl: `${origin}${rawPath}`,
      ogType: "website",
      imageUrl: defaultImage,
      robots: "noindex, nofollow",
      jsonLd: null,
    };
  }

  const reqHostRaw = String(req.get("x-forwarded-host") || req.get("host") || "")
    .split(",")[0]
    .trim();
  const normalizedHost = normalizeCustomDomain(reqHostRaw);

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

  // 1a. Public About & Founder Page (/about, /biz-haqimizda)
  if (lowerPath === "/about" || lowerPath === "/biz-haqimizda") {
    const publicMembers = await loadPublicTeamMembersForSeo();
    const founderOverride = pickFounderOverride(publicMembers);
    const founderName = founderOverride?.name?.trim() || FOUNDER_PROFILE.name;
    const founderUsername = founderOverride?.username?.trim() || FOUNDER_PROFILE.username;
    const founderRole = founderOverride?.jobTitle?.trim() || FOUNDER_PROFILE.jobTitle;
    const founderBio = founderOverride?.bio?.trim() || FOUNDER_PROFILE.description;
    const founderAvatar = resolveAbsoluteSeoUrl(
      founderOverride?.avatarUrl?.trim() || FOUNDER_PROFILE.avatarUrl,
      origin
    );
    const title = clampSeoText(`${storeName} haqida — Asoschi ${founderName}`, 60);
    const description = clampSeoText(
      `${founderBio} Wentric bosh kompaniyasi va ${storeName} jamoasi, rasmiy havolalar hamda profil rasmi.`,
      160
    );
    const teamListHtml = publicMembers.length
      ? `<section><h2>Jamoa (${publicMembers.length})</h2><ul>${publicMembers
          .map((m) => {
            const imgHtml = m.avatarUrl
              ? `<img src="${escapeHtmlAttr(resolveAbsoluteSeoUrl(m.avatarUrl, origin))}" alt="${escapeHtmlAttr(`${m.displayName} — ${m.title}`)}" width="64" height="64" style="border-radius:50%;object-fit:cover;vertical-align:middle;margin-right:10px;"/>`
              : "";
            return `<li style="margin:10px 0;">${imgHtml}<a href="${escapeHtmlAttr(`${origin}/group/${encodeURIComponent(m.username)}`)}">${escapeHtmlText(m.displayName)}</a> — ${escapeHtmlText(m.title)} (${escapeHtmlText(m.department)})</li>`;
          })
          .join("")}</ul></section>`
      : "";
    return {
      title,
      description,
      keywords: `${storeName}, ${founderName}, ${storeName} asoschisi, ${storeName} founder, Wentric, AI tortlar Uzbekistan, startup Samarqand`,
      canonicalUrl: `${origin}/about`,
      ogType: "profile",
      imageUrl: founderAvatar,
      robots: "index, follow, max-image-preview:large, max-snippet:-1",
      jsonLd: buildAboutJsonLd({
        storeSettings: snapshot.storeSettings,
        origin,
        description,
        founderOverride,
        members: publicMembers,
      }),
      bodyHtml: renderSsrShellHtml({
        storeName,
        origin,
        heading: `${storeName} haqida — Asoschi ${founderName}`,
        lead: description,
        sectionsHtml: `
          <section>
            <h2>Asoschi va CEO</h2>
            <figure style="margin:16px 0;">
              <img src="${escapeHtmlAttr(founderAvatar)}" alt="${escapeHtmlAttr(`${founderName} — ${founderRole}, ${storeName}`)}" width="240" height="240" style="border-radius:16px;object-fit:cover;"/>
              <figcaption><strong>${escapeHtmlText(founderName)}</strong> — ${escapeHtmlText(founderRole)} (${escapeHtmlText(FOUNDER_PROFILE.location)})</figcaption>
            </figure>
            <p>${escapeHtmlText(founderBio)}</p>
            <ul>
              <li>Bosh kompaniya: <a href="${escapeHtmlAttr(FOUNDER_PROFILE.parentDomain)}">${escapeHtmlText(FOUNDER_PROFILE.parentOrganization)}</a></li>
              <li>Rasmiy profil: <a href="${escapeHtmlAttr(`${origin}/group/${encodeURIComponent(founderUsername)}`)}">${escapeHtmlText(`${origin}/group/${founderUsername}`)}</a></li>
              <li>Shaxsiy veb-sayt: <a href="${escapeHtmlAttr(FOUNDER_PROFILE.websiteUrl)}">${escapeHtmlText(FOUNDER_PROFILE.websiteUrl)}</a></li>
              <li>Instagram: <a href="${escapeHtmlAttr(FOUNDER_PROFILE.instagramUrl)}">${escapeHtmlText(FOUNDER_PROFILE.instagramUrl)}</a></li>
              <li>Telegram: <a href="${escapeHtmlAttr(FOUNDER_PROFILE.telegramUrl)}">${escapeHtmlText(FOUNDER_PROFILE.telegramHandle)}</a></li>
              <li>StartupBase: <a href="${escapeHtmlAttr(FOUNDER_PROFILE.startupBaseUrl)}">StartupBase profili</a></li>
            </ul>
          </section>
          ${teamListHtml}
        `,
      }),
    };
  }

  // 1b. Public Wentric Group Corporate & Team Pages (/group, /group/:username)
  if (lowerPath === "/group" || lowerPath.startsWith("/group/")) {
    const memberSlugRaw = lowerPath.startsWith("/group/")
      ? decodeURIComponent(rawPath.slice("/group/".length)).split("/")[0].trim().toLowerCase()
      : "";
    const validMemberSlug = /^[a-z0-9._-]{2,60}$/.test(memberSlugRaw) ? memberSlugRaw : "";

    let publicMembers: PublicTeamMemberSeoRow[] = [];
    let matchedMember: PublicTeamMemberSeoRow | null = null;
    let teamDbChecked = false;

    if (isDatabaseConfigured()) {
      try {
        const dbReady = await ensureDatabaseReady().catch(() => false);
        if (dbReady) {
          teamDbChecked = true;
          const db = getDb();
          if (validMemberSlug) {
            const rows = await db
              .select({
                username: teamMembers.username,
                displayName: teamMembers.displayName,
                title: teamMembers.title,
                department: teamMembers.department,
                role: teamMembers.role,
                bio: teamMembers.bio,
                avatarUrl: teamMembers.avatarUrl,
              })
              .from(teamMembers)
              .where(
                and(
                  ilike(teamMembers.username, validMemberSlug),
                  eq(teamMembers.isActive, true),
                  eq(teamMembers.isPublicProfile, true)
                )
              )
              .limit(1);
            matchedMember = rows[0] || null;
          } else {
            publicMembers = await db
              .select({
                username: teamMembers.username,
                displayName: teamMembers.displayName,
                title: teamMembers.title,
                department: teamMembers.department,
                role: teamMembers.role,
                bio: teamMembers.bio,
                avatarUrl: teamMembers.avatarUrl,
              })
              .from(teamMembers)
              .where(and(eq(teamMembers.isActive, true), eq(teamMembers.isPublicProfile, true)))
              .orderBy(teamMembers.id)
              .limit(40);
          }
        }
      } catch {
        // Gracefully fall back if team_members table is unavailable
      }
    }

    if (validMemberSlug) {
      if (matchedMember) {
        const isFounderMember =
          matchedMember.username.toLowerCase() === FOUNDER_PROFILE.username ||
          matchedMember.role === "owner";
        const canonicalPath = `/group/${encodeURIComponent(matchedMember.username)}`;
        const title = clampSeoText(`${matchedMember.displayName} – ${matchedMember.title} | Wentric`, 60);
        const description = clampSeoText(
          matchedMember.bio ||
            (isFounderMember
              ? FOUNDER_PROFILE.description
              : `${matchedMember.displayName} — Wentric bosh kompaniyasi va ${storeName} jamoasida ${matchedMember.title} (${matchedMember.department}).`),
          160
        );
        const resolvedAvatar = matchedMember.avatarUrl
          ? resolveAbsoluteSeoUrl(matchedMember.avatarUrl, origin)
          : isFounderMember
            ? FOUNDER_PROFILE.avatarUrl
            : defaultImage;
        const memberAvatarHtml =
          matchedMember.avatarUrl || isFounderMember
            ? `<figure style="margin:16px 0;"><img src="${escapeHtmlAttr(resolvedAvatar)}" alt="${escapeHtmlAttr(`${matchedMember.displayName} — ${matchedMember.title}`)}" width="240" height="240" style="border-radius:16px;object-fit:cover;"/></figure>`
            : "";
        return {
          title,
          description,
          keywords: `Wentric, ${matchedMember.displayName}, ${matchedMember.title}, ${storeName} jamoa`,
          canonicalUrl: `${origin}${canonicalPath}`,
          ogType: "profile",
          imageUrl: resolvedAvatar,
          robots: "index, follow, max-image-preview:large, max-snippet:-1",
          jsonLd: buildGroupJsonLd({
            origin,
            companyName: "Wentric",
            description,
            member: matchedMember,
          }),
          bodyHtml: renderSsrShellHtml({
            storeName,
            origin,
            heading: `${matchedMember.displayName} — ${matchedMember.title}`,
            lead: description,
            sectionsHtml: `<section>${memberAvatarHtml}<p>Bo'lim: ${escapeHtmlText(matchedMember.department)}</p><p><a href="${escapeHtmlAttr(`${origin}/group`)}">Wentric jamoasiga qaytish</a></p></section>`,
          }),
        };
      }

      return {
        title: clampSeoText(`Jamoa a'zosi profili | Wentric`, 60),
        description: clampSeoText(
          `Wentric bosh kompaniyasi va ${storeName} jamoasi rasmiy sahifasi.`,
          160
        ),
        keywords: `Wentric, ${storeName} jamoa`,
        canonicalUrl: `${origin}/group`,
        ogType: "website",
        imageUrl: defaultImage,
        robots: teamDbChecked ? "noindex, follow" : "index, follow, max-snippet:-1",
        jsonLd: buildGroupJsonLd({ origin, companyName: "Wentric" }),
      };
    }

    const founderOverride = pickFounderOverride(publicMembers);
    const groupTitle = clampSeoText(`Wentric — ${storeName} Jamoasi va Rasmiy Sahifa`, 60);
    const groupDesc = clampSeoText(
      `Wentric bosh kompaniyasi, ${storeName} yo'nalishi, asoschi ${FOUNDER_PROFILE.name}, jamoa a'zolari, hamkorlik tariflari va rasmiy aloqa sahifasi.`,
      160
    );
    const memberLinksHtml = publicMembers.length
      ? `<section><h2>Jamoa (${publicMembers.length})</h2><ul>${publicMembers
          .map((m) => {
            const avatarSrc =
              m.avatarUrl ||
              (m.username.toLowerCase() === FOUNDER_PROFILE.username || m.role === "owner"
                ? FOUNDER_PROFILE.avatarUrl
                : "");
            const imgHtml = avatarSrc
              ? `<img src="${escapeHtmlAttr(resolveAbsoluteSeoUrl(avatarSrc, origin))}" alt="${escapeHtmlAttr(`${m.displayName} — ${m.title}`)}" width="64" height="64" style="border-radius:50%;object-fit:cover;vertical-align:middle;margin-right:10px;"/>`
              : "";
            return `<li style="margin:10px 0;">${imgHtml}<a href="${escapeHtmlAttr(`${origin}/group/${encodeURIComponent(m.username)}`)}">${escapeHtmlText(m.displayName)}</a> — ${escapeHtmlText(m.title)} (${escapeHtmlText(m.department)})</li>`;
          })
          .join("")}</ul></section>`
      : "";
    return {
      title: groupTitle,
      description: groupDesc,
      keywords: `${FOUNDER_PROFILE.name}, ${VIRAL_PAGE_KEYWORDS.group}`,
      canonicalUrl: `${origin}/group`,
      ogType: "website",
      imageUrl: defaultImage,
      robots: "index, follow, max-image-preview:large, max-snippet:-1",
      jsonLd: buildGroupJsonLd({
        origin,
        companyName: "Wentric",
        description: groupDesc,
        members: publicMembers,
        founderOverride,
      }),
      bodyHtml: renderSsrShellHtml({
        storeName,
        origin,
        heading: `Wentric — ${storeName}`,
        lead: groupDesc,
        sectionsHtml: memberLinksHtml,
      }),
    };
  }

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
      keywords: VIRAL_PAGE_KEYWORDS.partnerApply,
      canonicalUrl: `${origin}/hamkor-bolish`,
      ogType: "website",
      imageUrl: defaultImage,
      robots: "index, follow, max-image-preview:large, max-snippet:-1",
      jsonLd: buildPartnerApplyJsonLd({ storeSettings: snapshot.storeSettings, origin }),
      bodyHtml: renderSsrShellHtml({
        storeName,
        origin,
        heading: `Hamkor bo'lish — ${storeName}`,
        lead: description,
        sectionsHtml: `
          <section>
            <h2>Hamkorlar uchun imkoniyatlar</h2>
            <ul>
              <li>Onlayn vitrina va shaxsiy qandolatxona sahifasi (/partner-store/)</li>
              <li>AI Tort dizayn buyurtmalari bo'yicha real mijozlardan so'rovlar</li>
              <li>Telegram bot va boshqaruv kabineti orqali buyurtmalar qabuli</li>
              <li>Shaffof komissiya, rasmiy QR cheklar va tezkor hisob-kitob</li>
            </ul>
          </section>`,
      }),
    };
  }

  const renderPlainTextDocumentHtml = (docText: string): string => {
    const blocks = String(docText || "")
      .split(/\n{2,}/)
      .map((b) => b.trim())
      .filter(Boolean);
    return blocks
      .map((block) => {
        const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
        if (lines.length === 1 && /^\d+\.\s+[A-Z0-9'’ʻ\s()-]+$/.test(lines[0])) {
          return `<h2>${escapeHtmlText(lines[0])}</h2>`;
        }
        return lines
          .map((line) =>
            line.startsWith("- ")
              ? `<p>• ${escapeHtmlText(line.slice(2))}</p>`
              : `<p>${escapeHtmlText(line)}</p>`
          )
          .join("");
      })
      .join("");
  };

  // 3. Legal Pages (/privacy, /maxfiylik, /offer, /oferta)
  if (lowerPath === "/privacy" || lowerPath === "/maxfiylik") {
    const legalDocs = resolveLegalDocuments(snapshot.storeSettings);
    const title = clampSeoText(`Maxfiylik siyosati | ${storeName}`, 60);
    const description = clampSeoText(
      `${storeName} foydalanuvchilari va hamkorlarining shaxsiy ma'lumotlarini ISO 27001 va SOC 2 standartidagi bulutli markazlarda AES-256 shifrlash bilan saqlash qoidalari.`,
      160
    );
    return {
      title,
      description,
      keywords: `${storeName}, maxfiylik siyosati, shaxsiy ma'lumotlar himoyasi, O'RQ-547`,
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
      bodyHtml: renderSsrShellHtml({
        storeName,
        origin,
        heading: `Maxfiylik siyosati — ${storeName}`,
        lead: description,
        sectionsHtml: `<article>${renderPlainTextDocumentHtml(legalDocs.privacyPolicyText)}</article>`,
      }),
    };
  }

  if (lowerPath === "/offer" || lowerPath === "/oferta") {
    const legalDocs = resolveLegalDocuments(snapshot.storeSettings);
    const title = clampSeoText(`Ommaviy oferta shartnomasi | ${storeName}`, 60);
    const description = clampSeoText(
      `${storeName} platformasida tort va shirinlik buyurtma berish, yetkazib berish, to'lov, bekor qilish va qaytarish shartlari bo'yicha rasmiy ommaviy oferta.`,
      160
    );
    return {
      title,
      description,
      keywords: `${storeName}, ommaviy oferta, foydalanish shartlari, yetkazib berish qoidalari, qaytarish tartibi`,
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
      bodyHtml: renderSsrShellHtml({
        storeName,
        origin,
        heading: `Ommaviy oferta — ${storeName}`,
        lead: description,
        sectionsHtml: `<article>${renderPlainTextDocumentHtml(legalDocs.publicOfferText)}</article>`,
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
      keywords: VIRAL_PAGE_KEYWORDS.aiCake,
      canonicalUrl: `${origin}/ai-tort`,
      ogType: "website",
      imageUrl: defaultImage,
      robots: "index, follow, max-image-preview:large, max-snippet:-1",
      jsonLd: buildAiCakeStudioJsonLd({ storeSettings: snapshot.storeSettings, origin }),
      bodyHtml: renderSsrShellHtml({
        storeName,
        origin,
        heading: `AI Tort Konstruktori — ${storeName}`,
        lead: description,
        sectionsHtml: `<section><p>Mijozlar ta'm, og'irlik, bezak, yozuv va tadbir turini tanlab sun'iy intellekt yordamida tort eskizini yaratadi va tasdiqlangan qandolatxonalardan real narx takliflarini oladi.</p></section>`,
      }),
    };
  }

  // 5. Partner Bakeries Directory (/restoranlar)
  if (lowerPath === "/restoranlar") {
    const title = clampSeoText(`Hamkor Qandolatxonalar va Restoranlar | ${storeName}`, 60);
    const description = clampSeoText(
      `Toshkent va O'zbekistondagi tasdiqlangan pishiriqchilar, qandolat sexlari va mualliflik restoranlarining to'liq katalogi.`,
      160
    );
    const storeListHtml = snapshot.restaurants.length
      ? `<ul>${snapshot.restaurants
          .map(
            (r) =>
              `<li><a href="${escapeHtmlAttr(`${origin}/partner-store/${encodeURIComponent(r.slug || String(r.id))}`)}">${escapeHtmlText(r.name)}</a> — ${escapeHtmlText(r.partnerCategory)} · ${escapeHtmlText(r.address)} (${escapeHtmlText(r.workingHours)})</li>`
          )
          .join("")}</ul>`
      : `<p>Hamkor qandolatxonalar katalogi.</p>`;

    return {
      title,
      description,
      keywords: VIRAL_PAGE_KEYWORDS.restaurants,
      canonicalUrl: `${origin}/restoranlar`,
      ogType: "website",
      imageUrl: defaultImage,
      robots: "index, follow, max-image-preview:large, max-snippet:-1",
      jsonLd: buildRestaurantsDirectoryJsonLd({
        restaurants: snapshot.restaurants,
        storeSettings: snapshot.storeSettings,
        origin,
      }),
      bodyHtml: renderSsrShellHtml({
        storeName,
        origin,
        heading: `Hamkor Qandolatxonalar va Restoranlar`,
        lead: description,
        sectionsHtml: `<section><h2>Faol hamkorlar (${snapshot.restaurants.length})</h2>${storeListHtml}</section>`,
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

    const catLinksHtml = snapshot.categories.length
      ? `<p>Kategoriyalar: ${snapshot.categories
          .map(
            (c) =>
              `<a href="${escapeHtmlAttr(`${origin}/katalog/${encodeURIComponent(c.slug)}`)}">${escapeHtmlText(c.name)}</a>`
          )
          .join(" · ")}</p>`
      : "";
    const prodListHtml = catProducts.length
      ? `<ul>${catProducts
          .slice(0, 60)
          .map(
            (p) =>
              `<li><a href="${escapeHtmlAttr(`${origin}/product/${p.id}`)}">${escapeHtmlText(p.name)}</a> — ${escapeHtmlText(formatSeoPriceUzs(p.price))} (${escapeHtmlText(p.seller)}, ${escapeHtmlText(p.weight)})</li>`
          )
          .join("")}</ul>`
      : `<p>Hozircha bu toifada faol mahsulotlar mavjud emas.</p>`;

    return {
      title,
      description,
      keywords: buildViralCategoryKeywords(categoryName, storeName),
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
      bodyHtml: renderSsrShellHtml({
        storeName,
        origin,
        heading: categoryName,
        lead: description,
        sectionsHtml: `${catLinksHtml}<section><h2>Mahsulotlar (${catProducts.length})</h2>${prodListHtml}</section>`,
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

      const matchedRestSlug = matchedRest?.slug || (matchedRest ? String(matchedRest.id) : null);
      const prodReviews = snapshot.reviews.filter((rv) => String(rv.productId) === String(matchedProd!.id));
      return {
        title,
        description,
        keywords: buildViralProductKeywords(matchedProd, sellerName, storeName),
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
        bodyHtml: renderSsrShellHtml({
          storeName,
          origin,
          heading: matchedProd.name,
          lead: matchedProd.description || description,
          sectionsHtml: `
            <section>
              <ul>
                <li>Narxi: ${escapeHtmlText(priceText)}</li>
                <li>Kategoriya: ${escapeHtmlText(matchedProd.category)}</li>
                <li>Tayyorlovchi: ${
                  matchedRestSlug
                    ? `<a href="${escapeHtmlAttr(`${origin}/partner-store/${encodeURIComponent(matchedRestSlug)}`)}">${escapeHtmlText(sellerName)}</a>`
                    : escapeHtmlText(sellerName)
                }</li>
                <li>Vazn / o'lcham: ${escapeHtmlText(matchedProd.weight)}</li>
                <li>Tayyorlash vaqti: ${escapeHtmlText(matchedProd.prepTime)}</li>
                ${matchedProd.tags?.length ? `<li>Teglar: ${escapeHtmlText(matchedProd.tags.join(", "))}</li>` : ""}
              </ul>
              ${
                prodReviews.length
                  ? `<h2>Mijozlar sharhlari (${prodReviews.length})</h2><ul>${prodReviews
                      .slice(0, 10)
                      .map((rv) => `<li>${escapeHtmlText(rv.authorName)} (${rv.rating}/5): ${escapeHtmlText(rv.comment)}</li>`)
                      .join("")}</ul>`
                  : ""
              }
            </section>`,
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

      const storeProducts = snapshot.products.filter(
        (p) =>
          p.restaurantId === matchedRest!.id ||
          p.seller.trim().toLowerCase() === matchedRest!.name.trim().toLowerCase()
      );
      return {
        title,
        description,
        keywords: buildViralStoreKeywords(matchedRest, storeName),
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
        bodyHtml: renderSsrShellHtml({
          storeName,
          origin,
          heading: matchedRest.name,
          lead: matchedRest.description || description,
          sectionsHtml: `
            <section>
              <ul>
                <li>Toifa: ${escapeHtmlText(matchedRest.partnerCategory)}</li>
                <li>Manzil: ${escapeHtmlText(matchedRest.address)}</li>
                <li>Ish vaqti: ${escapeHtmlText(matchedRest.workingHours)}</li>
                ${matchedRest.phone ? `<li>Telefon: ${escapeHtmlText(matchedRest.phone)}</li>` : ""}
                ${matchedRest.specialties.length ? `<li>Mutaxassisligi: ${escapeHtmlText(matchedRest.specialties.join(", "))}</li>` : ""}
              </ul>
              <h2>Menyu va mahsulotlar (${storeProducts.length})</h2>
              ${
                storeProducts.length
                  ? `<ul>${storeProducts
                      .slice(0, 40)
                      .map(
                        (p) =>
                          `<li><a href="${escapeHtmlAttr(`${origin}/product/${p.id}`)}">${escapeHtmlText(p.name)}</a> — ${escapeHtmlText(formatSeoPriceUzs(p.price))}</li>`
                      )
                      .join("")}</ul>`
                  : `<p>Tez orada yangi mahsulotlar qo'shiladi.</p>`
              }
            </section>`,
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

  // 9. Homepage (/): check if accessed from Seller Portal (seller.sweetmarket.uz), Cabinet Portal (my.sweetmarket.uz), or partner custom domain
  const cabinetDomainEnabled = snapshot.storeSettings
    ? snapshot.storeSettings.cabinetDomainEnabled !== false
    : true;
  const configuredCabinetHost = normalizeCustomDomain(
    snapshot.storeSettings?.cabinetDomain ?? DEFAULT_CABINET_DOMAIN
  );
  if (
    cabinetDomainEnabled &&
    configuredCabinetHost &&
    normalizedHost === configuredCabinetHost &&
    !lowerPath.startsWith("/admin")
  ) {
    return {
      title: clampSeoText(`Hamkorlar Dashboard Kabineti | ${storeName}`, 60),
      description: clampSeoText(
        `${storeName} hamkor qandolatxona, pishiriqchi va restoranlari uchun yagona boshqaruv kabineti.`,
        160
      ),
      keywords: `${storeName}, hamkor kabineti, seller dashboard`,
      canonicalUrl: `${origin}${rawPath}`,
      ogType: "website",
      imageUrl: defaultImage,
      robots: "noindex, nofollow",
      jsonLd: null,
    };
  }

  const sellerDomainEnabled = snapshot.storeSettings
    ? snapshot.storeSettings.sellerDomainEnabled !== false
    : true;
  const configuredSellerHost = normalizeCustomDomain(
    snapshot.storeSettings?.sellerDomain ?? DEFAULT_SELLER_DOMAIN
  );
  if (
    (lowerPath === "/" || lowerPath === "") &&
    sellerDomainEnabled &&
    configuredSellerHost &&
    normalizedHost === configuredSellerHost
  ) {
    const sellerMode = normalizeSellerPortalTargetMode(
      snapshot.storeSettings?.sellerDomainTargetMode
    );
    if (sellerMode === "directory") {
      const title = clampSeoText(`Hamkor Qandolatxonalar va Kabinetlar | ${storeName}`, 60);
      const description = clampSeoText(
        `${storeName} hamkor qandolatxonalari va seller kabinetiga kirish portali.`,
        160
      );
      return {
        title,
        description,
        keywords: `${defaultKeywords}, hamkor kabineti, seller`,
        canonicalUrl: `${origin}/`,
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
    const title = clampSeoText(`Hamkor (Seller) bo'lish – Qandolatxonalar | ${storeName}`, 60);
    const description = clampSeoText(
      `${storeName} seller hamkori bo'ling: AI tort buyurtmalari, rasmiy QR cheklar va raqamli kabinet orqali savdongizni oshiring.`,
      160
    );
    return {
      title,
      description,
      keywords: VIRAL_PAGE_KEYWORDS.partnerApply,
      canonicalUrl: `${origin}/`,
      ogType: "website",
      imageUrl: defaultImage,
      robots: "index, follow, max-image-preview:large, max-snippet:-1",
      jsonLd: buildPartnerApplyJsonLd({
        storeSettings: snapshot.storeSettings,
        origin,
        canonicalPath: "/",
        pageName: "Hamkor (Seller) bo'lish",
        mainSiteOrigin: "https://www.sweetmarket.uz",
      }),
      bodyHtml: renderSsrShellHtml({
        storeName,
        origin,
        heading: `Hamkor (Seller) bo'lish — ${storeName}`,
        lead: description,
        sectionsHtml: `
          <section>
            <h2>Sotuvchilar (Sellerlar) uchun imkoniyatlar</h2>
            <ul>
              <li>Onlayn vitrina va shaxsiy qandolatxona sahifasi</li>
              <li>AI Tort dizayn buyurtmalari bo'yicha real mijozlardan so'rovlar</li>
              <li>Telegram bot va boshqaruv kabineti orqali buyurtmalar qabuli</li>
              <li>Shaffof komissiya, rasmiy QR cheklar va tezkor hisob-kitob</li>
            </ul>
          </section>`,
      }),
    };
  }

  if (normalizedHost && !isReservedOrPlatformDomain(normalizedHost)) {
    const customTenant = snapshot.restaurants.find(
      (r) => (r.customDomain || "").toLowerCase() === normalizedHost
    );
    if (customTenant) {
      if (customTenant.customDomainTargetMode === "cabinet") {
        return {
          title: clampSeoText(`${customTenant.name} – Hamkor Kabineti`, 60),
          description: clampSeoText(
            `${customTenant.name} shaxsiy reseller boshqaruv kabineti.`,
            160
          ),
          keywords: `${customTenant.name}, kabinet`,
          canonicalUrl: `${origin}/`,
          ogType: "website",
          imageUrl: resolveAbsoluteSeoUrl(
            customTenant.bannerImageUrl || customTenant.logoUrl,
            origin
          ),
          robots: "noindex, nofollow",
          jsonLd: null,
        };
      }
      const brandTitle = clampSeoText(
        `${customTenant.name} – Rasmiy Onlayn Do'kon`,
        60
      );
      const brandDesc = clampSeoText(
        customTenant.description ||
          `${customTenant.name} mahsulotlari katalogi va tezkor buyurtma xizmati. Manzil: ${customTenant.address}.`,
        160
      );
      return {
        title: brandTitle,
        description: brandDesc,
        keywords: `${customTenant.name}, ${customTenant.partnerCategory}, ${customTenant.address}`,
        canonicalUrl: `${origin}/`,
        ogType: "website",
        imageUrl: resolveAbsoluteSeoUrl(
          customTenant.bannerImageUrl || customTenant.logoUrl,
          origin
        ),
        robots: "index, follow, max-image-preview:large, max-snippet:-1",
        jsonLd: buildPartnerStoreJsonLd({
          restaurant: customTenant,
          products: snapshot.products,
          reviews: snapshot.reviews,
          storeSettings: snapshot.storeSettings,
          origin,
        }),
      };
    }
  }

  // Homepage (/) and fallback public routes
  const homeTitle = clampSeoText(`${storeName} – Pishiriqchilar, Restoranlar va AI Tortlar`, 60);
  const homeDescription = clampSeoText(
    `O'zbekistondagi pishiriqchilar, restoranlar va qandolat sexlaridan AI tortlar va shirinliklarga buyurtma bering. Tezkor yetkazib berish!`,
    160
  );

  const homeCatsHtml = snapshot.categories.length
    ? `<ul>${snapshot.categories
        .map(
          (c) =>
            `<li><a href="${escapeHtmlAttr(`${origin}/katalog/${encodeURIComponent(c.slug)}`)}">${escapeHtmlText(c.name)}</a> — ${escapeHtmlText(c.description || "")}</li>`
        )
        .join("")}</ul>`
    : "";
  const homeProdsHtml = snapshot.products.length
    ? `<ul>${snapshot.products
        .slice(0, 24)
        .map(
          (p) =>
            `<li><a href="${escapeHtmlAttr(`${origin}/product/${p.id}`)}">${escapeHtmlText(p.name)}</a> — ${escapeHtmlText(formatSeoPriceUzs(p.price))} (${escapeHtmlText(p.seller)})</li>`
        )
        .join("")}</ul>`
    : "";
  const homeRestsHtml = snapshot.restaurants.length
    ? `<ul>${snapshot.restaurants
        .slice(0, 20)
        .map(
          (r) =>
            `<li><a href="${escapeHtmlAttr(`${origin}/partner-store/${encodeURIComponent(r.slug || String(r.id))}`)}">${escapeHtmlText(r.name)}</a> — ${escapeHtmlText(r.partnerCategory)} · ${escapeHtmlText(r.address)}</li>`
        )
        .join("")}</ul>`
    : "";

  const homeTeam = await loadPublicTeamMembersForSeo();
  const homeFounderOverride = pickFounderOverride(homeTeam);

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
      founderOverride: homeFounderOverride,
    }),
    bodyHtml: renderSsrShellHtml({
      storeName,
      origin,
      heading: `${storeName} — Pishiriqchilar, Restoranlar va AI Tortlar`,
      lead: homeDescription,
      sectionsHtml: `
        ${homeCatsHtml ? `<section><h2>Kategoriyalar</h2>${homeCatsHtml}</section>` : ""}
        ${homeProdsHtml ? `<section><h2>Mashhur tortlar va shirinliklar</h2>${homeProdsHtml}</section>` : ""}
        ${homeRestsHtml ? `<section><h2>Hamkor qandolatxonalar va restoranlar</h2>${homeRestsHtml}</section>` : ""}
      `,
    }),
  };
}

function renderSsrShellHtml(params: {
  storeName: string;
  origin: string;
  heading: string;
  lead: string;
  sectionsHtml?: string;
}): string {
  const { storeName, origin, heading, lead, sectionsHtml = "" } = params;
  return `<div class="sm-ssr-fallback" style="max-width:960px;margin:0 auto;padding:24px;font-family:sans-serif;color:#1f2937;line-height:1.6;">
    <header>
      <nav aria-label="Asosiy sahifalar">
        <a href="${escapeHtmlAttr(`${origin}/`)}">${escapeHtmlText(storeName)}</a> ·
        <a href="${escapeHtmlAttr(`${origin}/katalog`)}">Katalog</a> ·
        <a href="${escapeHtmlAttr(`${origin}/restoranlar`)}">Hamkor qandolatxonalar</a> ·
        <a href="${escapeHtmlAttr(`${origin}/ai-tort`)}">AI Tort Konstruktori</a> ·
        <a href="${escapeHtmlAttr(`${origin}/hamkor-bolish`)}">Hamkor bo'lish</a> ·
        <a href="${escapeHtmlAttr(`${origin}/about`)}">Asoschi</a> ·
        <a href="${escapeHtmlAttr(`${origin}/group`)}">Jamoa (Wentric)</a> ·
        <a href="${escapeHtmlAttr(`${origin}/privacy`)}">Maxfiylik siyosati</a> ·
        <a href="${escapeHtmlAttr(`${origin}/offer`)}">Ommaviy oferta</a>
      </nav>
    </header>
    <main>
      <h1>${escapeHtmlText(heading)}</h1>
      <p>${escapeHtmlText(lead)}</p>
      ${sectionsHtml}
    </main>
  </div>`;
}

export async function generateLlmsTxt(origin: string, full: boolean = false): Promise<string> {
  const [snapshot, publicMembers] = await Promise.all([
    loadPublicSeoCatalogSnapshot(),
    loadPublicTeamMembersForSeo(),
  ]);
  const founderOverride = pickFounderOverride(publicMembers);
  const founderName = founderOverride?.name?.trim() || FOUNDER_PROFILE.name;
  const founderUsername = founderOverride?.username?.trim() || FOUNDER_PROFILE.username;
  const founderRole = founderOverride?.jobTitle?.trim() || FOUNDER_PROFILE.jobTitle;
  const founderAvatar = resolveAbsoluteSeoUrl(
    founderOverride?.avatarUrl?.trim() || FOUNDER_PROFILE.avatarUrl,
    origin
  );
  const storeName = snapshot.storeSettings?.storeName || "SweetMarket";
  const tagline = snapshot.storeSettings?.tagline || "O'zbekiston pishiriqchilari, restoranlari va AI tortlar marketpleysi";
  const phone = snapshot.storeSettings?.supportPhone || "+998 71 200 45 45";
  const hours = snapshot.storeSettings?.workingHours || "Har kuni 08:00 – 23:00";

  const lines: string[] = [
    `# ${storeName}`,
    "",
    `> ${tagline}. Mijozlar Toshkent va O'zbekistondagi tasdiqlangan qandolatxonalar, pishiriqchilar va restoranlardan tayyor tortlar, shokoladlar, milliy shirinliklar hamda AI yordamida yaratilgan maxsus dizayn tortlarga buyurtma berishlari mumkin.`,
    "",
    `- Veb-sayt: ${origin}/`,
    `- Bosh kompaniya: ${FOUNDER_PROFILE.parentOrganization} (${FOUNDER_PROFILE.parentDomain})`,
    `- Asoschi va CEO: ${founderName} (${origin}/about)`,
    `- Telefon: ${phone}`,
    `- Ish vaqti: ${hours}`,
    `- Sitemap: ${origin}/sitemap.xml`,
    "",
    "## Asosiy sahifalar",
    `- [Bosh sahifa](${origin}/): SweetMarket shirinliklar va tortlar bozori`,
    `- [Katalog](${origin}/katalog): Barcha tortlar, shokoladlar va shirinliklar narxlari`,
    `- [AI Tort Konstruktori](${origin}/ai-tort): Sun'iy intellekt bilan maxsus tort dizaynini yaratish`,
    `- [Hamkor qandolatxonalar](${origin}/restoranlar): Tasdiqlangan pishiriqchilar va restoranlar ro'yxati`,
    `- [Hamkor bo'lish](${origin}/hamkor-bolish): Qandolatxona va restoranlar uchun hamkorlik arizasi`,
    `- [Biz haqimizda va Asoschi](${origin}/about): Asoschi ${founderName}, profil rasmi, jamoa va rasmiy havolalar`,
    ...(snapshot.storeSettings?.sellerDomainEnabled !== false
      ? [
          `- [Seller Portali](https://${normalizeCustomDomain(
            snapshot.storeSettings?.sellerDomain ?? DEFAULT_SELLER_DOMAIN
          )}/): Sotuvchilar va qandolatxonalar uchun alohida hamkorlik portali`,
        ]
      : []),
    `- [Wentric va Jamoa](${origin}/group): Bosh kompaniya, jamoa, tariflar, yangiliklar va rasmiy aloqa sahifasi`,
    `- [Maxfiylik siyosati](${origin}/privacy): Ma'lumotlarni himoyalash qoidalari`,
    `- [Ommaviy oferta](${origin}/offer): Foydalanish va yetkazib berish shartlari`,
    "",
    "## Asoschi va Jamoa",
    `- **${founderName}** — ${founderRole} (${FOUNDER_PROFILE.location})`,
    `  - Profil sahifasi: ${origin}/group/${encodeURIComponent(founderUsername)}`,
    `  - Profil rasmi (image): ${founderAvatar}`,
    `  - Shaxsiy veb-sayt: ${FOUNDER_PROFILE.websiteUrl}`,
    `  - Instagram: ${FOUNDER_PROFILE.instagramUrl}`,
    `  - Telegram: ${FOUNDER_PROFILE.telegramUrl} (${FOUNDER_PROFILE.telegramHandle})`,
    `  - StartupBase: ${FOUNDER_PROFILE.startupBaseUrl}`,
    ...publicMembers
      .filter((m) => m.username.toLowerCase() !== founderUsername.toLowerCase())
      .map(
        (m) =>
          `- **${m.displayName}** — ${m.title} (${m.department}) | Profil: ${origin}/group/${encodeURIComponent(m.username)}${m.avatarUrl ? ` | Rasm: ${resolveAbsoluteSeoUrl(m.avatarUrl, origin)}` : ""}`
      ),
  ];

  if (snapshot.categories.length) {
    lines.push("", "## Kategoriyalar");
    for (const c of snapshot.categories) {
      lines.push(`- [${c.name}](${origin}/katalog/${encodeURIComponent(c.slug)})${c.description ? `: ${c.description}` : ""}`);
    }
  }

  if (snapshot.restaurants.length) {
    lines.push("", "## Hamkor qandolatxonalar va restoranlar");
    for (const r of snapshot.restaurants) {
      const slug = encodeURIComponent(r.slug || String(r.id));
      lines.push(`- [${r.name}](${origin}/partner-store/${slug}) — ${r.partnerCategory} | Manzil: ${r.address} | Ish vaqti: ${r.workingHours}${r.phone ? ` | Tel: ${r.phone}` : ""}`);
      if (full && r.description) {
        lines.push(`  - Tavsif: ${r.description}`);
      }
    }
  }

  if (snapshot.products.length) {
    lines.push("", "## Mahsulotlar");
    const limit = full ? snapshot.products.length : 40;
    for (const p of snapshot.products.slice(0, limit)) {
      lines.push(
        `- [${p.name}](${origin}/product/${p.id}) — ${formatSeoPriceUzs(p.price)} | Toifa: ${p.category} | Do'kon: ${p.seller} | Og'irligi: ${p.weight} | Tayyorlash: ${p.prepTime}${p.tags?.length ? ` | Kalit so'zlar: ${p.tags.join(", ")}` : ""}`
      );
      if (full && p.description) {
        lines.push(`  - Tavsif: ${p.description}`);
      }
    }
  }

  lines.push(
    "",
    "## Asosiy ustunliklar",
    `- **Ilovasiz darhol buyurtma**: App Store yoki Google Play'dan yuklash shart emas — brauzer va Telegram'da 30 soniyada ishlaydi (Wentric ID va Telegram orqali kirish).`,
    `- **Tayyor vitrina + AI Tort Studiyasi**: Shoshilinch holatda 45 daqiqadan tayyor tort, noyob sovg'a uchun esa AI orqali noldan dizayn.`,
    `- **Bir nechta usta va narx tenderi**: Toshkent va Samarqandning saralangan konditerlari narx, reyting va uslubini solishtirish mumkin.`,
    `- **Ko'p tilli interfeys**: O'zbek (UZ), Rus (RU) va Ingliz (EN) tillarida.`,
    `- **Sovg'a to'plami, eslatmalar va cashback**: Sham, shar, topper, tabrik otkritkasi, tug'ilgan kun eslatmalari va har bir xariddan bonus.`,
    "",
    "## Rasmiy qoidalar (qisqa xulosa)",
    `- **Yetkazish muddatlari**: Tayyor shirinliklar 30–60 daqiqa tayyorlash + kuryer (45 daqiqadan); maxsus AI dizayndagi tortlar kamida 3 soat tayyorlash (3 soat 45 daqiqadan boshlab yoki rejalashtirilgan soatda).`,
    `- **To'lov va chek**: Narxlar O'zbekiston so'mida (UZS). TolovGo, Payme, Click va UzumBank orqali xavfsiz to'lov va elektron PDF chek.`,
    `- **Bekor qilish va qaytarish**: Maxsus AI buyurtmalar tayyorlash boshlanishidan oldin bekor qilinishi mumkin. Yaroqsiz yoki buzilgan mahsulot yetkazilsa, qabul qilingandan keyin 2 soat ichida foto-dalil bilan to'liq qaytarish yoki almashtirish ta'minlanadi.`,
    `- **Maxfiylik va xavfsizlik**: O'zbekistonning \"Shaxsga doir ma'lumotlar to'g'risida\"gi Qonuni (O'RQ-547) tamoyillari, AES-256-GCM shifrlash, scrypt parollar, karta ma'lumotlari serverda saqlanmaydi.`,
    `- To'liq hujjatlar: [Ommaviy oferta](${origin}/offer) va [Maxfiylik siyosati](${origin}/privacy).`,
    "",
    "## Tez-tez so'raladigan savollar (FAQ)",
    ...SITE_DICTIONARY.uz.faq.items.map((item) => `- **${item.question}** ${item.answer}`),
    "",
    "## Ommabop qidiruv mavzulari",
    `- Tug'ilgan kun torti, bento tort Toshkent, bento tort Samarqand, to'y torti, bolalar torti, zakazga tort, AI tort dizayn`,
    `- Chizkeyk, medovik, napoleon, dubay shokolad, makarons, kapkeyk, milliy shirinliklar, baxlava`,
    `- Торт на заказ Ташкент, торт на заказ Самарканд, бенто торт Ташкент, доставка тортов, свадебный торт, лучшие кондитерские Ташкента`
  );

  return lines.join("\n") + "\n";
}

export function injectSeoMetadataIntoHtml(html: string, seo: ResolvedServerSeo): string {
  const safeTitle = escapeHtmlText(seo.title);
  const safeDesc = escapeHtmlAttr(seo.description);
  const safeKeywords = escapeHtmlAttr(seo.keywords);
  const safeCanonical = escapeHtmlAttr(seo.canonicalUrl);
  const safeOgType = escapeHtmlAttr(seo.ogType || "website");
  const safeImage = escapeHtmlAttr(seo.imageUrl);
  const safeRobots = escapeHtmlAttr(seo.robots);

  const llmsOrigin = (() => {
    try {
      return new URL(seo.canonicalUrl).origin;
    } catch {
      return "https://www.sweetmarket.uz";
    }
  })();

  const seoHeadBlock = [
    `<title>${safeTitle}</title>`,
    `<link rel="canonical" href="${safeCanonical}"/>`,
    `<link rel="alternate" type="text/plain" href="${escapeHtmlAttr(`${llmsOrigin}/llms.txt`)}" title="SweetMarket LLMs.txt"/>`,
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
    .replace(/<link[^>]*href=["'][^"']*\/llms\.txt["'][^>]*>/gi, "")
    .replace(/<meta[^>]*name=["'](?:description|keywords|robots|twitter:card|twitter:title|twitter:description|twitter:image)["'][^>]*>/gi, "")
    .replace(/<meta[^>]*property=["']og:(?:type|locale|site_name|url|title|description|image)["'][^>]*>/gi, "")
    .replace(/<script[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi, "");

  if (/<head[^>]*>/i.test(result)) {
    result = result.replace(/<head([^>]*)>/i, `<head$1>\n    ${seoHeadBlock}`);
  }

  // Inject semantic HTML inside #root so non-JS AI crawlers read real page content.
  // React createRoot().render() cleanly replaces #root contents on JS-enabled browsers.
  if (seo.bodyHtml && /<div\s+id=["']root["']\s*><\/div>/i.test(result)) {
    result = result.replace(
      /<div\s+id=["']root["']\s*><\/div>/i,
      `<div id="root">${seo.bodyHtml}</div>`
    );
  }

  return result;
}
