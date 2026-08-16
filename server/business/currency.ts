export function roundSypAmount(amount: number, roundingSyp = 0): number {
  if (!Number.isFinite(amount)) throw new Error("المبلغ غير صالح");
  const increment = Math.max(0, Math.floor(roundingSyp));
  return increment > 1 ? Math.round(amount / increment) * increment : Math.round(amount);
}

export function convertUsdToSyp(amountUsd: number, usdToSyp: number, roundingSyp = 0): number {
  if (!Number.isFinite(amountUsd) || amountUsd < 0 || !Number.isFinite(usdToSyp) || usdToSyp <= 0) throw new Error("بيانات التحويل غير صالحة");
  return roundSypAmount(amountUsd * usdToSyp, roundingSyp);
}

export function settledPaymentAmount(currency: "USD" | "SYP", amount: number, roundingSyp = 0): number {
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("مبلغ الدفعة غير صالح");
  return currency === "SYP" ? roundSypAmount(amount, roundingSyp) : amount;
}
