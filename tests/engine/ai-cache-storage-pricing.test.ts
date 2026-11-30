import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { calculateAiCost } from "../../packages/engine/src/ai-pricing";

// spec/federal/ai-provider-refresh.yaml#exact-cache-storage-cost
const model = "gemini-3-flash-preview";
const at = "2026-11-30";

describe("exact cache storage pricing", () => {
  it.each([76, 160])("preserves storage above a whole-cent token cost (%i decimal places)", places => {
    const result = calculateAiCost(model, at, {
      inputTokens: 20000, outputTokens: 0,
      cachedTokenHours: `0.${"0".repeat(places - 1)}1`,
    });
    // 20,000 * 0.50 / 1,000,000 + 10^-places / 1,000,000.
    expect(result).toEqual({
      providerCostUsd: `0.01${"0".repeat(places + 3)}1`,
      retailChargeCents: 2, pricingEffectiveFrom: "2026-10-24",
    });
  });

  it("preserves storage coefficients and fractional dated rates", () => {
    expect(calculateAiCost(model, at, {
      inputTokens: 0, outputTokens: 0, cachedTokenHours: `10000.${"0".repeat(79)}1`,
    })).toMatchObject({ providerCostUsd: `0.01${"0".repeat(83)}1`, retailChargeCents: 2 });
    expect(calculateAiCost("gemini-3.8-flash", at, {
      inputTokens: 40000, outputTokens: 0, cachedTokenHours: "1e-76",
    })).toMatchObject({ providerCostUsd: `0.03${"0".repeat(80)}5`, retailChargeCents: 4 });
    expect(calculateAiCost("gemini-3.8-flash", "2027-01-01", {
      inputTokens: 20000, outputTokens: 0, cachedTokenHours: "1e-76",
    })).toMatchObject({ providerCostUsd: `0.03${"0".repeat(79)}1`, retailChargeCents: 4 });
    // The independently constructed amount immediately below one cent stays below it.
    expect(calculateAiCost(model, at, {
      inputTokens: 0, outputTokens: 0, cachedTokenHours: `9999.${"9".repeat(76)}`,
    })).toMatchObject({ providerCostUsd: `0.00${"9".repeat(80)}`, retailChargeCents: 1 });
  });

  it("preserves omitted, zero, integral and ordinary fractional storage", () => {
    const settings = { precision: Decimal.precision, rounding: Decimal.rounding };
    for (const cachedTokenHours of [undefined, "0", "0.000", "0e-76"]) {
      expect(calculateAiCost(model, at, { inputTokens: 0, outputTokens: 0, cachedTokenHours }))
        .toEqual({ providerCostUsd: "0", retailChargeCents: 1, pricingEffectiveFrom: "2026-10-24" });
      expect(calculateAiCost(model, at, { inputTokens: 20000, outputTokens: 0, cachedTokenHours }))
        .toMatchObject({ providerCostUsd: "0.01", retailChargeCents: 1 });
    }
    for (const cachedTokenHours of ["10000", "1e4", "+10000.000"]) {
      expect(calculateAiCost(model, at, { inputTokens: 20000, outputTokens: 0, cachedTokenHours }))
        .toMatchObject({ providerCostUsd: "0.02", retailChargeCents: 2 });
    }
    expect(calculateAiCost(model, at, { inputTokens: 20000, outputTokens: 0, cachedTokenHours: ".125" }))
      .toMatchObject({ providerCostUsd: "0.010000125", retailChargeCents: 2 });
    expect(calculateAiCost("gemini-3.8-flash", at, {
      inputTokens: 2000000, cachedInputTokens: 1000000, outputTokens: 1000000, cachedTokenHours: "1000000",
    })).toMatchObject({ providerCostUsd: "5.075", retailChargeCents: 508 });
    expect({ precision: Decimal.precision, rounding: Decimal.rounding }).toEqual(settings);
  });

  it("accepts the exact ledger scale boundary and rejects the next digit", () => {
    expect(calculateAiCost(model, at, { inputTokens: 20000, outputTokens: 0, cachedTokenHours: "1e-16377" }))
      .toMatchObject({ providerCostUsd: `0.01${"0".repeat(16380)}1`, retailChargeCents: 2 });
    expect(calculateAiCost("gemini-3.8-flash", at, {
      inputTokens: 40000, outputTokens: 0, cachedTokenHours: "1e-16376",
    })).toMatchObject({ providerCostUsd: `0.03${"0".repeat(16380)}5`, retailChargeCents: 4 });
    for (const [selectedModel, cachedTokenHours] of [[model, "1e-16378"], ["gemini-3.8-flash", "1e-16377"]]) {
      expect(() => calculateAiCost(selectedModel, at, { inputTokens: 0, outputTokens: 0, cachedTokenHours }))
        .toThrow(/ledger decimal scale/);
    }
  });

  // These small strings must fail before any operation tries to materialize their exponents.
  it.each(["1e-1000000000", "1e-999999999999999999999999", "1e1000000000"])(
    "rejects compact unrepresentable exponents before decimal expansion (%s)", cachedTokenHours => {
      expect(() => calculateAiCost(model, at, { inputTokens: 20000, outputTokens: 0, cachedTokenHours }))
        .toThrow(/ledger decimal scale/);
    },
  );
});
