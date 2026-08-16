import { and, desc, eq, gte, sql } from "drizzle-orm";
import { appSettings, auditLogs, cashMovements, customers, exchangeRateHistory, expenses, invoiceItems, invoices, payments } from "../../drizzle/schema";
import { getDb } from "../db";
import { newExternalId, writeAudit } from "./core";
import { convertUsdToSyp, roundSypAmount, settledPaymentAmount } from "./currency";

export { convertUsdToSyp, roundSypAmount } from "./currency";

export async function listExchangeRates() {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  return db.select().from(exchangeRateHistory).orderBy(desc(exchangeRateHistory.createdAt)).limit(50);
}

export async function recordExchangeRate(input: { usdToSyp: number; roundingSyp?: number; note?: string; actorUserId: number }) {
  if (!Number.isFinite(input.usdToSyp) || input.usdToSyp <= 0) throw new Error("سعر الصرف يجب أن يكون أكبر من صفر");
  const roundingSyp = Math.max(0, Math.floor(input.roundingSyp ?? 0));
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const externalId = newExternalId("fx");
  const previous = (await db.select().from(appSettings).where(eq(appSettings.key, "business.currency")).limit(1))[0];
  const priorValue = (previous?.value && typeof previous.value === "object" ? previous.value : {}) as Record<string, unknown>;
  await db.transaction(async tx => {
    await tx.insert(exchangeRateHistory).values({ externalId, usdToSyp: String(input.usdToSyp), roundingSyp, note: input.note?.trim() || null, createdByUserId: input.actorUserId });
    await tx.insert(appSettings).values({ key: "business.currency", value: { ...priorValue, exchangeRate: input.usdToSyp, roundingSyp }, updatedByUserId: input.actorUserId }).onDuplicateKeyUpdate({ set: { value: { ...priorValue, exchangeRate: input.usdToSyp, roundingSyp }, updatedByUserId: input.actorUserId } });
  });
  await writeAudit({ actorUserId: input.actorUserId, action: "currency.exchange_rate.record", entityType: "exchange_rate", entityExternalId: externalId, beforeData: { exchangeRate: priorValue.exchangeRate, roundingSyp: priorValue.roundingSyp }, afterData: { usdToSyp: input.usdToSyp, roundingSyp, note: input.note?.trim() || null } });
  return { externalId, usdToSyp: input.usdToSyp, roundingSyp };
}

export async function listInvoices() {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  return db.select().from(invoices).orderBy(desc(invoices.createdAt)).limit(200);
}

export async function listExpenses() {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  return db.select().from(expenses).orderBy(desc(expenses.paidAt)).limit(200);
}

export async function getInvoiceForPrint(externalId: string) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const invoice = (await db.select().from(invoices).where(eq(invoices.externalId, externalId)).limit(1))[0];
  if (!invoice) throw new Error("الفاتورة غير موجودة");
  const customer = (await db.select({ name: customers.name, phone: customers.phoneNormalized, address: customers.addressDescription }).from(customers).where(eq(customers.id, invoice.customerId)).limit(1))[0];
  const [items, identityRow, whatsappRow] = await Promise.all([db.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, invoice.id)), db.select().from(appSettings).where(eq(appSettings.key, "business.identity")).limit(1), db.select().from(appSettings).where(eq(appSettings.key, "business.whatsapp")).limit(1)]);
  const identity = (identityRow[0]?.value ?? {}) as { name?: string; phone?: string; address?: string; invoiceFooter?: string };
  const whatsappValue = (whatsappRow[0]?.value ?? {}) as { enabled?: boolean; templates?: { invoice?: string } };
  return { invoice, customer, items, identity, whatsapp: { enabled: whatsappValue.enabled === true, invoiceTemplate: whatsappValue.templates?.invoice ?? "فاتورتك رقم {invoice}" } };
}

export async function updateInvoicePrintSize(input: { externalId: string; printSize: "A5" | "A4" | "80mm" | "58mm" | "custom"; actorUserId: number }) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const invoice = (await db.select().from(invoices).where(eq(invoices.externalId, input.externalId)).limit(1))[0];
  if (!invoice) throw new Error("الفاتورة غير موجودة");
  if (invoice.status !== "approved") throw new Error("لا يمكن اعتماد مقاس طباعة لمسودة غير معتمدة");
  if (invoice.printSize === input.printSize) return { ...invoice, unchanged: true };
  await db.update(invoices).set({ printSize: input.printSize }).where(eq(invoices.id, invoice.id));
  await writeAudit({ actorUserId: input.actorUserId, action: "invoice.print_size.update", entityType: "invoice", entityExternalId: invoice.externalId, beforeData: { printSize: invoice.printSize }, afterData: { printSize: input.printSize } });
  return { ...invoice, printSize: input.printSize, unchanged: false };
}

