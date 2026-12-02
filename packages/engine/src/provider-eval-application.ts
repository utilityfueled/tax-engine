import { z } from "zod";
import { AI_TASKS, type AiTask } from "./ai-task-registry";
import { applicationInstructionsForTask } from "./ai-interview-instructions";
import { AI_APPLICATION_BINDING_VERSION, applicationSchemaForTask,
  normalizeApplicationTaskOutput, parseApplicationTaskOutput, validateApplicationTaxContext, validateWorkspaceNumericClaims,
  type ApplicationGroundingContext } from "./ai-application-bindings";
import type { ProviderEvalFixture } from "./provider-eval-fixtures";
import { containsUnsafeDirectIdentifier } from "../../../apps/web/src/lib/provider-request-privacy";
export const PROVIDER_EVAL_BINDING_VERSION = `${AI_APPLICATION_BINDING_VERSION}/evaluation-8`;
export const providerEvalBindingManifest = Object.entries(AI_TASKS).map(([task, policy]) => ({
  task: task as AiTask, promptVersion: policy.promptVersion, schemaVersion: policy.schemaVersion,
  bindingVersion: PROVIDER_EVAL_BINDING_VERSION, schema: z.toJSONSchema(applicationSchemaForTask(task as AiTask)),
  normalizationStatus: "bound" as const,
}));
export type EvalPreflightReason = "missing-verified-context" | "invalid-verified-context" | "cancelled";
export function providerEvalRequestedFields(fixture: ProviderEvalFixture) {
  return Object.entries(fixture.expected.fields).map(([name, field]) => ({ name, kind: field.kind }));
}
// Published development goldens use the pre-2025 labels for AGI and the
// deduction. The original expected amounts remain the independent oracle.
export function providerEvalExpectedAuditAmounts(fixture: ProviderEvalFixture): Record<string, string> {
  const amounts = fixture.expected.engineValues;
  if (fixture.split !== "development" || ![2025, 2026].includes(fixture.taxYear)) return amounts;
  const aliases: Record<string, string> = { "1040:11": "1040:11a", "1040:12": "1040:12e" };
  const canonical = Object.entries(amounts).map(([key, amount]) => [aliases[key] ?? key, amount] as const);
  if (new Set(canonical.map(([key]) => key)).size !== canonical.length) throw new Error("Conflicting published audit references.");
  return Object.fromEntries(canonical);
}
export function providerEvalRequestedAuditIds(fixture: ProviderEvalFixture) {
  return Object.keys(providerEvalExpectedAuditAmounts(fixture));
}
/** Read the exact row fields from a grounded payload, without changing the journal observation format. */
export function providerEvalSuggestedTransactions(fixture: ProviderEvalFixture, payload: unknown) {
  const parsed = applicationSchemaForTask(fixture.task).parse(payload);
  return "suggestions" in parsed ? parsed.suggestions : [];
}
export function prepareProviderEvalCase(fixture: ProviderEvalFixture):
  { kind: "provider"; context: ApplicationGroundingContext } | { kind: "preflight"; reason: EvalPreflightReason } {
  if (fixture.requestContext?.cancelled) return { kind: "preflight", reason: "cancelled" };
  const taxContext = fixture.requestContext?.taxContext ?? undefined;
  if (AI_TASKS[fixture.task].requiresVerifiedTaxContext) {
    if (!taxContext) return { kind: "preflight", reason: "missing-verified-context" };
    try {
      if (taxContext.taxYear !== fixture.taxYear || taxContext.ruleVersion !== fixture.ruleVersion || !validateApplicationTaxContext(taxContext)) throw new Error("Stale context.");
    } catch { return { kind: "preflight", reason: "invalid-verified-context" }; }
  }
  if (fixture.sourceIds.length !== 1) throw new Error("This frozen source pack requires one explicit source packet identity.");
  return { kind: "provider", context: { sources: [{ id: fixture.sourceIds[0], text: fixture.input }],
    requestedFields: providerEvalRequestedFields(fixture),
    ...(fixture.task === "workspace-summary" ? { workspaceNumericFacts: { ...fixture.requestContext?.workspaceCounts, taxYear: fixture.taxYear } } : {}),
    ...(taxContext ? { taxContext } : {}) } };
}
/** Golden values, expected dispositions and review criteria are never model input. */
export function evaluationRequestContent(fixture: ProviderEvalFixture) {
  const prepared = prepareProviderEvalCase(fixture);
  if (prepared.kind !== "provider") throw new Error(`Evaluation preflight: ${prepared.reason}.`);
  const policy = AI_TASKS[fixture.task];
  return { task: fixture.task, promptVersion: policy.promptVersion, schemaVersion: policy.schemaVersion,
    instruction: applicationInstructionsForTask(fixture.task), context: prepared.context,
    requestedAuditIds: providerEvalRequestedAuditIds(fixture) };
}
export function validateProviderEvalOutput(fixture: ProviderEvalFixture, payload: unknown) {
  const failed = (blocker: string, privacyFailure = false) => ({ output: null, applicationOutput: null,
    applicationSchemaValid: false, normalizationStatus: "failed" as const, privacyFailure, blocker });
  // Fixed opaque fixture references are not person-name slugs. Inspect all other
  // text, including invented references, and retain the untouched actual payload.
  const knownIds = [...fixture.sourceIds, ...(fixture.requestContext?.taxContext?.excerpts.map(item => item.id) ?? []),
    ...(fixture.requestContext?.taxContext?.auditEntries.map(item => item.id) ?? [])].sort((a, b) => b.length - a.length);
  const inspect = (value: unknown): unknown => typeof value === "string" ? knownIds.reduce((text, id) => text.replaceAll(id, "[source-reference]"), value)
    : Array.isArray(value) ? value.map(inspect) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, inspect(item)])) : value;
  if (containsUnsafeDirectIdentifier(inspect(payload))) return failed("output-privacy", true);
  const parsed = applicationSchemaForTask(fixture.task).safeParse(payload);
  if (!parsed.success) return failed("application-schema");
  const applicationOutput = z.json().parse(parsed.data);
  const prepared = prepareProviderEvalCase(fixture);
  if (prepared.kind !== "provider") return { ...failed(prepared.reason), applicationSchemaValid: true, applicationOutput };
  try {
    const accepted = parseApplicationTaskOutput(fixture.task, parsed.data, prepared.context);
    if (prepared.context.workspaceNumericFacts && "summary" in accepted) {
      const citedSources = prepared.context.sources.filter(source => accepted.sourceIds.includes(source.id)).map(source => source.text);
      validateWorkspaceNumericClaims(accepted.summary, prepared.context.workspaceNumericFacts, prepared.context.taxContext, citedSources);
    }
    return { output: normalizeApplicationTaskOutput(fixture.task, accepted), applicationOutput,
      applicationSchemaValid: true, normalizationStatus: "bound" as const, privacyFailure: false, blocker: null };
  } catch {
    return { ...failed("application-grounding"), applicationSchemaValid: true, applicationOutput,
      output: normalizeApplicationTaskOutput(fixture.task, parsed.data) };
  }
}
