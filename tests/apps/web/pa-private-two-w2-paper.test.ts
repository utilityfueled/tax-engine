/** Spec: spec/state/pa-ordinary-w2-private-paper.yaml. Expected amounts were hand-derived before product output. */
import { bytesToHex } from "@noble/hashes/utils.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { randomUUID } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { expect, it } from "vitest";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import type { GuidedFlowState } from "@/lib/guided-interview-flow";
import { confirmGuidedPAOrdinaryReturnFacts } from "@/lib/guided-pa-ordinary-return-facts";
import { confirmGuidedPAOrdinaryReturnCompletionSources } from "@/lib/guided-pa-ordinary-return-completion";
import { confirmGuidedPAResidencySources } from "@/lib/guided-pa-residency-facts";
import { confirmTwoEmployerPaperDraft, inspectTwoEmployerOriginal, prepareGuidedTwoEmployerPaperReturn } from "@/lib/guided-two-employer-paper";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { createWorkspaceRecord, ingestFilesIntoWorkspace } from "@/lib/workspace-storage";
import { prepareUploadableFiles } from "@/lib/uploaded-document-detection";
import { TaxYearInputSchema } from "@/models/inputs.js";
import { QUALIFIED_FILING_SCENARIOS } from "@/pdf/filing-registry.js";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { paMoverNonresidentFixture } from "../../fixtures/pa-ordinary-movers-nonresidents";
import { paOrdinaryReturnFixture } from "../../fixtures/pa-ordinary-return";
import { completeInterestSource } from "../../guided-interview/complete-facts";
import { printed1040Amount, printedRows } from "../../pdf/printed-page-text";
import { blankTemplate, drawOriginalW2, enterGuidedW2, needed, page1Line, page2Line, paperPrint, printedAt, saveAndReopen, atOneInstant, withUnfinishedLocalEITDraft, type FictionalW2 } from "./pa-private-paper-sources";

type Shape = "resident" | "mover" | "commuter";

const scranton = { street: "1820 Fictional Washington Ave", city: "Scranton", state: "PA", zip: "18509" };
const harrisburg = { street: "41 Fictional Market Street", city: "Harrisburg", state: "PA", zip: "17101" };
const binghamton = { street: "9 Fictional Court", city: "Binghamton", state: "NY", zip: "13901" };
const home = { resident: scranton, mover: harrisburg, commuter: binghamton } as const;

const employer = (name: string, ein: string, address: string, a: Omit<FictionalW2, "employer" | "ein" | "employerAddress" | "street" | "cityLine">, shape: Shape): FictionalW2 => ({
  employer: name, ein, employerAddress: address, street: home[shape].street, cityLine: `${home[shape].city} ${home[shape].state} ${home[shape].zip}`, ...a,
});

// Fictional Copy B boxes. Box 1 = Box 3 = Box 5 = Box 16 for every PA row, so no W-2 RW applies.
// Social security tax is 6.2% and Medicare 1.45% of Box 1, rounded to cents.
const w2s: Record<Shape, [FictionalW2, FictionalW2]> = {
  resident: [
    employer("Synthetic Lackawanna Logistics", "24-0000105", "200 Fictional Depot Rd, Scranton PA 18503",
      { box1: "48988.50", box2: "4100.00", box4: "3037.29", box6: "710.33", state: "PA", stateId: "00000105", box16: "48988.50", box17: "1503.40" }, "resident"),
    employer("Synthetic Steamtown Roasters", "24-0000106", "12 Fictional Lackawanna Ave, Scranton PA 18503",
      { box1: "8431.70", box2: "300.00", box4: "522.77", box6: "122.26", state: "PA", stateId: "00000106", box16: "8431.70", box17: "258.40" }, "resident"),
  ],
  mover: [
    employer("Synthetic Keystone Employer", "12-3456789", "100 Payroll Ave, Harrisburg PA 17101",
      { box1: "24000.00", box2: "1500.00", box4: "1488.00", box6: "348.00", state: "PA", stateId: "00000001", box16: "24000.00", box17: "736.80" }, "mover"),
    employer("Synthetic Hudson Analytics", "13-0000101", "250 Fictional W 34th St, New York NY 10119",
      { box1: "15000.00", box2: "900.00", box4: "930.00", box6: "217.50", state: "NY", stateId: "13000010", box16: "15000.00", box17: "0.00" }, "mover"),
  ],
  commuter: [
    employer("Synthetic Keystone Employer", "12-3456789", "100 Payroll Ave, Harrisburg PA 17101",
      { box1: "52000.40", box2: "5000.00", box4: "3224.02", box6: "754.01", state: "PA", stateId: "00000001", box16: "52000.40", box17: "1596.40" }, "commuter"),
    employer("Synthetic Susquehanna Depot", "23-0000202", "7 Fictional Front St, Harrisburg PA 17101",
      { box1: "7250.40", box2: "400.00", box4: "449.52", box6: "105.13", state: "PA", stateId: "00000202", box16: "7250.40", box17: "222.30" }, "commuter"),
  ],
};

