import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

/** Only the federal engine registers tokens. Paper redaction transfers the same opaque token. */
export const federalRetirementProof = Symbol("federal retirement calculation proof");

const redactedOriginals = new WeakMap<object, string>();

export function originalRetirementInputDigest(redacted: object): string | undefined {
  return redactedOriginals.get(redacted);
}

export function copyFederalRetirementProof(source: object, target: object): void {
  const descriptor = Object.getOwnPropertyDescriptor(source, federalRetirementProof);
  if (descriptor) Object.defineProperty(target, federalRetirementProof, descriptor);
  // Two taxpayers can have exactly the same display copy once their SSNs are removed.
  // Keep the source identity private and tied to this locally generated redaction.
  if ("taxpayer" in source && "w2s" in source && (Reflect.get(source, "form1099R")?.length
    || Reflect.get(source, "form8606") || Reflect.get(source, "form8606ByOwner")
    || Reflect.get(source, "iraBasisSources") || Reflect.get(source, "form8915F"))) {
    redactedOriginals.set(target, redactedOriginals.get(source) ?? retirementCalculationDigest(source));
  }
}

export function retirementCalculationDigest(value: unknown): string {
  const ordered = (_key: string, entry: unknown) => entry && typeof entry === "object" && !Array.isArray(entry)
    ? Object.fromEntries(Object.keys(entry).sort().map(key => [key, Reflect.get(entry, key)])) : entry;
  return bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(value, ordered))));
}
