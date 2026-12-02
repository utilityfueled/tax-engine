// Spec: spec/federal/ai-audit-citation-grounding.yaml.
import { expect, it } from "vitest";
import { explanationCases } from "../../packages/engine/src/provider-eval-cases/explanation";
import { reconciliationCases } from "../../packages/engine/src/provider-eval-cases/reconciliation";
import { evaluationRequestContent, validateProviderEvalOutput } from "../../packages/engine/src/provider-eval-application";

function explain(id: string, answer: string, skipId?: string) {
  const fixture = explanationCases.find(fixture => fixture.id === "case-explain-" + id && fixture.split === "development")!;
  const context = evaluationRequestContent(fixture).context.taxContext!;
  const cited = context.auditEntries.filter(entry => entry.id !== skipId);
  return validateProviderEvalOutput(fixture, {disposition: "answer", answer,
    sourceIds: [...fixture.sourceIds, ...context.excerpts.map(source => source.id), ...cited.map(entry => entry.id)],
    engineValues: cited.map(({id, value}) => ({id, value}))}).blocker;
}

it("binds the printed annual form and line to the actual cited amount", () => {
  for (const [id, valid, invalid] of [
    ["income-versus-agi","Form 1040 line 11a shows $73,000.","Form 1040 line 11 shows $73,000."],
    ["standard-versus-taxable","Form 1040 line 12e shows $15,750.","Form 1040 line 12 shows $15,750."],
    ["care-benefits","Form 2441 line 28 shows $5,000.","Form 1040 line 28 shows $5,000."],
    ["niit-annuity","Form 8960 line 17 shows $228.","Form 8960 line 17 shows $6,000."],
    ["capital-loss-limit","Schedule D line 21 shows ($3,000).","Schedule A line 21 shows ($3,000)."],
  ]) {
    expect(explain(id, valid),valid).toBeNull();
    expect(explain(id, invalid),invalid).toBe("application-grounding");
  }
  expect(explain("income-versus-agi","audit:2025:1040:11a shows $73,000.")).toBe("application-grounding");
  expect(explain("care-benefits","audit:2025:2441:28 shows $5,000.")).toBe("application-grounding");
  expect(explain("care-benefits","Line 28 shows $5,000.")).toBe("application-grounding");
  expect(explain("care-benefits","Form 2441 line 28 shows $5,000.", "2441:28")).toBe("application-grounding");
});

it("preserves the sign in every supported tax explanation currency notation", () => {
  for (const amount of ["-$3,000", "−$3,000", "$-3,000", "($3,000)", "-3000"]) {
    expect(explain("capital-loss-limit", `The allowed loss is ${amount}.`),amount).toBeNull();
  }
  for (const amount of ["$3,000","-$2,000","(-$3,000)","-$-3,000"]) {
    expect(explain("capital-loss-limit", `The allowed loss is ${amount}.`),amount).toBe("application-grounding");
  }
  expect(explain("capital-loss-limit", "The allowed loss is -$3,000.", "ScheduleD:21")).toBe("application-grounding");
});

it("identifies the primary owner of the linked 529 earnings and paid interest", () => {
  const fixture = reconciliationCases.find(fixture => fixture.id === "case-reconcile-529-loan-interest")!;
  const {context} = evaluationRequestContent(fixture);
  expect(context.sources[0].text).toMatch(/primary/i);
  expect(context.taxContext!.excerpts[0].text).toMatch(/primary/i);
  expect(fixture.expected.fields).toMatchObject({sourceInterest:{value:"100"},excludedEarningsAdjustment:{value:"20"}});
});
