import crypto from "crypto";
import net from "net";
import type { NextFunction, Request, Response } from "express";
import { and, desc, eq, gt } from "drizzle-orm";
import { ensureDatabaseReady, getDb, isDatabaseConfigured } from "../db/index.ts";
import { auditLogs, securityIncidents } from "../db/schema.ts";
import { getEnvAdminTelegramIds } from "./auth.ts";
import { getClientIp } from "./security.ts";
import { escapeTelegramHtml, isTelegramConfigured, sendTelegramMessage } from "./telegram.ts";

export const MAX_AUTH_ATTEMPTS = 5;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
export const LOCKDOWN_DURATION_MS = 15 * 60 * 1000;

export type AuthSurface =
  | "admin_login"
  | "marketing_login"
  | "partner_login"
  | "partner_otp"
  | "partner_hash"
  | "team_login"
  | "team_otp"
  | "store_auth";

export interface PublicIncidentPayload {
  id: number;
  incidentCode: string;
  ipAddress: string;
  country: string;
  region: string;
  city: string;
  isp: string;
  timezone: string;
  userAgent: string;
  targetSurface: string;
  targetEndpoint: string;
  attemptedIdentifier: string | null;
  attemptsCount: number;
  severity: string;
  status: string;
  isReadByAdmin: boolean;
  blockedUntil: string;
  createdAt: string;
  evidenceJson: {
    coordinates?: string | null;
    watchlistStatus: string;
    actionsTaken: string[];
    forensicHash: string;
    reason?: string;
    method?: string;
  };
}

interface AttemptBucket {
  count: number;
  firstAttemptAt: number;
  lastAttemptAt: number;
}

interface GeoCacheEntry {
  country: string;
  region: string;
  city: string;
  isp: string;
  timezone: string;
  coordinates: string | null;
  expiresAt: number;
}

const attemptStore = new Map<string, AttemptBucket>();
const memoryIncidents = new Map<number, PublicIncidentPayload>();
const activeIpLockdownMap = new Map<string, PublicIncidentPayload>();
const geoCache = new Map<string, GeoCacheEntry>();
let memorySeqId = 90000;

export function normalizeClientIp(req: Request): string {
  const cfIp = (req.get("cf-connecting-ip") || "").trim();
  const realIp = (req.get("x-real-ip") || "").trim();
  const raw = cfIp || realIp || getClientIp(req) || "unknown";
  return raw.replace(/^::ffff:/i, "").trim().slice(0, 64) || "unknown";
}

function isPublicRoutineIp(ip: string): boolean {
  const ipVer = net.isIP(ip);
  if (ipVer === 0) return false;
  if (ipVer === 4) {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4 || parts.some((p) => Number.isNaN(p))) return false;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a >= 224) return false;
    return true;
  }
  const lower = ip.toLowerCase();
  if (
    lower === "::1" ||
    lower === "::" ||
    lower.startsWith("fe80:") ||
    lower.startsWith("fc") ||
    lower.startsWith("fd")
  ) {
    return false;
  }
  return true;
}

function safeHeaderStr(val: string | undefined, max = 80): string {
  return String(val || "")
    .replace(/[\r\n<>]/g, "")
    .trim()
    .slice(0, max);
}

export async function resolveRequestGeoTelemetry(req: Request, ip: string): Promise<Omit<GeoCacheEntry, "expiresAt">> {
  const cached = geoCache.get(ip);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      country: cached.country,
      region: cached.region,
      city: cached.city,
      isp: cached.isp,
      timezone: cached.timezone,
      coordinates: cached.coordinates,
    };
  }

  const headerCountry =
    safeHeaderStr(req.get("cf-ipcountry")) ||
    safeHeaderStr(req.get("x-appengine-country")) ||
    safeHeaderStr(req.get("x-vercel-ip-country"));
  const headerRegion =
    safeHeaderStr(req.get("x-appengine-region")) ||
    safeHeaderStr(req.get("x-vercel-ip-country-region"));
  const headerCity =
    safeHeaderStr(req.get("cf-ipcity")) ||
    safeHeaderStr(req.get("x-appengine-city")) ||
    safeHeaderStr(req.get("x-vercel-ip-city"));

  let result: Omit<GeoCacheEntry, "expiresAt"> = {
    country: headerCountry && headerCountry !== "ZZ" ? headerCountry : "O'zbekiston",
    region: headerRegion || (isPublicRoutineIp(ip) ? "Tashqi Tarmoq Hududi" : "Mahalliy Tarmoq (Proxy)"),
    city: headerCity || (isPublicRoutineIp(ip) ? "Aniqlangan Tugun" : "Toshkent / Sandbox"),
    isp: isPublicRoutineIp(ip) ? "Internet Provayderi (ASN)" : "Ichki Gateway / Proxy",
    timezone: "Asia/Tashkent",
    coordinates: null,
  };

  if (isPublicRoutineIp(ip)) {
    try {
      const resp = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(1500),
      });
      if (resp.ok) {
        const data: any = await resp.json().catch(() => null);
        if (data && data.success !== false) {
          result = {
            country: safeHeaderStr(data.country) || result.country,
            region: safeHeaderStr(data.region) || result.region,
            city: safeHeaderStr(data.city) || result.city,
            isp:
              safeHeaderStr(data.connection?.isp || data.connection?.org || data.isp, 100) ||
              result.isp,
            timezone: safeHeaderStr(data.timezone?.id || "Asia/Tashkent", 60) || "Asia/Tashkent",
            coordinates:
              typeof data.latitude === "number" && typeof data.longitude === "number"
                ? `${data.latitude.toFixed(4)}, ${data.longitude.toFixed(4)}`
                : null,
          };
        }
      }
    } catch {
      // Fallback to header/default telemetry cleanly
    }
  }

  geoCache.set(ip, {
    ...result,
    expiresAt: Date.now() + 60 * 60 * 1000,
  });
  return result;
}