export function paidAfterPaymentReversal(currentPaid: number, reversedAmount: number): number {
  if (!Number.isFinite(currentPaid) || !Number.isFinite(reversedAmount) || reversedAmount <= 0) throw new Error("بيانات العكس غير صالحة");
  if (reversedAmount > currentPaid + 0.001) throw new Error("مبلغ العكس أكبر من المدفوع المسجل");
  return Math.max(0, currentPaid - reversedAmount);
}

export function signedCashMovementAmount(type: "receipt" | "payment" | "owner_withdrawal" | "deposit" | "adjustment", amount: number): number {
  if (!Number.isFinite(amount) || amount < 0) throw new Error("مبلغ حركة الصندوق غير صالح");
  if (type === "receipt" || type === "deposit") return amount;
  if (type === "payment" || type === "owner_withdrawal") return -amount;
  return 0;
}

export function financialSettingsSnapshot(value?: { exchangeRate?: unknown; roundingSyp?: unknown } | null) {
  const exchangeRate = Number(value?.exchangeRate ?? 1);
  const roundingSyp = Math.max(0, Math.floor(Number(value?.roundingSyp ?? 0)));
  return { exchangeRate: Number.isFinite(exchangeRate) && exchangeRate > 0 ? exchangeRate : 1, roundingSyp: Number.isFinite(roundingSyp) ? roundingSyp : 0 };
}

export function operatingProfitability(revenue: { usd: string | number; syp: string | number }, costs: { usd: string | number; syp: string | number }, operatingExpenses: { usd: string | number; syp: string | number }) {
  const gross = { usd: Number(revenue.usd) - Number(costs.usd), syp: Number(revenue.syp) - Number(costs.syp) };
  return { revenue, costs, operatingExpenses, gross, net: { usd: gross.usd - Number(operatingExpenses.usd), syp: gross.syp - Number(operatingExpenses.syp) } };
}

export async function listInvoicePayments(invoiceExternalId: string) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const invoice = (await db.select({ id: invoices.id }).from(invoices).where(eq(invoices.externalId, invoiceExternalId)).limit(1))[0];
  if (!invoice) throw new Error("الفاتورة غير موجودة");
  return db.select().from(payments).where(eq(payments.invoiceId, invoice.id)).orderBy(desc(payments.createdAt));
}

export async function reversePayment(input: { paymentExternalId: string; reason: string; actorUserId: number }) {
  const reason = input.reason.trim(); if (!reason) throw new Error("سبب عكس الدفعة مطلوب");
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  return db.transaction(async tx => {
    const payment = (await tx.select().from(payments).where(eq(payments.externalId, input.paymentExternalId)).limit(1))[0];
    if (!payment) throw new Error("الدفعة غير موجودة");
    if (payment.status !== "approved") throw new Error("لا يمكن عكس دفعة سبق عكسها");
    if (!payment.invoiceId) throw new Error("لا يمكن عكس دفعة بلا فاتورة مرجعية");
    const invoice = (await tx.select().from(invoices).where(eq(invoices.id, payment.invoiceId)).limit(1))[0];
    if (!invoice || invoice.status !== "approved") throw new Error("الفاتورة المرجعية غير صالحة للعكس");
    const amount = Number(payment.amount);
    const nextPaid = paidAfterPaymentReversal(payment.currency === "USD" ? Number(invoice.paidUsd) : Number(invoice.paidSyp), amount);
    await tx.update(payments).set({ status: "reversed", reason }).where(eq(payments.id, payment.id));
    await tx.update(invoices).set(payment.currency === "USD" ? { paidUsd: String(nextPaid) } : { paidSyp: String(nextPaid) }).where(eq(invoices.id, invoice.id));
    const cashExternalId = newExternalId("cash");
    await tx.insert(cashMovements).values({ externalId: cashExternalId, type: "payment", currency: payment.currency, amount: String(amount), referenceType: "payment_reversal", referenceExternalId: payment.externalId, createdByUserId: input.actorUserId });
    await tx.insert(auditLogs).values({ actorUserId: input.actorUserId, action: "payment.reverse", entityType: "payment", entityExternalId: payment.externalId, beforeData: { status: payment.status, amount: payment.amount, invoiceExternalId: invoice.externalId }, afterData: { status: "reversed", reason, paidAfter: nextPaid, cashExternalId } });
    return { paymentExternalId: payment.externalId, currency: payment.currency, amount, paidAfter: nextPaid };
  });
}

