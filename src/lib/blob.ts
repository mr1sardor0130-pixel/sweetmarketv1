import crypto from "crypto";
import { del, put } from "@vercel/blob";

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "application/pdf": "pdf",
};

const ALLOWED_PURPOSES = new Set([
  "avatar",
  "logo",
  "product",
  "custom_cake",
  "banner",
  "receipt",
  "chat",
  "general",
]);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export function getBlobToken(): string {
  return (process.env.BLOB_READ_WRITE_TOKEN || "").trim();
}

export function getBlobStoreId(): string {
  return (process.env.BLOB_STORE_ID || "").trim();
}

export function getBlobWebhookPublicKey(): string {
  return (process.env.BLOB_WEBHOOK_PUBLIC_KEY || "").trim();
}

export function isBlobConfigured(): boolean {
  return getBlobToken().length > 0;
}

export interface BlobUploadInput {
  dataBase64: string;
  contentType: string;
  originalName?: string;
  purpose?: string;
}

export function isValidBinarySignature(buffer: Buffer, mimeType: string): boolean {
  const mime = mimeType.toLowerCase().trim();
  if (buffer.length < 4) return false;

  if (mime === "image/jpeg" || mime === "image/jpg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mime === "image/png") {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (mime === "image/gif") {
    const head = buffer.subarray(0, 6).toString("ascii");
    return head === "GIF87a" || head === "GIF89a";
  }
  if (mime === "image/webp") {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  if (mime === "application/pdf") {
    return buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-";
  }
  return false;
}

export async function uploadImageToBlob(input: BlobUploadInput) {
  const token = getBlobToken();
  if (!token) {
    throw new Error("Vercel Blob token (BLOB_READ_WRITE_TOKEN) hali sozlanmagan.");
  }

  const normalizedType = input.contentType.toLowerCase().trim();
  const ext = ALLOWED_MIME_TO_EXT[normalizedType];
  if (!ext) {
    throw new Error("Faqat JPG, PNG, WEBP, GIF rasm yoki PDF fayl yuklash mumkin.");
  }

  const rawBase64 = input.dataBase64.includes(",")
    ? input.dataBase64.split(",")[1] || ""
    : input.dataBase64;

  const buffer = Buffer.from(rawBase64, "base64");
  if (!buffer.length) {
    throw new Error("Yuklanayotgan fayl bo'sh.");
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error("Fayl hajmi 5 MB dan oshmasligi kerak.");
  }
  if (!isValidBinarySignature(buffer, normalizedType)) {
    throw new Error("Fayl tarkibi tanlangan rasm/PDF formatiga mos kelmadi.");
  }

  const safePurpose = ALLOWED_PURPOSES.has((input.purpose || "").trim())
    ? (input.purpose || "").trim()
    : "general";

  const safeId = crypto.randomUUID();
  const pathname = `sweetmarket/${safePurpose}/${safeId}.${ext}`;

  const result = await put(pathname, buffer, {
    access: "public",
    contentType: normalizedType,
    token,
    addRandomSuffix: false,
  });

  return {
    url: result.url,
    pathname: result.pathname,
    contentType: normalizedType,
    sizeBytes: buffer.length,
    purpose: safePurpose,
    safeOriginalName: input.originalName
      ? `${input.originalName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 60)}`
      : `${safeId}.${ext}`,
  };
}

export async function deleteBlobByUrl(url: string) {
  const token = getBlobToken();
  if (!token || !url) return;
  try {
    await del(url, { token });
  } catch (err) {
    console.warn("Blob delete warning:", err);
  }
}
