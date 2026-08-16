import * as XLSX from "xlsx";

export type ReportSheet = { name: string; rows: Array<Array<string | number | null | undefined>> };

export function createReportWorkbook(sheets: ReportSheet[]) {
  const workbook = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const worksheet = XLSX.utils.aoa_to_sheet(sheet.rows);
    XLSX.utils.book_append_sheet(workbook, worksheet, sheet.name.slice(0, 31));
  }
  return workbook;
}

export function downloadReportWorkbook(filename: string, sheets: ReportSheet[]) {
  XLSX.writeFile(createReportWorkbook(sheets), filename, { compression: true });
}
