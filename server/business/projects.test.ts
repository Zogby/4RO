import { describe, expect, it } from "vitest";
import { normalizedManufacturingStages, validateIndustrialProjectQuote } from "./projects";

describe("عرض سعر وضمان المشروع الصناعي", () => {
  it("يقبل سعري الدولار والليرة المستقلين مع تاريخ ضمان صحيح", () => {
    const warrantyUntil = new Date("2027-01-01T00:00:00.000Z");
    expect(validateIndustrialProjectQuote(1500, 22_500_000, warrantyUntil)).toEqual({ quotedUsd: 1500, quotedSyp: 22_500_000, warrantyUntil });
  });

  it("يرفض القيم السالبة أو تاريخ الضمان غير الصالح", () => {
    expect(() => validateIndustrialProjectQuote(-1, 0)).toThrow("قيم عرض السعر غير صالحة");
    expect(() => validateIndustrialProjectQuote(0, 0, new Date("invalid"))).toThrow("تاريخ الضمان غير صالح");
  });
});

describe("أمر تصنيع المحطة", () => {
  it("يستخدم مراحل افتراضية عملية وينظف المراحل المخصصة من التكرار والفراغ", () => {
    expect(normalizedManufacturingStages()).toEqual(["تجهيز المكونات", "تجميع المنظومة", "اختبار الجودة", "التجهيز للتركيب"]);
    expect(normalizedManufacturingStages([" تحضير ", "", "اختبار", "تحضير"])).toEqual(["تحضير", "اختبار"]);
  });
});
