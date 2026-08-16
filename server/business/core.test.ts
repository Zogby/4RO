import { describe, expect, it } from "vitest";
import { calculateNextReplacement, defaultDeviceName, enrichCustomerDiscovery, findDuplicateActiveCustomer, hasValidDeviceWarranty, invoiceItemCostSnapshot, isAllowed, normalizePhone, prepareDeviceUpdate } from "./core";

describe("قواعد العمل الأساسية", () => {
  it("يوحد أرقام الهاتف المحلية والدولية", () => {
    expect(normalizePhone("0933 123 456")).toBe("+963933123456");
    expect(normalizePhone("00963-933-123-456")).toBe("+963933123456");
    expect(normalizePhone("+963933123456")).toBe("+963933123456");
  });

  it("لا يجعل أي اسم جهاز متخطى فارغاً", () => {
    expect(defaultDeviceName(2)).toBe("فلتر المنزل 2");
  });

  it("يرفض ضمان جهاز ينتهي قبل تاريخ تركيبه", () => {
    expect(hasValidDeviceWarranty(new Date("2026-08-14"), new Date("2027-08-14"))).toBe(true);
    expect(hasValidDeviceWarranty(new Date("2026-08-14"), new Date("2026-08-13"))).toBe(false);
  });

  it("يحافظ على الضمان السابق عند تعديل بيانات جهاز أخرى ويرفض تعارض التاريخ الجديد", () => {
    const installedAt = new Date("2026-01-01"); const warrantyUntil = new Date("2027-01-01");
    expect(prepareDeviceUpdate({ brand: "Aqua" }, { installedAt, warrantyUntil })).toMatchObject({ brand: "Aqua", installedAt, warrantyUntil });
    expect(() => prepareDeviceUpdate({ installedAt: new Date("2027-02-01") }, { installedAt, warrantyUntil })).toThrow("لا يمكن أن ينتهي الضمان قبل تاريخ تركيب الجهاز");
  });

  it("يحسب الموعد التالي فقط عند وجود مدة صالحة", () => {
    expect(calculateNextReplacement(new Date("2026-01-15T00:00:00Z"), 6)?.toISOString()).toBe("2026-07-15T00:00:00.000Z");
    expect(calculateNextReplacement(new Date(), null)).toBeNull();
  });

  it("يفصل صلاحية المالك عن الصلاحيات المقيدة", () => {
    expect(isAllowed(["*"], "finance.view")).toBe(true);
    expect(isAllowed(["customers.view"], "finance.view")).toBe(false);
  });

  it("يبني بطاقة الزبون الذكية من آخر جهاز وأقرب موعد فقط", () => {
    const first = new Date("2026-08-20T09:00:00Z");
    const result = enrichCustomerDiscovery(
      [{ id: 1, name: "أحمد" }, { id: 2, name: "ليلى" }],
      [
        { customerId: 1, displayName: "فلتر المطبخ", createdAt: new Date("2026-08-10T00:00:00Z") },
        { customerId: 1, displayName: "فلتر قديم", createdAt: new Date("2026-08-01T00:00:00Z") },
      ],
      [{ customerId: 1, scheduledAt: first, serviceType: "تبديل شمعات" }],
    );
    expect(result[0]).toMatchObject({ latestDeviceName: "فلتر المطبخ", nextAppointmentAt: first, nextAppointmentType: "تبديل شمعات" });
    expect(result[1]).toMatchObject({ latestDeviceName: null, nextAppointmentAt: null, nextAppointmentType: null });
  });

  it("يمنع التعديل إلى رقم زبون نشط آخر ويستثني الزبون نفسه", () => {
    const matches = [{ id: 7, name: "أحمد" }, { id: 9, name: "ليلى" }];
    expect(findDuplicateActiveCustomer(matches, 7)).toEqual({ id: 9, name: "ليلى" });
    expect(findDuplicateActiveCustomer([{ id: 7, name: "أحمد" }], 7)).toBeUndefined();
  });

  it("يلتقط تكلفة الصنف داخل الفاتورة وقت الاعتماد", () => {
    expect(invoiceItemCostSnapshot({ purchaseCostUsd: "7.50", purchaseCostSyp: "112500" })).toEqual({ costUsd: "7.50", costSyp: "112500" });
    expect(invoiceItemCostSnapshot()).toEqual({ costUsd: "0", costSyp: "0" });
  });
});
