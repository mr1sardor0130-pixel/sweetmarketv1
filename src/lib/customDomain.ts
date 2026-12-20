export type CustomDomainTargetMode = "storefront" | "cabinet";
export type SellerPortalTargetMode = "apply" | "directory";
export type CustomDomainStatus = "none" | "pending" | "active" | "failed";
export const DEFAULT_SELLER_DOMAIN = "seller.sweetmarket.uz";
export const DEFAULT_CABINET_DOMAIN = "my.sweetmarket.uz";

export interface EskizDnsRecordSpec {
  type: "A" | "CNAME" | "TXT";
  host: string;
  fqdn: string;
  value: string;
  ttl: string;
  purposeUz: string;
  required: boolean;
}

export interface EskizDnsGuide {
  domain: string;
  isSubdomain: boolean;
  rootDomain: string;
  subdomainLabel: string;
  cnameTarget: string;
  aTargetIp: string;
  txtHost: string;
  txtValue: string;
  records: EskizDnsRecordSpec[];
  stepsUz: string[];
}

const KNOWN_PUBLIC_SECOND_LEVEL_PREFIXES = new Set([
  "co",
  "com",
  "org",
  "net",
  "edu",
  "gov",
  "info",
  "biz",
  "ac",
  "pp",
]);

const RESERVED_EXACT_DOMAINS = new Set([
  "localhost",
  "sweetmarket.uz",
  "www.sweetmarket.uz",
  "wentric.uz",
  "www.wentric.uz",
  "0.0.0.0",
  "127.0.0.1",
]);

const RESERVED_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".home",
  ".lan",
  ".test",
  ".invalid",
  ".example",
  ".sweetmarket.uz",
  ".wentric.uz",
  ".vercel.app",
  ".run.app",
  ".nip.io",
  ".xip.io",
  ".sslip.io",
];

const SELLER_PORTAL_BLOCKED_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".home",
  ".lan",
  ".test",
  ".invalid",
  ".example",
  ".wentric.uz",
  ".vercel.app",
  ".run.app",
  ".nip.io",
  ".xip.io",
  ".sslip.io",
];

const STRICT_FQDN_REGEX =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export function normalizeCustomDomain(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;

  cleaned = cleaned.replace(/^https?:\/\//i, "");
  cleaned = cleaned.split("/")[0] || "";
  cleaned = cleaned.split("?")[0] || "";
  cleaned = cleaned.split("#")[0] || "";
  if (cleaned.includes("@")) return null;
  cleaned = cleaned.replace(/:\d+$/, "");
  cleaned = cleaned.replace(/^\*\./, "");
  cleaned = cleaned.replace(/\.+$/, "");

  if (!cleaned || cleaned.length > 253) return null;
  if (!STRICT_FQDN_REGEX.test(cleaned)) return null;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(cleaned)) return null;

  return cleaned;
}

export function isReservedOrPlatformDomain(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  if (!host) return true;
  if (RESERVED_EXACT_DOMAINS.has(host)) return true;
  return RESERVED_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

export function validateCustomDomainInput(raw: unknown):
  | { ok: true; domain: string | null }
  | { ok: false; error: string } {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text) {
    return { ok: true, domain: null };
  }
  const normalized = normalizeCustomDomain(text);
  if (!normalized) {
    return {
      ok: false,
      error: "Domain formati noto'g'ri. Masalan: shop.brend.uz yoki brend.uz kiriting.",
    };
  }
  if (isReservedOrPlatformDomain(normalized)) {
    return {
      ok: false,
      error: "Ushbu tizim yoki mahalliy domainni biriktirib bo'lmaydi. Shaxsiy domeningizni kiriting.",
    };
  }
  return { ok: true, domain: normalized };
}

export function validateSellerPortalDomainInput(raw: unknown):
  | { ok: true; domain: string | null }
  | { ok: false; error: string } {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text) {
    return { ok: true, domain: null };
  }
  const normalized = normalizeCustomDomain(text);
  if (!normalized) {
    return {
      ok: false,
      error: "Seller domeni formati noto'g'ri. Masalan: seller.sweetmarket.uz kiriting.",
    };
  }
  if (
    RESERVED_EXACT_DOMAINS.has(normalized) ||
    SELLER_PORTAL_BLOCKED_SUFFIXES.some((suffix) => normalized.endsWith(suffix))
  ) {
    return {
      ok: false,
      error:
        "Asosiy marketpleys (sweetmarket.uz) yoki texnik domen o'rniga alohida subdomen kiriting (masalan: seller.sweetmarket.uz).",
    };
  }
  return { ok: true, domain: normalized };
}

export function normalizeCustomDomainTargetMode(raw: unknown): CustomDomainTargetMode {
  return raw === "cabinet" ? "cabinet" : "storefront";
}

export function normalizeSellerPortalTargetMode(raw: unknown): SellerPortalTargetMode {
  return raw === "directory" ? "directory" : "apply";
}

