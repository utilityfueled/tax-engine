// Spec: spec/federal/ai-development-source-references.yaml.
import { expect, it } from "vitest";
import { taxProviderModelEvalFixtures } from "../../packages/engine/src/provider-eval-fixtures";
import { evaluationRequestContent, validateProviderEvalOutput } from "../../packages/engine/src/provider-eval-application";
it("uses stable opaque identities for every development packet and excerpt", () => {
  const fixtures = taxProviderModelEvalFixtures.filter(fixture => fixture.split === "development");
  const refs = new Set<string>();
  for (const fixture of fixtures) {
    const packet = evaluationRequestContent(fixture);
    expect(JSON.stringify(packet)).not.toContain(fixture.id);
    expect(packet.context.sources[0].text.split("\n").slice(1).join("\n")).toEqual(fixture.input.split("\n").slice(1).join("\n"));
    const sources = [...packet.context.sources, ...(packet.context.taxContext?.excerpts ?? [])];
    for (const source of sources) {
      expect(source.id).toMatch(/^[0-9a-f]{32}:(source|excerpt)$/);
      expect(refs.has(source.id)).toBe(false);
      refs.add(source.id);
    }
    expect(packet).toEqual(evaluationRequestContent(fixture));
  }
  const first = fixtures.find(f => f.id === "case-classify-1098e")!;
  const other = fixtures.find(f => f.id === "case-classify-1098t")!;
  const data = { disposition:"answer", sourceIds:first.sourceIds, title:"Student loan interest statement", documentType:"1098-e",
    summary:"An original student loan interest statement.", suggestedNextStep:"Confirm the original statement.", relevantTaxTopics:[], bankStatementLike:false };
  expect(validateProviderEvalOutput(first,data).blocker).toBe(null);
  expect(validateProviderEvalOutput(first,{...data,sourceIds:other.sourceIds}).blocker).toBe("application-grounding");
  expect(validateProviderEvalOutput(first,{...data,sourceIds:[first.id+":source"]}).blocker).toBe("application-grounding");
});