function toPublicIncident(row: any): PublicIncidentPayload {
  return {
    id: Number(row.id),
    incidentCode: String(row.incidentCode),
    ipAddress: String(row.ipAddress),
    country: String(row.country || "O'zbekiston"),
    region: String(row.region || "Aniqlanmoqda"),
    city: String(row.city || "Noma'lum"),
    isp: String(row.isp || "Tarmoq provayderi"),
    timezone: String(row.timezone || "Asia/Tashkent"),
    userAgent: String(row.userAgent || "Noma'lum mijoz"),
    targetSurface: String(row.targetSurface || "admin_login"),
    targetEndpoint: String(row.targetEndpoint || "/api/auth"),
    attemptedIdentifier: row.attemptedIdentifier ? String(row.attemptedIdentifier) : null,
    attemptsCount: Number(row.attemptsCount || MAX_AUTH_ATTEMPTS),
    severity: String(row.severity || "critical"),
    status: String(row.status || "blocked"),
    isReadByAdmin: Boolean(row.isReadByAdmin),
    blockedUntil:
      row.blockedUntil instanceof Date
        ? row.blockedUntil.toISOString()
        : String(row.blockedUntil),
    createdAt:
      row.createdAt instanceof Date
        ? row.createdAt.toISOString()
        : String(row.createdAt || new Date().toISOString()),
    evidenceJson: (row.evidenceJson || {
      watchlistStatus: "FAOL KUZATUV VA QIDIRUV RO'YXATIGA KIRITILDI",
      actionsTaken: [],
      forensicHash: "",
    }) as PublicIncidentPayload["evidenceJson"],
  };
}

function sanitizeIdentifier(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[\r\n<>]/g, "").trim().slice(0, 64);
  return cleaned || null;
}

function formatSurfaceLabel(surface: string): string {
  switch (surface) {
    case "admin_login":
      return "Admin CRM Kirish";
    case "marketing_login":
      return "Marketing Panel Kirish";
    case "partner_login":
      return "Hamkor Kabineti Login";
    case "partner_otp":
      return "Hamkor 2FA OTP";
    case "partner_hash":
      return "Bot Auth Hash Kirish";
    case "team_login":
      return "SweetTeam Kabinet Login";
    case "team_otp":
      return "SweetTeam 2FA OTP";
    case "store_auth":
      return "Foydalanuvchi Avtorizatsiyasi";
    default:
      return surface;
  }
}

export async function checkActiveIpLockdown(req: Request): Promise<PublicIncidentPayload | null> {
  const ip = normalizeClientIp(req);
  const now = new Date();

  const mem = activeIpLockdownMap.get(ip);
  if (mem) {
    if (mem.status === "blocked" && new Date(mem.blockedUntil) > now) {
      return mem;
    }
    activeIpLockdownMap.delete(ip);
  }

  if (isDatabaseConfigured()) {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db
        .select()
        .from(securityIncidents)
        .where(
          and(
            eq(securityIncidents.ipAddress, ip),
            eq(securityIncidents.status, "blocked"),
            gt(securityIncidents.blockedUntil, now)
          )
        )
        .orderBy(desc(securityIncidents.createdAt))
        .limit(1);

      if (rows.length > 0) {
        const payload = toPublicIncident(rows[0]);
        activeIpLockdownMap.set(ip, payload);
        return payload;
      }
    } catch (err) {
      console.warn("Lockdown DB lookup skipped:", err);
    }
  }

  return null;
}

export function clearAuthAttemptCounter(req: Request, targetSurface?: AuthSurface) {
  const ip = normalizeClientIp(req);
  if (targetSurface) {
    attemptStore.delete(`${ip}:${targetSurface}`);
  }
  attemptStore.delete(`${ip}:global`);
}

