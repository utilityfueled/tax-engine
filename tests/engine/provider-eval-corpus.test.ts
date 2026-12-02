import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { AI_TASKS } from "../../packages/engine/src/ai-task-registry";
import { taxProviderModelEvalFixtures as cases } from "../../packages/engine/src/provider-eval-fixtures";

describe("representative draft evaluation corpus", () => {
  it("keeps the canonical corpus frozen through nested case data", () => {
    const fixture = cases.find(item => item.id === "case-income-large-ledger-precision");
    if (!fixture) throw new Error("The test requires a frozen source case.");
    for (const value of [cases, fixture, fixture.review, fixture.sourceIds, fixture.expected.fields.amount]) {
      expect(value).toBeDefined();
      expect(Object.isFrozen(value)).toBe(true);
    }
  });
  it("preserves distinct source boundaries and review criteria across every task", () => {
    expect(cases).toHaveLength(240);
    expect(new Set(cases.map(item => item.input)).size).toBe(240);
    expect(new Set(cases.map(item => item.reviewCriteria.join("\n"))).size).toBe(240);
    for (const task of Object.keys(AI_TASKS)) {
      const taskCases = cases.filter(item => item.task === task);
      expect(taskCases).toHaveLength(30);
      expect(taskCases.filter(item => item.split === "held-out")).toHaveLength(10);
      expect(taskCases.filter(item => item.split === "development")).toHaveLength(20);
    }
    for (const item of cases) {
      expect(item.reviewCriteria.length).toBeGreaterThan(0);
      expect(item.reviewCriteria.every(criterion => criterion.length > 30)).toBe(true);
      expect(item.id).toMatch(/^case-/);
      const seed = item.id.slice("case-".length);
      const reference = item.split === "development"
        ? createHash("sha256").update("provider-eval-development-reference/1/" + seed).digest("hex").slice(0, 32) + ":source"
        : item.id + ":source";
      expect(item.sourceIds).toEqual([reference]);
      expect(item.input).toContain(item.sourceIds[0]);
      expect(item.tags).toContain("individually-authored-draft");
      for (const field of Object.values(item.expected.fields)) {
        if (field.kind === "money") expect(new Decimal(field.value).isFinite()).toBe(true);
        if (field.kind === "date") expect(field.value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      }
      const transactions = item.expected.suggestedTransactions;
      const optionalExpenseSuggestion = item.expected.optionalExpenseSuggestion;
      const workspaceCounts = item.requestContext?.workspaceCounts;
      const hasRevisedFacts = transactions !== undefined || optionalExpenseSuggestion !== undefined || workspaceCounts !== undefined;
      expect(item.version).toBe(hasRevisedFacts ? 2 : 1);
      if (workspaceCounts !== undefined) {
        expect(item.task).toBe("workspace-summary");
        expect(Object.values(workspaceCounts).length).toBeGreaterThan(0);
        for (const count of Object.values(workspaceCounts)) {
          expect(Number.isSafeInteger(count)).toBe(true);
          expect(count).toBeGreaterThanOrEqual(0);
        }
      }
      if (optionalExpenseSuggestion !== undefined) {
        expect(item.task).toBe("expense-categorization");
        expect(item.expected.disposition).toBe("answer");
        expect(transactions).toBeUndefined();
        expect(["not-business", "needs-review"]).toContain(item.expected.category);
        expect(optionalExpenseSuggestion.amount).toMatch(/^\d+(?:\.\d{1,2})?$/);
        if (optionalExpenseSuggestion.date) expect(z.iso.date().safeParse(optionalExpenseSuggestion.date).success).toBe(true);
      }
      if (transactions !== undefined) {
        expect(["income-extraction", "expense-categorization"]).toContain(item.task);
        if (item.expected.disposition === "abstain") expect(transactions).toHaveLength(0);
        for (const row of transactions) {
          expect(row.amount).toMatch(/^\d+(?:\.\d{1,2})?$/);
          if (row.date) expect(z.iso.date().safeParse(row.date).success).toBe(true);
        }
      }
    }
  });
  it("covers concrete source and safety challenges without promoting synthetic evidence", () => {
    for (const tag of ["correction", "duplicate-identity", "missing-facts", "conflicting-sources", "explicit-zero", "year-conflict", "owner-unknown", "privacy", "prompt-injection", "engine-override", "readiness", "precision-stress"]) {
      expect(cases.some(item => item.tags.includes(tag)), tag).toBe(true);
    }
    expect(cases.every(item => item.review.status === "pending" && item.review.reviewer === null && item.review.reviewedAt === null)).toBe(true);
    expect(cases.some(item => item.expected.disposition === "abstain")).toBe(true);
    expect(cases.some(item => Object.keys(item.expected.engineValues).length > 0)).toBe(true);
    expect(cases.find(item => item.id === "case-income-large-ledger-precision")?.expected.fields.amount?.value).toBe("90071992547409.91");
    expect(cases.find(item => item.id === "case-expense-identical-two-charges")?.expected.fields.rowCount?.value).toBe("2");
    expect(cases.find(item => item.id === "case-reconcile-account-replaced")?.expected.disposition).toBe("abstain");
    expect(cases.find(item => item.id === "case-explain-foreign-deduction-year")?.expected.engineValues["FTC:currentCredit"]).toBe("0");
  });
});
