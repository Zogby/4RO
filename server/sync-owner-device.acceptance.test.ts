import { describe, expect, it, vi } from "vitest";
import { applyOwnerSyncDecisions } from "../client/src/lib/syncDecision";

const permissionsMock = vi.hoisted(() => vi.fn());
const allowedMock = vi.hoisted(() => vi.fn());
const resolveMock = vi.hoisted(() => vi.fn());
const decisionsMock = vi.hoisted(() => vi.fn());
const acknowledgeMock = vi.hoisted(() => vi.fn());

vi.mock("./business/core", () => ({ isAllowed: allowedMock, permissionsForUser: permissionsMock }));
vi.mock("./business/sync", () => ({ applyOfflineOperation: vi.fn(), listSyncConflicts: vi.fn(), resolveSyncConflict: resolveMock, listSyncOwnerDecisions: decisionsMock, acknowledgeSyncOwnerDecisions: acknowledgeMock }));

import { syncRouter } from "./routers/sync";

describe("قبول تعارض المزامنة من قرار المالك إلى الجهاز", () => {
  it("يمرر قرار المالك ثم يعيد فتح صورة مؤجلة أو يغلقها محلياً ويقر القرار", async () => {
    permissionsMock.mockResolvedValue(["settings.manage"]); allowedMock.mockReturnValue(true);
    resolveMock.mockResolvedValue({ ok: true });
    const imageOperationId = "550e8400-e29b-41d4-a716-446655440001";
    const closedOperationId = "550e8400-e29b-41d4-a716-446655440002";
    decisionsMock.mockResolvedValue([{ operationId: imageOperationId, resolution: "reopen" }, { operationId: closedOperationId, resolution: "close" }]);
    acknowledgeMock.mockResolvedValue({ acknowledged: 2 });
    const caller = syncRouter.createCaller({ user: { id: 7, role: "admin" } } as never);

    await caller.resolveConflict({ operationId: imageOperationId, resolution: "reopen", note: "أعد المحاولة" });
    expect(resolveMock).toHaveBeenCalledWith({ operationId: imageOperationId, resolution: "reopen", note: "أعد المحاولة", actorUserId: 7 });

    const decisions = await caller.decisions({ deviceId: "device-source" });
    const reopen = vi.fn().mockResolvedValue(undefined); const close = vi.fn().mockResolvedValue(undefined);
    const localOperations = [
      { id: imageOperationId, type: "file.upload" as const, payload: { base64: "data:image/webp;base64,AA==" }, createdAt: 1, attempts: 2, syncState: "conflict" as const },
      { id: closedOperationId, type: "customer.create" as const, payload: {}, createdAt: 2, attempts: 1, syncState: "conflict" as const },
    ];
    const applied = await applyOwnerSyncDecisions(localOperations, decisions, reopen, close);
    expect(applied).toEqual([imageOperationId, closedOperationId]);
    expect(reopen).toHaveBeenCalledWith(imageOperationId); expect(close).toHaveBeenCalledWith(closedOperationId);

    await caller.acknowledgeDecisions({ deviceId: "device-source", operationIds: applied });
    expect(acknowledgeMock).toHaveBeenCalledWith({ deviceId: "device-source", actorUserId: 7, operationIds: applied });
  });
});
