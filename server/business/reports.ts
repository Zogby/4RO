import { desc, eq, sql } from "drizzle-orm";
import { auditLogs, expenses, industrialProjects, inventoryMovements, invoices, maintenanceJobs, manufacturingOrders, products } from "../../drizzle/schema";
import { getDb } from "../db";

export function financialReportTotals(invoicesRows: Array<{ totalUsd: string; totalSyp: string; paidUsd: string; paidSyp: string }>, expensesRows: Array<{ currency: "USD" | "SYP"; amount: string }>) {
  const invoice = invoicesRows.reduce((acc, row) => ({ usd: acc.usd + Number(row.totalUsd), syp: acc.syp + Number(row.totalSyp), paidUsd: acc.paidUsd + Number(row.paidUsd), paidSyp: acc.paidSyp + Number(row.paidSyp) }), { usd: 0, syp: 0, paidUsd: 0, paidSyp: 0 });
  const expensesTotal = expensesRows.reduce((acc, row) => row.currency === "USD" ? { ...acc, usd: acc.usd + Number(row.amount) } : { ...acc, syp: acc.syp + Number(row.amount) }, { usd: 0, syp: 0 });
  return { ...invoice, debtUsd: invoice.usd - invoice.paidUsd, debtSyp: invoice.syp - invoice.paidSyp, expensesUsd: expensesTotal.usd, expensesSyp: expensesTotal.syp };
}

export async function reportsOverview() {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const [invoicesRows, maintenanceRows, productsRows, auditRows, expensesRows, projectsRows, manufacturingRows] = await Promise.all([
    db.select().from(invoices).where(eq(invoices.status, "approved")).orderBy(desc(invoices.approvedAt)).limit(500),
    db.select().from(maintenanceJobs).orderBy(desc(maintenanceJobs.createdAt)).limit(500),
    db.select({ id: products.id, name: products.name, reorderLevel: products.reorderLevel, quantity: sql<string>`coalesce(sum(${inventoryMovements.quantityDelta}),0)` }).from(products).leftJoin(inventoryMovements, eq(inventoryMovements.productId, products.id)).groupBy(products.id),
    db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(20),
    db.select().from(expenses).orderBy(desc(expenses.paidAt)).limit(500),
    db.select().from(industrialProjects).orderBy(desc(industrialProjects.createdAt)).limit(500),
    db.select().from(manufacturingOrders).orderBy(desc(manufacturingOrders.createdAt)).limit(500),
  ]);
  const totals = financialReportTotals(invoicesRows, expensesRows);
  const maintenanceByStatus = maintenanceRows.reduce<Record<string, number>>((acc, job) => ({ ...acc, [job.status]: (acc[job.status] ?? 0) + 1 }), {});
  return { totals, financial: totals, maintenanceByStatus, lowStock: productsRows.filter(row => Number(row.quantity) <= Number(row.reorderLevel)), audit: auditRows, invoices: invoicesRows, maintenance: maintenanceRows, inventory: productsRows, projects: projectsRows, manufacturingOrders: manufacturingRows };
}
