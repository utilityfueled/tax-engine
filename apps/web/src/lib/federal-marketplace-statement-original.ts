import Decimal from "decimal.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import type { z } from "zod";
import type { marketplaceRecords } from "@/models/ordinary-marketplace-paper";
import { getCachedWorkspaceDocumentFile } from "./workspace-document-file-cache";
import { isGuidedSyntheticDocument } from "./workspace-status-copy";
import { normalizedCopyName, readRecipientCopy, type RecipientCopyCell } from "./federal-recipient-copy";

export type MarketplaceOriginal2026 = { documentId: string; sha256: string; identifierVerified?: true };
type Records = z.output<typeof marketplaceRecords>;

const field = (id: string, rect: RecipientCopyCell["rect"], flag?: boolean): RecipientCopyCell =>
  ({ field: "topmostSubform[0].Page1[0]." + id, rect, flag });

const partOne = [
  [36,659.967,186.45,673.968], [187.2,659.967,331.2,673.968], [332.2,659.967,576,673.968],
  [36,635.966,330.45,649.967], [331.2,635.966,453.6,649.967], [453.6,635.966,576,649.967],
  [36,611.968,330.45,625.969], [331.2,611.968,453.6,625.969], [453.6,611.968,576,625.969],
  [36,587.967,187.2,601.968], [187.2,587.967,331.2,601.968], [332.2,587.967,576,601.968],
  [36,563.966,186.45,577.967], [188.2,563.966,330.45,577.967], [332.2,563.966,576,577.967],
] as const;
const coveredRowEdges = [515.967, 491.966, 467.965, 443.964, 419.963, 395.962] as const;
const coverageColumnEdges = [[51.4,229.65], [230.4,316.8], [316.8,403.2], [403.2,489.6], [489.6,576]] as const;
const premiumRowEdges = [347.966, 323.965, 299.964, 275.963, 251.962, 227.961, 203.96, 179.959, 155.958, 131.957, 107.956, 83.955, 59.954, 35.953] as const;
const premiumColumnEdges = [[158.4,280.05], [280.8,424.05], [424.8,576]] as const;

const cells = [
  field("Pg1Header[0].c1_1[0]", [417.6,743.719,430.1,756.219], true),
  field("Pg1Header[0].c1_1[1]", [417.6,719.217,430.1,731.717], true),
  ...partOne.map((rect, i) => field(`f1_${i + 1}[0]`, rect)),
  ...coveredRowEdges.slice(1).flatMap((bottom, i) => coverageColumnEdges.map(([l,r], column) =>
    field(`Table_PartII[0].Row${16 + i}[0].f1_${16 + i * 5 + column}[0]`, [l,bottom,r,coveredRowEdges[i]]))),
  ...premiumRowEdges.slice(1).flatMap((bottom, i) => premiumColumnEdges.map(([l,r], column) =>
    field(`Table_PartIII[0].Row${21 + i}[0].f1_${41 + i * 3 + column}[0]`, [l,bottom,r,premiumRowEdges[i]]))),
];

const sourceHold = "Review the original 2026 Form 1095-A.";
export const marketplaceOriginal2026Hold = "Restore the confirmed original Form 1095-A in this browser or confirm the replacement again.";

export function marketplaceStatement2026Documents(workspace: ReturnWorkspaceRecord) {
  return workspace.documents.filter(document => !isGuidedSyntheticDocument(document) && !document.matchedFixtureId &&
    document.kind === "1095-a" && (document.taxYear === 2026 || document.taxYear === null));
}

