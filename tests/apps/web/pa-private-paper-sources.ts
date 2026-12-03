/** Fictional original sources shared by the private PA-40 paper cohort tests. Never production defaults. */
import { readFile } from "node:fs/promises";
import { PDFDocument, PDFName, StandardFonts } from "pdf-lib";
import { expect, vi } from "vitest";
import { buildGuidedW2SourceContext } from "@/lib/guided-interview-bridge";
import { loadGuidedFlowState, saveGuidedFlowState, type GuidedFlowState } from "@/lib/guided-interview-flow";
import { confirmGuidedW2StateLocalSources } from "@/lib/guided-w2-state-local-facts";
import { emptyGuidedPALocalEITDraft } from "@/lib/guided-pa-local-eit-sources";
import { W2_SOURCE_BOX12_FIELDS } from "@/lib/guided-w2-facts";
import { completeW2Entry } from "../../guided-interview/complete-facts";
import type { PrintedItem } from "../../pdf/printed-page-text";

export const needed = <T,>(value: T | null | undefined): T => {
  if (value == null) throw new Error("Expected complete fictional source");
  return value;
};

/** Boxes of one fictional annual W-2 Copy B. Boxes 3 and 5 equal Box 1 (no Box 12 amounts). */
export interface FictionalW2 {
  employer: string; ein: string; employerAddress: string;
  box1: string; box2: string; box4: string; box6: string; box5?: string;
  state: string; stateId: string; box16: string; box17: string;
  street: string; cityLine: string;
}

/** Draws the boxes on the IRS 2025 W-2 Copy B sample, like a scanned printed original. */
export async function drawOriginalW2(w: FictionalW2, name: string) {
  const official = await PDFDocument.load(await readFile(new URL("../../../sample-documents/downloads/irs-w2-2025.pdf", import.meta.url)));
  const doc = await PDFDocument.create();
  const [copyB] = await doc.copyPages(official, [3]);
  const page = doc.addPage(copyB);
  page.node.delete(PDFName.of("Annots"));
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const box5 = w.box5 ?? w.box1;
  for (const [str, x, y] of [
    ["111-22-3333", 155, 735], [w.ein, 40, 711], ["Jordan A", 40, 592], ["Example", 176, 592],
    [w.employer, 40, 684], [w.employerAddress, 40, 670], [w.street, 40, 570], [w.cityLine, 40, 558],
    [w.box1, 336, 711], [w.box2, 458, 711], [box5, 336, 688], [w.box4, 458, 688], [box5, 336, 664], [w.box6, 458, 664],
    [w.state, 40, 484], [w.stateId, 68, 484], [w.box16, 198, 484], [w.box17, 284, 484],
  ] as const) page.drawText(str, { x, y, font, size: 7 });
  const contents = await doc.save();
  return { contents, file: new File([Uint8Array.from(contents)], name, { type: "application/pdf" }) };
}

/** Enters one confirmed W-2 with its single printed state row into the guided W-2 section. */
export function enterGuidedW2(state: GuidedFlowState, index: number, w: FictionalW2) {
  const section = needed(state.sectionData["income-w2"]);
  const box5 = w.box5 ?? w.box1;
  const entry = { ...completeW2Entry, ...section.entries[0], sourceTaxYear: String(state.taxYear), employerName: w.employer, employerEin: w.ein,
    wages: w.box1, federalWithheld: w.box2, socialSecurityWages: box5, socialSecurityWithheld: w.box4, medicareWages: box5, medicareWithheld: w.box6,
    allocatedTips: "0", state: w.state, stateTaxReporting: "single" as const, stateWages: w.box16, stateWithheld: w.box17, localWages: "0", localTaxWithheld: "0" };
  for (const key of W2_SOURCE_BOX12_FIELDS) entry[key] = "0";
  delete entry.stateLocalSources;
  section.entries[index] = entry;
  entry.stateLocalSources = confirmGuidedW2StateLocalSources(needed(buildGuidedW2SourceContext(state)), index, {
    sourceTaxYear: state.taxYear, sourceReference: `Fictional physically reviewed W-2 from ${w.employer}`, sourceFactsConfirmed: false,
    owner: { accountHolder: "primary" }, currentUncorrectedNonvoidOriginalConfirmed: true, allOriginalBoxesKnownConfirmed: true,
    singleOriginalWithoutContinuationConfirmed: true, allOriginalPagesAndCopiesCheckedConfirmed: true,
    stateReporting: "single", localReporting: "none", legacyScalarProjection: "first_entered_rows", localRows: [],
    stateRows: [{ printedRow: 1, sourceReference: `Fictional actual ${w.state} row`, state: w.state, employerStateIDStatus: "reported",
      employerStateID: w.stateId, wages: w.box16, withheld: w.box17 }],
  });
}

/** Saves the guided interview through browser storage and reopens it, as a returning taxpayer would. */
export function saveAndReopen(workspaceId: string, state: GuidedFlowState) {
  const wires = new Map<string, string>();
  const storage = { getItem: (key: string) => wires.get(key) ?? null, setItem: (key: string, value: string) => wires.set(key, value),
    removeItem: (key: string) => wires.delete(key) } as Storage;
  expect(saveGuidedFlowState(storage, workspaceId, state)).toBe(true);
  return needed(loadGuidedFlowState(storage, workspaceId));
}

export const blankTemplate = (form: string) => readFile(new URL(`../../../forms/blank/2025/${form}.pdf`, import.meta.url));

/** The same saved return with an unfinished PA local EIT draft (only a source reference), which the PA-40 never reads. */
export function withUnfinishedLocalEITDraft<T extends { state: GuidedFlowState }>(prepared: T): T {
  const stateData = needed(prepared.state.sectionData["state-return"]);
  return { ...prepared, state: { ...prepared.state, sectionData: { ...prepared.state.sectionData,
    "state-return": { ...stateData, paLocalEITSources: { ...emptyGuidedPALocalEITDraft(2025), sourceReference: "Fictional unfinished local records" } } } } };
}

/** pdf-lib stamps the current time into each saved PDF, so packets compared byte for byte are prepared at one frozen instant. */
export async function atOneInstant<T>(run: () => Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date());
  try { return await run(); } finally { vi.useRealTimers(); }
}

export const paperPrint = { daytimeTelephone: "7175550138", suffix: "", paperIdentityConfirmed: true };

/** Counts printed strings inside one rectangle of a page. */
export const printedAt = (rows: PrintedItem[], value: string, x0: number, x1: number, y0: number, y1: number) =>
  rows.filter(({ str, transform: [, , , , x, y] }) => str === value && x >= x0 && x <= x1 && y >= y0 && y < y1).length;

/** PA-40 page 1 amount column rows (x 420-555): bottom y of each official line. */
export const page1Line = { "1a": 360, "1c": 318, "9": 144, "11": 101 } as const;
/** PA-40 page 2 amount column rows (x 420-557). */
export const page2Line = { "12": 686, "13": 664, "24": 425, "25": 403, "26": 382, "28": 340, "29": 317, "30": 296 } as const;
