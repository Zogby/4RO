import { describe, expect, it } from "vitest";
import { productQrCode, purchaseReceiptTotals } from "./inventory";

describe("رموز الأصناف", () => {
  it("يفضل QR المعطى ثم الباركود ثم رمزاً مولداً عند إنشاء الصنف", () => {
    expect(productQrCode(" QR-1 ", "BAR-1", "PRD-AUTO")).toBe("QR-1");
    expect(productQrCode(undefined, " BAR-1 ", "PRD-AUTO")).toBe("BAR-1");
    expect(productQrCode(undefined, undefined, "PRD-AUTO")).toBe("PRD-AUTO");
  });
});

describe("إجماليات استلام الشراء", () => {
  it("يحفظ إجمالي العملتين مستقلاً ويطبق تقريب الليرة مرة واحدة على الإجمالي", () => {
    expect(purchaseReceiptTotals({ unitCostUsd: 3.25, unitCostSyp: 10125, quantity: 3, roundingSyp: 1000 })).toEqual({ totalUsd: 9.75, totalSyp: 30000 });
  });
});
