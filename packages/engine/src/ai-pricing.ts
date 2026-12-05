import Decimal from "decimal.js";

// Safe-integer token counts and the configured rates fit this isolated context.
const Money = Decimal.clone({ precision: 80 });
// Unconstrained PostgreSQL NUMERIC, used by the ledger, supports this fractional scale.
export const MAX_AI_COST_FRACTION_DIGITS = 16_383;

export interface AiPrice {
  model: string;
  provider: "openai" | "google";
  effectiveFrom: string;
  retrievedAt: string;
  source: string;
  input: string;
  output: string;
  cachedInput: string;
  cacheWrite30m?: string;
  cacheWrite12h?: string;
  storagePerMillionTokenHours?: string;
  longContextThreshold?: number;
  regionalUplift: string;
}
const openai = "https://developers.openai.com/api/docs/pricing";
const google = "https://ai.google.dev/gemini-api/docs/pricing";
export const AI_PRICES: readonly AiPrice[] = Object.freeze(([
  { model: "gpt-5.2", provider: "openai", effectiveFrom: "2026-10-24", retrievedAt: "2026-10-25", source: openai,
    input: "1.75", output: "14", cachedInput: "0.175", regionalUplift: "1" },
  { model: "gemini-3-flash-preview", provider: "google", effectiveFrom: "2026-10-24", retrievedAt: "2026-10-25", source: google,
    input: "0.50", output: "3", cachedInput: "0.05", storagePerMillionTokenHours: "1", regionalUplift: "1" },
  { model: "gpt-6-luna", provider: "openai", effectiveFrom: "2026-10-24", retrievedAt: "2026-10-25", source: openai,
    input: "0.10", output: "0.50", cachedInput: "0.01", cacheWrite30m: "0.125", cacheWrite12h: "0.25", longContextThreshold: 272000, regionalUplift: "1.10" },
  { model: "gpt-6.1-sol", provider: "openai", effectiveFrom: "2026-10-24", retrievedAt: "2026-10-25", source: openai,
    input: "2", output: "10", cachedInput: "0.10", cacheWrite30m: "2.50", cacheWrite12h: "5", longContextThreshold: 272000, regionalUplift: "1.10" },
  { model: "gemini-3.8-flash", provider: "google", effectiveFrom: "2026-10-24", retrievedAt: "2026-10-25", source: google,
    input: "0.75", output: "3.75", cachedInput: "0.075", storagePerMillionTokenHours: "0.50", regionalUplift: "1" },
  { model: "gemini-3.8-flash", provider: "google", effectiveFrom: "2027-01-01", retrievedAt: "2026-10-25", source: google,
    input: "1.50", output: "7.50", cachedInput: "0.15", storagePerMillionTokenHours: "1", regionalUplift: "1" },
  { model: "gpt-5-mini", provider: "openai", effectiveFrom: "2026-10-24", retrievedAt: "2026-10-25", source: openai,
    input: "0.25", output: "2", cachedInput: "0.025", regionalUplift: "1" },
] satisfies AiPrice[]).map(price => Object.freeze(price)));

const pricingDatePattern = /^(\d{4}-\d{2}-\d{2})(?:T(?:[01]\d|2[0-3]):\d{2}(?::\d{2}(?:\.\d+)?)?(?:[Zz]|[+-]\d{2}:?\d{2}))?$/u;

export function getAiPrice(model: string, at: string, prices: readonly AiPrice[] = AI_PRICES): AiPrice {
  const calendarDay = pricingDatePattern.exec(at)?.[1];
  if (!calendarDay) throw new Error("Invalid pricing date.");

  const midnight = new Date(calendarDay);
  const instant = new Date(at);
  if (!Number.isFinite(midnight.getTime()) || midnight.toISOString().slice(0, 10) !== calendarDay ||
      !Number.isFinite(instant.getTime())) {
    throw new Error("Invalid pricing date.");
  }
  const utcDay = instant.toISOString().slice(0, 10);
  const price = prices.filter(entry => entry.model === model && entry.effectiveFrom <= utcDay)
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0];
  if (!price) throw new Error(`No verified pricing for ${model} at ${at}.`);
  return price;
}

export interface AiTokenUsage {
  inputTokens: number;
  /** Total billed output, including reasoning. Do not add reasoning a second time. */
  outputTokens: number;
  cachedInputTokens?: number;
  cacheWrite30mTokens?: number;
  cacheWrite12hTokens?: number;
  cachedTokenHours?: string;
  regionalProcessing?: boolean;
}

