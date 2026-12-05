import { performance } from "node:perf_hooks";
import { z } from "zod";
import { geminiTextResponseSchema, readGeminiTextResponse } from "../../packages/engine/src/ai-gemini-text-response";
import { assertOpenAiVisibleOutputUsage, openAiUsageSchema } from "../../packages/engine/src/ai-openai-usage";
import { getProviderEvalCatalog } from "../../packages/engine/src/provider-eval-provenance";
import { evalHttpStatusSchema, evalUsageSchema, normalizeProviderEvalReference,
  type ProviderEvalRequest, type ProviderEvalTransport, type ProviderEvalTransportResult } from "./provider-eval-runner";
import { PROVIDER_EVAL_CONTRACT as contract, providerEvalClientTrace } from "./provider-eval-contract";
const openAiEnvelope = z.object({ model: z.string(), id: z.string().optional(), service_tier: z.string().optional(), status: z.string(),
  output_text: z.string().optional(), output: z.array(z.object({ type: z.string(), content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional() })).optional(),
  usage: openAiUsageSchema });
const googleEnvelope = geminiTextResponseSchema.extend({ modelVersion: z.string(), responseId: z.string().optional() });
const openAiBodyReference = openAiEnvelope.pick({ id: true });
const googleBodyReference = googleEnvelope.pick({ responseId: true });
async function readBounded(response: Response) {
  if (!response.body || Number(response.headers.get("content-length")) > contract.responseByteLimit) throw new Error("Bounded response unavailable.");
  const reader = response.body.getReader(); let size = 0; const chunks: Uint8Array[] = [];
  try { for (;;) { const { done, value } = await reader.read(); if (done) break;
    size += value.byteLength; if (size > contract.responseByteLimit) { await reader.cancel(); throw new Error("Response too large."); } chunks.push(value); }
  } finally { reader.releaseLock(); }
  const buffer = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { buffer.set(chunk, offset); offset += chunk.byteLength; }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(buffer)) as unknown;
}
/** Fixed official endpoints, one attempt, no tools, redirects, persisted conversation, automatic retries or continuations. */
export function createLiveProviderEvalTransport(options: { profileIds: string[]; catalogVersion?: string;
  apiKeys: { openai?: string; google?: string }; fetchFn?: typeof fetch }): ProviderEvalTransport {
  const { profiles } = getProviderEvalCatalog(options.catalogVersion);
  const allowed = new Map<string, ProviderEvalRequest["profile"]>();
  for (const id of options.profileIds) {
    const profile = profiles.find(item => item.id === id);
    if (!profile || !options.apiKeys[profile.provider]?.trim()) throw new Error("Every selected evaluation provider needs an explicitly configured key.");
    allowed.set(id, profile);
  }
  return async (request: ProviderEvalRequest, outerSignal?: AbortSignal): Promise<ProviderEvalTransportResult> => {
    const profile = allowed.get(request.profile.id);
    if (!profile || profile.provider !== request.profile.provider || profile.model !== request.profile.model
      || profile.effort !== request.profile.effort) throw new Error("Unapproved evaluation profile.");
    const signal = outerSignal ? AbortSignal.any([outerSignal, AbortSignal.timeout(request.timeoutMs)]) : AbortSignal.timeout(request.timeoutMs);
    signal.throwIfAborted();
    const started = performance.now(); const openai = request.profile.provider === "openai";
    const trace = request.clientRequestId;
    if (trace !== undefined && (!openai || !providerEvalClientTrace.test(trace))) {
      throw new Error("Invalid provider client trace.");
    }
    const headers: Record<string, string> = openai
      ? { "Content-Type": "application/json", Authorization: `Bearer ${options.apiKeys.openai}` }
      : { "Content-Type": "application/json", "x-goog-api-key": options.apiKeys.google ?? "" };
    if (trace) headers[contract.openai.clientTrace.header] = trace;
    const url = openai ? contract.openai.endpoint : `${contract.google.endpoint}${encodeURIComponent(request.profile.model)}${contract.google.methodSuffix}`;
    const instructions = contract.safetyInstructions;
    const body = openai ? { model: request.profile.model, store: contract.openai.store, service_tier: contract.openai.serviceTier, reasoning: { effort: request.profile.effort },
      ...(request.profile.model.startsWith(contract.openai.cache.modelPrefix) ? { prompt_cache_options: { mode: contract.openai.cache.mode, ttl: contract.openai.cache.ttl } } : {}),
      max_output_tokens: request.maxOutputTokens, instructions, input: JSON.stringify(request.content),
      text: { format: { type: "json_schema", name: contract.openai.formatName, strict: contract.openai.strict, schema: request.jsonSchema } } }
      : { systemInstruction: { parts: [{ text: instructions }] }, contents: [{ role: "user", parts: [{ text: JSON.stringify(request.content) }] }],
        generationConfig: { responseMimeType: contract.google.mimeType, responseJsonSchema: request.jsonSchema,
          maxOutputTokens: request.maxOutputTokens, thinkingConfig: { thinkingLevel: contract.google.thinkingLevel, includeThoughts: contract.google.includeThoughts } } };
    let bodyReference: string | null = null;
    let requestReference: string | null = null;
    const references = () => request.canonicalResponseIdentity
      ? { responseReference: bodyReference, requestReference }
      : { responseReference: openai ? requestReference ?? bodyReference : bodyReference ?? requestReference };
    let httpStatus: number | undefined;
    try {
      const response = await (options.fetchFn ?? fetch)(url, { method: contract.method, redirect: contract.redirect, signal,
        headers, body: JSON.stringify(body) });
      httpStatus = evalHttpStatusSchema.safeParse(response.status).data;
      requestReference = normalizeProviderEvalReference(response.headers.get(contract.responseIdentity.requestHeader));
      if (!response.ok) return { status: [401, 403, 404].includes(response.status) ? "unavailable" : "failed", httpStatus, usage: null,
        elapsedMs: performance.now() - started, reportedModel: null, ...references(), payload: null };
      const payload = await readBounded(response);
      let outputText: string; let usage; let complete: boolean; let reportedModel: string;
      if (openai) {
        bodyReference = normalizeProviderEvalReference(openAiBodyReference.safeParse(payload).data?.[contract.responseIdentity.openaiBodyField]);
        const envelope = openAiEnvelope.parse(payload);
        if (envelope.service_tier !== undefined && envelope.service_tier !== "default") throw new Error("Unpriced tier.");
        const { input_tokens: inputTokens, output_tokens: outputTokens, total_tokens: totalTokens } = envelope.usage;
        if (totalTokens !== undefined && BigInt(totalTokens) !== BigInt(inputTokens) + BigInt(outputTokens)) {
          throw new Error("OpenAI returned an inconsistent total token count.");
        }
        const details = envelope.usage.input_tokens_details; const writes = details?.cache_write_tokens_details;
        if ((details?.cache_write_tokens ?? 0) !== (writes?.ttl_30m_tokens ?? 0) + (writes?.ttl_12h_tokens ?? 0)) throw new Error("Unpriced cache duration.");
        usage = evalUsageSchema.parse({ inputTokens, outputTokens,
          cachedInputTokens: details?.cached_tokens ?? 0, cacheWrite30mTokens: writes?.ttl_30m_tokens ?? 0, cacheWrite12hTokens: writes?.ttl_12h_tokens ?? 0 });
        complete = envelope.status === "completed" && !envelope.output?.some(item => item.content?.some(part => part.type === "refusal"));
        outputText = envelope.output_text ?? envelope.output?.flatMap(item => item.type === "message" ? item.content?.filter(part => part.type === "output_text").map(part => part.text ?? "") ?? [] : []).join("") ?? "";
        assertOpenAiVisibleOutputUsage(envelope.usage, outputText);
        reportedModel = envelope.model;
      } else {
        bodyReference = normalizeProviderEvalReference(googleBodyReference.safeParse(payload).data?.[contract.responseIdentity.googleBodyField]);
        const envelope = googleEnvelope.parse(payload);
        ({ completed: complete, outputText, usage } = readGeminiTextResponse(envelope));
        reportedModel = envelope.modelVersion;
      }
      let parsedOutput: unknown = null;
      try { parsedOutput = JSON.parse(outputText); } catch { /* Known usage remains billable even when output is invalid. */ }
      return { status: complete ? "completed" : "incomplete", httpStatus, usage, elapsedMs: performance.now() - started, reportedModel, ...references(), payload: parsedOutput };
    } catch {
      // Never echo provider bodies, keys, transport errors or partial private-looking output.
      return { status: "failed", httpStatus, usage: null, elapsedMs: performance.now() - started, reportedModel: null, ...references(), payload: null };
    }
  };
}
