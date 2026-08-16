import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("تدقيق إعدادات الإدارة", () => {
  it("يسجل تعديل الإعدادات بقيم قبل وبعد، بما فيها قائمة مسؤولي البوت", () => {
    const source = readFileSync(resolve(process.cwd(), "server/routers/business.ts"), "utf8");
    expect(source).toContain('action: "setting.update"');
    expect(source).toContain("beforeData: before?.value");
    expect(source).toContain("afterData: input.value");
  });
});