export async function recordPayment(input: { invoiceExternalId: string; currency: "USD" | "SYP"; amount: number; method?: "cash" | "transfer" | "custom"; exchangeRate?: number; actorUserId: number }) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  return db.transaction(async tx => {
    const invoice = (await tx.select().from(invoices).where(eq(invoices.externalId, input.invoiceExternalId)).limit(1))[0];
    if (!invoice || invoice.status !== "approved") throw new Error("الفاتورة غير موجودة أو غير معتمدة");
    const latestRate = (await tx.select().from(exchangeRateHistory).orderBy(desc(exchangeRateHistory.createdAt)).limit(1))[0];
    const snapshot = financialSettingsSnapshot({ exchangeRate: input.exchangeRate ?? latestRate?.usdToSyp ?? invoice.exchangeRateSnapshot, roundingSyp: latestRate?.roundingSyp ?? invoice.roundingSypSnapshot });
    const exchangeRate = snapshot.exchangeRate;
    const roundingSyp = snapshot.roundingSyp;
    const amount = settledPaymentAmount(input.currency, input.amount, roundingSyp);
    const due = input.currency === "USD" ? Number(invoice.totalUsd) - Number(invoice.paidUsd) : Number(invoice.totalSyp) - Number(invoice.paidSyp);
    if (amount > due + 0.001) throw new Error("الدفعة أكبر من الرصيد المتبقي في هذه العملة");
    const externalId = newExternalId("pay");
    await tx.insert(payments).values({ externalId, invoiceId: invoice.id, customerId: invoice.customerId, currency: input.currency, amount: String(amount), method: input.method ?? "cash", exchangeRateSnapshot: String(exchangeRate), roundingSypSnapshot: roundingSyp, createdByUserId: input.actorUserId });
    await tx.update(invoices).set(input.currency === "USD" ? { paidUsd: String(Number(invoice.paidUsd) + amount) } : { paidSyp: String(Number(invoice.paidSyp) + amount) }).where(eq(invoices.id, invoice.id));
    await tx.insert(cashMovements).values({ externalId: newExternalId("cash"), type: "receipt", currency: input.currency, amount: String(amount), referenceType: "payment", referenceExternalId: externalId, createdByUserId: input.actorUserId });
    await tx.insert(auditLogs).values({ actorUserId: input.actorUserId, action: "payment.record", entityType: "invoice", entityExternalId: invoice.externalId, afterData: { currency: input.currency, amount, exchangeRate, roundingSyp } });
    return { externalId, amount, exchangeRate, roundingSyp };
  });
}

export async function recordExpense(input: { category: string; currency: "USD" | "SYP"; amount: number; description?: string; actorUserId: number }) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const externalId = newExternalId("exp");
  await db.transaction(async tx => {
    const currencySetting = (await tx.select().from(appSettings).where(eq(appSettings.key, "business.currency")).limit(1))[0];
    const currencyValue = (currencySetting?.value && typeof currencySetting.value === "object" ? currencySetting.value : {}) as { exchangeRate?: unknown; roundingSyp?: unknown };
    const snapshot = financialSettingsSnapshot(currencyValue);
    const amount = settledPaymentAmount(input.currency, input.amount, snapshot.roundingSyp);
    if (amount <= 0) throw new Error("مبلغ المصروف يجب أن يكون أكبر من صفر");
    await tx.insert(expenses).values({ externalId, category: input.category.trim() || "بند مخصص", currency: input.currency, amount: String(amount), exchangeRateSnapshot: String(snapshot.exchangeRate), roundingSypSnapshot: snapshot.roundingSyp, description: input.description, createdByUserId: input.actorUserId });
    await tx.insert(cashMovements).values({ externalId: newExternalId("cash"), type: "payment", currency: input.currency, amount: String(amount), referenceType: "expense", referenceExternalId: externalId, createdByUserId: input.actorUserId });
    await tx.insert(auditLogs).values({ actorUserId: input.actorUserId, action: "expense.record", entityType: "expense", entityExternalId: externalId, afterData: { category: input.category, amount, currency: input.currency, ...snapshot } });
  });
  return externalId;
}

