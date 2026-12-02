/** Spec: spec/state/pa-ordinary-w2-private-paper.yaml. Expected amounts were hand-derived before product output. */
import { readFile } from "node:fs/promises";
import { bytesToHex } from "@noble/hashes/utils.js";
import { sha256 } from "@noble/hashes/sha2.js";
import Decimal from "decimal.js";
import { PDFDocument, PDFName, StandardFonts } from "pdf-lib";
import { expect, it } from "vitest";
import { buildGuidedW2SourceContext, buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { loadGuidedFlowState, saveGuidedFlowState } from "@/lib/guided-interview-flow";
import { confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedFederalOrdinaryPaperReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { calculateOrdinaryW2Form1040 } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { confirmGuidedPAOrdinaryReturnFacts } from "@/lib/guided-pa-ordinary-return-facts";
import { confirmGuidedPAOrdinaryReturnCompletionSources } from "@/lib/guided-pa-ordinary-return-completion";
import { confirmGuidedPAResidencySources } from "@/lib/guided-pa-residency-facts";
import { confirmGuidedW2StateLocalSources } from "@/lib/guided-w2-state-local-facts";
import { W2_SOURCE_BOX12_FIELDS } from "@/lib/guided-w2-facts";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { createWorkspaceRecord, ingestFilesIntoWorkspace } from "@/lib/workspace-storage";
import { prepareUploadableFiles } from "@/lib/uploaded-document-detection";
import { TaxYearInputSchema } from "@/models/inputs.js";
import { QUALIFIED_FILING_SCENARIOS } from "@/pdf/filing-registry.js";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { paMoverNonresidentFixture, type PAMoverShape } from "../../fixtures/pa-ordinary-movers-nonresidents";
import { printedRows } from "../../pdf/printed-page-text";
import { execFileSync } from "../../helpers/file-stdin-exec";

const stateId = "00000001";
const needed = <T,>(value: T | null | undefined): T => {
  if (value == null) throw new Error("Expected complete fictional source");
  return value;
};

// Fictional W-2 Copy B amounts. Boxes 1, 3, 5 and 16 agree, so no W-2 RW applies.
const w2Amounts: Record<Exclude<PAMoverShape, "nonresident-de">, { wages: string; federal: string; ss: string; medicare: string; pa: string; street: string; city: string; state: string; zip: string }> = {
  inbound: { wages: "24000.00", federal: "1500.00", ss: "1488.00", medicare: "348.00", pa: "736.80", street: "41 Fictional Market Street", city: "Harrisburg", state: "PA", zip: "17101" },
  outbound: { wages: "31500.00", federal: "2500.00", ss: "1953.00", medicare: "456.75", pa: "967.05", street: "22 Fictional Lane", city: "Raleigh", state: "NC", zip: "27601" },
  "nonresident-ny": { wages: "52000.00", federal: "5000.00", ss: "3224.00", medicare: "754.00", pa: "1596.40", street: "9 Fictional Court", city: "Binghamton", state: "NY", zip: "13901" },
};

type SecondStateRow = { state: "NY" | "DE"; stateId: string; wages: string; withheld: string };

async function originalW2(shape: keyof typeof w2Amounts, boxes: Partial<{ box1: string; box5: string; box16: string; box17: string }> = {}, second?: SecondStateRow) {
  const a = { ...w2Amounts[shape], ...(boxes.box17 ? { pa: boxes.box17 } : {}) };
  const official = await PDFDocument.load(await readFile(new URL("../../../sample-documents/downloads/irs-w2-2025.pdf", import.meta.url)));
  const doc = await PDFDocument.create();
  const [copyB] = await doc.copyPages(official, [3]);
  const page = doc.addPage(copyB);
  page.node.delete(PDFName.of("Annots"));
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const [str, x, y] of [
    ["111-22-3333", 155, 735], ["12-3456789", 40, 711], ["Jordan A", 40, 592], ["Example", 176, 592],
    ["Synthetic Keystone Employer", 40, 684], ["100 Payroll Ave, Harrisburg PA 17101", 40, 670],
    [a.street, 40, 570], [`${a.city} ${a.state} ${a.zip}`, 40, 558],
    [boxes.box1 ?? a.wages, 336, 711], [a.federal, 458, 711], [boxes.box5 ?? a.wages, 336, 688], [a.ss, 458, 688],
    [boxes.box5 ?? a.wages, 336, 664], [a.medicare, 458, 664], ["PA", 40, 484], [stateId, 68, 484],
    [boxes.box16 ?? a.wages, 198, 484], [a.pa, 284, 484],
    ...(second ? [[second.state, 40, 460], [second.stateId, 68, 460], [second.wages, 198, 460], [second.withheld, 284, 460]] as const : []),
  ] as const) page.drawText(str, { x, y, font, size: 7 });
  const contents = await doc.save();
  return { contents, file: new File([Uint8Array.from(contents)], `Fictional-${shape}-2025-W-2.pdf`, { type: "application/pdf" }) };
}

interface PayrollRow { sourceReference: string; paidOn: string; serviceFrom: string; serviceThrough: string;
  grossCompensation: string; paServicesCompensation: string; outsidePAServicesCompensation: string }

interface Settlement {
  box17?: string;
  /** A W-2 whose Box 1, Box 5 and Box 16 differ, with Box 12 code D and the payroll that explains it. */
  w2?: { box1: string; box5: string; box16: string; box12D: string; box12AA?: string; payroll: PayrollRow[] };
  /** Codex's traditional 401(k) plan-record facts for the identified federal paper draft; "roth" for a plan with designated Roth. */
  traditional401k?: boolean | "roth";
  /** Box 12 code DD, the cost of employer-sponsored health coverage. */
  box12DD?: string;
  remaining?: { status: "expected_payment"; date: string; amountAppliedToTax: string; sourceReference: string };
  disposition?: { kind: "allocation"; sourceReference: string; refundRequested: string; nextYearCreditRequested: string; donations: Array<{ code: string; amount: string }> };
  /** A second Box 15-17 row for the home state, with the home-state account withholding that matches it. */
  secondStateRow?: SecondStateRow;
}

async function preparedWorkspace(shape: keyof typeof w2Amounts, homeStateTaxPaid?: string, settlement: Settlement = {}) {
  const a = { ...w2Amounts[shape], ...(settlement.box17 ? { pa: settlement.box17 } : {}) };
  const state = ordinaryW2Interview(2025);
  state.segmentation.stateCode = "PA";
  const person = needed(state.sectionData["personal-info"]);
  Object.assign(person, { addressLine1: a.street, addressLine2: "", city: a.city, state: a.state, zip: a.zip });
  const entry = needed(needed(state.sectionData["income-w2"]).entries[0]);
  const box = settlement.w2 ?? { box1: a.wages, box5: a.wages, box16: a.wages, box12D: "0", payroll: undefined };
  Object.assign(entry, { wages: box.box1, federalWithheld: a.federal, socialSecurityWages: box.box5, socialSecurityWithheld: a.ss,
    medicareWages: box.box5, medicareWithheld: a.medicare, allocatedTips: "0", state: "PA", stateTaxReporting: "single",
    stateWages: box.box16, stateWithheld: a.pa, localWages: "0", localTaxWithheld: "0" });
  for (const key of W2_SOURCE_BOX12_FIELDS) entry[key] = "0";
  entry.box12CodeD = box.box12D;
  entry.box12CodeAA = settlement.w2?.box12AA ?? "0";
  if (settlement.box12DD) entry.box12CodeDD = settlement.box12DD;
  entry.stateLocalSources = confirmGuidedW2StateLocalSources(needed(buildGuidedW2SourceContext(state)), 0, {
    sourceTaxYear: 2025, sourceReference: "Fictional physically reviewed PA W-2", sourceFactsConfirmed: false,
    owner: { accountHolder: "primary" }, currentUncorrectedNonvoidOriginalConfirmed: true, allOriginalBoxesKnownConfirmed: true,
    singleOriginalWithoutContinuationConfirmed: true, allOriginalPagesAndCopiesCheckedConfirmed: true,
    stateReporting: settlement.secondStateRow ? "multiple" : "single", localReporting: "none", legacyScalarProjection: "first_entered_rows", localRows: [],
    stateRows: [{ printedRow: 1, sourceReference: "Fictional actual PA row", state: "PA", employerStateIDStatus: "reported",
      employerStateID: stateId, wages: box.box16, withheld: a.pa },
    ...(settlement.secondStateRow ? [{ printedRow: 2, sourceReference: "Fictional actual home-state row", state: settlement.secondStateRow.state,
      employerStateIDStatus: "reported" as const, employerStateID: settlement.secondStateRow.stateId, wages: settlement.secondStateRow.wages, withheld: settlement.secondStateRow.withheld }] : [])],
  });
  // The interview records a two-row W-2 as "multiple" once its row packet is confirmed.
  if (settlement.secondStateRow) entry.stateTaxReporting = "multiple";
  const base = TaxYearInputSchema.parse(needed(buildTaxInputFromGuidedData(state)));
  const { input: fixtureInput, facts, sources } = paMoverNonresidentFixture(shape);
  facts.timing.asOfDate = "2026-04-10";
  if (settlement.remaining) facts.timing.remainingTaxPayment = settlement.remaining;
  if (settlement.disposition) facts.disposition = settlement.disposition;
  if (box.payroll) needed(fixtureInput.paResidencySources.wages[0]).payroll = box.payroll;
  const paResidencySources = confirmGuidedPAResidencySources(base, fixtureInput.paResidencySources);
  const current = { ...base, paResidencySources };
  const paOrdinaryReturnFacts = confirmGuidedPAOrdinaryReturnFacts(current, facts, person);
  const t = base.taxpayer.primary;
  const [home] = sources.otherStateTaxes.jurisdictions;
  const paOrdinaryReturnCompletionSources = confirmGuidedPAOrdinaryReturnCompletionSources(current, {
    ...sources, otherStateTaxes: { ...sources.otherStateTaxes, status: homeStateTaxPaid ? "actual_payments" : "none_paid",
      jurisdictions: [{ ...needed(home), accountName: `${t.firstName} ${t.lastName}`, accountSsn: t.ssn, completeThroughDate: "2026-04-10",
        taxPaid: homeStateTaxPaid ?? "0", incomeTaxWithheld: settlement.secondStateRow?.withheld ?? "0" }] },
  }, paOrdinaryReturnFacts);
  state.sectionData["state-return"] = { stateEstimatedPayments: [], additionalStateWithholding: "", paResidencySources,
    paOrdinaryReturnFacts, paOrdinaryReturnCompletionSources };
  const { contents, file } = await originalW2(shape, { box17: a.pa, box1: box.box1, box5: box.box5, box16: box.box16 }, settlement.secondStateRow);
  const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord(`private-pa-${shape}-${a.pa}`), await prepareUploadableFiles([file]));
  const { id: documentId } = needed(workspace.documents[0]);
  await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId, file }]);
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {
    ...ordinaryW2PaperFacts(2025), occupation: "Office clerk", copyBDelivery: "uploaded-original", copyBDocumentId: documentId,
    ...(settlement.traditional401k ? { traditional401k: { plan: settlement.traditional401k === "roth" ? "non-simple-401k-with-designated-roth" as const : "traditional-non-simple-401k" as const,
      planSourceReference: "Fictional annual 401(k) plan statement", totalElectiveDeferrals: new Decimal(box.box12D).plus(settlement.w2?.box12AA ?? "0").toFixed(2), onlyPlanConfirmed: true, noExcessOrCorrectiveDistributionsConfirmed: true } } : {}),
  }, { documentId, sha256: bytesToHex(sha256(contents)) });
  const wires = new Map<string, string>();
  const storage = { getItem: (key: string) => wires.get(key) ?? null, setItem: (key: string, value: string) => wires.set(key, value),
    removeItem: (key: string) => wires.delete(key) } as Storage;
  expect(saveGuidedFlowState(storage, workspace.id, state)).toBe(true);
  return { workspace, state: needed(loadGuidedFlowState(storage, workspace.id)), contents, documentId,
    cacheWorkspaceId: workspace.id, template: await readFile(new URL("../../../forms/blank/2025/pa-40.pdf", import.meta.url)),
    w2rwTemplate: await readFile(new URL("../../../forms/blank/2025/pa-40-w2-rw.pdf", import.meta.url)),
    observedThrough: "2026-04-10",
    paper: { daytimeTelephone: "7175550138", suffix: "", paperIdentityConfirmed: true, payment: "none" as const } };
}

