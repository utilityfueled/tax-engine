/**
 * Spec: spec/state/oh-mover-paper.yaml. Identified (unredacted) 2025 Ohio paper for a mover into Ohio, a mover out of
 * Ohio and a New York nonresident, each from a saved and reopened interview. Expected cells were derived by hand from
 * the 2025 booklet before the run (the same amounts as the redacted review, tests/pdf/oh-mover-nonresident-official-review.test.ts).
 */
import { readFile } from "node:fs/promises";
import { closeSync, mkdtempSync, openSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { prepareSavedOhioW2PaperPacket } from "@/lib/saved-ohio-w2-paper-packet";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { required } from "../../fixtures/guided-oh-resident-credit-complete";
import { ohioPrivateMoverGuided, paperMoverIntoOhio, paperMoverIntoOhioInspector, paperMoverIntoOhioTwoEmployers, paperMoverOutOfOhio, paperMoverOutOfOhioTwoEmployers,
  paperNewYorkNonresident, type OhioMoverPaperShape } from "../../fixtures/oh-private-mover-guided";

import { prepareOhioMoverW2PaperPacket } from "@/pdf/ordinary-w2-paper-oh1040-mover";
import { reciprocalOhioWageFixture, explicitlyReplaceReciprocalW2, rebindReciprocalOuter } from "../../fixtures/oh-reciprocal-wage-sources";

const bundlePath = "forms/blank/2025/oh-it1040-bundle.pdf", nrcPath = "forms/blank/2025/oh-it-nrc.pdf";
const pages = [["bundle", 0], ["bundle", 1], ["bundle", 6], ["bundle", 7], ["bundle", 10], ["bundle", 11], ["nrc", 0]];
const person = { TP_FN: "JORDAN", TP_MI: "A", TP_LN: "EXAMPLE", TP_SSN: "111223333", L4_EXEMPT: "1", L2A: "", L2B: "" };

async function saved(shape: OhioMoverPaperShape, options: { nrc?: boolean; stateWithheld?: string } = {}) {
  // Save and reopen: the interview travels as its stored JSON.
  const reopened = required(parseGuidedFlowState(JSON.stringify(ohioPrivateMoverGuided(shape))));
  const workspace = createWorkspaceRecord("ohio-mover-paper");
  workspace.returnSummary.targetTaxYear = 2025;
  const ohio = required(shape.rows.find(row => row.state === "OH"));
  const paper = { firstName: "Jordan", middleInitial: "A", lastName: "Example", ssn: "111-22-3333", employerEin: "90-7000612",
    ohioEmployerID: ohio.id, wages: shape.wages, federalWithheld: shape.federalWithheld, stateWages: ohio.wages, stateWithheld: options.stateWithheld ?? ohio.withheld,
    street: shape.mailing.street, apartment: "", city: shape.mailing.city, state: shape.mailing.state, zip: shape.mailing.zip, telephone: "6145550174", confirmed: true };
  const result = await prepareSavedOhioW2PaperPacket({ state: reopened, workspace, observedThrough: "2026-04-01", cacheWorkspaceId: null, paper,
    template: await readFile(bundlePath), ...(options.nrc === false ? {} : { nrcTemplate: await readFile(nrcPath) }) });
  expect(JSON.stringify(reopened)).not.toContain("6145550174");
  return result;
}

function verify(packet: Uint8Array, status: "2" | "3", expected: Array<Record<string, string>>, pageList = pages) {
  const dir = mkdtempSync(join(tmpdir(), "oh-mover-paper-cells-"));
  const plan = join(dir, "plan.json");
  const printedPacket = join(dir, "packet.pdf");
  try {
    writeFileSync(plan, JSON.stringify({ pages: pageList, status, expected }), { flag: "wx", mode: 0o600 });
    writeFileSync(printedPacket, packet, { flag: "wx", mode: 0o600 });
    // A regular file gives the verifier EOF after the last PDF byte.
    const input = openSync(printedPacket, "r");
    try {
      execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? "python3", [
        "tests/pdf/verify-oh-mover-paper-cells.py", bundlePath, nrcPath, plan,
      ], { stdio: [input, "pipe", "pipe"], timeout: 5_000, killSignal: "SIGKILL" });
    } finally {
      closeSync(input);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

it("prints the identified part-year return for a move into Ohio from a saved interview", async () => {
  // VA 1/1-6/30, Ohio from 7/1. Line 1 61,000; exemption 2,150 (MAGI 40,001-80,000); line 5 58,850; tax 342 + 2.75% x
  // 32,800 = 1,244; IT NRC 1b 36,600 (Ohio-period pay), line 18 24,400, ratio .4000, credit 497.60 -> 498; line 10 746;
  // withholding (Ohio row only) 800; refund 54.
  const result = await saved(paperMoverIntoOhio);
  expect([result.refund, result.amountDue, result.pageCount, result.residency, result.otherState]).toEqual(["54", "0", 7, "part_year_resident", "VA"]);
  verify(result.packet, "2", [
    { ...person, ADDRESS1: "825 FICTIONAL RESIDENCE LANE", CITY: "COLUMBUS", STATE: "OH", ZIP: "43215", SD_NUM: "2503", COUNTY: "FRAN", PRIM_NON_RES_STATE: "VA",
      L1: "61000", L3: "61000", L4: "2150", L5: "58850", L7: "58850" },
    { TP_SSN1: "111223333", L8A: "1244", L8C: "1244", L9: "498", L10: "746", L13: "746", L14: "800", L17: "800", L19: "800", L20: "", L22: "", L23: "54", L26: "54" },
    { SchedC_L1: "1244", SchedC_L9: "0", SchedC_L10: "0", SchedC_L11: "1244" },
    { SchedC_L36: "0", SchedC_L37: "1244", SchedC_L38: "498", SchedC_L39: "0", SchedC_L40: "498" },
    { SchedW_A: "800", SchedW_B_L1_PS: "P", SchedW_B_L1_EIN: "907000612", SchedW_B_L1_OHID: "07100431", SchedW_B_L1_WAGE: "61000", SchedW_B_L1_FITW: "5000",
      SchedW_B_L1_OHWAGE: "36600", SchedW_B_L1_OHIT: "800", SchedW_B_L2_WAGE: "" },
    {},
    { ssn: "111223333", "prim-start": "07 01 25", "prim-end": "12 31 25", "1a": "61000", "1b": "36600", "9b": "36600", "10b": "0", "15b": "0",
      "16b": "61000", "17b": "36600", "18b": "24400", "19": ".4000", "20": "498" },
  ]);
  // The other state's W-2 row (VA 24,400 / 900) is not Ohio withholding; a Copy 2 that differs from the saved row holds.
  await expect(saved(paperMoverIntoOhio, { stateWithheld: "900" })).rejects.toThrow("W-2 Copy 2 number 1");
  await expect(saved(paperMoverIntoOhio, { nrc: false })).rejects.toThrow("IT NRC");
});

it("prints the reconciled seven-page mover return when no payment or refund will be exchanged", async () => {
  for (const [withholding, due, overpayment] of [["745", "1", ""], ["746", "0", ""], ["747", "", "1"]] as const) {
    const shape = structuredClone(paperMoverIntoOhio);
    required(shape.rows.find(row => row.state === "OH")).withheld = withholding;
    const result = await saved(shape);
    expect([result.amountDue, result.refund, result.pageCount]).toEqual(["0", "0", 7]);
    verify(result.packet, "2", [
      { ...person, L1: "61000", L5: "58850", PRIM_NON_RES_STATE: "VA" },
      { L8A: "1244", L9: "498", L13: "746", L14: withholding, L19: withholding,
        L20: due, L21: due ? "0" : "", L22: due, L23: overpayment, L26: overpayment },
      { SchedC_L1: "1244" }, { SchedC_L38: "498" },
      { SchedW_A: withholding, SchedW_B_L1_OHIT: withholding }, {},
      { "1a": "61000", "1b": "36600", "18b": "24400", "19": ".4000", "20": "498" },
    ]);
  }
});

it("prints the identified part-year return for a move out of Ohio with a balance due", async () => {
  // Ohio 1/1-7/31, NC from 8/1. Line 1 62,150; exemption 2,150; line 5 60,000; tax 342 + 2.75% x 33,950 = 1,275.63 ->
  // 1,276; IT NRC 1b 37,290, line 18 24,860, ratio .4000, credit 510.40 -> 510; line 10 766; withholding 700; due 66,
  // at most $500 so no IT/SD 2210 (R.C. 5747.09); overpayment lines blank.
  const result = await saved(paperMoverOutOfOhio);
  expect([result.refund, result.amountDue, result.pageCount, result.otherState]).toEqual(["0", "66", 7, "NC"]);
  verify(result.packet, "2", [
    { ...person, ADDRESS1: "200 FICTIONAL PINE ROAD", CITY: "RALEIGH", STATE: "NC", ZIP: "27601", SD_NUM: "2503", COUNTY: "FRAN", PRIM_NON_RES_STATE: "NC",
      L1: "62150", L3: "62150", L4: "2150", L5: "60000", L7: "60000" },
    { L8A: "1276", L8C: "1276", L9: "510", L10: "766", L13: "766", L14: "700", L17: "700", L19: "700", L20: "66", L21: "0", L22: "66", L23: "", L26: "" },
    { SchedC_L1: "1276", SchedC_L11: "1276" },
    { SchedC_L37: "1276", SchedC_L38: "510", SchedC_L40: "510" },
    { SchedW_A: "700", SchedW_B_L1_OHID: "07100432", SchedW_B_L1_WAGE: "62150", SchedW_B_L1_OHWAGE: "37290", SchedW_B_L1_OHIT: "700" },
    {},
    { "prim-start": "01 01 25", "prim-end": "07 31 25", "1a": "62150", "1b": "37290", "16b": "62150", "17b": "37290", "18b": "24860", "19": ".4000", "20": "510" },
  ]);
});

it("prints the identified nonresident return for a New York resident with Ohio-service wages", async () => {
  // NY all year; Ohio row 14,040 / 350. Line 1 70,200; exemption 2,150; line 5 68,050; tax 342 + 2.75% x 42,000 = 1,497;
  // IT NRC 1b 14,040, line 18 56,160, ratio .8000, credit 1,197.60 -> 1,198; line 10 299; withholding 350; refund 51.
  // Booklet printed page 15: a nonresident enters school district 9999 and no county; Part B and the dates stay blank.
  const result = await saved(paperNewYorkNonresident);
  expect([result.refund, result.amountDue, result.pageCount, result.residency, result.otherState]).toEqual(["51", "0", 7, "nonresident", "NY"]);
  verify(result.packet, "3", [
    { ...person, CITY: "BUFFALO", STATE: "NY", ZIP: "14202", SD_NUM: "9999", COUNTY: "", PRIM_NON_RES_STATE: "NY",
      L1: "70200", L3: "70200", L4: "2150", L5: "68050", L7: "68050" },
    { L8A: "1497", L9: "1198", L10: "299", L14: "350", L19: "350", L20: "", L23: "51", L26: "51" },
    { SchedC_L1: "1497", SchedC_L11: "1497" },
    { SchedC_L37: "1497", SchedC_L38: "1198", SchedC_L40: "1198" },
    { SchedW_A: "350", SchedW_B_L1_OHID: "07100433", SchedW_B_L1_WAGE: "70200", SchedW_B_L1_OHWAGE: "14040", SchedW_B_L1_OHIT: "350" },
    {},
    { "prim-start": "", "prim-end": "", "1a": "70200", "1b": "14040", "10b": "", "15b": "", "16b": "70200", "17b": "14040", "18b": "56160", "19": ".8000", "20": "1198" },
  ]);
});

it("prints a move to a reciprocity state whose later job was there like any other move out (no Schedule of Adjustments)", async () => {
  // Ohio to Indiana 8/1, the Indiana-period pay for Indiana work (no Ohio pay while an Indiana resident): line 14 is 0, so
  // the amounts are the North Carolina mover's (line 1 62,150; tax 1,276; IT NRC .4000, 510; 766; 66 due) and no
  // Schedule of Adjustments page is added.
  const shape: OhioMoverPaperShape = { ...paperMoverOutOfOhio, periods: [{ from: "2025-01-01", to: "2025-07-31", domicileState: "OH" },
    { from: "2025-08-01", to: "2025-12-31", domicileState: "IN" }], rows: [{ state: "OH", id: "07100432", wages: "37290", withheld: "700" },
    { state: "IN", id: "71000432", wages: "24860", withheld: "1000" }],
    mailing: { street: "40 FICTIONAL MAPLE COURT", city: "Indianapolis", state: "IN", zip: "46204" } };
  const result = await saved(shape);
  expect([result.refund, result.amountDue, result.pageCount, result.otherState]).toEqual(["0", "66", 7, "IN"]);
  verify(result.packet, "2", [
    { ...person, L1: "62150", L3: "62150", L4: "2150", L5: "60000", PRIM_NON_RES_STATE: "IN" },
    { L8A: "1276", L9: "510", L10: "766", L14: "700", L20: "66", L22: "66", L26: "" }, {}, { SchedC_L38: "510", SchedC_L40: "510" },
    { SchedW_A: "700", SchedW_B_L1_OHWAGE: "37290", SchedW_B_L1_OHIT: "700" }, {},
    { "1a": "62150", "1b": "37290", "18b": "24860", "19": ".4000", "20": "510" },
  ]);
});

/** Ohio to Pittsburgh 8/1 with the Ohio job all year (the employer kept withholding Ohio tax, 1,200 for the year). */
const paperMoverToPennsylvaniaWorkInOhio: OhioMoverPaperShape = { ...paperMoverOutOfOhio,
  periods: [{ from: "2025-01-01", to: "2025-07-31", domicileState: "OH" }, { from: "2025-08-01", to: "2025-12-31", domicileState: "PA" }],
  rows: [{ state: "OH", id: "07100434", wages: "62150", withheld: "1200" }, { state: "PA", id: "71000434", wages: "24860", withheld: "763.20" }],
  nonresidentOhioWages: "24860", mailing: { street: "7 FICTIONAL RIVER STREET", city: "Pittsburgh", state: "PA", zip: "15222" } };
delete paperMoverToPennsylvaniaWorkInOhio.balanceDue;

it("prints the Schedule of Adjustments page for a move to Pennsylvania with the Ohio job kept (reciprocity wages, line 14)", async () => {
  // Booklet p.20 line 14: "Enter compensation amounts earned in Ohio during the portion of the year that you were a resident
  // of ... Pennsylvania" = 24,860; line 47 24,860 = IT 1040 line 2b. Ohio AGI 62,150 - 24,860 = 37,290; exemption 2,400
  // (MAGI at most 40,000); line 5 34,890; tax 342 + 0.0275 x 8,840 = 585.10 -> 585; exemption credit 0 (34,890 is not less
  // than 30,000). IT NRC p.35: "Do not enter in Column B any compensation deducted on lines 14 ..." so 1b 37,290, line 18 0,
  // ratio .0000, credit 0. Line 10 585; withholding 1,200 (the Ohio row); refund 615. Pages in booklet p.5 order: IT 1040,
  // Schedule of Adjustments, Schedule of Credits, Schedule of Withholding, IT NRC.
  const result = await saved(paperMoverToPennsylvaniaWorkInOhio);
  expect([result.refund, result.amountDue, result.pageCount, result.otherState]).toEqual(["615", "0", 9, "PA"]);
  verify(result.packet, "2", [
    { ...person, L2B: "24860", ADDRESS1: "7 FICTIONAL RIVER STREET", CITY: "PITTSBURGH", STATE: "PA", ZIP: "15222", PRIM_NON_RES_STATE: "PA",
      L1: "62150", L3: "37290", L4: "2400", L5: "34890", L7: "34890" },
    { L8A: "585", L9: "0", L10: "585", L14: "1200", L20: "", L23: "615", L26: "615" },
    { SchedA_L1: "", SchedA_L13: "", SchedA_L14: "24860" }, { SchedA_L47: "24860" },
    { SchedC_L9: "0", SchedC_L10: "0" }, { SchedC_L37: "585", SchedC_L38: "0", SchedC_L40: "0" },
    { SchedW_A: "1200", SchedW_B_L1_OHID: "07100434", SchedW_B_L1_WAGE: "62150", SchedW_B_L1_OHWAGE: "62150", SchedW_B_L1_OHIT: "1200", SchedW_B_L2_WAGE: "" }, {},
    { "prim-start": "01 01 25", "prim-end": "07 31 25", "1a": "62150", "1b": "37290", "16b": "37290", "17b": "37290", "18b": "0", "19": ".0000", "20": "0" },
  ], [["bundle", 0], ["bundle", 1], ["bundle", 2], ["bundle", 3], ["bundle", 6], ["bundle", 7], ["bundle", 10], ["bundle", 11], ["nrc", 0]]);
});

it("serves the exact 2025 IT NRC blank to the private paper form", async () => {
  const { rehearsalBlankFile } = await import("@/lib/private-paper-rehearsal");
  expect(rehearsalBlankFile("2025", "oh-it-nrc")).toEqual(["2025", "oh-it-nrc.pdf"]);
  expect(rehearsalBlankFile("2026", "oh-it-nrc")).toBeNull();
});

it("prints the identified part-year return for a mover with a Virginia employer and a Columbus employer from a saved interview", async () => {
  // Same amounts as the one-W-2 mover: line 1 24,400 + 36,600 = 61,000; tax 1,244; IT NRC 1a 61,000, 1b 36,600, .4000, 498;
  // 746; refund 54. The Virginia W-2 has no Ohio row, so only the Columbus W-2's Ohio Copy 2 is entered and listed on
  // Schedule W (row 1); the VA withholding 900 is not Ohio withholding.
  const shape = paperMoverIntoOhioTwoEmployers, columbus = required(required(shape.statements?.[1]).rows[0]);
  const reopened = required(parseGuidedFlowState(JSON.stringify(ohioPrivateMoverGuided(shape))));
  const workspace = createWorkspaceRecord("ohio-mover-two-employers");
  workspace.returnSummary.targetTaxYear = 2025;
  const paper = { firstName: "Jordan", middleInitial: "A", lastName: "Example", ssn: "111-22-3333", employerEin: "90-7000615", ohioEmployerID: columbus.id,
    wages: "36600", federalWithheld: "3000", stateWages: columbus.wages, stateWithheld: columbus.withheld,
    street: shape.mailing.street, apartment: "", city: shape.mailing.city, state: shape.mailing.state, zip: shape.mailing.zip, telephone: "6145550174", confirmed: true };
  const args = { state: reopened, workspace, observedThrough: "2026-04-01", cacheWorkspaceId: null, paper,
    template: await readFile(bundlePath), nrcTemplate: await readFile(nrcPath) };
  const result = await prepareSavedOhioW2PaperPacket(args);
  expect([result.refund, result.amountDue, result.pageCount]).toEqual(["54", "0", 7]);
  verify(result.packet, "2", [
    { L1: "61000", L5: "58850", PRIM_NON_RES_STATE: "VA" }, { L8A: "1244", L9: "498", L10: "746", L14: "800", L26: "54" }, {}, { SchedC_L38: "498" },
    { SchedW_A: "800", SchedW_B_L1_EIN: "907000615", SchedW_B_L1_OHID: "07100415", SchedW_B_L1_WAGE: "36600", SchedW_B_L1_FITW: "3000",
      SchedW_B_L1_OHWAGE: "36600", SchedW_B_L1_OHIT: "800", SchedW_B_L2_WAGE: "" }, {},
    { "1a": "61000", "1b": "36600", "18b": "24400", "19": ".4000", "20": "498" },
  ]);
  // Entering the Virginia W-2 as a second Ohio Copy 2 holds.
  await expect(prepareSavedOhioW2PaperPacket({ ...args, paper: { ...paper, additionalCopies: [{ employerEin: "90-7000614", ohioEmployerID: "71000414",
    wages: "24400", federalWithheld: "2000", stateWages: "24400", stateWithheld: "900" }] } })).rejects.toThrow("each W-2 with an Ohio row");
});

/** Saved two-employer mover: only the W-2 with an Ohio row has an Ohio Copy 2 (booklet p.17: the Schedule of Withholding
 * lists "only income statements (W-2, W-2G, 1099) reporting Ohio income tax withheld" and the filer places "copies of your
 * income statements after the last page of your return"; a W-2 with only the other state's row is neither listed nor
 * attached). Its wages are in line 1 and IT NRC column A, not column B. */
async function savedTwoEmployers(shape: OhioMoverPaperShape, ohioIndex: number) {
  const statement = required(shape.statements?.[ohioIndex]), ohio = required(statement.rows[0]);
  const reopened = required(parseGuidedFlowState(JSON.stringify(ohioPrivateMoverGuided(shape))));
  const workspace = createWorkspaceRecord("ohio-mover-two-employers-" + ohioIndex);
  workspace.returnSummary.targetTaxYear = 2025;
  const paper = { firstName: "Jordan", middleInitial: "A", lastName: "Example", ssn: "111-22-3333", employerEin: statement.ein, ohioEmployerID: ohio.id,
    wages: statement.wages, federalWithheld: statement.federalWithheld, stateWages: ohio.wages, stateWithheld: ohio.withheld,
    street: shape.mailing.street, apartment: "", city: shape.mailing.city, state: shape.mailing.state, zip: shape.mailing.zip, telephone: "6145550174", confirmed: true };
  return prepareSavedOhioW2PaperPacket({ state: reopened, workspace, observedThrough: "2026-04-01", cacheWorkspaceId: null, paper,
    template: await readFile(bundlePath), nrcTemplate: await readFile(nrcPath) });
}

it("prints the identified return for the inspector's mover: old Virginia job 90-7000703, new Columbus job 90-7000704 (D1)", async () => {
  // The inspector's direct call threw "Confirm your original 2025 Ohio W-2 Copy 2 number 1 ..." at 4cc5e07e; 731e0e7c admits
  // a W-2 with only the other state's row. Line 1 61,000; tax 1,244; IT NRC 1a 61,000, 1b 36,600, .4000, 498; 746; refund 54.
  const result = await savedTwoEmployers(paperMoverIntoOhioInspector, 1);
  expect([result.refund, result.amountDue, result.pageCount, result.otherState]).toEqual(["54", "0", 7, "VA"]);
  verify(result.packet, "2", [
    { L1: "61000", L5: "58850", PRIM_NON_RES_STATE: "VA" }, { L8A: "1244", L9: "498", L10: "746", L14: "800", L26: "54" }, {}, { SchedC_L38: "498" },
    { SchedW_A: "800", SchedW_B_L1_EIN: "907000704", SchedW_B_L1_OHID: "07100704", SchedW_B_L1_WAGE: "36600", SchedW_B_L1_OHWAGE: "36600",
      SchedW_B_L1_OHIT: "800", SchedW_B_L2_WAGE: "" }, {},
    { "1a": "61000", "1b": "36600", "18b": "24400", "19": ".4000", "20": "498" },
  ]);
});

it("prints the identified part-year return for a mover out of Ohio with a Columbus employer and then a North Carolina employer", async () => {
  // Mirror of the mover in, same amounts as the one-W-2 mover out: line 1 37,290 + 24,860 = 62,150; exemption 2,150; line 5
  // 60,000; tax 342 + 0.0275 x 33,950 = 1,275.63 -> 1,276; IT NRC 1b 37,290, ratio 24,860 / 62,150 = .4000, credit 510.4 -> 510;
  // line 10 766; Ohio withholding 700 (Ohio W-2 only; the NC 1,000 is not Ohio withholding); balance 66 paid with the return.
  const result = await savedTwoEmployers(paperMoverOutOfOhioTwoEmployers, 0);
  expect([result.refund, result.amountDue, result.pageCount, result.otherState]).toEqual(["0", "66", 7, "NC"]);
  verify(result.packet, "2", [
    { L1: "62150", L3: "62150", L4: "2150", L5: "60000", PRIM_NON_RES_STATE: "NC" },
    { L8A: "1276", L9: "510", L10: "766", L14: "700", L20: "66", L22: "66", L26: "" }, {}, { SchedC_L38: "510", SchedC_L40: "510" },
    { SchedW_A: "700", SchedW_B_L1_EIN: "907000705", SchedW_B_L1_OHID: "07100705", SchedW_B_L1_WAGE: "37290", SchedW_B_L1_OHWAGE: "37290",
      SchedW_B_L1_OHIT: "700", SchedW_B_L2_WAGE: "" }, {},
    { "prim-start": "01 01 25", "prim-end": "07 31 25", "1a": "62150", "1b": "37290", "18b": "24860", "19": ".4000", "20": "510" },
  ]);
});

it("still refuses a full-year resident of a reciprocity state on the identified mover paper", async () => {
  // A full-year Pennsylvania resident with Ohio pay uses the reciprocal method (IT 1040 with line 14 for the whole year
  // and the IT NRC), which this paper path does not print.
  const shape: OhioMoverPaperShape = { ...paperNewYorkNonresident, periods: [{ from: "2025-01-01", to: "2025-12-31", domicileState: "PA" }],
    rows: [{ state: "PA", id: "71000435", wages: "70200", withheld: "2155.14" }, { state: "OH", id: "07100435", wages: "14040", withheld: "350" }],
    mailing: { street: "9 FICTIONAL HILL ROAD", city: "Erie", state: "PA", zip: "16501" } };
  await expect(saved(shape)).rejects.toThrow("not a reciprocity state");
});

async function paCommuterPacket() {
  const originals = reciprocalOhioWageFixture("60000.25", "2000.60", false);
  const w2 = required(originals.input.w2s[0]);
  const stateRows = required(w2.stateLocalSources).stateRows;
  required(stateRows.find(row => row.state === "PA")).withheld = "1842.01";
  w2.stateTaxWithheld = "1842.01"; // PA is the first printed state row. Schedule W must use Ohio's row.
  required(stateRows.find(row => row.state === "OH")).employerStateID = "51667788";
  explicitlyReplaceReciprocalW2(originals);
  return {
    input: originals.input, template: await readFile(bundlePath), nrcTemplate: await readFile(nrcPath),
    paper: { firstName: "Casey", middleInitial: "", lastName: "Reciprocal", ssn: "900-70-0611", employerEin: "90-7000611", ohioEmployerID: "51667788",
      wages: "60000.25", federalWithheld: "0", stateWages: "60000.25", stateWithheld: "2000.60", street: "611 Fictional Source Lane",
      apartment: "", city: "Pittsburgh", state: "PA", zip: "15201", telephone: "4125550123", confirmed: true }
  };
}

it("prints the Pennsylvania resident's identified Ohio reciprocal wage refund and IT NRC", async () => {
  const args = await paCommuterPacket();
  const result = await prepareOhioMoverW2PaperPacket(args);
  expect([result.refund, result.amountDue, result.pageCount, result.residency, result.otherState]).toEqual(["2001", "0", 9, "nonresident", "PA"]);
  verify(result.packet, "3", [
    { TP_SSN: "900700611", TP_FN: "CASEY", TP_LN: "RECIPROCAL", SD_NUM: "9999", PRIM_NON_RES_STATE: "PA", STATE: "PA", L1: "60000", L2B: "60000", L3: "0", L5: "0" },
    { TP_SSN1: "900700611", L8A: "0", L9: "20", L10: "0", L14: "2001", L26: "2001" },
    { SchedA_L14: "60000" }, { SchedA_L47: "60000" }, { SchedC_L9: "20" }, { SchedC_L38: "0", SchedC_L40: "20" },
    { SchedW_A: "2001", SchedW_B_L1_OHID: "51667788", SchedW_B_L1_WAGE: "60000", SchedW_B_L1_OHWAGE: "60000", SchedW_B_L1_OHIT: "2001" }, {},
    { ssn: "900700611", "prim-start": "", "prim-end": "", "1a": "60000", "1b": "0", "16b": "0", "17b": "0", "18b": "0", "19": ".0000", "20": "0" }
  ], [["bundle",0],["bundle",1],["bundle",2],["bundle",3],["bundle",6],["bundle",7],["bundle",10],["bundle",11],["nrc",0]]);
});

it("holds a PA commuter with other Ohio-source income or incomplete employment originals", async () => {
  const gambling = await paCommuterPacket();
  gambling.input.formW2G = [{ payer: "Fictional Ohio Lottery", accountHolder: "primary", reportableWinnings: "5000",
    federalWithheld: "0", state: "OH", stateWinnings: "5000", winningsCategory: "other_gambling" }];
  rebindReciprocalOuter({ input: gambling.input, facts: required(gambling.input.ohioResidency), payments: required(gambling.input.ohioPayments) });
  await expect(prepareOhioMoverW2PaperPacket(gambling)).rejects.toThrow(/other income originals/);
  const args = await paCommuterPacket();
  const source = required(args.input.ohioResidency?.reciprocalWageSources);
  source.noOtherIncomeOrAdjustmentsConfirmed = false;
  await expect(prepareOhioMoverW2PaperPacket(args)).rejects.toThrow();
  const fresh = await paCommuterPacket();
  required(fresh.input.ohioResidency?.reciprocalWageSources).payrollRows.pop();
  await expect(prepareOhioMoverW2PaperPacket(fresh)).rejects.toThrow();
});

it("prints a December reciprocal withholding refund and holds later or unsubstantiated claims", async () => {
  const args = await paCommuterPacket();
  const account = required(args.input.ohioPayments);
  const setDate = (date: string) => { account.currentTiming = { kind: "expected", asOfDate: date, expectedDate: date }; };
  setDate("2026-12-03");
  expect((await prepareOhioMoverW2PaperPacket(args)).refund).toBe("2001");
  setDate("2030-04-16");
  await expect(prepareOhioMoverW2PaperPacket(args)).rejects.toThrow();
  setDate("2026-12-03");
  required(args.input.ohioResidency?.reciprocalWageSources).noSpecialCompensationConfirmed = false;
  await expect(prepareOhioMoverW2PaperPacket(args)).rejects.toThrow();
});
