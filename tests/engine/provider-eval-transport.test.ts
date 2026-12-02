import { describe, expect, it, vi } from "vitest";
import { createLiveProviderEvalTransport } from "../../scripts/lib/provider-eval-transport";
import { providerModelCandidates } from "../../packages/engine/src/provider-model-eval";
import type { ProviderEvalRequest } from "../../scripts/lib/provider-eval-runner";
function request(id = "luna-high"): ProviderEvalRequest {
  const profile = providerModelCandidates.find(item => item.id === id);
  if (!profile) throw new Error("Missing synthetic profile.");
  return { attemptId: `${id}:capability:0`, kind: "capability", profile, task: null, content: { probe: "ok" },
    jsonSchema: { type: "object", properties: { probe: { type: "string" } }, required: ["probe"], additionalProperties: false }, maxInputTokens: 4096, maxOutputTokens: 1024, timeoutMs: 30000 };
}
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const openai = { model: "gpt-6-luna", id: "synthetic-response", status: "completed", service_tier: "default", output_text: '{"probe":"ok"}',
  usage: { input_tokens: 100, output_tokens: 50, input_tokens_details: { cached_tokens: 20 } } };
describe("official evaluation transport", () => {
  it("captures actual capability responses without inferring availability from configuration", async () => {
    const calls: { url: string; options: RequestInit }[] = [];
    const transport = createLiveProviderEvalTransport({ profileIds: ["luna-high"], apiKeys: { openai: "test-secret" },
      fetchFn: async (url, options) => { calls.push({ url: String(url), options: options ?? {} }); return response(openai); } });
    const result = await transport(request());
    expect(result).toMatchObject({ status: "completed", reportedModel: "gpt-6-luna", usage: { inputTokens: 100, outputTokens: 50, cachedInputTokens: 20 }, payload: { probe: "ok" } });
    expect(calls[0]?.url).toBe("https://api.openai.com/v1/responses");
    expect(calls[0]?.options.redirect).toBe("error");
    expect(JSON.parse(String(calls[0]?.options.body))).toMatchObject({ store: false, service_tier: "default", reasoning: { effort: "high" }, max_output_tokens: 1024, text: { format: { strict: true } } });
    expect(JSON.stringify(result)).not.toContain("test-secret");
  });
  it("preserves known billed usage for invalid JSON and refusal", async () => {
    for (const payload of [{ ...openai, output_text: "not json" }, { ...openai, status: "incomplete", output_text: "" }]) {
      const transport = createLiveProviderEvalTransport({ profileIds: ["luna-high"], apiKeys: { openai: "synthetic" }, fetchFn: async () => response(payload) });
      expect(await transport(request())).toMatchObject({ usage: { inputTokens: 100, outputTokens: 50 }, payload: null });
    }
  });
  it("reconciles reported OpenAI totals before returning evaluation usage", async () => {
    const fetchFn = vi.fn<typeof fetch>();
    const transport = createLiveProviderEvalTransport({ profileIds: ["luna-high"], apiKeys: { openai: "synthetic" }, fetchFn });
    for (const reported of [{}, { total_tokens: 150, output_tokens_details: {} },
      { output_tokens_details: { reasoning_tokens: 0 } },
      { total_tokens: 150, output_tokens_details: { reasoning_tokens: 30 } }]) {
      fetchFn.mockReset().mockResolvedValueOnce(response({ ...openai, usage: { ...openai.usage, ...reported } }));
      await expect(transport(request())).resolves.toMatchObject({
        status: "completed", reportedModel: "gpt-6-luna", responseReference: openai.id,
        usage: { inputTokens: 100, outputTokens: 50, cachedInputTokens: 20 }, payload: { probe: "ok" },
      });
      expect(fetchFn).toHaveBeenCalledOnce();
    }

    const invalidUsage = [
      ...[149, "150", null, -1, 150.5, Number.MAX_SAFE_INTEGER + 1].map(total => ({ ...openai.usage, total_tokens: total })),
      { input_tokens: Number.MAX_SAFE_INTEGER, output_tokens: 1, total_tokens: Number.MAX_SAFE_INTEGER },
      ...[51, "1", null, -1, 0.5, Number.MAX_SAFE_INTEGER + 1].map(reasoning => ({
        ...openai.usage, total_tokens: 150, output_tokens_details: { reasoning_tokens: reasoning },
      })),
      { ...openai.usage, output_tokens_details: null },
    ];
    for (const usage of invalidUsage) {
      fetchFn.mockReset().mockResolvedValueOnce(response({ ...openai, usage }));
      await expect(transport(request())).resolves.toMatchObject({
        status: "failed", httpStatus: 200, reportedModel: null, responseReference: openai.id, usage: null, payload: null,
      });
      expect(fetchFn).toHaveBeenCalledOnce();
    }
  });
  it("holds complete and partial evaluation text with provably zero visible output tokens", async () => {
    const geminiId = "gemini-fixture-visible-tokens";
    const cases = [
      ["luna-high", "openai", { ...openai, usage: { ...openai.usage, output_tokens: 0, total_tokens: 100 } }, openai.id],
      ["luna-high", "openai", { ...openai, status: "incomplete", output_text: '{"probe":',
        usage: { ...openai.usage, output_tokens_details: { reasoning_tokens: 50 } } }, openai.id],
      ["gemini-flash-high", "google", { modelVersion: "gemini-3.8-flash", responseId: geminiId,
        candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ text: '{"probe":' }] } }],
        usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 0, thoughtsTokenCount: 3 } }, geminiId],
      ["luna-high", "openai", { ...openai, usage: { ...openai.usage, output_tokens_details: { reasoning_tokens: 50 } } }, openai.id],
      ["gemini-flash-high", "google", { modelVersion: "gemini-3.8-flash", responseId: geminiId,
        candidates: [{ finishReason: "STOP", content: { parts: [{ text: '{"probe":"ok"}' }] } }],
        usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 0, thoughtsTokenCount: 3, totalTokenCount: 103 } }, geminiId],
    ] as const;
    for (const [profile, provider, payload, responseReference] of cases) {
      const fetchFn = vi.fn(async () => response(payload));
      const evaluate = createLiveProviderEvalTransport({ profileIds: [profile], apiKeys: { [provider]: "synthetic" }, fetchFn });
      await expect.soft(evaluate(request(profile))).resolves.toMatchObject({
        status: "failed", responseReference, usage: null, payload: null,
      });
      expect(fetchFn).toHaveBeenCalledOnce();
    }
  });
  it("preserves consistent evaluation usage when reported visible output is permitted", async () => {
    const cases = [
      ["luna-high", "openai", openai, 50, { probe: "ok" }],
      ["luna-high", "openai", { ...openai, status: "incomplete", output_text: '{"probe":' }, 50, null],
      ["gemini-flash-high", "google", { modelVersion: "gemini-3.8-flash",
        candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ text: '{"probe":' }] } }],
        usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 1, thoughtsTokenCount: 2 } }, 3, null],
      ["luna-high", "openai", { ...openai, usage: { ...openai.usage, output_tokens_details: { reasoning_tokens: 49 } } }, 50, { probe: "ok" }],
      ["luna-high", "openai", { ...openai, output_text: undefined,
        output: [{ type: "message", content: [{ type: "refusal" }] }], usage: { ...openai.usage, output_tokens: 0 } }, 0, null],
      ["luna-high", "openai", { ...openai, output_text: " ", usage: { ...openai.usage,
        output_tokens_details: { reasoning_tokens: 50 } } }, 50, null],
      ["gemini-flash-high", "google", { modelVersion: "gemini-3.8-flash", candidates: [{ finishReason: "STOP",
        content: { parts: [{ thought: true, text: "Synthetic thought" }, { text: " " }] } }],
        usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 0, thoughtsTokenCount: 3 } }, 3, null],
      ["gemini-flash-high", "google", { modelVersion: "gemini-3.8-flash", candidates: [{ finishReason: "STOP",
        content: { parts: [{ text: '{"probe":"ok"}' }] } }],
        usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 1, thoughtsTokenCount: 3 } }, 4, { probe: "ok" }],
    ] as const;
    for (const [profile, provider, payload, outputTokens, expectedPayload] of cases) {
      const evaluate = createLiveProviderEvalTransport({ profileIds: [profile], apiKeys: { [provider]: "synthetic" },
        fetchFn: async () => response(payload) });
      await expect(evaluate(request(profile))).resolves.toMatchObject({ usage: { outputTokens }, payload: expectedPayload });
    }
  });
  it("holds OpenAI evaluation usage for an unpriced reported service tier", async () => {
    const fetchFn = vi.fn<typeof fetch>();
    const transport = createLiveProviderEvalTransport({ profileIds: ["luna-high"], apiKeys: { openai: "synthetic" }, fetchFn });
    for (const serviceTier of [undefined, "default"]) {
      fetchFn.mockReset().mockResolvedValueOnce(response({ ...openai, service_tier: serviceTier }));
      await expect(transport(request())).resolves.toMatchObject({
        status: "completed", reportedModel: "gpt-6-luna", responseReference: openai.id,
        usage: { inputTokens: 100, outputTokens: 50, cachedInputTokens: 20 }, payload: { probe: "ok" },
      });
      expect(fetchFn).toHaveBeenCalledOnce();
    }

    fetchFn.mockReset().mockResolvedValueOnce(response({ ...openai, service_tier: "" }));
    await expect(transport(request())).resolves.toMatchObject({
      status: "failed", httpStatus: 200, reportedModel: null, responseReference: openai.id, usage: null, payload: null,
    });
    expect(fetchFn).toHaveBeenCalledOnce();
  });
  it("sends a valid client trace only to OpenAI and retains a timeout as unknown", async () => {
    const trace = "e341945d-1b77-4315-9720-a6761ebd0b11";
    const headers: Headers[] = [];
    const transport = createLiveProviderEvalTransport({ profileIds: ["luna-high", "gemini-flash-high"],
      apiKeys: { openai: "synthetic", google: "synthetic" }, fetchFn: async (_url, options) => {
        headers.push(new Headers(options?.headers));
        throw new Error("synthetic network timeout");
      } });
    const timeout = await transport({ ...request(), clientRequestId: trace });
    expect(timeout).toMatchObject({
      status: "failed", usage: null, responseReference: null,
    });
    expect(timeout.httpStatus).toBeUndefined();
    expect(headers[0]?.get("X-Client-Request-Id")).toBe(trace);
    await transport(request());
    expect(headers[1]?.has("X-Client-Request-Id")).toBe(false);
    await transport(request("gemini-flash-high"));
    expect(headers[2]?.has("X-Client-Request-Id")).toBe(false);
    await expect(transport({ ...request(), clientRequestId: "x\r\ninvalid" })).rejects.toThrow(/trace/i);
    await expect(transport({ ...request("gemini-flash-high"), clientRequestId: trace })).rejects.toThrow(/trace/i);
    expect(headers).toHaveLength(3);
  });
  it("preserves the OpenAI request identifier when the response body fails after headers", async () => {
    const responseReference = "req_synthetic_body_failure";
    const headers = { "x-request-id": responseReference };
    const failedBodies = [
      new Response(new ReadableStream({ start: stream => stream.error(new DOMException("private body timeout", "AbortError")) }), { status: 202, headers }),
      new Response(JSON.stringify({ secret: "private invalid envelope" }), { headers }),
      new Response("{}", { headers: { ...headers, "content-length": "1048577" } }),
    ];
    for (const failedBody of failedBodies) {
      const transport = createLiveProviderEvalTransport({ profileIds: ["luna-high"], apiKeys: { openai: "synthetic" },
        fetchFn: async () => failedBody });
      const result = await transport(request());
      expect(result).toMatchObject({ status: "failed", httpStatus: failedBody.status, usage: null, responseReference, reportedModel: null, payload: null });
      expect(JSON.stringify(result)).not.toContain("private");
    }
  });
  it("preserves a body-only provider reference when the response omits the model", async () => {
    const openAiBody = { ...openai, model: undefined };
    const googleBody = { responseId: "synthetic-gemini-response", candidates: [{ finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 50 } };
    for (const [profileId, body, responseReference] of [["luna-high", openAiBody, openAiBody.id],
      ["gemini-flash-high", googleBody, googleBody.responseId]] as const) {
      const transport = createLiveProviderEvalTransport({ profileIds: [profileId], apiKeys: { openai: "synthetic", google: "synthetic" },
        fetchFn: async () => response(body) });
      await expect(transport(request(profileId))).resolves.toMatchObject({ reportedModel: null, usage: null, responseReference });
    }
  });
  it("normalizes provider references before choosing a fallback", async () => {
    const google = { modelVersion: "gemini-3.8-flash", candidates: [{ finishReason: "STOP", content: { parts: [{ text: '{"probe":"ok"}' }] } }],
      usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 50 } };
    const cases = [
      ["luna-high", { ...openai, id: " \topenai-body\n" }, " \t ", "openai-body"],
      ["luna-high", { ...openai, id: " \t\n" }, " \t ", null],
      ["luna-high", openai, "openai-header", "openai-header"],
      ["gemini-flash-high", { ...google, responseId: " \t\n" }, "google-header", "google-header"],
      ["gemini-flash-high", { ...google, responseId: " \tgoogle-body\n" }, "google-header", "google-body"],
    ] as const;
    for (const [profileId, body, header, responseReference] of cases) {
      const transport = createLiveProviderEvalTransport({ profileIds: [profileId], apiKeys: { openai: "synthetic", google: "synthetic" },
        fetchFn: async () => new Response(JSON.stringify(body), { headers: { "x-request-id": header } }) });
      await expect.soft(transport(request(profileId))).resolves.toMatchObject({ status: "completed", responseReference });
    }
  });
  it("keeps v4 response body identity separate from request aliases including failures", async () => {
    const google = { modelVersion: "gemini-3.8-flash", responseId: "synthetic-gemini-body",
      candidates: [{ finishReason: "STOP", content: { parts: [{ text: '{"probe":"ok"}' }] } }],
      usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 50 } };
    const requestReference = "synthetic-request-alias";
    const headers = { "x-request-id": requestReference };
    const cases = [
      ["luna-high", new Response(JSON.stringify(openai), { headers }), "completed", openai.id],
      ["luna-high", new Response(JSON.stringify({ ...openai, id: " " }), { headers }), "completed", null],
      ["luna-high", new Response(JSON.stringify({ ...openai, usage: null }), { headers }), "failed", openai.id],
      ["luna-high", new Response("{", { headers }), "failed", null],
      ["luna-high", new Response(null, { headers, status: 503 }), "failed", null],
      ["gemini-flash-high", new Response(JSON.stringify(google), { headers }), "completed", google.responseId],
      ["gemini-flash-high", new Response(JSON.stringify({ ...google, responseId: undefined }), { headers }), "completed", null],
    ] as const;
    for (const [profileId, body, status, responseReference] of cases) {
      const transport = createLiveProviderEvalTransport({ profileIds: [profileId], apiKeys: { openai: "synthetic", google: "synthetic" }, fetchFn: async () => body });
      await expect(transport({ ...request(profileId), canonicalResponseIdentity: true })).resolves
        .toMatchObject({ status, responseReference, requestReference });
    }
  });
  it("records unavailable or unknown usage without echoing raw service errors", async () => {
    for (const [payload, status] of [[{ secret: "sensitive provider error" }, 403], [{ ...openai, service_tier: "priority" }, 200], [{ ...openai, usage: { input_tokens: 10, output_tokens: 10, input_tokens_details: { cache_write_tokens: 5 } } }, 200]] as const) {
      const transport = createLiveProviderEvalTransport({ profileIds: ["luna-high"], apiKeys: { openai: "synthetic" }, fetchFn: async () => response(payload, status) });
      const result = await transport(request());
      expect(result.usage).toBeNull(); expect(JSON.stringify(result)).not.toContain("sensitive provider error");
    }
  });
  it("counts Gemini reasoning once and uses its explicitly selected profile", async () => {
    let body: Record<string, unknown> = {};
    const transport = createLiveProviderEvalTransport({ profileIds: ["gemini-flash-high"], apiKeys: { google: "synthetic" }, fetchFn: async (url, options) => {
      expect(String(url)).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent");
      body = JSON.parse(String(options?.body));
      return response({ modelVersion: "gemini-3.8-flash", responseId: "synthetic", candidates: [{ finishReason: "STOP", content: { parts: [{ thought: true, text: "hidden reasoning" }, { text: '{"probe":"ok"}' }] } }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20, thoughtsTokenCount: 30, cachedContentTokenCount: 10 } });
    } });
    expect(await transport(request("gemini-flash-high"))).toMatchObject({ usage: { inputTokens: 100, outputTokens: 50, cachedInputTokens: 10 }, payload: { probe: "ok" } });
    expect(body).toMatchObject({ generationConfig: { maxOutputTokens: 1024, thinkingConfig: { thinkingLevel: "HIGH", includeThoughts: false } } });
  });
  it("applies Gemini billing checks to blocked evaluation responses", async () => {
    const usageMetadata = { promptTokenCount: 100, candidatesTokenCount: 0, cachedContentTokenCount: 10,
      totalTokenCount: 100, toolUsePromptTokenCount: 0, serviceTier: "standard" };
    const blocked = { modelVersion: "gemini-3.8-flash", promptFeedback: { blockReason: "SAFETY" }, usageMetadata };
    const evaluate = (payload: unknown) => createLiveProviderEvalTransport({ profileIds: ["gemini-flash-high"],
      apiKeys: { google: "synthetic" }, fetchFn: async () => response(payload),
    })(request("gemini-flash-high"));

    for (const candidates of [undefined, []]) {
      await expect.soft(evaluate({ ...blocked, candidates })).resolves.toMatchObject({
        status: "incomplete", usage: { inputTokens: 100, outputTokens: 0, cachedInputTokens: 10 }, payload: null,
      });
    }
    const usageWithThoughts = { ...usageMetadata, candidatesTokenCount: undefined, thoughtsTokenCount: 3, totalTokenCount: 103 };
    await expect.soft(evaluate({ ...blocked, usageMetadata: usageWithThoughts })).resolves.toMatchObject({
      status: "incomplete", usage: { inputTokens: 100, outputTokens: 3, cachedInputTokens: 10 }, payload: null,
    });
    await expect.soft(evaluate({ ...blocked, promptFeedback: undefined, candidates: [{ finishReason: "STOP", content: { parts: [{ text: '{}' }] } }],
      usageMetadata: usageWithThoughts,
    })).resolves.toMatchObject({ status: "failed", usage: null, payload: null });
    const invalidUsage = [
      { serviceTier: "priority" }, { toolUsePromptTokenCount: 5, totalTokenCount: 105 },
      { totalTokenCount: 99 }, { candidatesTokenCount: 1, totalTokenCount: 101 },
      { candidatesTokenCount: undefined, thoughtsTokenCount: 3, totalTokenCount: 102 },
    ];
    for (const details of invalidUsage) {
      await expect.soft(evaluate({ ...blocked, candidates: [], usageMetadata: { ...usageMetadata, ...details } }), JSON.stringify(details))
        .resolves.toMatchObject({ status: "failed", usage: null, payload: null });
    }
    await expect(evaluate({ ...blocked, candidates: [], usageMetadata: { promptTokenCount: 100 } }))
      .resolves.toMatchObject({ status: "failed", usage: null, payload: null });
  });
  it("refuses missing keys, unselected models, oversized responses and cancellation", async () => {
    expect(() => createLiveProviderEvalTransport({ profileIds: ["luna-high"], apiKeys: {} })).toThrow(/configured key/);
    let calls = 0;
    const transport = createLiveProviderEvalTransport({ profileIds: ["luna-high"], apiKeys: { openai: "synthetic" }, fetchFn: async () => { calls++; return new Response("{}", { headers: { "content-length": "1048577" } }); } });
    await expect(transport(request("sol-low"))).rejects.toThrow(/Unapproved/);
    const controller = new AbortController(); controller.abort(); await expect(transport(request(), controller.signal)).rejects.toThrow();
    expect(calls).toBe(0);
    expect(await transport(request())).toMatchObject({ status: "failed", usage: null }); expect(calls).toBe(1);
  });
});
