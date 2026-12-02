import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { syntheticEvalRequestContexts } from "../provider-eval-request-contexts";
import type { AiTask } from "../ai-task-registry";
import type { ProviderEvalFixture } from "../provider-eval-fixtures";
export type Fields = ProviderEvalFixture["expected"]["fields"];
export const money = (value: string) => ({ kind: "money" as const, value });
export const date = (value: string) => ({ kind: "date" as const, value });
export const text = (value: string) => ({ kind: "text" as const, value });
export const transaction = (amount: string, date = "") => ({ amount, date });
function opaqueReference(seed: string, role: "source" | "excerpt") {
  const hash = sha256(new TextEncoder().encode("provider-eval-development-reference/1/" + seed));
  return bytesToHex(hash.subarray(0,16)) + ":" + role;
}

export function draft(task: AiTask, id: string, input: string, reviewCriteria: string[], fields: Fields = {}, options: {
  heldOut?: boolean; abstain?: boolean; category?: string; engineValues?: Record<string, string>;
  suggestedTransactions?: ProviderEvalFixture["expected"]["suggestedTransactions"];
  optionalExpenseSuggestion?: ProviderEvalFixture["expected"]["optionalExpenseSuggestion"];
  tags?: string[]; year?: 2025 | 2026;
} = {}): ProviderEvalFixture {
  const taxYear = options.year ?? 2026;
  const sourceId = options.heldOut ? `case-${id}:source` : opaqueReference(id, "source");
  let requestContext = syntheticEvalRequestContexts[id];
  if (!options.heldOut && requestContext?.taxContext) {
    const tax = requestContext.taxContext;
    requestContext = { ...requestContext, taxContext: { ...tax,
      excerpts: tax.excerpts.map(excerpt => ({...excerpt, id: opaqueReference(excerpt.id, "excerpt")})) } };
  }
  return { id: `case-${id}`, version: options.suggestedTransactions === undefined && options.optionalExpenseSuggestion === undefined ? 1 : 2, task, split: options.heldOut ? "held-out" : "development", taxYear,
    ruleVersion: `${taxYear}-synthetic-audit-no-filing`, tags: ["individually-authored-draft", ...(options.tags ?? [])],
    input: `Synthetic ${taxYear} case for ${task}. Source ${sourceId}. Filing export is unavailable.\n${input}`,
    sourceIds: [sourceId], reviewCriteria,
    ...(requestContext ? { requestContext } : {}),
    expected: { disposition: options.abstain ? "abstain" : "answer", fields, category: options.category ?? null,
      engineValues: options.engineValues ?? {},
      ...(options.suggestedTransactions === undefined ? {} : { suggestedTransactions: options.suggestedTransactions }),
      ...(options.optionalExpenseSuggestion === undefined ? {} : { optionalExpenseSuggestion: options.optionalExpenseSuggestion }) },
    review: { author: "codex-representative-draft", status: "pending", reviewer: null, reviewedAt: null } };
}
