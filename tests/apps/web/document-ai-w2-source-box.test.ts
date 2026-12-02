import {expect, it, vi} from "vitest";
import {createDocumentAiExecutor} from "../../../apps/web/src/lib/document-ai-tasks";

vi.mock("server-only", () => ({}));

it("enforces W-2 source boxes through the document adapter and records each observation once", async () => {
  const source = "W-2 Box 1: 35,000.00; Box 2: 2,000.00.";
  for (const [name, value, sourceQuote, accepted] of [
    ["wages", "2000", "Box 2: 2,000.00", false],
    ["withholding", "2", "Box 2", false],
    ["withholding", "2000", "Box 2: 2,000.00", true],
  ] as const) {
    const payload = {
      disposition: "answer", sourceIds: ["document:1"], label: "W-2", payer: "", documentPeriod: "",
      summary: "Review the proposed observations.", suggestions: [],
      facts: [{name, kind: "money", value, sourceId: "document:1", sourceQuote}],
    };
    const fetchFn = vi.fn().mockResolvedValue(Response.json({
      status: "completed", model: "gpt-6-luna", output_text: JSON.stringify(payload),
      usage: {input_tokens: 100, output_tokens: 100},
    }));
    const recordAttempt = vi.fn();
    const run = createDocumentAiExecutor({
      mode: "evaluation", syntheticFixtureId: "w2-source-box", apiKey: "synthetic",
      fetchFn, recordAttempt, now: () => "2026-12-02",
    });
    expect(await run("income-extraction", "Extract unconfirmed federal income facts.", source)).toEqual(accepted ? payload : null);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(recordAttempt).toHaveBeenCalledExactlyOnceWith(expect.anything(), expect.objectContaining({
      accepted, usage: expect.objectContaining({inputTokens: 100, outputTokens: 100}),
    }));
  }
});
