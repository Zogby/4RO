// Local filesystem storage.
// Files are saved under STORAGE_DIR (default: ./data/uploads),
// and served publicly via the /storage/* route (see storageProxy.ts).

import fs from "node:fs";
import path from "node:path";

const STORAGE_DIR = process.env.STORAGE_DIR || path.resolve(process.cwd(), "data", "uploads");

function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function normalizeKey(relKey: string): string {
  // Strip leading slashes and prevent path traversal.
  return relKey.replace(/^\/+/, "").replace(/\.\.\//g, "").replace(/\\+/g, "/");
}

function appendHashSuffix(relKey: string): string {
  const hash = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  const lastDot = relKey.lastIndexOf(".");
  if (lastDot === -1) return `${relKey}_${hash}`;
  return `${relKey.slice(0, lastDot)}_${hash}${relKey.slice(lastDot)}`;
}

function safeJoin(base: string, rel: string): string {
  const full = path.resolve(base, rel);
  // Ensure the resolved path is still inside base dir.
  if (!full.startsWith(path.resolve(base) + path.sep) && full !== path.resolve(base)) {
    throw new Error("Invalid storage path");
  }
  return full;
}

export async function storagePut(
  relKey: string,
  data: Buffer | Uint8Array | string,
  contentType = "application/octet-stream",
): Promise<{ key: string; url: string }> {
  const key = appendHashSuffix(normalizeKey(relKey));
  ensureDir(STORAGE_DIR);
  const fullPath = safeJoin(STORAGE_DIR, key);
  ensureDir(path.dirname(fullPath));

  const buf = typeof data === "string" ? Buffer.from(data, "utf-8") : Buffer.from(data as Uint8Array);
  fs.writeFileSync(fullPath, buf);
  // contentType is currently unused for local FS, but kept for API compatibility.
  void contentType;

  return { key, url: `/storage/${key}` };
}

export async function storageGet(relKey: string): Promise<{ key: string; url: string }> {
  const key = normalizeKey(relKey);
  return { key, url: `/storage/${key}` };
}

export async function storageGetSignedUrl(relKey: string): Promise<string> {
  // For local storage, files are served directly — no signing required.
  const key = normalizeKey(relKey);
  return `/storage/${key}`;
}

export function getStorageDir(): string {
  return STORAGE_DIR;
}
