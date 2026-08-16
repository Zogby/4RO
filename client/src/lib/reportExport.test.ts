import { describe, expect, it } from "vitest";
import { createReportWorkbook } from "./reportExport";

describe("مصنف تقارير Excel", () => {
  it("ينشئ أوراقاً منفصلة للفواتير والصيانة ولا يدمج العملات في عمود واحد", () => {
    const workbook = createReportWorkbook([
      { name: "الفواتير", rows: [["USD", "ليرة سورية"], [12.5, 150000]] },
      { name: "الصيانة", rows: [["رقم الصيانة"], ["MNT-2026-000001"]] },
    ]);
    expect(workbook.SheetNames).toEqual(["الفواتير", "الصيانة"]);
    expect(workbook.Sheets["الفواتير"]?.A2?.v).toBe(12.5);
    expect(workbook.Sheets["الفواتير"]?.B2?.v).toBe(150000);
  });
});
