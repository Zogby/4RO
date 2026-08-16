import { describe, expect, it } from "vitest";
import { maintenanceFileContext } from "./files";

describe("سياق صورة الصيانة الخاصة", () => {
  it("يربط كل صورة صيانة بالزبون والجهاز وأمر الصيانة نفسه", () => {
    expect(maintenanceFileContext({ id: 81, customerId: 22, deviceId: 47 })).toEqual({ customerId: 22, deviceId: 47, maintenanceJobId: 81 });
  });

  it("يحفظ غياب الجهاز بوضوح عندما تكون الصيانة غير مرتبطة بجهاز", () => {
    expect(maintenanceFileContext({ id: 82, customerId: 22, deviceId: null })).toEqual({ customerId: 22, deviceId: null, maintenanceJobId: 82 });
  });
});
