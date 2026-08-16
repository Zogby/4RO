import { createHmac, timingSafeEqual } from "node:crypto";

export type TelegramMiniIdentity = { id: string; first_name?: string; username?: string; authDate: number };

export function verifyTelegramMiniInitData(initData: string, botToken: string | undefined, nowSeconds = Math.floor(Date.now() / 1000), maxAgeSeconds = 600): TelegramMiniIdentity | null {
  if (!initData || !botToken) return null;
  const params = new URLSearchParams(initData); const suppliedHash = params.get("hash"); const authDate = Number(params.get("auth_date")); const userRaw = params.get("user");
  if (!suppliedHash || !userRaw || !Number.isInteger(authDate) || authDate > nowSeconds + 30 || nowSeconds - authDate > maxAgeSeconds) return null;
  params.delete("hash");
  const dataCheckString = Array.from(params.entries()).sort(([left], [right]) => left.localeCompare(right)).map(([key, value]) => `${key}=${value}`).join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const calculatedHash = createHmac("sha256", secret).update(dataCheckString).digest("hex");
  const expected = Buffer.from(calculatedHash, "hex"); const received = Buffer.from(suppliedHash, "hex");
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
  try { const user = JSON.parse(userRaw) as { id?: number | string; first_name?: string; username?: string }; if (!user.id) return null; return { id: String(user.id), first_name: user.first_name, username: user.username, authDate }; } catch { return null; }
}
