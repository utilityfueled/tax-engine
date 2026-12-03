/** Spec: spec/state/pa-ordinary-retiree-refund-paper.yaml#saved-applicant-issuance. */
import { createHash } from "node:crypto";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { afterEach, expect, it, vi } from "vitest";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { emptyDeductionData } from "@/lib/guided-interview-flow";
import { emptySchedule1AData } from "@/lib/guided-schedule-1-a-facts";
import { confirmGuidedPAOrdinaryReturnCompletionSources } from "@/lib/guided-pa-ordinary-return-completion";
import { confirmGuidedPAOrdinaryReturnFacts } from "@/lib/guided-pa-ordinary-return-facts";
import { confirmGuidedPAResidencySources } from "@/lib/guided-pa-residency-facts";
import { confirmSingleSeniorRetiree } from "@/lib/guided-single-senior-retiree";
import { prepareSavedPennsylvaniaRetireeRefundPaper } from "@/lib/saved-pennsylvania-retiree-refund-paper";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles, pensionCopyBDocumentId } from "@/lib/workspace-document-file-cache";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { TaxYearInputSchema } from "@/models/inputs";
import { earlyRow, withRetirementRows } from "../../fixtures/pa-retirement-methods";
import { paOrdinaryReturnFixture } from "../../fixtures/pa-ordinary-return";
import { enablePdfCanvas, payerCopy } from "../../fixtures/retirement-copy-b/payer-copy";
import { completeRetirementSource, completeSocialSecuritySource, completeSocialSecurityTreatment } from "../../guided-interview/complete-facts";
import { ordinaryW2Interview } from "../../guided-interview/ordinary-w2-paper";
import { printedRows } from "../../pdf/printed-page-text";
import { blankTemplate, needed, page2Line, paperPrint, printedAt, saveAndReopen } from "./pa-private-paper-sources";

const today = "2026-12-03";
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

async function ssaOriginal() {
  const doc = await PDFDocument.create(), page = doc.addPage([612, 792]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const [x, y, text] of [
    [52,706,"FORM SSA-1099 - SOCIAL SECURITY BENEFIT STATEMENT"], [51,652,"Box 1. Name"], [383,652,"Box 2. Beneficiary's Social Security Number"],
    [51,617,"Box 3. Benefits Paid in 2025"], [219,617,"Box 4. Benefits Repaid to SSA in 2025"], [383,617,"Box 5. Net Benefits for 2025"],
    [305,452,"Box 6. Voluntary Federal Income Tax Withheld"], [305,400,"Box 7. Address"], [305,298,"Box 8. Claim Number"],
    [55,630,"Jordan A Example"], [390,630,"***-**-3333"], [55,595,"18,000.00"], [223,595,"0.00"], [388,595,"18,000.00"],
    [307,430,"300.00"], [53,530,"Medicare Part B premiums"], [223,530,"2,100.00"],
  ] as const) page.drawText(text, { x, y, font, size: 8 });
  return new File([Uint8Array.from(await doc.save())], "SSA-1099.pdf", { type: "application/pdf" });
}

