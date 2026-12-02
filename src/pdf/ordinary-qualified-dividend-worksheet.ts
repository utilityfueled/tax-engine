import { PDFDocument, StandardFonts } from "pdf-lib";
import type { CalculatedLine } from "@/models/outputs.js";

const descriptions = [
  "Taxable income from Form 1040, line 15", "Qualified dividends from Form 1040, line 3a",
  "Capital gain eligible for preferential rates", "Add lines 2 and 3",
  "Subtract line 4 from line 1, with a minimum of zero", "Zero percent threshold for your filing status",
  "Smaller of lines 1 and 6", "Smaller of lines 5 and 7", "Subtract line 8 from line 7",
  "Smaller of lines 1 and 4", "Amount from line 9", "Subtract line 11 from line 10",
  "Fifteen percent threshold for your filing status", "Smaller of lines 1 and 13", "Add lines 5 and 9",
  "Subtract line 15 from line 14, with a minimum of zero", "Smaller of lines 12 and 16",
  "Fifteen percent of line 17", "Add lines 9 and 17", "Subtract line 19 from line 10",
  "Twenty percent of line 20", "Tax on line 5 using the annual tax table or computation worksheet",
  "Add lines 18, 21 and 22", "Tax on line 1 using the annual tax table or computation worksheet",
  "Smaller of lines 23 and 24. Enter on Form 1040, line 16.",
];

export async function renderQualifiedDividendWorksheet(year: 2025 | 2026, name: string, rows: readonly CalculatedLine[]) {
  if (rows.length !== descriptions.length || rows.some((row, index) => row.form !== "QDCG WS" || row.line !== String(index + 1))) {
    throw new Error("The complete Qualified Dividends and Capital Gain Tax Worksheet is required.");
  }
  const doc = await PDFDocument.create();
  const title = "Qualified Dividends and Capital Gain Tax Worksheet";
  doc.setTitle(title);
  const page = doc.addPage([612,792]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText(title, {x:40,y:740,size:18,font});
  page.drawText(year + " | " + name + " | Keep for your records", {x:40,y:715,size:11,font});
  page.drawText(year === 2025 ? "Final 2025 Form 1040 instructions" : "2026 IRS tax table. Final Form 1040 instructions pending.", {x:40,y:696,size:10,font});
  rows.forEach((row,index) => {
    const y = 662-index*23;
    const amount = row.value.toFixed(0);
    page.drawText(row.line, {x:40,y,size:10,font});
    page.drawText(descriptions[index], {x:66,y,size:10,font});
    page.drawText(amount, {x:568-font.widthOfTextAtSize(amount,10),y,size:10,font});
  });
  return doc.save();
}
