import { trpc } from "@/lib/trpc";
import { incrementOfflineAttempt, listOfflineOperations, markOfflineOperationConflict, removeOfflineOperation, resetOfflineOperationForOwnerReview, type OfflineOperation } from "@/lib/offlineQueue";
import { applyOwnerSyncDecisions, type OwnerSyncDecision } from "@/lib/syncDecision";
import { syncStatusMessage, type SyncVisualState } from "@/lib/syncStatus";
import { CheckCircle2, CloudOff, RefreshCw, WifiOff } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

export default function SyncManager() {
  const sync = trpc.offlineSync.push.useMutation(); const acknowledgeDecisions = trpc.offlineSync.acknowledgeDecisions.useMutation(); const deviceId = localStorage.getItem("ro-device-id") || "browser"; const { data: ownerDecisions, refetch: refetchOwnerDecisions } = trpc.offlineSync.decisions.useQuery({ deviceId }, { enabled: navigator.onLine, refetchOnWindowFocus: true }); const utils = trpc.useUtils();
  const [state, setState] = useState<SyncVisualState>(() => navigator.onLine ? "ready" : "offline"); const [pending, setPending] = useState(0); const [conflicts, setConflicts] = useState<OfflineOperation[]>([]);
  const refreshPending = useCallback(async () => { try { const operations = await listOfflineOperations(); setPending(operations.length); setConflicts(operations.filter(operation => operation.syncState === "conflict")); } catch { setState("error"); } }, []);
  useEffect(() => {
    let active = true;
    if (!localStorage.getItem("ro-device-id")) localStorage.setItem("ro-device-id", crypto.randomUUID());
    const run = async () => {
      if (!active) return; if (!navigator.onLine) { setState("offline"); await refreshPending(); return; }
      let operations = await listOfflineOperations();
      const pendingOwnerDecisions: OwnerSyncDecision[] = (ownerDecisions ?? []).filter((decision): decision is OwnerSyncDecision => decision.resolution === "reopen" || decision.resolution === "close");
      const appliedOwnerDecisions = await applyOwnerSyncDecisions(operations, pendingOwnerDecisions, resetOfflineOperationForOwnerReview, removeOfflineOperation);
      if (appliedOwnerDecisions.length) { await acknowledgeDecisions.mutateAsync({ deviceId, operationIds: appliedOwnerDecisions }); await refetchOwnerDecisions(); operations = await listOfflineOperations(); }
      const conflicts = operations.filter(operation => operation.syncState === "conflict"); if (conflicts.length) { setPending(conflicts.length); setState("conflict"); return; }
      if (!operations.length) { setPending(0); setState("ready"); return; }
      setState("syncing"); setPending(operations.length);
      for (const operation of operations) {
        try { const outcome = await sync.mutateAsync({ operationId: operation.id, deviceId: localStorage.getItem("ro-device-id") || "browser", type: operation.type, payload: operation.payload }); if (outcome.conflict) { await markOfflineOperationConflict(operation.id, outcome.reason ?? "تعارض يحتاج مراجعة المالك"); setState("conflict"); await refreshPending(); return; } await removeOfflineOperation(operation.id); setPending(value => Math.max(0, value - 1)); }
        catch { await incrementOfflineAttempt(operation.id); setState("error"); await refreshPending(); return; }
      }
      setState("ready"); utils.business.dashboard.summary.invalidate(); utils.business.customers.invalidate(); utils.maintenance.invalidate();
    };
    const onOnline = () => { void run(); }; const onOffline = () => { setState("offline"); void refreshPending(); };
    window.addEventListener("online", onOnline); window.addEventListener("offline", onOffline); void refreshPending().then(run);
    return () => { active = false; window.removeEventListener("online", onOnline); window.removeEventListener("offline", onOffline); };
  }, [acknowledgeDecisions, deviceId, ownerDecisions, refetchOwnerDecisions, refreshPending, sync, utils]);
  const details = syncStatusMessage(state, pending);
  const Icon = state === "offline" ? WifiOff : state === "syncing" ? RefreshCw : state === "error" ? CloudOff : CheckCircle2;
  const color = state === "offline" ? "border-amber-300 bg-amber-50 text-amber-900" : state === "syncing" ? "border-sky-300 bg-sky-50 text-sky-900" : state === "error" || state === "conflict" ? "border-rose-300 bg-rose-50 text-rose-900" : "border-emerald-300 bg-emerald-50 text-emerald-900";
  const reopenConflicts = async () => { if (!window.confirm("أكّد أنك راجعت سبب التعارض. ستُعاد محاولة العملية من دون حذفها.")) return; for (const operation of conflicts) await resetOfflineOperationForOwnerReview(operation.id); await refreshPending(); setState("ready"); window.dispatchEvent(new Event("online")); };
  return <div className={`fixed bottom-4 left-4 z-50 flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full border px-3 py-2 text-xs shadow-lg ${color}`} dir="rtl" role="status" aria-live="polite"><Icon className={`h-4 w-4 ${state === "syncing" ? "animate-spin" : ""}`} /><span>{details}</span>{state === "conflict" && conflicts.length ? <button className="rounded-md border border-current px-2 py-1 font-semibold" onClick={() => void reopenConflicts()} title={conflicts.map(operation => operation.lastError).filter(Boolean).join(" · ")}>مراجعة ثم إعادة المحاولة</button> : null}</div>;
}