/** Lists flattened appearance placements that draw visible marks, with their page translation. */
function visibleWidgetMarks(pdf: Uint8Array): Array<[number, number]> {
  const out = execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? "python3", ["-c", String.raw`
import io,json,sys
from pypdf import PdfReader
from pypdf.generic import ContentStream
r=PdfReader(io.BytesIO(sys.stdin.buffer.read()))
page=r.pages[0]
xobjects=page['/Resources'].get('/XObject',{})
def visible(xo,depth=0):
    data=xo.get_data().strip()
    ops=[op for _,op in ContentStream(xo,r).operations]
    if any(op in (b'f',b'F',b'f*',b'S',b's',b'B',b'b',b'Tj',b'TJ') for op in ops): return True
    inner=xo.get('/Resources',{}).get('/XObject',{})
    return depth<3 and any(visible(inner[k].get_object(),depth+1) for k in inner)
marks=[]
stack=[[1,0,0,1,0,0]]
for operands,op in ContentStream(page.get_contents(),r).operations:
    if op==b'q': stack.append(list(stack[-1]))
    elif op==b'Q': stack.pop()
    elif op==b'cm':
        a,b,c,d,e,f=[float(x) for x in operands]; m=stack[-1]
        stack[-1]=[a*m[0]+b*m[2],a*m[1]+b*m[3],c*m[0]+d*m[2],c*m[1]+d*m[3],e*m[0]+f*m[2]+m[4],e*m[1]+f*m[3]+m[5]]
    elif op==b'Do' and operands[0] in xobjects:
        m=stack[-1]
        if 420<=m[4]<=450 and 540<=m[5]<=660 and visible(xobjects[operands[0]].get_object()): marks.append([round(m[4]),round(m[5])])
print(json.dumps(marks))
`], { input: pdf, encoding: "utf8" });
  return JSON.parse(out) as Array<[number, number]>;
}

