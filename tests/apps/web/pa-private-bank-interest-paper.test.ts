/** Spec: spec/state/pa-ordinary-w2-private-paper.yaml. Expected amounts were hand-derived before product output. */
import { bytesToHex } from "@noble/hashes/utils.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { PDFDocument } from "pdf-lib";
import Decimal from "decimal.js";
import { expect, it } from "vitest";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedFederalBankInterestReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { confirmGuidedPAOrdinaryReturnFacts } from "@/lib/guided-pa-ordinary-return-facts";
import { confirmGuidedPAOrdinaryReturnCompletionSources } from "@/lib/guided-pa-ordinary-return-completion";
import { confirmGuidedPAResidencySources } from "@/lib/guided-pa-residency-facts";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { createWorkspaceRecord, ingestFilesIntoWorkspace } from "@/lib/workspace-storage";
import { prepareUploadableFiles } from "@/lib/uploaded-document-detection";
import { TaxYearInputSchema } from "@/models/inputs.js";
import { QUALIFIED_FILING_SCENARIOS } from "@/pdf/filing-registry.js";
import { completeInterestSource } from "../../guided-interview/complete-facts";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { paMoverNonresidentFixture } from "../../fixtures/pa-ordinary-movers-nonresidents";
import { paOrdinaryReturnFixture } from "../../fixtures/pa-ordinary-return";
import { printedRows } from "../../pdf/printed-page-text";
import { blankTemplate, drawOriginalW2, enterGuidedW2, needed, page1Line, page2Line, paperPrint, printedAt, saveAndReopen, type FictionalW2 } from "./pa-private-paper-sources";

type Shape = "resident" | "mover";
const reading = { street: "418 Fictional Penn St", city: "Reading", state: "PA", zip: "19601" };
const harrisburg = { street: "41 Fictional Market Street", city: "Harrisburg", state: "PA", zip: "17101" };

// Fictional Copy B: Box 1 = Box 3 = Box 5 = Box 16; 6.2% and 1.45% payroll taxes rounded to cents.
const w2s: Record<Shape, FictionalW2> = {
  resident: { employer: "Synthetic Nittany Instruments", ein: "25-0000111", employerAddress: "1 Fictional Research Dr, Reading PA 19601",
    box1: "58936.00", box2: "5200.00", box4: "3654.03", box6: "854.57", state: "PA", stateId: "00000111", box16: "58936.00", box17: "1809.34",
    street: reading.street, cityLine: "Reading PA 19601" },
  mover: { employer: "Synthetic Keystone Employer", ein: "12-3456789", employerAddress: "100 Payroll Ave, Harrisburg PA 17101",
    box1: "24000.00", box2: "1500.00", box4: "1488.00", box6: "348.00", state: "PA", stateId: "00000001", box16: "24000.00", box17: "736.80",
    street: harrisburg.street, cityLine: "Harrisburg PA 17101" },
};

interface Interest { box1: string; credits: Array<{ creditedOn: string; amount: string }> }