interface Payroll { paidOn: string; serviceFrom: string; serviceThrough: string; pa: string; outside: string }
interface BankPosting { creditedOn: string; amount: string; sourceReference: string }
const payroll: Record<Shape, [Payroll, Payroll]> = {
  resident: [
    { paidOn: "2025-12-31", serviceFrom: "2025-01-01", serviceThrough: "2025-12-31", pa: "48988.50", outside: "0" },
    { paidOn: "2025-12-27", serviceFrom: "2025-03-01", serviceThrough: "2025-12-27", pa: "8431.70", outside: "0" },
  ],
  // NY job ended July 11, before the July 15 move into Harrisburg; the PA job started July 21.
  mover: [
    { paidOn: "2025-12-31", serviceFrom: "2025-07-21", serviceThrough: "2025-12-31", pa: "24000.00", outside: "0" },
    { paidOn: "2025-07-11", serviceFrom: "2025-01-01", serviceThrough: "2025-07-11", pa: "0", outside: "15000.00" },
  ],
  commuter: [
    { paidOn: "2025-12-31", serviceFrom: "2025-01-01", serviceThrough: "2025-12-31", pa: "52000.40", outside: "0" },
    { paidOn: "2025-09-30", serviceFrom: "2025-06-01", serviceThrough: "2025-09-30", pa: "7250.40", outside: "0" },
  ],
};

function paFacts(shape: Shape, year: 2025) {
  if (shape === "resident") {
    const f = paOrdinaryReturnFixture("resident", year);
    f.input.form1099Int = [];
    f.input.paResidencySources.interest = [];
    Object.assign(f.input.paResidencySources.residency, { schoolDistrictCode: "35740", schoolDistrictName: "Scranton City" });
    return f;
  }
  return paMoverNonresidentFixture(shape === "mover" ? "inbound" : "nonresident-ny", year);
}

function confirmPennsylvania(state: GuidedFlowState, shape: Shape, first: FictionalW2, second: FictionalW2, remaining?: string, rows = payroll[shape],
  account?: { taxPaid: string; withheld: string }, interest?: string, asOfDate?: string, postings?: BankPosting[]) {
  const person = needed(state.sectionData["personal-info"]);
  const base = TaxYearInputSchema.parse(needed(buildTaxInputFromGuidedData(state)));
  const { input: fixture, facts, sources } = paFacts(shape, 2025);
  facts.timing.asOfDate = "2026-04-10";
  if (asOfDate) Object.assign(facts.timing, { date: asOfDate, asOfDate });
  if (remaining) facts.timing.remainingTaxPayment = { status: "expected_payment", date: "2026-04-15", amountAppliedToTax: remaining, sourceReference: "Fictional planned payment" };
  const [row] = fixture.paResidencySources.wages;
  fixture.paResidencySources.wages = rows.map((p, originalIndex) => ({ ...needed(row), originalIndex,
    sourceReference: `Fictional W-2 ${originalIndex + 1} original`, payroll: [{ sourceReference: `Fictional payroll register ${originalIndex + 1}`,
      paidOn: p.paidOn, serviceFrom: p.serviceFrom, serviceThrough: p.serviceThrough, grossCompensation: originalIndex ? second.box1 : first.box1,
      paServicesCompensation: p.pa, outsidePAServicesCompensation: p.outside }] }));
  if (interest) fixture.paResidencySources.interest = [{ originalIndex: 0, sourceTaxYear: 2025, sourceReference: "Savings statement", sourceFactsConfirmed: true,
    ordinaryPersonalBankInterestConfirmed: true, currentUncorrectedNonvoidOriginalConfirmed: true, allOriginalBoxesKnownConfirmed: true,
    credits: postings ?? [{ creditedOn: "2025-12-31", amount: interest, sourceReference: "December savings credit" }] }];
  const paResidencySources = confirmGuidedPAResidencySources(base, fixture.paResidencySources);
  const current = { ...base, paResidencySources };
  const paOrdinaryReturnFacts = confirmGuidedPAOrdinaryReturnFacts(current, facts, person);
  const t = base.taxpayer.primary;
  const [jurisdiction] = sources.otherStateTaxes.jurisdictions;
  const paid = shape === "commuter" ? "2510" : account?.taxPaid;
  const paOrdinaryReturnCompletionSources = confirmGuidedPAOrdinaryReturnCompletionSources(current, {
    ...sources, otherStateTaxes: { ...sources.otherStateTaxes, status: paid ? "actual_payments" : "none_paid",
      jurisdictions: shape === "resident" ? [] : [{ ...needed(jurisdiction), state: "NY", accountName: `${t.firstName} ${t.lastName}`, accountSsn: t.ssn,
        completeThroughDate: "2026-04-10", taxPaid: paid ?? "0", incomeTaxWithheld: account?.withheld ?? "0" }] },
  }, paOrdinaryReturnFacts);
  state.sectionData["state-return"] = { stateEstimatedPayments: [], additionalStateWithholding: "", paResidencySources, paOrdinaryReturnFacts, paOrdinaryReturnCompletionSources };
}

