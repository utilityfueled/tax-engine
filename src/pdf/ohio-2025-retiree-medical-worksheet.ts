import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type Decimal from "decimal.js";
import { PDFDocument, StandardFonts } from "pdf-lib";
import type { calculateOhioOrdinarySeniorRetiree } from "@/engine/state/oh-ordinary-senior-retiree-calculation.js";
import { roundDollar, zeroFloor } from "@/utils/decimal.js";

export interface OhioRetireeMedicalWorksheet {
  template: Uint8Array;
  amounts: ReturnType<typeof calculateOhioOrdinarySeniorRetiree>["medicalWorksheet"];
}

// Extracted physical page 41 of the final 2025 IT 1040/SD 100 booklet.
const worksheetHash = "f4eae063eb7bee6ce3d6d145d03570f96a14da939c83cb1f7bbe38844a1e5095";
const answerRules = [648.01, 621.3239, 571.8815, 546.346, 523.89, 501.89, 479.89, 457.9492, 433.9492];
const answerRight = 568;

export async function appendOhioRetireeMedicalWorksheet(
  packet: PDFDocument,
  { template, amounts }: OhioRetireeMedicalWorksheet,
  federalAgi: Decimal,
  reportedMedicalDeduction: Decimal,
) {
  if (bytesToHex(sha256(template)) !== worksheetHash) throw new Error("Unexpected final 2025 Ohio medical worksheet revision.");
  const {
    premiumsBeforeEligibility, longTermCarePremiums, premiumsDuringEligibility, medicalCareExpenses,
    thresholdBaseAgi, threshold, thresholdedExpenses, deduction,
  } = amounts;
  if (!premiumsBeforeEligibility.isZero() || !longTermCarePremiums.isZero() || !medicalCareExpenses.isZero() ||
      !thresholdBaseAgi.eq(federalAgi) || !roundDollar(deduction).eq(reportedMedicalDeduction)) {
    throw new Error("The Ohio medical worksheet does not match the confirmed retiree calculation.");
  }
  const lines = [
    premiumsBeforeEligibility, longTermCarePremiums, premiumsDuringEligibility, medicalCareExpenses,
    premiumsDuringEligibility.plus(medicalCareExpenses), thresholdBaseAgi, threshold, thresholdedExpenses, deduction,
  ].map(roundDollar);
  const [line1, line2, line3, line4, line5, line6, line7, line8, line9] = lines;
  if (!line5.eq(line3.plus(line4)) || !line7.eq(roundDollar(line6.mul("0.075"))) ||
      !line8.eq(zeroFloor(line5.minus(line7))) || !line9.eq(line1.plus(line2).plus(line8))) {
    throw new Error("The Ohio medical worksheet cannot be reconciled in whole-dollar amounts. Review the printed worksheet before filing.");
  }
  const source = await PDFDocument.load(template);
  const [page] = await packet.copyPages(source, [0]);
  const font = await packet.embedFont(StandardFonts.Helvetica);
  const size = 10;
  for (const [index, amount] of lines.entries()) {
    const text = amount.toFixed(0);
    page.drawText(text, { x: answerRight - font.widthOfTextAtSize(text, size), y: answerRules[index] + 2, size, font });
  }
  packet.addPage(page);
}
