import { beforeEach, describe, expect, it, vi } from "vitest";

const permissionsMock = vi.hoisted(() => vi.fn());
const allowedMock = vi.hoisted(() => vi.fn());
const listMock = vi.hoisted(() => vi.fn());
const resolveMock = vi.hoisted(() => vi.fn());
const decisionsMock = vi.hoisted(() => vi.fn());
const acknowledgeMock = vi.hoisted(() => vi.fn());
vi.mock("../business/core", () => ({ isAllowed: allowedMock, permissionsForUser: permissionsMock }));
vi.mock("../business/sync", () => ({ acknowledgeSyncOwnerDecisions: acknowledgeMock, applyOfflineOperation: vi.fn(), listSyncConflicts: listMock, listSyncOwnerDecisions: decisionsMock, resolveSyncConflict: resolveMock }));

import { syncRouter } from "./sync";

describe("عقد مراجعة تعارضات المزامنة", () => {
  beforeEach(() => { permissionsMock.mockReset().mockResolvedValue(["settings.manage"]); allowedMock.mockReset().mockImplementation((permissions: string[], permission: string) => permissions.includes(permission)); listMock.mockReset().mockResolvedValue([{ operationId: "550e8400-e29b-41d4-a716-446655440000", status: "conflict" }]); decisionsMock.mockReset().mockResolvedValue([]); acknowledgeMock.mockReset().mockResolvedValue({ acknowledged: 1 }); resolveMock.mockReset().mockResolvedValue({ ok: true }); });

  it("يرفض غير المالك قبل عرض التعارض أو تعديله", async () => {
    allowedMock.mockReturnValue(false);
    const caller = syncRouter.createCaller({ user: { id: 5, role: "user" } } as never);
    await expect(caller.conflicts()).rejects.toThrow("لا تملك صلاحية مراجعة تعارضات المزامنة");
    expect(listMock).not.toHaveBeenCalled();
  });

  it("يعرض للمالك التعارض ويمرر قرار إعادة الفتح مع هويته", async () => {
    const caller = syncRouter.createCaller({ user: { id: 9, role: "admin" } } as never);
    await expect(caller.conflicts()).resolves.toHaveLength(1);
    await expect(caller.resolveConflict({ operationId: "550e8400-e29b-41d4-a716-446655440000", resolution: "reopen", note: "تمت المراجعة" })).resolves.toEqual({ ok: true });
    expect(resolveMock).toHaveBeenCalledWith({ operationId: "550e8400-e29b-41d4-a716-446655440000", resolution: "reopen", note: "تمت المراجعة", actorUserId: 9 });
  });

  it("يقيد قرارات الجهاز وإقرارها بالمستخدم المصادق نفسه", async () => {
    const caller = syncRouter.createCaller({ user: { id: 9, role: "admin" } } as never);
    await caller.decisions({ deviceId: "browser-1" });
    await caller.acknowledgeDecisions({ deviceId: "browser-1", operationIds: ["550e8400-e29b-41d4-a716-446655440000"] });
    expect(decisionsMock).toHaveBeenCalledWith({ deviceId: "browser-1", actorUserId: 9 });
    expect(acknowledgeMock).toHaveBeenCalledWith({ deviceId: "browser-1", actorUserId: 9, operationIds: ["550e8400-e29b-41d4-a716-446655440000"] });
  });
});
