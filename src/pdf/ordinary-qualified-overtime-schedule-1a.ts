import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { PDFDocument } from "pdf-lib";
import Decimal from "decimal.js";
import { d, roundDollar } from "@/utils/decimal.js";
import type { calculateOrdinarySeniorDeduction } from "@/engine/forms/ordinary-w2-senior.js";
import type { calculateOrdinaryOvertimeDeduction } from "@/engine/forms/ordinary-w2-qualified-overtime.js";
import { flattenForm } from "./flatten-form.js";
import { officialPaperTextWriter } from "./official-paper-text.js";
import { removeTrustedTemplateLegacyFormData } from "./trusted-review-template-cleanup.js";

const blanks = {
  2025: "64f97b38ff4218e2f188fd55a8aab7043556687487c82bbefe0b6dd1a956ecd4",
  2026: "d9fa8bcd087b92d10cad7be644b7369e18ecd719d9524f5b0849d2a9a2840b54",
};

async function startAnnualSchedule1A(year: 2025 | 2026, template: Uint8Array, name: string, ssn: string, magi: Decimal) {
  if (bytesToHex(sha256(template)) !== blanks[year]) throw new Error("Check the official Schedule 1-A for this tax year.");
  const doc = await PDFDocument.load(template);
  removeTrustedTemplateLegacyFormData(doc);
  const write = await officialPaperTextWriter(doc);
  function field(page: number, slot: number, value: string, prefix = "") {
    write(`form1[0].Page${page}[0].${prefix}f${page}_${String(slot).padStart(2, "0")}[0]`, value);
  }

  field(1, 1, name);
  field(1, 2, ssn);
  field(1, 3, magi.toFixed());
  for (const slot of [4, 5, 6, 7, 8]) field(1, slot, "0");
  field(1, 9, magi.toFixed());

  return { doc, field };
}

export async function renderQualifiedOvertimeSchedule1A(
  year: 2025 | 2026, template: Uint8Array, name: string, ssn: string,
  claim: ReturnType<typeof calculateOrdinaryOvertimeDeduction>,
) {
  const magi = claim.schedule1A.magi;
  const { doc, field } = await startAnnualSchedule1A(year, template, name, ssn, magi);
  const premium = roundDollar(d(claim.premium));
  const allowed = claim.schedule1A.overtimeDeduction;
  const capped = Decimal.min(premium, 12500);
  const excess = magi.minus(150000);
  if (year === 2026) {
    const employer = "Table_Line16[0].Row16a[0].";
    field(2, 1, claim.employer.name, employer);
    field(2, 2, claim.employer.ein.replaceAll("-", ""), employer);
    field(2, 3, premium.toFixed(), employer);
    field(2, 16, premium.toFixed()); // Line 17, total from W-2 employers.
  }

  // 2025 lines 14b–21 and 2026 lines 19–27 have the same sequence.
  const page = year === 2025 ? 1 : 2;
  const nonemployee = year === 2025 ? 23 : 37;
  if (year === 2025) field(page, 22, premium.toFixed()); // Line 14a.
  field(page, nonemployee, "0");
  field(page, nonemployee + 1, premium.toFixed());
  field(page, nonemployee + 2, capped.toFixed());
  field(page, nonemployee + 3, magi.toFixed());
  field(page, nonemployee + 4, "150000");
  field(page, nonemployee + 5, excess.toFixed());
  if (excess.gt(0)) {
    const intervals = excess.div(1000).floor();
    field(page, nonemployee + 6, intervals.toFixed());
    field(page, nonemployee + 7, intervals.times(100).toFixed());
  }
  field(page, nonemployee + 8, allowed.toFixed());
  field(year === 2025 ? 2 : 3, 23, allowed.toFixed()); // Part VI total.
  await flattenForm(doc.getForm(), { requireCurrentAppearances: true });
  return doc.save();
}

export async function renderEnhancedSeniorSchedule1A(
  year: 2025 | 2026, template: Uint8Array, name: string, ssn: string,
  claim: ReturnType<typeof calculateOrdinarySeniorDeduction>,
) {
  const { doc, field } = await startAnnualSchedule1A(year, template, name, ssn, claim.magi);
  const page = year === 2025 ? 2 : 3;
  field(page, 15, claim.magi.toFixed());
  field(page, 16, "75000");
  field(page, 17, claim.excess.toFixed());
  if (claim.excess.gt(0)) field(page, 18, claim.reduction.toFixed());
  field(page, 19, claim.allowed.toFixed());
  field(page, 20, claim.allowed.toFixed()); // Primary taxpayer, line 36a or 42a.
  field(page, 22, claim.allowed.toFixed());
  field(page, 23, claim.allowed.toFixed());
  await flattenForm(doc.getForm(), { requireCurrentAppearances: true });
  return doc.save();
}
