import { describe, expect, it } from "vitest";
import { financialReportTotals } from "./reports";

describe("ملخص التقرير المالي", () => {
  it("يلخص الفواتير والديون والمصروفات لكل عملة دون تحويل أو دمج", () => {
    expect(financialReportTotals([{ totalUsd: "100", totalSyp: "1500000", paidUsd: "40", paidSyp: "500000" }], [{ currency: "USD", amount: "7" }, { currency: "SYP", amount: "25000" }])).toEqual({ usd: 100, syp: 1500000, paidUsd: 40, paidSyp: 500000, debtUsd: 60, debtSyp: 1000000, expensesUsd: 7, expensesSyp: 25000 });
  });
});