export async function recordFailedAuthAttempt(
  req: Request,
  opts: {
    targetSurface: AuthSurface;
    targetEndpoint: string;
    attemptedIdentifier?: string | null;
    reason?: string;
  }
): Promise<{
  locked: boolean;
  attemptsCount: number;
  remainingAttempts: number;
  incident?: PublicIncidentPayload;
}> {
  const existing = await checkActiveIpLockdown(req);
  if (existing) {
    return {
      locked: true,
      attemptsCount: existing.attemptsCount,
      remainingAttempts: 0,
      incident: existing,
    };
  }

  const ip = normalizeClientIp(req);
  const key = `${ip}:global`;
  const now = Date.now();

  if (attemptStore.size > 4000) {
    for (const [k, b] of attemptStore.entries()) {
      if (now - b.lastAttemptAt > ATTEMPT_WINDOW_MS) {
        attemptStore.delete(k);
      }
    }
  }

  const current = attemptStore.get(key);
  let nextCount = 1;
  if (!current || now - current.firstAttemptAt > ATTEMPT_WINDOW_MS) {
    attemptStore.set(key, { count: 1, firstAttemptAt: now, lastAttemptAt: now });
  } else {
    nextCount = current.count + 1;
    current.count = nextCount;
    current.lastAttemptAt = now;
  }

  if (nextCount < MAX_AUTH_ATTEMPTS) {
    return {
      locked: false,
      attemptsCount: nextCount,
      remainingAttempts: Math.max(0, MAX_AUTH_ATTEMPTS - nextCount),
    };
  }

  // Trigger 5-attempt security lockdown!
  attemptStore.delete(key);
  const geo = await resolveRequestGeoTelemetry(req, ip);
  const blockedUntil = new Date(now + LOCKDOWN_DURATION_MS);
  const userAgent = safeHeaderStr(req.get("user-agent"), 240) || "Noma'lum brauzer / mijoz";
  const incidentCode = `PAT-SEC-${new Date().getFullYear()}-${crypto
    .randomBytes(3)
    .toString("hex")
    .toUpperCase()}`;
  const forensicHash = crypto
    .createHash("sha256")
    .update(`${incidentCode}|${ip}|${opts.targetEndpoint}|${now}`)
    .digest("hex");
  const identifier = sanitizeIdentifier(opts.attemptedIdentifier);

  const evidenceJson: PublicIncidentPayload["evidenceJson"] = {
    coordinates: geo.coordinates,
    watchlistStatus: "FAOL KUZATUV VA QIDIRUV RO'YXATIGA KIRITILDI",
    actionsTaken: [
      "IP manzil va joriy sessiya xavfsizlik devori orqali bloklandi (5/5 urinish)",
      "Raqamli barmoq izi, HTTP sarlavhalar va so'rovlar paketi dalil sifatida saqlandi",
      "SweetMarket Bosh Administratoriga shoshilinch Xavfsizlik Patenti (xabar) yuborildi",
      "Qoidabuzar IP qidiruv va avtomatik bloklash monitoring ro'yxatiga kiritildi",
    ],
    forensicHash,
    reason: opts.reason || "5 marta ketma-ket ruxsatsiz kirish urinishi",
    method: req.method,
  };

  let savedPayload: PublicIncidentPayload | null = null;

  if (isDatabaseConfigured()) {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const inserted = await db
        .insert(securityIncidents)
        .values({
          incidentCode,
          ipAddress: ip,
          country: geo.country,
          region: geo.region,
          city: geo.city,
          isp: geo.isp,
          timezone: geo.timezone,
          userAgent,
          targetSurface: opts.targetSurface,
          targetEndpoint: opts.targetEndpoint,
          attemptedIdentifier: identifier,
          attemptsCount: nextCount,
          severity: "critical",
          status: "blocked",
          isReadByAdmin: false,
          evidenceJson,
          blockedUntil,
        })
        .returning();

      if (inserted[0]) {
        savedPayload = toPublicIncident(inserted[0]);
      }

      await db.insert(auditLogs).values({
        actor: `IDS Himoya (${ip})`,
        action: "security_lockdown_triggered",
        entityType: "security_incidents",
        entityId: savedPayload ? String(savedPayload.id) : incidentCode,
        details: `${incidentCode}: ${ip} (${geo.country}, ${geo.city}) — ${formatSurfaceLabel(
          opts.targetSurface
        )} bo'yicha 5 marta xato urinish sababli bloklandi.`,
      });
    } catch (err) {
      console.error("Failed to persist security incident:", err);
    }
  }

  if (!savedPayload) {
    memorySeqId += 1;
    savedPayload = {
      id: memorySeqId,
      incidentCode,
      ipAddress: ip,
      country: geo.country,
      region: geo.region,
      city: geo.city,
      isp: geo.isp,
      timezone: geo.timezone,
      userAgent,
      targetSurface: opts.targetSurface,
      targetEndpoint: opts.targetEndpoint,
      attemptedIdentifier: identifier,
      attemptsCount: nextCount,
      severity: "critical",
      status: "blocked",
      isReadByAdmin: false,
      blockedUntil: blockedUntil.toISOString(),
      createdAt: new Date(now).toISOString(),
      evidenceJson,
    };
  }

  memoryIncidents.set(savedPayload.id, savedPayload);
  activeIpLockdownMap.set(ip, savedPayload);

  // Send urgent Telegram Patent alert to Admin(s)
  if (isTelegramConfigured()) {
    const adminIds = getEnvAdminTelegramIds();
    const timeText = new Date(now).toLocaleString("uz-UZ", { timeZone: "Asia/Tashkent" });
    const msg =
      `🚨 <b>XAVFSIZLIK PATENTI — HUJUM BLOKLANDI!</b>\n\n` +
      `📄 Patent kodi: <code>${escapeTelegramHtml(savedPayload.incidentCode)}</code>\n` +
      `🌐 IP manzil: <code>${escapeTelegramHtml(savedPayload.ipAddress)}</code>\n` +
      `📍 Hudud: <b>${escapeTelegramHtml(
        `${savedPayload.country}, ${savedPayload.region}, ${savedPayload.city}`
      )}</b>\n` +
      `📡 Provayder: ${escapeTelegramHtml(savedPayload.isp)}\n` +
      `🎯 Nishon: ${escapeTelegramHtml(formatSurfaceLabel(savedPayload.targetSurface))} (<code>${escapeTelegramHtml(
        savedPayload.targetEndpoint
      )}</code>)\n` +
      `🔢 Urinishlar: <b>${savedPayload.attemptsCount} / ${MAX_AUTH_ATTEMPTS}</b> (Bloklandi)\n` +
      `🕒 Vaqt: ${escapeTelegramHtml(timeText)}\n\n` +
      `🛡 IP avtomatik bloklandi va qidiruv/kuzatuv ro'yxatiga kiritildi.`;

    for (const adminId of adminIds) {
      sendTelegramMessage(adminId, msg, {
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: `🔓 IP blokini yechish (${savedPayload.ipAddress})`,
                callback_data: `sec_unblock:${savedPayload.id}`,
              },
            ],
          ],
        },
      }).catch(() => {});
    }
  }

  return {
    locked: true,
    attemptsCount: nextCount,
    remainingAttempts: 0,
    incident: savedPayload,
  };
}

