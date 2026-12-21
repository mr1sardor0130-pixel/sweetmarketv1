import type { Router, Response } from "express";
import { and, desc, eq } from "drizzle-orm";
import {
  ensureDatabaseReady,
  getCanonicalStoreSettings,
  getDb,
  getSqlClient,
  isDatabaseConfigured,
} from "../db/index.ts";
import {
  aiCakes,
  categories,
  orders,
  partnerApplications,
  products,
  promoCodes,
  promoRedemptions,
  restaurants,
  reviews,
  teamCompanyProfile,
  teamMembers,
  teamTariffs,
  users,
} from "../db/schema.ts";
import type { AuthenticatedRequest } from "../lib/auth.ts";
import { isSafeExternalHttpsUrl, setNoStoreHeaders } from "../lib/security.ts";
import { getTelegramBotUsername } from "../lib/telegramHelpers.ts";
import type {
  PitchCanvasElement,
  PitchDeckSnapshot,
  PitchMarketSizing,
  PitchMarketTier,
  PitchSlide,
  PitchSlideLayout,
  PitchSlideTheme,
} from "../types/pitchDeck.ts";

const ALLOWED_THEMES = new Set<PitchSlideTheme>(["editorial", "obsidian", "cocoa", "slate"]);
const ALLOWED_LAYOUTS = new Set<PitchSlideLayout>([
  "cover",
  "kpis",
  "chart",
  "table",
  "bullets",
  "split",
  "market",
  "forecast",
  "comparison",
  "blank",
]);
const ALLOWED_STATUS = new Set<PitchSlide["status"]>(["tayyor", "jarayonda", "reja"]);
const ALLOWED_ELEM_TYPES = new Set<PitchCanvasElement["type"]>([
  "text",
  "metric",
  "note",
  "divider",
]);
const ALLOWED_ALIGN = new Set<"left" | "center" | "right">(["left", "center", "right"]);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;

let pitchTableReady = false;

