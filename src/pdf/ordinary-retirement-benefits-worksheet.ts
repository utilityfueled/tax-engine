import { PDFDocument, StandardFonts } from "pdf-lib";
import type { SocialSecurityBenefitsWorksheetResult } from "@/engine/forms/social-security-benefits-worksheet.js";

export async function renderRetirementBenefitsWorksheet(
  year: number,
  name: string,
  worksheet: SocialSecurityBenefitsWorksheetResult,
) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([612, 792]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const title = "Social Security Benefits Worksheet";
  pdf.setTitle(title);
  page.drawText(title, { x: 40, y: 740, size: 18, font });
  page.drawText(year + " | " + name + " | Keep for your records", { x: 40, y: 716, size: 11, font });
  const authority = year === 2025 ? "Final 2025 Form 1040 instructions" : "2026 Publication 915. Final Form 1040 instructions pending";
  page.drawText(authority, { x: 40, y: 696, size: 10, font });

  for (let n = 1; n <= 18; n++) {
    const row = worksheet.lines.find(line => line.form === "SS Worksheet" && line.line === String(n));
    if (!row) throw new Error("The complete Social Security Benefits Worksheet is required.");
    const y = 665 - (n - 1) * 27;
    page.drawText(row.line, { x: 40, y, size: 10, font });
    if ((n === 7 && worksheet.line5.lte(worksheet.line6)) || (n === 9 && worksheet.line7.lte(worksheet.line8))) {
      page.drawText("Stop. Enter zero on Form 1040, line 6b.", { x: 68, y, size: 10, font });
      break;
    }
    const description = n === 6 ? "Specified Schedule 1 adjustments" : row.description;
    const amount = row.value.toFixed();
    page.drawText(description, { x: 68, y, size: 10, font });
    page.drawText(amount, { x: 568 - font.widthOfTextAtSize(amount, 10), y, size: 10, font });
  }
  return pdf.save();
}