async function preparedInterest(shape: Shape, interest: Interest, change: { box3?: string; year?: 2025 | 2026; due: string; federalOnly?: boolean; secondBank?: string }) {
  const year = change.year ?? 2025;
  const state = ordinaryW2Interview(year);
  state.segmentation.stateCode = "PA";
  state.segmentation.incomeTypes.push("investments");
  if (year === 2026) state.sectionData.review = { qof2026Disclosure: false };
  // Above $1,500 Codex's federal step attaches Schedule B (2bd588c4) and needs the year's Part III foreign answers.
  if (new Decimal(interest.box1).gt(1500)) {
    state.sectionData.review = { ...state.sectionData.review, scheduleBPartThreeByYear: { [year]: { hasForeignAccounts: false, hasForeignTrust: false } } };
  }
  const person = needed(state.sectionData["personal-info"]);
  const home = shape === "resident" ? reading : harrisburg;
  Object.assign(person, { addressLine1: home.street, addressLine2: "", city: home.city, state: home.state, zip: home.zip });
  enterGuidedW2(state, 0, w2s[shape]);
  state.sectionData["income-investments"] = { brokerageEntries: [], dividendEntries: [], interestEntries: [{ ...completeInterestSource,
    sourceTaxYear: String(year), payer: "Synthetic Keystone Community Bank", interestIncome: interest.box1, usSavingsBondInterest: change.box3 ?? "0" },
    ...(change.secondBank ? [{ ...completeInterestSource, sourceTaxYear: String(year), payer: "Synthetic Lehigh Savings", interestIncome: change.secondBank, usSavingsBondInterest: "0" }] : [])] };
  if (year === 2025 && !change.federalOnly) {
    const base = TaxYearInputSchema.parse(needed(buildTaxInputFromGuidedData(state)));
    const f = shape === "resident" ? paOrdinaryReturnFixture("resident", 2025) : paMoverNonresidentFixture("inbound");
    const residency = f.input.paResidencySources;
    if (shape === "resident") Object.assign(residency.residency, { schoolDistrictCode: "06700", schoolDistrictName: "Reading" });
    const [wageRow] = residency.wages;
    residency.wages = [{ ...needed(wageRow), payroll: [{ sourceReference: "Fictional payroll register", paidOn: "2025-12-31",
      serviceFrom: shape === "resident" ? "2025-01-01" : "2025-07-21", serviceThrough: "2025-12-31", grossCompensation: w2s[shape].box1,
      paServicesCompensation: w2s[shape].box16, outsidePAServicesCompensation: "0" }] }];
    residency.interest = [{ originalIndex: 0, sourceTaxYear: 2025, sourceReference: "Fictional bank 1099-INT original", sourceFactsConfirmed: true,
      ordinaryPersonalBankInterestConfirmed: true, currentUncorrectedNonvoidOriginalConfirmed: true, allOriginalBoxesKnownConfirmed: true,
      credits: interest.credits.map((credit, index) => ({ ...credit, sourceReference: `Fictional bank statement credit ${index + 1}` })) }];
    f.facts.timing.asOfDate = "2026-04-10";
    f.facts.timing.remainingTaxPayment = { status: "expected_payment", date: "2026-04-15", amountAppliedToTax: change.due, sourceReference: "Fictional planned myPATH payment" };
    const paResidencySources = confirmGuidedPAResidencySources(base, residency);
    const current = { ...base, paResidencySources };
    const paOrdinaryReturnFacts = confirmGuidedPAOrdinaryReturnFacts(current, f.facts, person);
    const t = base.taxpayer.primary;
    const [jurisdiction] = f.sources.otherStateTaxes.jurisdictions;
    const paOrdinaryReturnCompletionSources = confirmGuidedPAOrdinaryReturnCompletionSources(current, {
      ...f.sources, otherStateTaxes: { ...f.sources.otherStateTaxes, status: "none_paid", jurisdictions: shape === "resident" ? [] : [{ ...needed(jurisdiction),
        state: "NY", accountName: `${t.firstName} ${t.lastName}`, accountSsn: t.ssn, completeThroughDate: "2026-04-10", taxPaid: "0", incomeTaxWithheld: "0" }] },
    }, paOrdinaryReturnFacts);
    state.sectionData["state-return"] = { stateEstimatedPayments: [], additionalStateWithholding: "", paResidencySources, paOrdinaryReturnFacts, paOrdinaryReturnCompletionSources };
  }
  const { contents, file } = await drawOriginalW2(w2s[shape], `Fictional-${shape}-interest-2025-W-2.pdf`);
  const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord(`private-pa-interest-${shape}`), await prepareUploadableFiles([file]));
  workspace.returnSummary.targetTaxYear = year;
  const { id: documentId } = needed(workspace.documents[0]);
  await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId, file }]);
  // Codex's federal bank-interest confirmation binds the single 1099-INT (Box 1 only) with the original W-2.
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {
    ...ordinaryW2PaperFacts(year), occupation: "Technician", copyBDelivery: "uploaded-original", copyBDocumentId: documentId,
    ordinaryReturnConfirmed: null, bankInterestReturnConfirmed: true, bankStatementReference: "Fictional Keystone Community Bank 1099-INT",
    noScheduleBTriggersConfirmed: true,
  }, { documentId, sha256: bytesToHex(sha256(contents)) });
  return { workspace, state: saveAndReopen(workspace.id, state), contents, cacheWorkspaceId: workspace.id,
    template: await blankTemplate("pa-40"), scheduleATemplate: await blankTemplate("pa-schedule-a"), observedThrough: "2026-04-10",
    paper: { ...paperPrint, payment: "mypath" as const } };
}

