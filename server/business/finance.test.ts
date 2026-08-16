import { describe, expect, it } from "vitest";
import { convertUsdToSyp, roundSypAmount, settledPaymentAmount } from "./currency";
import { financialSettingsSnapshot, operatingProfitability, paidAfterPaymentReversal, signedCashMovementAmount } from "./finance";

describe("سعر الصرف والتقريب", () => {
  it("يحوّل الدولار إلى الليرة بالسعر المعطى ثم يطبق أقرب مضاعف للتقريب", () => {
    expect(convertUsdToSyp(12.34, 15_000, 500)).toBe(185_000);
    expect(convertUsdToSyp(12.34, 15_000, 0)).toBe(185_100);
  });

  it("لا يقبل سعراً صفرياً أو مبلغاً سالباً ويحافظ على التقريب الصريح", () => {
    expect(roundSypAmount(12_751, 500)).toBe(13_000);
    expect(() => convertUsdToSyp(-1, 15_000)).toThrow("بيانات التحويل غير صالحة");
    expect(() => convertUsdToSyp(1, 0)).toThrow("بيانات التحويل غير صالحة");
  });

  it("يسوي دفعة الليرة بالتقريب لكنه يحفظ دفعة الدولار كما هي", () => {
    expect(settledPaymentAmount("SYP", 12_751, 500)).toBe(13_000);
    expect(settledPaymentAmount("USD", 12.75, 500)).toBe(12.75);
    expect(() => settledPaymentAmount("SYP", 0, 500)).toThrow("مبلغ الدفعة غير صالح");
  });

  it("يعكس الدفعة من الرصيد المسجل من دون تحويل العملة أو السماح بتجاوز المدفوع", () => {
    expect(paidAfterPaymentReversal(250_000, 75_000)).toBe(175_000);
    expect(paidAfterPaymentReversal(25.5, 5.5)).toBe(20);
    expect(() => paidAfterPaymentReversal(50, 60)).toThrow("مبلغ العكس أكبر من المدفوع المسجل");
  });

  it("يحس��ب رصيد الصندوق حسب اتجاه القبض والدفع وعكس الدفعة", () => {
    expect(signedCashMovementAmount("receipt", 50)).toBe(50);
    expect(signedCashMovementAmount("deposit", 20)).toBe(20);
    expect(signedCashMovementAmount("payment", 15)).toBe(-15);
    expect(signedCashMovementAmount("owner_withdrawal", 10)).toBe(-10);
    expect(() => signedCashMovementAmount("payment", -1)).toThrow("مبلغ حركة الصندوق غير صالح");
  });

  it("يلتقط سعر الصرف والتقريب التاريخيين ويعود لقيم آمنة عند فساد الإعداد", () => {
    expect(financialSettingsSnapshot({ exchangeRate: "14500", roundingSyp: "500" })).toEqual({ exchangeRate: 14500, roundingSyp: 500 });
    expect(financialSettingsSnapshot({ exchangeRate: 0, roundingSyp: -50 })).toEqual({ exchangeRate: 1, roundingSyp: 0 });
  });

  it("يحسب الربحية التشغيلية من تكلفة الفاتورة التاريخية والمصروفات لكل عملة على حدة", () => {
    expect(operatingProfitability({ usd: "100", syp: "900000" }, { usd: "35", syp: "240000" }, { usd: "10", syp: "50000" })).toMatchObject({ gross: { usd: 65, syp: 660000 }, net: { usd: 55, syp: 610000 } });
  });
});
