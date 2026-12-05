import { beforeEach, describe, expect, it, vi } from "vitest";
import { HostedAiRequestReplayError, hostedAiTaskAccounting } from "../../../apps/web/src/lib/hosted-ai-task-accounting";
const mocks = vi.hoisted(() => ({
  ensure: vi.fn(), admit: vi.fn(), reserve: vi.fn(), start: vi.fn(), cancel: vi.fn(), cancelUndispatched: vi.fn(), settle: vi.fn(), unknown: vi.fn(),
}));
vi.mock("../../../apps/web/src/lib/hosted-server-db", () => ({ ensureHostedAppSchema: mocks.ensure, getHostedServerDatabase: async () => ({ pool: {} }) }));
vi.mock("../../../apps/web/src/lib/hosted-ai-ledger", () => ({ createHostedAiLedger: () => mocks }));
const identity = { ownerId: "authenticated-owner", requestId: "synthetic-request" };
const input = { ...identity, cycleKey: "cycle", includedBudgetCents: 100, requestPayload: { safe: "redacted" } };
const attempt = { task: "workspace-summary" as const, profileId: "luna-high" as const, modelId: "gpt-6-luna", startedAt: "2026-10-25T00:00:00Z", maximumChargeCents: 1, attempt: 1 as const };
const admittedAttempt = { ...identity, attempt: 1 };
const escalation = { ...attempt, profileId: "sol-high" as const, modelId: "gpt-6.1-sol", attempt: 2 as const };
const approvedInput = { ...input, escalationApprovalReference: "operator-approved-synthetic" };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.admit.mockResolvedValue("started");
  mocks.reserve.mockResolvedValue({ accepted: true, created: true });
  mocks.start.mockResolvedValue(true);
});
describe("authenticated provider task accounting", () => {
  it("admits a digest and dispatch budget with the authenticated owner, then settles reported usage", async () => {
    const hooks = hostedAiTaskAccounting(input, {});
    await hooks.beforeAttempt(attempt);
    expect(mocks.ensure).toHaveBeenCalledOnce();
    expect(mocks.ensure).toHaveBeenCalledBefore(mocks.admit);
    expect(mocks.admit).toHaveBeenCalledExactlyOnceWith({
      ...admittedAttempt, cycleKey: "cycle", includedBudgetCents: 100, task: attempt.task, profileId: attempt.profileId,
      startedAt: attempt.startedAt, admissionId: expect.stringMatching(/^[a-f0-9-]{36}$/), maximumChargeCents: 1,
      payloadDigest: "0ee1bdaedeedd8ecf0d4ac8a4102e56552f3968a842124368b97fe336d431201",
    });
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.start).not.toHaveBeenCalled();
    const outcome = { accepted: false, usage: { inputTokens: 100, outputTokens: 200 }, providerRequestId: "provider-request" };
    await hooks.recordAttempt(attempt, outcome);
    expect(mocks.settle).toHaveBeenCalledExactlyOnceWith({ ...admittedAttempt, ...outcome, final: true });
  });
  it("does not replay a final settlement failure", async () => {
    const hooks = hostedAiTaskAccounting(input, {});
    for (const error of [new Error("This provider usage identifier already settles another AI attempt."),
      Object.assign(new Error("PostgreSQL constraint rejected the write"), { code: "23514" })]) {
      mocks.settle.mockClear().mockRejectedValue(error);
      await expect(hooks.recordAttempt(attempt, { accepted: true, usage: { inputTokens: 120, outputTokens: 48 } })).rejects.toBe(error);
      expect(mocks.settle).toHaveBeenCalledOnce();
    }
    expect(mocks.cancel).not.toHaveBeenCalled();
    expect(mocks.cancelUndispatched).not.toHaveBeenCalled();
    expect(mocks.unknown).not.toHaveBeenCalled();
  });
  it("rejects a different invocation of an admitted request before dispatch", async () => {
    const hooks = hostedAiTaskAccounting(input, {});
    const dispatch = vi.fn();
    mocks.admit.mockResolvedValueOnce("started").mockResolvedValueOnce("replay");
    await hooks.beforeAttempt(attempt).then(dispatch);
    await expect(hooks.beforeAttempt(attempt).then(dispatch)).rejects.toBeInstanceOf(HostedAiRequestReplayError);
    expect(dispatch).toHaveBeenCalledOnce();
    expect(mocks.admit).toHaveBeenCalledTimes(2);
    const [firstCall, secondCall] = mocks.admit.mock.calls;
    expect(secondCall![0]).toEqual({ ...firstCall![0], admissionId: expect.any(String) });
    expect(secondCall![0].admissionId).not.toBe(firstCall![0].admissionId);
    expect(mocks.cancel).not.toHaveBeenCalled();
    expect(mocks.cancelUndispatched).not.toHaveBeenCalled();
  });
  it("rejects exhausted credits and falls back when the approved escalation exceeds its hold", async () => {
    mocks.admit.mockResolvedValueOnce("insufficient-credits").mockResolvedValueOnce("insufficient-hold");
    const dispatch = vi.fn();
    await expect(hostedAiTaskAccounting(input, {}).beforeAttempt(attempt).then(dispatch)).rejects.toThrow(/exhausted/);
    await expect(hostedAiTaskAccounting(approvedInput, {}).beforeAttempt(escalation)).resolves.toBe("use-fallback");
    expect(dispatch).not.toHaveBeenCalled();
    expect(mocks.admit).toHaveBeenCalledTimes(2);
    expect(mocks.cancel).not.toHaveBeenCalled();
    expect(mocks.cancelUndispatched).not.toHaveBeenCalled();
  });
  it.each([
    Object.assign(new Error("Uncertain transaction completion"), { code: "40003" }),
    new Error("Connection terminated unexpectedly"),
  ])("retries a transient admission error with the original identity (%s)", async (error) => {
    mocks.admit.mockRejectedValueOnce(error);
    await hostedAiTaskAccounting(input, {}).beforeAttempt(attempt);
    expect(mocks.admit).toHaveBeenCalledTimes(2);
    expect(mocks.admit.mock.calls[1]).toEqual(mocks.admit.mock.calls[0]);
    expect(mocks.cancel).not.toHaveBeenCalled();
    expect(mocks.cancelUndispatched).not.toHaveBeenCalled();
  });
  it.each([false, true])("matches a failed admission before canceling it (cleanup fails: %s)", async (cleanupFails) => {
    const firstError = Object.assign(new Error("Commit response lost"), { code: "08007" });
    const retryError = new Error("Query read timeout");
    mocks.admit.mockRejectedValueOnce(firstError).mockRejectedValueOnce(retryError);
    if (cleanupFails) mocks.cancelUndispatched.mockRejectedValueOnce(new Error("Connection terminated unexpectedly"));

    await expect(hostedAiTaskAccounting(input, {}).beforeAttempt(attempt)).rejects.toBe(retryError);
    expect(mocks.admit).toHaveBeenCalledTimes(2);
    expect(mocks.admit.mock.calls[1]).toEqual(mocks.admit.mock.calls[0]);
    expect(mocks.cancelUndispatched).toHaveBeenCalledExactlyOnceWith({
      ...admittedAttempt, admissionId: mocks.admit.mock.calls[0]![0].admissionId,
    });
    expect(mocks.cancel).not.toHaveBeenCalled();
    expect(mocks.unknown).not.toHaveBeenCalled();
  });
  it("fails a domain admission error without retrying or canceling another hold", async () => {
    const error = Object.assign(new Error("PostgreSQL constraint rejected the write"), { code: "23514" });
    mocks.admit.mockRejectedValueOnce(error);

    await expect(hostedAiTaskAccounting(input, {}).beforeAttempt(attempt)).rejects.toBe(error);
    expect(mocks.admit).toHaveBeenCalledOnce();
    expect(mocks.cancel).not.toHaveBeenCalled();
    expect(mocks.cancelUndispatched).not.toHaveBeenCalled();
  });
  it("requires explicit approval for escalation and reserves both possible attempts upfront", async () => {
    await expect(hostedAiTaskAccounting(input, {}).beforeAttempt(escalation)).rejects.toThrow(/authorization/);
    expect(mocks.admit).not.toHaveBeenCalled();
    const hooks = hostedAiTaskAccounting(approvedInput, {});
    const outcome = { accepted: false, usage: { inputTokens: 100, outputTokens: 200 } };
    await hooks.beforeAttempt(attempt);
    expect(mocks.admit.mock.calls[0]![0].maximumChargeCents).toBe(33);
    await hooks.recordAttempt(attempt, outcome);
    expect(mocks.settle).toHaveBeenNthCalledWith(1, { ...admittedAttempt, ...outcome, final: false });
    await hooks.beforeAttempt(escalation);
    await hooks.recordAttempt(escalation, outcome);
    expect(mocks.settle).toHaveBeenNthCalledWith(2, { ...identity, attempt: 2, ...outcome, final: true });
  });
  it("retains unknown usage for reconciliation without persisting request text", async () => {
    await hostedAiTaskAccounting(input, {}).recordUnknownAttempt(attempt, {});
    expect(mocks.unknown).toHaveBeenCalledExactlyOnceWith(admittedAttempt);
    expect(mocks.cancel).not.toHaveBeenCalled();
    expect(mocks.cancelUndispatched).not.toHaveBeenCalled();
  });
  it("binds a never-dispatched cancellation to the same owner and attempt", async () => {
    await hostedAiTaskAccounting(input, {}).recordUndispatchedAttempt(attempt);
    expect(mocks.cancelUndispatched).toHaveBeenCalledExactlyOnceWith(admittedAttempt);
    expect(mocks.unknown).not.toHaveBeenCalled();
  });
  it("replays an undispatched cancellation once after a transient database failure", async () => {
    mocks.cancelUndispatched.mockRejectedValueOnce(Object.assign(new Error("Commit reply lost"), { code: "ECONNRESET" }));
    await hostedAiTaskAccounting(input, {}).recordUndispatchedAttempt(attempt);
    expect(mocks.cancelUndispatched.mock.calls).toEqual([[admittedAttempt], [admittedAttempt]]);
    expect(mocks.admit).not.toHaveBeenCalled();
    expect(mocks.unknown).not.toHaveBeenCalled();
  });
  it("retains the cancellation error when the one retry also fails", async () => {
    const retryError = new Error("Query read timeout");
    mocks.cancelUndispatched.mockRejectedValueOnce(new Error("Connection terminated unexpectedly")).mockRejectedValueOnce(retryError);
    await expect(hostedAiTaskAccounting(input, {}).recordUndispatchedAttempt(attempt)).rejects.toBe(retryError);
    expect(mocks.cancelUndispatched.mock.calls).toEqual([[admittedAttempt], [admittedAttempt]]);
    expect(mocks.unknown).not.toHaveBeenCalled();
  });
  it("does not retry a domain cancellation failure", async () => {
    const error = new Error("Potential provider usage must be settled or reconciled before release.");
    mocks.cancelUndispatched.mockRejectedValueOnce(error);
    await expect(hostedAiTaskAccounting(input, {}).recordUndispatchedAttempt(attempt)).rejects.toBe(error);
    expect(mocks.cancelUndispatched).toHaveBeenCalledExactlyOnceWith(admittedAttempt);
    expect(mocks.unknown).not.toHaveBeenCalled();
  });
});
