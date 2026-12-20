import crypto from "crypto";
import { Router, type NextFunction, type Response } from "express";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import QRCode from "qrcode";
import {
  ensureDatabaseReady,
  ensureTeamSchema,
  getCanonicalAdminCredential,
  getCanonicalStoreSettings,
  getDb,
  isDatabaseConfigured,
} from "../db/index.ts";
import {
  aiCakes,
  auditLogs,
  mediaFiles,
  orders,
  partnerApplications,
  products,
  promoCodes,
  restaurants,
  supportThreads,
  teamAnnouncements,
  teamAuthSessions,
  teamCompanyProfile,
  teamGoals,
  teamInquiries,
  teamJournalEntries,
  teamMemberBoxes,
  teamMembers,
  teamPlans,
  teamTariffs,
  teamTasks,
  users,
} from "../db/schema.ts";
import {
  ADMIN_COOKIE_NAME,
  AuthenticatedRequest,
  clearSessionCookie,
  createSessionToken,
  getAllValidAuthPayloads,
  getEnvAdminTelegramIds,
  hashPassword,
  isEnvAdminTelegramId,
  parseCookies,
  setSessionCookie,
  TEAM_COOKIE_NAME,
  timingSafeStringMatch,
  USER_COOKIE_NAME,
  verifyCookieOrigin,
  verifyPassword,
  verifySessionToken,
} from "../lib/auth.ts";
import { createRateLimiter, setNoStoreHeaders } from "../lib/security.ts";
import {
  clearAuthAttemptCounter,
  enforceAuthIpLockdown,
  recordFailedAuthAttempt,
} from "../lib/intrusionDefense.ts";
import { buildTotpUri, generateTotpSecret, verifyTotpToken } from "../lib/totp.ts";
import {
  escapeTelegramHtml,
  getTelegramBotToken,
  getTelegramBotUsername,
  isTelegramConfigured,
  resolvePublicHttpsOrigin,
  sendTelegramMessage,
} from "../lib/telegram.ts";
import { isTolovGoConfiguredAsync } from "../lib/tolovgo.ts";
import { isBlobConfigured, isValidBinarySignature, uploadImageToBlob } from "../lib/blob.ts";

type TeamRole = "owner" | "strategist" | "manager" | "viewer";
type TeamOtpMethod = "telegram" | "totp" | "both";

interface TeamActor {
  kind: "admin" | "member";
  memberId: number | null;
  username: string;
  displayName: string;
  title: string;
  department: string;
  role: TeamRole;
  telegramId: string | null;
  telegramUsername: string | null;
  isMasterAdmin: boolean;
  otpEnabled?: boolean;
  otpMethod?: TeamOtpMethod;
  hasTotpConfigured?: boolean;
  hasTelegramLinked?: boolean;
}

interface TeamRequest extends AuthenticatedRequest {
  teamActor?: TeamActor;
}

const VALID_TEAM_ROLES = new Set<TeamRole>(["owner", "strategist", "manager", "viewer"]);
const VALID_GOAL_STATUSES = new Set(["planned", "on_track", "at_risk", "completed", "paused"]);
const VALID_TASK_STATUSES = new Set(["todo", "in_progress", "review", "done"]);
const VALID_PLAN_STATUSES = new Set(["planned", "active", "completed", "on_hold"]);
const VALID_PRIORITIES = new Set(["low", "medium", "high", "critical"]);

function sanitizeUsername(raw: unknown): string {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9._-]/g, "")
    .slice(0, 48);
}

function sanitizeTelegramUsername(raw: unknown): string | null {
  const cleaned = String(raw || "")
    .trim()
    .replace(/^@+/, "")
    .replace(/[^a-zA-Z0-9_]/g, "")
    .slice(0, 64);
  return cleaned || null;
}

function sanitizeTelegramId(raw: unknown): string | null {
  const cleaned = String(raw || "").trim().replace(/[^\d]/g, "");
  return /^\d{5,20}$/.test(cleaned) ? cleaned : null;
}

function validateStrongTeamPassword(pw: string): string | null {
  if (!pw || pw.length < 8 || pw.length > 128) {
    return "Parol kamida 8 ta belgidan iborat bo'lishi kerak.";
  }
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) {
    return "Parolda kamida 1 ta harf va 1 ta raqam qatnashishi shart.";
  }
  return null;
}

function maskTelegramId(tgId: string): string {
  const clean = String(tgId || "").trim();
  if (clean.length <= 4) return "****";
  return `${clean.slice(0, 2)}****${clean.slice(-2)}`;
}

function safeVerifyTeamTotp(secret: string | null | undefined, token: string): boolean {
  if (!secret || !/^\d{6}$/.test(token)) return false;
  try {
    return verifyTotpToken({ secret, token, windowSteps: 2 });
  } catch {
    return false;
  }
}

function normalizeTeamOtpMethod(raw: unknown): TeamOtpMethod {
  return raw === "totp" || raw === "both" ? raw : "telegram";
}

const DEFAULT_COMPANY_PROFILE = {
  id: 1,
  companyName: "Wentric",
  tagline: "Raqamli tijorat va texnologik ekotizim bosh kompaniyasi",
  domain: "wentric.uz",
  description:
    "Wentric — zamonaviy raqamli xizmatlar, marketplace va texnologik mahsulotlarni birlashtiruvchi bosh kompaniya. SweetMarket ushbu ekotizimning asosiy bo'linmasi hisoblanadi.",
  legalEntity: null as string | null,
  logoUrl: "/assets/wentric-logo.jpg",
  subsidiaryName: "SweetMarket",
  subsidiaryDomain: "sweetmarket.uz",
  subsidiaryLogoUrl: "/assets/aistudio/sweetmarket_icon_trimmed.png",
  headquarters: "Toshkent, O'zbekiston",
  foundedYear: "2026",
  instagramUrl: null as string | null,
  telegramUrl: null as string | null,
  linkedinUrl: null as string | null,
  youtubeUrl: null as string | null,
  contactEmail: null as string | null,
  contactPhone: null as string | null,
  contactAddress: null as string | null,
  workingHours: null as string | null,
  updatedBy: null as string | null,
  updatedAt: null as Date | string | null,
};

const SAFE_RASTER_DATA_URI_RE =
  /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const ALLOWED_LOGO_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
]);

function sanitizeAssetUrl(raw: unknown, fallback: string): string {
  const s = String(raw || "").trim();
  if (!s) return fallback;
  if (s.startsWith("/assets/") || s.startsWith("/")) {
    return s.startsWith("//") ? fallback : s.slice(0, 400);
  }
  if (s.length <= 700_000 && SAFE_RASTER_DATA_URI_RE.test(s)) {
    return s;
  }
  try {
    const parsed = new URL(s);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString().slice(0, 500);
    }
  } catch {
    return fallback;
  }
  return fallback;
}

function sanitizeDomain(raw: unknown, fallback: string): string {
  const s = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/[^a-z0-9.-]/g, "")
    .slice(0, 120);
  return s || fallback;
}

async function getCompanyProfile(dbReady: boolean) {
  if (!dbReady) return DEFAULT_COMPANY_PROFILE;
  try {
    await ensureTeamSchema();
    const rows = await getDb()
      .select()
      .from(teamCompanyProfile)
      .where(eq(teamCompanyProfile.id, 1))
      .limit(1);
    if (!rows[0]) return DEFAULT_COMPANY_PROFILE;
    return {
      ...DEFAULT_COMPANY_PROFILE,
      ...rows[0],
      logoUrl: sanitizeAssetUrl(rows[0].logoUrl, DEFAULT_COMPANY_PROFILE.logoUrl),
      subsidiaryLogoUrl: sanitizeAssetUrl(
        rows[0].subsidiaryLogoUrl,
        DEFAULT_COMPANY_PROFILE.subsidiaryLogoUrl
      ),
    };
  } catch {
    return DEFAULT_COMPANY_PROFILE;
  }
}

function sanitizeTeamMember(m: typeof teamMembers.$inferSelect) {
  return {
    id: m.id,
    username: m.username,
    displayName: m.displayName,
    title: m.title,
    department: m.department,
    role: m.role as TeamRole,
    avatarUrl: m.avatarUrl || null,
    bio: m.bio || null,
    journalTitle: m.journalTitle || null,
    statusNote: m.statusNote || null,
    founderQuote: m.founderQuote || null,
    websiteUrl: m.websiteUrl || null,
    instagramUrl: m.instagramUrl || null,
    linkedinUrl: m.linkedinUrl || null,
    youtubeUrl: m.youtubeUrl || null,
    contactEmail: m.contactEmail || null,
    contactPhone: m.contactPhone || null,
    isPublicProfile: m.isPublicProfile !== false,
    telegramId: m.telegramId,
    telegramUsername: m.telegramUsername,
    pendingTelegramUsername: m.pendingTelegramUsername,
    telegramLinked: Boolean(m.telegramId),
    hasPassword: Boolean(m.passwordHash),
    hasPendingLinkCode: Boolean(
      m.telegramLinkCode &&
        m.telegramLinkExpiresAt &&
        new Date(m.telegramLinkExpiresAt).getTime() > Date.now()
    ),
    telegramLinkExpiresAt: m.telegramLinkExpiresAt,
    otpEnabled: Boolean(m.otpEnabled),
    otpMethod: normalizeTeamOtpMethod(m.otpMethod),
    hasTotpConfigured: Boolean(m.totpSecret),
    isActive: m.isActive,
    lastLoginAt: m.lastLoginAt,
    createdAt: m.createdAt,
    updatedAt: m.updatedAt,
  };
}

function sanitizeWebsiteUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!s || s.length > 300) return null;
  if (/^https?:\/\//i.test(s)) {
    try {
      const parsed = new URL(s);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.toString().slice(0, 300);
      }
      return null;
    } catch {
      return null;
    }
  }
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(s)) return `https://${s}`.slice(0, 300);
  return null;
}

function sanitizeSocialUrl(raw: unknown, platform: "instagram" | "telegram" | "linkedin" | "youtube"): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!s || s.length > 300) return null;
  if (/^https?:\/\//i.test(s)) {
    return sanitizeWebsiteUrl(s);
  }
  const handle = s.replace(/^@+/, "").replace(/[^a-zA-Z0-9._\-/]/g, "").slice(0, 120);
  if (!handle) return null;
  if (platform === "instagram") return `https://instagram.com/${handle.replace(/^\/+/, "")}`;
  if (platform === "telegram") return `https://t.me/${handle.replace(/^\/+/, "")}`;
  if (platform === "linkedin") return `https://linkedin.com/in/${handle.replace(/^\/+/, "")}`;
  return `https://youtube.com/@${handle.replace(/^\/+/, "")}`;
}

function sanitizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().toLowerCase().slice(0, 140);
  if (!s) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : null;
}

function sanitizePhone(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().replace(/[^\d+\s()-]/g, "").slice(0, 40);
  return s.replace(/\D/g, "").length >= 7 ? s : null;
}

function sanitizePublicMember(m: typeof teamMembers.$inferSelect, entryCount = 0) {
  return {
    id: m.id,
    username: m.username,
    displayName: m.displayName,
    title: m.title,
    department: m.department,
    role: m.role as TeamRole,
    avatarUrl: m.avatarUrl || null,
    bio: m.bio || null,
    journalTitle: m.journalTitle || null,
    statusNote: m.statusNote || null,
    founderQuote: m.founderQuote || null,
    websiteUrl: m.websiteUrl || null,
    instagramUrl: m.instagramUrl || null,
    linkedinUrl: m.linkedinUrl || null,
    youtubeUrl: m.youtubeUrl || null,
    contactEmail: m.contactEmail || null,
    contactPhone: m.contactPhone || null,
    telegramUsername: m.telegramUsername || null,
    entryCount,
  };
}

function parseTeamSessionMemberId(role: string): number | null {
  const match = /^team:(\d+):(owner|strategist|manager|viewer)$/.exec(role || "");
  return match ? Number(match[1]) : null;
}

function buildTeamRoleClaim(memberId: number, role: TeamRole): string {
  return `team:${memberId}:${role}`;
}

async function resolveTeamActorFromRequest(
  req: TeamRequest
): Promise<TeamActor | null> {
  const validPayloads = getAllValidAuthPayloads(req);
  const cookies = parseCookies(req);

  // Check dedicated team cookie first, then bearer, then admin cookie, then user cookie
  const candidates = [
    ...(cookies[TEAM_COOKIE_NAME]
      ? [{ token: cookies[TEAM_COOKIE_NAME], source: "cookie" as const }]
      : []),
    ...validPayloads
      .filter((v) => v.source === "bearer")
      .map((v) => ({ payload: v.payload, source: "bearer" as const })),
    ...validPayloads
      .filter((v) => v.cookieName === ADMIN_COOKIE_NAME)
      .map((v) => ({ payload: v.payload, source: "cookie" as const })),
    ...validPayloads
      .filter((v) => v.cookieName === USER_COOKIE_NAME)
      .map((v) => ({ payload: v.payload, source: "cookie" as const })),
  ];

  const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady().catch(() => false) : false;
  const db = dbReady ? getDb() : null;
  if (db) {
    await ensureTeamSchema().catch(() => {});
  }

  for (const item of candidates) {
    const p = "payload" in item ? item.payload : verifySessionToken(item.token);
    if (!p) continue;

    // 1. Dedicated SweetTeam member session
    const teamMemberId = parseTeamSessionMemberId(p.role);
    if (teamMemberId && db) {
      const rows = await db
        .select()
        .from(teamMembers)
        .where(eq(teamMembers.id, teamMemberId))
        .limit(1);
      const m = rows[0];
      if (m && m.isActive) {
        return {
          kind: "member",
          memberId: m.id,
          username: m.username,
          displayName: m.displayName,
          title: m.title,
          department: m.department,
          role: (VALID_TEAM_ROLES.has(m.role as TeamRole) ? m.role : "viewer") as TeamRole,
          telegramId: m.telegramId,
          telegramUsername: m.telegramUsername,
          isMasterAdmin: m.role === "owner",
          otpEnabled: Boolean(m.otpEnabled),
          otpMethod: normalizeTeamOtpMethod(m.otpMethod),
          hasTotpConfigured: Boolean(m.totpSecret),
          hasTelegramLinked: Boolean(m.telegramId),
        };
      }
      continue;
    }

    // 2. Verified Admin / Master Admin session
    if (
      p.isMasterAdmin ||
      p.role === "admin" ||
      p.role === "manager" ||
      isEnvAdminTelegramId(p.telegramId)
    ) {
      let displayName = p.isMasterAdmin ? "Master Admin" : "Administrator";
      let tgUsername: string | null = null;
      if (db && p.userId > 0) {
        const uRows = await db
          .select({
            id: users.id,
            firstName: users.firstName,
            lastName: users.lastName,
            telegramUsername: users.telegramUsername,
            role: users.role,
            isBlocked: users.isBlocked,
            isMasterAdmin: users.isMasterAdmin,
            telegramId: users.telegramId,
          })
          .from(users)
          .where(eq(users.id, p.userId))
          .limit(1);
        const u = uRows[0];
        if (!u || u.isBlocked) continue;
        const envAdmin = isEnvAdminTelegramId(u.telegramId);
        if (!envAdmin && u.role !== "admin" && u.role !== "manager") continue;
        displayName = [u.firstName, u.lastName].filter(Boolean).join(" ").trim() || displayName;
        tgUsername = u.telegramUsername || null;
      }

      return {
        kind: "admin",
        memberId: null,
        username: tgUsername || (p.telegramId ? `admin_${p.telegramId}` : "master_admin"),
        displayName,
        title: p.isMasterAdmin || isEnvAdminTelegramId(p.telegramId) ? "Founder / Master Admin" : "Admin",
        department: "Boshqaruv",
        role: "owner",
        telegramId: p.telegramId || null,
        telegramUsername: tgUsername,
        isMasterAdmin: Boolean(p.isMasterAdmin || isEnvAdminTelegramId(p.telegramId)),
        otpEnabled: true,
        otpMethod: "totp",
        hasTotpConfigured: true,
        hasTelegramLinked: Boolean(p.telegramId),
      };
    }
  }

  return null;
}

async function logTeamAudit(
  actor: TeamActor,
  action: string,
  entityType: string,
  entityId?: string | number | null,
  details?: string
) {
  try {
    const db = getDb();
    await db.insert(auditLogs).values({
      actor: `SweetTeam:${actor.username}`,
      action,
      entityType,
      entityId: entityId != null ? String(entityId) : null,
      details: details || null,
    });
  } catch {
    // Non-blocking audit log
  }
}

