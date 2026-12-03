/** Spec: spec/state/pa-ordinary-retiree-refund-paper.yaml. */
import { readFile } from "node:fs/promises";
import Decimal from "decimal.js";
import { PDFDocument, PDFName } from "pdf-lib";
import { expect, it } from "vitest";
import { calculatePAOrdinaryReturn } from "@/engine/state/pa-ordinary-return.js";
import { fillPennsylvaniaRetireePA40 } from "@/pdf/ordinary-retiree-paper-pa40.js";
import { page1Line, page2Line, printedAt } from "../apps/web/pa-private-paper-sources";
import { paOrdinaryReturnFixture } from "../fixtures/pa-ordinary-return";
import { rebindPAMover } from "../fixtures/pa-ordinary-movers-nonresidents";
import { earlyRow, withRefund, withRetirementRows } from "../fixtures/pa-retirement-methods";
import { readPrintedPages } from "./printed-page-text";

const identity = { firstName: "Robin", middleInitial: "R", lastName: "Sampleworker", suffix: "", ssn: "467-38-6917",
  street: "100 Example Avenue", apt: "UNIT 5", city: "Harrisburg", state: "PA", zip: "17101", daytimeTelephone: "7175550138",
  schoolDistrictName: "Harrisburg City", paperIdentityConfirmed: true };
const blank = () => readFile(new URL("../../forms/blank/2025/pa-40.pdf", import.meta.url));

function canonical(withholding = "100.23", refund = "100") {
  const f = paOrdinaryReturnFixture("resident");
  const { input, sources } = f;
  Object.assign(input.taxpayer.primary, { firstName: identity.firstName, lastName: identity.lastName, ssn: identity.ssn, dateOfBirth: "1958-02-05" });
  const owner = { firstName: identity.firstName, lastName: identity.lastName, ssn: identity.ssn };
  input.paResidencySources.owner.originalTaxpayer = owner;
  f.facts.owner.originalTaxpayer = owner;
  sources.owner = owner;
  sources.otherStateTaxes.jurisdictions = [];
  input.w2s = [];
  input.form1099Int = [];
  input.paResidencySources.wages = [];
  input.paResidencySources.interest = [];
  Object.assign(input.paResidencySources.residency, { schoolDistrictCode: "22275", schoolDistrictName: identity.schoolDistrictName });
  input.formSSA1099 = [{ recipient: "Robin Sampleworker", netBenefits: "18000", federalWithheld: "300", sourceTaxYear: 2025, accountHolder: "primary" }];
  input.socialSecurityFacts = { sourceFactsConfirmed: true, puertoRicoIncomeExclusion: "0", americanSamoaIncomeExclusion: "0" };
  input.paResidencySources.socialSecurityRetirement = { ownCurrentYearRetirementBenefitConfirmed: true, original: input.formSSA1099[0] };
  withRetirementRows(f, [earlyRow({ code: "7", gross: "31000.00", paWithheld: withholding, distributionDate: "2025-01-31",
    planType: "employer_401a_defined_benefit", conditionsMet: true, contributions: "0" })]);
  withRefund(f, refund);
  rebindPAMover(f);
  return calculatePAOrdinaryReturn(input, f.facts, sources);
}

