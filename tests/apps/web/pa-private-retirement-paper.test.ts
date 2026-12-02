/** Spec: spec/state/pa-ordinary-w2-private-paper.yaml#resident-retirement-statements */
import { afterEach, expect, it, vi } from "vitest";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { PDFDocument } from "pdf-lib";
import { TaxYearInputSchema } from "@/models/inputs";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { confirmGuidedFederalOrdinaryPaperDraft } from "@/lib/guided-federal-ordinary-paper-sources";
import { confirmGuidedPAResidencySources } from "@/lib/guided-pa-residency-facts";
import { confirmGuidedPAOrdinaryReturnFacts } from "@/lib/guided-pa-ordinary-return-facts";
import { confirmGuidedPAOrdinaryReturnCompletionSources } from "@/lib/guided-pa-ordinary-return-completion";
import { createWorkspaceRecord, ingestFilesIntoWorkspace } from "@/lib/workspace-storage";
import { prepareUploadableFiles } from "@/lib/uploaded-document-detection";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { prepareSavedPennsylvaniaW2PaperPacket } from "@/lib/saved-pennsylvania-w2-paper-packet";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { completeRetirementSource, completeSocialSecuritySource, completeSocialSecurityTreatment } from "../../guided-interview/complete-facts";
import { paOrdinaryReturnFixture } from "../../fixtures/pa-ordinary-return";
import { confirmPAResidentPension, paPensionQuestions, startPAResidentPension } from "@/lib/guided-pa-resident-pension";
import { printedRows } from "../../pdf/printed-page-text";
import { blankTemplate, drawOriginalW2, enterGuidedW2, needed, page1Line, page2Line, paperPrint, printedAt, saveAndReopen } from "./pa-private-paper-sources";

import { enablePdfCanvas, payerCopy } from "../../fixtures/retirement-copy-b/payer-copy";
afterEach(() => vi.unstubAllGlobals());

const job = { employer: "Fictional Keystone Books", ein: "25-0000111", employerAddress: "1 Fictional Lane, Harrisburg PA 17101",
  box1: "35000.00", box2: "2000.00", box4: "2170.00", box6: "507.50", state: "PA", stateId: "00000111", box16: "35000.00",
  box17: "1074.50", street: "41 Fictional Market Street", cityLine: "Harrisburg PA 17101" };