export function splitDomainApexAndSubdomain(domain: string): {
  isSubdomain: boolean;
  rootDomain: string;
  subdomainLabel: string;
} {
  const parts = domain.split(".").filter(Boolean);
  if (parts.length <= 2) {
    return { isSubdomain: false, rootDomain: domain, subdomainLabel: "@" };
  }
  const secondFromEnd = parts[parts.length - 2];
  const rootPartsCount =
    parts.length >= 3 && KNOWN_PUBLIC_SECOND_LEVEL_PREFIXES.has(secondFromEnd) ? 3 : 2;
  if (parts.length <= rootPartsCount) {
    return { isSubdomain: false, rootDomain: domain, subdomainLabel: "@" };
  }
  return {
    isSubdomain: true,
    rootDomain: parts.slice(parts.length - rootPartsCount).join("."),
    subdomainLabel: parts.slice(0, parts.length - rootPartsCount).join("."),
  };
}

export function buildEskizDnsRecords(
  domain: string,
  verificationToken?: string | null,
  options?: {
    cnameTarget?: string;
    aTargetIp?: string;
  }
): EskizDnsGuide {
  const normalized = normalizeCustomDomain(domain) || domain.trim().toLowerCase();
  const { isSubdomain, rootDomain, subdomainLabel } = splitDomainApexAndSubdomain(normalized);
  const cnameTarget = (options?.cnameTarget || "cname.vercel-dns.com").trim().replace(/\.+$/, "");
  const aTargetIp = (options?.aTargetIp || "76.76.21.21").trim();
  const txtHost = isSubdomain ? `_sweetmarket-verify.${subdomainLabel}` : "_sweetmarket-verify";
  const txtValue = (verificationToken || "sm-verify-pending").trim();

  const records: EskizDnsRecordSpec[] = isSubdomain
    ? [
        {
          type: "CNAME",
          host: subdomainLabel,
          fqdn: normalized,
          value: cnameTarget,
          ttl: "300",
          purposeUz: "Subdomenni platformaga yo'naltirish (Asosiy yozuv)",
          required: true,
        },
        {
          type: "TXT",
          host: txtHost,
          fqdn: `_sweetmarket-verify.${normalized}`,
          value: txtValue,
          ttl: "300",
          purposeUz: "Domain egaligini tasdiqlash (ixtiyoriy, tavsiya etiladi)",
          required: false,
        },
      ]
    : [
        {
          type: "A",
          host: "@",
          fqdn: rootDomain,
          value: aTargetIp,
          ttl: "300",
          purposeUz: "Asosiy domenni server IP manziliga yo'naltirish (Asosiy yozuv)",
          required: true,
        },
        {
          type: "CNAME",
          host: "www",
          fqdn: `www.${rootDomain}`,
          value: cnameTarget,
          ttl: "300",
          purposeUz: "www bilan kirilganda ham ishlashi uchun",
          required: false,
        },
        {
          type: "TXT",
          host: txtHost,
          fqdn: `_sweetmarket-verify.${rootDomain}`,
          value: txtValue,
          ttl: "300",
          purposeUz: "Domain egaligini tasdiqlash (ixtiyoriy, tavsiya etiladi)",
          required: false,
        },
      ];

  const stepsUz = isSubdomain
    ? [
        `Eskiz.uz shaxsiy kabinetiga kiring → "Domenlar" → "${rootDomain}" → "DNS boshqaruvi".`,
        `Yangi CNAME yozuv qo'shing: Host/Nom = "${subdomainLabel}", Qiymat/Target = "${cnameTarget}", TTL = 300.`,
        `Qo'shimcha TXT yozuv qo'shing: Host = "${txtHost}", Qiymat = "${txtValue}".`,
        `Hosting (Vercel Project → Settings → Domains) bo'limiga "${normalized}" domenini biriktirib SSL sertifikatini faollashtiring.`,
        `5–15 daqiqa kutib, pastdagi "DNS (Eskiz) ni tekshirish" tugmasini bosing.`,
      ]
    : [
        `Eskiz.uz shaxsiy kabinetiga kiring → "Domenlar" → "${rootDomain}" → "DNS boshqaruvi".`,
        `Asosiy A yozuv qo'shing (yoki tahrirlang): Host = "@", IPv4 = "${aTargetIp}", TTL = 300.`,
        `Qo'shimcha "www" CNAME yozuvini qo'shing: Host = "www", Qiymat = "${cnameTarget}".`,
        `Hosting (Vercel Project → Settings → Domains) bo'limiga "${rootDomain}" domenini biriktiring.`,
        `DNS yangilangach (5–30 daqiqa), "DNS (Eskiz) ni tekshirish" tugmasini bosing.`,
      ];

  return {
    domain: normalized,
    isSubdomain,
    rootDomain,
    subdomainLabel,
    cnameTarget,
    aTargetIp,
    txtHost,
    txtValue,
    records,
    stepsUz,
  };
}
