import { PROVIDER_EVAL_BINDING_VERSION, providerEvalRequestedAuditIds, providerEvalRequestedFields } from "../../packages/engine/src/provider-eval-application";
import { taxProviderModelEvalFixtures } from "../../packages/engine/src/provider-eval-fixtures";
import { providerEvalCorpusDigest, providerEvalFixtureDigest } from "../../packages/engine/src/provider-eval-provenance";

export function prepareProviderEvalReviewPackets() {
  const provenance = {
    version: 3,
    corpusDigest: providerEvalCorpusDigest(),
    bindingVersion: PROVIDER_EVAL_BINDING_VERSION,
  };
  const sources = taxProviderModelEvalFixtures.map(fixture => ({
    id: fixture.id,
    fixtureDigest: providerEvalFixtureDigest(fixture),
    task: fixture.task,
    split: fixture.split,
    taxYear: fixture.taxYear,
    ruleVersion: fixture.ruleVersion,
    input: fixture.input,
    sourceIds: fixture.sourceIds,
    requestedFields: providerEvalRequestedFields(fixture),
    requestedAuditIds: providerEvalRequestedAuditIds(fixture),
    ...(fixture.task === "income-extraction" || fixture.task === "expense-categorization"
      ? { suggestionFields: ["amount", "date"] as const } : {}),
    ...(fixture.requestContext ? { requestContext: fixture.requestContext } : {}),
  }));
  const decisions = sources.map(({ id, fixtureDigest, task, split, taxYear, ruleVersion, suggestionFields }) => ({
    id, fixtureDigest, task, split, taxYear, ruleVersion,
    disposition: null,
    fields: {},
    category: null,
    engineValues: {},
    ...(suggestionFields ? { suggestedTransactions: null } : {}),
    sourceReferences: [],
    notes: "",
  }));
  return {
    sources: { ...provenance, cases: sources },
    decisions: { ...provenance, cases: decisions },
  };
}
