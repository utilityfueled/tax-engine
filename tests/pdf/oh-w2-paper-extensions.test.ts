/** Spec: spec/state/oh-w2-paper-extensions.yaml (additive to spec/state/oh-ordinary-w2-private-paper.yaml). Expected cells derived by hand first. */
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { prepareOhioW2PaperPacket, type OhioW2PaperDetails } from "@/pdf/ordinary-w2-paper-oh1040";
import { ohioResidentPaperFixture } from "../fixtures/oh-w2-paper-extensions";

const templatePath = "forms/blank/2025/oh-it1040-bundle.pdf";
const template = readFileSync(templatePath);
const person = { firstName: "Avery", middleInitial: "", lastName: "Payment", ssn: "900-70-0311",
  street: "PO Box 761", apartment: "", city: "Columbus", state: "OH", zip: "43216", telephone: "614-555-0174", confirmed: true };
const header = { TP_FN: "AVERY", TP_LN: "PAYMENT", TP_SSN: "900700311", ADDRESS1: "PO BOX 761", CITY: "COLUMBUS", STATE: "OH", ZIP: "43216",
  COUNTY: "FRAN", SD_NUM: "2503", L4_EXEMPT: "1" };

function verify(packet: Uint8Array, pages: number[], expected: Array<Record<string, string>>) {
  const dir = mkdtempSync(join(tmpdir(), "oh-paper-cells-")), plan = join(dir, "plan.json");
  try {
    writeFileSync(plan, JSON.stringify({ pages, expected }));
    execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? "python3", ["tests/pdf/verify-oh-paper-cells.py", templatePath, plan], { input: packet });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

it("prints two W-2 Copy 2 rows on the Schedule of Withholding and leaves 2a and 2b blank", async () => {
  // Box 1 20,000 + 15,000 = federal AGI 35,000 = IT 1040 lines 1 and 3; exemption 2,400 (MAGI at most 40,000);
  // line 5 32,600; tax 342 + 2.75% x (32,600 - 26,050) = 522.13 -> 522; MAGI less exemptions 32,600 is not under
  // 30,000, so no exemption credit; withholding 350 + 250 = 600; refund 78.
  const input = ohioResidentPaperFixture([
    { wages: "20000", federalWithheld: "1200", ohioWithheld: "350", ein: "90-7000621", ohioId: "07100421" },
    { wages: "15000", federalWithheld: "800", ohioWithheld: "250", ein: "90-7000622", ohioId: "07100422" }]);
  const paper: OhioW2PaperDetails = { ...person, employerEin: "90-7000621", ohioEmployerID: "07100421", wages: "20000", federalWithheld: "1200",
    stateWages: "20000", stateWithheld: "350",
    additionalCopies: [{ employerEin: "90-7000622", ohioEmployerID: "07100422", wages: "15000", federalWithheld: "800", stateWages: "15000", stateWithheld: "250" }] };
  const result = await prepareOhioW2PaperPacket({ input, paper, template });
  expect([result.refund, result.amountDue, result.pageCount]).toEqual(["78", "0", 4]);
  verify(result.packet, [0, 1, 10, 11], [
    { ...header, L1: "35000", L2A: "", L2B: "", L3: "35000", L4: "2400", L5: "32600", L7: "32600" },
    { TP_SSN1: "900700311", L8A: "522", L8C: "522", L9: "0", L10: "522", L13: "522", L14: "600", L17: "600", L19: "600",
      L20: "", L21: "", L22: "", L23: "78", L26: "78" },
    { SchedW_A: "600", SchedW_B_L1_EIN: "907000621", SchedW_B_L1_OHID: "07100421", SchedW_B_L1_WAGE: "20000", SchedW_B_L1_FITW: "1200",
      SchedW_B_L1_OHWAGE: "20000", SchedW_B_L1_OHIT: "350", SchedW_B_L2_PS: "P", SchedW_B_L2_EIN: "907000622", SchedW_B_L2_OHID: "07100422",
      SchedW_B_L2_WAGE: "15000", SchedW_B_L2_FITW: "800", SchedW_B_L2_OHWAGE: "15000", SchedW_B_L2_OHIT: "250", SchedW_B_L3_WAGE: "" },
    { TP_SSN1: "900700311" }]);
  // A second copy that differs from the return's second W-2 holds; a missing second copy holds.
  await expect(prepareOhioW2PaperPacket({ input, template, paper: { ...paper, additionalCopies: [{ ...paper.additionalCopies![0]!, stateWithheld: "250.01" }] } }))
    .rejects.toThrow("W-2 Copy 2 number 2");
  await expect(prepareOhioW2PaperPacket({ input, template, paper: { ...paper, additionalCopies: [] } })).rejects.toThrow();
});

it("prints a balance due of at most $500 on lines 20 to 22 and leaves the overpayment lines blank", async () => {
  // Same one-W-2 return as Codex's packet (tax 522) with Ohio withholding 300: line 20 = 522 - 300 = 222; no interest
  // penalty at or below $500 (R.C. 5747.09); line 21 0; line 22 222, paid with the return.
  const input = ohioResidentPaperFixture([{ wages: "35000", federalWithheld: "2000", ohioWithheld: "300", ein: "90-7000612", ohioId: "07100412" }], "222");
  const paper: OhioW2PaperDetails = { ...person, employerEin: "90-7000612", ohioEmployerID: "07100412", wages: "35000", federalWithheld: "2000",
    stateWages: "35000", stateWithheld: "300" };
  const result = await prepareOhioW2PaperPacket({ input, paper, template });
  expect([result.refund, result.amountDue, result.pageCount]).toEqual(["0", "222", 4]);
  verify(result.packet, [0, 1, 10, 11], [
    { ...header, L1: "35000", L3: "35000", L4: "2400", L5: "32600", L7: "32600" },
    { L10: "522", L13: "522", L14: "300", L17: "300", L19: "300", L20: "222", L21: "0", L22: "222", L23: "", L24: "", L26: "" },
    { SchedW_A: "300", SchedW_B_L1_OHIT: "300" },
    { TP_SSN1: "900700311" }]);
});

it("holds a balance above $500 for the IT/SD 2210 worksheet", async () => {
  // Withholding 10: balance 512 is above $500.
  const input = ohioResidentPaperFixture([{ wages: "35000", federalWithheld: "2000", ohioWithheld: "10", ein: "90-7000612", ohioId: "07100412" }], "512");
  const paper: OhioW2PaperDetails = { ...person, employerEin: "90-7000612", ohioEmployerID: "07100412", wages: "35000", federalWithheld: "2000",
    stateWages: "35000", stateWithheld: "10" };
  await expect(prepareOhioW2PaperPacket({ input, paper, template })).rejects.toThrow(/IT\/SD 2210|another schedule, payment or refund choice/);
});

it("prints the Schedule of Credits pages for the exemption credit", async () => {
  // Box 1 29,000; exemption 2,400; line 5 26,600; tax 342 + 2.75% x 550 = 357.13 -> 357. MAGI less exemptions 26,600
  // is under 30,000: exemption credit $20 x 1 (booklet p.29, R.C. 5747.022) on Schedule of Credits lines 9, 10 and 40
  // and IT 1040 line 9; line 10 = 357 - 20 = 337; withholding 400; refund 63.
  const input = ohioResidentPaperFixture([{ wages: "29000", federalWithheld: "1500", ohioWithheld: "400", ein: "90-7000612", ohioId: "07100412" }]);
  const paper: OhioW2PaperDetails = { ...person, employerEin: "90-7000612", ohioEmployerID: "07100412", wages: "29000", federalWithheld: "1500",
    stateWages: "29000", stateWithheld: "400" };
  const result = await prepareOhioW2PaperPacket({ input, paper, template });
  expect([result.refund, result.amountDue, result.pageCount]).toEqual(["63", "0", 6]);
  verify(result.packet, [0, 1, 6, 7, 10, 11], [
    { ...header, L1: "29000", L3: "29000", L4: "2400", L5: "26600", L7: "26600" },
    { L8A: "357", L8C: "357", L9: "20", L10: "337", L13: "337", L14: "400", L19: "400", L23: "63", L26: "63" },
    { SchedC_L1: "357", SchedC_L9: "20", SchedC_L10: "20", SchedC_L11: "337" },
    { SchedC_L36: "0", SchedC_L37: "337", SchedC_L40: "20" },
    { SchedW_A: "400", SchedW_B_L1_OHIT: "400" },
    { TP_SSN1: "900700311" }]);
});

it("prints a resident's exact and one-dollar settlements on the correct side of page two", async () => {
  for (const [withholding, amountDue, overpayment] of [["521", "1", ""], ["522", "0", ""], ["523", "", "1"]] as const) {
    const input = ohioResidentPaperFixture([{ wages: "35000", federalWithheld: "2000", ohioWithheld: withholding,
      ein: "90-7000612", ohioId: "07100412" }]);
    const paper = { ...person, employerEin: "90-7000612", ohioEmployerID: "07100412", wages: "35000",
      federalWithheld: "2000", stateWages: "35000", stateWithheld: withholding };
    const result = await prepareOhioW2PaperPacket({ input, paper, template });
    expect([result.amountDue, result.refund, result.pageCount]).toEqual(["0", "0", 4]);
    verify(result.packet, [0, 1, 10, 11], [
      { ...header, L1: "35000", L5: "32600" },
      { L13: "522", L14: withholding, L19: withholding, L20: amountDue,
        L21: amountDue ? "0" : "", L22: amountDue, L23: overpayment, L26: overpayment },
      { SchedW_A: withholding, SchedW_B_L1_OHIT: withholding }, {},
    ]);
  }
});

it("rounds the fictional original payroll at the exact half cent", () => {
  const input = ohioResidentPaperFixture([
    { wages: "2.50", federalWithheld: "0", ohioWithheld: "0", ein: "91-0000011", ohioId: "00000001" },
    { wages: "30.00", federalWithheld: "0", ohioWithheld: "0", ein: "91-0000012", ohioId: "00000002" },
  ]);
  expect(input.w2s[0].socialSecurityWithheld).toBe("0.16");
  expect(input.w2s[1].medicareWithheld).toBe("0.44");
});