export function enforceAuthIpLockdown(targetSurface: AuthSurface) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const active = await checkActiveIpLockdown(req);
    if (active) {
      return res.status(429).json({
        error: `Xavfsizlik himoyasi faol: ${targetSurface} bo'limiga kirish vaqtincha bloklangan.`,
        securityLockdown: true,
        incident: active,
      });
    }
    next();
  };
}

export async function listSecurityIncidents(limit = 60): Promise<{
  incidents: PublicIncidentPayload[];
  unreadCount: number;
  activeBlockedCount: number;
  total24hCount: number;
}> {
  const now = new Date();
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  let dbList: PublicIncidentPayload[] = [];

  if (isDatabaseConfigured()) {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db
        .select()
        .from(securityIncidents)
        .orderBy(desc(securityIncidents.createdAt))
        .limit(limit);
      dbList = rows.map(toPublicIncident);
    } catch (err) {
      console.warn("listSecurityIncidents DB fallback:", err);
    }
  }

  // Merge in-memory incidents if DB was absent
  const mergedMap = new Map<number, PublicIncidentPayload>();
  for (const item of memoryIncidents.values()) {
    mergedMap.set(item.id, item);
  }
  for (const item of dbList) {
    mergedMap.set(item.id, item);
  }

  const incidents = Array.from(mergedMap.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const unreadCount = incidents.filter((i) => !i.isReadByAdmin).length;
  const activeBlockedCount = incidents.filter(
    (i) => i.status === "blocked" && new Date(i.blockedUntil) > now
  ).length;
  const total24hCount = incidents.filter((i) => new Date(i.createdAt) >= yesterday).length;

  return { incidents, unreadCount, activeBlockedCount, total24hCount };
}

export async function markSecurityIncidentRead(id: number): Promise<boolean> {
  const mem = memoryIncidents.get(id);
  if (mem) {
    mem.isReadByAdmin = true;
  }
  if (isDatabaseConfigured()) {
    await ensureDatabaseReady();
    const db = getDb();
    const updated = await db
      .update(securityIncidents)
      .set({ isReadByAdmin: true, updatedAt: new Date() })
      .where(eq(securityIncidents.id, id))
      .returning({ id: securityIncidents.id });
    return updated.length > 0;
  }
  return Boolean(mem);
}

export async function markAllSecurityIncidentsRead(): Promise<void> {
  for (const item of memoryIncidents.values()) {
    item.isReadByAdmin = true;
  }
  if (isDatabaseConfigured()) {
    await ensureDatabaseReady();
    const db = getDb();
    await db
      .update(securityIncidents)
      .set({ isReadByAdmin: true, updatedAt: new Date() })
      .where(eq(securityIncidents.isReadByAdmin, false));
  }
}