async function saved() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-03T12:00:00"));
  enablePdfCanvas();
  const state = ordinaryW2Interview(2025);
  Object.assign(state.segmentation, { incomeTypes: ["retirement", "social-security"], lifeEvents: ["additional-deductions"], stateCode: "PA" });
  const person = needed(state.sectionData["personal-info"]);
  Object.assign(person, { dateOfBirth: "1958-02-05", addressLine1: "100 Fictional Street", city: "Harrisburg", state: "PA", zip: "17101" });
  delete state.sectionData["income-w2"];
  state.sectionData.deductions = { ...emptyDeductionData, nonW2IncomeTaxesDeductedElsewhere: "0" };
  state.sectionData["income-retirement"] = { entries: [{ ...completeRetirementSource, accountReference: "Test-4490", payer: "Example Retirement Plan",
    grossDistribution: "10000", taxableAmount: "10000", federalWithheld: "1000", stateTaxReporting: "single", state: "PA", stateWithheld: "100.23", stateDistribution: "10000" }] };
  state.sectionData["income-social-security"] = { ...completeSocialSecurityTreatment, netBenefits: "", federalWithheld: "",
    entries: [{ ...completeSocialSecuritySource, recipient: "Jordan A Example", benefitsPaid: "18000", netBenefits: "18000", federalWithheld: "300" }] };
  state.sectionData["additional-deductions"] = { schedule1A: { ...emptySchedule1AData, sourceTaxYear: "2025", sourceReference: "Verified MAGI sources",
    sourceFactsConfirmed: true, allSourcesIncluded: true, excludedPuertoRicoIncome: "0", form4563Exclusion: "0", seniorOwners: ["primary"] } };
  const input = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state));
  const f = paOrdinaryReturnFixture("resident"), residence = f.input.paResidencySources;
  residence.wages = [];
  residence.interest = [];
  Object.assign(residence.residency, { schoolDistrictCode: "22275", schoolDistrictName: "Harrisburg City" });
  const row = earlyRow({ payer: "Example Retirement Plan", account: "Test-4490", payerTin: "12-3456789", code: "7", gross: "10000",
    paWithheld: "100.23", distributionDate: "2025-01-31", separationDate: "2024-12-01", conditionsMet: true,
    planType: "employer_401a_defined_benefit", contributions: "0" });
  withRetirementRows(f, [row]);
  const retirement = needed(residence.retirementSources);
  const canonical = needed(input.form1099R?.[0]);
  const owner = input.taxpayer.primary;
  const sourceOwner = { firstName: owner.firstName, lastName: owner.lastName, ssn: owner.ssn, dateOfBirth: owner.dateOfBirth };
  retirement.owner.originalTaxpayer = sourceOwner;
  Object.assign(retirement.statements[0], { owner: sourceOwner, original: canonical });
  residence.socialSecurityRetirement = { ownCurrentYearRetirementBenefitConfirmed: true };
  const paResidencySources = confirmGuidedPAResidencySources(input, residence);
  const current = { ...input, paResidencySources };
  Object.assign(f.facts.timing, { date: today, asOfDate: today });
  f.facts.voluntaryRetireeRefund = { recordsReference: "Reviewed payer remittance and PA refund claim history", reviewedThrough: today,
    noOtherFilingRequirement: true, noPriorClaimOrReturn: true, noWithholdingCorrection: true };
  f.facts.disposition = { kind: "allocation", sourceReference: "Full refund election", refundRequested: "100", nextYearCreditRequested: "0", donations: [] };
  const paOrdinaryReturnFacts = confirmGuidedPAOrdinaryReturnFacts(current, f.facts, person);
  const paOrdinaryReturnCompletionSources = confirmGuidedPAOrdinaryReturnCompletionSources(current,
    { ...f.sources, otherStateTaxes: { ...f.sources.otherStateTaxes, jurisdictions: [] },
      local: { ...f.sources.local, status: "no_return_required",
        jurisdictions: [{ name: "Harrisburg", sourceReference: "Harrisburg local rules and 2025 retirement statements", returnRequired: false }] } }, paOrdinaryReturnFacts);
  state.sectionData["state-return"] = { stateEstimatedPayments: [], additionalStateWithholding: "", paResidencySources, paOrdinaryReturnFacts, paOrdinaryReturnCompletionSources };
  const pension = await payerCopy(2025, false, { withholding: "100.23", payer: "PA 12345678", distribution: "10,000.00" });
  const ssa = await ssaOriginal();
  const pensionBytes = new Uint8Array(await pension.arrayBuffer());
  const digest = createHash("sha256").update(pensionBytes).digest("hex");
  const workspace = createWorkspaceRecord("pa-retiree-refund-applicant");
  workspace.returnSummary.targetTaxYear = 2025;
  workspace.documents = [{ id: "ssa-original", name: ssa.name, size: ssa.size, kind: "ssa-1099", taxYear: 2025, uploadedAt: "2026-12-03T12:00:00Z",
    coverage: "supported", label: "SSA-1099", notes: "", matchedFixtureId: null, seededFactIds: [] }];
  await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId: "ssa-original", file: ssa }, { documentId: pensionCopyBDocumentId(digest), file: pension }]);
  const seniorRetiree = await confirmSingleSeniorRetiree(state, { ssaDocumentId: "ssa-original", paperConfirmed: true, homeConfirmed: true, electionFund: false,
    pension: { recipientName: "Jordan A Example", recipientTinLast4: "3333", sourceReference: "Original pension", firstPaymentDate: "2025-01-31", lastPaymentDate: "2025-12-31",
      ownPeriodicEmployerPensionConfirmed: true, noAfterTaxInvestmentOrRolloverConfirmed: true, otherBoxesAndItemsConfirmed: true,
      copyBDelivery: "local-copy-b", copyBSha256: digest, paStatePayerId: "12345678" }, retirement: { recipientSsn: "111-22-3333", medicarePremiums: "2100",
      retirementOnlyConfirmed: true, noOtherItemsConfirmed: true } }, workspace, workspace.id);
  state.federalOrdinaryPaperDraft = { seniorRetiree };
  return { state: saveAndReopen(workspace.id, state), workspace, cacheWorkspaceId: workspace.id,
    template: await blankTemplate("pa-40"), paper: paperPrint, pensionBytes, digest };
}

