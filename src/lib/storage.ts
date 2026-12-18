import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { ApiError } from "./errors";

const MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

const EXT_MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };

export function maxUploadBytes(): number {
  const mb = Number(process.env.MAX_UPLOAD_MB || 5);
  return (Number.isFinite(mb) && mb > 0 ? mb : 5) * 1024 * 1024;
}

/** Validasi MIME berdasarkan isi file (magic bytes), bukan hanya header klien. */
export function sniffImageMime(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  if (buf.subarray(0, 6).toString("ascii") === "GIF87a" || buf.subarray(0, 6).toString("ascii") === "GIF89a") return "image/gif";
  return null;
}

function uploadDir(): string {
  const dir = process.env.UPLOAD_DIR || "storage/uploads";
  return path.resolve(process.cwd(), dir);
}

function s3Config() {
  return {
    endpoint: process.env.S3_ENDPOINT || "",
    region: process.env.S3_REGION || "us-east-1",
    bucket: process.env.S3_BUCKET || "",
    accessKeyId: process.env.S3_ACCESS_KEY_ID || "",
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || "",
    publicUrl: process.env.S3_PUBLIC_URL || "",
  };
}

export function isS3Enabled(): boolean {
  const c = s3Config();
  return process.env.STORAGE_DRIVER === "s3" && Boolean(c.bucket && c.accessKeyId && c.secretAccessKey);
}

export function isBlobEnabled(): boolean {
  return process.env.STORAGE_DRIVER !== "s3" && Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

export function isSafeUploadKey(key: string): boolean {
  return /^[A-Za-z0-9._-]{4,160}$/.test(key) && !key.includes("..");
}

export async function saveUpload(file: File, prefix = "file"): Promise<{ url: string; key: string; size: number; mime: string }> {
  if (!file || typeof file.arrayBuffer !== "function") throw new ApiError("File tidak ditemukan.", 400, "FILE_REQUIRED");
  const max = maxUploadBytes();
  if (file.size <= 0) throw new ApiError("File kosong.", 400, "EMPTY_FILE");
  if (file.size > max) throw new ApiError(`Ukuran file maksimal ${Math.round(max / 1024 / 1024)} MB.`, 413, "FILE_TOO_LARGE");

  const buf = Buffer.from(await file.arrayBuffer());
  const sniffed = sniffImageMime(buf);
  if (!sniffed || !MIME_EXT[sniffed]) {
    throw new ApiError("Format file tidak didukung. Gunakan JPG, PNG, WEBP, atau GIF.", 415, "UNSUPPORTED_MEDIA_TYPE");
  }
  const declared = (file.type || "").toLowerCase();
  if (declared && declared.startsWith("image/") && declared !== sniffed && !(declared === "image/jpg" && sniffed === "image/jpeg")) {
    throw new ApiError("MIME type file tidak sesuai dengan isinya.", 415, "MIME_MISMATCH");
  }

  const safePrefix = prefix.replace(/[^a-z0-9-]/gi, "").slice(0, 20) || "file";
  const key = `${safePrefix}-${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${MIME_EXT[sniffed]}`;

  if (isS3Enabled()) {
    const c = s3Config();
    try {
      const { S3Client, PutObjectCommand } = await import("@aws-sdk/client-s3");
      const client = new S3Client({
        region: c.region,
        endpoint: c.endpoint || undefined,
        forcePathStyle: Boolean(c.endpoint),
        credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
      });
      await client.send(new PutObjectCommand({ Bucket: c.bucket, Key: key, Body: buf, ContentType: sniffed, CacheControl: "public, max-age=31536000, immutable" }));
      const url = c.publicUrl ? `${c.publicUrl.replace(/\/$/, "")}/${key}` : `/api/v1/files/${key}`;
      return { url, key, size: buf.length, mime: sniffed };
    } catch (e) {
      console.error("[storage] gagal upload ke S3", e);
      throw new ApiError("Gagal mengunggah file ke object storage.", 502, "STORAGE_ERROR");
    }
  }

  if (isBlobEnabled()) {
    try {
      const { put } = await import("@vercel/blob");
      const blob = await put(`uploads/${key}`, buf, {
        access: "public",
        contentType: sniffed,
        addRandomSuffix: false,
      });
      return { url: blob.url, key, size: buf.length, mime: sniffed };
    } catch (e) {
      console.error("[storage] gagal upload ke Vercel Blob", e);
      throw new ApiError("Gagal mengunggah file ke storage.", 502, "STORAGE_ERROR");
    }
  }

  const dir = uploadDir();
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, key), buf);
  return { url: `/api/v1/files/${key}`, key, size: buf.length, mime: sniffed };
}

export async function readUpload(key: string): Promise<{ buffer: Buffer; mime: string } | null> {
  if (!isSafeUploadKey(key)) return null;
  const ext = key.split(".").pop()?.toLowerCase() || "";
  const mime = EXT_MIME[ext];
  if (!mime) return null;
  try {
    const buffer = await readFile(path.join(uploadDir(), key));
    return { buffer, mime };
  } catch {
    return null;
  }
}
