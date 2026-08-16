import { describe, expect, it } from "vitest";
import { customerIdFromSearch, hasPreselectedMaintenanceCustomer, maintenancePathForCustomer } from "./customerFlow";

describe("مسار الزبون الذكي", () => {
  it("يبني رابط صيانة يحمل معرّف الزبون المختار فقط", () => {
    expect(maintenancePathForCustomer(17)).toBe("/maintenance?customerId=17");
  });

  it("يمرر اختيار بطاقة الزبون إلى حالة الصيانة المحددة مسبقاً", () => {
    const path = maintenancePathForCustomer(17);
    const search = path.split("?")[1] ?? "";
    expect(customerIdFromSearch(search)).toBe("17");
    expect(hasPreselectedMaintenanceCustomer(search)).toBe(true);
  });

  it("يقبل معرّف الزبون الرقمي ويرفض القيم غير الآمنة", () => {
    expect(customerIdFromSearch("?customerId=17")).toBe("17");
    expect(customerIdFromSearch("?customerId=17abc")).toBe("");
    expect(customerIdFromSearch("?customerId=-1")).toBe("");
    expect(hasPreselectedMaintenanceCustomer("?customerId=abc")).toBe(false);
  });
});
