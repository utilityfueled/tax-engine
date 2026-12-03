/** Private PA-40 W-2 RW (09-25). Spec: spec/state/pa-ordinary-w2-private-paper.yaml. */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { PDFButton, PDFDocument, PDFName } from "pdf-lib";
import type { TaxYearInput } from "@/models/inputs.js";
import { d, roundDollar } from "@/utils/decimal.js";
import type Decimal from "decimal.js";
import { flattenForm } from "./flatten-form.js";
import { officialPaperTextWriter } from "./official-paper-text.js";

/** PA-40 W-2 RW (EX) 09-25 (FI), downloaded from revenue.pa.gov. */
export const PA_W2_RW_TEMPLATE_SHA256 = "9caa71974bbc0bcc7fbd7850942c952c3ffeab7b29476b7e973997f2e1137aa9";

type W2 = TaxYearInput["w2s"][number];

// Section II: elective deferrals in Box 12 are PA compensation but not federal wages. The set matches the engine
// (pa-residency-sources: D, E, F, G and S). Code H is not added: General Instructions for Forms W-2 and W-3 (2026),
// box 12 code H: "Be sure to include this amount in box 1 as wages." Code S has no line of its own and goes on line 9a.
const deferralLines = [
  ["2", "box12CodeD", '2. Elective deferrals to IRC Section 401 (K) - Code "D" in Box 12.'],
  ["3", "box12CodeE", '3. Elec. deferrals under IRC Section 403(b) salary reduction agreement - Code "E" in Box 12.'],
  ["4", "box12CodeF", '4. Elec. def under IRC Section 408(k)(6) salary reduction agreement SEP - Code "F" in Box 12.'],
  ["5", "box12CodeG", '5. Elec.  & non elec. deferrals under IRC Section 457(b) deferred comp. plan - Code "G" in Box 12.'],
  ["9a", "box12CodeS", "9a. OTHER ADDITIONS (provide full descriptions)"],
] as const;
const line9aDescription = "SIMPLE ELECTIVE DEFERRALS - CODE S IN BOX 12";

export interface PAW2ReconciliationLines {
  startA: Decimal; startB: Decimal; startC: Decimal;
  deferrals: Array<{ line: string; amount: Decimal }>;
  additions: Decimal; outsidePA: Decimal; subtractions: Decimal;
  finishA: Decimal; finishB: Decimal; finishC: Decimal;
}

/**
 * Reconciles one W-2 whose Medicare wages exceed PA wages only because part of the year's
 * pay was for services outside Pennsylvania while the employee was a nonresident.
 * The W-2 must reconcile exactly in cents (Box 1 + deferrals = Box 5; Box 5 - outside = Box 16). Each entry is then
 * rounded on its own (W-2 RW instructions, "Recording dollar amounts"), and Section IV follows the form's arithmetic
 * ("Add Section I and Section II, Line 10 then subtract Section III, Line 20"), so it can sit $1 from rounded Box 16.
 */
export function reconcilePAW2(w2: W2, outsidePANonresidentWages: Decimal): PAW2ReconciliationLines {
  const exactDeferrals = deferralLines.reduce((sum, [, key]) => sum.plus(d(w2[key] ?? "0")), d(0));
  const box5 = d(w2.medicareWages);
  if (!d(w2.wages).plus(exactDeferrals).eq(box5) || !box5.minus(outsidePANonresidentWages).eq(d(w2.stateWages ?? "0"))) {
    throw new Error("This W-2's federal, Medicare and Pennsylvania wages do not reconcile from its Box 12 deferrals and the confirmed out-of-state payroll. Prepare the W-2 Reconciliation Worksheet separately.");
  }
  const startA = roundDollar(d(w2.wages)), startC = roundDollar(box5);
  const deferrals = deferralLines.flatMap(([line, key]) => {
    const amount = roundDollar(d(w2[key] ?? "0"));
    return amount.gt(0) ? [{ line, amount }] : [];
  });
  const additions = deferrals.reduce((sum, row) => sum.plus(row.amount), d(0));
  const outsidePA = roundDollar(outsidePANonresidentWages);
  const finishA = startA.plus(additions), finishB = startA.plus(additions).minus(outsidePA), finishC = startC.minus(outsidePA);
  return { startA, startB: startA, startC, deferrals, additions, outsidePA, subtractions: outsidePA, finishA, finishB, finishC };
}

export async function fillPAW2ReconciliationWorksheet(args: {
  template: Uint8Array; name: string; ssn: string; ein: string; lines: PAW2ReconciliationLines;
}) {
  if (bytesToHex(sha256(args.template)) !== PA_W2_RW_TEMPLATE_SHA256) throw new Error("Unexpected PA-40 W-2 RW template revision.");
  const doc = await PDFDocument.load(args.template);
  const form = doc.getForm();
  const write = await officialPaperTextWriter(doc);
  const { lines } = args;
  const money = (value: Decimal) => value.toFixed(0);
  write("Name", args.name);
  write("Social Security Number", args.ssn);
  write("Employee identification number", args.ein);
  write("Starting Point Federal Wages (Box 1) Column A", money(lines.startA));
  write("Starting Point Federal Wages (Box 1) Column B", money(lines.startB));
  write("Starting Point Medicare Wages (Box 5) Column C", money(lines.startC));
  for (const { line, amount } of lines.deferrals) {
    const [, , label] = deferralLines.find(([number]) => number === line) ?? [];
    if (!label) throw new Error("Unknown W-2 RW deferral line.");
    if (line === "9a") write("9a. OTHER ADDITIONS (provide full descriptions)", line9aDescription);
    write(`${label} Column A`, money(amount));
    write(`${label} Column B`, money(amount));
  }
  // All three columns must be completed when the W-2 RW accompanies a PA-40.
  write("TOTAL SECTION II (add lines 1 through 9e.) Column A", money(lines.additions));
  write("TOTAL SECTION II (add lines 1 through 9e.) Column B", money(lines.additions));
  write("TOTAL SECTION II (add lines 1 through 9e.) Column C", "0");
  if (lines.outsidePA.gt(0)) {
    write("19a. OTHER SUBTRACTIONS (provide full descriptions)", "WAGES FOR SERVICES OUTSIDE PA WHILE NONRESIDENT");
    write("19a. OTHER SUBTRACTIONS (provide full descriptions) Column B", money(lines.outsidePA));
    write("19a. OTHER SUBTRACTIONS (provide full descriptions) Column C", money(lines.outsidePA));
  }
  write("TOTAL SECTION III (add lines 11 through 19d.) Column A", "0");
  write("TOTAL SECTION III (add lines 11 through 19d.) Column B", money(lines.subtractions));
  write("TOTAL SECTION III (add lines 11 through 19d.) Column C", money(lines.subtractions));
  write("PART IV - FINISHING POINT MEDICARE WAGES (Box 5) Column A", money(lines.finishA));
  write("PART IV - FINISHING POINT PA WAGES (Box 16) Column B", money(lines.finishB));
  write("PART IV - FINISHING POINT MEDICARE WAGES (Box 16) Column C", money(lines.finishC));
  for (const field of form.getFields()) {
    if (field instanceof PDFButton) form.removeField(field);
  }
  await flattenForm(form, { requireCurrentAppearances: true });
  for (const page of doc.getPages()) page.node.delete(PDFName.of("Annots"));
  return doc;
}