async function preparedTwoW2(shape: Shape, change: { secondW2?: Partial<FictionalW2>; year?: 2025 | 2026; remaining?: string; reversed?: boolean;
  account?: { taxPaid: string; withheld: string }; secondPayroll?: Payroll; interest?: string; asOfDate?: string; postings?: BankPosting[] } = {}) {
  const year = change.year ?? 2025;
  // `reversed` enters the second employer's original and payroll first; nothing else changes.
  const [pairFirst, pairSecond] = w2s[shape];
  const changed = { ...pairSecond, ...change.secondW2 };
  const [first, second] = change.reversed ? [changed, pairFirst] : [pairFirst, changed];
  const pair: [Payroll, Payroll] = [payroll[shape][0], change.secondPayroll ?? payroll[shape][1]];
  const rows: [Payroll, Payroll] = change.reversed ? [pair[1], pair[0]] : pair;
  const state = ordinaryW2Interview(year);
  state.segmentation.stateCode = "PA";
  const person = needed(state.sectionData["personal-info"]);
  Object.assign(person, { addressLine1: home[shape].street, addressLine2: "", city: home[shape].city, state: home[shape].state, zip: home[shape].zip });
  enterGuidedW2(state, 0, first);
  enterGuidedW2(state, 1, second);
  if (change.interest) {
    state.segmentation.incomeTypes.push("investments");
    state.sectionData["income-investments"] = { brokerageEntries: [], dividendEntries: [],
      interestEntries: [{ ...completeInterestSource, sourceTaxYear: String(year), interestIncome: change.interest }] };
    state.sectionData.review = { scheduleBPartThreeByYear: { [year]: { hasForeignAccounts: false, hasForeignTrust: false } } };
  }
  // The 2026 PA-40 is unpublished; the 2026 case keeps only the confirmed federal two-employer interview.
  if (year === 2025) confirmPennsylvania(state, shape, first, second, change.remaining, rows, change.account, change.interest, change.asOfDate, change.postings);
  // Both original Copy Bs go through the federal two-employer Copy B confirmation.
  const originals = await Promise.all([first, second].map((w, i) => drawOriginalW2(w, `Fictional-${shape}-${i + 1}-2025-W-2.pdf`)));
  const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord(`private-pa-two-${shape}-${randomUUID()}`), await prepareUploadableFiles(originals.map(o => o.file)));
  workspace.returnSummary.targetTaxYear = year;
  const ids = workspace.documents.map(document => document.id);
  await cacheWorkspaceDocumentFiles(workspace.id, originals.map((o, i) => ({ documentId: needed(ids[i]), file: o.file })));
  const facts1040 = ordinaryW2PaperFacts(year);
  const pick = (i: 0 | 1) => ({ copyBDelivery: "uploaded-original" as const, copyBDocumentId: needed(ids[i]), sourceReference: `Fictional Copy B ${i + 1}`,
    employeeFirstName: facts1040.employeeFirstName, employeeMiddleInitial: facts1040.employeeMiddleInitial, employeeLastName: facts1040.employeeLastName,
    employeeSsn: facts1040.employeeSsn, copyBConfirmed: true });
  const firstCopy = year === 2025 ? await inspectTwoEmployerOriginal(state, workspace, workspace.id, pick(0), 0) : { ...pick(0), attachment: { documentId: needed(ids[0]), sha256: bytesToHex(sha256(originals[0].contents)) } };
  const secondCopy = year === 2025 ? await inspectTwoEmployerOriginal(state, workspace, workspace.id, pick(1), 1) : { ...pick(1), attachment: { documentId: needed(ids[1]), sha256: bytesToHex(sha256(originals[1].contents)) } };
  state.federalOrdinaryPaperDraft = confirmTwoEmployerPaperDraft(state, { ...facts1040, ...firstCopy, occupation: "Office clerk", secondW2: secondCopy, twoEmployersConfirmed: true,
    ...(change.interest ? { bankInterestReturnConfirmed: true, noScheduleBTriggersConfirmed: true, bankStatementReference: "Savings statement" } : {}) });
  return { workspace, firstState: state, state: saveAndReopen(workspace.id, state), originals: originals.map(o => o.contents), cacheWorkspaceId: workspace.id,
    template: await blankTemplate("pa-40"), observedThrough: "2026-04-10", paper: { ...paperPrint, payment: "none" as const } };
}