const cases = {
  // PA-40 IN page 14 and Schedule A (PA-40 A 04-25) page 1: ordinary bank interest with no Schedule A Lines 2-15 amounts goes
  // straight to Line 2 with no Schedule A. 1,234.56 -> 1,235; line 9 = 58,936 + 1,235 = 60,171; 60,171 x 3.07% = 1,847.2497 -> 1,847;
  // withholding 1,809.34 -> 1,809; line 26 = 1,847 - 1,809 = 38.
  "resident ordinary bank interest": {
    shape: "resident", interest: { box1: "1234.56", credits: [{ creditedOn: "2025-12-31", amount: "1234.56" }] }, due: "38",
    page1: { "1a": "58936", "1c": "58936", "2": "1235", "9": "60171", "11": "60171" },
    page2: { "12": "1847", "13": "1809", "24": "1809", "25": "0", "26": "38", "28": "38" }, scheduleA: undefined,
  },
  // Reviewer taxpayer 6B: one bank statement of $3,456.78, above the federal $1,500 Schedule B threshold. The 2025 PA
  // Schedule A still has no dollar threshold, so with no Lines 2-15 amounts there is no Schedule A. 3,456.78 -> 3,457;
  // line 9 = 58,936 + 3,457 = 62,393; 62,393 x 3.07% = 1,915.4651 -> 1,915; withholding 1,809; line 26 = 106.
  "resident bank interest above the federal Schedule B threshold": {
    shape: "resident", interest: { box1: "3456.78", credits: [{ creditedOn: "2025-12-31", amount: "3456.78" }] }, due: "106",
    page1: { "1a": "58936", "1c": "58936", "2": "3457", "9": "62393", "11": "62393" },
    page2: { "12": "1915", "13": "1809", "24": "1809", "25": "0", "26": "106", "28": "106" }, scheduleA: undefined,
  },
  // July 15 NY-to-PA mover. $830.40 credited March 31 while domiciled in NY is "interest income earned while a nonresident", a
  // Line 8 reduction ("Non-Residency Period Interest", Schedule A instructions page 2), so Schedule A must be submitted (page 1).
  // Lines from rounded lines: 1 = 1,250.60 -> 1,251; 4 = 1,251; 8 = 830.40 -> 830; 9 = 830; 10 = 1,251 - 830 = 421; 16 = 421.
  // PA-40 line 9 = 24,000 + 421 = 24,421; 24,421 x 3.07% = 749.7247 -> 750; withholding 737; line 26 = 13.
  "part-year mover with interest earned before the move": {
    shape: "mover", interest: { box1: "1250.60", credits: [{ creditedOn: "2025-03-31", amount: "830.40" }, { creditedOn: "2025-09-30", amount: "420.20" }] }, due: "13",
    page1: { "1a": "24000", "1c": "24000", "2": "421", "9": "24421", "11": "24421" },
    page2: { "12": "750", "13": "737", "24": "737", "25": "0", "26": "13", "28": "13" },
    scheduleA: ["1251", "0", "0", "1251", "0", "0", "0", "830", "830", "421", "0", "0", "0", "0", "0", "421"],
  },
} as const;

// Schedule A page 1 amount column (x 461-558): bottom y of Lines 1 through 16.
const scheduleALines = [511, 488, 458, 434, 410, 386, 362, 331, 308, 284, 259, 236, 211, 186, 162, 140];

