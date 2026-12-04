import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { WorkspaceDocumentRecord } from "@tax-engine/contracts";
import { calculateOrdinaryJointWageDividend2026Preview } from "@/engine/forms/ordinary-joint-wage-dividend-2026-preview";
import { TAX_CONSTANTS } from "@/models/constants";
import { TaxYearInputSchema, type TaxYearInput } from "@/models/inputs";
import { currentLocalCivilDate } from "@/utils/civil-date";
import { d } from "@/utils/decimal";
import { buildTaxInputFromGuidedData, type GuidedPreviewMetrics } from "./guided-interview-bridge";
import type { GuidedFlowState } from "./guided-interview-flow";
import { isGuidedSyntheticDocument } from "./workspace-status-copy";
import { getCachedWorkspaceDocumentFile } from "./workspace-document-file-cache";

type DividendOriginal = { documentId: string; sha256: string };

export interface JointWageDividend2026Confirmation {
  observedThrough: string;
  sourcesSha256: string;
  documentsSha256: string;
  dividendOriginal?: DividendOriginal;
}

export const provisionalJointDividendDocumentHold = "Review the uploaded W-2 and Form 1099-DIV and confirm the estimate again.";

function name(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/gu, " ").toUpperCase();
}

function fingerprintJson(serialized: string): string {
  return bytesToHex(sha256(new TextEncoder().encode(serialized)));
}

function fingerprint(value: unknown): string {
  return fingerprintJson(JSON.stringify(value));
}

function differentReportedAmount(detected: string | undefined, confirmed: string | undefined): boolean {
  return detected !== undefined && !d(detected).eq(d(confirmed));
}

export function hasGuided2026JointWageDividendIncome(state: GuidedFlowState): boolean {
  const { filingStatus, incomeTypes, lifeEvents } = state.segmentation;
  return state.taxYear === 2026 && TAX_CONSTANTS[2026] === undefined && filingStatus === "mfj" &&
    lifeEvents.length === 0 && incomeTypes.length === 2 && incomeTypes.includes("w2-wages") && incomeTypes.includes("investments");
}

function describeSources(state: GuidedFlowState, input: TaxYearInput, observedThrough: string) {
  const personal = state.sectionData["personal-info"];
  const review = state.sectionData.review;
  const foreign = review?.scheduleBPartThreeByYear?.[2026];
  if (!hasGuided2026JointWageDividendIncome(state) || review?.qof2026Disclosure !== false || personal?.dependentCount !== "0" ||
      personal.dependentCountConfirmedForYear !== 2026 || foreign?.hasForeignAccounts || foreign?.fbarRequired ||
      foreign?.hasForeignTrust || foreign?.foreignAccountCountries?.length || (foreign && !input.scheduleBPartThree)) {
    throw new Error("Review both spouses’ actual income, dependent count and domestic investment answers.");
  }
  return fingerprint({ input, observedThrough, foreign });
}

function hasRecognizedW2WagesAndWithholding(document: WorkspaceDocumentRecord): boolean {
  const payroll = document.detectedFacts?.map(fact => fact.machineValue).filter(value => value?.entryKind === "w2-summary") ?? [];
  const recognized = /^\d+(?:\.\d{1,2})?$/u;
  return payroll.length > 0 && payroll.every(summary => recognized.test(summary.wages) && recognized.test(summary.federalWithheld));
}

function isRecipientDividendCopy(document: WorkspaceDocumentRecord): boolean {
  return document.kind === "1099-div" && document.coverage === "needs-review";
}

function actualDocumentInventory(documents: readonly WorkspaceDocumentRecord[]) {
  const originals = documents.filter(document => !isGuidedSyntheticDocument(document) && document.matchedFixtureId == null &&
    document.kind !== "training-scenario" && (document.taxYear == null || document.taxYear === 2026));
  const seen = new Set<string>();
  for (const document of originals) {
    if ((document.taxYear !== 2026 && !isRecipientDividendCopy(document)) || (document.kind !== "w2" && document.kind !== "1099-div") || seen.has(document.kind) ||
        (document.kind === "w2" && !hasRecognizedW2WagesAndWithholding(document))) {
      throw new Error(provisionalJointDividendDocumentHold);
    }
    seen.add(document.kind);
  }
  return originals.slice().sort((left, right) => left.kind.localeCompare(right.kind));
}

function fingerprintDocuments(documents: readonly WorkspaceDocumentRecord[]): string {
  // Storage hydration supplies defaults and may rebuild objects in a different key order.
  const normalized = documents.map(document => ({ ...document,
    blobStorageKey: document.blobStorageKey ?? null, detectedFacts: document.detectedFacts ?? [],
  }));
  return fingerprintJson(JSON.stringify(normalized, (_key, value: unknown) => {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return value;
    const record = value as Record<string, unknown>;
    return Object.fromEntries(Object.keys(record).sort().map(key => [key, record[key]]));
  }));
}

export function hasConflicting2026JointWageDividendDocuments(state: GuidedFlowState, documents: readonly WorkspaceDocumentRecord[]): boolean {
  try {
    const originals = actualDocumentInventory(documents);
    const confirmed = state.sectionData.review?.ordinary2026JointWageDividend;
    if (confirmed?.dividendOriginal?.documentId !== originals.find(isRecipientDividendCopy)?.id) return true;
    // An older confirmation still applies when the complete earlier snapshot matches.
    return confirmed?.documentsSha256 !== fingerprintDocuments(originals) && confirmed?.documentsSha256 !== fingerprint(originals);
  } catch {
    return true;
  }
}