const expected: Record<Shape, { lines: Record<string, string>; comp: string; statement: string[] }> = {
  // 48,988.50 + 8,431.70 = 57,420.20 -> 57,420 (rounding each W-2 first would give 48,989 + 8,432 = 57,421).
  // 57,420 x 3.07% = 1,762.794 -> 1,763. Withholding 1,503.40 + 258.40 = 1,761.80 -> 1,762 (each first: 1,503 + 258 = 1,761).
  // Line 26 = 1,763 - 1,762 = 1; line 28 = 1, which needs no payment (PA-40 IN page 24).
  resident: { comp: "57420", lines: { "12": "1763", "13": "1762", "24": "1762", "25": "0", "26": "1", "28": "1" },
    statement: ["SYNTHETIC LACKAWANNA LOGISTICS", "24-0000105", "48,988.50", "SYNTHETIC STEAMTOWN ROASTERS", "24-0000106", "8,431.70", "57,420.20", "57,420"] },
  // Only the PA job counts: the $15,000.00 NY W-2 paid for NY work while domiciled in NY before the July 15 move (PA-40 IN page 42).
  // 24,000 x 3.07% = 736.80 -> 737; withholding 736.80 -> 737.
  mover: { comp: "24000", lines: { "12": "737", "13": "737", "24": "737", "25": "0", "28": "0", "29": "0" },
    statement: ["SYNTHETIC KEYSTONE EMPLOYER", "24,000.00", "SYNTHETIC HUDSON ANALYTICS", "13-0000101", "15,000.00", "NOT PA COMPENSATION", "24,000"] },
  // 52,000.40 + 7,250.40 = 59,250.80 -> 59,251 (each first: 52,000 + 7,250 = 59,250).
  // 59,251 x 3.07% = 1,819.0057 -> 1,819. Withholding 1,596.40 + 222.30 = 1,818.70 -> 1,819 (each first: 1,596 + 222 = 1,818).
  commuter: { comp: "59251", lines: { "12": "1819", "13": "1819", "24": "1819", "25": "0", "28": "0", "29": "0" },
    statement: ["SYNTHETIC KEYSTONE EMPLOYER", "52,000.40", "SYNTHETIC SUSQUEHANNA DEPOT", "23-0000202", "7,250.40", "59,250.80", "59,251"] },
};

