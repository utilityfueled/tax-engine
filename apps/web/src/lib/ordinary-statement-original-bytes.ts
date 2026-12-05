import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

export async function readCachedOrdinaryStatementOriginal(cache: string | null, documentId: string) {
  const { getCachedWorkspaceDocumentFile } = await import("./workspace-document-file-cache");
  const file = cache && (await getCachedWorkspaceDocumentFile(cache, documentId));
  if (!file) return null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  return { file, bytes, digest: bytesToHex(sha256(bytes)) };
}

/** The saved digest binds bytes that already passed inspection at confirmation. */
export async function matchesCachedOrdinaryStatementOriginal(cache: string, proof: { documentId: string; sha256: string }) {
  return (await readCachedOrdinaryStatementOriginal(cache, proof.documentId))?.digest === proof.sha256;
}
