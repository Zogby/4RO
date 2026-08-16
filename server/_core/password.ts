// Self-hosted email + password authentication helpers.
// Uses Node.js built-in scrypt (no native deps required).

import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const KEY_LEN = 64;
const SALT_LEN = 16;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 };

export function hashPassword(plaintext: string): string {
  if (!plaintext || plaintext.length < 6) {
    throw new Error("كلمة المرور يجب أن تكون 6 أحرف على الأقل");
  }
  const salt = randomBytes(SALT_LEN);
  const hash = scryptSync(plaintext, salt, KEY_LEN, SCRYPT_PARAMS);
  // Format: scrypt$<N>$<r>$<p>$<saltHex>$<hashHex>
  return `scrypt$${SCRYPT_PARAMS.N}$${SCRYPT_PARAMS.r}$${SCRYPT_PARAMS.p}$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export function verifyPassword(plaintext: string, stored: string | null | undefined): boolean {
  if (!stored) return false;
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = Buffer.from(parts[4], "hex");
  const expectedHash = Buffer.from(parts[5], "hex");
  if (!Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p) || !salt.length || !expectedHash.length) {
    return false;
  }
  try {
    const actual = scryptSync(plaintext, salt, expectedHash.length, { N, r, p, maxmem: SCRYPT_PARAMS.maxmem });
    return actual.length === expectedHash.length && timingSafeEqual(actual, expectedHash);
  } catch {
    return false;
  }
}

/** Returns `local:<email>` — the openId we store for self-hosted users. */
export function emailToOpenId(email: string): string {
  return `local:${email.toLowerCase().trim()}`;
}