it.each(["resident", "mover", "commuter"] as const)("prints the %s two W-2 PA-40 with once-rounded totals, the compensation statement and both originals", async shape => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const want = expected[shape];
  const prepared = await preparedTwoW2(shape, shape === "resident" ? { remaining: "1" } : {});
  try {
    const packet = await prepareSavedPennsylvaniaW2PaperPacket(prepared);
    expect(packet.lines).toEqual({ "1a": want.comp, "1c": want.comp, "9": want.comp, "11": want.comp, ...want.lines });
    expect(packet.wageStatements).toEqual(prepared.originals);
    expect(packet.payment).toEqual({ kind: "none", amountDue: want.lines["28"] });
    const saved = await PDFDocument.load(packet.pa40);
    expect(saved.getPageCount()).toBe(3);
    expect(saved.getForm().getFields()).toHaveLength(0);
    const [first, second, statement] = await printedRows(packet.pa40, [1, 2, 3]);
    for (const bottom of Object.values(page1Line)) expect(printedAt(first, want.comp, 420, 555, bottom, bottom + 20)).toBe(1);
    for (const [line, value] of Object.entries(want.lines)) {
      const bottom = page2Line[line as keyof typeof page2Line];
      expect(printedAt(second, value, 420, 557, bottom, bottom + 20), `line ${line}`).toBe(1);
    }
    const text = statement.map(item => item.str).join(" ");
    for (const value of want.statement) expect(text).toContain(value);
    expect(text).toContain("EXAMPLE, JORDAN A");
    expect(text).toContain("111-22-3333");
    expect(Object.keys(QUALIFIED_FILING_SCENARIOS)).toHaveLength(0);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

// Spec: state/pa-ordinary-w2-private-paper.yaml#paper-ignores-local-eit-draft. An unfinished local EIT draft leaves the packet unchanged.
// Independent reviewer D3: the Scranton resident (1a 57420, 12 1763, 13 1762) with an unfinished local draft.
it("prints the identical resident two W-2 packet with an unfinished local EIT draft", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedTwoW2("resident", { remaining: "1" });
  try {
    const [none, unfinished] = await atOneInstant(async () => [await prepareSavedPennsylvaniaW2PaperPacket(prepared),
      await prepareSavedPennsylvaniaW2PaperPacket(withUnfinishedLocalEITDraft(prepared))]);
    expect(none.lines).toMatchObject({ "1a": "57420", "12": "1763", "13": "1762" });
    expect(unfinished).toEqual(none);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

// A resident's out-of-state W-2 is still PA compensation and needs the W-2 RW and a resident credit
// (PA-40 IN page 10, items 7 and 9), which this paper path does not prepare.
it("holds a full-year resident whose second W-2 has only a New York row", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedTwoW2("resident", { remaining: "1", secondW2: { state: "NY", stateId: "13000010" } });
  try {
    await expect(prepareSavedPennsylvaniaW2PaperPacket(prepared)).rejects.toThrow(/out-of-state W-2/);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

// New York tax on the pre-move W-2: without the settled NY account the return cannot tell credit from carried history.
it("holds a mover whose pre-move New York W-2 shows New York withholding without the New York account", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedTwoW2("mover", { secondW2: { box17: "650.00" } });
  try {
    await expect(prepareSavedPennsylvaniaW2PaperPacket(prepared)).rejects.toThrow(/other-state withholding requires its source-qualified credit/);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

// Codex's PR #14 case: the $15,000 NY job (January 1 to July 11, $650 NY withheld) ended before the July 15 move, and the
// settled NY account shows $650 withheld and $650 paid. PA taxes neither the wages nor the withholding, and no Schedule G-L
// credit applies (G-L 03-24 page 3), so the papers equal the no-withholding mover in either entry order: 1a 24000, 12/13 737.
it.each([false, true])("prints the mover with pre-move New York withholding and its settled account (NY entered first: %s)", async reversed => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedTwoW2("mover", { secondW2: { box17: "650.00" }, account: { taxPaid: "650", withheld: "650.00" }, reversed });
  try {
    const packet = await prepareSavedPennsylvaniaW2PaperPacket(prepared);
    expect(packet.lines).toEqual({ "1a": "24000", "1c": "24000", "9": "24000", "11": "24000", ...expected.mover.lines });
    const [, , statement] = await printedRows(packet.pa40, [1, 2, 3]);
    const text = statement.map(item => item.str).join(" ");
    for (const value of expected.mover.statement) expect(text).toContain(value);
    expect(packet.wageStatements).toHaveLength(2);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

it("holds two W-2s when one needs the W-2 Reconciliation Worksheet", async () => {
  const { preparePennsylvaniaW2PaperPacket } = await import("@/pdf/ordinary-w2-paper-pa40.js");
  const { buildGuidedStateOriginals } = await import("@/lib/guided-state-engine-inputs");
  const prepared = await preparedTwoW2("commuter");
  try {
    const input = buildGuidedStateOriginals(TaxYearInputSchema.parse(needed(buildTaxInputFromGuidedData(prepared.state))), prepared.state);
    Object.assign(needed(input.w2s[1]), { wages: "9250.40", medicareWages: "9250.40", socialSecurityWages: "9250.40" });
    const original = (w: FictionalW2) => ({ firstNameAndInitial: "Jordan A", lastName: "Example", suffix: "", employeeSsn: "111223333", employerEin: w.ein.replace("-", ""),
      employerStateId: w.stateId, wages: w.box1, federalWithholding: w.box2, stateWages: w.box16, stateWithholding: w.box17 });
    const [a, b] = w2s.commuter;
    await expect(preparePennsylvaniaW2PaperPacket({ input, paper: prepared.paper, occupation: "Office clerk", observedThrough: "2026-04-10",
      original: original(a), template: prepared.template, wageStatement: needed(prepared.originals[0]), wageStatementSha256: bytesToHex(sha256(needed(prepared.originals[0]))),
      secondW2: { original: { ...original(b), wages: "9250.40", medicareWages: "9250.40" }, wageStatement: needed(prepared.originals[1]),
        wageStatementSha256: bytesToHex(sha256(needed(prepared.originals[1]))) } })).rejects.toThrow(/W-2 Reconciliation Worksheet/);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

// The 2026 PA-40 is unpublished, so the confirmed 2026 two-employer interview prints nothing.
it("keeps the 2026 two W-2 Pennsylvania return unprinted", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedTwoW2("commuter", { year: 2026 });
  try {
    expect(prepareGuidedTwoEmployerPaperReturn(prepared.state)?.paper.taxYear).toBe(2026);
    await expect(prepareSavedPennsylvaniaW2PaperPacket(prepared)).rejects.toThrow(/Confirm the 2025 taxpayer, original W-2 and Pennsylvania return/);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

// Entry order must not matter (PR #14 review). The July 15 mover's NY job ($15,000, ended July 11) entered before the
// PA job ($24,000 from July 21) still prints 1a 24000, the same compensation statement and both originals, PA first.
// The entered order is rendered by "prints the %s two W-2 PA-40 with once-rounded totals"; this test renders only the
// reversed order (one render, inside the default deadline) and checks it against the same hand-derived values.
it.each(["mover", "resident", "commuter"] as const)("prints the same %s two W-2 PA-40 whichever W-2 is entered first", async shape => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const want = expected[shape];
  const prepared = await preparedTwoW2(shape, { ...(shape === "resident" ? { remaining: "1" } : {}), reversed: true });
  try {
    const packet = await prepareSavedPennsylvaniaW2PaperPacket(prepared);
    expect(packet.lines).toEqual({ "1a": want.comp, "1c": want.comp, "9": want.comp, "11": want.comp, ...want.lines });
    expect(packet.payment).toEqual({ kind: "none", amountDue: want.lines["28"] });
    const [, , statement] = await printedRows(packet.pa40, [1, 2, 3]);
    const text = statement.map(item => item.str).join(" ");
    for (const value of want.statement) expect(text).toContain(value);
    expect(new Set(packet.wageStatements.map(bytes => bytesToHex(sha256(bytes)))))
      .toEqual(new Set(prepared.originals.map(bytes => bytesToHex(sha256(bytes)))));
    if (shape === "mover") {
      // Entered NY first, so the PA original (entered second) is attached first; the statement lists PA, then NY at $0.00.
      expect(packet.wageStatements).toEqual([prepared.originals[1], prepared.originals[0]]);
      expect(packet.compensationStatement?.rows.map(row => row.includedOnLine1a)).toEqual(["24000.00", "0.00"]);
      expect(packet.compensationStatement?.line1a).toBe("24000");
    }
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

// Adversarial review item 4. A NY commuter (PA W-2 52,000.40, 1,596.40 withheld; NY tax paid 2,510) also had a NY weekend
// job: Box 1 = Box 16 (NY row) 6,000.00, NY withheld 0.00, paid Dec 20 for Jun 1 to Dec 20, no PA services. PA taxes a
// nonresident only on PA-source income (PA-40 IN 2025 pages 6 and 42): 1a 52,000.40 -> 52,000; 52,000 x 3.07% = 1,596.40
// -> 1,596; withholding 1,596; line 28 0. The NY W-2 is listed with $0.00 included.
it("prints a NY commuter's PA-40 with a second NY-only W-2 listed as not PA compensation", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedTwoW2("commuter", {
    secondW2: { employer: "Synthetic Chenango Weekend Market", ein: "16-0000303", employerAddress: "3 Fictional Main St, Binghamton NY 13901",
      box1: "6000.00", box2: "300.00", box4: "372.00", box6: "87.00", state: "NY", stateId: "16000030", box16: "6000.00", box17: "0.00" },
    secondPayroll: { paidOn: "2025-12-20", serviceFrom: "2025-06-01", serviceThrough: "2025-12-20", pa: "0", outside: "6000.00" },
  });
  try {
    const packet = await prepareSavedPennsylvaniaW2PaperPacket(prepared);
    expect(packet.lines).toMatchObject({ "1a": "52000", "1c": "52000", "9": "52000", "12": "1596", "13": "1596", "24": "1596", "28": "0", "29": "0" });
    // Both originals are attached, as for the mover's out-of-state W-2 listed on the statement.
    expect(packet.wageStatements).toEqual(prepared.originals);
    const [, , statement] = await printedRows(packet.pa40, [1, 2, 3]);
    const text = statement.map(item => item.str).join(" ");
    for (const value of ["SYNTHETIC CHENANGO WEEKEND MARKET", "6,000.00", "NOT PA COMPENSATION", "nonresident"]) expect(text).toContain(value);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});


// Adversarial review item 9: through the saved interview, the second commuter W-2 (Box 1 = Box 5 9,250.40, PA Box 16
// 7,250.40, $2,000.00 for work outside PA) gets the builder's own W-2 RW message, not the generic Copy B message.
it("gives the saved two W-2 commuter the W-2 Reconciliation Worksheet message when one W-2 has Box 5 above Box 16", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedTwoW2("commuter", { secondW2: { box1: "9250.40", box5: "9250.40" },
    secondPayroll: { paidOn: "2025-09-30", serviceFrom: "2025-06-01", serviceThrough: "2025-09-30", pa: "7250.40", outside: "2000.00" } });
  try {
    await expect(prepareSavedPennsylvaniaW2PaperPacket(prepared)).rejects.toThrow(
      "This W-2's Medicare wages exceed its Pennsylvania wages. The W-2 Reconciliation Worksheet is prepared here only for a part-year resident's single W-2 with out-of-state wages before or after the move.");
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});


async function verifyResidentW2AndBankPackets(phase: "original" | "reopened") {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const { prepareSavedTwoEmployerPaperPacket } = await import("@/lib/saved-two-employer-paper-packet");
  const { readFile } = await import("node:fs/promises");
  const prepared = await preparedTwoW2("resident", { interest: "1500.01", remaining: "47" });
  try {
    const state = phase === "reopened" ? prepared.state : prepared.firstState;
    const packet = await prepareSavedPennsylvaniaW2PaperPacket({ ...prepared, state, paper: { ...prepared.paper, payment: "mypath" } });
    const [front, back, compensation] = await printedRows(packet.pa40, [1, 2, 3]);
    for (const [baseline, amount] of [[360,"57420"],[318,"57420"],[296,"1500"],[144,"58920"],[101,"58920"]] as const)
      expect(printedAt(front, amount, 420, 555, baseline, baseline+20)).toBe(1);
    for (const [line, amount] of [["12","1809"],["13","1762"],["26","47"],["28","47"]] as const)
      expect(printedAt(back, amount, 420, 557, page2Line[line], page2Line[line]+20)).toBe(1);
    const statement = compensation.map(row => row.str).join(" ");
    for (const entry of expected.resident.statement) expect(statement).toContain(entry);
    expect(packet.scheduleA).toBeUndefined();
    expect(packet.wageStatements).toEqual(prepared.originals);
    const federal = await prepareSavedTwoEmployerPaperPacket({ ...prepared, state, template: await readFile("forms/blank/2025/f1040.pdf"),
      scheduleBTemplate: await readFile("forms/blank/2025/f1040sb.pdf") });
    const [first, second] = await printedRows(federal.form1040, [1,2]);
    expect(printed1040Amount(first, "1a")).toBe("57420");
    expect(printed1040Amount(first, "2b")).toBe("1500");
    expect(printed1040Amount(second, "16")).toBe("4943");
    expect(printed1040Amount(second, "37")).toBe("543");
    expect(federal.employeeCopyBs).toEqual(prepared.originals);
    const [schedule] = await printedRows(needed(federal.scheduleB),[1]);
    expect(schedule.some(row => row.str === completeInterestSource.payer)).toBe(true);
  } finally { await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id); }
}

it("prints both employers and the dated bank interest on the resident PA-40", () => verifyResidentW2AndBankPackets("original"));

it("reopens both employers and the dated bank interest on the resident PA-40", () => verifyResidentW2AndBankPackets("reopened"));


it("preserves the late filing minimum for the resident whose employers covered the PA tax", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedTwoW2("resident", { interest: "1500.01", asOfDate: "2026-12-03", secondW2: { box17: "305.60" } });
  try {
    const args = { ...prepared, observedThrough: "2026-12-03", paper: { ...prepared.paper, payment: "mypath" as const } };
    const packet = await prepareSavedPennsylvaniaW2PaperPacket(args);
    expect(packet.lines).toMatchObject({ "12": "1809", "13": "1809", "27": "5", "28": "5" });
    const [back] = await printedRows(packet.pa40, [2]);
    expect(printedAt(back,"5",420,557,page2Line["28"],page2Line["28"]+20)).toBe(1);
    const residence = needed(prepared.state.sectionData["state-return"]?.paResidencySources);
    needed(needed(residence.interest[0]).credits[0]).amount = "1499.99";
    await expect(prepareSavedPennsylvaniaW2PaperPacket(args)).rejects.toThrow();
  } finally { await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id); }
});


it("reports the two employers and both sides of the move on the saved PA return", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const { readFile } = await import("node:fs/promises");
  const prepared = await preparedTwoW2("mover", { interest: "1500.01", remaining: "15", postings: [
    { creditedOn: "2025-07-14", amount: "1000.00", sourceReference: "Savings ledger before move" },
    { creditedOn: "2025-07-15", amount: "500.01", sourceReference: "Savings ledger on move date" },
  ] });
  const scheduleATemplate = await readFile("forms/blank/2025/pa-schedule-a.pdf");
  try {
    for (const state of [prepared.firstState, prepared.state]) {
      const args = { ...prepared, state, paper: { ...prepared.paper, payment: "mypath" as const } };
      await expect(prepareSavedPennsylvaniaW2PaperPacket(args)).rejects.toThrow(/requires PA Schedule A/);
      const result = await prepareSavedPennsylvaniaW2PaperPacket({ ...args, scheduleATemplate });
      const [front, back, schedule, compensation] = await printedRows(result.pa40, [1, 2, 3, 4]);
      for (const [baseline, amount] of [[page1Line["1a"], "24000"], [297, "500"], [page1Line["9"], "24500"]] as const)
        expect(printedAt(front, amount, 420, 555, baseline, baseline + 20)).toBe(1);
      for (const [line, amount] of [["12", "752"], ["13", "737"], ["28", "15"]] as const)
        expect(printedAt(back, amount, 420, 557, page2Line[line], page2Line[line] + 20)).toBe(1);
      expect(schedule.map(row => row.str).join(" ")).toMatch(/non.residency period interest/i);
      expect(result.scheduleA?.[0]).toBe("1500");
      expect(result.scheduleA?.[7]).toBe("1000");
      expect(result.scheduleA?.[15]).toBe("500");
      const statement = compensation.map(row => row.str).join(" ");
      for (const entry of expected.mover.statement) expect(statement).toContain(entry);
      expect(result.wageStatements).toEqual(prepared.originals);
    }
  } finally { await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id); }
});

it("omits PA Schedule A when all the mover's savings interest arrived after the move", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedTwoW2("mover", { interest: "1500.01", remaining: "46" });
  try {
    const packet = await prepareSavedPennsylvaniaW2PaperPacket({ ...prepared, paper: { ...prepared.paper, payment: "mypath" } });
    expect(packet.lines).toMatchObject({ "2": "1500", "12": "783", "13": "737", "28": "46" });
    expect(packet.scheduleA).toBeUndefined();
  } finally { await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id); }
});

it("keeps the commuter's personal savings interest on the federal return only", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const { prepareSavedTwoEmployerPaperPacket } = await import("@/lib/saved-two-employer-paper-packet");
  const { readFile } = await import("node:fs/promises");
  const prepared = await preparedTwoW2("commuter", { interest: "1500.01" });
  try {
    for (const state of [prepared.firstState, prepared.state]) {
      const packet = await prepareSavedPennsylvaniaW2PaperPacket({ ...prepared, state });
      expect(packet.scheduleA).toBeUndefined();
      expect(packet.lines["2"]).toBeUndefined();
      expect(packet.wageStatements).toEqual(prepared.originals);
      const [front, back, statement] = await printedRows(packet.pa40, [1, 2, 3]);
      expect(front.filter(({str, transform: [,,,,x,y]}) => /\d/u.test(str) && x >= 420 && x <= 555 && y >= 297 && y < 317)).toEqual([]);
      expect(printedAt(front, "59251", 420, 555, page1Line["9"], page1Line["9"] + 20)).toBe(1);
      for (const line of ["12", "13"] as const)
        expect(printedAt(back, "1819", 420, 557, page2Line[line], page2Line[line] + 20)).toBe(1);
      expect(statement.map(row => row.str).join(" ")).toContain("SYNTHETIC SUSQUEHANNA DEPOT");
      const federal = await prepareSavedTwoEmployerPaperPacket({ ...prepared, state,
        template: await readFile("forms/blank/2025/f1040.pdf"), scheduleBTemplate: await readFile("forms/blank/2025/f1040sb.pdf"),
        refundElection: { taxYear: 2025, refundAmount: "235", accountType: "checking", accountNumber: "001234567", routingNumber: "021000021", confirmed: true } });
      const [first, second] = await printedRows(federal.form1040, [1, 2]);
      expect(printed1040Amount(first, "2b")).toBe("1500");
      expect(printed1040Amount(second, "16")).toBe("5165");
      expect(printed1040Amount(second, "35a")).toBe("235");
      const [scheduleB] = await printedRows(needed(federal.scheduleB), [1]);
      expect(scheduleB.some(row => row.str === completeInterestSource.payer)).toBe(true);
    }
    const residence = needed(prepared.state.sectionData["state-return"]?.paResidencySources);
    needed(residence.interest[0]).ordinaryPersonalBankInterestConfirmed = false;
    await expect(prepareSavedPennsylvaniaW2PaperPacket(prepared)).rejects.toThrow();
  } finally { await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id); }
});
