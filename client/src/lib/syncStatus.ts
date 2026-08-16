export type SyncVisualState = "ready" | "offline" | "syncing" | "error" | "conflict";

export function syncStatusMessage(state: SyncVisualState, pending: number) {
  if (state === "offline") return `غير متصل${pending ? ` · ${pending} عملية محفوظة` : " · ستُحفظ العمليات محلياً"}`;
  if (state === "syncing") return `تجري مزامنة ${pending} عملية…`;
  if (state === "error") return `تعذر إرسال ${pending} عملية؛ ستتم إعادة المحاولة`;
  if (state === "conflict") return `${pending} عملية تحتاج مراجعة المالك قبل المتابعة`;
  return pending ? `${pending} عملية بانتظار المزامنة` : "متصل · لا توجد عمليات معلقة";
}