it("prints a single Pennsylvania retiree and the full withholding refund in the physical PA-40 regions", async () => {
  const result = canonical();
  expect(result.refundDisposition.refund.toFixed()).toBe("100");
  const template = await blank();
  const bytes = await fillPennsylvaniaRetireePA40({ result, identity, pensionStateWithholding: "100.23", template });
  const flattened = await PDFDocument.load(bytes);
  expect(flattened.catalog.has(PDFName.of("AcroForm"))).toBe(false);
  expect(flattened.getPages().every(page => !page.node.has(PDFName.of("Annots")))).toBe(true);
  const { pageCount, rows: [front, back] } = await readPrintedPages(bytes, [1, 2]);
  expect(pageCount).toBe(2);
  const lines = (rows: typeof front) => rows.map(row => row.str).join(" ").replace(/\s+/gu, " ");
  expect(lines(front)).toContain("2500110057");
  expect(lines(back)).toContain("2500210055");
  expect(lines(front)).toContain("Pennsylvania Income Tax Return");
  expect(lines(back)).toContain("OVERPAYMENT");
  expect(lines(back)).toContain("Refund");
  expect(lines(back)).toContain("Your Signature");
  expect(lines(front)).toContain("SAMPLEWORKER");
  expect(printedAt(front, "UNIT 5", 65, 260, 492, 501)).toBe(1);
  expect(printedAt(front, "100 EXAMPLE AVENUE", 65, 260, 459, 470)).toBe(1);
  expect(printedAt(front, "22275", 320, 380, 397, 404)).toBe(1);
  expect(printedAt(front, "HARRISBURG CITY", 475, 555, 407, 418)).toBe(1);
  expect(printedAt(back, "SAMPLEWORKER, ROBIN", 294, 550, 709, 723)).toBe(1);
  expect(printedAt(front, "467386917", 69, 210, 660, 669)).toBe(1);
  expect(printedAt(back, "467386917", 120, 260, 710, 719)).toBe(1);
  // The publisher's flattened selected appearance emits one mark beside R and one beside S.
  const marks = front.filter(row => row.str === "l" && row.transform[4] >= 427 && row.transform[4] <= 443);
  expect(marks.map(row => Math.round(row.transform[5]))).toEqual([643, 584]);
  for (const y of Object.values(page1Line)) expect(printedAt(front, "0", 420, 557, y, y + 17)).toBe(1);
  for (const line of ["12", "25", "28"] as const) expect(printedAt(back, "0", 420, 557, page2Line[line], page2Line[line] + 17)).toBe(1);
  for (const line of ["13", "24", "29", "30"] as const) expect(printedAt(back, "100", 420, 557, page2Line[line], page2Line[line] + 17)).toBe(1);
  expect(back.filter(row => row.str === "100")).toHaveLength(4);
});

it("holds stale cents, unsupported outcomes, incomplete identity and changed layouts", async () => {
  const result = canonical();
  const args = { result, identity, pensionStateWithholding: "100.23", template: await blank() };
  const wrongLayout = Uint8Array.from(args.template);
  wrongLayout[3] = 0;
  await expect(fillPennsylvaniaRetireePA40({ ...args, template: wrongLayout })).rejects.toThrow(/official 2025 PA-40/);
  await expect(fillPennsylvaniaRetireePA40({ ...args, pensionStateWithholding: "100.24" })).rejects.toThrow(/withholding/);
  await expect(fillPennsylvaniaRetireePA40({ ...args, identity: { ...identity, daytimeTelephone: "" } })).rejects.toThrow(/identity/);
  await expect(fillPennsylvaniaRetireePA40({ ...args, result: { ...result, residencyStatus: "part_year" } })).rejects.toThrow(/resident/);
  for (const override of [{ taxLiability: new Decimal(1) }, { useTax: new Decimal("0.01") }, { penaltiesAndInterest: new Decimal(5) },
    { otherCredits: new Decimal(1) }, { estimatedPayments: new Decimal(1) }, { taxDue: new Decimal(1) }]) {
    await expect(fillPennsylvaniaRetireePA40({ ...args, result: { ...result, pa40: { ...result.pa40, ...override } } })).rejects.toThrow(/refund-only/);
  }
  for (const source of ["estimated-payments", "use-tax"]) {
    const lines = result.lines.map(row => row.form === "PA-Ordinary-Return-Sources" && row.line === source ? { ...row, value: new Decimal("0.01") } : row);
    await expect(fillPennsylvaniaRetireePA40({ ...args, result: { ...result, lines } })).rejects.toThrow(/refund-only/);
  }
  await expect(fillPennsylvaniaRetireePA40({ ...args, result: { ...result, refundDisposition: { ...result.refundDisposition, refund: new Decimal(99), nextYearCredit: new Decimal(1) } } })).rejects.toThrow(/full refund/);
  await expect(fillPennsylvaniaRetireePA40({ ...args, result: canonical("1.49", "1"), pensionStateWithholding: "1.49" })).rejects.toThrow(/greater than \$1/);
});
