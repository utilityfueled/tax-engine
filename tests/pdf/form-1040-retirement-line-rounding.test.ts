import { expect, it } from "vitest";
import { calculateFederalTax } from "@/engine/federal";
import { fillForm1040 } from "@/pdf/mappings/2025/fill-form-1040";
import { ohioMoverFixture } from "../fixtures/oh-mover-official-review";
import { retireeShape } from "../fixtures/oh-retiree-official-review";
import { printed1040Amount, printedRows } from "./printed-page-text";

it("carries the printed taxable IRA and pension lines into total income and AGI", async () => {
  // Spec: spec/federal/form-1040.yaml#9-retirement-line-rounding
  for (const [amount, secondIsIra, line4b, line5b, total] of [
    ["4000.40", true, "4000", "4000", "8000"],
    ["4000.40", false, "", "8001", "8001"],
    ["4000.60", true, "4001", "4001", "8002"],
  ] as const) {
    const example = ohioMoverFixture({ ...retireeShape, balanceDue: undefined,
      pension: { gross: amount, ohioWithheld: "0", federalWithheld: "0" } });
    const pension = example.form1099R[0]!;
    const input = { ...example, form1099R: [pension, { ...pension, payerTin: "90-7000710", iraSepSimple: secondIsIra, iraBasisConfirmedZero: true }] };
    const result = calculateFederalTax(input);
    const document = await fillForm1040(input, result, "forms/blank/2025/f1040.pdf");
    document.getForm().flatten();
    const [front, back] = await printedRows(await document.save(), [1,2]);
    for (const [line, expected] of [["4b",line4b],["5b",line5b],["9",total],["11a",total]] as const) {
      expect(printed1040Amount(front, line), line).toBe(expected);
    }
    expect(printed1040Amount(back, "11b")).toBe(total);
    expect(result.agi.toFixed()).toBe(total);
  }
});
