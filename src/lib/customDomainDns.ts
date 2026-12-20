import crypto from "crypto";
import { promises as dns } from "dns";
import {
  buildEskizDnsRecords,
  CustomDomainStatus,
  EskizDnsGuide,
  normalizeCustomDomain,
} from "./customDomain.ts";

export interface DomainDnsVerificationResult {
  domain: string;
  status: CustomDomainStatus;
  verified: boolean;
  routingOk: boolean;
  cnameOk: boolean;
  aOk: boolean;
  txtOk: boolean;
  resolvedCnames: string[];
  resolvedIps: string[];
  resolvedTxt: string[];
  diagnosticUz: string;
  checkedAt: string;
  guide: EskizDnsGuide;
}

export function generateDomainVerificationToken(): string {
  return `sm-verify-${crypto.randomBytes(12).toString("hex")}`;
}

export function resolveServerDnsTargets(): {
  cnameTarget: string;
  aTargetIp: string;
  acceptedAValues: string[];
  acceptedCnameSuffixes: string[];
} {
  const cnameTarget = (process.env.CUSTOM_DOMAIN_CNAME_TARGET || "cname.vercel-dns.com")
    .trim()
    .toLowerCase()
    .replace(/\.+$/, "");
  const aTargetIp = (process.env.CUSTOM_DOMAIN_A_RECORD || "76.76.21.21").trim();
  const extraIps = String(process.env.CUSTOM_DOMAIN_EXTRA_IPS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const acceptedAValues = Array.from(
    new Set([aTargetIp, "76.76.21.21", "76.76.21.98", "76.76.21.142", ...extraIps])
  );
  const acceptedCnameSuffixes = Array.from(
    new Set([cnameTarget, "vercel-dns.com", "sweetmarket.uz"])
  );

  return { cnameTarget, aTargetIp, acceptedAValues, acceptedCnameSuffixes };
}

function withDnsTimeout<T>(promise: Promise<T>, fallback: T, ms = 4500): Promise<T> {
  return Promise.race([
    promise.catch(() => fallback),
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

export async function verifyCustomDomainDns(
  rawDomain: string,
  verificationToken?: string | null
): Promise<DomainDnsVerificationResult> {
  const domain = normalizeCustomDomain(rawDomain) || rawDomain.trim().toLowerCase();
  const { cnameTarget, aTargetIp, acceptedAValues, acceptedCnameSuffixes } =
    resolveServerDnsTargets();
  const guide = buildEskizDnsRecords(domain, verificationToken, {
    cnameTarget,
    aTargetIp,
  });

  const [cnames, aRecords, txtSub, txtRoot] = await Promise.all([
    withDnsTimeout(dns.resolveCname(domain), [] as string[]),
    withDnsTimeout(dns.resolve4(domain), [] as string[]),
    withDnsTimeout(dns.resolveTxt(`_sweetmarket-verify.${domain}`), [] as string[][]),
    withDnsTimeout(dns.resolveTxt(domain), [] as string[][]),
  ]);

  const normalizedCnames = cnames.map((c) => c.trim().toLowerCase().replace(/\.+$/, ""));
  const normalizedIps = aRecords.map((ip) => ip.trim());
  const flattenedTxt = [...txtSub, ...txtRoot]
    .map((chunks) => chunks.join("").trim())
    .filter(Boolean);

  const cnameOk = normalizedCnames.some(
    (cn) =>
      acceptedCnameSuffixes.some((suffix) => cn === suffix || cn.endsWith(`.${suffix}`)) ||
      /^(?:[a-z0-9-]+\.)?vercel-dns(?:-\d+)?\.com$/.test(cn)
  );
  const aOk = normalizedIps.some((ip) => acceptedAValues.includes(ip));
  const txtOk = Boolean(
    verificationToken &&
      flattenedTxt.some((entry) => entry === verificationToken || entry.includes(verificationToken))
  );

  const routingOk = cnameOk || aOk;
  const verified = routingOk;

  let status: CustomDomainStatus = "pending";
  let diagnosticUz = "";

  if (routingOk) {
    status = "active";
    diagnosticUz = txtOk
      ? `DNS va TXT yozuvlari to'liq tasdiqlandi (${cnameOk ? normalizedCnames[0] : normalizedIps.join(", ")}). Domain faol!`
      : `DNS yo'naltirish faol (${cnameOk ? normalizedCnames[0] : normalizedIps.join(", ")}). Domain ishlashga tayyor!`;
  } else if (normalizedCnames.length > 0 || normalizedIps.length > 0) {
    status = txtOk ? "pending" : "failed";
    const foundDesc = [
      normalizedCnames.length ? `CNAME: ${normalizedCnames.join(", ")}` : "",
      normalizedIps.length ? `A: ${normalizedIps.join(", ")}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    diagnosticUz = `Hozircha DNS boshqa manzilga qaragan (${foundDesc}). Eskiz DNS jadvalini yuqoridagi qiymatlarga moslang.`;
  } else {
    status = "pending";
    diagnosticUz =
      "DNS yozuvlari hali topilmadi (yoki Eskiz DNS tarqalishi 5–30 daqiqa davom etmoqda).";
  }

  return {
    domain,
    status,
    verified,
    routingOk,
    cnameOk,
    aOk,
    txtOk,
    resolvedCnames: normalizedCnames,
    resolvedIps: normalizedIps,
    resolvedTxt: flattenedTxt,
    diagnosticUz,
    checkedAt: new Date().toISOString(),
    guide,
  };
}
