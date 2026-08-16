import { describe, expect, it } from "vitest";
import { operationalHelpText } from "./operationalHelp";

describe("المساعدة التشغيلية الموحدة", () => {
  it("تقدم إرشاداً محدداً للدفعات والمواعيد والمخزون والإعدادات الحساسة", () => {
    expect(operationalHelpText.payments).toContain("الدولار والليرة منفصلين");
    expect(operationalHelpText.appointments).toContain("الزيارة المنزلية");
    expect(operationalHelpText.inventory).toContain("حركة موثقة");
    expect(operationalHelpText.settings).toContain("لا تشارك رموز الربط");
  });
});
