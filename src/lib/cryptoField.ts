import crypto from "crypto";

const ENC_PREFIX = "enc:v1:";
let cachedKey: Buffer | null = null;

function getEncryptionKey(): Buffer {
  if (cachedKey) return cachedKey;

  const dedicated = (process.env.DATA_ENCRYPTION_KEY || "").trim();
  if (/^[0-9a-fA-F]{64}$/.test(dedicated)) {
    cachedKey = Buffer.from(dedicated, "hex");
    return cachedKey;
  }

  const seed =
    dedicated ||
    [
      process.env.SESSION_SECRET || "",
      process.env.DATABASE_URL || "",
      process.env.ADMIN_PASSCODE || "",
      process.env.TELEGRAM_BOT_TOKEN || "",
      process.env.ADMIN_TELEGRAM_ID || "",
    ]
      .map((s) => s.trim())
      .filter(Boolean)
      .join("|");

  if (seed) {
    cachedKey = crypto
      .createHmac("sha256", "sweetmarket-field-encryption-v1")
      .update(seed)
      .digest();
    return cachedKey;
  }

  cachedKey = crypto.randomBytes(32);
  return cachedKey;
}

export function isEncryptedField(value: unknown): boolean {
  return typeof value === "string" && value.startsWith(ENC_PREFIX);
}

export function encryptField(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  if (trimmed.startsWith(ENC_PREFIX)) return trimmed;

  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(trimmed, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptField(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const str = String(value);
  if (!str) return null;
  if (!str.startsWith(ENC_PREFIX)) return str;

  try {
    const body = str.slice(ENC_PREFIX.length);
    const parts = body.split(":");
    if (parts.length !== 3) return null;
    const [ivHex, tagHex, cipherHex] = parts;
    const iv = Buffer.from(ivHex, "hex");
    const tag = Buffer.from(tagHex, "hex");
    const encrypted = Buffer.from(cipherHex, "hex");

    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString("utf8");
  } catch (err) {
    console.error("Field decryption error:", err);
    return null;
  }
}

export function maskSecretValue(value: string | null | undefined): string | null {
  const plain = decryptField(value);
  if (!plain) return null;
  if (plain.length <= 4) return "****";
  return `${plain.slice(0, 2)}${"*".repeat(Math.min(8, plain.length - 4))}${plain.slice(-2)}`;
}