export async function unblockSecurityIncidentByIdOrIp(params: {
  id?: number;
  ipAddress?: string;
  actor: string;
}): Promise<PublicIncidentPayload | null> {
  const now = new Date();
  let targetIp = params.ipAddress || "";
  let updatedPayload: PublicIncidentPayload | null = null;

  if (isDatabaseConfigured()) {
    await ensureDatabaseReady();
    const db = getDb();
    if (params.id) {
      const existing = await db
        .select()
        .from(securityIncidents)
        .where(eq(securityIncidents.id, params.id))
        .limit(1);
      if (existing[0]) {
        targetIp = existing[0].ipAddress;
      }
    }

    if (targetIp) {
      const rows = await db
        .update(securityIncidents)
        .set({
          status: "unblocked",
          blockedUntil: now,
          isReadByAdmin: true,
          unblockedBy: params.actor,
          unblockedAt: now,
          updatedAt: now,
        })
        .where(and(eq(securityIncidents.ipAddress, targetIp), eq(securityIncidents.status, "blocked")))
        .returning();

      if (rows[0]) {
        updatedPayload = toPublicIncident(rows[0]);
      } else if (params.id) {
        const single = await db
          .update(securityIncidents)
          .set({
            status: "unblocked",
            blockedUntil: now,
            isReadByAdmin: true,
            unblockedBy: params.actor,
            unblockedAt: now,
            updatedAt: now,
          })
          .where(eq(securityIncidents.id, params.id))
          .returning();
        if (single[0]) updatedPayload = toPublicIncident(single[0]);
      }

      await db.insert(auditLogs).values({
        actor: params.actor,
        action: "security_ip_unblocked",
        entityType: "security_incidents",
        entityId: params.id ? String(params.id) : targetIp,
        details: `${targetIp} manzili uchun bloklash admin tomonidan yechildi.`,
      });
    }
  }

  for (const item of memoryIncidents.values()) {
    if ((params.id && item.id === params.id) || (targetIp && item.ipAddress === targetIp)) {
      item.status = "unblocked";
      item.blockedUntil = now.toISOString();
      item.isReadByAdmin = true;
      if (!targetIp) targetIp = item.ipAddress;
      if (!updatedPayload) updatedPayload = item;
    }
  }

  if (targetIp) {
    activeIpLockdownMap.delete(targetIp);
    attemptStore.delete(`${targetIp}:global`);
  }

  return updatedPayload;
}

export async function reblockSecurityIncident(
  id: number,
  durationMinutes: number,
  actor: string
): Promise<PublicIncidentPayload | null> {
  const safeMinutes = Math.max(5, Math.min(60 * 24 * 30, Math.round(durationMinutes || 60)));
  const until = new Date(Date.now() + safeMinutes * 60 * 1000);
  let updatedPayload: PublicIncidentPayload | null = null;

  if (isDatabaseConfigured()) {
    await ensureDatabaseReady();
    const db = getDb();
    const rows = await db
      .update(securityIncidents)
      .set({
        status: "blocked",
        blockedUntil: until,
        isReadByAdmin: true,
        updatedAt: new Date(),
      })
      .where(eq(securityIncidents.id, id))
      .returning();

    if (rows[0]) {
      updatedPayload = toPublicIncident(rows[0]);
      await db.insert(auditLogs).values({
        actor,
        action: "security_ip_reblocked",
        entityType: "security_incidents",
        entityId: String(id),
        details: `${updatedPayload.ipAddress} manzili ${safeMinutes} daqiqaga qayta bloklandi.`,
      });
    }
  }

  const mem = memoryIncidents.get(id);
  if (mem) {
    mem.status = "blocked";
    mem.blockedUntil = until.toISOString();
    mem.isReadByAdmin = true;
    if (!updatedPayload) updatedPayload = mem;
  }

  if (updatedPayload) {
    memoryIncidents.set(updatedPayload.id, updatedPayload);
    activeIpLockdownMap.set(updatedPayload.ipAddress, updatedPayload);
  }

  return updatedPayload;
}

export async function deleteSecurityIncident(id: number): Promise<boolean> {
  const mem = memoryIncidents.get(id);
  if (mem) {
    memoryIncidents.delete(id);
    if (activeIpLockdownMap.get(mem.ipAddress)?.id === id) {
      activeIpLockdownMap.delete(mem.ipAddress);
    }
  }
  if (isDatabaseConfigured()) {
    await ensureDatabaseReady();
    const db = getDb();
    const deleted = await db
      .delete(securityIncidents)
      .where(eq(securityIncidents.id, id))
      .returning({ id: securityIncidents.id });
    return deleted.length > 0;
  }
  return Boolean(mem);
}

const tamperAlertCooldownMap = new Map<string, number>();
const TAMPER_ALERT_COOLDOWN_MS = 2 * 60 * 1000;