async function inspectMarketplaceStatement2026(file: File, records: Records, taxpayerSsn: string) {
  const values = await readRecipientCopy(file, {
    form: "1095-A", cells, pageWidth: 611.976, pageHeight: 791.968,
    templateOperations: 1889, templateTextItems: 106,
    drawingSha256: "98e5bf8fe43e8ebb87d279ec46895656c92eaa4174b5f637a5a251b1af0dc975",
    instructions: { templateOperations: 439, drawingSha256: "623072495b2a698bdd59ff4b6925fe5f9762fc84054c415446fe0fe4b468e7a6" },
  });
  const hold = (detail: string): never => { throw new Error(`${sourceHold} ${detail}`); };
  const one = (index: number) => {
    if (values[index].length > 1) hold("A statement field contains more than one value.");
    return values[index][0] ?? "";
  };
  const knownSsn = taxpayerSsn.replaceAll("-", "");
  const matchesSsn = (printed: string) =>
    /^(?:\d{9}|\d{3}-\d{2}-\d{4})$/u.test(printed)
      ? printed.replaceAll("-", "") === knownSsn
      : /^(?:\d{4}|[Xx*]{5}\d{4}|[Xx*]{3}-[Xx*]{2}-\d{4})$/u.test(printed) && printed.slice(-4) === knownSsn.slice(-4);
  const { original, policy } = records;
  const marketplaceIdentifier = one(2).trim().toLowerCase();
  if (!marketplaceIdentifier || marketplaceIdentifier !== policy.marketplace.trim().toLowerCase()) {
    hold("Match the Marketplace identifier on line 1.");
  }
  if (policy.taxYear !== 2026 || policy.statementStatus !== "original" || one(3) !== original.policyNumber ||
    normalizedCopyName(one(5)) !== normalizedCopyName(original.recipientName) ||
    normalizedCopyName(one(17)) !== normalizedCopyName(original.enrolleeName) ||
    !matchesSsn(one(6)) || !matchesSsn(one(18))) {
    hold("Match the policy number, recipient and only covered person's taxpayer ID.");
  }
  if (![11,20].every(index => /^(?:0?1\/0?1\/2026|2026-01-01)$/u.test(one(index))) ||
    ![12,21].every(index => /^(?:12\/31\/2026|2026-12-31)$/u.test(one(index))) ||
    values.slice(8,11).some(value => value.length) || values.slice(22,42).some(value => value.length)) {
    hold("This estimate requires one policy covering only you from January 1 through December 31.");
  }
  const moneyMatches = (index: number, expected: string, blankMayBeZero = false) => {
    const printed = one(index) || (blankMayBeZero ? "0" : "");
    return /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/u.test(printed) &&
      new Decimal(printed.replaceAll(",", "")).eq(expected);
  };
  for (const month of policy.monthlyPremiums) {
    const index = 42 + (month.month - 1) * 3;
    if (month.slcsp == null || !moneyMatches(index, month.enrolleePremium) ||
      !moneyMatches(index + 1, month.slcsp) || !moneyMatches(index + 2, month.advancePremiumTaxCredit, true)) {
      hold("Match columns A, B and C at exact cents in every coverage month.");
    }
  }
  if (!moneyMatches(78, original.annualPremium) || !moneyMatches(79, original.annualBenchmark) ||
    !moneyMatches(80, original.annualAdvance, true)) hold("Match all three annual totals on line 33.");
}

export async function verifyMarketplaceStatement2026(
  cache: string | null, documentId: string, records: Records, taxpayerSsn: string,
): Promise<MarketplaceOriginal2026> {
  const file = cache && await getCachedWorkspaceDocumentFile(cache, documentId);
  if (!file) throw new Error(marketplaceOriginal2026Hold);
  await inspectMarketplaceStatement2026(file, records, taxpayerSsn);
  return { documentId, sha256: bytesToHex(sha256(new Uint8Array(await file.arrayBuffer()))), identifierVerified: true };
}

export async function matchesMarketplaceStatement2026(cache: string, proof: MarketplaceOriginal2026): Promise<boolean> {
  if (proof.identifierVerified !== true) return false;
  const file = await getCachedWorkspaceDocumentFile(cache, proof.documentId);
  return file !== null && bytesToHex(sha256(new Uint8Array(await file.arrayBuffer()))) === proof.sha256;
}
