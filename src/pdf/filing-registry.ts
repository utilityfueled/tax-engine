import type { PDFDocument } from "pdf-lib";
import type { TaxYearInput } from "@/models/inputs.js";
import type { TaxReturnResult } from "@/models/outputs.js";

export interface QualifiedFilingForm {
  readonly id: string;
  readonly taxYear: number;
  readonly filename: string;
  readonly sha256: string;
  readonly finalRevision: string;
  readonly officialSource: string;
  readonly independentMappingReview: string;
  /** Approval record or documented official-master reproduction basis for this revision. */
  readonly paperAcceptanceBasis: string;
  /** First-page baseline and clear footer limits measured on this exact form, in PDF points. */
  readonly sourceCodePosition: {
    readonly x: number; readonly y: number; readonly footerRight: number; readonly footerTop: number;
  };
  /** A dedicated final-form renderer. Review mappings must never be registered. */
  readonly render: (input: TaxYearInput, result: TaxReturnResult, template: Uint8Array) => Promise<PDFDocument>;
}

export interface QualifiedFilingOriginalDocument {
  readonly id: string;
  /** Verify the actual source document and its facts against the current return, or throw. */
  readonly verify: (contents: Uint8Array, input: TaxYearInput, result: TaxReturnResult) => Promise<void>;
}

export interface QualifiedFilingScenario {
  readonly id: string;
  readonly taxYear: number;
  readonly ruleVersion: string;
  readonly publisher: { readonly sourceCode: string; readonly assignmentReference: string };
  readonly independentTaxReview: string;
  readonly independentSecurityReview: string;
  readonly releaseApproval: string;
  readonly forms: Readonly<Record<string, QualifiedFilingForm>>;
  /** Check original fact presence and parsed values within the reviewed scope. */
  readonly validateCompleteInput: (source: Readonly<{ original: unknown; parsed: TaxYearInput }>) => void;
  /** Publisher-generated forms in filing order, derived from the independently checked result. */
  readonly selectForms: (input: TaxYearInput, result: TaxReturnResult) => readonly string[];
  /** Required taxpayer originals in filing order. Return an empty list explicitly when none apply. */
  readonly selectOriginalDocuments: (input: TaxYearInput, result: TaxReturnResult) => readonly QualifiedFilingOriginalDocument[];
}

/** Compiled, reviewed allowlist. No environment, request, AI or runtime override.
 * No scenario has the required final-form, tax, security and release evidence.
 * Adding a scenario is a separately reviewed release change, never a user flag.
 */
export const QUALIFIED_FILING_SCENARIOS: Readonly<Record<string, QualifiedFilingScenario>> = Object.freeze({});