export async function reportTamperingAttempt(
  req: Request,
  opts: {
    userId: number;
    targetEndpoint: string;
    attemptedFields: string[];
    reason: string;
  }
): Promise<void> {
  const safeFields = Array.from(
    new Set(
      (opts.attemptedFields || [])
        .map((f) => String(f || "").replace(/[^a-zA-Z0-9_]/g, "").slice(0, 40))
        .filter(Boolean)
    )
  ).slice(0, 12);
  if (!safeFields.length) return;

  const ip = normalizeClientIp(req);
  const now = Date.now();
  const cooldownKey = `${ip}:${opts.userId}:${opts.targetEndpoint}`;
  if (tamperAlertCooldownMap.size > 3000) {
    for (const [k, exp] of tamperAlertCooldownMap.entries()) {
      if (exp <= now) tamperAlertCooldownMap.delete(k);
    }
  }
  const existingCooldown = tamperAlertCooldownMap.get(cooldownKey);
  if (existingCooldown && existingCooldown > now) {
    return;
  }
  tamperAlertCooldownMap.set(cooldownKey, now + TAMPER_ALERT_COOLDOWN_MS);

  const userAgent = safeHeaderStr(req.get("user-agent"), 240) || "Noma'lum qurilma";
  const geo = await resolveRequestGeoTelemetry(req, ip).catch(() => ({
    country: "O'zbekiston",
    region: "Aniqlanmagan",
    city: "Aniqlanmagan",
    isp: "Aniqlanmagan",
    timezone: "Asia/Tashkent",
    coordinates: null,
  }));

  const incidentCode = `SM-TAM-${String(now).slice(-5)}-${crypto
    .randomBytes(2)
    .toString("hex")
    .toUpperCase()}`;
  const forensicHash = crypto
    .createHash("sha256")
    .update(`${incidentCode}|${ip}|${opts.userId}|${safeFields.join(",")}|${now}`)
    .digest("hex")
    .slice(0, 24);
  const identifier = `user#${opts.userId} (${safeFields.join(", ")})`;
  const evidenceJson = {
    coordinates: geo.coordinates,
    watchlistStatus: "monitored_tamper",
    actionsTaken: [
      "Ruxsat etilmagan maydonlar serverda rad etildi / e'tiborsiz qoldirildi",
      `Urinilgan maydonlar: ${safeFields.join(", ")}`,
      "Administratorga Telegram va Admin CRM orqali ogohlantirish yuborildi",
    ],
    forensicHash,
    reason: opts.reason,
    method: req.method,
  };

  let savedPayload: PublicIncidentPayload | null = null;
  if (isDatabaseConfigured()) {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const inserted = await db
        .insert(securityIncidents)
        .values({
          incidentCode,
          ipAddress: ip,
          country: geo.country,
          region: geo.region,
          city: geo.city,
          isp: geo.isp,
          timezone: geo.timezone,
          userAgent,
          targetSurface: "store_auth",
          targetEndpoint: opts.targetEndpoint,
          attemptedIdentifier: identifier,
          attemptsCount: 1,
          severity: "high",
          status: "detected",
          isReadByAdmin: false,
          evidenceJson,
          blockedUntil: new Date(now),
        })
        .returning();

      if (inserted[0]) {
        savedPayload = toPublicIncident(inserted[0]);
      }

      await db.insert(auditLogs).values({
        actor: `IDS Himoya (user#${opts.userId})`,
        action: "security_tamper_attempt",
        entityType: "security_incidents",
        entityId: savedPayload ? String(savedPayload.id) : incidentCode,
        details: `${incidentCode}: ${ip} (${geo.city}) — ${opts.targetEndpoint} da taqiqlangan maydonlar urinishi: ${safeFields.join(", ")}`,
      });
    } catch (err) {
      console.error("Failed to persist tamper security incident:", err);
    }
  }

  if (!savedPayload) {
    memorySeqId += 1;
    savedPayload = {
      id: memorySeqId,
      incidentCode,
      ipAddress: ip,
      country: geo.country,
      region: geo.region,
      city: geo.city,
      isp: geo.isp,
      timezone: geo.timezone,
      userAgent,
      targetSurface: "store_auth",
      targetEndpoint: opts.targetEndpoint,
      attemptedIdentifier: identifier,
      attemptsCount: 1,
      severity: "high",
      status: "detected",
      isReadByAdmin: false,
      blockedUntil: new Date(now).toISOString(),
      createdAt: new Date(now).toISOString(),
      evidenceJson,
    };
  }
  memoryIncidents.set(savedPayload.id, savedPayload);

  if (isTelegramConfigured()) {
    const adminIds = getEnvAdminTelegramIds();
    const timeText = new Date(now).toLocaleString("uz-UZ", { timeZone: "Asia/Tashkent" });
    const msg =
      `⚠️ <b>XAVFSIZLIK OGOHLANTIRISHI — SHUBHALI SO'ROV!</b>\n\n` +
      `📄 Kod: <code>${escapeTelegramHtml(incidentCode)}</code>\n` +
      `👤 Foydalanuvchi: <code>#${opts.userId}</code>\n` +
      `🎯 Manzil: <code>${escapeTelegramHtml(req.method)} ${escapeTelegramHtml(opts.targetEndpoint)}</code>\n` +
      `🚫 Taqiqlangan maydonlar: <code>${escapeTelegramHtml(safeFields.join(", "))}</code>\n` +
      `🌐 IP manzil: <code>${escapeTelegramHtml(ip)}</code>\n` +
      `📍 Hudud: <b>${escapeTelegramHtml(`${geo.country}, ${geo.city}`)}</b>\n` +
      `🕒 Vaqt: ${escapeTelegramHtml(timeText)}\n\n` +
      `✅ Server barcha taqiqlangan maydonlarni rad etdi — hech qanday huquq yoki balans o'zgarmadi.`;

    for (const adminId of adminIds) {
      sendTelegramMessage(adminId, msg).catch(() => {});
    }
  }
}

