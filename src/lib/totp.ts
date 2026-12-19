import crypto from "crypto";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/**
 * Encodes raw bytes to unpadded RFC 4648 Base32 (compatible with Google Authenticator, Authy, 1Password).
 */
export function encodeBase32(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";

  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

/**
 * Decodes an RFC 4648 Base32 secret (ignores spaces, dashes, padding, and case).
 */
export function decodeBase32(rawSecret: string): Buffer {
  const clean = String(rawSecret || "")
    .toUpperCase()
    .replace(/[\s=-]+/g, "");
  if (!clean) {
    throw new Error("Empty Base32 secret");
  }

  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) {
      throw new Error(`Invalid Base32 character: ${clean[i]}`);
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

/**
 * Generates a cryptographically secure 160-bit Base32 TOTP secret (32 characters).
 */
export function generateTotpSecret(numBytes = 20): string {
  const bytes = Math.max(10, Math.min(64, Math.floor(numBytes)));
  return encodeBase32(crypto.randomBytes(bytes));
}

/**
 * Builds an otpauth://totp/... URI for QR codes and authenticator apps.
 */
export function buildTotpUri(params: {
  issuer: string;
  label: string;
  secret: string;
  period?: number;
  digits?: number;
}): string {
  const issuer = String(params.issuer || "SweetMarket CRM").trim();
  const label = String(params.label || "Admin").trim();
  const secret = String(params.secret || "")
    .toUpperCase()
    .replace(/[\s=-]+/g, "");
  const period = params.period ?? 30;
  const digits = params.digits ?? 6;
  const account = `${encodeURIComponent(issuer)}:${encodeURIComponent(label)}`;
  return `otpauth://totp/${account}?secret=${encodeURIComponent(secret)}&issuer=${encodeURIComponent(
    issuer
  )}&algorithm=SHA1&digits=${digits}&period=${period}`;
}

function generateHotp(key: Buffer, counter: number, digits = 6): string {
  const buf = Buffer.alloc(8);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  buf.writeUInt32BE(high, 0);
  buf.writeUInt32BE(low, 4);

  const hmac = crypto.createHmac("sha1", key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const mod = 10 ** digits;
  return String(binary % mod).padStart(digits, "0");
}

/**
 * Computes the current 6-digit RFC 6238 TOTP token for the given Base32 secret.
 */
export function generateTotpToken(
  secret: string,
  timestampMs = Date.now(),
  periodSeconds = 30,
  digits = 6
): string {
  const key = decodeBase32(secret);
  const counter = Math.floor(timestampMs / 1000 / periodSeconds);
  return generateHotp(key, counter, digits);
}

/**
 * Constant-time verification of a 6-digit RFC 6238 TOTP code.
 * windowSteps=2 tolerates ±60 seconds of phone/server clock drift.
 */
export function verifyTotpToken(params: {
  secret: string | null | undefined;
  token: string | null | undefined;
  windowSteps?: number;
  timestampMs?: number;
  periodSeconds?: number;
  digits?: number;
}): boolean {
  const secret = String(params.secret || "").trim();
  const token = String(params.token || "").replace(/\s+/g, "").trim();
  const digits = params.digits ?? 6;
  if (!secret || !new RegExp(`^\\d{${digits}}$`).test(token)) {
    return false;
  }

  let key: Buffer;
  try {
    key = decodeBase32(secret);
  } catch {
    return false;
  }

  const periodSeconds = params.periodSeconds ?? 30;
  const windowSteps = Math.max(0, Math.min(4, params.windowSteps ?? 2));
  const currentStep = Math.floor((params.timestampMs ?? Date.now()) / 1000 / periodSeconds);
  const tokenBuf = Buffer.from(token, "utf8");

  let matched = false;
  for (let delta = -windowSteps; delta <= windowSteps; delta++) {
    const candidate = generateHotp(key, currentStep + delta, digits);
    const candidateBuf = Buffer.from(candidate, "utf8");
    if (
      candidateBuf.length === tokenBuf.length &&
      crypto.timingSafeEqual(candidateBuf, tokenBuf)
    ) {
      matched = true;
    }
  }
  return matched;
}
