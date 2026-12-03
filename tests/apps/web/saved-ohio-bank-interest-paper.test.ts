/** Spec: spec/state/oh-ordinary-interest-retirement-official-review.yaml#identified-resident-bank-interest. */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { prepareSavedBankInterestPaperPacket } from "@/lib/saved-bank-interest-paper-packet";
import { confirmGuidedFederalOrdinaryPaperDraft } from "@/lib/guided-federal-ordinary-paper-sources";
import { printedRows } from "../../pdf/printed-page-text";
import { calculateFederalTax } from "@/engine/federal";
import { calculateOhioResidentReturnFromFederal } from "@/engine/state/oh-engine";
import { TaxYearInputSchema } from "@/models/inputs";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { buildGuidedStateOriginals } from "@/lib/guided-state-engine-inputs";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { prepareSavedOhioW2PaperPacket } from "@/lib/saved-ohio-w2-paper-packet";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { required } from "../../fixtures/guided-oh-resident-credit-complete";
import { ohioBankCopy2, ohioPrivateBankGuided } from "../../fixtures/oh-private-bank-interest-guided";

const templatePath = "forms/blank/2025/oh-it1040-bundle.pdf";
const workspace = createWorkspaceRecord("oh-resident-bank");
workspace.returnSummary.targetTaxYear = 2025;
const args = { workspace, observedThrough: "2026-04-01", cacheWorkspaceId: null, template: readFileSync(templatePath), paper: ohioBankCopy2 };

function verifyOhioCells(packet: Uint8Array, agi: string, exemption: string, taxable: string, tax: string,
  withholding: string, due: string, refund: string) {
  const dir = mkdtempSync(join(tmpdir(), "oh-bank-cells-"));
  const plan = join(dir, "plan.json");
  try {
    writeFileSync(plan, JSON.stringify({ pages: [0, 1, 10, 11], expected: [
      { TP_FN: "JORDAN", TP_SSN: "111223333", L1: agi, L3: agi, L4: exemption, L5: taxable, L7: taxable },
      { L8C: tax, L13: tax, L14: withholding, L19: withholding, L20: due, L22: due, L23: refund, L26: refund },
      { SchedW_A: withholding, SchedW_B_L1_EIN: "907000612", SchedW_B_L1_WAGE: "35000", SchedW_B_L1_FITW: "2000",
        SchedW_B_L1_OHWAGE: "35000", SchedW_B_L1_OHIT: withholding, SchedW_B_L2_EIN: "" }, { TP_SSN1: "111223333" },
    ] }));
    execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? "python3", ["tests/pdf/verify-oh-paper-cells.py", templatePath, plan], { input: packet });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

it("prints the identified Ohio bank return before and after reopening", async () => {
  for (const [wages, interest, agi, exemption, taxable, tax, due] of [
    ["35000", "5000", "40000", "2400", "37600", "660", "60"],
    ["35000", "5001", "40001", "2150", "37851", "667", "67"],
    ["35000.49", "5000.49", "40000", "2400", "37600", "660", "60"],
  ] as const) {
    const fresh = ohioPrivateBankGuided(interest, due, wages);
    for (const state of [fresh, required(parseGuidedFlowState(JSON.stringify(fresh)))]) {
      const federal = await prepareSavedBankInterestPaperPacket({ ...args, state, template: readFileSync("forms/blank/2025/f1040.pdf"),
        scheduleBTemplate: readFileSync("forms/blank/2025/f1040sb.pdf") });
      const front = required((await printedRows(federal.form1040, [1]))[0]);
      const cell = (bottom: number) => front.filter(({ transform: [,,,, x, y] }) => x >= 504 && x < 576 && y >= bottom && y < bottom + 11.5)
        .map(item => item.str.trim()).join("");
      expect([cell(330), cell(210), cell(30)]).toEqual(["35000", interest === "5001" ? "5001" : "5000", agi]);
      expect(federal.scheduleB).toBeDefined();
      const result = await prepareSavedOhioW2PaperPacket({ ...args, state, paper: { ...args.paper, wages, stateWages: wages } });
      expect([result.amountDue, result.refund, result.pageCount]).toEqual([due, "0", 4]);
      verifyOhioCells(result.packet, agi, exemption, taxable, tax, "600", due, "");
    }
  }
}, 30_000);

it("prints a late full-year resident refund with the current bank and tax account originals", async () => {
  const fresh = ohioPrivateBankGuided("5001", null, "35000", "1000");
  for (const state of [fresh, required(parseGuidedFlowState(JSON.stringify(fresh)))]) {
    const result = await prepareSavedOhioW2PaperPacket({ ...args, state, paper: { ...args.paper, stateWithheld: "1000" }, observedThrough: "2026-12-03" });
    expect([result.refund, result.amountDue]).toEqual(["333", "0"]);
    verifyOhioCells(result.packet, "40001", "2150", "37851", "667", "1000", "", "333");
  }
});

it("holds changed statements, unsupported boxes and an unreconciled payment", async () => {
  const base = ohioPrivateBankGuided("5001", "67");
  for (const change of [{ interestIncome: "5001.01" }, { payer: "Changed bank" }, { sourceTaxYear: "2026" },
    { accountHolder: "spouse" as const }, { stateWithheld: "1", stateTaxReporting: "single" as const }]) {
    const state = structuredClone(base);
    Object.assign(required(state.sectionData["income-investments"]?.interestEntries[0]), change);
    await expect(prepareSavedOhioW2PaperPacket({ ...args, state })).rejects.toThrow(/confirm.*1099-INT/i);
  }
  const duplicate = structuredClone(base);
  const entries = required(duplicate.sectionData["income-investments"]).interestEntries;
  entries.push(structuredClone(required(entries[0])));
  await expect(prepareSavedOhioW2PaperPacket({ ...args, state: duplicate })).rejects.toThrow(/1099-INT/);
  for (const box of ["earlyWithdrawalPenalty", "usSavingsBondInterest"] as const) {
    const state = structuredClone(base);
    required(state.sectionData["income-investments"]?.interestEntries[0])[box] = "10";
    const draft = required(state.federalOrdinaryPaperDraft);
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {
      ...draft, ...(box === "earlyWithdrawalPenalty" ? { cdPenalty: { recipientTinLastFour: "3333", bankTimeDepositConfirmed: true } } :
        { treasuryInterest: { reportingHistoryReference: "Annual statements", recipientTinLastFour: "3333", noPreviouslyReportedInterest: true, entireBox3TaxableThisYear: true } }),
    });
    await expect(prepareSavedOhioW2PaperPacket({ ...args, state })).rejects.toThrow(/Box 1 only/);
  }
  await expect(prepareSavedOhioW2PaperPacket({ ...args, state: ohioPrivateBankGuided("5000", "59") })).rejects.toThrow(/payment|balance/i);
});