async function retiree(kind: "pension" | "Social Security benefit", options: { localPension?: boolean; currentDate?: boolean } = {}) {
  const state = ordinaryW2Interview(2025), person = needed(state.sectionData["personal-info"]);
  state.segmentation.stateCode = "PA";
  Object.assign(person, { dateOfBirth: "1962-01-14", addressLine1: job.street, addressLine2: "", city: "Harrisburg", state: "PA", zip: "17101" });
  enterGuidedW2(state, 0, job);
  const pension = kind === "pension";
  state.segmentation.incomeTypes.push(pension ? "retirement" : "social-security");
  if (pension) state.sectionData["income-retirement"] = { entries: [{ ...completeRetirementSource, payer: "Example Retirement Plan",
    payerTin: "12-3456789", accountReference: "Test-4490", grossDistribution: "10000", taxableAmount: "10000", federalWithheld: "1000" }] };
  else state.sectionData["income-social-security"] = { ...completeSocialSecurityTreatment, netBenefits: "", federalWithheld: "",
    entries: [{ ...completeSocialSecuritySource, recipient: "Jordan A Example", benefitsPaid: "20000", netBenefits: "20000", federalWithheld: "500" }] };
  const base = TaxYearInputSchema.parse(needed(buildTaxInputFromGuidedData(state)));
  const f = paOrdinaryReturnFixture("resident"), r = f.input.paResidencySources;
  r.interest = [];
  Object.assign(r.residency, { schoolDistrictCode: "22275", schoolDistrictName: "Harrisburg City" });
  r.wages[0].payroll = [{ sourceReference: "Checked yearly PA payroll record", paidOn: "2025-12-31",
    serviceFrom: "2025-01-01", serviceThrough: "2025-12-31", grossCompensation: job.box1, paServicesCompensation: job.box16, outsidePAServicesCompensation: "0" }];
  if (pension) {
    const sources = startPAResidentPension(base), [row] = sources.statements;
    row.sourceReference = "2025 Example Retirement Plan 1099-R, account Test-4490";
    Object.assign(row.qualification, { planType: "employer_401a_defined_benefit", normalRetirementAge: 62,
      planSource: { sourceReference: "Written retirement plan" }, administrator: { sourceReference: "Administrator contribution record" },
      formerEmployer: { name: "Fictional Former Tooling", ein: "31-0000002", sourceReference: "Retirement letter" },
      actualRetirementDate: "2024-12-15", distributionDate: "2025-01-31", paEmployeeContributions: "0", priorRecoveredContributions: "0" });
    for (const question of paPensionQuestions) for (const key of question.keys) row.qualification[key] = true;
    r.retirementSources = confirmPAResidentPension(base, sources);
  } else r.socialSecurityRetirement = { ownCurrentYearRetirementBenefitConfirmed: true };
  const paResidencySources = confirmGuidedPAResidencySources(base, r);
  const current = { ...base, paResidencySources };
  f.facts.timing.asOfDate = "2026-04-10";
  if (options.currentDate) Object.assign(f.facts.timing, { date: "2026-12-02", asOfDate: "2026-12-02" });
  const paOrdinaryReturnFacts = confirmGuidedPAOrdinaryReturnFacts(current, f.facts, person);
  const paOrdinaryReturnCompletionSources = confirmGuidedPAOrdinaryReturnCompletionSources(current, {
    ...f.sources, otherStateTaxes: { ...f.sources.otherStateTaxes, status: "none_paid", jurisdictions: [] },
  }, paOrdinaryReturnFacts);
  state.sectionData["state-return"] = { stateEstimatedPayments: [], additionalStateWithholding: "", paResidencySources, paOrdinaryReturnFacts, paOrdinaryReturnCompletionSources };
  const { file, contents } = await drawOriginalW2(job, "2025-Fictional-Books-W-2.pdf");
  const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord("pa-retirement-" + kind), await prepareUploadableFiles([file]));
  workspace.returnSummary.targetTaxYear = 2025;
  const documentId = needed(workspace.documents[0]).id;
  await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId, file }]);
  const pensionFile = options.localPension ? await payerCopy(2025, false) : undefined;
  const pensionBytes = pensionFile ? new Uint8Array(await pensionFile.arrayBuffer()) : undefined;
  const pensionDigest = pensionBytes && bytesToHex(sha256(pensionBytes));
  if (pensionFile) await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId: "pension-copy-b:" + pensionDigest, file: pensionFile }]);
  const draft = { ...ordinaryW2PaperFacts(2025), ordinaryReturnConfirmed: null, occupation: "Clerk", copyBDelivery: "uploaded-original" as const, copyBDocumentId: documentId,
    ...(pension ? { pension: { recipientName: "Jordan A Example", recipientTinLast4: "3333", sourceReference: "Example Retirement Plan annual statement",
      firstPaymentDate: "2025-01-31", lastPaymentDate: "2025-12-31", ownPeriodicEmployerPensionConfirmed: true, noAfterTaxInvestmentOrRolloverConfirmed: true,
      otherBoxesAndItemsConfirmed: true, ...(pensionDigest ? { copyBDelivery: "local-copy-b" as const, copyBSha256: pensionDigest } : { copyBDelivery: "separate-paper" as const }) } } : { socialSecurity: {
      retirementOnlyConfirmed: true, recipientSsn: "111-22-3333", medicarePremiums: "0", noOtherItemsConfirmed: true } }) };
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft, { documentId, sha256: bytesToHex(sha256(contents)) });
  return { state: saveAndReopen(workspace.id, state), contents, pensionBytes, workspace, cacheWorkspaceId: workspace.id, observedThrough: f.facts.timing.asOfDate,
    paper: { ...paperPrint, payment: options.currentDate ? "mypath" as const : "none" as const }, template: await blankTemplate("pa-40") };
}

