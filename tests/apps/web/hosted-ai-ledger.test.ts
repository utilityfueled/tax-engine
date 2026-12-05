import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { z } from "zod";
import { providerEvalCorpusDigest } from "../../../packages/engine/src/provider-eval-provenance";
import { executeAiTask, type AiTaskExecution } from "../../../apps/web/src/lib/ai-task-adapter";
import { resolveHostedAiBudgetCycle } from "../../../apps/web/src/lib/hosted-ai-helper-billing";
import { createHostedAiLedger } from "../../../apps/web/src/lib/hosted-ai-ledger";
import { ensureHostedAiLedgerSchema } from "../../../apps/web/src/lib/hosted-ai-ledger-schema";
import { ensureHostedAiStorageModeSchema } from "../../../apps/web/src/lib/hosted-ai-storage-mode";
import { hostedAiTaskAccounting } from "../../../apps/web/src/lib/hosted-ai-task-accounting";
import { getHostedAiBudgetSnapshot } from "../../../apps/web/src/lib/hosted-ai-usage-db";
import { resolveHostedEntitlement } from "../../../apps/web/src/lib/hosted-plan-access";
import { createProviderWorkspaceRouteHandlers } from "../../../apps/web/src/lib/provider-workspace-route";

const { getHostedServerDatabase } = vi.hoisted(() => ({ getHostedServerDatabase: vi.fn() }));
vi.mock("../../../apps/web/src/lib/hosted-server-db", () => ({ getHostedServerDatabase, ensureHostedAppSchema: async () => {} }));
vi.mock("server-only", () => ({}));

const base = { ownerId: "synthetic-owner", requestId: "request-1", payloadDigest: "a".repeat(64), cycleKey: "2026-10", includedBudgetCents: 3, maximumChargeCents: 2 };
describe("AI ledger input boundary", () => {
  it.each([-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])("rejects invalid reserve cents %s before DB access", async cents => {
    const connect = vi.fn();
    await expect(createHostedAiLedger({ connect } as never, "test").reserve({ ...base, maximumChargeCents: cents })).rejects.toThrow();
    expect(connect).not.toHaveBeenCalled();
  });
  it.each([{ ownerId: "" }, { payloadDigest: "raw taxpayer contents" }, { cycleKey: "" }, { maximumChargeCents: 0 }])("rejects invalid metadata %j", async fields => {
    const connect = vi.fn();
    await expect(createHostedAiLedger({ connect } as never, "test").reserve({ ...base, ...fields })).rejects.toThrow();
    expect(connect).not.toHaveBeenCalled();
  });
});

