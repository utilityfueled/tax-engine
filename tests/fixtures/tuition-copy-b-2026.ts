import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

// Draw selectable fictional values in the same cells as the final IRS Copy B.
const captions = [
  [424.932, 687.86, "1098-T"], [68.684, 541.86, "1098-T"],
  [403.4, 715.294, "20"], [431.208, 715.294, "26"], [536.689, 723.432, "Tuition"],
  [516.889, 711.432, "Statement"], [541.36, 674.861, "Copy B"], [525.646, 662.576, "For Student"],
  [259.2, 758.86, "CORRECTED"], [54.4, 748.502, "FILER’S name"],
  [54.4, 664.503, "FILER’S employer identification no."], [176.8, 664.503, "STUDENT’S TIN"],
  [54.4, 640.502, "STUDENT’S name"], [140.8, 700.503, "State/province"], [198.4, 700.503, "Country"],
  [234.4, 700.503, "ZIP/foreign code"], [304.038, 748.502, "Payments received for"],
  [304.038, 652.501, "Adjustments made for a"], [405.838, 652.501, "Scholarships or grants"],
  [304.038, 616.501, "Adjustments to"], [405.999, 579.016, "March 2027"],
  [217.799, 557.505, "half-time student"], [304.038, 568.502, "Checked if a graduate"],
  [406.73, 568.502, "Ins. contract reimb./refund"],
] as const;

interface TuitionCopyChanges {
  institutionName?: string;
  institutionEin?: string;
  studentName?: string;
  box1?: string;
  year?: string;
  studentTin?: string;
  country?: string;
  box4?: string;
  box5?: string;
  box6?: string;
  box10?: string;
  box7?: boolean;
  box8?: boolean;
  graduate?: boolean;
  corrected?: boolean;
  missingCheckbox?: boolean;
  unclearCheckbox?: boolean;
  obscured?: boolean;
  ambiguous?: boolean;
  extraPage?: boolean;
}

export async function create2026TuitionCopyB(changes: TuitionCopyChanges = {}) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([612, 792]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const white = rgb(1, 1, 1);
  const black = rgb(0, 0, 0);
  const put = (x: number, y: number, text: string) => page.drawText(text, { x, y, font, size: 7 });
  for (const [x, y, text] of captions) put(x, y, text === "26" ? changes.year ?? text : text);
  put(54, 734, changes.institutionName ?? "Example State College");
  put(140, 687, "OH");
  if (changes.country) put(197, 687, changes.country);
  put(234, 687, "43215");
  put(54, 650, changes.institutionEin ?? "12-3456789");
  put(176, 650, changes.studentTin ?? "***-**-3333");
  put(54, 626, changes.studentName ?? "Jordan Example");
  put(304, 722, changes.box1 ?? "4,200.49");
  if (changes.box4) put(304, 626, changes.box4);
  if (changes.box5 !== "") put(405, 626, changes.box5 ?? "200.49");
  if (changes.box6) put(304, 578, changes.box6);
  if (changes.box10) put(405, 554, changes.box10);
  for (const [x, y, size, checked] of [
    [244.8, 757.5, 10, changes.corrected ?? false],
    [484.3, 579.5, 8, changes.box7 ?? false],
    [282.7, 556, 8, changes.missingCheckbox ? null : changes.box8 ?? true],
    [383.5, 556, 8, changes.graduate ?? false],
  ] as const) {
    if (checked === null) continue;
    page.drawRectangle({ x, y, width: size, height: size, borderColor: black, borderWidth: 0.5 });
    if (checked) {
      page.drawLine({ start: { x: x + 2, y: y + 3 }, end: { x: x + 3.5, y: y + 2 }, thickness: 0.9 });
      page.drawLine({ start: { x: x + 3.5, y: y + 2 }, end: { x: x + size - 2, y: y + size - 2 }, thickness: 0.9 });
    }
  }
  if (changes.unclearCheckbox) page.drawRectangle({ x: 286, y: 560, width: 1, height: 1, color: black });
  if (changes.obscured) page.drawRectangle({ x: 422, y: 624, width: 25, height: 10, color: white });
  if (changes.ambiguous) put(450, 626, "120.00");
  if (changes.extraPage) pdf.addPage([612, 792]);
  return Uint8Array.from(await pdf.save());
}
