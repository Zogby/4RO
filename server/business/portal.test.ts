import { describe, expect, it } from "vitest";
import { assertPortalRateLimit, PORTAL_SECURITY } from "./portal";

describe("حماية بوابة الزبون", () => {
  it("تحدد عدد المحاولات لكل عنوان ضمن نافذة زمنية", () => {
    const ip = `test-${Date.now()}`; const now = Date.now();
    for (let attempt = 0; attempt < PORTAL_SECURITY.maxAttempts; attempt += 1) assertPortalRateLimit(ip, now);
    expect(() => assertPortalRateLimit(ip, now)).toThrow("يرجى الانتظار");
  });
  it("تجعل مدة الجلسة محددة وقصيرة", () => {
    expect(PORTAL_SECURITY.sessionMinutes).toBe(30);
  });
});