it("reopens a current saved retiree and returns the PA-40 with the identical payer Copy B", async () => {
  const args = await saved();
  try {
    const packet = await prepareSavedPennsylvaniaRetireeRefundPaper(args);
    expect(packet.refund).toBe("100");
    expect(packet.pensionCopyB).toEqual(args.pensionBytes);
    const [, back] = await printedRows(packet.pa40, [1, 2]);
    for (const line of ["13", "24", "29", "30"] as const) expect(printedAt(back, "100", 420, 557, page2Line[line], page2Line[line] + 17)).toBe(1);
    await deleteCachedWorkspaceDocumentFiles(args.cacheWorkspaceId, [pensionCopyBDocumentId(args.digest)]);
    await expect(prepareSavedPennsylvaniaRetireeRefundPaper(args)).rejects.toThrow(/Copy B/i);
  } finally { await deleteCachedWorkspaceDocumentFiles(args.cacheWorkspaceId); }
});

it("holds replayed dates, missing voluntary evidence, altered districts and itemized use tax", async () => {
  const args = await saved();
  try {
    const mutate = async (edit: (draft: NonNullable<typeof args.state.sectionData["state-return"]>) => void, message: RegExp) => {
      const state = structuredClone(args.state);
      edit(needed(state.sectionData["state-return"]));
      await expect(prepareSavedPennsylvaniaRetireeRefundPaper({ ...args, state })).rejects.toThrow(message);
    };
    await mutate(draft => { needed(draft.paOrdinaryReturnFacts).timing.kind = "filed"; }, /current|expected/i);
    await mutate(draft => { needed(draft.paOrdinaryReturnFacts).timing.date = "2026-04-15"; }, /current|expected/i);
    await mutate(draft => { needed(draft.paOrdinaryReturnFacts).timing.date = "2028-01-01"; }, /current|expected/i);
    await mutate(draft => { needed(draft.paOrdinaryReturnFacts).timing.date = "2026-12-99"; }, /current|expected/i);
    await mutate(draft => { needed(draft.paOrdinaryReturnFacts).timing.asOfDate = "2026-12-02"; }, /current|expected/i);
    await mutate(draft => { needed(draft.paOrdinaryReturnFacts).voluntaryRetireeRefund = undefined; }, /voluntary/i);
    await mutate(draft => { needed(needed(draft.paOrdinaryReturnFacts).voluntaryRetireeRefund).reviewedThrough = "2026-12-02"; }, /voluntary/i);
    await mutate(draft => { needed(needed(draft.paOrdinaryReturnFacts).voluntaryRetireeRefund).noPriorClaimOrReturn = false; }, /voluntary/i);
    await mutate(draft => { needed(draft.paOrdinaryReturnFacts).useTax.status = "itemized"; }, /use tax/i);
    await mutate(draft => { needed(draft.paResidencySources).residency.schoolDistrictCode = "99999"; }, /school district/i);
  } finally { await deleteCachedWorkspaceDocumentFiles(args.cacheWorkspaceId); }
});
