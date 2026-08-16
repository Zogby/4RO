import { describe, expect, it } from "vitest";
import { deviceUpdateInputSchema } from "./business";

describe("عقد تحديث الجهاز", () => {
  it("يقبل تحديث الموقع والضمان وقراءات TDS والبيانات الفنية معاً", () => {
    const result = deviceUpdateInputSchema.parse({ externalId: "dev_123", locationId: 12, brand: "Aqua", serialNumber: "SN-55", installedAt: new Date("2026-01-01"), warrantyUntil: new Date("2027-01-01"), tdsBefore: 380, tdsAfter: 25 });
    expect(result).toMatchObject({ locationId: 12, brand: "Aqua", serialNumber: "SN-55", tdsBefore: 380, tdsAfter: 25 });
  });

  it("يرفض موقعاً غير صالح أو قيمة TDS سالبة", () => {
    expect(deviceUpdateInputSchema.safeParse({ externalId: "dev_123", locationId: 0 }).success).toBe(false);
    expect(deviceUpdateInputSchema.safeParse({ externalId: "dev_123", tdsAfter: -1 }).success).toBe(false);
  });
});
