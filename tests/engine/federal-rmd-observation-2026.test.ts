// Spec: spec/federal/form-5329.yaml, Part IX actual deadline (2026).
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { calculateFederalTax, parseInput } from "@/index.js";
import { simpleW2Fixture } from "../fixtures/simple-w2.js";

// Exercise candidate calculations while leaving 2026 production readiness gated.
vi.mock("@/models/constants.js", async importOriginal => {
  const original = await importOriginal<typeof import("@/models/constants.js")>();
  const { FEDERAL_2026_CONSTANTS } = await import("@/models/federal-2026-indexed.js");
  return { ...original, getConstants: (year: number) => year === 2026 ? FEDERAL_2026_CONSTANTS : original.getConstants(year) };
});

const regular = {
  kind: "regular_current_year",
  distributionYear: 2026,
  requiredByDate: "2026-12-31",
  sourceReference: "Synthetic custodian RMD statement and payment history",
  sourceFactsConfirmed: true,
  singleOrdinaryDeadlineConfirmed: true,
};
const priorFirst = {
  ...regular,
  kind: "first_distribution_prior_year",
  distributionYear: 2025,
  requiredByDate: "2026-04-01",
};

function replay(asOfDate?: string, facts: Record<string, unknown> = {}, taxYear = 2026) {
  const input = parseInput(JSON.parse(JSON.stringify({
    ...simpleW2Fixture,
    taxpayer: { ...simpleW2Fixture.taxpayer, taxYear, primary: { ...simpleW2Fixture.taxpayer.primary, dateOfBirth: "1952-01-15" } },
    form5329: { requiredMinimumDistribution: "10000.40", actualDistributionsForRMD: "5000.20", ...facts },
  })));
  return calculateFederalTax(input, asOfDate === undefined ? undefined : { asOfDate }).form5329?.totalAdditionalTax.toFixed();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2029, 0, 2, 12));
});

afterEach(() => vi.useRealTimers());

it("holds a regular 2026 RMD shortfall until after December 31", () => {
  const facts = { rmdDeadlineSource: regular };
  expect.soft(() => replay("2026-11-28", facts)).toThrow(/after the documented RMD deadline/i);
  expect.soft(() => replay("2026-12-31", facts)).toThrow(/after the documented RMD deadline/i);
  expect(replay("2027-01-01", facts)).toBe("1250.05");
});

it("keeps the April 1 prior-year first distribution in the 2026 excise year", () => {
  const facts = { rmdDeadlineSource: priorFirst };
  expect.soft(() => replay("2026-04-01", facts)).toThrow(/after the documented RMD deadline/i);
  expect(replay("2026-04-02", facts)).toBe("1250.05");
  expect.soft(() => replay("2027-04-02", { rmdDeadlineSource: {
    ...priorFirst, distributionYear: 2026, requiredByDate: "2027-04-01",
  } })).toThrow(/deadline.*2026 excise year/i);
});

it("holds a positive actual shortfall without one confirmed ordinary deadline", () => {
  expect.soft(() => replay("2027-01-01")).toThrow(/one confirmed ordinary RMD deadline/i);
  expect.soft(() => replay("2027-01-01", { rmdDeadlineSource: {
    ...regular, singleOrdinaryDeadlineConfirmed: false,
  } })).toThrow(/one confirmed ordinary RMD deadline/i);
  expect.soft(() => replay("2027-01-01", { rmdDeadlineSource: {
    ...regular, requiredByDate: "2026-04-01",
  } })).toThrow(/deadline.*2026 excise year/i);
  expect.soft(() => replay("2029-01-03", { rmdDeadlineSource: regular })).toThrow(/valid calculation as-of date/i);
  expect.soft(() => replay("2026-02-30", { rmdDeadlineSource: regular })).toThrow(/valid calculation as-of date/i);
});

it("distinguishes omitted Part IX amounts from a reported zero in actual 2026 replay", () => {
  const dayAfterDeadline = "2027-01-01";
  const sourced = { rmdDeadlineSource: regular };
  expect.soft(() => replay(dayAfterDeadline, { ...sourced, actualDistributionsForRMD: undefined })).toThrow(/actual required and timely distribution amounts/i);
  expect.soft(() => replay(dayAfterDeadline, { ...sourced, requiredMinimumDistribution: undefined })).toThrow(/actual required and timely distribution amounts/i);
  expect.soft(() => replay(dayAfterDeadline, { ...sourced, actualDistributionsForRMD: "-1" })).toThrow(/actual required and timely distribution amounts/i);
  expect(replay(dayAfterDeadline, { ...sourced, actualDistributionsForRMD: "0" })).toBe("2500.1");
  expect(replay(dayAfterDeadline, { requiredMinimumDistribution: "0", actualDistributionsForRMD: undefined })).toBe("0");
  expect(replay(undefined, { actualDistributionsForRMD: undefined })).toBe("2500.1");
});

it("requires observed full correction before using the reduced actual rate", () => {
  const corrected = (correctionReceivedDate?: string) => ({
    rmdShortfallCorrectedWithinWindow: true,
    rmdDeadlineSource: { ...priorFirst, correctionReceivedDate },
  });
  expect.soft(() => replay("2026-04-02", corrected())).toThrow(/corrective distribution date/i);
  expect.soft(() => replay("2026-04-02", corrected("2026-04-01"))).toThrow(/corrective distribution date/i);
  expect.soft(() => replay("2026-04-02", corrected("2026-04-03"))).toThrow(/corrective distribution date/i);
  expect.soft(() => replay("2029-01-02", corrected("2029-01-01"))).toThrow(/corrective distribution date/i);
  expect(replay("2026-04-02", corrected("2026-04-02"))).toBe("500.02");
});

it("preserves actual satisfied RMDs, historical replay and context-free projections", () => {
  expect(replay("2026-11-28", { actualDistributionsForRMD: "10000.40" })).toBe("0");
  expect(replay(undefined)).toBe("1250.05");
  expect(replay(undefined, { rmdShortfallCorrectedWithinWindow: true })).toBe("500.02");
  expect(replay("2025-11-28", {}, 2025)).toBe("1250.05");
});
