/** Spec: spec/state/pa-ordinary-w2-private-paper.yaml. Expected amounts were hand-derived before product output. */
import { readFile } from "node:fs/promises";
import { bytesToHex } from "@noble/hashes/utils.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { PDFDocument, PDFName, StandardFonts } from "pdf-lib";
import { expect, it } from "vitest";
import { buildGuidedW2SourceContext, buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { loadGuidedFlowState, saveGuidedFlowState } from "@/lib/guided-interview-flow";
import { confirmGuidedFederalOrdinaryPaperDraft } from "@/lib/guided-federal-ordinary-paper-sources";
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

async function originalW2(shape: keyof typeof w2Amounts, boxes: Partial<{ box1: string; box16: string }> = {}) {
  const a = w2Amounts[shape];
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
    [boxes.box1 ?? a.wages, 336, 711], [a.federal, 458, 711], [a.wages, 336, 688], [a.ss, 458, 688],
    [a.wages, 336, 664], [a.medicare, 458, 664], ["PA", 40, 484], [stateId, 68, 484],
    [boxes.box16 ?? a.wages, 198, 484], [a.pa, 284, 484],
  ] as const) page.drawText(str, { x, y, font, size: 7 });
  const contents = await doc.save();
  return { contents, file: new File([Uint8Array.from(contents)], `Fictional-${shape}-2025-W-2.pdf`, { type: "application/pdf" }) };
}

async function preparedWorkspace(shape: keyof typeof w2Amounts, homeStateTaxPaid?: string) {
  const a = w2Amounts[shape];
  const state = ordinaryW2Interview(2025);
  state.segmentation.stateCode = "PA";
  const person = needed(state.sectionData["personal-info"]);
  Object.assign(person, { addressLine1: a.street, addressLine2: "", city: a.city, state: a.state, zip: a.zip });
  const entry = needed(needed(state.sectionData["income-w2"]).entries[0]);
  Object.assign(entry, { wages: a.wages, federalWithheld: a.federal, socialSecurityWages: a.wages, socialSecurityWithheld: a.ss,
    medicareWages: a.wages, medicareWithheld: a.medicare, allocatedTips: "0", state: "PA", stateTaxReporting: "single",
    stateWages: a.wages, stateWithheld: a.pa, localWages: "0", localTaxWithheld: "0" });
  for (const key of W2_SOURCE_BOX12_FIELDS) entry[key] = "0";
  entry.stateLocalSources = confirmGuidedW2StateLocalSources(needed(buildGuidedW2SourceContext(state)), 0, {
    sourceTaxYear: 2025, sourceReference: "Fictional physically reviewed PA W-2", sourceFactsConfirmed: false,
    owner: { accountHolder: "primary" }, currentUncorrectedNonvoidOriginalConfirmed: true, allOriginalBoxesKnownConfirmed: true,
    singleOriginalWithoutContinuationConfirmed: true, allOriginalPagesAndCopiesCheckedConfirmed: true,
    stateReporting: "single", localReporting: "none", legacyScalarProjection: "first_entered_rows", localRows: [],
    stateRows: [{ printedRow: 1, sourceReference: "Fictional actual PA row", state: "PA", employerStateIDStatus: "reported",
      employerStateID: stateId, wages: a.wages, withheld: a.pa }],
  });
  const base = TaxYearInputSchema.parse(needed(buildTaxInputFromGuidedData(state)));
  const { input: fixtureInput, facts, sources } = paMoverNonresidentFixture(shape);
  facts.timing.asOfDate = "2026-04-10";
  const paResidencySources = confirmGuidedPAResidencySources(base, fixtureInput.paResidencySources);
  const current = { ...base, paResidencySources };
  const paOrdinaryReturnFacts = confirmGuidedPAOrdinaryReturnFacts(current, facts, person);
  const t = base.taxpayer.primary;
  const [home] = sources.otherStateTaxes.jurisdictions;
  const paOrdinaryReturnCompletionSources = confirmGuidedPAOrdinaryReturnCompletionSources(current, {
    ...sources, otherStateTaxes: { ...sources.otherStateTaxes, status: homeStateTaxPaid ? "actual_payments" : "none_paid",
      jurisdictions: [{ ...needed(home), accountName: `${t.firstName} ${t.lastName}`, accountSsn: t.ssn, completeThroughDate: "2026-04-10",
        taxPaid: homeStateTaxPaid ?? "0", incomeTaxWithheld: "0" }] },
  }, paOrdinaryReturnFacts);
  state.sectionData["state-return"] = { stateEstimatedPayments: [], additionalStateWithholding: "", paResidencySources,
    paOrdinaryReturnFacts, paOrdinaryReturnCompletionSources };
  const { contents, file } = await originalW2(shape);
  const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord(`private-pa-${shape}`), await prepareUploadableFiles([file]));
  const { id: documentId } = needed(workspace.documents[0]);
  await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId, file }]);
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {
    ...ordinaryW2PaperFacts(2025), occupation: "Office clerk", copyBDelivery: "uploaded-original", copyBDocumentId: documentId,
  }, { documentId, sha256: bytesToHex(sha256(contents)) });
  const wires = new Map<string, string>();
  const storage = { getItem: (key: string) => wires.get(key) ?? null, setItem: (key: string, value: string) => wires.set(key, value),
    removeItem: (key: string) => wires.delete(key) } as Storage;
  expect(saveGuidedFlowState(storage, workspace.id, state)).toBe(true);
  return { workspace, state: needed(loadGuidedFlowState(storage, workspace.id)), contents, documentId,
    cacheWorkspaceId: workspace.id, template: await readFile(new URL("../../../forms/blank/2025/pa-40.pdf", import.meta.url)),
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

it("holds a part-year W-2 whose Pennsylvania wages need the W-2 Reconciliation Worksheet", async () => {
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
