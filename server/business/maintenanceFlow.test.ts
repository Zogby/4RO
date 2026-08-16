import { describe, expect, it } from "vitest";
import { maintenanceDisplayNumber, nextStageNumber, reorderedStageIds, replacementStageForItem, stageSchedule } from "./core";

describe("ترقيم الصيانة المقروء", () => {
  it("ينتج رقماً متسلسلاً واضحاً ومقترناً بسنة إنشاء المسودة", () => {
    expect(maintenanceDisplayNumber(42, new Date("2026-08-14T10:00:00.000Z"))).toBe("MNT-2026-000042");
  });

  it("لا يعتمد على المعرّف الخارجي العشوائي الذي لا يظهر للعامل", () => {
    const display = maintenanceDisplayNumber(7, new Date("2025-01-01T00:00:00.000Z"));
    expect(display).toBe("MNT-2025-000007");
    expect(display).not.toContain("mnt_");
  });
});

describe("ربط بند الصيانة بمرحلة RO", () => {
  it("لا يسمح بتحديث مرحلة من دون جهاز ومرحلة ومدة استبدال صريحة", () => {
    expect(replacementStageForItem({ deviceId: 4, replacementMonths: 6 })).toBeNull();
    expect(replacementStageForItem({ deviceId: 4, stageNumber: 2 })).toBeNull();
    expect(replacementStageForItem({ stageNumber: 2, replacementMonths: 6 })).toBeNull();
  });

  it("يحافظ على رقم المرحلة المختار بدقة عند وجود جميع بيانات الاستبدال", () => {
    expect(replacementStageForItem({ deviceId: 4, stageNumber: 3, replacementMonths: 6 })).toEqual({ deviceId: 4, stageNumber: 3, replacementMonths: 6 });
  });
});

describe("جدولة المرحلة المعدلة", () => {
  it("يعيد حساب الموعد من تاريخ التركيب والعمر المختارين", () => {
    expect(stageSchedule(new Date("2026-01-15T00:00:00.000Z"), 6).nextReplacementAt?.toISOString()).toBe("2026-07-15T00:00:00.000Z");
    expect(stageSchedule(null, 6).nextReplacementAt).toBeNull();
  });
});

describe("إدارة تسلسل مراحل RO", () => {
  it("يحدد رقم المرحلة التالية ويعيد ترتيب المعرفات من دون فقدها", () => {
    expect(nextStageNumber([1, 3, null])).toBe(4);
    expect(reorderedStageIds(["a", "b", "c"], 1, -1)).toEqual(["b", "a", "c"]);
    expect(reorderedStageIds(["a", "b"], 0, -1)).toEqual(["a", "b"]);
  });
});