/** Standard text pricing only. Tools, images and other service tiers are not enabled. */
export function calculateAiCost(model: string, at: string, usage: AiTokenUsage, prices?: readonly AiPrice[]) {
  const price = getAiPrice(model, at, prices);
  if (usage.regionalProcessing && price.provider === "google") throw new Error("Regional Google pricing is not configured.");
  const tokenCounts = [usage.inputTokens, usage.outputTokens, usage.cachedInputTokens ?? 0, usage.cacheWrite30mTokens ?? 0, usage.cacheWrite12hTokens ?? 0];
  if (tokenCounts.some(value => !Number.isSafeInteger(value) || value < 0)) throw new Error("Token usage must be nonnegative safe integers.");
  const [input, output, cached, write30m, write12h] = tokenCounts;
  if (cached + write30m + write12h > input) throw new Error("Cache token counts exceed total input.");
  if ((write30m && !price.cacheWrite30m) || (write12h && !price.cacheWrite12h)) throw new Error("Unsupported cache-write price.");
  const storageText = usage.cachedTokenHours ?? "0";
  const storageLiteral = /^\+?(?:\d+(?:\.\d*)?|\.\d+)(?:e([+-]?\d+))?$/iu.exec(storageText);
  if (!storageLiteral) throw new Error("Unsupported cache storage usage.");
  // Check compact exponents before Decimal can underflow or an exact context/output expands them.
  if (Math.abs(Number(storageLiteral[1] ?? "0")) > MAX_AI_COST_FRACTION_DIGITS) {
    throw new Error("Cache storage usage exceeds the supported ledger decimal scale.");
  }
  const storage = new Money(storageText);
  if (!storage.isFinite() || storage.isNegative() || (!storage.isZero() && !price.storagePerMillionTokenHours)) throw new Error("Unsupported cache storage usage.");
  if (storage.decimalPlaces() > MAX_AI_COST_FRACTION_DIGITS || storage.e > MAX_AI_COST_FRACTION_DIGITS) {
    throw new Error("Cache storage usage exceeds the supported ledger decimal scale.");
  }
  const long = price.longContextThreshold !== undefined && input > price.longContextThreshold;
  const inputCost = new Money(input - cached - write30m - write12h).times(price.input)
    .plus(new Money(cached).times(price.cachedInput))
    .plus(new Money(write30m).times(price.cacheWrite30m ?? "0"))
    .plus(new Money(write12h).times(price.cacheWrite12h ?? "0"))
    .times(long ? "2" : "1");
  const outputCost = new Money(output).times(price.output).times(long ? "1.5" : "1");
  const storagePrice = new Money(price.storagePerMillionTokenHours ?? "0");
  const uplift = new Money(usage.regionalProcessing ? price.regionalUplift : "1");
  // Align every finite decimal digit before addition. Reserve a carry digit and
  // the uplift's significant digits for the final product; /1M only shifts scale.
  const integerDigits = Math.max(0, inputCost.e + 1, outputCost.e + 1, storage.e + storagePrice.e + 2);
  const fractionalDigits = Math.max(inputCost.decimalPlaces(), outputCost.decimalPlaces(),
    storage.decimalPlaces() + storagePrice.decimalPlaces());
  const precision = Math.max(Money.precision, integerDigits + fractionalDigits + 1 + uplift.sd());
  const CostMoney = precision > Money.precision ? Money.clone({ precision }) : Money;
  const providerCostUsd = new CostMoney(inputCost).plus(outputCost)
    .plus(new CostMoney(storage).times(storagePrice))
    .div("1000000").times(uplift);
  if (providerCostUsd.decimalPlaces() > MAX_AI_COST_FRACTION_DIGITS) {
    throw new Error("Provider cost exceeds the supported ledger decimal scale.");
  }
  const retailCharge = CostMoney.max("1", providerCostUsd.times("100").ceil());
  if (retailCharge.gt(Number.MAX_SAFE_INTEGER)) throw new Error("Charge exceeds the supported ledger range.");
  return { providerCostUsd: providerCostUsd.toFixed(), retailChargeCents: retailCharge.toNumber(), pricingEffectiveFrom: price.effectiveFrom };
}

/** Upper bound for the standard text request, independent of the eventual usage report. */
export function maximumAiRequestCost(model: string, at: string, inputTokens: number, outputTokens: number, prices?: readonly AiPrice[]) {
  const price = getAiPrice(model, at, prices);
  const base = { inputTokens, outputTokens, regionalProcessing: price.provider === "openai" };
  const usages: AiTokenUsage[] = [base, { ...base, cachedInputTokens: inputTokens }];
  if (price.cacheWrite30m) usages.push({ ...base, cacheWrite30mTokens: inputTokens });
  if (price.cacheWrite12h) usages.push({ ...base, cacheWrite12hTokens: inputTokens });
  return usages.map(usage => calculateAiCost(model, at, usage, prices)).reduce((maximum, cost) =>
    new Money(cost.providerCostUsd).gt(maximum.providerCostUsd) ? cost : maximum);
}