export function createTeamRouter() {
  const router = Router();

  const teamLoginLimiter = createRateLimiter({
    name: "team_login",
    windowMs: 10 * 60 * 1000,
    maxRequests: 20,
    message: "Juda ko'p kirish urinishi. 10 daqiqadan so'ng qayta urinib ko'ring.",
  });

  const requireTeamAccess = async (req: TeamRequest, res: Response, next: NextFunction) => {
    try {
      const method = req.method.toUpperCase();
      if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
        const hasBearer = Boolean((req.get("authorization") || "").toLowerCase().startsWith("bearer "));
        if (!hasBearer && !verifyCookieOrigin(req)) {
          return res.status(403).json({ error: "So'rov manbasi (Origin) tasdiqlanmadi." });
        }
      }
      const actor = await resolveTeamActorFromRequest(req);
      if (!actor) {
        return res.status(401).json({ error: "SweetTeam Group Inc. paneliga kirish talab qilinadi." });
      }
      req.teamActor = actor;
      next();
    } catch (err) {
      console.error("requireTeamAccess error:", err);
      return res.status(503).json({ error: "Sessiyani tekshirib bo'lmadi." });
    }
  };

  const requireTeamWriter = (req: TeamRequest, res: Response, next: NextFunction) => {
    if (!req.teamActor || req.teamActor.role === "viewer") {
      return res.status(403).json({
        error: "Sizning rolingiz faqat ko'rish (preview) rejimida. O'zgartirish uchun ruxsat yo'q.",
      });
    }
    next();
  };

  const requireTeamOwner = (req: TeamRequest, res: Response, next: NextFunction) => {
    if (!req.teamActor || req.teamActor.role !== "owner") {
      return res.status(403).json({
        error: "Bu amal faqat SweetTeam rahbari (Owner / Master Admin) uchun.",
      });
    }
    next();
  };

  // ============================================================
  // AUTH & STATUS
  // ============================================================
  router.get("/auth/status", async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady().catch(() => false) : false;
      const actor = await resolveTeamActorFromRequest(req);
      let memberCount = 0;
      if (dbReady) {
        await ensureTeamSchema();
        const cntRes = await getDb()
          .select({ cnt: sql<number>`count(*)::int` })
          .from(teamMembers);
        memberCount = Number(cntRes[0]?.cnt || 0);
      }

      const company = await getCompanyProfile(dbReady);

      res.json({
        dbConnected: dbReady,
        authenticated: Boolean(actor),
        actor,
        memberCount,
        company,
        telegramConfigured: isTelegramConfigured(),
        botUsername: getTelegramBotUsername() || null,
        envAdminConfigured: getEnvAdminTelegramIds().length > 0,
        envPasscodeActive: Boolean((process.env.ADMIN_PASSCODE || "").trim()),
      });
    } catch (err) {
      console.error("team auth status error:", err);
      res.status(500).json({ error: "SweetTeam holatini tekshirib bo'lmadi." });
    }
  });

  const teamOtpSendLimiter = createRateLimiter({
    name: "team_otp_send",
    windowMs: 10 * 60 * 1000,
    maxRequests: 6,
    message: "Juda ko'p OTP so'rovi. 10 daqiqadan so'ng qayta urinib ko'ring.",
  });

  async function issueTeamTelegramOtp(
    db: ReturnType<typeof getDb>,
    member: typeof teamMembers.$inferSelect,
    purpose: "login_otp" | "password_recovery"
  ): Promise<{ sent: boolean; maskedRecipient: string | null; expiresInSeconds: number }> {
    const ttlSeconds = purpose === "password_recovery" ? 600 : 300;
    if (!member.telegramId || !isTelegramConfigured()) {
      return { sent: false, maskedRecipient: null, expiresInSeconds: ttlSeconds };
    }
    const otpCode = String(crypto.randomInt(100000, 1000000));
    await db
      .update(teamMembers)
      .set({
        otpCodeHash: hashPassword(otpCode),
        otpExpiresAt: new Date(Date.now() + ttlSeconds * 1000),
        otpPurpose: purpose,
        otpAttempts: 0,
        updatedAt: new Date(),
      })
      .where(eq(teamMembers.id, member.id));

    const msg =
      purpose === "password_recovery"
        ? `🔑 <b>SweetTeam — Parolni Tiklash Kodi</b>\n\n👤 <b>Hisob:</b> @${escapeTelegramHtml(member.username)}\n🔐 <b>Tasdiqlash kodi:</b> <code>${otpCode}</code>\n\nKod 10 daqiqa amal qiladi.`
        : `🔐 <b>SweetTeam — Kirish OTP Kodi</b>\n\n👤 <b>Hisob:</b> @${escapeTelegramHtml(member.username)}\n🔢 <b>Tasdiqlash kodi:</b> <code>${otpCode}</code>\n\nKod 5 daqiqa amal qiladi.`;

    const sent = await sendTelegramMessage(member.telegramId, msg);
    return {
      sent: Boolean(sent),
      maskedRecipient: maskTelegramId(member.telegramId),
      expiresInSeconds: ttlSeconds,
    };
  }

  function buildTeamMemberActorPayload(m: typeof teamMembers.$inferSelect): TeamActor {
    const role = (VALID_TEAM_ROLES.has(m.role as TeamRole) ? m.role : "viewer") as TeamRole;
    return {
      kind: "member",
      memberId: m.id,
      username: m.username,
      displayName: m.displayName,
      title: m.title,
      department: m.department,
      role,
      telegramId: m.telegramId,
      telegramUsername: m.telegramUsername,
      isMasterAdmin: role === "owner",
      otpEnabled: Boolean(m.otpEnabled),
      otpMethod: normalizeTeamOtpMethod(m.otpMethod),
      hasTotpConfigured: Boolean(m.totpSecret),
      hasTelegramLinked: Boolean(m.telegramId),
    };
  }

  router.post("/auth/login", teamLoginLimiter, enforceAuthIpLockdown("team_login"), async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const usernameRaw = sanitizeUsername(req.body?.username);
      const password = typeof req.body?.password === "string" ? req.body.password.trim() : "";
      const inlineTotpCode =
        typeof req.body?.totpCode === "string" ? req.body.totpCode.replace(/\s+/g, "").trim() : "";
      if (!password) {
        return res.status(400).json({ error: "Parol yoki Admin kodini kiriting." });
      }

      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady().catch(() => false) : false;
      if (dbReady) {
        await ensureTeamSchema();
      }
      const db = dbReady ? getDb() : null;

      // 1. Check SweetTeam member account login first
      if (db && usernameRaw) {
        const rows = await db
          .select()
          .from(teamMembers)
          .where(eq(teamMembers.username, usernameRaw))
          .limit(1);
        const m = rows[0];
        if (m) {
          if (!m.isActive) {
            return res.status(403).json({ error: "Bu SweetTeam hisobi vaqtincha faolsizlantirilgan." });
          }
          if (m.lockedUntil && new Date(m.lockedUntil) > new Date()) {
            return res.status(429).json({
              error: "Xavfsizlik himoyasi: ko'p xato urinish sababli hisob vaqtincha bloklangan (15 daqiqa).",
              securityLockdown: true,
            });
          }
          if (!m.passwordHash || !verifyPassword(password, m.passwordHash)) {
            const nextFails = (m.failedLoginAttempts || 0) + 1;
            const lockAcc = nextFails >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null;
            await db
              .update(teamMembers)
              .set({
                failedLoginAttempts: nextFails >= 5 ? 0 : nextFails,
                lockedUntil: lockAcc,
                updatedAt: new Date(),
              })
              .where(eq(teamMembers.id, m.id));

            const strike = await recordFailedAuthAttempt(req, {
              targetSurface: "team_login",
              targetEndpoint: "/api/team/auth/login",
              attemptedIdentifier: usernameRaw,
              reason: "SweetTeam hisobi paroli noto'g'ri kiritildi",
            });
            if (strike.locked || lockAcc) {
              return res.status(429).json({
                error: "Xavfsizlik himoyasi: 5 marta xato urinish sababli kirish 15 daqiqaga bloklandi!",
                securityLockdown: true,
                incident: strike.incident,
              });
            }
            return res.status(401).json({
              error: `Login yoki parol noto'g'ri. (${Math.min(5 - nextFails, strike.remainingAttempts)} ta urinish qoldi)`,
              remainingAttempts: Math.min(5 - nextFails, strike.remainingAttempts),
            });
          }

          // Enforce 2FA / Login OTP if enabled on member account
          if (m.otpEnabled) {
            const method = normalizeTeamOtpMethod(m.otpMethod);
            const totpReady = Boolean(m.totpSecret);
            const canUseTotp = totpReady && (method === "totp" || method === "both");
            let inlineVerified = false;

            if (inlineTotpCode && canUseTotp) {
              if (safeVerifyTeamTotp(m.totpSecret, inlineTotpCode)) {
                inlineVerified = true;
              } else {
                const strike = await recordFailedAuthAttempt(req, {
                  targetSurface: "team_otp",
                  targetEndpoint: "/api/team/auth/login",
                  attemptedIdentifier: m.username,
                  reason: "SweetTeam inline 2FA TOTP kodi noto'g'ri",
                });
                if (strike.locked) {
                  return res.status(429).json({
                    error: "Xavfsizlik himoyasi: IP bloklandi.",
                    securityLockdown: true,
                    incident: strike.incident,
                  });
                }
                return res.status(401).json({ error: "2FA (Authenticator) kodi noto'g'ri." });
              }
            }

            if (!inlineVerified) {
              let telegramSent = false;
              let maskedRecipient: string | null = null;
              let telegramError: string | null = null;

              if (method === "telegram" || method === "both") {
                if (m.telegramId && isTelegramConfigured()) {
                  const sentRes = await issueTeamTelegramOtp(db, m, "login_otp");
                  telegramSent = sentRes.sent;
                  maskedRecipient = sentRes.maskedRecipient;
                  if (!telegramSent) {
                    telegramError = "Telegram botga OTP kod yuborib bo'lmadi.";
                  }
                } else {
                  telegramError = "Telegram hisobi ulanmagan yoki bot sozlanmagan.";
                }
              }

              // Fail closed: never bypass enabled OTP
              if (!canUseTotp && !telegramSent) {
                return res.status(503).json({
                  error:
                    telegramError ||
                    "OTP himoyasi yoqilgan, lekin tasdiqlash kanalini yuborib bo'lmadi. Rahbar yoki Master Adminga murojaat qiling.",
                });
              }

              const role = (VALID_TEAM_ROLES.has(m.role as TeamRole) ? m.role : "viewer") as TeamRole;
              const challengeToken = createSessionToken(
                {
                  userId: m.id,
                  telegramId: m.telegramId || null,
                  role: "team_otp_pending",
                  isMasterAdmin: role === "owner",
                },
                300
              );

              return res.json({
                requiresOtp: true,
                challengeToken,
                otpMethod: method,
                totpAvailable: canUseTotp,
                telegramSent,
                telegramError,
                maskedRecipient,
              });
            }
          }

          await db
            .update(teamMembers)
            .set({
              failedLoginAttempts: 0,
              lockedUntil: null,
              lastLoginAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(teamMembers.id, m.id));

          clearAuthAttemptCounter(req, "team_login");

          const role = (VALID_TEAM_ROLES.has(m.role as TeamRole) ? m.role : "viewer") as TeamRole;
          const token = createSessionToken(
            {
              userId: 0,
              telegramId: m.telegramId || null,
              role: buildTeamRoleClaim(m.id, role),
              isMasterAdmin: role === "owner",
            },
            60 * 60 * 24 * 14
          );
          setSessionCookie(res, TEAM_COOKIE_NAME, token, 60 * 60 * 24 * 14, req);
          return res.json({
            token,
            actor: buildTeamMemberActorPayload(m),
          });
        }
      }

      // 2. Fallback: Master Admin passcode login (requires matching ADMIN_TELEGRAM_ID if configured & respects Admin 2FA OTP)
      const envPasscode = (process.env.ADMIN_PASSCODE || "").trim();
      if (envPasscode && timingSafeStringMatch(password, envPasscode)) {
        const tgIdInput = sanitizeTelegramId(req.body?.username);
        const envAdminIds = getEnvAdminTelegramIds();
        if (envAdminIds.length > 0 && (!tgIdInput || !isEnvAdminTelegramId(tgIdInput))) {
          const strike = await recordFailedAuthAttempt(req, {
            targetSurface: "team_login",
            targetEndpoint: "/api/team/auth/login",
            attemptedIdentifier: tgIdInput || usernameRaw || "admin_passcode",
            reason: "Master Admin Telegram ID tasdiqlanmadi (SweetTeam)",
          });
          if (strike.locked) {
            return res.status(429).json({
              error: "Xavfsizlik himoyasi: 5 marta xato urinish sababli IP bloklandi!",
              securityLockdown: true,
              incident: strike.incident,
            });
          }
          return res.status(401).json({
            error: `Master Admin Telegram ID mos kelmadi. (${strike.remainingAttempts} ta urinish qoldi)`,
            remainingAttempts: strike.remainingAttempts,
          });
        }

        const canonicalCred = db ? await getCanonicalAdminCredential(db) : null;
        if (canonicalCred && (canonicalCred.loginOtpEnabled || canonicalCred.isTotpEnabled)) {
          return res.status(403).json({
            error:
              "Master Admin hisobida 2FA OTP himoyasi yoqilgan. Iltimos, /admin panel orqali OTP bilan kiring (shundan so'ng SweetTeam avtomatik ochiladi).",
          });
        }

        clearAuthAttemptCounter(req, "team_login");
        const effectiveTgId =
          tgIdInput && isEnvAdminTelegramId(tgIdInput) ? tgIdInput : envAdminIds[0] || null;
        const token = createSessionToken(
          {
            userId: 0,
            telegramId: effectiveTgId,
            role: "admin",
            isMasterAdmin: true,
          },
          60 * 60 * 24 * 14
        );
        setSessionCookie(res, TEAM_COOKIE_NAME, token, 60 * 60 * 24 * 14, req);
        setSessionCookie(res, ADMIN_COOKIE_NAME, token, 60 * 60 * 24 * 14, req);
        return res.json({
          token,
          actor: {
            kind: "admin",
            memberId: null,
            username: "master_admin",
            displayName: "Master Admin",
            title: "Founder / Master Admin",
            department: "Boshqaruv",
            role: "owner",
            telegramId: effectiveTgId,
            telegramUsername: null,
            isMasterAdmin: true,
            otpEnabled: true,
            otpMethod: "totp",
            hasTotpConfigured: true,
            hasTelegramLinked: Boolean(effectiveTgId),
          },
        });
      }

      const strike = await recordFailedAuthAttempt(req, {
        targetSurface: "team_login",
        targetEndpoint: "/api/team/auth/login",
        attemptedIdentifier: usernameRaw || "unknown",
        reason: "SweetTeam login yoki parol noto'g'ri",
      });
      if (strike.locked) {
        return res.status(429).json({
          error: "Xavfsizlik himoyasi: 5 marta xato urinish sababli IP bloklandi!",
          securityLockdown: true,
          incident: strike.incident,
        });
      }
      return res.status(401).json({
        error: `Login yoki parol noto'g'ri. (${strike.remainingAttempts} ta urinish qoldi)`,
        remainingAttempts: strike.remainingAttempts,
      });
    } catch (err) {
      console.error("team login error:", err);
      res.status(500).json({ error: "Tizimga kirishda xatolik yuz berdi." });
    }
  });

  // Step 2: Verify SweetTeam Login OTP (Telegram Bot OTP or Authenticator TOTP)
  router.post(
    "/auth/login/verify-otp",
    teamLoginLimiter,
    enforceAuthIpLockdown("team_otp"),
    async (req: TeamRequest, res) => {
      setNoStoreHeaders(res);
      try {
        const challengeToken =
          typeof req.body?.challengeToken === "string" ? req.body.challengeToken.trim() : "";
        const code =
          typeof req.body?.code === "string" ? req.body.code.replace(/\s+/g, "").trim() : "";

        const pending = challengeToken ? verifySessionToken(challengeToken) : null;
        if (!pending || pending.role !== "team_otp_pending" || !pending.userId) {
          return res.status(401).json({
            error: "Kirish sessiyasi muddati tugagan. Qaytadan login qiling.",
          });
        }
        if (!/^\d{6}$/.test(code)) {
          return res.status(400).json({ error: "6 xonali OTP kodini kiriting." });
        }

        const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady().catch(() => false) : false;
        if (!dbReady) {
          return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
        }
        await ensureTeamSchema();
        const db = getDb();

        const rows = await db
          .select()
          .from(teamMembers)
          .where(eq(teamMembers.id, pending.userId))
          .limit(1);
        const m = rows[0];
        if (!m || !m.isActive) {
          return res.status(403).json({ error: "SweetTeam hisobi faol emas." });
        }
        if (m.lockedUntil && new Date(m.lockedUntil) > new Date()) {
          return res.status(429).json({
            error: "Hisob vaqtincha bloklangan (15 daqiqa).",
            securityLockdown: true,
          });
        }

        const method = normalizeTeamOtpMethod(m.otpMethod);
        let verifiedVia: "totp" | "telegram_otp" | null = null;
        if (m.totpSecret && (method === "totp" || method === "both")) {
          if (safeVerifyTeamTotp(m.totpSecret, code)) {
            verifiedVia = "totp";
          }
        }

        if (
          !verifiedVia &&
          (method === "telegram" || method === "both") &&
          m.otpCodeHash &&
          m.otpPurpose === "login_otp" &&
          m.otpExpiresAt &&
          new Date(m.otpExpiresAt) > new Date() &&
          (m.otpAttempts || 0) < 5
        ) {
          if (verifyPassword(code, m.otpCodeHash)) {
            verifiedVia = "telegram_otp";
          } else {
            const nextAttempts = (m.otpAttempts || 0) + 1;
            await db
              .update(teamMembers)
              .set(
                nextAttempts >= 5
                  ? {
                      otpCodeHash: null,
                      otpExpiresAt: null,
                      otpPurpose: null,
                      otpAttempts: 0,
                      updatedAt: new Date(),
                    }
                  : { otpAttempts: nextAttempts, updatedAt: new Date() }
              )
              .where(eq(teamMembers.id, m.id));
          }
        }

        if (!verifiedVia) {
          const strike = await recordFailedAuthAttempt(req, {
            targetSurface: "team_otp",
            targetEndpoint: "/api/team/auth/login/verify-otp",
            attemptedIdentifier: m.username,
            reason: "SweetTeam kirish OTP kodi noto'g'ri kiritildi",
          });
          if (strike.locked) {
            return res.status(429).json({
              error: "Xavfsizlik himoyasi: 5 marta xato OTP kiritilgani uchun IP bloklandi!",
              securityLockdown: true,
              incident: strike.incident,
            });
          }
          return res.status(401).json({
            error: `OTP kodi noto'g'ri yoki muddati o'tgan. (${strike.remainingAttempts} ta urinish qoldi)`,
            remainingAttempts: strike.remainingAttempts,
          });
        }

        await db
          .update(teamMembers)
          .set({
            otpCodeHash: null,
            otpExpiresAt: null,
            otpPurpose: null,
            otpAttempts: 0,
            failedLoginAttempts: 0,
            lockedUntil: null,
            lastLoginAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(teamMembers.id, m.id));

        clearAuthAttemptCounter(req, "team_otp");
        clearAuthAttemptCounter(req, "team_login");

        const role = (VALID_TEAM_ROLES.has(m.role as TeamRole) ? m.role : "viewer") as TeamRole;
        const token = createSessionToken(
          {
            userId: 0,
            telegramId: m.telegramId || null,
            role: buildTeamRoleClaim(m.id, role),
            isMasterAdmin: role === "owner",
          },
          60 * 60 * 24 * 14
        );
        setSessionCookie(res, TEAM_COOKIE_NAME, token, 60 * 60 * 24 * 14, req);

        return res.json({
          token,
          actor: buildTeamMemberActorPayload(m),
          verifiedVia,
        });
      } catch (err) {
        console.error("team verify-otp error:", err);
        res.status(500).json({ error: "OTP tasdiqlashda xatolik yuz berdi." });
      }
    }
  );

  // Resend Telegram Login OTP for active 2-step Team login challenge
  router.post(
    "/auth/login/resend-otp",
    teamOtpSendLimiter,
    enforceAuthIpLockdown("team_otp"),
    async (req: TeamRequest, res) => {
      setNoStoreHeaders(res);
      try {
        const challengeToken =
          typeof req.body?.challengeToken === "string" ? req.body.challengeToken.trim() : "";
        const pending = challengeToken ? verifySessionToken(challengeToken) : null;
        if (!pending || pending.role !== "team_otp_pending" || !pending.userId) {
          return res.status(401).json({
            error: "Kirish sessiyasi muddati tugagan. Qayta urinib ko'ring.",
          });
        }
        const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady().catch(() => false) : false;
        if (!dbReady) {
          return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
        }
        await ensureTeamSchema();
        const db = getDb();
        const rows = await db
          .select()
          .from(teamMembers)
          .where(eq(teamMembers.id, pending.userId))
          .limit(1);
        const m = rows[0];
        if (!m || !m.isActive) {
          return res.status(403).json({ error: "Hisob faol emas." });
        }
        if (!m.telegramId || !isTelegramConfigured()) {
          return res.status(400).json({ error: "Telegram botga ulanish mavjud emas." });
        }
        const sendRes = await issueTeamTelegramOtp(db, m, "login_otp");
        if (!sendRes.sent) {
          return res.status(502).json({
            error: "Telegramga OTP kod yuborib bo'lmadi. Botga /start bosilganini tekshiring.",
          });
        }
        res.json(sendRes);
      } catch (err) {
        console.error("team resend-otp error:", err);
        res.status(500).json({ error: "OTP qayta yuborishda xatolik." });
      }
    }
  );

  // Team Password Recovery Start (Telegram OTP and/or Authenticator TOTP)
  router.post(
    "/auth/recovery/start",
    teamOtpSendLimiter,
    enforceAuthIpLockdown("team_otp"),
    async (req: TeamRequest, res) => {
      setNoStoreHeaders(res);
      try {
        const username = sanitizeUsername(req.body?.username);
        if (!username || username.length < 3) {
          return res.status(400).json({ error: "Tiklanadigan jamoa loginingizni kiriting." });
        }
        const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady().catch(() => false) : false;
        if (!dbReady) {
          return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
        }
        await ensureTeamSchema();
        const db = getDb();
        const rows = await db
          .select()
          .from(teamMembers)
          .where(eq(teamMembers.username, username))
          .limit(1);
        const m = rows[0];
        if (!m || !m.isActive) {
          return res.status(404).json({ error: "Bu login bilan faol jamoa a'zosi topilmadi." });
        }

        const totpAvailable = Boolean(m.totpSecret);
        const tgAvailable = Boolean(m.telegramId && isTelegramConfigured());
        if (!totpAvailable && !tgAvailable) {
          return res.status(400).json({
            error:
              "Bu hisobga Telegram ham, Authenticator (2FA) ham ulanmagan. Parolni tiklash uchun Rahbar (Owner) yoki Master Adminga murojaat qiling.",
          });
        }

        let telegramSent = false;
        let maskedRecipient: string | null = m.telegramId ? maskTelegramId(m.telegramId) : null;
        if (tgAvailable) {
          const sentRes = await issueTeamTelegramOtp(db, m, "password_recovery");
          telegramSent = sentRes.sent;
          maskedRecipient = sentRes.maskedRecipient;
        }

        if (!telegramSent && !totpAvailable) {
          return res.status(502).json({
            error: "Telegramga tiklash kodini yuborib bo'lmadi. Botga /start bosilganini tekshiring.",
          });
        }

        res.json({
          ok: true,
          username: m.username,
          telegramSent,
          totpAvailable,
          maskedRecipient,
        });
      } catch (err) {
        console.error("team recovery start error:", err);
        res.status(500).json({ error: "Tiklash so'rovini yuborib bo'lmadi." });
      }
    }
  );

  // Team Password Recovery Reset
  router.post(
    "/auth/recovery/reset",
    teamLoginLimiter,
    enforceAuthIpLockdown("team_otp"),
    async (req: TeamRequest, res) => {
      setNoStoreHeaders(res);
      try {
        const username = sanitizeUsername(req.body?.username);
        const code =
          typeof req.body?.code === "string" ? req.body.code.replace(/\s+/g, "").trim() : "";
        const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword.trim() : "";

        if (!username || !/^\d{6}$/.test(code)) {
          return res.status(400).json({ error: "Login va 6 xonali tasdiqlash kodini kiriting." });
        }
        const pwErr = validateStrongTeamPassword(newPassword);
        if (pwErr) {
          return res.status(400).json({ error: pwErr });
        }

        const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady().catch(() => false) : false;
        if (!dbReady) {
          return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
        }
        await ensureTeamSchema();
        const db = getDb();
        const rows = await db
          .select()
          .from(teamMembers)
          .where(eq(teamMembers.username, username))
          .limit(1);
        const m = rows[0];
        if (!m || !m.isActive) {
          return res.status(404).json({ error: "Faol jamoa a'zosi topilmadi." });
        }

        let verifiedVia: "totp" | "telegram_otp" | null = null;
        if (m.totpSecret && safeVerifyTeamTotp(m.totpSecret, code)) {
          verifiedVia = "totp";
        } else if (
          m.otpCodeHash &&
          m.otpPurpose === "password_recovery" &&
          m.otpExpiresAt &&
          new Date(m.otpExpiresAt) > new Date() &&
          (m.otpAttempts || 0) < 5
        ) {
          if (verifyPassword(code, m.otpCodeHash)) {
            verifiedVia = "telegram_otp";
          } else {
            const nextAttempts = (m.otpAttempts || 0) + 1;
            await db
              .update(teamMembers)
              .set(
                nextAttempts >= 5
                  ? {
                      otpCodeHash: null,
                      otpExpiresAt: null,
                      otpPurpose: null,
                      otpAttempts: 0,
                      updatedAt: new Date(),
                    }
                  : { otpAttempts: nextAttempts, updatedAt: new Date() }
              )
              .where(eq(teamMembers.id, m.id));
          }
        }

        if (!verifiedVia) {
          const strike = await recordFailedAuthAttempt(req, {
            targetSurface: "team_otp",
            targetEndpoint: "/api/team/auth/recovery/reset",
            attemptedIdentifier: username,
            reason: "SweetTeam parolni tiklash kodi noto'g'ri",
          });
          if (strike.locked) {
            return res.status(429).json({
              error: "Xavfsizlik himoyasi: 5 marta xato urinish sababli IP bloklandi!",
              securityLockdown: true,
              incident: strike.incident,
            });
          }
          return res.status(401).json({
            error: `Tasdiqlash kodi noto'g'ri yoki muddati o'tgan. (${strike.remainingAttempts} ta urinish qoldi)`,
            remainingAttempts: strike.remainingAttempts,
          });
        }

        await db
          .update(teamMembers)
          .set({
            passwordHash: hashPassword(newPassword),
            otpCodeHash: null,
            otpExpiresAt: null,
            otpPurpose: null,
            otpAttempts: 0,
            failedLoginAttempts: 0,
            lockedUntil: null,
            updatedAt: new Date(),
          })
          .where(eq(teamMembers.id, m.id));

        clearAuthAttemptCounter(req, "team_otp");
        clearAuthAttemptCounter(req, "team_login");

        await db.insert(auditLogs).values({
          actor: `SweetTeam:${m.username}`,
          action: "team_password_recovered",
          entityType: "team_members",
          entityId: String(m.id),
          details: `Parol tiklandi (${verifiedVia})`,
        }).catch(() => {});

        if (m.telegramId && isTelegramConfigured()) {
          void sendTelegramMessage(
            m.telegramId,
            `✅ <b>SweetTeam — Parolingiz Yangilandi</b>\n\n@${escapeTelegramHtml(m.username)} hisobining paroli OTP orqali muvaffaqiyatli tiklandi. Agar bu siz bo'lmasangiz, zudlik bilan rahbariyatga xabar bering!`
          );
        }

        res.json({ ok: true, message: "Parol muvaffaqiyatli tiklandi! Endi yangi parol bilan kiring." });
      } catch (err) {
        console.error("team recovery reset error:", err);
        res.status(500).json({ error: "Parolni tiklashda xatolik yuz berdi." });
      }
    }
  );

  router.post("/auth/telegram/start", teamLoginLimiter, async (_req, res) => {
    setNoStoreHeaders(res);
    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady().catch(() => false) : false;
      if (!dbReady) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      const botUsername = getTelegramBotUsername();
      if (!isTelegramConfigured() || !botUsername) {
        return res.status(400).json({
          error: "Telegram bot hali sozlanmagan. Login va parol orqali kiring.",
        });
      }
      await ensureTeamSchema();
      const db = getDb();
      const code = crypto.randomBytes(6).toString("hex");
      const sessionToken = crypto.randomBytes(18).toString("base64url");
      const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

      await db.insert(teamAuthSessions).values({
        code,
        sessionToken,
        status: "pending",
        expiresAt,
      });

      const deepLink = `https://t.me/${botUsername}?start=team_login_${code}`;
      res.json({ sessionToken, code, deepLink, botUsername, expiresInSeconds: 300 });
    } catch (err) {
      console.error("team telegram start error:", err);
      res.status(500).json({ error: "Telegram kirish havolasini yaratib bo'lmadi." });
    }
  });

  router.get("/auth/telegram/poll/:sessionToken", async (req, res) => {
    setNoStoreHeaders(res);
    try {
      const sessionToken = String(req.params.sessionToken || "").trim();
      if (!sessionToken || sessionToken.length < 10) {
        return res.status(400).json({ status: "invalid" });
      }
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady().catch(() => false) : false;
      if (!dbReady) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      await ensureTeamSchema();
      const db = getDb();
      const rows = await db
        .select()
        .from(teamAuthSessions)
        .where(eq(teamAuthSessions.sessionToken, sessionToken))
        .limit(1);
      const sess = rows[0];
      if (!sess) {
        return res.status(404).json({ status: "expired" });
      }
      if (sess.status === "denied") {
        return res.json({ status: "denied", error: "Bu Telegram hisobi SweetTeam ga biriktirilmagan." });
      }
      if (sess.status === "pending") {
        if (new Date(sess.expiresAt).getTime() < Date.now()) {
          return res.json({ status: "expired" });
        }
        return res.json({ status: "pending" });
      }

      // Verified!
      let actor: TeamActor | null = null;
      let token = "";
      if (sess.memberId) {
        const mRows = await db
          .select()
          .from(teamMembers)
          .where(eq(teamMembers.id, sess.memberId))
          .limit(1);
        const m = mRows[0];
        if (!m || !m.isActive) {
          return res.json({ status: "denied", error: "Hisob faol emas." });
        }
        await db
          .update(teamMembers)
          .set({ lastLoginAt: new Date(), updatedAt: new Date() })
          .where(eq(teamMembers.id, m.id));
        const role = (VALID_TEAM_ROLES.has(m.role as TeamRole) ? m.role : "viewer") as TeamRole;
        token = createSessionToken(
          {
            userId: 0,
            telegramId: m.telegramId || sess.telegramId || null,
            role: buildTeamRoleClaim(m.id, role),
            isMasterAdmin: role === "owner",
          },
          60 * 60 * 24 * 14
        );
        actor = buildTeamMemberActorPayload(m);
      } else {
        // Matched admin Telegram account
        token = createSessionToken(
          {
            userId: 0,
            telegramId: sess.telegramId || null,
            role: "admin",
            isMasterAdmin: true,
          },
          60 * 60 * 24 * 14
        );
        actor = {
          kind: "admin",
          memberId: null,
          username: sess.telegramUsername || `admin_${sess.telegramId || ""}`,
          displayName: sess.firstName || "Master Admin",
          title: "Founder / Master Admin",
          department: "Boshqaruv",
          role: "owner",
          telegramId: sess.telegramId || null,
          telegramUsername: sess.telegramUsername || null,
          isMasterAdmin: true,
        };
      }

      // Single-use delete after login
      await db.delete(teamAuthSessions).where(eq(teamAuthSessions.id, sess.id));
      setSessionCookie(res, TEAM_COOKIE_NAME, token, 60 * 60 * 24 * 14, req);
      return res.json({ status: "verified", token, actor });
    } catch (err) {
      console.error("team telegram poll error:", err);
      res.status(500).json({ error: "Telegram tasdiqlashni tekshirib bo'lmadi." });
    }
  });

  router.post("/auth/logout", (req, res) => {
    setNoStoreHeaders(res);
    clearSessionCookie(res, TEAM_COOKIE_NAME, req);
    res.json({ ok: true });
  });

  // ============================================================
  // PUBLIC CORPORATE, TEAM, TARIFFS, NEWS & CONTACT (/group, /group/:username)
  // Zero sensitive fields exposed; strictly read-only & opt-in.
  // ============================================================
  const publicPortfolioLimiter = createRateLimiter({
    name: "team_public_portfolio",
    windowMs: 60 * 1000,
    maxRequests: 90,
    message: "Juda ko'p so'rov. Biroz kuting.",
  });

  const publicContactLimiter = createRateLimiter({
    name: "team_public_contact",
    windowMs: 10 * 60 * 1000,
    maxRequests: 8,
    message: "Juda ko'p murojaat yuborildi. Birozdan so'ng qayta urinib ko'ring.",
  });

  const handlePublicOverview = async (_req: TeamRequest, res: Response) => {
    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady().catch(() => false) : false;
      const company = await getCompanyProfile(dbReady);
      if (!dbReady) {
        return res.json({
          dbConnected: false,
          company,
          members: [],
          publicEntries: [],
          tariffs: [],
          announcements: [],
          stats: {
            memberCount: 0,
            publicNotesCount: 0,
            activeRestaurantsCount: 0,
            activeProductsCount: 0,
            tariffsCount: 0,
            announcementsCount: 0,
          },
        });
      }

      await ensureTeamSchema();
      const db = getDb();
      const [memberRows, publicEntries, tariffRows, announcementRows, restCnt, prodCnt] =
        await Promise.all([
          db
            .select()
            .from(teamMembers)
            .where(and(eq(teamMembers.isActive, true), eq(teamMembers.isPublicProfile, true)))
            .orderBy(teamMembers.id),
          db
            .select({
              id: teamJournalEntries.id,
              memberId: teamJournalEntries.memberId,
              authorUsername: teamJournalEntries.authorUsername,
              authorName: teamJournalEntries.authorName,
              authorDepartment: teamJournalEntries.authorDepartment,
              authorRole: teamJournalEntries.authorRole,
              title: teamJournalEntries.title,
              body: teamJournalEntries.body,
              entryDate: teamJournalEntries.entryDate,
              category: teamJournalEntries.category,
            })
            .from(teamJournalEntries)
            .where(
              and(
                eq(teamJournalEntries.visibility, "team"),
                eq(teamJournalEntries.isPublic, true)
              )
            )
            .orderBy(desc(teamJournalEntries.entryDate), desc(teamJournalEntries.createdAt))
            .limit(60),
          db
            .select()
            .from(teamTariffs)
            .where(eq(teamTariffs.isActive, true))
            .orderBy(teamTariffs.sortOrder, teamTariffs.id),
          db
            .select()
            .from(teamAnnouncements)
            .where(eq(teamAnnouncements.isPublished, true))
            .orderBy(
              desc(teamAnnouncements.isPinned),
              desc(teamAnnouncements.publishedDate),
              desc(teamAnnouncements.createdAt)
            )
            .limit(60),
          db
            .select({ cnt: sql<number>`count(*)::int` })
            .from(restaurants)
            .where(eq(restaurants.isActive, true)),
          db
            .select({ cnt: sql<number>`count(*)::int` })
            .from(products)
            .where(and(eq(products.isActive, true), eq(products.isDraft, false))),
        ]);

      const counts = new Map<number, number>();
      const avatarByMember = new Map<number, string | null>();
      for (const m of memberRows) {
        avatarByMember.set(m.id, m.avatarUrl || null);
      }
      for (const e of publicEntries) {
        if (e.memberId) counts.set(e.memberId, (counts.get(e.memberId) || 0) + 1);
      }

      res.json({
        dbConnected: true,
        company,
        members: memberRows.map((m) => sanitizePublicMember(m, counts.get(m.id) || 0)),
        publicEntries: publicEntries.map((e) => ({
          ...e,
          authorAvatarUrl: e.memberId ? avatarByMember.get(e.memberId) || null : null,
        })),
        tariffs: tariffRows,
        announcements: announcementRows.map((a) => ({
          ...a,
          authorAvatarUrl: a.authorMemberId ? avatarByMember.get(a.authorMemberId) || null : null,
        })),
        stats: {
          memberCount: memberRows.length,
          publicNotesCount: publicEntries.length,
          activeRestaurantsCount: Number(restCnt[0]?.cnt || 0),
          activeProductsCount: Number(prodCnt[0]?.cnt || 0),
          tariffsCount: tariffRows.length,
          announcementsCount: announcementRows.length,
        },
      });
    } catch (err) {
      console.error("team public overview error:", err);
      res.status(500).json({ error: "Kompaniya ma'lumotlarini yuklab bo'lmadi." });
    }
  };

  router.get("/public/overview", publicPortfolioLimiter, handlePublicOverview);
  router.get("/public/portfolio", publicPortfolioLimiter, handlePublicOverview);

  router.get("/public/members/:username", publicPortfolioLimiter, async (req, res) => {
    try {
      const username = String(req.params.username || "").trim().toLowerCase();
      if (!username || !/^[a-z0-9._-]{2,60}$/.test(username)) {
        return res.status(400).json({ error: "Foydalanuvchi nomi noto'g'ri." });
      }
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady().catch(() => false) : false;
      const company = await getCompanyProfile(dbReady);
      if (!dbReady) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan.", company });
      }

      await ensureTeamSchema();
      const db = getDb();
      const found = await db
        .select()
        .from(teamMembers)
        .where(
          and(
            ilike(teamMembers.username, username),
            eq(teamMembers.isActive, true),
            eq(teamMembers.isPublicProfile, true)
          )
        )
        .limit(1);

      if (!found.length) {
        return res.status(404).json({ error: "Profil topilmadi yoki yashirilgan.", company });
      }
      const member = found[0];
      const [publicEntries, memberAnnouncements, memberBoxes] = await Promise.all([
        db
          .select({
            id: teamJournalEntries.id,
            memberId: teamJournalEntries.memberId,
            authorUsername: teamJournalEntries.authorUsername,
            authorName: teamJournalEntries.authorName,
            authorDepartment: teamJournalEntries.authorDepartment,
            authorRole: teamJournalEntries.authorRole,
            title: teamJournalEntries.title,
            body: teamJournalEntries.body,
            entryDate: teamJournalEntries.entryDate,
            category: teamJournalEntries.category,
          })
          .from(teamJournalEntries)
          .where(
            and(
              eq(teamJournalEntries.memberId, member.id),
              eq(teamJournalEntries.visibility, "team"),
              eq(teamJournalEntries.isPublic, true)
            )
          )
          .orderBy(desc(teamJournalEntries.entryDate), desc(teamJournalEntries.createdAt))
          .limit(50),
        db
          .select()
          .from(teamAnnouncements)
          .where(
            and(
              eq(teamAnnouncements.authorMemberId, member.id),
              eq(teamAnnouncements.isPublished, true)
            )
          )
          .orderBy(desc(teamAnnouncements.isPinned), desc(teamAnnouncements.publishedDate))
          .limit(30),
        db
          .select({
            id: teamMemberBoxes.id,
            title: teamMemberBoxes.title,
            category: teamMemberBoxes.category,
            body: teamMemberBoxes.body,
            linkLabel: teamMemberBoxes.linkLabel,
            linkUrl: teamMemberBoxes.linkUrl,
            sortOrder: teamMemberBoxes.sortOrder,
          })
          .from(teamMemberBoxes)
          .where(and(eq(teamMemberBoxes.memberId, member.id), eq(teamMemberBoxes.isVisible, true)))
          .orderBy(teamMemberBoxes.sortOrder, teamMemberBoxes.id)
          .limit(24),
      ]);

      res.json({
        dbConnected: true,
        company,
        member: sanitizePublicMember(member, publicEntries.length),
        publicEntries: publicEntries.map((e) => ({
          ...e,
          authorAvatarUrl: member.avatarUrl || null,
        })),
        memberAnnouncements: memberAnnouncements.map((a) => ({
          ...a,
          authorAvatarUrl: member.avatarUrl || null,
        })),
        boxes: memberBoxes,
      });
    } catch (err) {
      console.error("team public member error:", err);
      res.status(500).json({ error: "Profilni yuklab bo'lmadi." });
    }
  });

  router.post("/public/contact", publicContactLimiter, async (req, res) => {
    try {
      const fullName = typeof req.body?.fullName === "string" ? req.body.fullName.trim().slice(0, 100) : "";
      const contact = typeof req.body?.contact === "string" ? req.body.contact.trim().slice(0, 140) : "";
      const subject = typeof req.body?.subject === "string" ? req.body.subject.trim().slice(0, 140) : null;
      const message = typeof req.body?.message === "string" ? req.body.message.trim().slice(0, 2000) : "";
      const targetMemberUsername =
        typeof req.body?.targetMemberUsername === "string" && req.body.targetMemberUsername.trim()
          ? sanitizeUsername(req.body.targetMemberUsername) || null
          : null;

      if (!fullName || fullName.length < 2) {
        return res.status(400).json({ error: "Ismingizni kiriting." });
      }
      if (!contact || contact.length < 4) {
        return res.status(400).json({ error: "Telefon raqam, Telegram yoki email manzilingizni kiriting." });
      }
      if (!message || message.length < 5) {
        return res.status(400).json({ error: "Murojaat matnini qisqacha yozing." });
      }

      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady().catch(() => false) : false;
      if (!dbReady) {
        return res.status(503).json({
          error: "Ma'lumotlar bazasi ulanmagan. Ishchi saytda (sweetmarket.uz) murojaatlar qabul qilinadi.",
        });
      }
      await ensureTeamSchema();
      const db = getDb();
      const inserted = await db
        .insert(teamInquiries)
        .values({
          fullName,
          contact,
          subject,
          message,
          targetMemberUsername,
          status: "new",
        })
        .returning({ id: teamInquiries.id });

      // Dispatch instant Telegram alerts to the target member and/or owners/admins
      if (isTelegramConfigured()) {
        try {
          const recipientChatIds = new Set<string>();
          let targetDisplayLabel = "Wentric rasmiy sahifasi (/group)";

          if (targetMemberUsername) {
            const targetRows = await db
              .select({
                username: teamMembers.username,
                displayName: teamMembers.displayName,
                telegramId: teamMembers.telegramId,
                role: teamMembers.role,
              })
              .from(teamMembers)
              .where(
                and(
                  ilike(teamMembers.username, targetMemberUsername),
                  eq(teamMembers.isActive, true)
                )
              )
              .limit(1);
            const targetMember = targetRows[0];
            if (targetMember) {
              targetDisplayLabel = `${targetMember.displayName} (@${targetMember.username})`;
              if (targetMember.telegramId) {
                recipientChatIds.add(targetMember.telegramId);
              }
            } else {
              targetDisplayLabel = `@${targetMemberUsername}`;
            }

            // If target member is an owner or has not linked Telegram yet, also notify owners/admins
            if (!targetMember?.telegramId || targetMember.role === "owner") {
              const ownerRows = await db
                .select({ telegramId: teamMembers.telegramId })
                .from(teamMembers)
                .where(and(eq(teamMembers.isActive, true), eq(teamMembers.role, "owner")));
              for (const o of ownerRows) {
                if (o.telegramId) recipientChatIds.add(o.telegramId);
              }
              for (const adminTg of getEnvAdminTelegramIds()) {
                recipientChatIds.add(adminTg);
              }
            }
          } else {
            const ownerRows = await db
              .select({ telegramId: teamMembers.telegramId })
              .from(teamMembers)
              .where(and(eq(teamMembers.isActive, true), eq(teamMembers.role, "owner")));
            for (const o of ownerRows) {
              if (o.telegramId) recipientChatIds.add(o.telegramId);
            }
            for (const adminTg of getEnvAdminTelegramIds()) {
              recipientChatIds.add(adminTg);
            }
          }

          if (recipientChatIds.size > 0) {
            const publicOrigin = resolvePublicHttpsOrigin(
              req.get("host"),
              req.get("x-forwarded-proto") || req.protocol
            );
            const groupUrl = publicOrigin
              ? `${publicOrigin}/group${targetMemberUsername ? `/${encodeURIComponent(targetMemberUsername)}` : ""}`
              : null;

            const lines = [
              `📩 <b>Yangi murojaat (#${inserted[0]?.id || ""})</b>`,
              `📍 <b>Qabul qiluvchi:</b> ${escapeTelegramHtml(targetDisplayLabel)}`,
              `👤 <b>Yuboruvchi:</b> ${escapeTelegramHtml(fullName)}`,
              `📞 <b>Aloqa:</b> ${escapeTelegramHtml(contact)}`,
              ...(subject ? [`🏷 <b>Mavzu:</b> ${escapeTelegramHtml(subject)}`] : []),
              ``,
              `💬 <b>Xabar:</b>`,
              escapeTelegramHtml(message),
              ...(groupUrl ? [``, `🌐 <a href="${escapeTelegramHtml(groupUrl)}">Saytdagi qutichani ochish</a>`] : []),
            ];
            const alertText = lines.join("\n");
            await Promise.allSettled(
              Array.from(recipientChatIds).map((chatId) => sendTelegramMessage(chatId, alertText))
            );
          }
        } catch (tgErr) {
          console.warn("Public contact Telegram alert failed:", tgErr);
        }
      }

      res.status(201).json({ ok: true, id: inserted[0]?.id });
    } catch (err) {
      console.error("team public contact error:", err);
      res.status(500).json({ error: "Murojaatni yuborib bo'lmadi." });
    }
  });

  // ============================================================
  // PROTECTED ROUTES (requireTeamAccess)
  // ============================================================
  router.use(requireTeamAccess);

  // Executive Overview (100% real DB read-only metrics + SweetTeam goals/tasks/plans)
  router.get("/overview", async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady().catch(() => false) : false;
      if (!dbReady) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      await ensureTeamSchema();
      const db = getDb();

      const [
        allOrders,
        allProducts,
        allUsers,
        allRestaurants,
        canonicalSettings,
        allGoals,
        allTasks,
        allPlans,
        allMembers,
        recentLogs,
      ] = await Promise.all([
        db.select({ status: orders.status, totalAmount: orders.totalAmount }).from(orders),
        db.select({ isActive: products.isActive, isDraft: products.isDraft }).from(products),
        db.select({ id: users.id, telegramId: users.telegramId }).from(users),
        db.select({ id: restaurants.id, isActive: restaurants.isActive }).from(restaurants),
        getCanonicalStoreSettings(db),
        db.select().from(teamGoals).orderBy(desc(teamGoals.updatedAt)),
        db.select().from(teamTasks).orderBy(desc(teamTasks.updatedAt)),
        db.select().from(teamPlans).orderBy(desc(teamPlans.updatedAt)),
        db.select().from(teamMembers).orderBy(teamMembers.id),
        db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(12),
      ]);

      const nonCancelled = allOrders.filter(
        (o) => o.status !== "cancelled" && o.status !== "Bekor qilindi"
      );
      const totalRevenue = nonCancelled.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
      const activeOrdersCount = allOrders.filter(
        (o) => o.status === "pending" || o.status === "preparing" || o.status === "delivering"
      ).length;

      const todayIso = new Date().toISOString().slice(0, 10);
      const overdueTasksCount = allTasks.filter(
        (t) => t.status !== "done" && t.dueDate && t.dueDate < todayIso
      ).length;
      const doneTasksCount = allTasks.filter((t) => t.status === "done").length;

      const goalProgressAvg = allGoals.length
        ? Math.round(
            allGoals.reduce((sum, g) => {
              const target = Number(g.targetValue || 0);
              const pct = target > 0 ? Math.min(100, Math.max(0, (Number(g.currentValue || 0) / target) * 100)) : 0;
              return sum + pct;
            }, 0) / allGoals.length
          )
        : 0;

      const company = await getCompanyProfile(dbReady);

      res.json({
        actor: req.teamActor,
        company,
        platform: {
          platformPaused: Boolean(canonicalSettings?.platformPaused),
          platformPauseMessage: canonicalSettings?.platformPauseMessage || null,
          tolovgoEnabled: canonicalSettings ? canonicalSettings.tolovgoEnabled !== false : true,
          tolovgoConfigured: await isTolovGoConfiguredAsync(),
          telegramConfigured: isTelegramConfigured(),
          botUsername: getTelegramBotUsername() || null,
          totalOrders: allOrders.length,
          activeOrders: activeOrdersCount,
          totalRevenue,
          activeProducts: allProducts.filter((p) => p.isActive && !p.isDraft).length,
          draftProducts: allProducts.filter((p) => p.isDraft).length,
          totalCustomers: allUsers.length,
          telegramCustomers: allUsers.filter((u) => Boolean(u.telegramId)).length,
          activePartners: allRestaurants.filter((r) => r.isActive).length,
          totalPartners: allRestaurants.length,
        },
        workspace: {
          totalGoals: allGoals.length,
          activeGoals: allGoals.filter((g) => g.status !== "completed" && g.status !== "paused").length,
          atRiskGoals: allGoals.filter((g) => g.status === "at_risk").length,
          goalProgressAvg,
          totalTasks: allTasks.length,
          openTasks: allTasks.length - doneTasksCount,
          doneTasks: doneTasksCount,
          overdueTasks: overdueTasksCount,
          totalPlans: allPlans.length,
          activePlans: allPlans.filter((p) => p.status === "active").length,
          totalMembers: allMembers.length,
          linkedMembers: allMembers.filter((m) => Boolean(m.telegramId)).length,
        },
        goals: allGoals,
        tasks: allTasks,
        plans: allPlans,
        members: allMembers.map(sanitizeTeamMember),
        recentLogs,
      });
    } catch (err) {
      console.error("team overview error:", err);
      res.status(500).json({ error: "Umumiy ma'lumotlarni yuklab bo'lmadi." });
    }
  });

  // ============================================================
  // PARENT COMPANY / HOLDING PROFILE (Wentric)
  // ============================================================
  router.get("/company", async (_req, res) => {
    setNoStoreHeaders(res);
    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady().catch(() => false) : false;
      const company = await getCompanyProfile(dbReady);
      res.json({ company });
    } catch (err) {
      console.error("team company get error:", err);
      res.status(500).json({ error: "Kompaniya profilini yuklab bo'lmadi." });
    }
  });

  router.patch("/company", requireTeamOwner, async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady().catch(() => false) : false;
      if (!dbReady) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      await ensureTeamSchema();
      const current = await getCompanyProfile(true);

      const companyName =
        typeof req.body?.companyName === "string" && req.body.companyName.trim()
          ? req.body.companyName.trim().slice(0, 80)
          : current.companyName;
      const tagline =
        typeof req.body?.tagline === "string"
          ? req.body.tagline.trim().slice(0, 160) || DEFAULT_COMPANY_PROFILE.tagline
          : current.tagline;
      const domain =
        req.body?.domain !== undefined
          ? sanitizeDomain(req.body.domain, "")
          : current.domain;
      const description =
        typeof req.body?.description === "string"
          ? req.body.description.trim().slice(0, 1200) || DEFAULT_COMPANY_PROFILE.description
          : current.description;
      const legalEntity =
        req.body?.legalEntity !== undefined
          ? String(req.body.legalEntity || "").trim().slice(0, 160) || null
          : current.legalEntity;
      const logoUrl =
        req.body?.logoUrl !== undefined
          ? sanitizeAssetUrl(req.body.logoUrl, DEFAULT_COMPANY_PROFILE.logoUrl)
          : current.logoUrl;
      const headquarters =
        typeof req.body?.headquarters === "string"
          ? req.body.headquarters.trim().slice(0, 120) || DEFAULT_COMPANY_PROFILE.headquarters
          : current.headquarters;
      const foundedYear =
        typeof req.body?.foundedYear === "string"
          ? req.body.foundedYear.trim().replace(/[^\d]/g, "").slice(0, 4) || "2026"
          : current.foundedYear;
      const instagramUrl =
        req.body?.instagramUrl !== undefined
          ? sanitizeSocialUrl(req.body.instagramUrl, "instagram")
          : current.instagramUrl;
      const telegramUrl =
        req.body?.telegramUrl !== undefined
          ? sanitizeSocialUrl(req.body.telegramUrl, "telegram")
          : current.telegramUrl;
      const linkedinUrl =
        req.body?.linkedinUrl !== undefined
          ? sanitizeSocialUrl(req.body.linkedinUrl, "linkedin")
          : current.linkedinUrl;
      const youtubeUrl =
        req.body?.youtubeUrl !== undefined
          ? sanitizeSocialUrl(req.body.youtubeUrl, "youtube")
          : current.youtubeUrl;
      const contactEmail =
        req.body?.contactEmail !== undefined
          ? sanitizeEmail(req.body.contactEmail)
          : current.contactEmail;
      const contactPhone =
        req.body?.contactPhone !== undefined
          ? sanitizePhone(req.body.contactPhone)
          : current.contactPhone;
      const contactAddress =
        req.body?.contactAddress !== undefined
          ? String(req.body.contactAddress || "").trim().slice(0, 200) || null
          : current.contactAddress;
      const workingHours =
        req.body?.workingHours !== undefined
          ? String(req.body.workingHours || "").trim().slice(0, 120) || null
          : current.workingHours;

      const db = getDb();
      const saved = await db
        .insert(teamCompanyProfile)
        .values({
          id: 1,
          companyName,
          tagline,
          domain,
          description,
          legalEntity,
          logoUrl,
          subsidiaryName: current.subsidiaryName || "SweetMarket",
          subsidiaryDomain: current.subsidiaryDomain || "sweetmarket.uz",
          subsidiaryLogoUrl: current.subsidiaryLogoUrl || "/assets/aistudio/sweetmarket_icon_trimmed.png",
          headquarters,
          foundedYear,
          instagramUrl,
          telegramUrl,
          linkedinUrl,
          youtubeUrl,
          contactEmail,
          contactPhone,
          contactAddress,
          workingHours,
          updatedBy: req.teamActor!.displayName,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: teamCompanyProfile.id,
          set: {
            companyName,
            tagline,
            domain,
            description,
            legalEntity,
            logoUrl,
            headquarters,
            foundedYear,
            instagramUrl,
            telegramUrl,
            linkedinUrl,
            youtubeUrl,
            contactEmail,
            contactPhone,
            contactAddress,
            workingHours,
            updatedBy: req.teamActor!.displayName,
            updatedAt: new Date(),
          },
        })
        .returning();

      await logTeamAudit(
        req.teamActor!,
        "team_company_updated",
        "team_company_profile",
        1,
        `${companyName}${domain ? ` · ${domain}` : ""}`
      );
      res.json({ company: saved[0] });
    } catch (err) {
      console.error("team company patch error:", err);
      res.status(500).json({ error: "Kompaniya profilini saqlab bo'lmadi." });
    }
  });

  router.post("/company/logo", requireTeamOwner, async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady().catch(() => false) : false;
      if (!dbReady) {
        return res.status(503).json({
          error: "Ma'lumotlar bazasi ulanmagan. Ishchi serverda (sweetmarket.uz) logo yuklash ishlaydi.",
        });
      }

      const dataBase64 = typeof req.body?.dataBase64 === "string" ? req.body.dataBase64.trim() : "";
      const rawMime = typeof req.body?.contentType === "string" ? req.body.contentType.toLowerCase().trim() : "";
      const originalName = typeof req.body?.originalName === "string" ? req.body.originalName.trim() : "wentric-logo.png";

      if (!dataBase64 || !ALLOWED_LOGO_MIMES.has(rawMime)) {
        return res.status(400).json({
          error: "Faqat PNG, JPG, WEBP yoki GIF formatdagi rasm yuklash mumkin (SVG qo'llab-quvvatlanmaydi).",
        });
      }

      const base64Body = dataBase64.includes(",") ? dataBase64.split(",")[1] || "" : dataBase64;
      const buffer = Buffer.from(base64Body, "base64");
      if (!buffer.length) {
        return res.status(400).json({ error: "Yuklanayotgan fayl bo'sh." });
      }
      if (buffer.length > 3 * 1024 * 1024) {
        return res.status(400).json({ error: "Logo hajmi 3 MB dan oshmasligi kerak." });
      }
      if (!isValidBinarySignature(buffer, rawMime)) {
        return res.status(400).json({ error: "Fayl tarkibi tanlangan rasm formatiga mos kelmadi." });
      }

      let storedUrl = "";
      let storage: "blob" | "database" = "database";
      const db = getDb();

      if (isBlobConfigured()) {
        try {
          const uploaded = await uploadImageToBlob({
            dataBase64,
            contentType: rawMime,
            originalName,
            purpose: "logo",
          });
          storedUrl = uploaded.url;
          storage = "blob";
          await db
            .insert(mediaFiles)
            .values({
              userId: null,
              fileName: uploaded.safeOriginalName,
              contentType: uploaded.contentType,
              sizeBytes: uploaded.sizeBytes,
              blobUrl: uploaded.url,
              blobPathname: uploaded.pathname,
              purpose: "logo",
            })
            .catch(() => {});
        } catch (blobErr) {
          console.warn("Wentric logo Blob upload fallback to database:", blobErr);
        }
      }

      if (!storedUrl) {
        if (buffer.length > 480 * 1024) {
          return res.status(400).json({
            error: "Rasm hajmi katta. Iltimos, kichikroq PNG/JPG/WebP logo tanlang (480 KB gacha).",
          });
        }
        const normalizedMime = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
        storedUrl = `data:${normalizedMime};base64,${buffer.toString("base64")}`;
        storage = "database";
      }

      await ensureTeamSchema();
      const current = await getCompanyProfile(true);
      const saved = await db
        .insert(teamCompanyProfile)
        .values({
          id: 1,
          companyName: current.companyName,
          tagline: current.tagline,
          domain: current.domain,
          description: current.description,
          legalEntity: current.legalEntity,
          logoUrl: storedUrl,
          subsidiaryName: current.subsidiaryName || "SweetMarket",
          subsidiaryDomain: current.subsidiaryDomain || "sweetmarket.uz",
          subsidiaryLogoUrl: current.subsidiaryLogoUrl || "/assets/aistudio/sweetmarket_icon_trimmed.png",
          headquarters: current.headquarters,
          foundedYear: current.foundedYear,
          updatedBy: req.teamActor!.displayName,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: teamCompanyProfile.id,
          set: {
            logoUrl: storedUrl,
            updatedBy: req.teamActor!.displayName,
            updatedAt: new Date(),
          },
        })
        .returning();

      await logTeamAudit(
        req.teamActor!,
        "team_company_logo_uploaded",
        "team_company_profile",
        1,
        `${storage} (${Math.round(buffer.length / 1024)} KB)`
      );

      res.json({ url: storedUrl, storage, company: saved[0] });
    } catch (err) {
      console.error("team company logo upload error:", err);
      res.status(500).json({ error: "Logoni yuklab bo'lmadi." });
    }
  });

  // Read-only System Preview (no mutations allowed!)
  router.get("/system-preview", async (req, res) => {
    setNoStoreHeaders(res);
    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady().catch(() => false) : false;
      if (!dbReady) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      const db = getDb();
      const [
        settings,
        allRestaurants,
        allProducts,
        allOrders,
        allAiCakes,
        allPromos,
        allApps,
        allChats,
        logs,
      ] = await Promise.all([
        getCanonicalStoreSettings(db),
        db
          .select({
            id: restaurants.id,
            name: restaurants.name,
            slug: restaurants.slug,
            isActive: restaurants.isActive,
            isAcceptingOrders: restaurants.isAcceptingOrders,
            brandStatus: restaurants.brandStatus,
            rating: restaurants.rating,
          })
          .from(restaurants)
          .orderBy(restaurants.id),
        db
          .select({
            isActive: products.isActive,
            isDraft: products.isDraft,
            pricingStatus: products.pricingStatus,
          })
          .from(products),
        db.select({ status: orders.status, paymentStatus: orders.paymentStatus }).from(orders),
        db.select({ status: aiCakes.status }).from(aiCakes),
        db.select({ isActive: promoCodes.isActive }).from(promoCodes),
        db.select({ status: partnerApplications.status }).from(partnerApplications),
        db.select({ unreadAdminCount: supportThreads.unreadAdminCount, status: supportThreads.status }).from(supportThreads),
        db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(25),
      ]);

      const host = req.get("x-forwarded-host") || req.get("host");
      const proto = req.get("x-forwarded-proto") || req.protocol;
      const origin = resolvePublicHttpsOrigin(host, proto);

      res.json({
        readOnly: true,
        siteOrigin: origin || "https://www.sweetmarket.uz",
        operations: {
          platformPaused: Boolean(settings?.platformPaused),
          platformPauseMessage: settings?.platformPauseMessage || null,
          platformPausedAt: settings?.platformPausedAt || null,
          androidApiEnabled: settings ? settings.androidApiEnabled !== false : true,
          tolovgoEnabled: settings ? settings.tolovgoEnabled !== false : true,
          tolovgoConfigured: await isTolovGoConfiguredAsync(),
          telegramConfigured: isTelegramConfigured(),
          botUsername: getTelegramBotUsername() || null,
          commissionMode: settings?.platformCommissionMode || "percent",
          commissionPercent: Number(settings?.platformCommissionPercent ?? 5),
          turnoverTaxPercent: Number(settings?.turnoverTaxPercent ?? 4),
          supportPhone: settings?.supportPhone || null,
          workingHours: settings?.workingHours || null,
        },
        catalog: {
          total: allProducts.length,
          active: allProducts.filter((p) => p.isActive && !p.isDraft).length,
          drafts: allProducts.filter((p) => p.isDraft).length,
          pendingPricing: allProducts.filter((p) => p.pricingStatus === "pending").length,
        },
        queues: {
          pendingOrders: allOrders.filter((o) => o.status === "pending").length,
          preparingOrders: allOrders.filter((o) => o.status === "preparing").length,
          deliveringOrders: allOrders.filter((o) => o.status === "delivering").length,
          completedOrders: allOrders.filter((o) => o.status === "completed").length,
          pendingAiCakes: allAiCakes.filter((c) => c.status === "pending" || c.status === "requested").length,
          pendingPartnerApps: allApps.filter((a) => a.status === "pending").length,
          openSupportChats: allChats.filter((c) => c.status === "open").length,
          unreadChatMessages: allChats.reduce((s, c) => s + Number(c.unreadAdminCount || 0), 0),
          activePromos: allPromos.filter((p) => p.isActive).length,
        },
        partners: allRestaurants,
        auditLogs: logs,
      });
    } catch (err) {
      console.error("team system-preview error:", err);
      res.status(500).json({ error: "Tizim holatini yuklab bo'lmadi." });
    }
  });

  // ============================================================
  // GOALS (OKR)
  // ============================================================
  router.get("/goals", async (_req, res) => {
    setNoStoreHeaders(res);
    try {
      await ensureDatabaseReady();
      await ensureTeamSchema();
      const rows = await getDb().select().from(teamGoals).orderBy(desc(teamGoals.updatedAt));
      res.json({ goals: rows });
    } catch (err) {
      console.error("team goals list error:", err);
      res.status(500).json({ error: "Maqsadlarni yuklab bo'lmadi." });
    }
  });

  router.post("/goals", requireTeamWriter, async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const title = String(req.body?.title || "").trim().slice(0, 180);
      if (!title) return res.status(400).json({ error: "Maqsad sarlavhasini kiriting." });
      const targetValue = Math.max(0.01, Number(req.body?.targetValue ?? 100) || 100);
      const currentValue = Math.max(0, Number(req.body?.currentValue ?? 0) || 0);
      const status = VALID_GOAL_STATUSES.has(req.body?.status) ? req.body.status : "on_track";
      const priority = VALID_PRIORITIES.has(req.body?.priority) ? req.body.priority : "high";
      const ownerMemberId =
        Number.isInteger(Number(req.body?.ownerMemberId)) && Number(req.body.ownerMemberId) > 0
          ? Number(req.body.ownerMemberId)
          : null;

      await ensureDatabaseReady();
      await ensureTeamSchema();
      const inserted = await getDb()
        .insert(teamGoals)
        .values({
          title,
          description: String(req.body?.description || "").trim().slice(0, 1500) || null,
          quarter: String(req.body?.quarter || "2026 Q4").trim().slice(0, 32),
          department: String(req.body?.department || "Strategiya").trim().slice(0, 60),
          ownerMemberId,
          targetValue,
          currentValue,
          unit: String(req.body?.unit || "%").trim().slice(0, 20),
          status,
          priority,
          dueDate: String(req.body?.dueDate || "").trim().slice(0, 20) || null,
          createdBy: req.teamActor!.displayName,
        })
        .returning();

      await logTeamAudit(req.teamActor!, "team_goal_created", "team_goals", inserted[0].id, title);
      res.status(201).json({ goal: inserted[0] });
    } catch (err) {
      console.error("team goal create error:", err);
      res.status(500).json({ error: "Maqsadni yaratib bo'lmadi." });
    }
  });

  router.patch("/goals/:id", requireTeamWriter, async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "ID noto'g'ri." });
      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof req.body?.title === "string" && req.body.title.trim()) {
        patch.title = req.body.title.trim().slice(0, 180);
      }
      if (req.body?.description !== undefined) {
        patch.description = String(req.body.description || "").trim().slice(0, 1500) || null;
      }
      if (typeof req.body?.quarter === "string" && req.body.quarter.trim()) {
        patch.quarter = req.body.quarter.trim().slice(0, 32);
      }
      if (typeof req.body?.department === "string" && req.body.department.trim()) {
        patch.department = req.body.department.trim().slice(0, 60);
      }
      if (req.body?.targetValue !== undefined) {
        patch.targetValue = Math.max(0.01, Number(req.body.targetValue) || 100);
      }
      if (req.body?.currentValue !== undefined) {
        patch.currentValue = Math.max(0, Number(req.body.currentValue) || 0);
      }
      if (typeof req.body?.unit === "string") {
        patch.unit = req.body.unit.trim().slice(0, 20) || "%";
      }
      if (VALID_GOAL_STATUSES.has(req.body?.status)) patch.status = req.body.status;
      if (VALID_PRIORITIES.has(req.body?.priority)) patch.priority = req.body.priority;
      if (req.body?.dueDate !== undefined) {
        patch.dueDate = String(req.body.dueDate || "").trim().slice(0, 20) || null;
      }
      if (req.body?.ownerMemberId !== undefined) {
        patch.ownerMemberId =
          Number.isInteger(Number(req.body.ownerMemberId)) && Number(req.body.ownerMemberId) > 0
            ? Number(req.body.ownerMemberId)
            : null;
      }

      await ensureDatabaseReady();
      await ensureTeamSchema();
      const updated = await getDb()
        .update(teamGoals)
        .set(patch)
        .where(eq(teamGoals.id, id))
        .returning();
      if (!updated.length) return res.status(404).json({ error: "Maqsad topilmadi." });
      res.json({ goal: updated[0] });
    } catch (err) {
      console.error("team goal patch error:", err);
      res.status(500).json({ error: "Maqsadni yangilab bo'lmadi." });
    }
  });

  router.delete("/goals/:id", requireTeamWriter, async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "ID noto'g'ri." });
      await ensureDatabaseReady();
      await ensureTeamSchema();
      await getDb().delete(teamGoals).where(eq(teamGoals.id, id));
      await logTeamAudit(req.teamActor!, "team_goal_deleted", "team_goals", id);
      res.json({ deleted: true });
    } catch (err) {
      console.error("team goal delete error:", err);
      res.status(500).json({ error: "Maqsadni o'chirib bo'lmadi." });
    }
  });

  // ============================================================
  // TASKS (Kanban & List)
  // ============================================================
  router.get("/tasks", async (_req, res) => {
    setNoStoreHeaders(res);
    try {
      await ensureDatabaseReady();
      await ensureTeamSchema();
      const rows = await getDb().select().from(teamTasks).orderBy(desc(teamTasks.updatedAt));
      res.json({ tasks: rows });
    } catch (err) {
      console.error("team tasks list error:", err);
      res.status(500).json({ error: "Vazifalarni yuklab bo'lmadi." });
    }
  });

  router.post("/tasks", requireTeamWriter, async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const title = String(req.body?.title || "").trim().slice(0, 200);
      if (!title) return res.status(400).json({ error: "Vazifa nomini kiriting." });
      const status = VALID_TASK_STATUSES.has(req.body?.status) ? req.body.status : "todo";
      const priority = VALID_PRIORITIES.has(req.body?.priority) ? req.body.priority : "medium";
      const goalId =
        Number.isInteger(Number(req.body?.goalId)) && Number(req.body.goalId) > 0
          ? Number(req.body.goalId)
          : null;
      const assigneeMemberId =
        Number.isInteger(Number(req.body?.assigneeMemberId)) &&
        Number(req.body.assigneeMemberId) > 0
          ? Number(req.body.assigneeMemberId)
          : null;

      await ensureDatabaseReady();
      await ensureTeamSchema();
      const inserted = await getDb()
        .insert(teamTasks)
        .values({
          title,
          description: String(req.body?.description || "").trim().slice(0, 1500) || null,
          goalId,
          assigneeMemberId,
          department: String(req.body?.department || "Operatsiya").trim().slice(0, 60),
          status,
          priority,
          dueDate: String(req.body?.dueDate || "").trim().slice(0, 20) || null,
          isMilestone: Boolean(req.body?.isMilestone),
          createdBy: req.teamActor!.displayName,
        })
        .returning();

      await logTeamAudit(req.teamActor!, "team_task_created", "team_tasks", inserted[0].id, title);
      res.status(201).json({ task: inserted[0] });
    } catch (err) {
      console.error("team task create error:", err);
      res.status(500).json({ error: "Vazifa yaratib bo'lmadi." });
    }
  });

  router.patch("/tasks/:id", requireTeamWriter, async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "ID noto'g'ri." });
      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof req.body?.title === "string" && req.body.title.trim()) {
        patch.title = req.body.title.trim().slice(0, 200);
      }
      if (req.body?.description !== undefined) {
        patch.description = String(req.body.description || "").trim().slice(0, 1500) || null;
      }
      if (typeof req.body?.department === "string" && req.body.department.trim()) {
        patch.department = req.body.department.trim().slice(0, 60);
      }
      if (VALID_TASK_STATUSES.has(req.body?.status)) patch.status = req.body.status;
      if (VALID_PRIORITIES.has(req.body?.priority)) patch.priority = req.body.priority;
      if (req.body?.dueDate !== undefined) {
        patch.dueDate = String(req.body.dueDate || "").trim().slice(0, 20) || null;
      }
      if (req.body?.isMilestone !== undefined) patch.isMilestone = Boolean(req.body.isMilestone);
      if (req.body?.goalId !== undefined) {
        patch.goalId =
          Number.isInteger(Number(req.body.goalId)) && Number(req.body.goalId) > 0
            ? Number(req.body.goalId)
            : null;
      }
      if (req.body?.assigneeMemberId !== undefined) {
        patch.assigneeMemberId =
          Number.isInteger(Number(req.body.assigneeMemberId)) &&
          Number(req.body.assigneeMemberId) > 0
            ? Number(req.body.assigneeMemberId)
            : null;
      }

      await ensureDatabaseReady();
      await ensureTeamSchema();
      const updated = await getDb()
        .update(teamTasks)
        .set(patch)
        .where(eq(teamTasks.id, id))
        .returning();
      if (!updated.length) return res.status(404).json({ error: "Vazifa topilmadi." });
      res.json({ task: updated[0] });
    } catch (err) {
      console.error("team task patch error:", err);
      res.status(500).json({ error: "Vazifani yangilab bo'lmadi." });
    }
  });

  router.delete("/tasks/:id", requireTeamWriter, async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "ID noto'g'ri." });
      await ensureDatabaseReady();
      await ensureTeamSchema();
      await getDb().delete(teamTasks).where(eq(teamTasks.id, id));
      await logTeamAudit(req.teamActor!, "team_task_deleted", "team_tasks", id);
      res.json({ deleted: true });
    } catch (err) {
      console.error("team task delete error:", err);
      res.status(500).json({ error: "Vazifani o'chirib bo'lmadi." });
    }
  });

  // ============================================================
  // ROADMAP & STRATEGIC PLANS
  // ============================================================
  router.get("/plans", async (_req, res) => {
    setNoStoreHeaders(res);
    try {
      await ensureDatabaseReady();
      await ensureTeamSchema();
      const rows = await getDb().select().from(teamPlans).orderBy(desc(teamPlans.updatedAt));
      res.json({ plans: rows });
    } catch (err) {
      console.error("team plans list error:", err);
      res.status(500).json({ error: "Rejalarni yuklab bo'lmadi." });
    }
  });

  router.post("/plans", requireTeamWriter, async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const title = String(req.body?.title || "").trim().slice(0, 180);
      if (!title) return res.status(400).json({ error: "Reja nomini kiriting." });
      const status = VALID_PLAN_STATUSES.has(req.body?.status) ? req.body.status : "planned";
      const progressPercent = Math.max(0, Math.min(100, Math.round(Number(req.body?.progressPercent ?? 0) || 0)));
      const ownerMemberId =
        Number.isInteger(Number(req.body?.ownerMemberId)) && Number(req.body.ownerMemberId) > 0
          ? Number(req.body.ownerMemberId)
          : null;
      const goalId =
        Number.isInteger(Number(req.body?.goalId)) && Number(req.body.goalId) > 0
          ? Number(req.body.goalId)
          : null;

      await ensureDatabaseReady();
      await ensureTeamSchema();
      const inserted = await getDb()
        .insert(teamPlans)
        .values({
          title,
          summary: String(req.body?.summary || "").trim().slice(0, 1500) || null,
          phase: String(req.body?.phase || "2026 Q4").trim().slice(0, 80),
          department: String(req.body?.department || "Strategiya").trim().slice(0, 60),
          ownerMemberId,
          goalId,
          startDate: String(req.body?.startDate || "").trim().slice(0, 20) || null,
          endDate: String(req.body?.endDate || "").trim().slice(0, 20) || null,
          status,
          progressPercent,
          createdBy: req.teamActor!.displayName,
        })
        .returning();

      await logTeamAudit(req.teamActor!, "team_plan_created", "team_plans", inserted[0].id, title);
      res.status(201).json({ plan: inserted[0] });
    } catch (err) {
      console.error("team plan create error:", err);
      res.status(500).json({ error: "Rejani yaratib bo'lmadi." });
    }
  });

  router.patch("/plans/:id", requireTeamWriter, async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "ID noto'g'ri." });
      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof req.body?.title === "string" && req.body.title.trim()) {
        patch.title = req.body.title.trim().slice(0, 180);
      }
      if (req.body?.summary !== undefined) {
        patch.summary = String(req.body.summary || "").trim().slice(0, 1500) || null;
      }
      if (typeof req.body?.phase === "string" && req.body.phase.trim()) {
        patch.phase = req.body.phase.trim().slice(0, 80);
      }
      if (typeof req.body?.department === "string" && req.body.department.trim()) {
        patch.department = req.body.department.trim().slice(0, 60);
      }
      if (VALID_PLAN_STATUSES.has(req.body?.status)) patch.status = req.body.status;
      if (req.body?.progressPercent !== undefined) {
        patch.progressPercent = Math.max(0, Math.min(100, Math.round(Number(req.body.progressPercent) || 0)));
      }
      if (req.body?.startDate !== undefined) {
        patch.startDate = String(req.body.startDate || "").trim().slice(0, 20) || null;
      }
      if (req.body?.endDate !== undefined) {
        patch.endDate = String(req.body.endDate || "").trim().slice(0, 20) || null;
      }
      if (req.body?.ownerMemberId !== undefined) {
        patch.ownerMemberId =
          Number.isInteger(Number(req.body.ownerMemberId)) && Number(req.body.ownerMemberId) > 0
            ? Number(req.body.ownerMemberId)
            : null;
      }
      if (req.body?.goalId !== undefined) {
        patch.goalId =
          Number.isInteger(Number(req.body.goalId)) && Number(req.body.goalId) > 0
            ? Number(req.body.goalId)
            : null;
      }

      await ensureDatabaseReady();
      await ensureTeamSchema();
      const updated = await getDb()
        .update(teamPlans)
        .set(patch)
        .where(eq(teamPlans.id, id))
        .returning();
      if (!updated.length) return res.status(404).json({ error: "Reja topilmadi." });
      res.json({ plan: updated[0] });
    } catch (err) {
      console.error("team plan patch error:", err);
      res.status(500).json({ error: "Rejani yangilab bo'lmadi." });
    }
  });

  router.delete("/plans/:id", requireTeamWriter, async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "ID noto'g'ri." });
      await ensureDatabaseReady();
      await ensureTeamSchema();
      await getDb().delete(teamPlans).where(eq(teamPlans.id, id));
      await logTeamAudit(req.teamActor!, "team_plan_deleted", "team_plans", id);
      res.json({ deleted: true });
    } catch (err) {
      console.error("team plan delete error:", err);
      res.status(500).json({ error: "Rejani o'chirib bo'lmadi." });
    }
  });

  // ============================================================
  // TEAM MEMBERS & FLEXIBLE TELEGRAM LINKING
  // (1: Create login now, link later via bot deep-link
  //  2: Link immediately by numeric Telegram ID / Admin ID
  //  3: Link by @username — resolves from DB or auto-binds on /start)
  // ============================================================
  router.get("/members", async (_req, res) => {
    setNoStoreHeaders(res);
    try {
      await ensureDatabaseReady();
      await ensureTeamSchema();
      const rows = await getDb().select().from(teamMembers).orderBy(teamMembers.id);
      res.json({ members: rows.map(sanitizeTeamMember) });
    } catch (err) {
      console.error("team members list error:", err);
      res.status(500).json({ error: "Jamoa a'zolarini yuklab bo'lmadi." });
    }
  });

  router.post("/members", requireTeamOwner, async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const username = sanitizeUsername(req.body?.username);
      const displayName = String(req.body?.displayName || "").trim().slice(0, 100);
      const password = typeof req.body?.password === "string" ? req.body.password.trim() : "";
      const role: TeamRole = VALID_TEAM_ROLES.has(req.body?.role) ? req.body.role : "viewer";

      if (!username || username.length < 3) {
        return res.status(400).json({ error: "Login kamida 3 ta lotin belgidan iborat bo'lsin." });
      }
      if (!displayName) {
        return res.status(400).json({ error: "Xodimning to'liq ismini kiriting." });
      }
      if (password) {
        const pwErr = validateStrongTeamPassword(password);
        if (pwErr) {
          return res.status(400).json({ error: pwErr });
        }
      }

      const db = getDb();
      await ensureDatabaseReady();
      await ensureTeamSchema();

      const dupUser = await db
        .select({ id: teamMembers.id })
        .from(teamMembers)
        .where(eq(teamMembers.username, username))
        .limit(1);
      if (dupUser.length > 0) {
        return res.status(409).json({ error: "Bu login allaqachon mavjud." });
      }

      const directTgId = sanitizeTelegramId(req.body?.telegramId);
      const rawTgUsername = sanitizeTelegramUsername(req.body?.telegramUsername);

      let resolvedTgId: string | null = directTgId;
      let resolvedTgUsername: string | null = rawTgUsername;
      let pendingTgUsername: string | null = null;

      // Mode 3: resolve @username immediately from existing users table if available
      if (!resolvedTgId && rawTgUsername) {
        const matchedUsers = await db
          .select({ telegramId: users.telegramId, telegramUsername: users.telegramUsername })
          .from(users)
          .where(ilike(users.telegramUsername, rawTgUsername))
          .limit(1);
        if (matchedUsers[0]?.telegramId) {
          resolvedTgId = matchedUsers[0].telegramId;
          resolvedTgUsername = matchedUsers[0].telegramUsername || rawTgUsername;
        } else {
          pendingTgUsername = rawTgUsername.toLowerCase();
          resolvedTgUsername = null;
        }
      }

      if (resolvedTgId) {
        const tgConflict = await db
          .select({ username: teamMembers.username })
          .from(teamMembers)
          .where(eq(teamMembers.telegramId, resolvedTgId))
          .limit(1);
        if (tgConflict[0]) {
          return res.status(409).json({
            error: `Bu Telegram ID allaqachon @${tgConflict[0].username} loginiga ulangan.`,
          });
        }
      }

      // Generate initial 24h link code automatically if not linked by ID yet
      let linkCode: string | null = null;
      let linkExpiresAt: Date | null = null;
      if (!resolvedTgId) {
        linkCode = crypto.randomBytes(6).toString("hex");
        linkExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      }

      const inserted = await db
        .insert(teamMembers)
        .values({
          username,
          displayName,
          title: String(req.body?.title || "Jamoa a'zosi").trim().slice(0, 80),
          department: String(req.body?.department || "Boshqaruv").trim().slice(0, 60),
          role,
          passwordHash: password ? hashPassword(password) : null,
          telegramId: resolvedTgId,
          telegramUsername: resolvedTgUsername,
          pendingTelegramUsername: pendingTgUsername,
          telegramLinkCode: linkCode,
          telegramLinkExpiresAt: linkExpiresAt,
          isActive: true,
        })
        .returning();

      const botUsername = getTelegramBotUsername();
      const deepLink =
        linkCode && botUsername ? `https://t.me/${botUsername}?start=team_link_${linkCode}` : null;

      await logTeamAudit(
        req.teamActor!,
        "team_member_created",
        "team_members",
        inserted[0].id,
        `@${username} (${role})`
      );

      res.status(201).json({
        member: sanitizeTeamMember(inserted[0]),
        telegramLinkUrl: deepLink,
        autoResolvedFromUsername: Boolean(!directTgId && rawTgUsername && resolvedTgId),
      });
    } catch (err) {
      console.error("team member create error:", err);
      res.status(500).json({ error: "Jamoa loginini yaratib bo'lmadi." });
    }
  });

  router.patch("/members/:id", requireTeamOwner, async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "ID noto'g'ri." });

      const db = getDb();
      await ensureDatabaseReady();
      await ensureTeamSchema();

      const existingRows = await db.select().from(teamMembers).where(eq(teamMembers.id, id)).limit(1);
      if (!existingRows.length) return res.status(404).json({ error: "Xodim topilmadi." });

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof req.body?.displayName === "string" && req.body.displayName.trim()) {
        patch.displayName = req.body.displayName.trim().slice(0, 100);
      }
      if (typeof req.body?.title === "string" && req.body.title.trim()) {
        patch.title = req.body.title.trim().slice(0, 80);
      }
      if (typeof req.body?.department === "string" && req.body.department.trim()) {
        patch.department = req.body.department.trim().slice(0, 60);
      }
      if (VALID_TEAM_ROLES.has(req.body?.role)) patch.role = req.body.role;
      if (typeof req.body?.isActive === "boolean") patch.isActive = req.body.isActive;
      if (typeof req.body?.newPassword === "string" && req.body.newPassword.trim()) {
        const np = req.body.newPassword.trim();
        const pwErr = validateStrongTeamPassword(np);
        if (pwErr) {
          return res.status(400).json({ error: pwErr });
        }
        patch.passwordHash = hashPassword(np);
        patch.failedLoginAttempts = 0;
        patch.lockedUntil = null;
      }

      if (req.body?.unlinkTelegram === true) {
        patch.telegramId = null;
        patch.telegramUsername = null;
        patch.pendingTelegramUsername = null;
        patch.telegramLinkCode = null;
        patch.telegramLinkExpiresAt = null;
      } else {
        if (req.body?.telegramId !== undefined && req.body.telegramId !== "") {
          const cleanId = sanitizeTelegramId(req.body.telegramId);
          if (!cleanId) return res.status(400).json({ error: "Telegram ID faqat raqamlardan iborat bo'lsin." });
          const tgConflict = await db
            .select({ id: teamMembers.id, username: teamMembers.username })
            .from(teamMembers)
            .where(and(eq(teamMembers.telegramId, cleanId)))
            .limit(1);
          if (tgConflict[0] && tgConflict[0].id !== id) {
            return res.status(409).json({
              error: `Bu Telegram ID allaqachon @${tgConflict[0].username} loginiga ulangan.`,
            });
          }
          patch.telegramId = cleanId;
          patch.pendingTelegramUsername = null;
          patch.telegramLinkCode = null;
          patch.telegramLinkExpiresAt = null;
        } else if (req.body?.telegramUsername !== undefined && String(req.body.telegramUsername).trim()) {
          const rawU = sanitizeTelegramUsername(req.body.telegramUsername);
          if (!rawU) return res.status(400).json({ error: "Telegram @username noto'g'ri." });
          const matchedUsers = await db
            .select({ telegramId: users.telegramId, telegramUsername: users.telegramUsername })
            .from(users)
            .where(ilike(users.telegramUsername, rawU))
            .limit(1);
          if (matchedUsers[0]?.telegramId) {
            const tgConflict = await db
              .select({ id: teamMembers.id, username: teamMembers.username })
              .from(teamMembers)
              .where(eq(teamMembers.telegramId, matchedUsers[0].telegramId))
              .limit(1);
            if (tgConflict[0] && tgConflict[0].id !== id) {
              return res.status(409).json({
                error: `Bu Telegram hisobi allaqachon @${tgConflict[0].username} loginiga ulangan.`,
              });
            }
            patch.telegramId = matchedUsers[0].telegramId;
            patch.telegramUsername = matchedUsers[0].telegramUsername || rawU;
            patch.pendingTelegramUsername = null;
            patch.telegramLinkCode = null;
            patch.telegramLinkExpiresAt = null;
          } else {
            patch.pendingTelegramUsername = rawU.toLowerCase();
          }
        }
      }

      const updated = await db
        .update(teamMembers)
        .set(patch)
        .where(eq(teamMembers.id, id))
        .returning();

      await logTeamAudit(req.teamActor!, "team_member_updated", "team_members", id, updated[0].username);
      res.json({ member: sanitizeTeamMember(updated[0]) });
    } catch (err) {
      console.error("team member patch error:", err);
      res.status(500).json({ error: "Xodim ma'lumotlarini yangilab bo'lmadi." });
    }
  });

  // Generate fresh 1-tap Telegram bot link URL for any member (Owner) or self
  router.post("/members/:id/telegram-link", async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const id = req.params.id === "me" ? req.teamActor?.memberId : Number(req.params.id);
      if (!id || !Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Jamoa a'zosi ID topilmadi." });
      }
      if (req.teamActor!.role !== "owner" && req.teamActor!.memberId !== id) {
        return res.status(403).json({ error: "Faqat o'z hisobingiz yoki Owner havola yarata oladi." });
      }
      const botUsername = getTelegramBotUsername();
      if (!isTelegramConfigured() || !botUsername) {
        return res.status(400).json({ error: "Telegram bot hali sozlanmagan." });
      }

      await ensureDatabaseReady();
      await ensureTeamSchema();
      const code = crypto.randomBytes(6).toString("hex");
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

      const updated = await getDb()
        .update(teamMembers)
        .set({
          telegramLinkCode: code,
          telegramLinkExpiresAt: expiresAt,
          updatedAt: new Date(),
        })
        .where(eq(teamMembers.id, id))
        .returning();

      if (!updated.length) return res.status(404).json({ error: "Xodim topilmadi." });
      res.json({
        member: sanitizeTeamMember(updated[0]),
        telegramLinkUrl: `https://t.me/${botUsername}?start=team_link_${code}`,
        expiresAt,
      });
    } catch (err) {
      console.error("team member telegram-link error:", err);
      res.status(500).json({ error: "Ulash havolasini yaratib bo'lmadi." });
    }
  });

  // Self-service Member 2FA Authenticator (TOTP) QR setup (stored in totpPendingSecret until verified)
  router.post("/members/me/otp/totp/setup", async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const actor = req.teamActor!;
      if (!actor.memberId) {
        return res.status(400).json({
          error: "Master Admin 2FA sozlamalari Admin CRM (/admin) panelida boshqariladi.",
        });
      }
      await ensureDatabaseReady();
      await ensureTeamSchema();
      const db = getDb();
      const rows = await db
        .select()
        .from(teamMembers)
        .where(eq(teamMembers.id, actor.memberId))
        .limit(1);
      const m = rows[0];
      if (!m || !m.isActive) return res.status(404).json({ error: "Xodim profili topilmadi." });

      const secret = generateTotpSecret(20);
      const otpauthUrl = buildTotpUri({
        issuer: "SweetTeam HQ",
        label: `@${m.username}`,
        secret,
      });

      let qrDataUrl: string | null = null;
      try {
        qrDataUrl = await QRCode.toDataURL(otpauthUrl, {
          width: 220,
          margin: 1,
          color: { dark: "#0F172A", light: "#FFFFFF" },
        });
      } catch (qrErr) {
        console.warn("Team TOTP QR gen warning:", qrErr);
      }

      await db
        .update(teamMembers)
        .set({ totpPendingSecret: secret, updatedAt: new Date() })
        .where(eq(teamMembers.id, m.id));

      let telegramSent = false;
      if (m.telegramId && isTelegramConfigured()) {
        telegramSent = Boolean(
          await sendTelegramMessage(
            m.telegramId,
            `🔐 <b>SweetTeam — Google Authenticator Sozlash Kaliti</b>\n\n👤 <b>Hisob:</b> @${escapeTelegramHtml(m.username)}\n🔑 <b>Secret Key:</b> <code>${secret}</code>\n\nIlovada ushbu kalitni kiriting yoki ekrandagi QR kodni skanerlang.`
          )
        );
      }

      res.json({
        secret,
        otpauthUrl,
        qrDataUrl,
        telegramSent,
      });
    } catch (err) {
      console.error("team totp setup error:", err);
      res.status(500).json({ error: "Authenticator QR kodini yaratib bo'lmadi." });
    }
  });

  // Self-service Member Verify & Enable TOTP
  router.post("/members/me/otp/totp/verify-enable", async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const actor = req.teamActor!;
      if (!actor.memberId) {
        return res.status(400).json({ error: "Faqat jamoa a'zosi hisobi uchun." });
      }
      const code =
        typeof req.body?.code === "string" ? req.body.code.replace(/\s+/g, "").trim() : "";
      if (!/^\d{6}$/.test(code)) {
        return res.status(400).json({ error: "Authenticator ilovasidagi 6 xonali kodni kiriting." });
      }

      await ensureDatabaseReady();
      await ensureTeamSchema();
      const db = getDb();
      const rows = await db
        .select()
        .from(teamMembers)
        .where(eq(teamMembers.id, actor.memberId))
        .limit(1);
      const m = rows[0];
      if (!m || !m.isActive) return res.status(404).json({ error: "Xodim topilmadi." });

      const candidateSecret = m.totpPendingSecret || m.totpSecret;
      if (!candidateSecret) {
        return res.status(400).json({ error: "Avval Authenticator QR sozlashni boshlang." });
      }
      if (!safeVerifyTeamTotp(candidateSecret, code)) {
        return res.status(401).json({ error: "6 xonali kod noto'g'ri yoki muddati o'tgan." });
      }

      const nextMethod: TeamOtpMethod =
        m.otpEnabled && (m.otpMethod === "telegram" || m.otpMethod === "both") ? "both" : "totp";

      const updated = await db
        .update(teamMembers)
        .set({
          totpSecret: candidateSecret,
          totpPendingSecret: null,
          otpEnabled: true,
          otpMethod: nextMethod,
          updatedAt: new Date(),
        })
        .where(eq(teamMembers.id, m.id))
        .returning();

      await logTeamAudit(actor, "team_totp_enabled", "team_members", m.id, `Method: ${nextMethod}`);
      res.json({
        member: sanitizeTeamMember(updated[0]),
        actor: buildTeamMemberActorPayload(updated[0]),
      });
    } catch (err) {
      console.error("team totp verify-enable error:", err);
      res.status(500).json({ error: "2FA ni yoqib bo'lmadi." });
    }
  });

  // Self-service Member OTP Configuration (enable/switch Telegram | Authenticator | Both; verified disable)
  router.post("/members/me/otp/config", async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const actor = req.teamActor!;
      if (!actor.memberId) {
        return res.status(400).json({
          error: "Master Admin OTP sozlamalari Admin CRM (/admin) panelida boshqariladi.",
        });
      }
      const enabled = Boolean(req.body?.enabled);
      const requestedMethod = normalizeTeamOtpMethod(req.body?.method);
      const currentPassword =
        typeof req.body?.currentPassword === "string" ? req.body.currentPassword.trim() : "";
      const otpCode =
        typeof req.body?.otpCode === "string" ? req.body.otpCode.replace(/\s+/g, "").trim() : "";

      await ensureDatabaseReady();
      await ensureTeamSchema();
      const db = getDb();
      const rows = await db
        .select()
        .from(teamMembers)
        .where(eq(teamMembers.id, actor.memberId))
        .limit(1);
      const m = rows[0];
      if (!m || !m.isActive) return res.status(404).json({ error: "Xodim topilmadi." });

      if (!enabled) {
        let verified = false;
        if (currentPassword && m.passwordHash && verifyPassword(currentPassword, m.passwordHash)) {
          verified = true;
        }
        if (!verified && otpCode && m.totpSecret && safeVerifyTeamTotp(m.totpSecret, otpCode)) {
          verified = true;
        }
        if (!verified && !m.passwordHash && !m.totpSecret) {
          verified = true;
        }
        if (!verified) {
          return res.status(401).json({
            error: "Kirish OTP himoyasini o'chirish uchun joriy parolingiz yoki 6 xonali Authenticator kodini kiriting.",
          });
        }

        const updated = await db
          .update(teamMembers)
          .set({
            otpEnabled: false,
            updatedAt: new Date(),
          })
          .where(eq(teamMembers.id, m.id))
          .returning();
        await logTeamAudit(actor, "team_otp_disabled", "team_members", m.id);
        return res.json({
          member: sanitizeTeamMember(updated[0]),
          actor: buildTeamMemberActorPayload(updated[0]),
        });
      }

      if ((requestedMethod === "telegram" || requestedMethod === "both") && (!m.telegramId || !isTelegramConfigured())) {
        return res.status(400).json({
          error: "Telegram OTP uchun avval Telegram hisobingizni bog'lang.",
        });
      }
      if ((requestedMethod === "totp" || requestedMethod === "both") && !m.totpSecret) {
        return res.status(400).json({
          error: "Authenticator OTP uchun avval QR kod orqali Google Authenticator ni ulang.",
        });
      }

      const updated = await db
        .update(teamMembers)
        .set({
          otpEnabled: true,
          otpMethod: requestedMethod,
          updatedAt: new Date(),
        })
        .where(eq(teamMembers.id, m.id))
        .returning();

      await logTeamAudit(actor, "team_otp_configured", "team_members", m.id, `Method: ${requestedMethod}`);
      res.json({
        member: sanitizeTeamMember(updated[0]),
        actor: buildTeamMemberActorPayload(updated[0]),
      });
    } catch (err) {
      console.error("team otp config error:", err);
      res.status(500).json({ error: "OTP sozlamalarini saqlab bo'lmadi." });
    }
  });

  // Self-service Member Strong Password Change
  router.post("/members/me/password", async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const actor = req.teamActor!;
      if (!actor.memberId) {
        return res.status(400).json({
          error: "Master Admin parolini Admin CRM (/admin) panelida yangilang.",
        });
      }
      const currentPassword =
        typeof req.body?.currentPassword === "string" ? req.body.currentPassword.trim() : "";
      const newPassword =
        typeof req.body?.newPassword === "string" ? req.body.newPassword.trim() : "";

      const pwErr = validateStrongTeamPassword(newPassword);
      if (pwErr) {
        return res.status(400).json({ error: pwErr });
      }

      await ensureDatabaseReady();
      await ensureTeamSchema();
      const db = getDb();
      const rows = await db
        .select()
        .from(teamMembers)
        .where(eq(teamMembers.id, actor.memberId))
        .limit(1);
      const m = rows[0];
      if (!m || !m.isActive) return res.status(404).json({ error: "Xodim topilmadi." });

      if (m.passwordHash) {
        if (!currentPassword || !verifyPassword(currentPassword, m.passwordHash)) {
          return res.status(401).json({ error: "Amaldagi parolingiz noto'g'ri." });
        }
      }

      await db
        .update(teamMembers)
        .set({
          passwordHash: hashPassword(newPassword),
          failedLoginAttempts: 0,
          lockedUntil: null,
          updatedAt: new Date(),
        })
        .where(eq(teamMembers.id, m.id));

      await logTeamAudit(actor, "team_password_changed", "team_members", m.id);
      if (m.telegramId && isTelegramConfigured()) {
        void sendTelegramMessage(
          m.telegramId,
          `🔒 <b>SweetTeam — Parolingiz Yangilandi</b>\n\n@${escapeTelegramHtml(m.username)} hisobi paroli yangilandi.`
        );
      }
      res.json({ ok: true, message: "Parolingiz muvaffaqiyatli yangilandi." });
    } catch (err) {
      console.error("team member password change error:", err);
      res.status(500).json({ error: "Parolni yangilab bo'lmadi." });
    }
  });

  router.delete("/members/:id", requireTeamOwner, async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "ID noto'g'ri." });
      await ensureDatabaseReady();
      await ensureTeamSchema();
      await getDb().delete(teamMembers).where(eq(teamMembers.id, id));
      await logTeamAudit(req.teamActor!, "team_member_deleted", "team_members", id);
      res.json({ deleted: true });
    } catch (err) {
      console.error("team member delete error:", err);
      res.status(500).json({ error: "Xodimni o'chirib bo'lmadi." });
    }
  });

  // ============================================================
  // TEAM MEMBER SELF-PROFILE & SHORT JOURNALS
  // ============================================================
  const JOURNAL_CATEGORIES = new Set(["update", "decision", "blocker", "idea", "win"]);
  const JOURNAL_VISIBILITIES = new Set(["team", "private"]);

  router.patch("/me/profile", async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const actor = req.teamActor!;
      if (!actor.memberId) {
        return res.status(400).json({
          error:
            "Bu hisob tizim admini (Master Admin) sessiyasi. O'zingizga shaxsiy profil ochish uchun Jamoa bo'limida a'zo yarating.",
        });
      }
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      await ensureDatabaseReady();
      await ensureTeamSchema();

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof req.body?.displayName === "string" && req.body.displayName.trim()) {
        patch.displayName = req.body.displayName.trim().slice(0, 80);
      }
      if (typeof req.body?.title === "string") {
        patch.title = (req.body.title.trim() || "Jamoa a'zosi").slice(0, 80);
      }
      if (typeof req.body?.department === "string") {
        patch.department = (req.body.department.trim() || "Boshqaruv").slice(0, 60);
      }
      if (req.body?.bio !== undefined) {
        patch.bio =
          typeof req.body.bio === "string" && req.body.bio.trim()
            ? req.body.bio.trim().slice(0, 400)
            : null;
      }
      if (req.body?.journalTitle !== undefined) {
        patch.journalTitle =
          typeof req.body.journalTitle === "string" && req.body.journalTitle.trim()
            ? req.body.journalTitle.trim().slice(0, 100)
            : null;
      }
      if (req.body?.statusNote !== undefined) {
        patch.statusNote =
          typeof req.body.statusNote === "string" && req.body.statusNote.trim()
            ? req.body.statusNote.trim().slice(0, 120)
            : null;
      }
      if (req.body?.founderQuote !== undefined) {
        patch.founderQuote =
          typeof req.body.founderQuote === "string" && req.body.founderQuote.trim()
            ? req.body.founderQuote.trim().slice(0, 260)
            : null;
      }
      if (req.body?.websiteUrl !== undefined) {
        patch.websiteUrl = sanitizeWebsiteUrl(req.body.websiteUrl);
      }
      if (req.body?.instagramUrl !== undefined) {
        patch.instagramUrl = sanitizeSocialUrl(req.body.instagramUrl, "instagram");
      }
      if (req.body?.linkedinUrl !== undefined) {
        patch.linkedinUrl = sanitizeSocialUrl(req.body.linkedinUrl, "linkedin");
      }
      if (req.body?.youtubeUrl !== undefined) {
        patch.youtubeUrl = sanitizeSocialUrl(req.body.youtubeUrl, "youtube");
      }
      if (req.body?.contactEmail !== undefined) {
        patch.contactEmail = sanitizeEmail(req.body.contactEmail);
      }
      if (req.body?.contactPhone !== undefined) {
        patch.contactPhone = sanitizePhone(req.body.contactPhone);
      }
      if (typeof req.body?.isPublicProfile === "boolean") {
        patch.isPublicProfile = req.body.isPublicProfile;
      }
      if (req.body?.avatarUrl !== undefined) {
        if (req.body.avatarUrl === null || req.body.avatarUrl === "") {
          patch.avatarUrl = null;
        } else if (typeof req.body.avatarUrl === "string") {
          const safe = sanitizeAssetUrl(req.body.avatarUrl, "");
          if (safe) patch.avatarUrl = safe;
        }
      }

      const updated = await getDb()
        .update(teamMembers)
        .set(patch)
        .where(eq(teamMembers.id, actor.memberId))
        .returning();

      if (!updated.length) {
        return res.status(404).json({ error: "Profil topilmadi." });
      }
      await logTeamAudit(actor, "team_profile_updated", "team_members", actor.memberId);
      res.json({ member: sanitizeTeamMember(updated[0]) });
    } catch (err) {
      console.error("team me profile update error:", err);
      res.status(500).json({ error: "Profilni saqlab bo'lmadi." });
    }
  });

  // Upload authenticated team member's own avatar (PNG/JPG/WebP/GIF only, NO SVG)
  router.post("/me/avatar", async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const actor = req.teamActor!;
      if (!actor.memberId) {
        return res.status(400).json({
          error: "Avval Jamoa bo'limida o'zingiz uchun a'zo profilini yarating.",
        });
      }
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      const dataBase64 = typeof req.body?.dataBase64 === "string" ? req.body.dataBase64.trim() : "";
      const rawMime = typeof req.body?.contentType === "string" ? req.body.contentType.trim().toLowerCase() : "";
      const originalName = typeof req.body?.originalName === "string" ? req.body.originalName.trim() : "avatar.png";
      const ALLOWED_AVATAR_MIMES = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"]);
      if (!dataBase64 || !ALLOWED_AVATAR_MIMES.has(rawMime)) {
        return res.status(400).json({
          error: "Faqat PNG, JPG, WEBP yoki GIF formatdagi rasm qabul qilinadi (SVG ruxsat etilmaydi).",
        });
      }
      const base64Body = dataBase64.includes(",") ? dataBase64.split(",")[1] || "" : dataBase64;
      const buffer = Buffer.from(base64Body, "base64");
      if (buffer.length < 32 || buffer.length > 3 * 1024 * 1024) {
        return res.status(400).json({ error: "Rasm hajmi 3 MB dan oshmasligi kerak." });
      }
      if (!isValidBinarySignature(buffer, rawMime)) {
        return res.status(400).json({ error: "Fayl formati tekshiruvdan o'tmadi." });
      }

      let storedUrl = "";
      if (isBlobConfigured()) {
        try {
          const uploaded = await uploadImageToBlob({
            dataBase64,
            contentType: rawMime === "image/jpg" ? "image/jpeg" : rawMime,
            originalName: originalName.slice(0, 80),
            purpose: "avatar",
          });
          storedUrl = uploaded.url;
        } catch (blobErr) {
          console.warn("Team avatar Blob upload failed, falling back to DB:", blobErr);
        }
      }

      if (!storedUrl) {
        if (buffer.length > 480 * 1024) {
          return res.status(400).json({
            error: "Rasm hajmi katta. Kichikroq rasm tanlang (480 KB gacha).",
          });
        }
        const normalizedMime = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
        storedUrl = `data:${normalizedMime};base64,${buffer.toString("base64")}`;
      }

      await ensureDatabaseReady();
      await ensureTeamSchema();
      const updated = await getDb()
        .update(teamMembers)
        .set({ avatarUrl: storedUrl, updatedAt: new Date() })
        .where(eq(teamMembers.id, actor.memberId))
        .returning();

      if (!updated.length) return res.status(404).json({ error: "Profil topilmadi." });
      res.json({ avatarUrl: storedUrl, member: sanitizeTeamMember(updated[0]) });
    } catch (err) {
      console.error("team me avatar upload error:", err);
      res.status(500).json({ error: "Profil rasmini yuklab bo'lmadi." });
    }
  });

  // Sync authenticated team member's avatar directly from their linked Telegram profile photo
  router.post("/me/avatar/telegram", async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const actor = req.teamActor!;
      if (!actor.memberId) {
        return res.status(400).json({
          error: "Avval Jamoa bo'limida o'zingiz uchun a'zo profilini yarating.",
        });
      }
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      const botToken = getTelegramBotToken();
      if (!botToken) {
        return res.status(400).json({ error: "Telegram bot tokeni sozlanmagan." });
      }

      await ensureDatabaseReady();
      await ensureTeamSchema();
      const db = getDb();
      const found = await db
        .select()
        .from(teamMembers)
        .where(eq(teamMembers.id, actor.memberId))
        .limit(1);
      if (!found.length) return res.status(404).json({ error: "Profil topilmadi." });
      const member = found[0];
      if (!member.telegramId) {
        return res.status(400).json({
          error: "Telegram hisobingiz hali ulanmagan. Rasmni qurilmadan yuklang yoki avval Telegramni ulang.",
        });
      }

      const photosResp = await fetch(
        `https://api.telegram.org/bot${botToken}/getUserProfilePhotos?user_id=${encodeURIComponent(
          member.telegramId
        )}&limit=1`,
        { signal: AbortSignal.timeout(7000) }
      );
      if (!photosResp.ok) {
        return res.status(502).json({ error: "Telegramdan profil rasmini olib bo'lmadi." });
      }
      const photosJson = (await photosResp.json()) as {
        ok?: boolean;
        result?: { total_count?: number; photos?: Array<Array<{ file_id: string }>> };
      };
      const sizes = photosJson?.result?.photos?.[0];
      if (!sizes || !sizes.length) {
        return res.status(404).json({
          error: "Telegram profilingizda ochiq rasm topilmadi (yoki maxfiylik yopiq).",
        });
      }
      const best = sizes[sizes.length - 1];
      const fileMetaResp = await fetch(
        `https://api.telegram.org/bot${botToken}/getFile?file_id=${encodeURIComponent(best.file_id)}`,
        { signal: AbortSignal.timeout(7000) }
      );
      if (!fileMetaResp.ok) {
        return res.status(502).json({ error: "Telegram fayl havolasini olib bo'lmadi." });
      }
      const fileMeta = (await fileMetaResp.json()) as { result?: { file_path?: string } };
      const filePath = fileMeta?.result?.file_path;
      if (!filePath) {
        return res.status(502).json({ error: "Telegram rasm manzili topilmadi." });
      }

      const dlResp = await fetch(`https://api.telegram.org/file/bot${botToken}/${filePath}`, {
        signal: AbortSignal.timeout(9000),
      });
      if (!dlResp.ok) {
        return res.status(502).json({ error: "Telegram rasmini yuklab olib bo'lmadi." });
      }
      const arrayBuf = await dlResp.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      const mime = filePath.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
      if (buffer.length < 32 || !isValidBinarySignature(buffer, mime)) {
        return res.status(400).json({ error: "Telegram rasm formati qo'llab-quvvatlanmaydi." });
      }
      const dataBase64 = `data:${mime};base64,${buffer.toString("base64")}`;

      let storedUrl = "";
      if (isBlobConfigured()) {
        try {
          const uploaded = await uploadImageToBlob({
            dataBase64,
            contentType: mime,
            originalName: `tg-${member.username}.${mime === "image/png" ? "png" : "jpg"}`,
            purpose: "avatar",
          });
          storedUrl = uploaded.url;
        } catch (blobErr) {
          console.warn("Telegram avatar Blob upload failed, falling back to DB:", blobErr);
        }
      }
      if (!storedUrl) {
        if (buffer.length > 480 * 1024) {
          return res.status(400).json({ error: "Telegram rasmi juda katta, qurilmadan yuklang." });
        }
        storedUrl = dataBase64;
      }

      const updated = await db
        .update(teamMembers)
        .set({ avatarUrl: storedUrl, updatedAt: new Date() })
        .where(eq(teamMembers.id, actor.memberId))
        .returning();

      res.json({ avatarUrl: storedUrl, member: sanitizeTeamMember(updated[0]) });
    } catch (err) {
      console.error("team me telegram avatar sync error:", err);
      res.status(500).json({ error: "Telegram rasmini sinxronlab bo'lmadi." });
    }
  });

  // ============================================================
  // PERSONAL EXECUTIVE DASHBOARD INSIDE /group ("O'z dashboardim")
  // ============================================================
  router.get("/me/dashboard", async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const actor = req.teamActor!;
      if (!isDatabaseConfigured()) {
        return res.json({
          dbConnected: false,
          actor,
          profile: null,
          company: DEFAULT_COMPANY_PROFILE,
          boxes: [],
          inquiries: [],
          unreadCount: 0,
          journalEntries: [],
          announcements: [],
          tariffs: [],
          telegramConfigured: isTelegramConfigured(),
          botUsername: getTelegramBotUsername() || null,
        });
      }

      await ensureDatabaseReady();
      await ensureTeamSchema();
      const db = getDb();

      const [
        company,
        profileRows,
        boxesRows,
        inquiriesRows,
        journalRows,
        announcementRows,
        tariffRows,
      ] = await Promise.all([
        getCompanyProfile(true),
        actor.memberId
          ? db.select().from(teamMembers).where(eq(teamMembers.id, actor.memberId)).limit(1)
          : Promise.resolve([]),
        actor.memberId
          ? db
              .select()
              .from(teamMemberBoxes)
              .where(eq(teamMemberBoxes.memberId, actor.memberId))
              .orderBy(teamMemberBoxes.sortOrder, teamMemberBoxes.id)
          : Promise.resolve([]),
        actor.role === "owner"
          ? db.select().from(teamInquiries).orderBy(desc(teamInquiries.createdAt)).limit(100)
          : db
              .select()
              .from(teamInquiries)
              .where(eq(teamInquiries.targetMemberUsername, actor.username))
              .orderBy(desc(teamInquiries.createdAt))
              .limit(100),
        actor.memberId
          ? db
              .select()
              .from(teamJournalEntries)
              .where(eq(teamJournalEntries.memberId, actor.memberId))
              .orderBy(desc(teamJournalEntries.entryDate), desc(teamJournalEntries.createdAt))
              .limit(60)
          : db
              .select()
              .from(teamJournalEntries)
              .where(eq(teamJournalEntries.authorUsername, actor.username))
              .orderBy(desc(teamJournalEntries.entryDate), desc(teamJournalEntries.createdAt))
              .limit(60),
        actor.role === "owner"
          ? db
              .select()
              .from(teamAnnouncements)
              .orderBy(desc(teamAnnouncements.isPinned), desc(teamAnnouncements.publishedDate), desc(teamAnnouncements.createdAt))
              .limit(60)
          : actor.memberId
          ? db
              .select()
              .from(teamAnnouncements)
              .where(eq(teamAnnouncements.authorMemberId, actor.memberId))
              .orderBy(desc(teamAnnouncements.isPinned), desc(teamAnnouncements.publishedDate), desc(teamAnnouncements.createdAt))
              .limit(60)
          : Promise.resolve([]),
        actor.role !== "viewer"
          ? db.select().from(teamTariffs).orderBy(teamTariffs.sortOrder, teamTariffs.id)
          : Promise.resolve([]),
      ]);

      const unreadCount = inquiriesRows.filter((i) => i.status === "new").length;

      res.json({
        dbConnected: true,
        actor,
        profile: profileRows[0] ? sanitizeTeamMember(profileRows[0]) : null,
        company,
        boxes: boxesRows,
        inquiries: inquiriesRows,
        unreadCount,
        journalEntries: journalRows,
        announcements: announcementRows,
        tariffs: tariffRows,
        telegramConfigured: isTelegramConfigured(),
        botUsername: getTelegramBotUsername() || null,
      });
    } catch (err) {
      console.error("team me dashboard error:", err);
      res.status(500).json({ error: "Shaxsiy dashboardni yuklab bo'lmadi." });
    }
  });

  router.post("/me/boxes", async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const actor = req.teamActor!;
      if (!actor.memberId) {
        return res.status(400).json({
          error: "Avval shaxsiy jamoa profilini yarating yoki a'zo hisobingiz bilan kiring.",
        });
      }
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      const title = typeof req.body?.title === "string" ? req.body.title.trim().slice(0, 120) : "";
      const body = typeof req.body?.body === "string" ? req.body.body.trim().slice(0, 1500) : "";
      const category =
        typeof req.body?.category === "string" && req.body.category.trim()
          ? req.body.category.trim().slice(0, 40)
          : "Yo‘nalish";
      const linkLabel =
        typeof req.body?.linkLabel === "string" && req.body.linkLabel.trim()
          ? req.body.linkLabel.trim().slice(0, 60)
          : null;
      const rawLinkUrl = typeof req.body?.linkUrl === "string" ? req.body.linkUrl.trim() : "";
      let linkUrl: string | null = null;
      if (rawLinkUrl) {
        linkUrl = sanitizeWebsiteUrl(rawLinkUrl);
        if (!linkUrl) {
          return res.status(400).json({
            error: "Havola https:// yoki domen ko'rinishida to'g'ri kiritilishi kerak.",
          });
        }
      }

      if (title.length < 2) {
        return res.status(400).json({ error: "Quti sarlavhasi kamida 2 ta belgi bo'lsin." });
      }
      if (body.length < 2) {
        return res.status(400).json({ error: "Quti matnini kiriting." });
      }

      await ensureDatabaseReady();
      await ensureTeamSchema();
      const inserted = await getDb()
        .insert(teamMemberBoxes)
        .values({
          memberId: actor.memberId,
          title,
          category,
          body,
          linkLabel,
          linkUrl,
          isVisible: req.body?.isVisible !== false,
          sortOrder: Number.isFinite(Number(req.body?.sortOrder)) ? Math.round(Number(req.body.sortOrder)) : 0,
        })
        .returning();

      await logTeamAudit(actor, "team_member_box_created", "team_member_boxes", inserted[0].id, title);
      res.status(201).json({ box: inserted[0] });
    } catch (err) {
      console.error("team me box create error:", err);
      res.status(500).json({ error: "Qutini saqlab bo'lmadi." });
    }
  });

  router.patch("/me/boxes/:id", async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const actor = req.teamActor!;
      if (!actor.memberId) {
        return res.status(400).json({ error: "Shaxsiy profil topilmadi." });
      }
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "ID noto'g'ri." });
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof req.body?.title === "string") {
        const cleanTitle = req.body.title.trim().slice(0, 120);
        if (cleanTitle.length < 2) {
          return res.status(400).json({ error: "Quti sarlavhasi kamida 2 ta belgi bo'lsin." });
        }
        patch.title = cleanTitle;
      }
      if (typeof req.body?.body === "string") {
        const cleanBody = req.body.body.trim().slice(0, 1500);
        if (cleanBody.length < 2) {
          return res.status(400).json({ error: "Quti matnini kiriting." });
        }
        patch.body = cleanBody;
      }
      if (typeof req.body?.category === "string") {
        patch.category = req.body.category.trim().slice(0, 40) || "Yo‘nalish";
      }
      if (req.body?.linkLabel !== undefined) {
        patch.linkLabel =
          typeof req.body.linkLabel === "string" && req.body.linkLabel.trim()
            ? req.body.linkLabel.trim().slice(0, 60)
            : null;
      }
      if (req.body?.linkUrl !== undefined) {
        const rawUrl = typeof req.body.linkUrl === "string" ? req.body.linkUrl.trim() : "";
        if (!rawUrl) {
          patch.linkUrl = null;
        } else {
          const validUrl = sanitizeWebsiteUrl(rawUrl);
          if (!validUrl) {
            return res.status(400).json({
              error: "Havola https:// yoki domen ko'rinishida to'g'ri kiritilishi kerak.",
            });
          }
          patch.linkUrl = validUrl;
        }
      }
      if (typeof req.body?.isVisible === "boolean") {
        patch.isVisible = req.body.isVisible;
      }
      if (req.body?.sortOrder !== undefined && Number.isFinite(Number(req.body.sortOrder))) {
        patch.sortOrder = Math.round(Number(req.body.sortOrder));
      }

      await ensureDatabaseReady();
      await ensureTeamSchema();
      const updated = await getDb()
        .update(teamMemberBoxes)
        .set(patch)
        .where(and(eq(teamMemberBoxes.id, id), eq(teamMemberBoxes.memberId, actor.memberId)))
        .returning();

      if (!updated.length) {
        return res.status(404).json({ error: "Quti topilmadi yoki ruxsat yo'q." });
      }
      await logTeamAudit(actor, "team_member_box_updated", "team_member_boxes", id);
      res.json({ box: updated[0] });
    } catch (err) {
      console.error("team me box update error:", err);
      res.status(500).json({ error: "Qutini yangilab bo'lmadi." });
    }
  });

  router.delete("/me/boxes/:id", async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const actor = req.teamActor!;
      if (!actor.memberId) {
        return res.status(400).json({ error: "Shaxsiy profil topilmadi." });
      }
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "ID noto'g'ri." });
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      await ensureDatabaseReady();
      await ensureTeamSchema();
      const deleted = await getDb()
        .delete(teamMemberBoxes)
        .where(and(eq(teamMemberBoxes.id, id), eq(teamMemberBoxes.memberId, actor.memberId)))
        .returning({ id: teamMemberBoxes.id });
      if (!deleted.length) {
        return res.status(404).json({ error: "Quti topilmadi yoki ruxsat yo'q." });
      }
      await logTeamAudit(actor, "team_member_box_deleted", "team_member_boxes", id);
      res.json({ deleted: true });
    } catch (err) {
      console.error("team me box delete error:", err);
      res.status(500).json({ error: "Qutini o'chirib bo'lmadi." });
    }
  });

  router.get("/journals", async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      if (!isDatabaseConfigured()) {
        return res.json({ entries: [], memberProfiles: [], dbConnected: false });
      }
      await ensureDatabaseReady();
      await ensureTeamSchema();
      const db = getDb();
      const actor = req.teamActor!;

      const filterMemberIdRaw = req.query.memberId ? Number(req.query.memberId) : null;
      const filterCategory =
        typeof req.query.category === "string" && JOURNAL_CATEGORIES.has(req.query.category)
          ? req.query.category
          : null;
      const searchQ = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";

      const [memberRows, rawEntries] = await Promise.all([
        db.select().from(teamMembers).orderBy(teamMembers.id),
        db
          .select()
          .from(teamJournalEntries)
          .where(
            actor.memberId
              ? or(
                  eq(teamJournalEntries.visibility, "team"),
                  eq(teamJournalEntries.memberId, actor.memberId)
                )
              : or(
                  eq(teamJournalEntries.visibility, "team"),
                  eq(teamJournalEntries.authorUsername, actor.username)
                )
          )
          .orderBy(desc(teamJournalEntries.entryDate), desc(teamJournalEntries.createdAt))
          .limit(200),
      ]);

      const countsByMember = new Map<number, number>();
      for (const entry of rawEntries) {
        if (entry.memberId) {
          countsByMember.set(entry.memberId, (countsByMember.get(entry.memberId) || 0) + 1);
        }
      }

      const entries = rawEntries.filter((entry) => {
        if (filterMemberIdRaw && Number.isInteger(filterMemberIdRaw) && filterMemberIdRaw > 0) {
          if (entry.memberId !== filterMemberIdRaw) return false;
        }
        if (filterCategory && entry.category !== filterCategory) return false;
        if (searchQ) {
          const hay = `${entry.title} ${entry.body} ${entry.authorName} ${entry.authorDepartment}`.toLowerCase();
          if (!hay.includes(searchQ)) return false;
        }
        return true;
      });

      const memberProfiles = memberRows.map((m) => ({
        ...sanitizeTeamMember(m),
        entryCount: countsByMember.get(m.id) || 0,
      }));

      res.json({ entries, memberProfiles, dbConnected: true });
    } catch (err) {
      console.error("team journals list error:", err);
      res.status(500).json({ error: "Jurnallarni yuklab bo'lmadi." });
    }
  });

  router.post("/journals", async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      const actor = req.teamActor!;
      const title = typeof req.body?.title === "string" ? req.body.title.trim().slice(0, 140) : "";
      const body = typeof req.body?.body === "string" ? req.body.body.trim().slice(0, 2000) : "";
      if (!title || !body) {
        return res.status(400).json({ error: "Sarlavha va qisqa yozuv matnini kiriting." });
      }
      const rawCat = typeof req.body?.category === "string" ? req.body.category.trim() : "update";
      const category = JOURNAL_CATEGORIES.has(rawCat) ? rawCat : "update";
      const rawVis = typeof req.body?.visibility === "string" ? req.body.visibility.trim() : "team";
      const visibility = JOURNAL_VISIBILITIES.has(rawVis) ? rawVis : "team";
      const rawDate = typeof req.body?.entryDate === "string" ? req.body.entryDate.trim() : "";
      const entryDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
        ? rawDate
        : new Date().toISOString().slice(0, 10);

      await ensureDatabaseReady();
      await ensureTeamSchema();
      const db = getDb();

      let authorDepartment = "Boshqaruv";
      if (actor.memberId) {
        const mRows = await db
          .select({ department: teamMembers.department })
          .from(teamMembers)
          .where(eq(teamMembers.id, actor.memberId))
          .limit(1);
        if (mRows[0]?.department) authorDepartment = mRows[0].department;
      }

      const inserted = await db
        .insert(teamJournalEntries)
        .values({
          memberId: actor.memberId || null,
          authorUsername: actor.username,
          authorName: actor.displayName,
          authorDepartment,
          authorRole: actor.role,
          title,
          body,
          entryDate,
          category,
          visibility,
          isPublic: visibility === "team" ? Boolean(req.body?.isPublic) : false,
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        .returning();

      await logTeamAudit(actor, "team_journal_created", "team_journal_entries", inserted[0].id, title);
      res.status(201).json({ entry: inserted[0] });
    } catch (err) {
      console.error("team journal create error:", err);
      res.status(500).json({ error: "Jurnal yozuvini saqlab bo'lmadi." });
    }
  });

  router.patch("/journals/:id", async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "ID noto'g'ri." });
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      await ensureDatabaseReady();
      await ensureTeamSchema();
      const db = getDb();
      const actor = req.teamActor!;

      const existing = await db
        .select()
        .from(teamJournalEntries)
        .where(eq(teamJournalEntries.id, id))
        .limit(1);
      if (!existing.length) return res.status(404).json({ error: "Yozuv topilmadi." });
      const row = existing[0];
      const isAuthor = actor.memberId
        ? row.memberId === actor.memberId
        : row.authorUsername === actor.username;
      if (!isAuthor && !(actor.role === "owner" && row.visibility === "team")) {
        return res.status(403).json({ error: "Faqat muallif o'z yozuvini tahrirlashi mumkin." });
      }

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof req.body?.title === "string" && req.body.title.trim()) {
        patch.title = req.body.title.trim().slice(0, 140);
      }
      if (typeof req.body?.body === "string" && req.body.body.trim()) {
        patch.body = req.body.body.trim().slice(0, 2000);
      }
      if (typeof req.body?.category === "string" && JOURNAL_CATEGORIES.has(req.body.category)) {
        patch.category = req.body.category;
      }
      if (
        typeof req.body?.visibility === "string" &&
        JOURNAL_VISIBILITIES.has(req.body.visibility) &&
        isAuthor
      ) {
        patch.visibility = req.body.visibility;
        if (req.body.visibility === "private") {
          patch.isPublic = false;
        }
      }
      if (typeof req.body?.isPublic === "boolean") {
        const nextVis = (patch.visibility as string) || row.visibility;
        patch.isPublic = nextVis === "team" ? req.body.isPublic : false;
      }
      if (typeof req.body?.entryDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.body.entryDate)) {
        patch.entryDate = req.body.entryDate;
      }

      const updated = await db
        .update(teamJournalEntries)
        .set(patch)
        .where(eq(teamJournalEntries.id, id))
        .returning();

      res.json({ entry: updated[0] });
    } catch (err) {
      console.error("team journal update error:", err);
      res.status(500).json({ error: "Yozuvni yangilab bo'lmadi." });
    }
  });

  router.delete("/journals/:id", async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "ID noto'g'ri." });
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      await ensureDatabaseReady();
      await ensureTeamSchema();
      const db = getDb();
      const actor = req.teamActor!;

      const existing = await db
        .select()
        .from(teamJournalEntries)
        .where(eq(teamJournalEntries.id, id))
        .limit(1);
      if (!existing.length) return res.status(404).json({ error: "Yozuv topilmadi." });
      const row = existing[0];
      const isAuthor = actor.memberId
        ? row.memberId === actor.memberId
        : row.authorUsername === actor.username;
      if (!isAuthor && !(actor.role === "owner" && row.visibility === "team")) {
        return res.status(403).json({ error: "Faqat muallif o'z yozuvini o'chirishi mumkin." });
      }

      await db.delete(teamJournalEntries).where(eq(teamJournalEntries.id, id));
      await logTeamAudit(actor, "team_journal_deleted", "team_journal_entries", id);
      res.json({ deleted: true });
    } catch (err) {
      console.error("team journal delete error:", err);
      res.status(500).json({ error: "Yozuvni o'chirib bo'lmadi." });
    }
  });

  // ============================================================
  // TARIFFS (Tariflar)
  // ============================================================
  router.get("/tariffs", async (_req, res) => {
    setNoStoreHeaders(res);
    try {
      if (!isDatabaseConfigured()) return res.json({ tariffs: [], dbConnected: false });
      await ensureDatabaseReady();
      await ensureTeamSchema();
      const rows = await getDb()
        .select()
        .from(teamTariffs)
        .orderBy(teamTariffs.sortOrder, teamTariffs.id);
      res.json({ tariffs: rows, dbConnected: true });
    } catch (err) {
      console.error("team tariffs list error:", err);
      res.status(500).json({ error: "Tariflarni yuklab bo'lmadi." });
    }
  });

  router.post("/tariffs", requireTeamWriter, async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 80) : "";
      const priceLabel = typeof req.body?.priceLabel === "string" ? req.body.priceLabel.trim().slice(0, 60) : "";
      if (!name || !priceLabel) {
        return res.status(400).json({ error: "Tarif nomi va narxini kiriting." });
      }
      const featuresJson = Array.isArray(req.body?.features)
        ? req.body.features
            .map((f: unknown) => String(f || "").trim().slice(0, 140))
            .filter(Boolean)
            .slice(0, 16)
        : [];
      await ensureDatabaseReady();
      await ensureTeamSchema();
      const inserted = await getDb()
        .insert(teamTariffs)
        .values({
          name,
          priceLabel,
          billingNote: typeof req.body?.billingNote === "string" ? req.body.billingNote.trim().slice(0, 80) || null : null,
          summary: typeof req.body?.summary === "string" ? req.body.summary.trim().slice(0, 400) || null : null,
          featuresJson,
          isFeatured: Boolean(req.body?.isFeatured),
          sortOrder: Number.isFinite(Number(req.body?.sortOrder)) ? Math.round(Number(req.body.sortOrder)) : 0,
          isActive: req.body?.isActive !== false,
          createdBy: req.teamActor!.displayName,
        })
        .returning();
      await logTeamAudit(req.teamActor!, "team_tariff_created", "team_tariffs", inserted[0].id, name);
      res.status(201).json({ tariff: inserted[0] });
    } catch (err) {
      console.error("team tariff create error:", err);
      res.status(500).json({ error: "Tarifni saqlab bo'lmadi." });
    }
  });

  router.patch("/tariffs/:id", requireTeamWriter, async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "ID noto'g'ri." });
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof req.body?.name === "string" && req.body.name.trim()) {
        patch.name = req.body.name.trim().slice(0, 80);
      }
      if (typeof req.body?.priceLabel === "string" && req.body.priceLabel.trim()) {
        patch.priceLabel = req.body.priceLabel.trim().slice(0, 60);
      }
      if (req.body?.billingNote !== undefined) {
        patch.billingNote = String(req.body.billingNote || "").trim().slice(0, 80) || null;
      }
      if (req.body?.summary !== undefined) {
        patch.summary = String(req.body.summary || "").trim().slice(0, 400) || null;
      }
      if (Array.isArray(req.body?.features)) {
        patch.featuresJson = req.body.features
          .map((f: unknown) => String(f || "").trim().slice(0, 140))
          .filter(Boolean)
          .slice(0, 16);
      }
      if (typeof req.body?.isFeatured === "boolean") patch.isFeatured = req.body.isFeatured;
      if (typeof req.body?.isActive === "boolean") patch.isActive = req.body.isActive;
      if (req.body?.sortOrder !== undefined && Number.isFinite(Number(req.body.sortOrder))) {
        patch.sortOrder = Math.round(Number(req.body.sortOrder));
      }
      await ensureDatabaseReady();
      await ensureTeamSchema();
      const updated = await getDb()
        .update(teamTariffs)
        .set(patch)
        .where(eq(teamTariffs.id, id))
        .returning();
      if (!updated.length) return res.status(404).json({ error: "Tarif topilmadi." });
      res.json({ tariff: updated[0] });
    } catch (err) {
      console.error("team tariff update error:", err);
      res.status(500).json({ error: "Tarifni yangilab bo'lmadi." });
    }
  });

  router.delete("/tariffs/:id", requireTeamWriter, async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "ID noto'g'ri." });
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      await ensureDatabaseReady();
      await ensureTeamSchema();
      await getDb().delete(teamTariffs).where(eq(teamTariffs.id, id));
      await logTeamAudit(req.teamActor!, "team_tariff_deleted", "team_tariffs", id);
      res.json({ deleted: true });
    } catch (err) {
      console.error("team tariff delete error:", err);
      res.status(500).json({ error: "Tarifni o'chirib bo'lmadi." });
    }
  });

  // ============================================================
  // NEWS, ANNOUNCEMENTS & NOTES (Yangiliklar, E'lonlar, Izohlar)
  // ============================================================
  const ANNOUNCEMENT_KINDS = new Set(["news", "announcement", "note"]);

  router.get("/announcements", async (_req, res) => {
    setNoStoreHeaders(res);
    try {
      if (!isDatabaseConfigured()) return res.json({ announcements: [], dbConnected: false });
      await ensureDatabaseReady();
      await ensureTeamSchema();
      const rows = await getDb()
        .select()
        .from(teamAnnouncements)
        .orderBy(
          desc(teamAnnouncements.isPinned),
          desc(teamAnnouncements.publishedDate),
          desc(teamAnnouncements.createdAt)
        );
      res.json({ announcements: rows, dbConnected: true });
    } catch (err) {
      console.error("team announcements list error:", err);
      res.status(500).json({ error: "Yangilik va e'lonlarni yuklab bo'lmadi." });
    }
  });

  router.post("/announcements", async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      const actor = req.teamActor!;
      const title = typeof req.body?.title === "string" ? req.body.title.trim().slice(0, 180) : "";
      const body = typeof req.body?.body === "string" ? req.body.body.trim().slice(0, 3000) : "";
      if (!title || !body) {
        return res.status(400).json({ error: "Sarlavha va matnni kiriting." });
      }
      const kind = typeof req.body?.kind === "string" && ANNOUNCEMENT_KINDS.has(req.body.kind)
        ? req.body.kind
        : "news";
      const rawDate = typeof req.body?.publishedDate === "string" ? req.body.publishedDate.trim() : "";
      const publishedDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
        ? rawDate
        : new Date().toISOString().slice(0, 10);
      await ensureDatabaseReady();
      await ensureTeamSchema();
      const inserted = await getDb()
        .insert(teamAnnouncements)
        .values({
          kind,
          title,
          summary: typeof req.body?.summary === "string" ? req.body.summary.trim().slice(0, 300) || null : null,
          body,
          publishedDate,
          isPinned: actor.role === "owner" ? Boolean(req.body?.isPinned) : false,
          isPublished: req.body?.isPublished !== false,
          authorMemberId: actor.memberId || null,
          authorUsername: actor.username,
          authorName: actor.displayName,
        })
        .returning();
      await logTeamAudit(actor, "team_announcement_created", "team_announcements", inserted[0].id, title);
      res.status(201).json({ announcement: inserted[0] });
    } catch (err) {
      console.error("team announcement create error:", err);
      res.status(500).json({ error: "E'lonni saqlab bo'lmadi." });
    }
  });

  router.patch("/announcements/:id", async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "ID noto'g'ri." });
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      await ensureDatabaseReady();
      await ensureTeamSchema();
      const db = getDb();
      const actor = req.teamActor!;
      const existing = await db
        .select()
        .from(teamAnnouncements)
        .where(eq(teamAnnouncements.id, id))
        .limit(1);
      if (!existing.length) return res.status(404).json({ error: "Yozuv topilmadi." });

      const row = existing[0];
      const isAuthor = actor.memberId
        ? row.authorMemberId === actor.memberId
        : row.authorUsername === actor.username;
      if (!isAuthor && actor.role !== "owner") {
        return res.status(403).json({ error: "Faqat muallif yoki rahbar tahrirlay oladi." });
      }

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof req.body?.kind === "string" && ANNOUNCEMENT_KINDS.has(req.body.kind)) {
        patch.kind = req.body.kind;
      }
      if (typeof req.body?.title === "string" && req.body.title.trim()) {
        patch.title = req.body.title.trim().slice(0, 180);
      }
      if (req.body?.summary !== undefined) {
        patch.summary = String(req.body.summary || "").trim().slice(0, 300) || null;
      }
      if (typeof req.body?.body === "string" && req.body.body.trim()) {
        patch.body = req.body.body.trim().slice(0, 3000);
      }
      if (typeof req.body?.publishedDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.body.publishedDate)) {
        patch.publishedDate = req.body.publishedDate;
      }
      if (typeof req.body?.isPinned === "boolean" && actor.role === "owner") {
        patch.isPinned = req.body.isPinned;
      }
      if (typeof req.body?.isPublished === "boolean") patch.isPublished = req.body.isPublished;

      const updated = await db
        .update(teamAnnouncements)
        .set(patch)
        .where(eq(teamAnnouncements.id, id))
        .returning();
      res.json({ announcement: updated[0] });
    } catch (err) {
      console.error("team announcement update error:", err);
      res.status(500).json({ error: "E'lonni yangilab bo'lmadi." });
    }
  });

  router.delete("/announcements/:id", async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "ID noto'g'ri." });
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      await ensureDatabaseReady();
      await ensureTeamSchema();
      const db = getDb();
      const actor = req.teamActor!;
      const existing = await db
        .select()
        .from(teamAnnouncements)
        .where(eq(teamAnnouncements.id, id))
        .limit(1);
      if (!existing.length) return res.status(404).json({ error: "Yozuv topilmadi." });

      const row = existing[0];
      const isAuthor = actor.memberId
        ? row.authorMemberId === actor.memberId
        : row.authorUsername === actor.username;
      if (!isAuthor && actor.role !== "owner") {
        return res.status(403).json({ error: "Faqat muallif yoki rahbar o'chirishi mumkin." });
      }

      await db.delete(teamAnnouncements).where(eq(teamAnnouncements.id, id));
      await logTeamAudit(actor, "team_announcement_deleted", "team_announcements", id);
      res.json({ deleted: true });
    } catch (err) {
      console.error("team announcement delete error:", err);
      res.status(500).json({ error: "E'lonni o'chirib bo'lmadi." });
    }
  });

  // ============================================================
  // PUBLIC CONTACT INQUIRIES INBOX (Aloqa murojaatlari)
  // Scoped strictly: owner sees all; team members see their own targetMemberUsername inbox.
  // ============================================================
  router.get("/inquiries", async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      if (!isDatabaseConfigured()) return res.json({ inquiries: [], dbConnected: false });
      await ensureDatabaseReady();
      await ensureTeamSchema();
      const actor = req.teamActor!;
      const db = getDb();
      const rows =
        actor.role === "owner"
          ? await db.select().from(teamInquiries).orderBy(desc(teamInquiries.createdAt)).limit(100)
          : await db
              .select()
              .from(teamInquiries)
              .where(eq(teamInquiries.targetMemberUsername, actor.username))
              .orderBy(desc(teamInquiries.createdAt))
              .limit(100);
      res.json({ inquiries: rows, dbConnected: true });
    } catch (err) {
      console.error("team inquiries list error:", err);
      res.status(500).json({ error: "Murojaatlarni yuklab bo'lmadi." });
    }
  });

  router.patch("/inquiries/:id", async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "ID noto'g'ri." });
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      const status =
        typeof req.body?.status === "string" && ["new", "read", "replied"].includes(req.body.status)
          ? req.body.status
          : "read";
      await ensureDatabaseReady();
      await ensureTeamSchema();
      const db = getDb();
      const actor = req.teamActor!;
      const existing = await db
        .select()
        .from(teamInquiries)
        .where(eq(teamInquiries.id, id))
        .limit(1);
      if (!existing.length) return res.status(404).json({ error: "Murojaat topilmadi." });
      if (actor.role !== "owner" && existing[0].targetMemberUsername !== actor.username) {
        return res.status(403).json({ error: "Faqat o'zingizga kelgan murojaatlarni boshqara olasiz." });
      }
      const updated = await db
        .update(teamInquiries)
        .set({ status })
        .where(eq(teamInquiries.id, id))
        .returning();
      res.json({ inquiry: updated[0] });
    } catch (err) {
      console.error("team inquiry update error:", err);
      res.status(500).json({ error: "Holatni yangilab bo'lmadi." });
    }
  });

  router.delete("/inquiries/:id", async (req: TeamRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "ID noto'g'ri." });
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      await ensureDatabaseReady();
      await ensureTeamSchema();
      const db = getDb();
      const actor = req.teamActor!;
      const existing = await db
        .select()
        .from(teamInquiries)
        .where(eq(teamInquiries.id, id))
        .limit(1);
      if (!existing.length) return res.status(404).json({ error: "Murojaat topilmadi." });
      if (actor.role !== "owner" && existing[0].targetMemberUsername !== actor.username) {
        return res.status(403).json({ error: "Faqat o'zingizga kelgan murojaatlarni o'chira olasiz." });
      }
      await db.delete(teamInquiries).where(eq(teamInquiries.id, id));
      res.json({ deleted: true });
    } catch (err) {
      console.error("team inquiry delete error:", err);
      res.status(500).json({ error: "Murojaatni o'chirib bo'lmadi." });
    }
  });

  return router;
}