it.each(["pension", "Social Security benefit"] as const)("prints the reopened resident with one %s", async kind => {
  const saved = await retiree(kind);
  try {
    const packet = await prepareSavedPennsylvaniaW2PaperPacket(saved);
    expect((await PDFDocument.load(packet.pa40)).getPageCount()).toBe(2);
    const [front, back] = await printedRows(packet.pa40, [1, 2]);
    for (const y of Object.values(page1Line)) expect(printedAt(front, "35000", 420, 557, y, y + 17)).toBe(1);
    for (const line of ["12", "13", "24"] as const) expect(printedAt(back, "1075", 420, 557, page2Line[line], page2Line[line] + 17)).toBe(1);
    for (const line of ["28", "29"] as const) expect(printedAt(back, "0", 420, 557, page2Line[line], page2Line[line] + 17)).toBe(1);
    expect(front.some(item => item.str === "EXAMPLE")).toBe(true);
    expect(packet.wageStatements).toEqual([saved.contents]);
    expect(packet.pensionPhotocopies).toEqual(kind === "pension" ? ["Example Retirement Plan"] : []);
  } finally { await deleteCachedWorkspaceDocumentFiles(saved.cacheWorkspaceId); }
});

it("holds changed retirement amounts and recipient records after reopening", async () => {
  const saved = await retiree("Social Security benefit");
  try {
    const benefit = needed(saved.state.sectionData["income-social-security"]?.entries?.[0]);
    benefit.federalWithheld = "501";
    await expect(prepareSavedPennsylvaniaW2PaperPacket(saved)).rejects.toThrow();
    benefit.federalWithheld = "500";
    const pa = needed(saved.state.sectionData["state-return"]?.paResidencySources);
    const statement = needed(pa.socialSecurityRetirement);
    statement.ownCurrentYearRetirementBenefitConfirmed = null;
    await expect(prepareSavedPennsylvaniaW2PaperPacket(saved)).rejects.toThrow(/Social Security/);
    statement.ownCurrentYearRetirementBenefitConfirmed = true;
    needed(statement.original).recipient = "Other Recipient";
    await expect(prepareSavedPennsylvaniaW2PaperPacket(saved)).rejects.toThrow(/Social Security/);
  } finally { await deleteCachedWorkspaceDocumentFiles(saved.cacheWorkspaceId); }
});

it("holds a pension with an unconfirmed plan qualification after reopening", async () => {
  const saved = await retiree("pension");
  try {
    const plan = needed(saved.state.sectionData["state-return"]?.paResidencySources?.retirementSources).statements[0].qualification;
    plan.retirementAgeAndServiceConditionsMetConfirmed = null;
    await expect(prepareSavedPennsylvaniaW2PaperPacket(saved)).rejects.toThrow(/retirement qualification/);
  } finally { await deleteCachedWorkspaceDocumentFiles(saved.cacheWorkspaceId); }
});

it("reopens both original statements and prints the current late balance", async () => {
  const saved = await retiree("pension", { localPension: true, currentDate: true });
  try {
    enablePdfCanvas();
    const packet = await prepareSavedPennsylvaniaW2PaperPacket(saved);
    expect(packet.pensionCopyB).toEqual(saved.pensionBytes);
    expect(packet.wageStatements).toEqual([saved.contents]);
    const [back] = await printedRows(packet.pa40, [2]);
    expect(printedAt(back, "5", 420, 557, page2Line["28"], page2Line["28"] + 17)).toBe(1);
    expect(packet.payment.amountDue).toBe("5");
    const evidence = needed(saved.state.federalOrdinaryPaperDraft?.pension);
    await deleteCachedWorkspaceDocumentFiles(saved.cacheWorkspaceId, ["pension-copy-b:" + evidence.copyBSha256]);
    await expect(prepareSavedPennsylvaniaW2PaperPacket(saved)).rejects.toThrow(/payer Copy B/);
  } finally { await deleteCachedWorkspaceDocumentFiles(saved.cacheWorkspaceId); }
});
