import { beforeEach, describe, expect, it, vi } from "vitest";
import { auditLogs, industrialProjects, manufacturingOrders, manufacturingOrderStages } from "../../drizzle/schema";

const getDbMock = vi.hoisted(() => vi.fn());
vi.mock("../db", () => ({ getDb: getDbMock }));
vi.mock("./core", () => ({ newExternalId: vi.fn(() => "mfg_test_123456"), writeAudit: vi.fn() }));

import { createManufacturingOrder } from "./projects";

function fakeDb(openOrder = false) {
  const project = { id: 4, externalId: "prj_4", status: "approved" as const };
  const order = { id: 9, externalId: "mfg_test_123456", displayNumber: "MFG-2026-123456" };
  let manufacturingReads = 0;
  const inserts: Array<{ table: unknown; values: unknown }> = [];
  const tx = {
    select: vi.fn(() => ({ from: (table: unknown) => ({ where: () => ({ limit: vi.fn().mockImplementation(async () => {
      if (table === industrialProjects) return [project];
      if (table === manufacturingOrders) { manufacturingReads += 1; return manufacturingReads === 1 && openOrder ? [{ id: 8 }] : manufacturingReads === 1 ? [] : [order]; }
      return [];
    }) }) }) })),
    insert: vi.fn((table: unknown) => ({ values: vi.fn(async (values: unknown) => { inserts.push({ table, values }); }) })),
    update: vi.fn(() => ({ set: vi.fn(() => ({ where: vi.fn().mockResolvedValue(undefined) })) })),
  };
  return { transaction: vi.fn(async (callback: (value: typeof tx) => unknown) => callback(tx)), tx, inserts };
}

describe("سلوك أوامر تصنيع المحطات", () => {
  beforeEach(() => getDbMock.mockReset());

  it("ينشئ أمراً مرقماً ومراحل مستقلة وينقل المشروع إلى التصنيع", async () => {
    const db = fakeDb(); getDbMock.mockResolvedValue(db);
    const result = await createManufacturingOrder({ projectExternalId: "prj_4", stages: ["تجهيز", "اختبار"], actorUserId: 1 });
    expect(result).toMatchObject({ externalId: "mfg_test_123456", stageCount: 2 });
    expect(db.inserts.find(entry => entry.table === manufacturingOrders)?.values).toMatchObject({ projectId: 4, externalId: "mfg_test_123456" });
    expect(db.inserts.find(entry => entry.table === manufacturingOrderStages)?.values).toEqual([{ orderId: 9, position: 1, name: "تجهيز" }, { orderId: 9, position: 2, name: "اختبار" }]);
    expect(db.inserts.find(entry => entry.table === auditLogs)?.values).toMatchObject({ action: "manufacturing_order.create" });
  });

  it("يرفض فتح أمر تصنيع ثانٍ ما دام هناك أمر مفتوح للمشروع", async () => {
    const db = fakeDb(true); getDbMock.mockResolvedValue(db);
    await expect(createManufacturingOrder({ projectExternalId: "prj_4", actorUserId: 1 })).rejects.toThrow("يوجد أمر تصنيع مفتوح لهذا المشروع");
    expect(db.inserts).toHaveLength(0);
  });
});
