import type { OfflineOperation } from "./offlineQueue";

export type OwnerSyncDecision = { operationId: string; resolution: "reopen" | "close" };

export async function applyOwnerSyncDecisions(operations: OfflineOperation[], decisions: OwnerSyncDecision[], reopen: (id: string) => Promise<void>, close: (id: string) => Promise<void>) {
  const applied: string[] = [];
  for (const decision of decisions) {
    const operation = operations.find(item => item.id === decision.operationId);
    if (!operation) continue;
    if (decision.resolution === "reopen") await reopen(operation.id);
    else await close(operation.id);
    applied.push(operation.id);
  }
  return applied;
}
