import { beforeEach, describe, expect, it, vi } from "vitest";
import { productCategories, products } from "../../drizzle/schema";

const getDbMock = vi.hoisted(() => vi.fn());
const writeAuditMock = vi.hoisted(() => vi.fn());
vi.mock("../db", () => ({ getDb: getDbMock }));
vi.mock("./core", () => ({ newExternalId: vi.fn(() => "test"), writeAudit: writeAuditMock }));

import { updateProduct, updateProductCategory } from "./inventory";

function fakeDb(options: { categoryExists?: boolean } = {}) {
  const product = { id: 7, externalId: "prd_7", name: "ممبرين قديم", categoryId: 1, barcode: "OLD", qrCode: "QR-OLD", status: "active", replacementMonths: 12 };
  const category = { id: 4, name: "ممبرينات", parentId: null, isActive: true };
  const changes: unknown[] = [];
  const update = vi.fn(() => ({ set: vi.fn((change) => { changes.push(change); return { where: vi.fn().mockResolvedValue(undefined) }; }) }));
  const select = vi.fn(() => ({ from: (table: unknown) => ({ where: () => ({ limit: vi.fn().mockResolvedValue(table === products ? [product] : options.categoryExists === false ? [] : [category]) }) }) }));
  return { select, update, changes };
}

describe("سلوك تعديل المخزون", () => {
  beforeEach(() => { writeAuditMock.mockReset(); writeAuditMock.mockResolvedValue(undefined); });

  it("يحدّث الصنف ويحتفظ بالـ QR المستقل ويسجل التدقيق", async () => {
    const db = fakeDb(); getDbMock.mockResolvedValue(db);
    await updateProduct({ externalId: "prd_7", categoryId: 4, barcode: "BAR-7", qrCode: "QR-7", status: "unavailable", replacementMonths: 24, actorUserId: 1 });
    expect(db.changes[0]).toMatchObject({ categoryId: 4, barcode: "BAR-7", qrCode: "QR-7", status: "unavailable", replacementMonths: 24 });
    expect(writeAuditMock).toHaveBeenCalledWith(expect.objectContaining({ action: "inventory.product.update", entityExternalId: "prd_7" }));
  });

  it("يرفض تصنيفاً غير موجود قبل تحديث الصنف", async () => {
    const db = fakeDb({ categoryExists: false }); getDbMock.mockResolvedValue(db);
    await expect(updateProduct({ externalId: "prd_7", categoryId: 999, actorUserId: 1 })).rejects.toThrow("التصنيف المختار غير موجود");
    expect(db.update).not.toHaveBeenCalled();
  });

  it("يرفض جعل التصنيف أباً لنفسه قبل الكتابة", async () => {
    const db = fakeDb(); getDbMock.mockResolvedValue(db);
    await expect(updateProductCategory({ id: 4, parentId: 4, actorUserId: 1 })).rejects.toThrow("لا يمكن جعل التصنيف أباً لنفسه");
    expect(db.update).not.toHaveBeenCalled();
  });
});