it.each(Object.keys(cases))("prints the %s on the private PA-40 and attaches Schedule A only when required", async name => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const c = cases[name as keyof typeof cases];
  const prepared = await preparedInterest(c.shape, c.interest, { due: c.due });
  try {
    const packet = await prepareSavedPennsylvaniaW2PaperPacket(prepared);
    expect(packet.lines).toEqual({ ...c.page1, ...c.page2 });
    expect(packet.payment).toEqual({ kind: "mypath", amountDue: c.due });
    expect(packet.wageStatements).toEqual([prepared.contents]);
    const saved = await PDFDocument.load(packet.pa40);
    expect(saved.getPageCount()).toBe(c.scheduleA ? 3 : 2);
    expect(saved.getForm().getFields()).toHaveLength(0);
    const [first, second] = await printedRows(packet.pa40, [1, 2]);
    // PA-40 page 1 Line 2 sits between Lines 1c and 9 in the same amount column.
    for (const [line, value] of Object.entries(c.page1)) {
      const bottom = line === "2" ? 297 : page1Line[line as keyof typeof page1Line];
      expect(printedAt(first, value, 420, 555, bottom, bottom + 20), `line ${line}`).toBe(1);
    }
    for (const [line, value] of Object.entries(c.page2)) {
      const bottom = page2Line[line as keyof typeof page2Line];
      expect(printedAt(second, value, 420, 557, bottom, bottom + 20), `line ${line}`).toBe(1);
    }
    expect(packet.scheduleA).toEqual(c.scheduleA);
    if (c.scheduleA) {
      const [scheduleA] = await printedRows(packet.pa40, [3]);
      c.scheduleA.forEach((value, index) => {
        const bottom = scheduleALines[index] ?? 0;
        expect(printedAt(scheduleA, value, 455, 560, bottom - 2, bottom + 16), `Schedule A line ${index + 1}`).toBe(1);
      });
      const text = scheduleA.map(item => item.str).join(" ");
      expect(text).toContain("NON-RESIDENCY PERIOD INTEREST");
      expect(text).toContain("EXAMPLE, JORDAN A");
      expect(text).toContain("111223333");
      expect(text).not.toMatch(/REVIEW|NOT FOR FILING/u);
    }
    expect(Object.keys(QUALIFIED_FILING_SCENARIOS)).toHaveLength(0);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
}, 30_000);

it("holds a required Schedule A when the official Schedule A template is missing", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const c = cases["part-year mover with interest earned before the move"];
  const prepared = await preparedInterest(c.shape, c.interest, { due: c.due });
  try {
    const { scheduleATemplate: _missing, ...withoutTemplate } = prepared;
    await expect(prepareSavedPennsylvaniaW2PaperPacket(withoutTemplate)).rejects.toThrow(/official 2025 PA Schedule A/);
    await expect(prepareSavedPennsylvaniaW2PaperPacket({ ...prepared, scheduleATemplate: prepared.template })).rejects.toThrow(/Schedule A template revision/);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
}, 30_000);

// U.S. Treasury interest (Box 3) is the case that would put an amount on Schedule A Line 7. Both the PA ordinary interest
// method and the identified federal bank-interest step admit only Box 1, so this return stops at each.
it("holds U.S. Treasury interest at the PA interest method and the identified federal bank-interest step", async () => {
  const interest = { box1: "1234.56", credits: [{ creditedOn: "2025-12-31", amount: "1234.56" }] };
  await expect(preparedInterest("resident", interest, { box3: "512.34", due: "38" })).rejects.toThrow(/nonordinary interest boxes require their actual PA class\/basis method/);
  await expect(preparedInterest("resident", interest, { box3: "512.34", due: "38", federalOnly: true })).rejects.toThrow(/interest only in Box 1/);
});

// The 2026 PA-40 is unpublished, so the confirmed 2026 federal wage and interest interview prints nothing.
it("keeps the 2026 wage and bank interest Pennsylvania return unprinted", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedInterest("resident", { box1: "1234.56", credits: [] }, { year: 2026, due: "38" });
  try {
    expect(prepareGuidedFederalBankInterestReturn(prepared.state)?.paper.taxYear).toBe(2026);
    await expect(prepareSavedPennsylvaniaW2PaperPacket(prepared)).rejects.toThrow(/Confirm the 2025 taxpayer, original W-2 and Pennsylvania return/);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

it("serves the official 2025 Schedule A blank to the private paper panel and no 2026 Schedule A", async () => {
  const { rehearsalBlankFile } = await import("@/lib/private-paper-rehearsal");
  expect(rehearsalBlankFile("2025", "pa-schedule-a")).toEqual(["2025", "pa-schedule-a.pdf"]);
  expect(rehearsalBlankFile("2026", "pa-schedule-a")).toBeNull();
});

// Codex's federal bank-interest step still binds exactly one bank statement, so two statements hold there.
it("holds two bank statements at the identified federal bank-interest step", async () => {
  await expect(preparedInterest("resident", { box1: "1234.56", credits: [{ creditedOn: "2025-12-31", amount: "1234.56" }] },
    { due: "38", federalOnly: true, secondBank: "200.00" })).rejects.toThrow("Confirm one current domestic bank statement with interest only in Box 1 and no additional Schedule B triggers.");
});

