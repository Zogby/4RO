import { beforeEach, describe, expect, it, vi } from "vitest";

const getDbMock = vi.hoisted(() => vi.fn());
const writeAuditMock = vi.hoisted(() => vi.fn());
const uploadFileMock = vi.hoisted(() => vi.fn());
vi.mock("../db", () => ({ getDb: getDbMock }));
vi.mock("./core", () => ({ createCustomer: vi.fn(), createMaintenanceDraft: vi.fn(), createSmartMaintenanceDraft: vi.fn(), writeAudit: writeAuditMock }));
vi.mock("./files", () => ({ uploadBusinessFile: uploadFileMock }));

import { applyOfflineOperation, isOwnerReviewConflict, listSyncOwnerDecisions, resolveSyncConflict } from "./sync";

describe("تصنيف تعارضات المزامنة", () => {
  it("يرسل المراجع المرجعية والقيود التجارية إلى مراجعة المالك بدلاً من إعادة المحاولة", () => {
    expect(isOwnerReviewConflict("الزبون غير موجود")).toBe(true);
    expect(isOwnerReviewConflict("المخزون غير كافٍ للصنف")).toBe(true);
    expect(isOwnerReviewConflict("انتهت مهلة الشبكة")).toBe(false);
  });

  it("يوثق قرار المالك ويفتح التعارض للمزامنة أو يغلقه صراحة", async () => {
    const where = vi.fn().mockResolvedValue(undefined); const set = vi.fn(() => ({ where }));
    const db = {
      select: vi.fn(() => ({ from: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([{ operationId: "550e8400-e29b-41d4-a716-446655440000", status: "conflict", conflictData: { message: "الزبون غير موجود" } }]) })) })) })),
      update: vi.fn(() => ({ set })),
    };
    getDbMock.mockResolvedValue(db); writeAuditMock.mockResolvedValue(undefined);
    await expect(resolveSyncConflict({ operationId: "550e8400-e29b-41d4-a716-446655440000", resolution: "reopen", note: "تمت مراجعة الزبون", actorUserId: 9 })).resolves.toEqual({ ok: true });
    expect(set).toHaveBeenCalledWith(expect.objectContaining({ status: "pending", conflictData: expect.objectContaining({ ownerResolution: "reopen", ownerNote: "تمت مراجعة الزبون", resolvedByUserId: 9 }) }));
    expect(writeAuditMock).toHaveBeenCalledWith(expect.objectContaining({ action: "sync.conflict.resolve", actorUserId: 9 }));
  });

  it("يعالج عملية صورة مؤجلة مرة واحدة عند عودة الاتصال", async () => {
    const onDuplicateKeyUpdate = vi.fn().mockResolvedValue(undefined); const values = vi.fn(() => ({ onDuplicateKeyUpdate }));
    const db = {
      select: vi.fn(() => ({ from: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([]) })) })) })),
      insert: vi.fn(() => ({ values })),
    };
    getDbMock.mockResolvedValue(db); uploadFileMock.mockResolvedValue({ externalId: "file_1", url: "/storage/file_1" });
    const outcome = await applyOfflineOperation({ operationId: "550e8400-e29b-41d4-a716-446655440001", deviceId: "browser-1", type: "file.upload", payload: { entityType: "maintenance", entityExternalId: "mnt_42", originalName: "offline.webp", mimeType: "image/webp", base64: "data:image/webp;base64,AA==" }, actorUserId: 9 });
    expect(outcome).toMatchObject({ duplicate: false, conflict: false });
    expect(uploadFileMock).toHaveBeenCalledWith(expect.objectContaining({ entityType: "maintenance", entityExternalId: "mnt_42", originalName: "offline.webp", actorUserId: 9 }));
    expect(onDuplicateKeyUpdate).toHaveBeenCalledOnce();
  });

  it("يعيد قرارات المالك الخاصة بالجهاز المصدر فقط", async () => {
    const rows = [{ operationId: "550e8400-e29b-41d4-a716-446655440002", status: "pending", conflictData: { ownerResolution: "reopen" } }, { operationId: "550e8400-e29b-41d4-a716-446655440003", status: "failed", conflictData: { ownerResolution: "close" } }, { operationId: "ignored", status: "pending", conflictData: {} }];
    const db = { select: vi.fn(() => ({ from: vi.fn(() => ({ where: vi.fn(() => ({ orderBy: vi.fn(() => ({ limit: vi.fn().mockResolvedValue(rows) })) })) })) })) };
    getDbMock.mockResolvedValue(db);
    await expect(listSyncOwnerDecisions({ deviceId: "browser-1", actorUserId: 9 })).resolves.toEqual([{ operationId: "550e8400-e29b-41d4-a716-446655440002", resolution: "reopen" }, { operationId: "550e8400-e29b-41d4-a716-446655440003", resolution: "close" }]);
  });
});