async function ensurePitchDeckTable(): Promise<void> {
  if (pitchTableReady) return;
  const sqlClient = getSqlClient();
  if (!sqlClient) return;
  await sqlClient`
    CREATE TABLE IF NOT EXISTS admin_pitch_decks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      slides_json JSONB NOT NULL,
      updated_by TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  pitchTableReady = true;
}

function clampStr(val: unknown, maxLen: number, fallback = ""): string {
  if (typeof val !== "string") return fallback;
  return val.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").slice(0, maxLen).trim();
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeColor(val: unknown, fallback: string): string {
  if (typeof val === "string" && HEX_COLOR_RE.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

function sanitizeBackgroundImage(val: unknown): string | undefined {
  if (typeof val !== "string") return undefined;
  const clean = val.trim();
  if (!clean) return undefined;
  if (clean.length > 500) return undefined;
  if (
    /^\/src\/assets\/images\/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp)$/i.test(clean) ||
    /^\/assets\/[a-zA-Z0-9/_.-]+\.(jpg|jpeg|png|webp)$/i.test(clean)
  ) {
    return clean;
  }
  if (isSafeExternalHttpsUrl(clean)) {
    return clean;
  }
  return undefined;
}

function sanitizeMarketTier(
  raw: any,
  code: "TAM" | "SAM" | "SOM"
): PitchMarketTier {
  return {
    code,
    title: clampStr(raw?.title, 100, code),
    valuePrimary: clampStr(raw?.valuePrimary, 60, "—"),
    valueSecondary: clampStr(raw?.valueSecondary, 60, "—"),
    shareLabel: raw?.shareLabel !== undefined ? clampStr(raw.shareLabel, 40) : undefined,
    description: clampStr(raw?.description, 220),
  };
}

function sanitizeMarketSizing(raw: any): PitchMarketSizing | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  return {
    tam: sanitizeMarketTier(raw.tam, "TAM"),
    sam: sanitizeMarketTier(raw.sam, "SAM"),
    som: sanitizeMarketTier(raw.som, "SOM"),
    methodologyNote: clampStr(raw.methodologyNote, 280),
  };
}

function sanitizeElement(raw: any, idx: number): PitchCanvasElement | null {
  if (!raw || typeof raw !== "object") return null;
  const type = ALLOWED_ELEM_TYPES.has(raw.type) ? (raw.type as PitchCanvasElement["type"]) : "text";
  const align = ALLOWED_ALIGN.has(raw.align) ? (raw.align as "left" | "center" | "right") : "left";
  return {
    id: clampStr(raw.id, 64, `el-${idx + 1}`),
    type,
    x: clampNum(raw.x, 0, 95, 10),
    y: clampNum(raw.y, 0, 94, 15),
    w: clampNum(raw.w, 6, 96, type === "divider" ? 40 : 28),
    label: raw.label !== undefined ? clampStr(raw.label, 80) : undefined,
    text: clampStr(raw.text, 500),
    fontSize: raw.fontSize !== undefined ? clampNum(raw.fontSize, 10, 64, 16) : undefined,
    bold: Boolean(raw.bold),
    align,
    color: raw.color ? sanitizeColor(raw.color, "#18181B") : undefined,
    bgColor: raw.bgColor ? sanitizeColor(raw.bgColor, "#FFFFFF") : undefined,
  };
}

function sanitizeSlidesPayload(rawSlides: unknown): PitchSlide[] | null {
  if (!Array.isArray(rawSlides)) return null;
  if (rawSlides.length === 0 || rawSlides.length > 30) return null;

  const result: PitchSlide[] = [];
  for (let i = 0; i < rawSlides.length; i++) {
    const s = rawSlides[i];
    if (!s || typeof s !== "object") continue;
    const layout = ALLOWED_LAYOUTS.has((s as any).layout)
      ? ((s as any).layout as PitchSlideLayout)
      : "bullets";
    const theme = ALLOWED_THEMES.has((s as any).theme)
      ? ((s as any).theme as PitchSlideTheme)
      : "editorial";
    const status = ALLOWED_STATUS.has((s as any).status)
      ? ((s as any).status as PitchSlide["status"])
      : "tayyor";

    const rawMetrics = Array.isArray((s as any).metrics) ? (s as any).metrics.slice(0, 8) : [];
    const metrics = rawMetrics
      .filter((m: any) => m && typeof m === "object")
      .map((m: any) => ({
        label: clampStr(m.label, 80),
        value: clampStr(m.value, 60),
        note: m.note !== undefined ? clampStr(m.note, 100) : undefined,
      }));

    const rawBullets = Array.isArray((s as any).bullets) ? (s as any).bullets.slice(0, 12) : [];
    const bullets = rawBullets.map((b: unknown) => clampStr(b, 260)).filter(Boolean);

    const rawBars = Array.isArray((s as any).chartBars) ? (s as any).chartBars.slice(0, 12) : [];
    const chartBars = rawBars
      .filter((b: any) => b && typeof b === "object")
      .map((b: any) => ({
        label: clampStr(b.label, 40),
        value: clampNum(b.value, 0, 1e13, 0),
        displayValue: clampStr(b.displayValue, 60),
        secondary: b.secondary !== undefined ? clampStr(b.secondary, 60) : undefined,
      }));

    const rawTable = (s as any).table;
    const headers = Array.isArray(rawTable?.headers)
      ? rawTable.headers.slice(0, 8).map((h: unknown) => clampStr(h, 60))
      : [];
    const rows = Array.isArray(rawTable?.rows)
      ? rawTable.rows.slice(0, 20).map((row: unknown) =>
          Array.isArray(row)
            ? row.slice(0, 8).map((cell: unknown) => clampStr(cell, 160))
            : []
        )
      : [];

    const rawElements = Array.isArray((s as any).elements)
      ? (s as any).elements.slice(0, 40)
      : [];
    const elements = rawElements
      .map((el: any, idx: number) => sanitizeElement(el, idx))
      .filter((el: PitchCanvasElement | null): el is PitchCanvasElement => Boolean(el));

    result.push({
      id: clampStr((s as any).id, 64, `slide-${i + 1}`),
      sectionLabel: clampStr((s as any).sectionLabel, 60, `${i + 1}`),
      title: clampStr((s as any).title, 160, `Slayd ${i + 1}`),
      subtitle: clampStr((s as any).subtitle, 320),
      layout,
      theme,
      accentColor: sanitizeColor((s as any).accentColor, "#5B2E10"),
      backgroundImage: sanitizeBackgroundImage((s as any).backgroundImage),
      overlayOpacity:
        (s as any).overlayOpacity !== undefined
          ? clampNum((s as any).overlayOpacity, 0.15, 0.92, 0.72)
          : undefined,
      metrics,
      bullets,
      chartTitle: (s as any).chartTitle !== undefined ? clampStr((s as any).chartTitle, 120) : undefined,
      chartBars,
      table: { headers, rows },
      marketSizing: sanitizeMarketSizing((s as any).marketSizing),
      notes: clampStr((s as any).notes, 1500),
      status,
      elements,
    });
  }

  return result.length > 0 ? result : null;
}

async function buildPitchDeckSnapshot(): Promise<PitchDeckSnapshot> {
  const db = getDb();
  const [
    settingsRow,
    allOrders,
    allProducts,
    allCategories,
    allRestaurants,
    allApplications,
    allUsers,
    allAiCakes,
    allReviews,
    allPromos,
    allRedemptions,
  ] = await Promise.all([
    getCanonicalStoreSettings(db).catch(() => null),
    db.select().from(orders).orderBy(desc(orders.createdAt)).catch(() => []),
    db.select().from(products).orderBy(desc(products.salesCount)).catch(() => []),
    db.select().from(categories).where(eq(categories.isActive, true)).catch(() => []),
    db.select().from(restaurants).orderBy(desc(restaurants.id)).catch(() => []),
    db.select().from(partnerApplications).catch(() => []),
    db.select({ id: users.id, telegramId: users.telegramId }).from(users).catch(() => []),
    db.select({ id: aiCakes.id }).from(aiCakes).catch(() => []),
    db.select({ rating: reviews.rating }).from(reviews).catch(() => []),
    db.select({ isActive: promoCodes.isActive }).from(promoCodes).catch(() => []),
    db.select({ id: promoRedemptions.id }).from(promoRedemptions).catch(() => []),
  ]);

  let teamMembersCount = 0;
  let tariffs: PitchDeckSnapshot["organization"]["tariffs"] = [];
  let companyProfile: typeof teamCompanyProfile.$inferSelect | null = null;
  let ownerMember: {
    displayName: string;
    contactEmail: string | null;
    contactPhone: string | null;
    telegramUsername: string | null;
    instagramUrl: string | null;
  } | null = null;

  try {
    const [tmRows, tfRows, cpRows] = await Promise.all([
      db
        .select({
          id: teamMembers.id,
          role: teamMembers.role,
          displayName: teamMembers.displayName,
          contactEmail: teamMembers.contactEmail,
          contactPhone: teamMembers.contactPhone,
          telegramUsername: teamMembers.telegramUsername,
          instagramUrl: teamMembers.instagramUrl,
        })
        .from(teamMembers)
        .where(eq(teamMembers.isActive, true))
        .orderBy(teamMembers.id),
      db
        .select({
          name: teamTariffs.name,
          priceLabel: teamTariffs.priceLabel,
          billingNote: teamTariffs.billingNote,
          summary: teamTariffs.summary,
        })
        .from(teamTariffs)
        .where(and(eq(teamTariffs.isActive, true)))
        .orderBy(teamTariffs.sortOrder, teamTariffs.id),
      db.select().from(teamCompanyProfile).limit(1),
    ]);
    teamMembersCount = tmRows.length;
    companyProfile = cpRows[0] || null;
    const foundOwner = tmRows.find((m) => m.role === "owner") || tmRows[0] || null;
    if (foundOwner) {
      ownerMember = {
        displayName: foundOwner.displayName,
        contactEmail: foundOwner.contactEmail || null,
        contactPhone: foundOwner.contactPhone || null,
        telegramUsername: foundOwner.telegramUsername || null,
        instagramUrl: foundOwner.instagramUrl || null,
      };
    }
    tariffs = tfRows.map((t) => ({
      name: t.name,
      priceLabel: t.priceLabel,
      billingNote: t.billingNote || null,
      summary: t.summary || null,
    }));
  } catch {
    // Optional team tables may not be initialized in all environments
  }

  const nonCancelled = allOrders.filter((o) => o.status !== "cancelled");
  const completed = allOrders.filter((o) => o.status === "completed");
  const totalRevenue = nonCancelled.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
  const completedRevenue = completed.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
  const totalPromoDiscount = nonCancelled.reduce((s, o) => s + Number(o.promoDiscount || 0), 0);
  const activeOrders = allOrders.filter(
    (o) => o.status === "pending" || o.status === "preparing" || o.status === "delivering"
  ).length;
  const cancelledOrders = allOrders.filter((o) => o.status === "cancelled").length;
  const avgOrderValue =
    nonCancelled.length > 0 ? Math.round(totalRevenue / nonCancelled.length) : 0;

  const statusBreakdown: Record<string, number> = {
    pending: 0,
    preparing: 0,
    delivering: 0,
    completed: 0,
    cancelled: 0,
  };
  for (const o of allOrders) {
    statusBreakdown[o.status] = (statusBreakdown[o.status] || 0) + 1;
  }

  // Last 6 months series
  const now = new Date();
  const monthNames = [
    "Yan",
    "Fev",
    "Mar",
    "Apr",
    "May",
    "Iyn",
    "Iyl",
    "Avg",
    "Sen",
    "Okt",
    "Noy",
    "Dek",
  ];
  const monthBuckets = new Map<
    string,
    { month: string; label: string; revenue: number; orders: number }
  >();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = `${monthNames[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`;
    monthBuckets.set(key, { month: key, label, revenue: 0, orders: 0 });
  }
  for (const o of nonCancelled) {
    if (!o.createdAt) continue;
    const d = new Date(o.createdAt);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const bucket = monthBuckets.get(key);
    if (bucket) {
      bucket.revenue += Number(o.totalAmount || 0);
      bucket.orders += 1;
    }
  }

  const categoryMap = new Map<string, { category: string; count: number; salesValue: number }>();
  const productCountByRestId = new Map<number, number>();
  const productCountBySeller = new Map<string, number>();

  for (const p of allProducts) {
    const cat = (p.category || "Boshqa").trim();
    const prev = categoryMap.get(cat) || { category: cat, count: 0, salesValue: 0 };
    prev.count += 1;
    prev.salesValue += Number(p.salesCount || 0) * Number(p.price || 0);
    categoryMap.set(cat, prev);

    if (p.restaurantId) {
      productCountByRestId.set(
        p.restaurantId,
        (productCountByRestId.get(p.restaurantId) || 0) + 1
      );
    }
    const sellerKey = (p.seller || "").trim().toLowerCase();
    if (sellerKey) {
      productCountBySeller.set(sellerKey, (productCountBySeller.get(sellerKey) || 0) + 1);
    }
  }

  const totalProductsForShare = Math.max(allProducts.length, 1);
  const categoryBreakdown = Array.from(categoryMap.values())
    .sort((a, b) => b.salesValue - a.salesValue || b.count - a.count)
    .slice(0, 8)
    .map((item) => ({
      ...item,
      sharePercent: Math.round((item.count / totalProductsForShare) * 100),
    }));

  const activeRestaurants = allRestaurants.filter((r) => r.isActive);
  const topRestaurants = activeRestaurants
    .map((r) => ({
      name: r.name,
      category: r.partnerCategory || "Qandolatxona",
      rating: String(r.rating || "4.9"),
      productsCount:
        productCountByRestId.get(r.id) ||
        productCountBySeller.get(r.name.trim().toLowerCase()) ||
        0,
      isVerified: Boolean(r.isVerified),
    }))
    .sort((a, b) => b.productsCount - a.productsCount || Number(b.rating) - Number(a.rating))
    .slice(0, 8);

  const topProducts = allProducts.slice(0, 6).map((p) => ({
    name: p.name,
    category: p.category || "Tortlar",
    seller: p.seller || "SweetMarket",
    price: Number(p.price || 0),
    salesCount: Number(p.salesCount || 0),
  }));

  const telegramUsers = allUsers.filter((u) => Boolean(u.telegramId)).length;
  const telegramRatePercent =
    allUsers.length > 0 ? Math.round((telegramUsers / allUsers.length) * 100) : 0;
  const avgRating =
    allReviews.length > 0
      ? Number(
          (
            allReviews.reduce((s, r) => s + Number(r.rating || 0), 0) / allReviews.length
          ).toFixed(1)
        )
      : 0;

  const botUsername = getTelegramBotUsername();
  const rawTgFromCompany = (companyProfile?.telegramUrl || "").trim();
  const extractedTgHandle = rawTgFromCompany
    ? rawTgFromCompany
        .replace(/^https?:\/\/(t\.me|telegram\.me)\//i, "")
        .replace(/^@/, "")
        .split(/[/?#]/)[0]
    : "";
  const telegramSlug =
    (ownerMember?.telegramUsername || "").replace(/^@/, "").trim() ||
    extractedTgHandle ||
    botUsername ||
    "sweetmarket_uz";
  const telegramHandle = `@${telegramSlug}`;
  const telegramUrl = rawTgFromCompany.startsWith("https://")
    ? rawTgFromCompany
    : `https://t.me/${telegramSlug}`;

  const contact = {
    websiteUrl: "https://www.sweetmarket.uz",
    partnerUrl: "https://seller.sweetmarket.uz",
    cabinetUrl: "https://my.sweetmarket.uz",
    companyName: companyProfile?.companyName || "Wentric",
    founderName: ownerMember?.displayName || "Sardor Tuyg'unov",
    phone:
      companyProfile?.contactPhone ||
      ownerMember?.contactPhone ||
      settingsRow?.supportPhone ||
      "+998 71 200 45 45",
    email:
      companyProfile?.contactEmail ||
      ownerMember?.contactEmail ||
      "mr1sardor0130@gmail.com",
    telegramHandle,
    telegramUrl,
    instagramUrl: companyProfile?.instagramUrl || ownerMember?.instagramUrl || "",
    address:
      companyProfile?.contactAddress ||
      companyProfile?.headquarters ||
      "Toshkent, O'zbekiston",
    workingHours:
      companyProfile?.workingHours ||
      settingsRow?.workingHours ||
      "Har kuni 08:00 – 23:00",
  };

  return {
    generatedAt: new Date().toISOString(),
    storeName: settingsRow?.storeName || "SweetMarket",
    tagline: settingsRow?.tagline || "Pishiriqchilar, Restoranlar va AI Tortlar Marketpleysi",
    contact,
    financials: {
      totalRevenue,
      completedRevenue,
      totalOrders: allOrders.length,
      completedOrders: completed.length,
      activeOrders,
      cancelledOrders,
      avgOrderValue,
      totalPromoDiscount,
      monthlySeries: Array.from(monthBuckets.values()),
      statusBreakdown,
    },
    marketplace: {
      totalRestaurants: allRestaurants.length,
      activeRestaurants: activeRestaurants.length,
      verifiedRestaurants: allRestaurants.filter((r) => r.isVerified).length,
      pendingApplications: allApplications.filter((a) => a.status === "pending").length,
      approvedApplications: allApplications.filter((a) => a.status === "approved").length,
      totalProducts: allProducts.length,
      activeProducts: allProducts.filter((p) => p.isActive).length,
      categoriesCount: allCategories.length,
      categoryBreakdown,
      topRestaurants,
      topProducts,
    },
    customers: {
      totalUsers: allUsers.length,
      telegramUsers,
      telegramRatePercent,
      aiCakesCount: allAiCakes.length,
      reviewsCount: allReviews.length,
      avgRating,
      activePromos: allPromos.filter((p) => p.isActive).length,
      promoRedemptions: allRedemptions.length,
    },
    organization: {
      teamMembersCount,
      tariffs,
    },
  };
}

export function registerPitchDeckAdminRoutes(router: Router): void {
  router.get("/pitch-deck", async (_req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      await ensurePitchDeckTable().catch(() => {});
      const snapshot = await buildPitchDeckSnapshot();

      let savedDeck: {
        title: string;
        slides: PitchSlide[];
        updatedAt: string | null;
        updatedBy: string | null;
      } | null = null;

      try {
        const sqlClient = getSqlClient();
        if (sqlClient) {
          const rows = await sqlClient`
            SELECT title, slides_json, updated_by, updated_at
            FROM admin_pitch_decks
            WHERE id = 'default'
            LIMIT 1
          `;
          if (rows[0] && Array.isArray(rows[0].slides_json) && rows[0].slides_json.length > 0) {
            const sanitized = sanitizeSlidesPayload(rows[0].slides_json);
            if (sanitized) {
              savedDeck = {
                title: clampStr(rows[0].title, 140, `${snapshot.storeName} — Loyiha Taqdimoti`),
                slides: sanitized,
                updatedAt: rows[0].updated_at ? new Date(rows[0].updated_at).toISOString() : null,
                updatedBy: rows[0].updated_by ? String(rows[0].updated_by) : null,
              };
            }
          }
        }
      } catch (err) {
        console.error("Pitch deck load saved state error:", err);
      }

      res.json({
        snapshot,
        deck: {
          title: savedDeck?.title || `${snapshot.storeName} — Loyiha Taqdimoti`,
          slides: savedDeck?.slides || [],
          updatedAt: savedDeck?.updatedAt || null,
          updatedBy: savedDeck?.updatedBy || null,
          isCustomSaved: Boolean(savedDeck),
        },
      });
    } catch (error) {
      console.error("Admin pitch deck fetch error:", error);
      res.status(500).json({ error: "Taqdimot ma'lumotlarini yuklab bo'lmadi." });
    }
  });

  router.put("/pitch-deck", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      await ensurePitchDeckTable();

      const title = clampStr(req.body?.title, 140, "SweetMarket — Loyiha Taqdimoti");
      const slides = sanitizeSlidesPayload(req.body?.slides);
      if (!slides) {
        return res.status(400).json({ error: "Slaydlar ro'yxati noto'g'ri (1 dan 30 tagacha)." });
      }

      const updatedBy =
        req.auth?.telegramId || String(req.auth?.userId || "admin");

      const sqlClient = getSqlClient();
      if (!sqlClient) {
        return res.status(503).json({ error: "SQL ulanishi mavjud emas." });
      }

      const jsonPayload = JSON.stringify(slides);
      const rows = await sqlClient`
        INSERT INTO admin_pitch_decks (id, title, slides_json, updated_by, updated_at)
        VALUES ('default', ${title}, ${jsonPayload}::jsonb, ${updatedBy}, NOW())
        ON CONFLICT (id)
        DO UPDATE SET
          title = EXCLUDED.title,
          slides_json = EXCLUDED.slides_json,
          updated_by = EXCLUDED.updated_by,
          updated_at = NOW()
        RETURNING updated_at
      `;

      res.json({
        ok: true,
        title,
        slidesCount: slides.length,
        updatedAt: rows[0]?.updated_at ? new Date(rows[0].updated_at).toISOString() : new Date().toISOString(),
        updatedBy,
      });
    } catch (error) {
      console.error("Admin pitch deck save error:", error);
      res.status(500).json({ error: "Taqdimotni saqlab bo'lmadi." });
    }
  });

  router.delete("/pitch-deck", async (_req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      await ensurePitchDeckTable();
      const sqlClient = getSqlClient();
      if (sqlClient) {
        await sqlClient`DELETE FROM admin_pitch_decks WHERE id = 'default'`;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error("Admin pitch deck reset error:", error);
      res.status(500).json({ error: "Taqdimotni tiklab bo'lmadi." });
    }
  });
}
