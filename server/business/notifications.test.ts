import { describe, expect, it } from "vitest";
import { renderNotificationTemplate } from "./notifications";

describe("قوالب التنبيهات التشغيلية", () => {
  it("يستبدل المتغيرات المصرح بها ويُبقي المتغير غير المعروف ظاهراً", () => {
    expect(renderNotificationTemplate("{level}: {device} — {rejection}", { level: "متابعة", device: "فلتر المنزل", rejection: "88%" })).toBe("متابعة: فلتر المنزل — 88%");
    expect(renderNotificationTemplate("عملية {operation} و{unknown}", { operation: "sync_1" })).toBe("عملية sync_1 و{unknown}");
  });
});
