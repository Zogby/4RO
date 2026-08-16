import { describe, expect, it } from "vitest";
import { daysUntilReplacement, membraneRejectionRate, normalizeRoHealthThresholds, roHealthStatus, tdsPerformanceDiagnosis } from "./roHealth";

describe("صحة جهاز RO", () => {
  it("يحسب كفاءة عزل الممبرين من قراءات TDS", () => {
    expect(membraneRejectionRate(480, 38)).toBe(92.1);
    expect(membraneRejectionRate(0, 20)).toBeNull();
  });
  it("يحدد المتبقي للمراحل والحالة التشغيلية", () => {
    expect(daysUntilReplacement("2026-08-20T00:00:00.000Z", new Date("2026-08-14T00:00:00.000Z"))).toBe(6);
    expect(roHealthStatus(92, [6, 120])).toBe("ATTENTION_NEEDED");
    expect(roHealthStatus(78, [120])).toBe("CRITICAL");
    expect(roHealthStatus(null, [])).toBe("ATTENTION_NEEDED");
  });
});

describe("التشخيص النصي لأداء TDS", () => {
  it("لا يصدر تشخيصاً عند غياب القراءات الصالحة", () => {
    expect(tdsPerformanceDiagnosis(null, 10).tone).toBe("neutral");
  });

  it("يميّز بين الأداء الحرج والمتابعة والأداء المعتاد", () => {
    expect(tdsPerformanceDiagnosis(500, 120).tone).toBe("critical");
    expect(tdsPerformanceDiagnosis(500, 70).tone).toBe("attention");
    expect(tdsPerformanceDiagnosis(500, 25).tone).toBe("good");
  });
});

describe("عتبات صحة RO القابلة للضبط", () => {
  it("يقبل عتبات مرتبة وصالحة ويستبدل القيم غير الصالحة بالافتراضي", () => {
    expect(normalizeRoHealthThresholds({ attentionRejection: 92, criticalRejection: 82, warningDays: 21, criticalExpiredStages: 3 })).toMatchObject({ attentionRejection: 92, criticalRejection: 82, warningDays: 21, criticalExpiredStages: 3 });
    expect(normalizeRoHealthThresholds({ attentionRejection: 80, criticalRejection: 90 }).criticalRejection).toBe(80);
  });
});
