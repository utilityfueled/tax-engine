import { expect, it } from "vitest";
import { parseApplicationTaskOutput } from "../../packages/engine/src/ai-application-bindings";
import { validateProviderEvalOutput } from "../../packages/engine/src/provider-eval-application";
import { taxProviderModelEvalFixtures } from "../../packages/engine/src/provider-eval-fixtures";

function proposal(name: string, value: string | null, sourceQuote: string | null, kind = "money", id = "document:1") {
  return {
    disposition: "answer", sourceIds: [id], label: "Unconfirmed source", payer: "", documentPeriod: "",
    summary: "Review the proposed observations.", suggestions: [],
    facts: [{ name, kind, value, sourceId: id, sourceQuote }],
  };
}

function extract(source: string, name: string, value: string | null, quote: string | null, kind = "money") {
  return parseApplicationTaskOutput("income-extraction", proposal(name, value, quote, kind), {
    sources: [{id: "document:1", text: source}],
  });
}

it("requires the named W-2 box and its printed amount in the quoted evidence", () => {
  const source = "W-2 Box 1: 35,000.00; Box 2: 2,000.00.";
  expect(() => extract(source, "wages", "2000", "Box 2: 2,000.00")).toThrow();
  expect(() => extract(source, "wages", "2000", source)).toThrow();
  expect(() => extract(source, "withholding", "2", "Box 2")).toThrow();
  expect(() => extract(source, "withholding", "2", source)).toThrow();
  expect(() => extract(source, "wages", "2,000.00", source, "text")).toThrow();
  expect(() => extract(source.replace("W-2", "W‑2"), "wages", "2000", "Box 2: 2,000.00")).toThrow();
  const same = "W2 Box 1: 2.00; Box 2: 2.00.";
  for (const quote of ["2.00", "Box 1: 2.00", "Box 2", "Box 2: 2"]) {
    expect(() => extract(same, "withholding", "2", quote)).toThrow();
  }
  expect(extract(same, "withholding", "2", "Box 2: 2.00")).toBeDefined();
  const fullLabels = "Form W-2 Box 1 Wages, tips, other compensation: $9,007,199,254,740,993.01; Box 2 Federal income tax withheld: 1099.00.";
  expect(extract(fullLabels, "wages", "9007199254740993.01", fullLabels)).toBeDefined();
  expect(extract(fullLabels, "withholding", "1099", fullLabels)).toBeDefined();
  expect(() => extract(fullLabels, "wages", "9007199254740993.02", fullLabels)).toThrow();
});

it("keeps printed withholding zero distinct from a blank or ambiguous cell", () => {
  const zero = "W-2 Box 1 1,200.00; Box 2 0.00. Employer [organization-1].";
  expect(extract(zero, "withholding", "0", "Box 2 0.00")).toBeDefined();
  for (const source of [
    "W-2 Box 1 0.00; Box 2 blank.",
    "W-2 Box 1 0.00; Box 2.",
    "W-2 Box 1 0.00; Box 2 0.00 or 10.00.",
    "W-2 Box 2 0.00; Box 2 1.00.",
    "W-2 Box 2 0.00; Box 2 blank.",
    "W-2 Box 1 0.00; 1099-INT Box 2 0.00.",
    "W-2 Box 1 0.00; Form 1099 Box 2 0.00.",
    "W-2 Box 1 0.00; W2 Box 2 0.00.",
    "W-2c Box 2 0.00.",
    "W-2 Box 1 0.00; Box 2 state tax: 0.00.",
  ]) {
    expect(() => extract(source, "withholding", "0", source), source).toThrow();
    expect(extract(source, "withholding", null, null)).toMatchObject({ facts: [{value: null}] });
  }
});

it("binds the federal wage label independently of state rows", () => {
  const source = "One W-2: federal wages 52,000.00; PA row wages 20,000.00, tax 614.00.";
  expect(extract(source, "wages", "52000", "federal wages 52,000.00")).toBeDefined();
  expect(() => extract(source, "wages", "20000", source)).toThrow();
  expect(() => extract(source, "wages", "52000", "52,000.00")).toThrow();
  const ambiguous = "W-2: federal wages 52,000.00; Box 1 20,000.00.";
  expect(() => extract(ambiguous, "wages", "20000", ambiguous)).toThrow();
  const repeated = "W-2: federal wages 52,000.00; federal wages 10,000.00.";
  expect(() => extract(repeated, "wages", "52000", repeated)).toThrow();
  const wrongCaption = "W-2 Box 2 federal wages 1000.00.";
  expect(() => extract(wrongCaption, "wages", "1000", wrongCaption)).toThrow();
  const code = "W-2 box 1 61,000.00, box 12 code D 4,000.00.";
  expect(() => extract(code, "wages", "4000", code)).toThrow();
  expect(extract(code, "wages", "61000", code)).toBeDefined();
});

it("rejects a wrong W-2 box through the evaluation caller", () => {
  const fixture = taxProviderModelEvalFixtures.find(item => item.id === "case-income-w2-zero-withholding");
  if (!fixture) throw new Error("Missing W-2 source fixture");
  const swapped = proposal("wages", "0", fixture.input, "money", fixture.sourceIds[0]);
  expect(validateProviderEvalOutput(fixture, swapped)).toMatchObject({
    normalizationStatus: "failed", blocker: "application-grounding", applicationOutput: swapped,
  });
});
