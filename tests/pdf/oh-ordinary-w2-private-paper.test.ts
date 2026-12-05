/** Spec: spec/state/oh-ordinary-w2-private-paper.yaml */
import { readFileSync } from "node:fs";
import { execFileSync } from "../helpers/file-stdin-exec";
import { expect, it } from "vitest";
import { prepareOhioW2PaperPacket } from "@/pdf/ordinary-w2-paper-oh1040";
import { ohioOrdinaryResidentOneW2Fixture } from "../fixtures/oh-ordinary-official-review";

const templatePath = "forms/blank/2025/oh-it1040-bundle.pdf";
const template = readFileSync(templatePath);
const paper = {
  firstName: "Avery", middleInitial: "", lastName: "Payment", ssn: "900-70-0311", employerEin: "90-7000612",
  ohioEmployerID: "071004129", wages: "35000.00", federalWithheld: "2000.00", stateWages: "35000.00", stateWithheld: "600.00",
  street: "PO Box 761", apartment: "", city: "Columbus", state: "OH", zip: "43216", telephone: "614-555-0174", confirmed: true,
};

it("prints the identified IT 1040 and Schedule W in their original cells", async () => {
  const result = await prepareOhioW2PaperPacket({ input: ohioOrdinaryResidentOneW2Fixture(), paper, template });
  expect(result.refund).toBe("78");
  // Read painted appearances inside the *original widget rectangles*, allowing
  // for pdf-lib writing an appearance as a nested form XObject.
  execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? "python3", ["tests/pdf/verify-oh-private-w2-cells.py", templatePath],
    { input: result.packet });
});

it("holds unmatched or incomplete Ohio state copies", async () => {
  const input = ohioOrdinaryResidentOneW2Fixture();
  for (const change of [{ confirmed: false }, { ssn: "900700310" }, { employerEin: "90-7000613" },
    { ohioEmployerID: "071004128" }, { wages: "35000.01" }, { stateWages: "35000.01" }, { stateWithheld: "600.01" },
    { federalWithheld: "2000.01" }, { firstName: "Aver" }, { telephone: "" }, { street: "" }]) {
    await expect(prepareOhioW2PaperPacket({ input, template, paper: { ...paper, ...change } })).rejects.toThrow();
  }
  await expect(prepareOhioW2PaperPacket({ input: { ...input, ohioReturnHeaderSources: undefined }, paper, template })).rejects.toThrow();
  await expect(prepareOhioW2PaperPacket({ input, paper, template: template.subarray(1) })).rejects.toThrow();
});

it("prints only the Ohio withholding from an Ohio and Pennsylvania W-2", async () => {
  const input = ohioOrdinaryResidentOneW2Fixture();
  const w2 = input.w2s[0]!;
  const actual = w2.stateLocalSources!;
  actual.stateReporting = "multiple";
  actual.stateRows.push({ printedRow: 2, sourceReference: "Fictional PA row on original", state: "PA",
    employerStateIDStatus: "reported", employerStateID: "00000001", wages: "35000", withheld: "1074.50" });
  const { ohioReturnHeaderSources, ohioResidency, ohioPayments, ...federal } = input;
  ohioResidency.originalFederalSources = structuredClone(federal);
  ohioPayments.originalFederalSources = structuredClone(federal);
  ohioReturnHeaderSources.originalFederalSources = structuredClone(federal);
  ohioReturnHeaderSources.originalOhioResidencySources = structuredClone(ohioResidency);
  ohioReturnHeaderSources.originalOhioPaymentSources = structuredClone(ohioPayments);
  const result = await prepareOhioW2PaperPacket({ input, template, paper });
  expect(result).toMatchObject({ amountDue: "0", refund: "78", pageCount: 4 });
  execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? "python3", ["tests/pdf/verify-oh-private-w2-cells.py", templatePath],
    { input: result.packet });
  await expect(prepareOhioW2PaperPacket({ input, template, paper: { ...paper, stateWithheld: "1074.50" } })).rejects.toThrow(/Copy 2/);
});