it("the Ohio calculation uses the same two reported federal amounts as the filing copies", () => {
  const state = ohioPrivateBankGuided("5000.49", "60", "35000.49");
  const input = buildGuidedStateOriginals(TaxYearInputSchema.parse(required(buildTaxInputFromGuidedData(state))), state);
  const ohio = calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: calculateFederalTax(input) });
  expect([ohio.it1040.line1_federalAgi.toFixed(0), ohio.it1040.line22_totalAmountDue.toFixed(0)]).toEqual(["40000", "60"]);
});


// Spec: spec/federal/ordinary-bank-paper-original.yaml
it("checks the exact uploaded bank Copy B again before releasing the Ohio return", async () => {
  const { selectPrintedBank, printedBank } = await import("../../fixtures/ordinary-bank-copy-b");
  const { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } = await import("@/lib/workspace-document-file-cache");
  const workspace = createWorkspaceRecord("ohio-single-bank-upload");
  workspace.returnSummary.targetTaxYear = 2025;
  try {
    const state = await selectPrintedBank(ohioPrivateBankGuided("5000", "60"), workspace);
    const input = { ...args, workspace, cacheWorkspaceId: workspace.id, state };
    const packet = await prepareSavedOhioW2PaperPacket(input);
    expect(packet.amountDue).toBe("60");
    await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId: "verified-bank-copy", file: await printedBank("4999.99") }]);
    await expect(prepareSavedOhioW2PaperPacket(input)).rejects.toThrow(/has changed/);
  } finally { await deleteCachedWorkspaceDocumentFiles(workspace.id); }
});
