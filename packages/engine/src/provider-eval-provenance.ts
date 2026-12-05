import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { taxProviderModelEvalFixtures, type ProviderEvalFixture } from "./provider-eval-fixtures";
import type { AiPrice } from "./ai-pricing";
import type { AiProviderDocumentation } from "./ai-provider-documentation";
import { legacyProviderEvalCatalogData } from "./provider-eval-legacy-catalog";

/** A catalog records exact documented identities. Account availability requires separate evidence. */
export const PROVIDER_EVAL_TERRA_CATALOG = "provider-eval-catalog/2026-12-04";
export interface ProviderEvalProfile {
  readonly id: string;
  readonly provider: "openai" | "google";
  readonly model: string;
  readonly effort: "minimal" | "low" | "high";
  readonly qualification?: "candidate";
  readonly role: "candidate" | "baseline";
}
export interface ProviderEvalCatalog {
  readonly profiles: readonly ProviderEvalProfile[];
  readonly prices: readonly AiPrice[];
  readonly publicProviderFacts: readonly AiProviderDocumentation[];
  readonly modelIdentities: Readonly<Record<string, readonly string[]>>;
}

function freezeCatalog(catalog: ProviderEvalCatalog): ProviderEvalCatalog {
  for (const profile of catalog.profiles) Object.freeze(profile);
  for (const price of catalog.prices) Object.freeze(price);
  for (const fact of catalog.publicProviderFacts) {
    Object.freeze(fact.configuredEfforts);
    Object.freeze(fact);
  }
  for (const identities of Object.values(catalog.modelIdentities)) Object.freeze(identities);
  Object.freeze(catalog.profiles);
  Object.freeze(catalog.prices);
  Object.freeze(catalog.publicProviderFacts);
  Object.freeze(catalog.modelIdentities);
  return Object.freeze(catalog);
}

const legacyCatalog = freezeCatalog(legacyProviderEvalCatalogData);
const terraModel = "gpt-6.1-terra";
const readOn = "2026-12-04";
const terraSource = "https://developers.openai.com/api/docs/models/gpt-6.1-terra";
// Update current evaluation-only rates independently of immutable approved catalogs.
export const PROVIDER_EVAL_CURRENT_PRICES: readonly AiPrice[] = Object.freeze([
  Object.freeze({ model: "gpt-6.1-terra", provider: "openai", effectiveFrom: "2026-12-04", retrievedAt: "2026-12-04",
    source: "https://developers.openai.com/api/docs/models/gpt-6.1-terra",
    input: "1", output: "5", cachedInput: "0.05", cacheWrite30m: "1.25", cacheWrite12h: "2.50",
    longContextThreshold: 272000, regionalUplift: "1.10" }),
]);
const terraCatalog = freezeCatalog({
  profiles: [...legacyCatalog.profiles,
    { id: "terra-low", provider: "openai", model: terraModel, effort: "low", qualification: "candidate", role: "candidate" }],
  prices: [...legacyCatalog.prices,
    { model: terraModel, provider: "openai", effectiveFrom: readOn, retrievedAt: readOn, source: terraSource,
      input: "1", output: "5", cachedInput: "0.05", cacheWrite30m: "1.25", cacheWrite12h: "2.50",
      longContextThreshold: 272000, regionalUplift: "1.10" }],
  publicProviderFacts: [...legacyCatalog.publicProviderFacts,
    { model: terraModel, provider: "openai", modelSource: terraSource, effortSource: terraSource,
      lifecycleSource: "https://developers.openai.com/api/docs/deprecations", endpoint: "responses",
      configuredEfforts: ["low"], releaseChannel: "stable", shutdownDate: null, retrievedAt: readOn,
      structuredOutputsDocumented: true, accountAvailability: "unverified" }],
  modelIdentities: { ...legacyCatalog.modelIdentities, [terraModel]: [terraModel] },
});

export function getProviderEvalCatalog(version?: string): ProviderEvalCatalog {
  if (version === undefined) return legacyCatalog;
  if (version === PROVIDER_EVAL_TERRA_CATALOG) return terraCatalog;
  throw new Error("Unknown provider evaluation catalog.");
}

export const PROVIDER_EVAL_MODEL_IDENTITIES = legacyCatalog.modelIdentities;
export function matchesProviderEvalModel(requested: string, reported: string | null | undefined,
  catalog = legacyCatalog): boolean {
  return typeof reported === "string" && Object.hasOwn(catalog.modelIdentities, requested) &&
    catalog.modelIdentities[requested].includes(reported);
}

/** Browser-compatible content identity; this is not a signature or live-service authorization. */
export function providerEvalDigest(value: unknown): string {
  const serialized = JSON.stringify(value);
  if (serialized === undefined) throw new Error("Evaluation digest requires JSON content.");
  return bytesToHex(sha256(new TextEncoder().encode(serialized)));
}
function fixtureContent({ review: _review, ...content }: ProviderEvalFixture) { return content; }
export function providerEvalFixtureDigest(fixture: ProviderEvalFixture): string {
  return providerEvalDigest(fixtureContent(fixture));
}
export function providerEvalCorpusDigest(): string {
  return providerEvalDigest(taxProviderModelEvalFixtures.map(fixtureContent));
}
export function hasCurrentProviderEvalProvenance(
  evidence: { planDigest: string; corpusDigest: string; fixtureDigest?: string } | undefined,
  fixture: ProviderEvalFixture,
  currentCorpusDigest = providerEvalCorpusDigest(),
): boolean {
  const current = taxProviderModelEvalFixtures.find(item => item.id === fixture.id);
  if (!evidence || !current || !/^[a-f0-9]{64}$/.test(evidence.planDigest)) return false;
  const currentFixtureDigest = providerEvalFixtureDigest(current);
  return evidence.corpusDigest === currentCorpusDigest
    && evidence.fixtureDigest === currentFixtureDigest
    && providerEvalFixtureDigest(fixture) === currentFixtureDigest;
}