// Explicit isolated PostgreSQL only. No default or staging DATABASE_URL is reused.
const databaseUrl = process.env.TAX_ENGINE_TEST_AI_LEDGER_DATABASE_URL;
describe.skipIf(!databaseUrl)("AI credits against isolated PostgreSQL", () => {
  const require = createRequire(new URL("../../../apps/web/package.json", import.meta.url));
  const { Pool } = require("pg") as typeof import("../../../apps/web/node_modules/pg");
  const pool = new Pool({ connectionString: databaseUrl, max: 10 });
  const ledger = createHostedAiLedger(pool, "test");
  const usage = { inputTokens: 1000, outputTokens: 1000, cachedInputTokens: 200 };
  const first = { ownerId: base.ownerId, requestId: base.requestId, attempt: 1 as const };
  async function start(fields = {}) {
    return ledger.start({ ...first, task: "workspace-summary", profileId: "luna-high", startedAt: "2026-10-25T02:00:00Z", ...fields });
  }
  beforeAll(async () => {
    if (!databaseUrl || !/^postgres(?:ql)?:\/\/(?:ai_test@)?(?:127\.0\.0\.1|localhost):/.test(databaseUrl)) throw new Error("Use a disposable loopback PostgreSQL database.");
    await pool.query(`CREATE TABLE IF NOT EXISTS hosted_ai_credit_purchases (checkout_session_id TEXT PRIMARY KEY, owner_id TEXT, credited_budget_cents BIGINT);
      CREATE TABLE IF NOT EXISTS hosted_ai_usage_ledger (request_id TEXT PRIMARY KEY, owner_id TEXT, cycle_key TEXT, included_charge_cents BIGINT, purchased_charge_cents BIGINT);
      CREATE TABLE IF NOT EXISTS hosted_ai_credit_issuances (issuance_id TEXT PRIMARY KEY);`);
    await ensureHostedAiLedgerSchema(pool);
    await ensureHostedAiStorageModeSchema(pool);
    // This disposable fixture's existing grants and charges are synthetic test rows.
    await pool.query("INSERT INTO hosted_ai_storage_mode (mode) VALUES ('test') ON CONFLICT DO NOTHING");
  });
  beforeEach(async () => { await pool.query("TRUNCATE hosted_ai_attempts, hosted_ai_reservations, hosted_ai_credit_purchases, hosted_ai_usage_ledger"); });
  afterAll(async () => { await pool.end(); });
  it.each(["req_ReceiptOnce", "resp_ReceiptOnce"])("prices a provider receipt once across concurrent owners (%s)", async providerRequestId => {
    const owners = [base.ownerId, "other-synthetic-owner"];
    const outcomes = await Promise.all(owners.map(async ownerId => {
      await ledger.reserve({ ...base, ownerId });
      await start({ ownerId });
      return { ...first, ownerId, usage, accepted: true, final: true, providerRequestId };
    }));
    const settlements = await Promise.allSettled(outcomes.map(outcome => ledger.settle(outcome)));
    expect(settlements.map(result => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    const winner = settlements.findIndex(result => result.status === "fulfilled");
    const loser = settlements.findIndex(result => result.status === "rejected");
    await expect(ledger.settle(outcomes[winner])).resolves.toMatchObject({ state: "settled", chargedCents: 1, reservedCents: 0 });
    expect(settlements[loser]).toMatchObject({ reason: expect.objectContaining({ message: expect.stringMatching(/provider usage identifier already settles/i) }) });
    await expect(ledger.settle(outcomes[loser])).rejects.toThrow(/authoritative reconciliation reference/i);
    const losingReservation = await ledger.reserve({ ...base, ownerId: owners[loser] });
    expect(losingReservation.reservation).toMatchObject({ state: "reconciliation-required", chargedCents: 0, reservedCents: 2 });
    const evidence = { reconciliationReference: "synthetic-provider:distinct-use", reconciledModelId: "gpt-6-luna" };
    await expect(ledger.settle({ ...outcomes[loser], ...evidence }))
      .rejects.toThrow(/provider usage identifier already settles/i);
    await expect(ledger.settle({ ...outcomes[loser], ...evidence, providerRequestId: "req_DistinctReceipt" }))
      .resolves.toMatchObject({ state: "settled", chargedCents: 1, reservedCents: 0 });
  });

  it("prices one response once even with distinct request headers across owners", async () => {
    const outcomes = await Promise.all([base.ownerId, "other-synthetic-owner"].map(async (ownerId, index) => {
      await ledger.reserve({ ...base, ownerId });
      await start({ ownerId });
      return { ...first, ownerId, usage, accepted: true, final: true, providerRequestId: `req_Header${index}`, providerResponseId: "resp_SameUsage" };
    }));
    const settlements = await Promise.allSettled(outcomes.map(outcome => ledger.settle(outcome)));
    expect(settlements.map(result => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    const winner = settlements.findIndex(result => result.status === "fulfilled");
    const loser = 1 - winner;
    await expect(ledger.settle(outcomes[winner])).resolves.toMatchObject({ state: "settled", chargedCents: 1, reservedCents: 0 });
    expect(settlements[loser]).toMatchObject({ reason: expect.objectContaining({ message: expect.stringMatching(/provider usage identifier already settles/i) }) });
    await expect(ledger.settle(outcomes[loser])).rejects.toThrow(/authoritative reconciliation reference/i);
    await expect(ledger.reserve({ ...base, ownerId: outcomes[loser].ownerId })).resolves.toMatchObject({
      reservation: { state: "reconciliation-required", chargedCents: 0, reservedCents: 2 },
    });
  });

  it("prices a Gemini body response once and retains a duplicate unknown hold", async () => {
    getHostedServerDatabase.mockResolvedValue({ pool });
    const responseId = "resp_FixtureGemini";
    const responseKey = `google:generate-content:sha256:${createHash("sha256").update(responseId).digest("hex")}`;
    const request = { task: "workspace-summary" as const, redactedText: "Synthetic form requires review.",
      instructions: "Describe the next step.", schema: z.strictObject({ summary: z.string() }), validateGrounding() {} };
    const run = (suffix: string, modelVersion = "gemini-3.8-flash") => executeAiTask(request, {
      ...hostedAiTaskAccounting({ ...base, ownerId: `gemini-owner-${suffix}`, requestId: `gemini-request-${suffix}`,
        cycleKey: "2027-01", includedBudgetCents: 100, requestPayload: request.redactedText }, {}),
      mode: "evaluation", provider: "google", syntheticFixtureId: "gemini-receipt-synthetic", apiKey: "synthetic-key",
      now: () => "2027-01-15T12:00:00Z",
      fetchFn: async () => Response.json({ responseId, modelVersion,
        usageMetadata: { promptTokenCount: 1000, cachedContentTokenCount: 200, candidatesTokenCount: 100, thoughtsTokenCount: 900 },
        candidates: [{ finishReason: "STOP", content: { parts: [{ text: '{"summary":"Review the form."}' }] } }],
      }, { headers: { "x-request-id": `req_Fixture${suffix}` } }),
    });

    await expect(run("1")).resolves.toMatchObject({ accepted: true, accounting: { providerCostUsd: "0.00873", retailChargeCents: 1 } });
    await expect.soft(run("2")).rejects.toThrow(/provider usage identifier already settles/i);
    await expect(run("3", "gemini-3-flash-preview")).rejects.toThrow(/usage requires reconciliation/i);
    await expect.soft(ledger.settle({ ownerId: "gemini-owner-3", requestId: "gemini-request-3", attempt: 1,
      usage, accepted: false, final: true, reconciliationReference: "gemini:synthetic-usage-record", reconciledModelId: "gemini-3.8-flash" }))
      .rejects.toThrow(/provider usage identifier already settles/i);

    const { rows } = await pool.query(`SELECT a.state, a.provider_request_id, a.provider_response_id, a.provider_cost_usd::text AS cost,
      r.included_charge_cents::text AS charge, r.included_reserved_cents::text AS hold
      FROM hosted_ai_attempts a JOIN hosted_ai_reservations r USING (owner_id, request_id) ORDER BY a.request_id`);
    expect(rows).toEqual([
      { state: "accepted", provider_request_id: null, provider_response_id: responseKey, cost: "0.00873", charge: "1", hold: "0" },
      { state: "unknown", provider_request_id: null, provider_response_id: null, cost: null, charge: "0", hold: "7" },
      { state: "unknown", provider_request_id: null, provider_response_id: responseKey, cost: null, charge: "0", hold: "7" },
    ]);
  });

  it("holds a response alias already priced under the legacy request field", async () => {
    const response = "resp_LegacyRecorded";
    await ledger.reserve(base);
    await start();
    await ledger.settle({ ...first, usage, accepted: true, final: true });
    await pool.query("UPDATE hosted_ai_attempts SET provider_request_id=$1 WHERE owner_id=$2 AND request_id=$3",
      [response, first.ownerId, first.requestId]);
    const other = { ...first, ownerId: "other-synthetic-owner" };
    await ledger.reserve({ ...base, ownerId: other.ownerId });
    await start({ ownerId: other.ownerId });
    await ledger.unknown({ ...other, providerRequestId: "req_ObservedLater", providerResponseId: response });
    await expect(ledger.settle({ ...other, usage, accepted: false, final: true,
      reconciliationReference: "synthetic-provider-report:legacy-response", reconciledModelId: "gpt-6-luna" }))
      .rejects.toThrow(/provider usage identifier already settles/i);
    await expect(ledger.reserve({ ...base, ownerId: other.ownerId })).resolves.toMatchObject({
      reservation: { state: "reconciliation-required", chargedCents: 0, reservedCents: 2 },
    });
  });

  it.each(["header-first", "legacy-body-first"])("retains a missing receipt alias on an anchored priced replay (%s)", async order => {
    const pair = { providerRequestId: "req_ReplayPair", providerResponseId: "resp_ReplayPair" };
    const bodyFirst = order === "legacy-body-first";
    await ledger.reserve(base);
    await start();
    const priced = { ...first, usage, accepted: true, final: true };
    const settled = await ledger.settle({ ...priced, providerRequestId: bodyFirst ? pair.providerResponseId : pair.providerRequestId });
    if (bodyFirst) {
      await pool.query(`UPDATE hosted_ai_attempts SET provider_request_id=$1, provider_response_id=NULL
        WHERE owner_id=$2 AND request_id=$3`, [pair.providerResponseId, first.ownerId, first.requestId]);
    }
    await expect(ledger.settle({ ...priced, ...pair })).resolves.toEqual(settled);
    const other = { ...priced, ownerId: "other-synthetic-owner" };
    await ledger.reserve({ ...base, ownerId: other.ownerId });
    await start({ ownerId: other.ownerId });
    const shared = bodyFirst
      ? { providerRequestId: pair.providerRequestId, providerResponseId: "resp_Unrelated" }
      : { providerRequestId: "req_Unrelated", providerResponseId: pair.providerResponseId };
    await expect(ledger.settle({ ...other, ...shared })).rejects.toThrow(/provider usage identifier already settles/i);
    const { rows } = await pool.query(`SELECT provider_request_id, provider_response_id, provider_cost_usd::text
      FROM hosted_ai_attempts WHERE owner_id=$1`, [first.ownerId]);
    expect(rows).toEqual([{ provider_request_id: pair.providerRequestId, provider_response_id: pair.providerResponseId, provider_cost_usd: "0.000582" }]);
  });

  // Spec: federal/ai-provider-refresh.yaml, provider-usage-receipt-once.
  it.each([
    { caseName: "priced reference alone", reference: "resp_OriginalUsage", receipt: undefined, error: /explicit provider receipt/i },
    { caseName: "unpriced reference alone", reference: "synthetic-provider:distinct-use", receipt: undefined, error: /explicit provider receipt/i },
    { caseName: "padded receipt", reference: "synthetic-provider:distinct-use", receipt: " resp_OriginalUsage ", error: /explicit provider receipt/i },
    { caseName: "priced reference with different receipt", reference: " resp_OriginalUsage ", receipt: "resp_VerifiedUsage", error: /provider usage identifier already settles/i },
  ])("requires separate proof to settle a receipt conflict ($caseName)", async ({ reference, receipt, error }) => {
    const other = { ...first, requestId: "held-usage" };
    const outcome = { usage, accepted: false, final: true };
    for (const attempt of [first, other]) {
      await expect(ledger.reserve({ ...base, includedBudgetCents: 4, requestId: attempt.requestId })).resolves.toMatchObject({ accepted: true });
      await start({ requestId: attempt.requestId });
    }
    await ledger.settle({ ...first, ...outcome, providerResponseId: "resp_OriginalUsage" });
    await expect(ledger.settle({ ...other, ...outcome, providerResponseId: "resp_OriginalUsage" }))
      .rejects.toThrow(/provider usage identifier already settles/i);

    const recovery = { ...other, ...outcome, reconciledModelId: "gpt-6-luna" };
    await expect(ledger.settle({ ...recovery, reconciliationReference: reference, providerResponseId: receipt }))
      .rejects.toThrow(error);
    const { rows } = await pool.query(`SELECT a.reconciliation_reason, a.reconciliation_reference, a.provider_response_id,
      a.provider_cost_usd::text AS cost, r.state, r.included_reserved_cents::text AS hold, r.included_charge_cents::text AS charge
      FROM hosted_ai_attempts a JOIN hosted_ai_reservations r USING (owner_id, request_id) WHERE a.request_id=$1`, [other.requestId]);
    expect(rows).toEqual([{ reconciliation_reason: "provider-receipt-conflict", reconciliation_reference: null,
      provider_response_id: null, cost: null, state: "reconciliation-required", hold: "2", charge: "0" }]);

    const verified = { ...recovery, reconciliationReference: "synthetic-provider:distinct-use", providerResponseId: "resp_VerifiedUsage" };
    await expect(ledger.settle({ ...verified, reconciledModelId: "gpt-6-sol" })).rejects.toThrow(/authorized model/i);
    const settled = await ledger.settle(verified);
    expect(settled).toMatchObject({ state: "settled", chargedCents: 1, reservedCents: 0 });
    await expect(ledger.settle({ ...other, ...outcome })).resolves.toEqual(settled);
  });

  it("holds duplicate unknown usage despite distinct reconciliation references", async () => {
    const providerRequestId = "req_UnknownReceipt";
    const other = { ...first, requestId: "second-request" };
    for (const identity of [first, other]) {
      await ledger.reserve({ ...base, includedBudgetCents: 4, requestId: identity.requestId });
      await start({ requestId: identity.requestId });
      await ledger.unknown({ ...identity, providerRequestId });
    }
    const outcome = { usage, accepted: false, final: true, reconciledModelId: "gpt-6-luna" };
    await ledger.settle({ ...first, ...outcome, reconciliationReference: "synthetic-provider:confirmed" });
    const recovery = { ...other, ...outcome, reconciliationReference: "synthetic-provider:second-evidence" };
    await expect(ledger.settle(recovery)).rejects.toThrow(/provider usage identifier already settles/i);
    await expect(ledger.settle({ ...recovery, providerResponseId: "resp_IndependentResponse" }))
      .rejects.toThrow(/provider usage identifier already settles/i);
    await expect(ledger.settle({ ...recovery, providerRequestId: "req_ReplacementRequest" }))
      .rejects.toThrow(/conflicting AI provider request identifier/i);
    const { rows } = await pool.query(`SELECT a.state, a.reconciliation_reason, a.provider_request_id,
      a.provider_cost_usd::text, r.included_reserved_cents, r.included_charge_cents
      FROM hosted_ai_attempts a JOIN hosted_ai_reservations r USING (owner_id, request_id) WHERE a.request_id=$1`, [other.requestId]);
    expect(rows).toEqual([{ state: "unknown", reconciliation_reason: "provider-receipt-conflict", provider_request_id: providerRequestId,
      provider_cost_usd: null, included_reserved_cents: "2", included_charge_cents: "0" }]);
  });

  it("keeps historical duplicate provider receipts through the additive index migration", async () => {
    const owners = [base.ownerId, "other-synthetic-owner"];
    for (const [index, ownerId] of owners.entries()) {
      await ledger.reserve({ ...base, ownerId });
      await start({ ownerId });
      await ledger.settle({ ...first, ownerId, usage, accepted: true, final: true, providerRequestId: `req_Legacy${index}` });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("DROP INDEX hosted_ai_attempt_priced_provider_request_idx");
      await client.query("ALTER TABLE hosted_ai_attempts DROP COLUMN provider_response_id, DROP COLUMN reconciliation_reason");
      await client.query("UPDATE hosted_ai_attempts SET provider_request_id='req_LegacyDuplicate'");
      await ensureHostedAiLedgerSchema(client);
      const { rows } = await client.query(`SELECT a.provider_request_id, a.provider_response_id, a.reconciliation_reason,
        a.provider_cost_usd::text, r.included_charge_cents
        FROM hosted_ai_attempts a JOIN hosted_ai_reservations r USING (owner_id, request_id) ORDER BY owner_id`);
      expect(rows).toEqual(Array.from({ length: 2 }, () => ({
        provider_request_id: "req_LegacyDuplicate", provider_response_id: null, reconciliation_reason: null,
        provider_cost_usd: "0.000582", included_charge_cents: "1"
      })));
    } finally {
      try { await client.query("ROLLBACK"); } finally { client.release(); }
    }
  });

  it("settles an authoritative usage reference only once across concurrent owners", async () => {
    const firstOwner = base.ownerId;
    const secondOwner = "different-synthetic-owner";
    const outcomes = await Promise.all([firstOwner, secondOwner].map(async ownerId => {
      await ledger.reserve({ ...base, ownerId });
      await start({ ownerId });
      await ledger.unknown({ ...first, ownerId });
      return { ...first, ownerId, usage, accepted: false, final: true, reconciledModelId: "gpt-6-luna" };
    }));
    const reference = "synthetic-provider-report:shared-usage-record";
    const settlements = await Promise.allSettled(outcomes.map((outcome, i) => ledger.settle({
      ...outcome, reconciliationReference: i === 0 ? reference : ` ${reference} `,
    })));
    expect(settlements.filter(result => result.status === "fulfilled")).toHaveLength(1);
    const winnerIndex = settlements.findIndex(result => result.status === "fulfilled");
    expect(settlements[1 - winnerIndex]).toMatchObject({ status: "rejected", reason: { message: expect.stringMatching(/reference already/i) } });
    expect(await ledger.settle({ ...outcomes[winnerIndex], reconciliationReference: ` ${reference} ` }))
      .toMatchObject({ state: "settled", chargedCents: 1, reservedCents: 0 });
    const held = await pool.query("SELECT state, included_reserved_cents, included_charge_cents FROM hosted_ai_reservations WHERE owner_id=$1", [outcomes[1 - winnerIndex].ownerId]);
    expect(held.rows).toEqual([{ state: "reconciliation-required", included_reserved_cents: "2", included_charge_cents: "0" }]);
  });
  it("preserves a historical settlement and rejects reuse of its padded reconciliation reference", async () => {
    await ledger.reserve(base);
    await start();
    await ledger.unknown(first);
    const reference = Array.from({ length: 100 }, (_, i) => createHash("sha512").update(String(i)).digest("base64")).join("");
    const outcome = { ...first, usage, accepted: false, final: true, reconciledModelId: "gpt-6-luna" };
    await ledger.settle({ ...outcome, reconciliationReference: reference });
    await pool.query("UPDATE hosted_ai_attempts SET reconciliation_reference=$1 WHERE owner_id=$2 AND request_id=$3", [
      `\t\uFEFF${reference}\u00a0 `, first.ownerId, first.requestId,
    ]);
    await expect(ledger.settle({ ...outcome, reconciliationReference: reference })).resolves.toMatchObject({ chargedCents: 1 });
    const next = { ...outcome, requestId: "another-synthetic-attempt" };
    await ledger.reserve({ ...base, maximumChargeCents: 1, requestId: next.requestId });
    await start({ requestId: next.requestId });
    await ledger.unknown(next);
    await expect(ledger.settle({ ...next, reconciliationReference: reference })).rejects.toThrow(/reference already/i);
  });
  it("serializes concurrent spend and releases the unused hold after exact settlement", async () => {
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => ledger.reserve({ ...base, requestId: `parallel-${i}` })));
    expect(results.filter(result => result.accepted)).toHaveLength(1);
    const requestId = results.find(result => result.accepted)?.reservation?.requestId;
    if (!requestId) throw new Error("Expected one accepted reservation.");
    await start({ requestId });
    const settled = await ledger.settle({ ...first, requestId, usage, accepted: true, final: true });
    expect(settled).toMatchObject({ state: "settled", reservedCents: 0, chargedCents: 1 });
    expect((await ledger.reserve(base)).accepted).toBe(true);
    const cost = await pool.query("SELECT provider_cost_usd::text FROM hosted_ai_attempts");
    expect(cost.rows[0].provider_cost_usd).toBe("0.000582");
  });
  // Spec: federal/ai-provider-refresh.yaml, hosted-settlement-retry.
  it.each([
    { interruption: "a transient SQL rollback", replyLost: false, persistent: false, checkoutError: undefined },
    { interruption: "an already committed write whose reply was lost", replyLost: true, persistent: false, checkoutError: undefined },
    { interruption: "a transient SQL failure that remains unresolved", replyLost: false, persistent: true, checkoutError: undefined },
    ...["timeout exceeded when trying to connect", "Connection terminated due to connection timeout"].map(checkoutError =>
      ({ interruption: checkoutError, replyLost: false, persistent: false, checkoutError })),
  ])("replays verified hosted settlement once after $interruption", async ({ replyLost, persistent, checkoutError }) => {
    const fetchFn = vi.fn(async () => Response.json({
      id: "resp_SettlementRetry", status: "completed", model: "gpt-6-luna",
      usage: { input_tokens: 120, output_tokens: 48 }, output_text: JSON.stringify({ answer: "Synthetic answer." }),
    }, { headers: { "x-request-id": "req_SettlementRetry" } }));
    const readSettlement = async () => (await pool.query(`SELECT a.state AS attempt, r.state AS reservation,
      a.provider_request_id AS request_id, a.provider_response_id AS response_id, a.usage,
      a.provider_cost_usd::text AS cost, r.included_charge_cents::text AS charge,
      r.included_reserved_cents::text AS hold, r.purchased_charge_cents::text AS purchased
      FROM hosted_ai_attempts a JOIN hosted_ai_reservations r USING (owner_id, request_id)`)).rows;
    let settlementCheckouts = 0;
    let settlementTransactions = 0;
    let stateBeforeReplay: string | undefined;
    const faultyPool = {
      async connect() {
        if (!fetchFn.mock.calls.length) return pool.connect();
        const checkout = ++settlementCheckouts;
        if (checkout === 1 && checkoutError) throw new Error(checkoutError);
        if (checkout === 2) stateBeforeReplay = (await readSettlement())[0]?.attempt;
        const client = await pool.connect();
        settlementTransactions++;
        return new Proxy(client, {
          get(target, key) {
            if (key === "query") return async (sql: string, values?: unknown[]) => {
              if (sql === "COMMIT" && (checkout === 1 || persistent)) {
                if (replyLost) {
                  await target.query(sql);
                  throw Object.assign(new Error("Lost synthetic commit acknowledgement"), { code: "ECONNRESET" });
                }
                // Force a real PostgreSQL transaction error before COMMIT.
                return target.query(`DO $$ BEGIN RAISE EXCEPTION 'synthetic rollback' USING ERRCODE='40001'; END $$`);
              }
              return target.query(sql, values);
            };
            const value = Reflect.get(target, key);
            return typeof value === "function" ? value.bind(target) : value;
          },
        });
      },
    };
    getHostedServerDatabase.mockResolvedValue({ pool: faultyPool });
    const pending = executeAiTask({ task: "workspace-summary", redactedText: "Synthetic workflow state.",
      instructions: "Summarize the workflow state.", schema: z.object({ answer: z.string() }), validateGrounding() {} }, {
      mode: "evaluation", syntheticFixtureId: "exact-settlement-retry", apiKey: "synthetic",
      fetchFn, now: () => "2026-11-17T12:00:00Z",
      ...hostedAiTaskAccounting({ ...first, cycleKey: base.cycleKey, includedBudgetCents: 100,
        requestPayload: { synthetic: true } }, {}),
    });
    if (persistent) {
      await expect(pending).rejects.toMatchObject({ code: "40001" });
      expect(await readSettlement()).toEqual([{ attempt: "running", reservation: "running", request_id: null,
        response_id: null, usage: null, cost: null, charge: "0", hold: "1", purchased: "0" }]);
    } else {
      await expect(pending).resolves.toMatchObject({ accepted: true, accounting: { providerCostUsd: "0.000036" } });
      expect(await readSettlement()).toEqual([{ attempt: "accepted", reservation: "settled", request_id: "req_SettlementRetry",
        response_id: "resp_SettlementRetry", usage: { inputTokens: 120, outputTokens: 48, cachedInputTokens: 0 },
        cost: "0.000036", charge: "1", hold: "0", purchased: "0" }]);
    }
    expect(fetchFn).toHaveBeenCalledOnce();
    expect(settlementCheckouts).toBe(2);
    expect(settlementTransactions).toBe(checkoutError ? 1 : 2);
    expect(stateBeforeReplay).toBe(replyLost ? "accepted" : "running");
  });

  function runHostedAdmission(fetchFn: typeof fetch) {
    return executeAiTask({ task: "workspace-summary", redactedText: "Synthetic workflow state.",
      instructions: "Summarize the workflow state.", schema: z.object({ answer: z.string() }), validateGrounding() {} }, {
      mode: "evaluation", syntheticFixtureId: "exact-admission-retry", apiKey: "synthetic",
      fetchFn, now: () => "2026-11-17T12:00:00Z",
      ...hostedAiTaskAccounting({ ...first, cycleKey: base.cycleKey, includedBudgetCents: 1,
        requestPayload: { synthetic: true } }, {}),
    });
  }

  function admissionReply() {
    return Response.json({ id: "resp_AdmissionRetry", status: "completed", model: "gpt-6-luna",
      usage: { input_tokens: 120, output_tokens: 48 }, output_text: JSON.stringify({ answer: "Synthetic answer." }),
    }, { headers: { "x-request-id": "req_AdmissionRetry" } });
  }

  async function readAdmission() {
    return (await pool.query(`SELECT a.attempt, a.state AS attempt_state, r.state AS reservation_state,
      a.undispatched_at IS NOT NULL AS undispatched, a.provider_request_id, a.provider_response_id,
      a.usage, a.provider_cost_usd::text AS cost, r.included_charge_cents::text AS included_charge,
      r.purchased_charge_cents::text AS purchased_charge, r.included_reserved_cents::text AS included_hold,
      r.purchased_reserved_cents::text AS purchased_hold
      FROM hosted_ai_reservations r LEFT JOIN hosted_ai_attempts a USING (owner_id, request_id)
      WHERE r.owner_id=$1 AND r.request_id=$2 ORDER BY a.attempt`, [first.ownerId, first.requestId])).rows;
  }

  const runningAdmission = { attempt: 1, attempt_state: "running", reservation_state: "running", undispatched: false,
    provider_request_id: null, provider_response_id: null, usage: null, cost: null,
    included_charge: "0", purchased_charge: "0", included_hold: "1", purchased_hold: "0" };
  const settledAdmission = { ...runningAdmission, attempt_state: "accepted", reservation_state: "settled",
    provider_request_id: "req_AdmissionRetry", provider_response_id: "resp_AdmissionRetry",
    usage: { inputTokens: 120, outputTokens: 48, cachedInputTokens: 0 }, cost: "0.000036", included_charge: "1", included_hold: "0" };

  function interruptAdmissionCommits(interruptions: ("rollback" | "lost-reply")[], beforeDispatch: () => boolean) {
    const observations: Awaited<ReturnType<typeof readAdmission>>[] = [];
    let interrupted = 0;
    getHostedServerDatabase.mockResolvedValue({ pool: {
      async connect() {
        const client = await pool.connect();
        return new Proxy(client, {
          get(target, key) {
            if (key === "query") return async (sql: string, values?: unknown[]) => {
              const interruption = interruptions[interrupted];
              if (sql !== "COMMIT" || !interruption || !beforeDispatch()) return target.query(sql, values);
              interrupted++;
              if (interruption === "rollback") {
                try {
                  // A real SQLSTATE aborts the transaction before it can commit.
                  return await target.query(`DO $$ BEGIN RAISE EXCEPTION 'synthetic rollback' USING ERRCODE='40001'; END $$`);
                } finally {
                  observations.push(await readAdmission());
                }
              }
              await target.query(sql);
              observations.push(await readAdmission());
              throw Object.assign(new Error("Lost synthetic admission commit acknowledgement"), { code: "ECONNRESET" });
            };
            const value = Reflect.get(target, key);
            return typeof value === "function" ? value.bind(target) : value;
          },
        });
      },
    } });
    return observations;
  }

  // Spec: federal/ai-provider-refresh.yaml, hosted-admission-retry.
  it.each([
    { interruption: "a transient SQL rollback", fault: "rollback" as const, visible: [] },
    { interruption: "an already committed write whose reply was lost", fault: "lost-reply" as const, visible: [runningAdmission] },
  ])("resumes one hosted admission after $interruption", async ({ fault, visible }) => {
    let beforeReply: Awaited<ReturnType<typeof readAdmission>> | undefined;
    const fetchFn = vi.fn(async () => {
      beforeReply = await readAdmission();
      return admissionReply();
    });
    const observations = interruptAdmissionCommits([fault], () => !fetchFn.mock.calls.length);
    await expect(runHostedAdmission(fetchFn)).resolves.toMatchObject({ accepted: true, accounting: { providerCostUsd: "0.000036" } });
    expect(observations).toEqual([visible]);
    expect(beforeReply).toEqual([runningAdmission]);
    expect(fetchFn).toHaveBeenCalledOnce();
    expect(await readAdmission()).toEqual([settledAdmission]);
  });

  it("releases only its undispatched admission after two lost commit replies", async () => {
    const fetchFn = vi.fn(async () => admissionReply());
    const observations = interruptAdmissionCommits(["lost-reply", "lost-reply"], () => !fetchFn.mock.calls.length);
    await expect(runHostedAdmission(fetchFn)).rejects.toMatchObject({ code: "ECONNRESET" });
    expect(observations).toEqual([[runningAdmission], [runningAdmission]]);
    const cancelled = { ...runningAdmission, attempt_state: "rejected", reservation_state: "cancelled", undispatched: true,
      cost: "0", included_hold: "0" };
    expect(await readAdmission()).toEqual([cancelled]);
    await expect(runHostedAdmission(fetchFn)).rejects.toMatchObject({ code: "ai_request_replay" });
    expect(fetchFn).not.toHaveBeenCalled();
    expect(await readAdmission()).toEqual([cancelled]);
    await expect(ledger.reserve({ ...base, requestId: "use-released-hold", includedBudgetCents: 1, maximumChargeCents: 1 }))
      .resolves.toMatchObject({ accepted: true, created: true });
  });

  it("preserves the known first charge when escalation admission replies are lost", async () => {
    const requestPayload = { synthetic: true };
    const payloadDigest = createHash("sha256").update(JSON.stringify(requestPayload)).digest("hex");
    const includedBudgetCents = 33;
    await ledger.reserve({ ...base, payloadDigest, includedBudgetCents, maximumChargeCents: includedBudgetCents });
    await start();
    await ledger.settle({ ...first, usage, accepted: false, final: false, providerRequestId: "req_FirstAdmission" });

    const fetchFn = vi.fn(async () => admissionReply());
    const observations = interruptAdmissionCommits(["lost-reply", "lost-reply"], () => !fetchFn.mock.calls.length);
    const taxContext = { taxYear: 2025, ruleVersion: "synthetic", excerpts: [{ id: "s", taxYear: 2025, text: "Synthetic excerpt" }],
      auditEntries: [{ id: "a", taxYear: 2025, value: "0", explanation: "Synthetic audit" }] };
    const pending = executeAiTask({ task: "complex-reconciliation", redactedText: "Synthetic tax record.",
      instructions: "Reconcile the tax record.", schema: z.object({ summary: z.string() }), validateGrounding() {}, taxContext,
      signal: new AbortController().signal }, {
      mode: "evaluation", syntheticFixtureId: "lost-escalation-admission", apiKey: "synthetic", escalationCount: 1,
      fetchFn, now: () => "2026-10-25T02:00:00Z",
      ...hostedAiTaskAccounting({ ...first, cycleKey: base.cycleKey, includedBudgetCents, requestPayload,
        escalationApprovalReference: "synthetic approval" }, {}),
    });
    await expect(pending).rejects.toMatchObject({ code: "ECONNRESET" });
    expect(fetchFn).not.toHaveBeenCalled();

    const firstRejected = { ...runningAdmission, attempt_state: "rejected", provider_request_id: "req_FirstAdmission",
      usage, cost: "0.000582", included_hold: "33" };
    const secondRunning = { ...runningAdmission, attempt: 2, included_hold: "33" };
    expect(observations).toEqual([[firstRejected, secondRunning], [firstRejected, secondRunning]]);
    const finalizedHold = { reservation_state: "settled", included_charge: "1", included_hold: "0" };
    expect(await readAdmission()).toEqual([
      { ...firstRejected, ...finalizedHold },
      { ...secondRunning, ...finalizedHold, attempt_state: "rejected", undispatched: true, cost: "0" },
    ]);
  });

  it("preserves a running admission when another invocation loses both replay commit replies", async () => {
    getHostedServerDatabase.mockResolvedValue({ pool });
    const duplicateFetch = vi.fn(async () => admissionReply());
    let observations: Awaited<ReturnType<typeof readAdmission>>[] | undefined;
    let duplicateError: unknown;
    let duringDispatch: Awaited<ReturnType<typeof readAdmission>> | undefined;
    const fetchFn = vi.fn(async () => {
      try {
        observations = interruptAdmissionCommits(["lost-reply", "lost-reply"], () => !duplicateFetch.mock.calls.length);
        duplicateError = await runHostedAdmission(duplicateFetch).catch((error: unknown) => error);
        duringDispatch = await readAdmission();
      } finally {
        getHostedServerDatabase.mockResolvedValue({ pool });
      }
      return admissionReply();
    });
    await expect(runHostedAdmission(fetchFn)).resolves.toMatchObject({ accepted: true, accounting: { providerCostUsd: "0.000036" } });
    expect(duplicateError).toMatchObject({ code: "ECONNRESET" });
    expect(observations).toEqual([[runningAdmission], [runningAdmission]]);
    expect(duringDispatch).toEqual([runningAdmission]);
    expect(duplicateFetch).not.toHaveBeenCalled();
    expect(fetchFn).toHaveBeenCalledOnce();
    expect(await readAdmission()).toEqual([settledAdmission]);
  });

  // Specs: federal/ai-evaluation-application.yaml, workspace-summary-numeric-grounding;
  // ops/hosted-ai-credit-checkout-reconciliation.yaml, workspace-reservation-replay.
  it.each([
    { observation: "reported usage", reportedUsage: { input_tokens: 120, output_tokens: 48 } },
    { observation: "unknown usage", reportedUsage: undefined },
  ])("settles rejected hosted workspace document counts once at exact cost ($observation)", async ({ reportedUsage }) => {
    getHostedServerDatabase.mockResolvedValue({ pool });
    const now = "2026-11-17T12:00:00Z";
    const env = { TAX_ENGINE_DEPLOYMENT_MODE: "hosted", TAX_ENGINE_BILLING_MODE: "test" };
    const subscription = { subscriptionId: "synthetic-starter", customerId: null, workspaceOwnerId: first.ownerId,
      planId: "starter", status: "active", cancelAtPeriodEnd: false, currentPeriodEnd: "2026-12-01T12:00:00Z",
      lastEventId: "synthetic-event", lastEventType: "", updatedAt: now } as const;
    const task = "workspace-summary" as const;
    const readSettlement = async () => (await pool.query(`SELECT a.state AS attempt_state, a.provider_cost_usd::text,
      r.state AS reservation_state, r.included_reserved_cents, r.purchased_reserved_cents,
      r.included_charge_cents, r.purchased_charge_cents
      FROM hosted_ai_attempts a JOIN hosted_ai_reservations r USING (owner_id, request_id)
      WHERE a.owner_id=$1 AND a.request_id=$2`, [first.ownerId, first.requestId])).rows;
    let pending: Awaited<ReturnType<typeof readSettlement>> | undefined;
    let pendingReplay: Response | undefined;
    let afterPendingReplay: Awaited<ReturnType<typeof readSettlement>> | undefined;
    const fetchFn = vi.fn(async () => {
      pending = await readSettlement();
      pendingReplay = await send();
      afterPendingReplay = await readSettlement();
      return Response.json({ id: "resp_WorkspaceCount", status: "completed", model: "gpt-6-luna",
        usage: reportedUsage, output_text: JSON.stringify({ disposition: "answer",
          sourceIds: ["workspace:status"], summary: "There are 42 uploaded documents." }) },
      { headers: { "x-request-id": "req_WorkspaceCount" } });
    });
    const { POST } = createProviderWorkspaceRouteHandlers({ env, rateLimitStore: new Map(), fetchFn,
      resolveActor: async () => ({ id: first.ownerId }),
      getEntitlementByOwnerId: async () => ({ subscription, entitlement: resolveHostedEntitlement(subscription) }),
      execution: { mode: "production", now: () => now, apiKey: "synthetic",
        productionRollout: { ownerScope: first.ownerId, cohortSecret: "x".repeat(32), states: [{
          task, stage: 100, revision: 1, previous: null, changeReference: "synthetic-rollout",
          current: { task, profileId: "luna-high", model: "gpt-6-luna", promptVersion: "workspace-summary/4",
            schemaVersion: "workspace-summary/3", reportSha256: "a".repeat(64), corpusSha256: providerEvalCorpusDigest(),
            accountCapabilityReference: "synthetic-capability", author: "fixture-author", independentReviewer: "fixture-reviewer",
            approvedBy: "fixture-owner", approvalReference: "synthetic-approval", qualifiedAt: "2026-11-16T12:00:00Z",
            expiresAt: "2026-11-18T12:00:00Z", measuredGates: { eligibleForPromotionReview: true,
              blockers: [], reviewedCases: 240, repeatedHeldOut: true, januaryPricingIncluded: true } },
        }] } },
    });
    const send = () => POST(new Request("http://localhost/api/provider/workspace", { method: "POST",
      headers: { "content-type": "application/json", "X-Tax-Engine-Workspace-Owner": `hosted-owner:${first.ownerId}` },
      body: JSON.stringify({ task, requestId: first.requestId, requestedAt: now, replacementCount: 0, redactions: [],
        unsupportedRoutes: [], workspace: { id: "synthetic-return", updatedAt: now, storageMode: "hosted-postgres",
          summary: { totalDocuments: 0 }, seededReturn: { interviewQuestions: [] },
          returnSummary: { status: "needs-review", targetTaxYear: 2026 } } }),
    }));
    async function expectReplay(response: Response | undefined) {
      expect(response?.status).toBe(409);
      expect(response?.headers.get("cache-control")).toContain("private");
      expect(await response?.json()).toEqual({ code: "ai_request_replay",
        error: "This AI request already has a reservation. This retry did not create a new charge." });
    }
    const response = await send();
    expect(pending).toMatchObject([{ attempt_state: "running", reservation_state: "running",
      provider_cost_usd: null, included_charge_cents: "0" }]);
    expect(BigInt(pending![0].included_reserved_cents)).toBeGreaterThan(0n);
    await expectReplay(pendingReplay);
    expect(afterPendingReplay).toEqual(pending);

    if (!reportedUsage) {
      expect(response.status).toBe(502);
      expect(await response.json()).toEqual({ error: "Configured provider workspace request failed." });
      const unknown = [{ ...pending![0], attempt_state: "unknown", reservation_state: "reconciliation-required" }];
      expect(await readSettlement()).toEqual(unknown);
      await expectReplay(await send());
      expect(fetchFn).toHaveBeenCalledOnce();
      expect(await readSettlement()).toEqual(unknown);
      return;
    }
    expect(response.status).toBe(200);
    const answer = await response.json();
    expect(answer).toMatchObject({ provider: "mock-local", totalDocuments: 0,
      usage: { providerCostUsd: "0.000036", estimatedCostCents: 1, usageKind: "reported" },
      budget: { includedUsedCents: 1, includedRemainingCents: 999, purchasedUsedCents: 0 } });
    expect(answer.summary).not.toContain("42");
    const settlement = [{ attempt_state: "rejected", provider_cost_usd: "0.000036", reservation_state: "settled",
      included_charge_cents: "1", purchased_charge_cents: "0", included_reserved_cents: "0", purchased_reserved_cents: "0" }];
    expect(await readSettlement()).toEqual(settlement);

    await expectReplay(await send());
    expect(fetchFn).toHaveBeenCalledOnce();
    await expect(ledger.settle({ ...first, accepted: false, final: true,
      usage: { inputTokens: 120, outputTokens: 48, cachedInputTokens: 0 },
      providerRequestId: "req_WorkspaceCount", providerResponseId: "resp_WorkspaceCount" }))
      .resolves.toMatchObject({ state: "settled", chargedCents: 1, reservedCents: 0 });
    expect(await readSettlement()).toEqual(settlement);
  });
  // Spec: federal/ai-provider-refresh.yaml, provider-usage-receipt-once.
  it("holds a duplicate provider response for reconciliation through the hosted workspace POST", async () => {
    getHostedServerDatabase.mockResolvedValue({ pool });
    const now = "2026-11-17T12:00:00Z";
    const env = { TAX_ENGINE_DEPLOYMENT_MODE: "hosted", TAX_ENGINE_BILLING_MODE: "test" };
    const subscription = { subscriptionId: "synthetic-starter", customerId: null, workspaceOwnerId: first.ownerId,
      planId: "starter", status: "active", cancelAtPeriodEnd: false, currentPeriodEnd: "2026-12-01T12:00:00Z",
      lastEventId: "synthetic-event", lastEventType: "", updatedAt: now } as const;
    const task = "workspace-summary" as const;
    let fixtureDispatch = 0;
    const fetchFn = vi.fn(async () => {
      fixtureDispatch += 1;
      return Response.json({ id: "resp_DuplicateWorkspace", status: "completed", model: "gpt-6-luna",
        usage: { input_tokens: 120, output_tokens: 48 }, output_text: JSON.stringify({ disposition: "answer",
          sourceIds: ["workspace:status"], summary: "There are 42 uploaded documents." }) },
        { headers: { "x-request-id": "req_DuplicateWorkspace" + fixtureDispatch } });
    });
    const { POST } = createProviderWorkspaceRouteHandlers({ env, rateLimitStore: new Map(), fetchFn,
      resolveActor: async () => ({ id: first.ownerId }),
      getEntitlementByOwnerId: async () => ({ subscription, entitlement: resolveHostedEntitlement(subscription) }),
      execution: { mode: "production", now: () => now, apiKey: "synthetic",
        productionRollout: { ownerScope: first.ownerId, cohortSecret: "x".repeat(32), states: [{
          task, stage: 100, revision: 1, previous: null, changeReference: "synthetic-rollout",
          current: { task, profileId: "luna-high", model: "gpt-6-luna", promptVersion: "workspace-summary/4",
            schemaVersion: "workspace-summary/3", reportSha256: "a".repeat(64), corpusSha256: providerEvalCorpusDigest(),
            accountCapabilityReference: "synthetic-capability", author: "fixture-author", independentReviewer: "fixture-reviewer",
            approvedBy: "fixture-owner", approvalReference: "synthetic-approval", qualifiedAt: "2026-11-16T12:00:00Z",
            expiresAt: "2026-11-18T12:00:00Z", measuredGates: { eligibleForPromotionReview: true,
              blockers: [], reviewedCases: 240, repeatedHeldOut: true, januaryPricingIncluded: true } },
        }] } },
    });
    const send = (requestId: string) => POST(new Request("http://localhost/api/provider/workspace", { method: "POST",
      headers: { "content-type": "application/json", "X-Tax-Engine-Workspace-Owner": `hosted-owner:${first.ownerId}` },
      body: JSON.stringify({ task, requestId, requestedAt: now, replacementCount: 0, redactions: [],
        unsupportedRoutes: [], workspace: { id: "synthetic-return", updatedAt: now, storageMode: "hosted-postgres",
          summary: { totalDocuments: 0 }, seededReturn: { interviewQuestions: [] },
          returnSummary: { status: "needs-review", targetTaxYear: 2026 } } }),
    }));
    expect((await send("duplicate-route-first")).status).toBe(200);

    const duplicate = await send("duplicate-route-second");
    expect(duplicate.status).toBe(502);
    expect(await duplicate.json()).toEqual({ error: "Configured provider workspace request failed." });
    expect((await send("duplicate-route-second")).status).toBe(409);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    const { rows } = await pool.query(`SELECT a.state AS attempt_state, r.state AS reservation_state,
      a.provider_request_id, a.provider_response_id, a.usage, a.provider_cost_usd::text AS cost,
      r.included_reserved_cents::text AS hold, r.included_charge_cents::text AS charge
      FROM hosted_ai_attempts a JOIN hosted_ai_reservations r USING (owner_id, request_id)
      ORDER BY a.request_id`);
    expect(rows).toMatchObject([
      { attempt_state: "rejected", reservation_state: "settled", provider_request_id: "req_DuplicateWorkspace1",
        provider_response_id: "resp_DuplicateWorkspace", cost: "0.000036", hold: "0", charge: "1" },
      { attempt_state: "unknown", reservation_state: "reconciliation-required", provider_request_id: null,
        provider_response_id: null, usage: null, cost: null, hold: "1", charge: "0" },
    ]);
    const conflict = { ...first, requestId: "duplicate-route-second" };
    const reasons = await pool.query("SELECT reconciliation_reason FROM hosted_ai_attempts ORDER BY request_id");
    expect(reasons.rows).toEqual([{ reconciliation_reason: null }, { reconciliation_reason: "provider-receipt-conflict" }]);
    await expect(ledger.cancelUndispatched(conflict)).rejects.toThrow(/usage must be settled or reconciled/i);
    await expect(ledger.settle({ ...conflict, usage, accepted: false, final: true }))
      .rejects.toThrow(/authoritative reconciliation reference/i);
  });

  // Spec: federal/ai-provider-refresh.yaml, pricing-utc-day.
  it.each([
    { startedAt: "2026-12-31T23:30:00+01:00", effectiveFrom: "2026-10-24", providerCostUsd: "0.00075" },
    { startedAt: "2026-12-31T23:30:00-01:00", effectiveFrom: "2027-01-01", providerCostUsd: "0.0015" },
  ])("settles exact Gemini cost using the UTC rate for $startedAt", async ({ startedAt, effectiveFrom, providerCostUsd }) => {
    expect(await ledger.reserve({ ...base, cycleKey: "2026-12" })).toMatchObject({ accepted: true, created: true });
    expect(await start({ profileId: "gemini-flash-high", startedAt })).toBe(true);
    const settled = await ledger.settle({ ...first, usage: { inputTokens: 1000, outputTokens: 0 }, accepted: true, final: true });
    expect(settled).toMatchObject({ state: "settled", reservedCents: 0, chargedCents: 1 });

    const { rows } = await pool.query(`SELECT a.pricing_effective_from, a.provider_cost_usd::text,
      r.included_charge_cents::text, r.purchased_charge_cents::text
      FROM hosted_ai_attempts a JOIN hosted_ai_reservations r USING (owner_id, request_id)
      WHERE a.owner_id = $1 AND a.request_id = $2`, [first.ownerId, first.requestId]);
    expect(rows).toEqual([{
      pricing_effective_from: effectiveFrom, provider_cost_usd: providerCostUsd,
      included_charge_cents: "1", purchased_charge_cents: "0",
    }]);
  });
  it("scopes idempotency to the owner and binds it to the content digest", async () => {
    const results = await Promise.all([ledger.reserve(base), ledger.reserve(base)]);
    expect(results.filter(value => value.created)).toHaveLength(1);
    expect((await ledger.reserve({ ...base, ownerId: "other-owner" })).created).toBe(true);
    await expect(ledger.reserve({ ...base, payloadDigest: "b".repeat(64) })).rejects.toThrow(/different content/);
    await expect(ledger.cancel({ ...first, ownerId: "unknown-owner" })).rejects.toThrow(/not found/);
  });
  it("holds unknown usage across cancellation and reconciles it only with evidence", async () => {
    await ledger.reserve(base); await start();
    expect(await start()).toBe(false);
    await ledger.unknown(first);
    await expect(ledger.cancel(first)).rejects.toThrow(/settled or reconciled/);
    await expect(ledger.settle({ ...first, usage, accepted: false, final: true })).rejects.toThrow(/reference/);
    expect((await ledger.reserve({ ...base, requestId: "blocked" })).accepted).toBe(false);
    const evidence = { ...first, usage, accepted: false, final: true, reconciliationReference: "synthetic-provider-report:1" };
    await expect(ledger.settle(evidence)).rejects.toThrow(/authorized model/);
    await expect(ledger.settle({ ...evidence, reconciledModelId: "gpt-6.1-sol" })).rejects.toThrow(/authorized model/);
    expect((await ledger.reserve({ ...base, requestId: "still-held" })).accepted).toBe(false);
    const settled = await ledger.settle({ ...evidence, reconciledModelId: "gpt-6-luna" });
    expect(settled.chargedCents).toBe(1);
    expect(await ledger.settle({ ...first, usage, accepted: false, final: true })).toEqual(settled);
    await expect(ledger.settle({ ...first, usage: { ...usage, outputTokens: 9 }, accepted: false, final: true })).rejects.toThrow(/Conflicting/);
    await expect(ledger.settle({ ...first, usage, accepted: true, final: true })).rejects.toThrow(/Conflicting/);
  });
  it("retains a provider identifier while reconciling unknown usage", async () => {
    await ledger.reserve(base); await start();
    await ledger.unknown(first);
    await ledger.unknown({ ...first, providerRequestId: "req_synthetic_original" });
    await ledger.unknown(first);
    const readAttempt = async () => (await pool.query("SELECT state, provider_request_id, reconciliation_reference, provider_cost_usd::text FROM hosted_ai_attempts")).rows[0];
    expect(await readAttempt()).toMatchObject({ state: "unknown", provider_request_id: "req_synthetic_original", provider_cost_usd: null });
    await expect(ledger.unknown({ ...first, providerRequestId: "req_synthetic_conflict" })).rejects.toThrow(/Conflicting.*identifier/);
    const outcome = { ...first, usage, accepted: false, final: true, reconciliationReference: "synthetic-provider-report:2", reconciledModelId: "gpt-6-luna" };
    await expect(ledger.settle({ ...outcome, providerRequestId: "req_synthetic_conflict" })).rejects.toThrow(/Conflicting.*identifier/);
    expect((await readAttempt()).state).toBe("unknown");
    const settled = await ledger.settle(outcome);
    expect(settled).toMatchObject({ chargedCents: 1, reservedCents: 0 });
    expect(await readAttempt()).toMatchObject({ state: "rejected", provider_request_id: "req_synthetic_original",
      reconciliation_reference: "synthetic-provider-report:2", provider_cost_usd: "0.000582" });
    expect(await ledger.settle({ ...outcome, providerRequestId: "req_synthetic_original" })).toEqual(settled);
    await expect(ledger.settle({ ...outcome, reconciliationReference: "synthetic-provider-report:other" })).rejects.toThrow(/Conflicting.*reference/);
  });
  it("requires model evidence when interruption leaves an attempt running", async () => {
    await ledger.reserve(base);
    await start();
    const outcome = { ...first, usage, accepted: false, final: true };
    const reconciliationReference = "synthetic-provider-report:interrupted";
    await expect(ledger.settle({ ...outcome, reconciliationReference })).rejects.toThrow(/authorized model/);
    await expect(ledger.settle({ ...outcome, reconciledModelId: "gpt-6-luna" })).rejects.toThrow(/reference/);
    await expect(ledger.settle({ ...outcome, reconciliationReference, reconciledModelId: "gpt-6-luna" }))
      .resolves.toMatchObject({ chargedCents: 1, reservedCents: 0 });
    await expect(ledger.settle(outcome)).resolves.toMatchObject({ chargedCents: 1, reservedCents: 0 });
  });
  it("includes a failed attempt and one explicit escalation in one minimum retail charge", async () => {
    await ledger.reserve({ ...base, includedBudgetCents: 33, maximumChargeCents: 33 }); await start();
    await ledger.settle({ ...first, usage, accepted: false, final: false });
    await expect(start({ attempt: 2 })).rejects.toThrow(/Sol High/);
    await start({ attempt: 2, task: "complex-reconciliation", profileId: "sol-high" });
    const result = await ledger.settle({ ...first, attempt: 2, usage: { inputTokens: 1000, outputTokens: 1000 }, accepted: true, final: true });
    expect(result).toMatchObject({ state: "settled", chargedCents: 2, reservedCents: 0 });
    const total = await pool.query("SELECT SUM(provider_cost_usd)::text AS cost FROM hosted_ai_attempts");
    expect(total.rows[0].cost).toBe("0.012582");
  });
  it("preserves exact overrun cost without charging beyond the authorized hold", async () => {
    await ledger.reserve(base); await start();
    const result = await ledger.settle({ ...first, usage: { inputTokens: 1000, outputTokens: 100000 }, accepted: false, final: true });
    expect(result).toMatchObject({ state: "reconciliation-required", chargedCents: 2, reservedCents: 0 });
    const cost = await pool.query("SELECT provider_cost_usd::text FROM hosted_ai_attempts");
    expect(cost.rows[0].provider_cost_usd).toBe("0.0501");
  });
  // Spec: ops/hosted-ai-credit-checkout-reconciliation.yaml, exact-cumulative-cost.
  it("applies the retail ceiling after summing provider cost at maximum stored scale", async () => {
    const hold = { ...base, includedBudgetCents: 33, maximumChargeCents: 33 };
    await ledger.reserve(hold);
    await start({ profileId: "gemini-flash-high" });
    const tinyUsage = { inputTokens: 0, outputTokens: 0, cachedTokenHours: "1e-16376" };
    await ledger.settle({ ...first, usage: tinyUsage, accepted: false, final: false });
    await expect(start({ attempt: 2, task: "complex-reconciliation", profileId: "sol-high" })).resolves.toBe(true);
    const outcome = { ...first, attempt: 2 as const,
      usage: { inputTokens: 1000, outputTokens: 800 }, accepted: true, final: true };
    const settled = await ledger.settle(outcome);
    expect(settled).toMatchObject({ state: "settled", chargedCents: 2, reservedCents: 0 });
    expect(await ledger.settle(outcome)).toEqual(settled);
    const total = await pool.query("SELECT SUM(provider_cost_usd)::TEXT AS cost FROM hosted_ai_attempts");
    expect(total.rows[0].cost).toBe(`0.01${"0".repeat(16380)}5`);
  });
  it("releases only unstarted requests, and preserves original charges on idempotent refund", async () => {
    await ledger.reserve(base);
    expect((await ledger.cancel(base)).state).toBe("cancelled");
    expect((await ledger.cancel(base)).reservedCents).toBe(0);
    await ledger.reserve({ ...base, requestId: "charge" }); await start({ requestId: "charge" });
    await ledger.settle({ ...first, requestId: "charge", usage, accepted: true, final: true });
    await expect(ledger.refund({ ...first, requestId: "charge", reference: "" })).rejects.toThrow();
    const refund = await ledger.refund({ ...first, requestId: "charge", reference: "authorized-refund:1" });
    expect(refund).toMatchObject({ state: "refunded", chargedCents: 1 });
    expect(await ledger.refund({ ...first, requestId: "charge", reference: "authorized-refund:1" })).toEqual(refund);
    await expect(ledger.refund({ ...first, requestId: "charge", reference: "other" })).rejects.toThrow(/Conflicting/);
    expect((await ledger.reserve({ ...base, requestId: "after-refund", maximumChargeCents: 3 })).accepted).toBe(true);
  });
  it("shares purchased credits across billing cycles and includes historical charges", async () => {
    await pool.query("INSERT INTO hosted_ai_credit_purchases VALUES ('purchase','synthetic-owner',3)");
    await pool.query("INSERT INTO hosted_ai_usage_ledger VALUES ('legacy','synthetic-owner','old',0,1)");
    const results = await Promise.all(["cycle-1", "cycle-2"].map(cycleKey => ledger.reserve({ ...base, cycleKey, requestId: cycleKey, includedBudgetCents: 0, maximumChargeCents: 2 })));
    expect(results.filter(value => value.accepted)).toHaveLength(1);
  });
  // Spec: ops/hosted-ai-credit-checkout-reconciliation.yaml, same-period-plan-switch.
  it("shares one exact included allowance across plan switches and historical keys", async () => {
    const currentPeriodEnd = "2026-12-25T00:00:00.000Z";
    const otherPeriod = "2027-01-25T00:00:00.000Z";
    const env = { TAX_ENGINE_AI_HELPER_INCLUDED_BUDGET_CENTS: "10" };
    const budget = (planId: "starter" | "plus", period: string | null = currentPeriodEnd) => ({
      ownerId: base.ownerId, ...resolveHostedAiBudgetCycle({ planId, currentPeriodEnd: period }, env)
    });
    const snapshot = (planId: "starter" | "plus", period?: string | null) =>
      getHostedAiBudgetSnapshot(env, budget(planId, period));
    getHostedServerDatabase.mockResolvedValue({ pool });

    const legacyStarter = `starter:${currentPeriodEnd}`;
    const legacyPlus = `plus:${currentPeriodEnd}`;
    await pool.query("INSERT INTO hosted_ai_credit_purchases VALUES ('purchase', $1, 4)", [base.ownerId]);
    await pool.query(`INSERT INTO hosted_ai_usage_ledger VALUES
      ('legacy-starter-charge', $1, $2, 2, 0),
      ('legacy-plus-charge', $1, $3, 1, 0),
      ('separate-period-charge', $1, 'old', 8, 1)`, [base.ownerId, legacyStarter, legacyPlus]);
    const starterHold = { ...base, requestId: "legacy-starter-hold", cycleKey: legacyStarter,
      includedBudgetCents: 10, maximumChargeCents: 3 };
    await ledger.reserve(starterHold);
    const plusCharge = { ...base, requestId: "legacy-plus-settlement", cycleKey: legacyPlus, includedBudgetCents: 10 };
    await ledger.reserve(plusCharge);
    await start(plusCharge);
    const prior = await ledger.settle({ ...first, requestId: plusCharge.requestId, usage, accepted: true, final: true });
    expect(prior).toMatchObject({ chargedCents: 1, reservedCents: 0 });

    for (const plan of ["plus", "starter"] as const) {
      expect(await snapshot(plan)).toMatchObject({ includedUsedCents: 7, includedRemainingCents: 3,
        purchasedUsedCents: 1, purchasedRemainingCents: 3, totalRemainingCents: 6 });
    }
    const switched = { ...base, ...budget("plus"), requestId: "switched-plan" };
    await expect(ledger.reserve({ ...switched, maximumChargeCents: 7 })).resolves.toMatchObject({ accepted: false });
    await expect(ledger.reserve({ ...switched, maximumChargeCents: 6 })).resolves.toMatchObject({ accepted: true, created: true });
    await expect(ledger.reserve({ ...switched, ...budget("starter"), maximumChargeCents: 6 }))
      .resolves.toMatchObject({ accepted: true, created: false, reservation: { reservedCents: 6 } });
    expect(await snapshot("starter")).toMatchObject({ includedRemainingCents: 0, purchasedRemainingCents: 0 });
    expect(await snapshot("plus", null)).toMatchObject({ includedBudgetCents: 0, includedRemainingCents: 0,
      purchasedRemainingCents: 0 });
    expect(await snapshot("plus", otherPeriod)).toMatchObject({ includedUsedCents: 0, includedRemainingCents: 10,
      purchasedRemainingCents: 0 });

    await start(switched);
    expect(await ledger.settle({ ...first, requestId: switched.requestId, usage, accepted: true, final: true }))
      .toMatchObject({ chargedCents: 1, reservedCents: 0 });
    expect(await snapshot("starter")).toMatchObject({ includedUsedCents: 8, includedRemainingCents: 2,
      purchasedUsedCents: 1, purchasedRemainingCents: 3 });
    expect(await ledger.settle({ ...first, requestId: plusCharge.requestId, usage, accepted: true, final: true })).toEqual(prior);
    expect((await pool.query("SELECT cycle_key FROM hosted_ai_reservations WHERE request_id=$1", [plusCharge.requestId])).rows)
      .toEqual([{ cycle_key: legacyPlus }]);
    await ledger.cancel(starterHold);
    expect(await snapshot("plus")).toMatchObject({ includedUsedCents: 5, includedRemainingCents: 5 });
    expect(await snapshot("plus", null)).toMatchObject({ includedRemainingCents: 0, purchasedRemainingCents: 3 });
  });
  it("can finalize a known rejection without taking the reserved optional escalation", async () => {
    await ledger.reserve(base); await start();
    await ledger.settle({ ...first, usage, accepted: false, final: false });
    const result = await ledger.settle({ ...first, usage, accepted: false, final: true });
    expect(result).toMatchObject({ state: "settled", chargedCents: 1, reservedCents: 0 });
  });
  it("releases an undispatched hold while preserving any exact first attempt cost", async () => {
    await ledger.reserve(base); await start();
    const cancelled = await ledger.cancelUndispatched(first);
    expect(cancelled).toMatchObject({ state: "cancelled", reservedCents: 0, chargedCents: 0 });
    expect(await ledger.cancelUndispatched(first)).toEqual(cancelled);
    await expect(ledger.settle({ ...first, usage, accepted: false, final: true })).rejects.toThrow(/never dispatched/u);
    const next = { ...base, requestId: "second-request", includedBudgetCents: 33, maximumChargeCents: 33 };
    expect((await ledger.reserve(next)).created).toBe(true);
    await start(next);
    await ledger.settle({ ...first, requestId: next.requestId, usage, accepted: false, final: false });
    await start({ ...next, attempt: 2, task: "complex-reconciliation", profileId: "sol-high" });
    const second = { ...first, requestId: next.requestId, attempt: 2 as const };
    const settled = await ledger.cancelUndispatched(second);
    expect(settled).toMatchObject({ state: "settled", reservedCents: 0, chargedCents: 1 });
    expect(await ledger.cancelUndispatched(second)).toEqual(settled);
    const result = await pool.query(`SELECT request_id, attempt, undispatched_at IS NOT NULL AS undispatched,
      provider_cost_usd::text AS exact_cost FROM hosted_ai_attempts ORDER BY request_id, attempt`);
    expect(result.rows).toEqual([
      { request_id: first.requestId, attempt: 1, undispatched: true, exact_cost: "0" },
      { request_id: next.requestId, attempt: 1, undispatched: false, exact_cost: "0.000582" },
      { request_id: next.requestId, attempt: 2, undispatched: true, exact_cost: "0" },
    ]);
  });
  it("keeps potentially dispatched usage held after an undispatched cancellation claim", async () => {
    await ledger.reserve(base); await start();
    await ledger.unknown({ ...first, providerRequestId: "req_synthetic" });
    await expect(ledger.cancelUndispatched(first)).rejects.toThrow(/provider usage/u);
    expect((await ledger.reserve({ ...base, requestId: "held" })).accepted).toBe(false);
  });
  // Spec: federal/ai-provider-refresh.yaml, hosted-escalation-remaining-hold.
  it.each([
    { caseName: "first cost exceeds the entire hold", outputTokens: 1000000, exactCost: "0.5001", escalates: false,
      state: "reconciliation-required", charge: 33 },
    { caseName: "positive headroom is below the second bound", outputTokens: 35800, exactCost: "0.018", escalates: false,
      state: "settled", charge: 2 },
    { caseName: "fractional-cent headroom is sufficient", outputTokens: 34000, exactCost: "0.0171", escalates: true,
      state: "settled", charge: 3 },
  ])("bounds Sol High dispatch against the exact remaining authorized hold ($caseName)", async ({
    outputTokens, exactCost, escalates, state, charge,
  }) => {
    getHostedServerDatabase.mockResolvedValue({ pool });
    const accounting = hostedAiTaskAccounting({ ...base, includedBudgetCents: 33, requestPayload: { reference: "synthetic" },
      escalationApprovalReference: "synthetic approval" }, {});
    const providerResponse = (model: string, output_tokens: number, requestId: string) => Response.json({
      model, status: "completed", output_text: '{"summary":"Reviewed."}', usage: { input_tokens: 1000, output_tokens },
    }, { headers: { "x-request-id": requestId } });
    const fetchFn = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(providerResponse("gpt-6-luna", outputTokens, "req_first"))
      .mockResolvedValueOnce(providerResponse("gpt-6.1-sol", 1000, "req_second"));
    const execution: AiTaskExecution = { ...accounting, mode: "evaluation", syntheticFixtureId: "bounded-escalation",
      apiKey: "synthetic-key", now: () => "2026-10-25T02:00:00Z", fetchFn };
    const request = { task: "document-classification" as const, redactedText: "Synthetic tax record.", instructions: "Classify the document.",
      schema: z.object({ summary: z.string() }), validateGrounding() {} };
    expect(await executeAiTask(request, execution)).toMatchObject({ accepted: false, accounting: { providerCostUsd: exactCost } });
    const taxContext = { taxYear: 2025, ruleVersion: "synthetic", excerpts: [{ id: "s", taxYear: 2025, text: "Synthetic excerpt" }],
      auditEntries: [{ id: "a", taxYear: 2025, value: "0", explanation: "Synthetic audit" }] };
    const reconcile = () => executeAiTask({ ...request, task: "complex-reconciliation", taxContext, signal: new AbortController().signal },
      { ...execution, escalationCount: 1 });
    if (escalates) {
      expect(await reconcile()).toMatchObject({ accepted: true, accounting: { providerCostUsd: "0.012", profileId: "sol-high" } });
    } else {
      expect(await Promise.allSettled([reconcile(), reconcile()])).toEqual([
        { status: "fulfilled", value: null }, { status: "fulfilled", value: null },
      ]);
      expect(await reconcile()).toBeNull();
    }
    expect(fetchFn).toHaveBeenCalledTimes(escalates ? 2 : 1);
    const replay = { ...first, usage: { inputTokens: 1000, outputTokens, cachedInputTokens: 0 }, accepted: false,
      final: false, providerRequestId: "req_first" };
    expect(await ledger.settle(replay)).toMatchObject({ state, chargedCents: charge, reservedCents: 0 });
    const { rows } = await pool.query(`SELECT attempt, state, provider_cost_usd::text AS cost, provider_request_id
      FROM hosted_ai_attempts ORDER BY attempt`);
    expect(rows).toEqual([
      { attempt: 1, state: "rejected", cost: exactCost, provider_request_id: "req_first" },
      ...(escalates ? [{ attempt: 2, state: "accepted", cost: "0.012", provider_request_id: "req_second" }] : []),
    ]);
    const reservation = await pool.query(`SELECT state, included_charge_cents::text AS charge, included_reserved_cents::text AS hold
      FROM hosted_ai_reservations`);
    expect(reservation.rows).toEqual([{ state, charge: String(charge), hold: "0" }]);
    if (state === "reconciliation-required") {
      expect(await ledger.reconcileOverrun({ ...first, reference: "synthetic-operator:prior-attempt" })).toMatchObject({
        state: "settled", chargedCents: charge, reservedCents: 0,
      });
    }
  });
  it("adds the undispatched marker without changing historical settled attempts", async () => {
    await ledger.reserve(base); await start();
    await ledger.settle({ ...first, usage, accepted: true, final: true });
    await pool.query("ALTER TABLE hosted_ai_attempts DROP COLUMN undispatched_at");
    try {
      await ensureHostedAiLedgerSchema(pool);
      await ensureHostedAiLedgerSchema(pool);
      const result = await pool.query("SELECT state, provider_cost_usd::text AS cost, usage, undispatched_at FROM hosted_ai_attempts");
      expect(result.rows).toEqual([{ state: "accepted", cost: "0.000582", usage, undispatched_at: null }]);
      await expect(pool.query("UPDATE hosted_ai_attempts SET undispatched_at=NOW()")).rejects.toMatchObject({ code: "23514" });
    } finally {
      await ensureHostedAiLedgerSchema(pool);
    }
  });
  it("closes an investigated known overrun without another debit and permits its refund", async () => {
    await ledger.reserve(base); await start();
    await ledger.settle({ ...first, usage: { inputTokens: 1000, outputTokens: 100000 }, accepted: false, final: true });
    await expect(ledger.refund({ ...first, reference: "too-soon" })).rejects.toThrow(/settled/);
    await expect(ledger.reconcileOverrun({ ...first, reference: "" })).rejects.toThrow(/reference/);
    const closed = await ledger.reconcileOverrun({ ...first, reference: "synthetic-operator:overrun" });
    expect(closed).toMatchObject({ state: "settled", chargedCents: 2, reservedCents: 0 });
    expect(await ledger.reconcileOverrun({ ...first, reference: "synthetic-operator:overrun" })).toEqual(closed);
    await expect(ledger.reconcileOverrun({ ...first, reference: "conflict" })).rejects.toThrow(/Conflicting/);
    expect((await pool.query("SELECT provider_cost_usd::text FROM hosted_ai_attempts")).rows[0].provider_cost_usd).toBe("0.0501");
    await ledger.refund({ ...first, reference: "synthetic-refund:overrun" });
    expect((await ledger.reserve({ ...base, requestId: "after-overrun-refund", maximumChargeCents: 3 })).accepted).toBe(true);
    await ensureHostedAiLedgerSchema(pool);
    expect((await pool.query("SELECT reconciliation_reference FROM hosted_ai_reservations WHERE request_id=$1", [first.requestId])).rows[0].reconciliation_reference).toBe("synthetic-operator:overrun");
  });
  it("cannot close unknown usage or unstarted work as an overrun", async () => {
    await ledger.reserve(base);
    await expect(ledger.reconcileOverrun({ ...first, reference: "synthetic" })).rejects.toThrow(/final known-usage/);
    await start(); await ledger.unknown(first);
    await expect(ledger.reconcileOverrun({ ...first, reference: "synthetic" })).rejects.toThrow(/final known-usage/);
    expect((await ledger.reserve({ ...base, requestId: "hold-still-active" })).accepted).toBe(false);
  });
});