export async function financeOverview() {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const [sales, debt, expensesTotal, cash, cashFlow, itemCosts] = await Promise.all([
    db.select({ usd: sql<string>`coalesce(sum(${invoices.totalUsd}),0)`, syp: sql<string>`coalesce(sum(${invoices.totalSyp}),0)` }).from(invoices).where(and(eq(invoices.status, "approved"), gte(invoices.approvedAt, today))),
    db.select({ usd: sql<string>`coalesce(sum(${invoices.totalUsd}-${invoices.paidUsd}),0)`, syp: sql<string>`coalesce(sum(${invoices.totalSyp}-${invoices.paidSyp}),0)` }).from(invoices).where(eq(invoices.status, "approved")),
    db.select({ usd: sql<string>`coalesce(sum(case when ${expenses.currency} = 'USD' then ${expenses.amount} else 0 end),0)`, syp: sql<string>`coalesce(sum(case when ${expenses.currency} = 'SYP' then ${expenses.amount} else 0 end),0)` }).from(expenses),
    db.select({ usd: sql<string>`coalesce(sum(case when ${cashMovements.currency} = 'USD' and ${cashMovements.type} in ('receipt','deposit') then ${cashMovements.amount} when ${cashMovements.currency} = 'USD' and ${cashMovements.type} in ('payment','owner_withdrawal') then -${cashMovements.amount} else 0 end),0)`, syp: sql<string>`coalesce(sum(case when ${cashMovements.currency} = 'SYP' and ${cashMovements.type} in ('receipt','deposit') then ${cashMovements.amount} when ${cashMovements.currency} = 'SYP' and ${cashMovements.type} in ('payment','owner_withdrawal') then -${cashMovements.amount} else 0 end),0)` }).from(cashMovements),
    db.select({ receivedUsd: sql<string>`coalesce(sum(case when ${cashMovements.currency} = 'USD' and ${cashMovements.type} in ('receipt','deposit') then ${cashMovements.amount} else 0 end),0)`, receivedSyp: sql<string>`coalesce(sum(case when ${cashMovements.currency} = 'SYP' and ${cashMovements.type} in ('receipt','deposit') then ${cashMovements.amount} else 0 end),0)`, paidUsd: sql<string>`coalesce(sum(case when ${cashMovements.currency} = 'USD' and ${cashMovements.type} in ('payment','owner_withdrawal') then ${cashMovements.amount} else 0 end),0)`, paidSyp: sql<string>`coalesce(sum(case when ${cashMovements.currency} = 'SYP' and ${cashMovements.type} in ('payment','owner_withdrawal') then ${cashMovements.amount} else 0 end),0)` }).from(cashMovements),
    db.select({ usd: sql<string>`coalesce(sum(${invoiceItems.costUsd} * ${invoiceItems.quantity}),0)`, syp: sql<string>`coalesce(sum(${invoiceItems.costSyp} * ${invoiceItems.quantity}),0)` }).from(invoiceItems).innerJoin(invoices, eq(invoiceItems.invoiceId, invoices.id)).where(eq(invoices.status, "approved")),
  ]);
  const flow = cashFlow[0] ?? { receivedUsd: "0", receivedSyp: "0", paidUsd: "0", paidSyp: "0" };
  const profitability = operatingProfitability(sales[0] ?? { usd: "0", syp: "0" }, itemCosts[0] ?? { usd: "0", syp: "0" }, expensesTotal[0] ?? { usd: "0", syp: "0" });
  return { sales: sales[0], debt: debt[0], expenses: expensesTotal[0], cash: cash[0], profitability, cashFlow: { received: { usd: flow.receivedUsd, syp: flow.receivedSyp }, paid: { usd: flow.paidUsd, syp: flow.paidSyp }, net: { usd: String(Number(flow.receivedUsd) - Number(flow.paidUsd)), syp: String(Number(flow.receivedSyp) - Number(flow.paidSyp)) } } };
}
