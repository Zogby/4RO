import { describe, expect, it, vi } from "vitest";
import { applyOwnerSyncDecisions } from "./syncDecision";

describe("انعكاس قرار مالك التعارض على الطابور المحلي", () => {
  it("يعيد فتح العملية أو يغلقها فعلياً على الجهاز المصدر وفق قرار المالك", async () => {
    const reopen = vi.fn().mockResolvedValue(undefined); const close = vi.fn().mockResolvedValue(undefined);
    const operations = [{ id: "a", type: "file.upload" as const, payload: {}, createdAt: 1, attempts: 1, syncState: "conflict" as const }, { id: "b", type: "customer.create" as const, payload: {}, createdAt: 2, attempts: 1, syncState: "conflict" as const }];
    await expect(applyOwnerSyncDecisions(operations, [{ operationId: "a", resolution: "reopen" }, { operationId: "b", resolution: "close" }], reopen, close)).resolves.toEqual(["a", "b"]);
    expect(reopen).toHaveBeenCalledWith("a"); expect(close).toHaveBeenCalledWith("b");
  });
});
