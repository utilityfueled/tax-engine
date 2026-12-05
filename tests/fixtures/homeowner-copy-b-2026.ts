import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export const homeownerCopyB2026Facts = Object.freeze({
  lenderName: "Example Local Mortgage",
  borrowerName: "Jordan Q Example",
  borrowerTin: "111-22-3333",
  loanAccountReference: "Loan 0174",
  propertyAddress: "100 Example Avenue, Harrisburg PA 17101",
  box1: "15000.00",
  box2: "250000.00",
  box3: "2020-01-15",
});

// Printed captions positioned against page 3 of the IRS April 2025 revision.
const captions = [
  [425.574, 729.005, "1098"], [406.906, 712.442, "(Rev. April 2025)"], [404.715, 700.003, "For calendar year"],
  [520.453, 731.832, "Mortgage"], [532.009, 717.432, "Interest"], [516.889, 703.032, "Statement"],
  [541.36, 671.86, "Copy B"], [531.316, 659.574, "For Payer/"], [535.672, 650.574, "Borrower"],
  [259.2, 758.86, "CORRECTED (if checked)"], [54.4, 748.002, "RECIPIENT’S/LENDER’S name, street address, city or town, state or"],
  [54.4, 652.001, "RECIPIENT’S/LENDER’S TIN"], [176.8, 652.001, "PAYER’S/BORROWER’S TIN"],
  [54.4, 604.002, "PAYER’S/BORROWER’S name"], [54.4, 568.002, "Street address (including apt. no.)"],
  [54.4, 460.002, "Account number (see instructions)"], [305.038, 676.002, "Mortgage interest received from payer(s)/borrower(s)*"],
  [305.038, 652.001, "Outstanding mortgage"], [405.838, 652.001, "Mortgage origination date"],
  [305.038, 622.002, "Refund of overpaid"], [405.838, 622.002, "Mortgage insurance"],
  [305.038, 592.003, "Points paid on purchase of principal residence"],
  [318.66, 568.002, "If address of property securing mortgage is the same"],
  [305.038, 532.002, "Address or description of property securing mortgage"],
  [60.238, 496.002, "Number of properties securing the"], [500.8, 464, "acquisition date"],
  [68.684, 422.861, "1098"], [92.87, 422.861, "(Rev. 4-2025)"],
] as const;

type Changes = Partial<Record<"year" | "lenderName" | "lenderTin" | "borrowerName" | "borrowerTin" |
  "account" | "box1" | "box2" | "box3" | "box4" | "box5" | "box6" | "box8" | "box9" | "box10" | "box11", string>> & {
  copy?: "Copy A" | "Copy C";
  box7?: boolean;
  corrected?: boolean;
  extraPage?: boolean;
  ambiguous?: boolean;
  hidden?: boolean;
  obscured?: boolean;
  vectorAmount?: boolean;
  missingCorrectionBox?: boolean;
};

export async function create2026HomeownerCopyB(changes: Changes = {}) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([612, 792]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const black = rgb(0, 0, 0);
  const put = (x: number, y: number, text: string, color = black) => page.drawText(text, { x, y, font, size: 7, color });
  for (const [x, y, text] of captions) put(x, y, text === "Copy B" ? changes.copy ?? text : text);
  const facts = homeownerCopyB2026Facts;
  put(415, 687.8, changes.year ?? "2026");
  put(54.5, 719, changes.lenderName ?? facts.lenderName);
  put(54.5, 704, "101 Example Road");
  put(54.5, 689, "Harrisburg, PA 17101");
  put(55, 628, changes.lenderTin ?? "12-3456789");
  put(176, 628, changes.borrowerTin ?? "***-**-3333");
  put(55, 586, changes.borrowerName ?? facts.borrowerName);
  put(55, 550, "100 Example Avenue");
  put(55, 515, "Harrisburg, PA 17101");
  put(55, 443, changes.account ?? facts.loanAccountReference);
  put(312, 663, changes.box1 ?? "15,000.00", changes.hidden ? rgb(1, 1, 1) : black);
  put(312, 633, changes.box2 ?? "250,000.00");
  put(406, 635, changes.box3 ?? "01/15/2020");
  if (changes.box4) put(312, 603, changes.box4);
  if (changes.box5) put(413, 603, changes.box5);
  if (changes.box6) put(312, 579, changes.box6);
  if (changes.box8) put(302, 494, changes.box8);
  if (changes.box9) put(55, 471, changes.box9);
  if (changes.box10) put(180, 479, changes.box10);
  if (changes.box11) put(500, 435, changes.box11);
  const box7 = changes.box7 ?? !changes.box8;
  const boxes = changes.missingCorrectionBox ? [[307.999, 566.001, 8, box7]] as const :
    [[244.8, 758, 9, changes.corrected ?? false], [307.999, 566.001, 8, box7]] as const;
  for (const [x, y, size, checked] of boxes) {
    page.drawRectangle({ x, y, width: size, height: size, borderColor: black, borderWidth: 0.5 });
    if (checked) {
      page.drawLine({ start: { x: x + 2, y: y + 3 }, end: { x: x + 3.5, y: y + 2 }, thickness: 0.9 });
      page.drawLine({ start: { x: x + 3.5, y: y + 2 }, end: { x: x + size - 2, y: y + size - 2 }, thickness: 0.9 });
    }
  }
  if (changes.ambiguous) put(362, 663, "15,000.00");
  if (changes.obscured) page.drawRectangle({ x: 307, y: 662, width: 55, height: 9, color: rgb(1, 1, 1) });
  if (changes.vectorAmount) page.drawRectangle({ x: 319, y: 604, width: 3, height: 4, color: black });
  if (changes.extraPage) pdf.addPage([612, 792]);
  return Uint8Array.from(await pdf.save());
}
