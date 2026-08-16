import { describe, expect, it } from "vitest";
import { syncStatusMessage } from "./syncStatus";

describe("رسائل حالة المزامنة", () => {
  it("يوضح الانقطاع مع عدد العمليات المحفوظة", () => {
    expect(syncStatusMessage("offline", 2)).toContain("2 عملية محفوظة");
    expect(syncStatusMessage("offline", 0)).toContain("ستُحفظ العمليات محلياً");
  });

  it("يوضح الإرسال والفشل والجاهزية", () => {
    expect(syncStatusMessage("syncing", 3)).toContain("مزامنة 3 عملية");
    expect(syncStatusMessage("error", 1)).toContain("إعادة المحاولة");
    expect(syncStatusMessage("conflict", 1)).toContain("مراجعة المالك");
    expect(syncStatusMessage("ready", 0)).toContain("لا توجد عمليات معلقة");
  });
});
