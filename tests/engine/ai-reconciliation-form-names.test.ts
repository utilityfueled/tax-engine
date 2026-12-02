import { describe, expect, it } from "vitest";
import { z } from "zod";
import { applicationSchemaForTask, parseApplicationTaskOutput } from "../../packages/engine/src/ai-application-bindings";

const receipt = {id: "employee-statement", text: "W-2: employer care benefits 5000; already reconciled on the employee worksheet."};
const context = {
  sources: [receipt, {id: "other", text: "A separate 1099-INT is in the workspace."}],
  taxContext: {
    taxYear: 2026, ruleVersion: "2026-synthetic-audit",
    excerpts: [{id: "worksheet-note", taxYear: 2026, text: "The employee benefit has already been reconciled on Form 1040."}],
    auditEntries: [{id: "reported", taxYear: 2026, value: "5000", explanation: "Reported employer reimbursement."}],
  },
};
function reconcile(summary: string, sourceIds = [receipt.id, "worksheet-note", "reported"]) {
  return parseApplicationTaskOutput("complex-reconciliation", {
    disposition: "answer", summary, sourceIds, engineValues: [{id: "reported", value: "5000"}], facts: [],
  }, context);
}

describe("form names in grounded reconciliation prose", () => {
  it("identifies both verified citation collections in the provider schema", () => {
    for (const task of ["complex-reconciliation", "tax-explanation"] as const) {
      const schema = z.toJSONSchema(applicationSchemaForTask(task));
      const ids = schema.properties?.sourceIds;
      expect(ids).toMatchObject({ description: expect.stringContaining("taxContext.excerpts") });
      expect(ids).toMatchObject({ description: expect.stringContaining("taxContext.auditEntries") });
    }
  });
  it("reads the number in the cited W-2 title separately from the verified benefit", () => {
    expect(reconcile("The W-2 shows $5,000 in employer benefits.")).toMatchObject({disposition: "answer"});
  });
  it("accepts a form name identified in the cited worksheet excerpt", () => {
    expect(reconcile("The employer benefit on Form 1040 was $5,000.")).toMatchObject({disposition: "answer"});
  });
  it.each([
    "The W-2 shows $5,001 in employer benefits.",
    "The W-2 shows $2 in employer benefits.",
    "The W-2 shows 2 in employer benefits.",
    "The 1099-INT shows $5,000 in employer benefits.",
    "Three W-2s show $5,000 in employer benefits.",
  ])("rejects an unsupported amount, form, or source count: %s", summary => {
    expect(() => reconcile(summary)).toThrow();
  });
  it("still requires both the actual worksheet excerpt and audit citation", () => {
    for (const ids of [[receipt.id, "reported"], [receipt.id, "worksheet-note"]]) {
      expect(() => reconcile("The W-2 shows $5,000.", ids)).toThrow(/citations/);
    }
  });
});