const expected = {
  inbound: { comp: "24000", tax: "737", oval: [427, 619], from: "07/15", through: "12/31", school: "22275", schoolName: "HARRISBURG CITY" },
  outbound: { comp: "31500", tax: "967", oval: [427, 619], from: "01/01", through: "06/14", school: "99999", schoolName: undefined },
  "nonresident-ny": { comp: "52000", tax: "1596", oval: [427, 630], from: undefined, through: undefined, school: "99999", schoolName: undefined },
} as const;

it.each(["inbound", "outbound", "nonresident-ny"] as const)("prints the confirmed %s residency, wages and even settlement on the private 2025 PA-40", async shape => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedWorkspace(shape, shape === "nonresident-ny" ? "2510" : undefined);
  const want = expected[shape];
  try {
    const packet = await prepareSavedPennsylvaniaW2PaperPacket(prepared);
    expect(packet.lines).toEqual({ "1a": want.comp, "1c": want.comp, "9": want.comp, "11": want.comp,
      "12": want.tax, "13": want.tax, "24": want.tax, "25": "0", "28": "0", "29": "0" });
    expect(packet.residency).toMatchObject({ status: shape === "nonresident-ny" ? "nonresident" : "part_year",
      ...(want.from ? { from: want.from, through: want.through } : {}) });
    expect(packet.wageStatement).toEqual(prepared.contents);
    const saved = await PDFDocument.load(packet.pa40);
    expect(saved.getPageCount()).toBe(2);
    expect(saved.getForm().getFields()).toHaveLength(0);
    const [first, second] = await printedRows(packet.pa40, [1, 2]);
    const at = (str: string, x0: number, x1: number, y0: number, y1: number) =>
      first.filter(({ str: s, transform: [, , , , x, y] }) => s === str && x >= x0 && x <= x1 && y >= y0 && y <= y1);
    expect(at("111223333", 0, 612, 680, 792).length + first.filter(({ str }) => str.replaceAll(/\s/gu, "") === "111223333").length).toBeGreaterThan(0);
    expect(first.map(item => item.str).join(" ")).toContain(w2Amounts[shape].city.toUpperCase());
    // Residency: only the expected official oval carries a visible mark.
    expect(visibleWidgetMarks(packet.pa40).filter(([x, y]) => y >= 615 && y <= 645 && x === 427)).toEqual([want.oval]);
    // Part-year dates sit in the official "from ___/___/2025 to ___/___/2025" fields.
    if (want.from) {
      expect(at(want.from, 450, 483, 606, 622)).toHaveLength(1);
      expect(at(want.through ?? "", 507, 540, 606, 622)).toHaveLength(1);
    } else {
      expect(first.filter(({ str, transform: [, , , , , y] }) => /^\d\d\/\d\d$/u.test(str) && y >= 606 && y <= 622)).toHaveLength(0);
    }
    expect(first.some(({ str }) => str === want.school)).toBe(true);
    const page = first.map(item => item.str).join(" ");
    if (want.schoolName) expect(page).toContain(want.schoolName);
    else expect(page).not.toMatch(/NON-PENNSYLVANIA/u);
    for (const bottom of [360, 318, 144, 101]) {
      expect(first.filter(({ str, transform: [, , , , x, y] }) => str === want.comp && x >= 420 && x <= 555 && y >= bottom && y < bottom + 20)).toHaveLength(1);
    }
    for (const [value, bottom] of [[want.tax, 686], [want.tax, 664], [want.tax, 425], ["0", 403], ["0", 340], ["0", 317]] as const) {
      expect(second.filter(({ str, transform: [, , , , x, y] }) => str === value && x >= 420 && x <= 557 && y >= bottom && y < bottom + 20)).toHaveLength(1);
    }
    expect(Object.keys(QUALIFIED_FILING_SCENARIOS)).toHaveLength(0);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

it("holds a part-year W-2 needing the W-2 Reconciliation Worksheet when its official template is missing", async () => {
  const { preparePennsylvaniaW2PaperPacket } = await import("@/pdf/ordinary-w2-paper-pa40.js");
  const prepared = await preparedWorkspace("inbound");
  try {
    const { buildGuidedStateOriginals } = await import("@/lib/guided-state-engine-inputs");
    const input = buildGuidedStateOriginals(TaxYearInputSchema.parse(needed(buildTaxInputFromGuidedData(prepared.state))), prepared.state);
    // Box 1 and Box 5 above Box 16, as for a mover with pre-move outside-PA wages on the same W-2.
    Object.assign(input.w2s[0], { wages: "54000.00", medicareWages: "54000.00", socialSecurityWages: "54000.00" });
    const { contents } = await originalW2("inbound", { box1: "54000.00" });
    await expect(preparePennsylvaniaW2PaperPacket({ input, paper: prepared.paper, occupation: "Office clerk", observedThrough: "2026-04-10",
      original: { firstNameAndInitial: "Jordan A", lastName: "Example", suffix: "", employeeSsn: "111223333", employerEin: "123456789",
        employerStateId: stateId, wages: "54000.00", federalWithholding: "1500.00", stateWages: "24000.00", stateWithholding: "736.80" },
      template: prepared.template, wageStatement: contents, wageStatementSha256: bytesToHex(sha256(contents)) })).rejects.toThrow(/W-2 Reconciliation Worksheet/);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

it("holds contradictory residency and school district records on the private PA-40", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedWorkspace("outbound");
  try {
    const stateReturn = needed(prepared.state.sectionData["state-return"]);
    const residency = needed(stateReturn.paResidencySources).residency;
    Object.assign(residency, { schoolDistrictCode: "22275", schoolDistrictName: "Harrisburg City" });
    await expect(prepareSavedPennsylvaniaW2PaperPacket(prepared)).rejects.toThrow(/99999|school district|reconfirm/i);
    Object.assign(residency, { schoolDistrictCode: "99999", schoolDistrictName: "Non-Pennsylvania", status: "resident" });
    await expect(prepareSavedPennsylvaniaW2PaperPacket(prepared)).rejects.toThrow(/residency|reconfirm|contradicts/i);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

const allocation = (refund: string, credit: string, donations: Array<{ code: string; amount: string }> = []) => ({
  kind: "allocation" as const, sourceReference: "Fictional confirmed overpayment allocation", refundRequested: refund, nextYearCreditRequested: credit, donations,
});
const balance = (amount: string) => ({ status: "expected_payment" as const, date: "2026-04-15", amountAppliedToTax: amount, sourceReference: "Fictional planned myPATH payment" });

it.each([
  // Withholding $600.50 rounds up to $601 on line 13; $737 tax leaves $136 due.
  ["inbound balance due", "inbound", { box17: "600.50", remaining: balance("136") }, "mypath",
    { "12": "737", "13": "601", "24": "601", "26": "136", "28": "136" }],
  // $1,100.00 withheld against $967 tax: $133 overpayment, $100 refund and $33 credit.
  ["outbound refund and credit", "outbound", { box17: "1100.00", disposition: allocation("100", "33") }, "none",
    { "12": "967", "13": "1100", "24": "1100", "28": "0", "29": "133", "30": "100", "31": "33" }],
  // Withholding $1,668.49 rounds down to $1,668; $72 refund.
  ["nonresident refund", "nonresident-ny", { box17: "1668.49", disposition: allocation("72", "0") }, "none",
    { "12": "1596", "13": "1668", "24": "1668", "28": "0", "29": "72", "30": "72" }],
  // A $1 balance needs no payment with the return.
  ["one-dollar balance", "inbound", { box17: "736.40", remaining: balance("1") }, "none",
    { "12": "737", "13": "736", "24": "736", "26": "1", "28": "1" }],
] as const)("prints the %s settlement on the private 2025 PA-40", async (_name, shape, settlement, payment, lines) => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedWorkspace(shape, shape === "nonresident-ny" ? "2510" : undefined, settlement);
  try {
    const packet = await prepareSavedPennsylvaniaW2PaperPacket({ ...prepared, paper: { ...prepared.paper, payment } });
    const comp = expected[shape].comp;
    expect(packet.lines).toEqual({ "1a": comp, "1c": comp, "9": comp, "11": comp, "25": "0", ...lines });
    expect(packet.payment).toEqual({ kind: payment, amountDue: lines["28"] });
    const [second] = await printedRows(packet.pa40, [2]);
    // Lines 26, 28, 29 and 30 on the official page two.
    for (const [line, bottom] of [["26", 382], ["28", 340], ["29", 317], ["30", 296]] as const) {
      const value = (lines as Record<string, string>)[line];
      if (value) expect(second.filter(({ str, transform: [, , , , x, y] }) => str === value && x >= 420 && x <= 557 && y >= bottom && y < bottom + 20).length).toBeGreaterThanOrEqual(1);
    }
    if ("31" in lines) expect(second.some(({ str }) => str === lines["31"])).toBe(true);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

it.each([
  ["a balance without the separate payment", "inbound", { box17: "600.50", remaining: balance("136") }, "none", /myPATH payment/],
  ["a refund of one dollar", "inbound", { box17: "737.60", disposition: allocation("1", "0") }, "none", /\$1\.00 or less/],
  ["a refund donation", "outbound", { box17: "1100.00", disposition: allocation("100", "23", [{ code: "A", amount: "10" }]) }, "none", /Donations/],
] as const)("holds %s on the private 2025 PA-40", async (_name, shape, settlement, payment, message) => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedWorkspace(shape, undefined, settlement);
  try {
    await expect(prepareSavedPennsylvaniaW2PaperPacket({ ...prepared, paper: { ...prepared.paper, payment } })).rejects.toThrow(message);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

// Inbound NY-to-PA mover on July 15 whose one employer paid $30,000.00 for New York work before the move
// and $24,000.00 for Pennsylvania work after it. Box 1 = Box 5 = 54,000.00; Box 16 24,000.00.
// W-2 RW: start A/B 54000, C 54000; line 10 0; line 19a 30000 (B, C); line 20 0/30000/30000;
// finish A 54000, B 24000, C 24000. PA-40 1a 24000; 24,000 x 3.07% = 736.80 -> 737.
const moverW2 = {
  box1: "54000.00", box5: "54000.00", box16: "24000.00", box12D: "0", payroll: [
    { sourceReference: "Fictional pre-move NY office payroll", paidOn: "2025-07-11", serviceFrom: "2025-01-01", serviceThrough: "2025-07-11",
      grossCompensation: "30000.00", paServicesCompensation: "0", outsidePAServicesCompensation: "30000.00" },
    { sourceReference: "Fictional post-move PA office payroll", paidOn: "2025-12-31", serviceFrom: "2025-07-21", serviceThrough: "2025-12-31",
      grossCompensation: "24000.00", paServicesCompensation: "24000.00", outsidePAServicesCompensation: "0" },
  ],
};

it("prints the W-2 Reconciliation Worksheet for a mover whose single W-2 includes pre-move New York wages", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedWorkspace("inbound", undefined, { w2: moverW2 });
  try {
    const packet = await prepareSavedPennsylvaniaW2PaperPacket(prepared);
    expect(packet.lines).toMatchObject({ "1a": "24000", "9": "24000", "12": "737", "13": "737", "24": "737", "28": "0", "29": "0" });
    expect(packet.w2rw).toEqual({ startA: "54000", startC: "54000", additions: "0", outsidePA: "30000", finishA: "54000", finishB: "24000", finishC: "24000" });
    const saved = await PDFDocument.load(packet.pa40);
    expect(saved.getPageCount()).toBe(3);
    const [worksheet] = await printedRows(packet.pa40, [3]);
    const cell = (value: string, x0: number, x1: number, y0: number, y1: number) =>
      worksheet.filter(({ str, transform: [, , , , x, y] }) => str === value && x >= x0 && x <= x1 && y >= y0 && y <= y1).length;
    // Starting point, line 19a and Section IV in columns A (x 290), B (x 386) and C (x 482).
    expect([cell("54000", 288, 382, 668, 688), cell("54000", 384, 478, 668, 688), cell("54000", 480, 573, 668, 688)]).toEqual([1, 1, 1]);
    expect([cell("30000", 384, 478, 142, 162), cell("30000", 480, 573, 142, 162)]).toEqual([1, 1]);
    expect([cell("30000", 384, 478, 64, 84), cell("30000", 480, 573, 64, 84)]).toEqual([1, 1]);
    expect([cell("54000", 288, 382, 43, 64), cell("24000", 384, 478, 43, 64), cell("24000", 480, 573, 43, 64)]).toEqual([1, 1, 1]);
    expect(worksheet.map(item => item.str).join(" ")).toContain("WAGES FOR SERVICES OUTSIDE PA WHILE NONRESIDENT");
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

it("holds a W-2 Reconciliation Worksheet whose rounded columns do not reach Box 16", async () => {
  const { reconcilePAW2 } = await import("@/pdf/pa-w2-rw-paper.js");
  const w2 = { wages: "53000.00", medicareWages: "54000.00", stateWages: "24000.00", box12CodeD: "1000.00" } as Parameters<typeof reconcilePAW2>[0];
  // 53,000 + 1,000 = 54,000 = Box 5; less 30,000 out-of-state = 24,000 = Box 16.
  expect(reconcilePAW2(w2, new Decimal("30000.00"))).toMatchObject({ additions: new Decimal(1000), finishB: new Decimal(24000) });
  expect(() => reconcilePAW2(w2, new Decimal("29000.00"))).toThrow(/do not reconcile/);
  expect(() => reconcilePAW2({ ...w2, box12CodeD: "0" }, new Decimal("30000.00"))).toThrow(/do not reconcile/);
});

// Adversarial review item 1. W-2 RW IN (09-25) "Recording dollar amounts" rounds each entry on its own, and Section IV
// is "Section I and Section II, Line 10 then subtract Section III, Line 20". The W-2 must reconcile exactly in cents;
// the printed columns then follow the form's own arithmetic, which can sit $1 from rounded Box 16.
// A: Box 1 = Box 5 54,000.50, NY payroll 30,000.25, Box 16 24,000.25 (54,000.50 - 30,000.25 = 24,000.25):
//    start 54,001 / 54,001 / 54,001; 19a 30,000; finish 54,001 / 24,001 / 24,001.
// B: Box 1 51,000.40 + D 3,000.40 = Box 5 54,000.80; NY 30,000.00; Box 16 24,000.80:
//    start 51,000 / 51,000 / 54,001; line 2 3,000; 19a 30,000; finish 54,000 / 24,000 / 24,001.
it.each([
  ["cents", { wages: "54000.50", medicareWages: "54000.50", stateWages: "24000.25" }, "30000.25", ["54001", "54001", "54001", "0", "30000", "54001", "24001", "24001"]],
  ["cents and a 401k deferral", { wages: "51000.40", medicareWages: "54000.80", stateWages: "24000.80", box12CodeD: "3000.40" }, "30000.00", ["51000", "51000", "54001", "3000", "30000", "54000", "24000", "24001"]],
] as const)("reconciles a mover W-2 with %s from exact cents and prints each rounded W-2 RW line", async (_name, boxes, outside, want) => {
  const { reconcilePAW2 } = await import("@/pdf/pa-w2-rw-paper.js");
  const r = reconcilePAW2(boxes as Parameters<typeof reconcilePAW2>[0], new Decimal(outside));
  expect([r.startA, r.startB, r.startC, r.additions, r.outsidePA, r.finishA, r.finishB, r.finishC].map(v => v.toFixed(0))).toEqual(want);
  // One cent off still fails: the reconciliation is exact before any rounding.
  expect(() => reconcilePAW2({ ...boxes, stateWages: new Decimal(boxes.stateWages).plus("0.01").toFixed(2) } as Parameters<typeof reconcilePAW2>[0], new Decimal(outside)))
    .toThrow(/do not reconcile/);
});

// Item 1 through the saved packet: reviewer's mover W-2 with cents, Box 17 736.81. PA-40 1a 24,000.25 -> 24,000;
// 24,000 x 3.07% = 736.80 -> 737; withholding 736.81 -> 737; line 28 0. W-2 RW as derived above (finish 54,001 / 24,001 / 24,001).
it("prints the PA-40 and W-2 RW for the reviewer's mover W-2 with cents", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const [ny, pa] = moverW2.payroll;
  const prepared = await preparedWorkspace("inbound", undefined, { box17: "736.81", w2: { box1: "54000.50", box5: "54000.50", box16: "24000.25", box12D: "0",
    payroll: [{ ...ny, grossCompensation: "30000.25", outsidePAServicesCompensation: "30000.25" }, { ...pa, grossCompensation: "24000.25", paServicesCompensation: "24000.25" }] } });
  try {
    const packet = await prepareSavedPennsylvaniaW2PaperPacket(prepared);
    expect(packet.lines).toMatchObject({ "1a": "24000", "9": "24000", "12": "737", "13": "737", "24": "737", "28": "0", "29": "0" });
    expect(packet.w2rw).toEqual({ startA: "54001", startC: "54001", additions: "0", outsidePA: "30000", finishA: "54001", finishB: "24001", finishC: "24001" });
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
}, 30_000);

// Adversarial review item 8. General Instructions for Forms W-2 and W-3 (2026), box 12 code H: "Be sure to include this
// amount in box 1 as wages" (deducted on Form 1040), so it is not an addition from Box 1; code S SIMPLE deferrals are
// excluded from box 1 and go on W-2 RW line 9a (the form has no code S line). Matches the engine (pa-residency-sources).
it("adds a code S deferral on W-2 RW line 9a and never adds a code H amount already inside Box 1", async () => {
  const { reconcilePAW2 } = await import("@/pdf/pa-w2-rw-paper.js");
  type W2 = Parameters<typeof reconcilePAW2>[0];
  // S: Box 1 40,000 + S 2,000 = Box 5 42,000; outside 20,000; Box 16 22,000.
  const s = reconcilePAW2({ wages: "40000.00", medicareWages: "42000.00", stateWages: "22000.00", box12CodeS: "2000.00" } as W2, new Decimal("20000.00"));
  expect(s.deferrals.map(row => [row.line, row.amount.toFixed(0)])).toEqual([["9a", "2000"]]);
  expect([s.finishA, s.finishB, s.finishC].map(v => v.toFixed(0))).toEqual(["42000", "22000", "22000"]);
  // H: Box 1 = Box 5 41,000 includes H 1,000; outside 20,000; Box 16 21,000.
  const h = reconcilePAW2({ wages: "41000.00", medicareWages: "41000.00", stateWages: "21000.00", box12CodeH: "1000.00" } as W2, new Decimal("20000.00"));
  expect(h.deferrals).toEqual([]);
  expect([h.finishA, h.finishB, h.finishC].map(v => v.toFixed(0))).toEqual(["41000", "21000", "21000"]);
  const { fillPAW2ReconciliationWorksheet } = await import("@/pdf/pa-w2-rw-paper.js");
  const doc = await fillPAW2ReconciliationWorksheet({ template: await readFile(new URL("../../../forms/blank/2025/pa-40-w2-rw.pdf", import.meta.url)),
    name: "EXAMPLE, JORDAN A", ssn: "111223333", ein: "123456789", lines: s });
  const [page] = await printedRows(await doc.save(), [1]);
  const text = page.map(item => item.str).join(" ");
  expect(text).toContain("SIMPLE ELECTIVE DEFERRALS - CODE S IN BOX 12");
  expect(page.filter(item => item.str === "2000")).toHaveLength(4);
});

// Box 12 code D is PA compensation (PA-40 IN 2025 page 12, "Contributions"), so PA-40 line 1a comes from Box 16
// (Box 1 plus the deferral) while the federal return keeps Box 1. The federal paper step admits the deferral only
// with Codex's confirmed traditional non-SIMPLE 401(k) plan record (federal/ordinary-w2-traditional-401k.yaml).
const commuterDeferralW2 = {
  box1: "49000.00", box5: "52000.00", box16: "52000.00", box12D: "3000.00", payroll: [{ sourceReference: "Fictional full-year PA worksite payroll",
    paidOn: "2025-12-31", serviceFrom: "2025-01-01", serviceThrough: "2025-12-31", grossCompensation: "52000.00", paServicesCompensation: "52000.00", outsidePAServicesCompensation: "0" }],
};

it("holds a 401k deferral W-2 at the identified federal paper step without the plan record", async () => {
  await expect(preparedWorkspace("nonresident-ny", undefined, { w2: commuterDeferralW2 }))
    .rejects.toThrow(/Review the plan type, annual deferrals and corrections on the employer plan record/);
});

// NY commuter: Box 1 49,000.00 + code D 3,000.00 = Box 5 = Box 16 52,000.00. PA-40 1a 52000; 52,000 x 3.07% =
// 1,596.40 -> 1,596; withheld 1,596.40 -> 1,596. Box 5 equals Box 16, so no W-2 RW (IN25 page 11 item 6).
it("prints Box 16 with the 401k deferral on the private PA-40 for a nonresident commuter after a save and reopen", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedWorkspace("nonresident-ny", undefined, { w2: commuterDeferralW2, traditional401k: true });
  try {
    const packet = await prepareSavedPennsylvaniaW2PaperPacket(prepared);
    expect(packet.lines).toMatchObject({ "1a": "52000", "9": "52000", "12": "1596", "13": "1596", "24": "1596", "28": "0", "29": "0" });
    expect(packet.w2rw).toBeUndefined();
    // The federal return from the same reopened interview keeps Box 1 on Form 1040 line 1a.
    const federal = prepareGuidedFederalOrdinaryPaperReturn(prepared.state);
    if (!federal) throw new Error("federal paper inputs expected");
    expect(calculateOrdinaryW2Form1040(federal.sources, federal.workpaper, prepared.observedThrough).lines["1a"]).toBe("49000");
    expect((await PDFDocument.load(packet.pa40)).getPageCount()).toBe(2);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

// Main's federal step also admits a non-SIMPLE 401(k) with designated Roth (codes D and AA, readTraditional401kPlan).
// NY commuter: Box 1 49,000.00 already includes the 1,000.00 Roth deferral (code AA, W-2/W-3 instructions 2026);
// code D 3,000.00 is outside it, so Box 5 = Box 16 = 49,000.00 + 3,000.00 = 52,000.00. PA counts every employee
// contribution (PA-40 IN 2025 p.12): 1a 52000; 1,596.40 -> 1,596; withheld 1,596. Form 1040 line 1a stays 49000.
it("prints the PA-40 for a commuter whose 401k has designated Roth code AA inside Box 1 and code D outside it", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedWorkspace("nonresident-ny", undefined, { w2: { ...commuterDeferralW2, box12AA: "1000.00" }, traditional401k: "roth" });
  try {
    const packet = await prepareSavedPennsylvaniaW2PaperPacket(prepared);
    expect(packet.lines).toMatchObject({ "1a": "52000", "9": "52000", "12": "1596", "13": "1596", "24": "1596", "28": "0", "29": "0" });
    expect(packet.w2rw).toBeUndefined();
    const federal = prepareGuidedFederalOrdinaryPaperReturn(prepared.state);
    if (!federal) throw new Error("federal paper inputs expected");
    expect(calculateOrdinaryW2Form1040(federal.sources, federal.workpaper, prepared.observedThrough).lines["1a"]).toBe("49000");
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

// Code DD is reported for information only and is never PA compensation (72 P.S. 7301(d)(vi); PA PIT Guide, Gross
// Compensation). The NY commuter's W-2 with DD 9,123.45 prints the same PA-40 as without it: 1a 52000, 12/13 1596.
it("prints the commuter's PA-40 unchanged by a Box 12 code DD health coverage amount", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedWorkspace("nonresident-ny", undefined, { box12DD: "9123.45" });
  try {
    expect(buildTaxInputFromGuidedData(prepared.state)?.w2s[0]?.box12CodeDD).toBe("9123.45");
    const packet = await prepareSavedPennsylvaniaW2PaperPacket(prepared);
    expect(packet.lines).toMatchObject({ "1a": "52000", "9": "52000", "12": "1596", "13": "1596", "24": "1596", "28": "0", "29": "0" });
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

// Inbound mover with a 401(k): Box 1 51,000.00 + code D 3,000.00 = Box 5 54,000.00; NY payroll 30,000 before the
// move; Box 16 24,000.00. W-2 RW: start A 51000, C 54000; line 2 (401(k)) 3000 in A and B; line 19a 30000 in B
// and C; finish A 54000, B 51,000 + 3,000 - 30,000 = 24000, C 54,000 - 30,000 = 24000. PA-40 1a 24000; 12 737.
it("prints the W-2 Reconciliation Worksheet with the 401k addition for a mover", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedWorkspace("inbound", undefined, { w2: { ...moverW2, box1: "51000.00", box12D: "3000.00" }, traditional401k: true });
  try {
    const packet = await prepareSavedPennsylvaniaW2PaperPacket(prepared);
    expect(packet.lines).toMatchObject({ "1a": "24000", "12": "737", "13": "737", "29": "0" });
    expect(packet.w2rw).toEqual({ startA: "51000", startC: "54000", additions: "3000", outsidePA: "30000", finishA: "54000", finishB: "24000", finishC: "24000" });
    expect((await PDFDocument.load(packet.pa40)).getPageCount()).toBe(3);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
});

// Adversarial review item 3, reviewer taxpayer 3: NY resident, all work in PA. Box 1 52,840.00, code D 3,170.40 (traditional
// 401(k)), Box 5 = PA Box 16 56,010.40, PA withheld 1,690.00; second row NY 52,840.00 with 1,980.40 withheld; NY tax paid
// 1,980.40. PA-40 IN 2025 pages 10 and 42: line 1a from the PA row. 56,010.40 -> 56,010; x 3.07% = 1,719.507 -> 1,720;
// line 13 1,690; line 26 = 30, paid by myPATH.
it("prints the NY commuter's PA-40 from a W-2 with a PA row and a NY row", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedWorkspace("nonresident-ny", "1980.40", {
    box17: "1690.00", traditional401k: true,
    w2: { box1: "52840.00", box5: "56010.40", box16: "56010.40", box12D: "3170.40", payroll: [{ sourceReference: "Fictional PA worksite payroll", paidOn: "2025-12-31",
      serviceFrom: "2025-01-01", serviceThrough: "2025-12-31", grossCompensation: "56010.40", paServicesCompensation: "56010.40", outsidePAServicesCompensation: "0" }] },
    remaining: balance("30"),
    secondStateRow: { state: "NY", stateId: "13000010", wages: "52840.00", withheld: "1980.40" },
  });
  try {
    const packet = await prepareSavedPennsylvaniaW2PaperPacket({ ...prepared, paper: { ...prepared.paper, payment: "mypath" as const } });
    expect(packet.lines).toMatchObject({ "1a": "56010", "9": "56010", "12": "1720", "13": "1690", "24": "1690", "26": "30", "28": "30" });
    expect(packet.wageStatements).toEqual([prepared.contents]);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
  }
}, 30_000);

