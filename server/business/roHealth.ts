export type RoHealthStatus = "OPTIMAL" | "ATTENTION_NEEDED" | "CRITICAL";
export type TdsDiagnosis = { tone: "neutral" | "good" | "attention" | "critical"; title: string; detail: string };
export type RoHealthThresholds = { attentionRejection: number; criticalRejection: number; warningDays: number; criticalExpiredStages: number };
export const DEFAULT_RO_HEALTH_THRESHOLDS: RoHealthThresholds = { attentionRejection: 90, criticalRejection: 80, warningDays: 30, criticalExpiredStages: 2 };

export function normalizeRoHealthThresholds(value: unknown): RoHealthThresholds {
  const raw = value && typeof value === "object" ? value as Partial<RoHealthThresholds> : {};
  const attentionRejection = Number(raw.attentionRejection); const criticalRejection = Number(raw.criticalRejection); const warningDays = Number(raw.warningDays); const criticalExpiredStages = Number(raw.criticalExpiredStages);
  return {
    attentionRejection: Number.isFinite(attentionRejection) && attentionRejection > 0 && attentionRejection <= 100 ? attentionRejection : DEFAULT_RO_HEALTH_THRESHOLDS.attentionRejection,
    criticalRejection: Number.isFinite(criticalRejection) && criticalRejection > 0 && criticalRejection <= 100 && criticalRejection < (Number.isFinite(attentionRejection) ? attentionRejection : DEFAULT_RO_HEALTH_THRESHOLDS.attentionRejection) ? criticalRejection : DEFAULT_RO_HEALTH_THRESHOLDS.criticalRejection,
    warningDays: Number.isInteger(warningDays) && warningDays >= 1 && warningDays <= 365 ? warningDays : DEFAULT_RO_HEALTH_THRESHOLDS.warningDays,
    criticalExpiredStages: Number.isInteger(criticalExpiredStages) && criticalExpiredStages >= 1 && criticalExpiredStages <= 20 ? criticalExpiredStages : DEFAULT_RO_HEALTH_THRESHOLDS.criticalExpiredStages,
  };
}

export function membraneRejectionRate(tdsIn: number | string | null | undefined, tdsOut: number | string | null | undefined): number | null {
  const input = Number(tdsIn); const output = Number(tdsOut);
  if (!Number.isFinite(input) || !Number.isFinite(output) || input <= 0 || output < 0) return null;
  return Number((((input - output) / input) * 100).toFixed(1));
}

export function daysUntilReplacement(value: Date | string | null | undefined, now = new Date()): number | null {
  if (!value) return null; const due = new Date(value); if (Number.isNaN(due.getTime())) return null;
  return Math.ceil((due.getTime() - now.getTime()) / 86_400_000);
}

export function roHealthStatus(rejectionRate: number | null, dueDays: Array<number | null>, thresholds: RoHealthThresholds = DEFAULT_RO_HEALTH_THRESHOLDS): RoHealthStatus {
  const expired = dueDays.filter(day => day !== null && day <= 0).length;
  const hasStageDates = dueDays.some(day => day !== null);
  if (rejectionRate === null && !hasStageDates) return "ATTENTION_NEEDED";
  if (expired >= thresholds.criticalExpiredStages || (rejectionRate !== null && rejectionRate < thresholds.criticalRejection)) return "CRITICAL";
  if (expired >= 1 || dueDays.some(day => day !== null && day <= thresholds.warningDays) || (rejectionRate !== null && rejectionRate < thresholds.attentionRejection)) return "ATTENTION_NEEDED";
  return "OPTIMAL";
}

/** تقييم تشغيلي لأداء الممبرين فقط، وليس حكماً على صلاحية المياه للشرب. */
export function tdsPerformanceDiagnosis(tdsIn: number | string | null | undefined, tdsOut: number | string | null | undefined, thresholds: RoHealthThresholds = DEFAULT_RO_HEALTH_THRESHOLDS): TdsDiagnosis {
  const rejectionRate = membraneRejectionRate(tdsIn, tdsOut);
  if (rejectionRate === null) return { tone: "neutral", title: "تحتاج قراءات TDS صالحة", detail: "سجّل قراءة الماء الداخل والخارج بقيم غير سالبة لحساب أداء الممبرين." };
  if (rejectionRate < thresholds.criticalRejection) return { tone: "critical", title: "أداء الممبرين منخفض", detail: `كفاءة العزل ${rejectionRate}%. يُنصح بفحص الممبرين والضغط والمراحل الأولية فنياً.` };
  if (rejectionRate < thresholds.attentionRejection) return { tone: "attention", title: "أداء الممبرين يحتاج متابعة", detail: `كفاءة العزل ${rejectionRate}%. راقب القراءة في الزيارة القادمة وتحقق من حالة المراحل.` };
  return { tone: "good", title: "أداء الممبرين ضمن المتابعة المعتادة", detail: `كفاءة العزل ${rejectionRate}%. استمر في متابعة عمر المراحل والقراءات الدورية.` };
}
