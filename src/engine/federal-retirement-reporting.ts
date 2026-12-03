import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

/** Only the federal engine registers tokens. Paper redaction transfers the same opaque token. */
export const federalRetirementProof = Symbol("federal retirement calculation proof");

export function copyFederalRetirementProof(source: object, target: object): void {
  const descriptor = Object.getOwnPropertyDescriptor(source, federalRetirementProof);
  if (descriptor) Object.defineProperty(target, federalRetirementProof, descriptor);
}

export function retirementCalculationDigest(value: unknown): string {
  const ordered = (_key: string, entry: unknown) => entry && typeof entry === "object" && !Array.isArray(entry)
    ? Object.fromEntries(Object.keys(entry).sort().map(key => [key, Reflect.get(entry, key)])) : entry;
  return bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(value, ordered))));
}
