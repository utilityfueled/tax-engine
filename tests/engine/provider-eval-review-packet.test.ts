import { describe, expect, it } from "vitest";
import { evaluationRequestContent, prepareProviderEvalCase } from "../../packages/engine/src/provider-eval-application";
import { taxProviderModelEvalFixtures } from "../../packages/engine/src/provider-eval-fixtures";
import { hasCurrentProviderEvalProvenance, providerEvalCorpusDigest, providerEvalDigest, providerEvalFixtureDigest } from "../../packages/engine/src/provider-eval-provenance";
import { prepareProviderEvalReviewPackets } from "../../scripts/lib/provider-eval-review-packet";

describe("independent provider evaluation review handoff", () => {
  it("prepares every frozen case for independent source-first review", () => {
    const { sources, decisions } = prepareProviderEvalReviewPackets();
    // These two development cases request the printed annual line identifiers.
    // Their original expectation dictionaries retain the legacy accounting keys.
    const annualAuditIds: Record<string, string[]> = {
      "case-explain-income-versus-agi": ["1040:9", "1040:10", "1040:11a"],
      "case-explain-standard-versus-taxable": ["1040:11a", "1040:12e", "1040:15"],
    };
    for (const packet of [sources, decisions]) {
      expect(packet.version).toBe(3);
      expect(packet.bindingVersion).toBe("source-proposals/4/evaluation-8");
      expect(packet.corpusDigest).toBe(providerEvalCorpusDigest());
      expect(packet.cases.filter(item => item.split === "development")).toHaveLength(160);
      expect(packet.cases.filter(item => item.split === "held-out")).toHaveLength(80);
    }
    expect(sources.cases).toEqual(taxProviderModelEvalFixtures.map(fixture => ({
      id: fixture.id,
      fixtureDigest: providerEvalFixtureDigest(fixture),
      task: fixture.task,
      split: fixture.split,
      taxYear: fixture.taxYear,
      ruleVersion: fixture.ruleVersion,
      input: fixture.input,
      sourceIds: fixture.sourceIds,
      requestedFields: Object.entries(fixture.expected.fields).map(([name, field]) => ({ name, kind: field.kind })),
      requestedAuditIds: annualAuditIds[fixture.id] ?? Object.keys(fixture.expected.engineValues),
      ...(fixture.task === "income-extraction" || fixture.task === "expense-categorization" ? { suggestionFields: ["amount", "date"] } : {}),
      ...(fixture.requestContext ? { requestContext: fixture.requestContext } : {}),
    })));
    expect(decisions.cases).toEqual(sources.cases.map(source => ({
      id: source.id,
      fixtureDigest: source.fixtureDigest,
      task: source.task,
      split: source.split,
      taxYear: source.taxYear,
      ruleVersion: source.ruleVersion,
      disposition: null,
      fields: {},
      category: null,
      engineValues: {},
      ...(source.suggestionFields ? { suggestedTransactions: null } : {}),
      sourceReferences: [],
      notes: "",
    })));
    expect(taxProviderModelEvalFixtures.every(fixture => fixture.review.status === "pending")).toBe(true);
    expect(prepareProviderEvalReviewPackets()).toEqual({ sources, decisions });
  });
  it("rejects reused case evidence after an opaque source or annual audit citation is substituted", () => {
    const fixture = taxProviderModelEvalFixtures.find(fixture => fixture.id === "case-explain-income-versus-agi")!;
    const { sources } = prepareProviderEvalReviewPackets();
    const row = sources.cases.find(item => item.id === fixture.id)!;
    const evidence = {
      planDigest: providerEvalDigest("synthetic review provenance test"),
      corpusDigest: sources.corpusDigest,
      fixtureDigest: row.fixtureDigest,
    };
    expect(hasCurrentProviderEvalProvenance(evidence, fixture)).toBe(true);
    const other = taxProviderModelEvalFixtures.find(item => item.id === "case-explain-standard-versus-taxable")!;
    expect(hasCurrentProviderEvalProvenance(evidence, { ...fixture, sourceIds: other.sourceIds })).toBe(false);
    const changed = structuredClone(fixture);
    const agi = changed.requestContext!.taxContext!.auditEntries.find(entry => entry.id === "1040:11a")!;
    agi.id = "1040:11";
    expect(hasCurrentProviderEvalProvenance(evidence, changed)).toBe(false);
    expect(hasCurrentProviderEvalProvenance({ ...evidence, fixtureDigest: providerEvalFixtureDigest(changed) }, changed)).toBe(false);
  });
  it("gives reviewers the same requested fields and audit IDs as the provider", () => {
    const { sources } = prepareProviderEvalReviewPackets();
    for (const fixture of taxProviderModelEvalFixtures) {
      if (prepareProviderEvalCase(fixture).kind === "preflight") continue;
      const request = evaluationRequestContent(fixture);
      const source = sources.cases.find(item => item.id === fixture.id);
      expect(source).toMatchObject({
        requestedFields: request.context.requestedFields,
        requestedAuditIds: request.requestedAuditIds,
      });
    }
  });
});