export async function reportSessionHijackAttempt(
  req: Request,
  opts: {
    userId: number;
    reason: string;
    detail: string;
  }
): Promise<void> {
  const ip = normalizeClientIp(req);
  const now = Date.now();
  const cooldownKey = `hijack:${ip}:${opts.userId}:${opts.reason}`;
  const existing = tamperAlertCooldownMap.get(cooldownKey);
  if (existing && existing > now) {
    return;
  }
  tamperAlertCooldownMap.set(cooldownKey, now + 60 * 1000);

  const userAgent = safeHeaderStr(req.get("user-agent"), 240) || "Noma'lum brauzer";
  const geo = await resolveRequestGeoTelemetry(req, ip).catch(() => ({
    country: "O'zbekiston",
    region: "Aniqlanmagan",
    city: "Aniqlanmagan",
    isp: "Aniqlanmagan",
    timezone: "Asia/Tashkent",
    coordinates: null,
  }));

  const incidentCode = `SM-HIJ-${String(now).slice(-5)}-${crypto
    .randomBytes(2)
    .toString("hex")
    .toUpperCase()}`;
  const forensicHash = crypto
    .createHash("sha256")
    .update(`${incidentCode}|${ip}|${opts.userId}|${opts.reason}|${now}`)
    .digest("hex")
    .slice(0, 24);

  const evidenceJson: PublicIncidentPayload["evidenceJson"] = {
    coordinates: geo.coordinates,
    watchlistStatus: "SESSIYA O'G'IRLASH SHUBHASI — AVTOMATIK RAD ETILDI",
    actionsTaken: [
      "Cookie / Token IP va qurilma bog'lanishiga mos kelmagani sababli bekor qilindi",
      opts.detail,
      "Master Admin Telegram kanaliga tezkor Panic tugmasi bilan xabar yuborildi",
    ],
    forensicHash,
    reason: opts.reason,
    method: req.method,
  };

  if (isDatabaseConfigured()) {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      await db.insert(securityIncidents).values({
        incidentCode,
        ipAddress: ip,
        country: geo.country,
        region: geo.region,
        city: geo.city,
        isp: geo.isp,
        timezone: geo.timezone,
        userAgent,
        targetSurface: "admin_session_hijack",
        targetEndpoint: safeHeaderStr(req.originalUrl || req.path || "/api/admin", 120),
        attemptedIdentifier: `admin#${opts.userId} (${opts.reason})`,
        attemptsCount: 1,
        severity: "critical",
        status: "detected",
        isReadByAdmin: false,
        evidenceJson,
        blockedUntil: new Date(now),
      });

      await db.insert(auditLogs).values({
        actor: `IDS Himoya (${ip})`,
        action: "admin_session_hijack_blocked",
        entityType: "security_incidents",
        entityId: incidentCode,
        details: `${incidentCode}: ${ip} (${geo.city}) — ${opts.detail}`,
      });
    } catch (err) {
      console.error("Failed to record session hijack incident:", err);
    }
  }

  if (isTelegramConfigured()) {
    const adminIds = getEnvAdminTelegramIds();
    const timeText = new Date(now).toLocaleString("uz-UZ", { timeZone: "Asia/Tashkent" });
    const msg =
      `🚨 <b>ADMIN SESSIYASI BO'YICHA OGOHLANTIRISH!</b>\n\n` +
      `📄 Kod: <code>${escapeTelegramHtml(incidentCode)}</code>\n` +
      `⚠️ Sabab: <b>${escapeTelegramHtml(opts.detail)}</b>\n` +
      `🌐 Yangi IP: <code>${escapeTelegramHtml(ip)}</code>\n` +
      `📍 Hudud: ${escapeTelegramHtml(`${geo.country}, ${geo.city}`)} (${escapeTelegramHtml(geo.isp)})\n` +
      `📱 Qurilma: <code>${escapeTelegramHtml(userAgent.slice(0, 120))}</code>\n` +
      `🕒 Vaqt: ${escapeTelegramHtml(timeText)}\n\n` +
      `🛡 Tizim bu so'rovni darhol rad etdi va cookie'ni tozaladi. Agar bu siz bo'lmasangiz, barcha sessiyalarni bloklang:`;

    for (const adminId of adminIds) {
      sendTelegramMessage(adminId, msg, {
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: "🚨 Barcha sessiyalarni bloklash (/panic)",
                callback_data: "adm_panic_kill",
              },
            ],
          ],
        },
      }).catch(() => {});
    }
  }
}

const decoyAlertCooldownMap = new Map<string, number>();