export async function confirmGuided2026JointWageDividend(
  state: GuidedFlowState, documents: readonly WorkspaceDocumentRecord[], observedThrough: string, cacheWorkspaceId: string | null = null,
): Promise<JointWageDividend2026Confirmation> {
  const input = TaxYearInputSchema.safeParse(buildTaxInputFromGuidedData(state));
  if (!input.success) throw new Error("Complete both spouses’ income records and the standard deduction answers first.");
  const sourcesSha256 = describeSources(state, input.data, observedThrough);
  calculateOrdinaryJointWageDividend2026Preview(input.data, observedThrough, currentLocalCivilDate());
  const originals = actualDocumentInventory(documents);
  const [wage] = input.data.w2s;
  const [dividend] = input.data.form1099Div;
  for (const original of originals) {
    for (const fact of original.detectedFacts ?? []) {
      const source = fact.machineValue;
      if (source?.entryKind === "w2-summary" && (
          (source.employerName.trim() && name(source.employerName) !== name(wage.employer.name)) ||
          (source.employerEin.trim() && source.employerEin.trim().replaceAll("-", "") !== wage.employer.ein.replaceAll("-", "")) ||
          differentReportedAmount(source.wages, wage.wages) || differentReportedAmount(source.federalWithheld, wage.federalWithheld) ||
          differentReportedAmount(source.medicareWages, wage.medicareWages) ||
          differentReportedAmount(source.medicareWithheld, wage.medicareWithheld) ||
          differentReportedAmount(source.socialSecurityTips, wage.socialSecurityTips) ||
          differentReportedAmount(source.box10DependentCareBenefits, wage.box10DependentCareBenefits) ||
          differentReportedAmount(source.box12CodeW, wage.box12CodeW) ||
          (source.accountHolder && source.accountHolder !== wage.accountHolder))) {
        throw new Error(provisionalJointDividendDocumentHold);
      }
      if (source?.entryKind === "1099-div-summary" && (name(source.payer) !== name(dividend.payer) ||
          differentReportedAmount(source.ordinaryDividends, dividend.ordinaryDividends) ||
          differentReportedAmount(source.qualifiedDividends, dividend.qualifiedDividends) ||
          differentReportedAmount(source.federalWithheld, dividend.federalWithheld) ||
          differentReportedAmount(source.capitalGainDistributions, dividend.totalCapitalGainDistributions) ||
          differentReportedAmount(source.section199ADividends, dividend.section199ADividends) ||
          differentReportedAmount(source.foreignTaxPaid, dividend.foreignTaxPaid))) {
        throw new Error(provisionalJointDividendDocumentHold);
      }
    }
  }
  const recipientCopy = originals.find(isRecipientDividendCopy);
  const confirmation = { observedThrough, sourcesSha256, documentsSha256: fingerprintDocuments(originals) };
  if (!recipientCopy) return confirmation;

  const holder = dividend.accountHolder === "primary" ? input.data.taxpayer.primary
    : dividend.accountHolder === "spouse" ? input.data.taxpayer.spouse : undefined;
  const { payerTin, accountReference, qualifiedDividends, totalCapitalGainDistributions, federalWithheld } = dividend;
  if (!holder || !payerTin || !accountReference || qualifiedDividends == null || totalCapitalGainDistributions == null || federalWithheld == null) {
    throw new Error("Enter the holder, payer TIN, account and amounts from the original Form 1099-DIV.");
  }
  const primaryFirstName = state.sectionData["personal-info"]?.firstName;
  const recipientName = [dividend.accountHolder === "primary" ? primaryFirstName : holder.firstName, holder.lastName].join(" ");
  const recipientNameWithMiddle = [holder.firstName, holder.lastName].join(" ");
  const { readDividendOriginal } = await import("./federal-dividend-paper-original");
  const { attachment } = await readDividendOriginal(cacheWorkspaceId, recipientCopy.id, {
    taxYear: 2026, recipientName, recipientNameWithMiddle, recipientSsn: holder.ssn,
    dividend: { ...dividend, payerTin, accountReference, qualifiedDividends, totalCapitalGainDistributions, federalWithheld },
  });
  return { ...confirmation, dividendOriginal: attachment };
}

export async function matches2026JointDividendOriginal(cacheWorkspaceId: string | null, original: DividendOriginal): Promise<boolean> {
  if (!cacheWorkspaceId) return false;
  const file = await getCachedWorkspaceDocumentFile(cacheWorkspaceId, original.documentId);
  return file !== null && bytesToHex(sha256(new Uint8Array(await file.arrayBuffer()))) === original.sha256;
}

export function tryGuided2026JointWageDividendPreview(state: GuidedFlowState, input: TaxYearInput): GuidedPreviewMetrics | null {
  if (!hasGuided2026JointWageDividendIncome(state)) return null;
  const confirmed = state.sectionData.review?.ordinary2026JointWageDividend;
  if (!confirmed || confirmed.sourcesSha256 !== describeSources(state, input, confirmed.observedThrough)) {
    throw new Error("In Review, confirm which records you checked for both spouses and enter the date covered.");
  }
  const result = calculateOrdinaryJointWageDividend2026Preview(input, confirmed.observedThrough, currentLocalCivilDate());
  return {
    provisionalFederal: { observedThrough: confirmed.observedThrough, jointWageDividend: true },
    totalIncome: result.totalIncome.toFixed(), agi: result.totalIncome.toFixed(), taxableIncome: result.taxableIncome.toFixed(),
    totalTax: result.tax.toFixed(), totalPayments: result.reported.withholding.toFixed(), refund: result.refund.toFixed(),
    amountOwed: result.balanceDue.toFixed(), state: null,
  };
}