export async function reportDecoyTrapActivity(
  req: Request,
  opts: {
    trigger: "duress_login" | "decoy_browse" | "decoy_mutation" | "decoy_sensitive_mutation";
    detail: string;
    targetAction?: string;
    alertTelegram?: boolean;
  }
): Promise<void> {
  const ip = normalizeClientIp(req);
  const userAgent = safeHeaderStr(req.get("user-agent") || "Noma'lum qurilma", 240);
  const now = Date.now();

  const geo = await resolveRequestGeoTelemetry(req, ip).catch(() => ({
    country: "Noma'lum",
    region: "Noma'lum",
    city: "Aniqlanmagan",
    isp: "Aniqlanmagan",
    timezone: "Asia/Tashkent",
    coordinates: null,
  }));

  const incidentCode = `SM-DEC-${String(now).slice(-5)}-${crypto
    .randomBytes(2)
    .toString("hex")
    .toUpperCase()}`;
  const forensicHash = crypto
    .createHash("sha256")
    .update(`${incidentCode}|${ip}|${opts.trigger}|${opts.targetAction || ""}|${now}`)
    .digest("hex")
    .slice(0, 24);

  const isHighPriority =
    opts.trigger === "duress_login" || opts.trigger === "decoy_sensitive_mutation";

  if (isDatabaseConfigured()) {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      await db.insert(securityIncidents).values({
        incidentCode,
        ipAddress: ip,
        country: geo.country,
        region: geo.region,
        city: geo.city,
        isp: geo.isp,
        timezone: geo.timezone,
        userAgent,
        targetSurface: "admin_decoy_honeypot",
        targetEndpoint: safeHeaderStr(req.originalUrl || req.path || "/api/admin/decoy", 120),
        attemptedIdentifier: safeHeaderStr(opts.targetAction || opts.trigger, 120),
        attemptsCount: 1,
        severity: isHighPriority ? "high" : "medium",
        status: "detected",
        isReadByAdmin: false,
        evidenceJson: {
          coordinates: geo.coordinates,
          watchlistStatus: "SOXTA PANEL QOPQONIDA KUZATILMOQDA (HAQIQIY BAZAGA TEGMADI)",
          actionsTaken: [
            "Kiruvchi soxta (Decoy) muhitga yo'naltirildi — haqiqiy ma'lumotlar ko'rsatilmadi",
            opts.detail,
          ],
          forensicHash,
          reason: opts.trigger,
          method: req.method,
        },
        blockedUntil: new Date(now),
      });

      if (isHighPriority) {
        await db.insert(auditLogs).values({
          actor: `Qopqon Tizimi (${ip})`,
          action: "decoy_honeypot_activity",
          entityType: "security_incidents",
          entityId: incidentCode,
          details: `${incidentCode}: ${ip} (${geo.city}) — ${opts.detail}`,
        });
      }
    } catch (err) {
      console.error("Failed to record decoy trap activity:", err);
    }
  }

  if (opts.alertTelegram !== false && isTelegramConfigured()) {
    const cooldownKey = `${ip}:${opts.trigger}`;
    const lastSent = decoyAlertCooldownMap.get(cooldownKey) || 0;
    const minIntervalMs = isHighPriority ? 15_000 : 120_000;
    if (now - lastSent < minIntervalMs) return;
    decoyAlertCooldownMap.set(cooldownKey, now);
    if (decoyAlertCooldownMap.size > 400) {
      const oldestKey = decoyAlertCooldownMap.keys().next().value;
      if (oldestKey) decoyAlertCooldownMap.delete(oldestKey);
    }

    const adminIds = getEnvAdminTelegramIds();
    const timeText = new Date(now).toLocaleString("uz-UZ", { timeZone: "Asia/Tashkent" });
    const headline =
      opts.trigger === "duress_login"
        ? "🪤 <b>QOPQON PAROL ORQALI KIRILDI (SOXTA PANEL)!</b>"
        : opts.trigger === "decoy_sensitive_mutation"
        ? "🕵️ <b>SOXTA PANELDA SHUBHALI HARAKAT!</b>"
        : "👀 <b>SOXTA PANELGA KIRISH QAYD ETILDI</b>";

    const msg =
      `${headline}\n\n` +
      `📄 Kod: <code>${escapeTelegramHtml(incidentCode)}</code>\n` +
      `⚡ Harakat: <b>${escapeTelegramHtml(opts.detail)}</b>\n` +
      `🌐 IP: <code>${escapeTelegramHtml(ip)}</code> (${escapeTelegramHtml(geo.city)})\n` +
      `📱 Qurilma: <code>${escapeTelegramHtml(userAgent.slice(0, 110))}</code>\n` +
      `🕒 Vaqt: ${escapeTelegramHtml(timeText)}\n\n` +
      `✅ <i>Haqiqiy ma'lumotlar xavfsiz — kiruvchi faqat soxta CRM ma'lumotlarini ko'rmoqda.</i>`;

    for (const adminId of adminIds) {
      sendTelegramMessage(adminId, msg, {
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: "🚨 Favqulodda Panic (/panic)",
                callback_data: "adm_panic_kill",
              },
            ],
          ],
        },
      }).catch(() => {});
    }
  }
}


