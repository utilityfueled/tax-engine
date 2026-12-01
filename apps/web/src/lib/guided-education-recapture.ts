import { calculateEducationCreditRecapture } from "@/engine/forms/education-credit-recapture-2026";
import { EducationCreditRecapture2026Schema, type TaxYearInput } from "@/models/inputs";
import type { FilingStatus } from "./guided-interview-flow";
import { guidedSourceValuesChanged } from "./guided-source-confirmation";

type Proof = NonNullable<TaxYearInput["educationCreditRecapture2026"]>;
type OriginalDraft<T> = { [K in keyof T]?: T[K] extends true ? boolean | null : T[K] };
type PriorReturnDraft = OriginalDraft<Omit<Proof["priorReturn"], "taxYear" | "filingStatus">>;
type FiledDollarKey = Exclude<Extract<keyof PriorReturnDraft, `${string}Line${string}`>, "form8863Line17">;

export interface GuidedEducationRecapture {
  priorReturn: PriorReturnDraft;
  tuition: OriginalDraft<Proof["tuition"]>;
  refund: OriginalDraft<Proof["refunds"][number]>;
}

export const filedEducationAmountGroups: readonly { legend: string; fields: readonly (readonly [FiledDollarKey, string])[] }[] = [
  { legend: "Filed 2025 Form 1040 and Schedule 3", fields: [
    ["form1040Line11b", "2025 Form 1040 line 11b"], ["form1040Line18", "2025 Form 1040 line 18"],
    ["form1040Line19", "2025 Form 1040 line 19"], ["form1040Line20", "2025 Form 1040 line 20"],
    ["form1040Line23", "2025 Form 1040 line 23"], ["form1040Line24", "2025 Form 1040 line 24"],
    ["form1040Line29", "2025 Form 1040 line 29"], ["form1040Line32", "2025 Form 1040 line 32"],
    ["schedule3Line3", "2025 Schedule 3 line 3"],
  ] },
  { legend: "Filed 2025 Form 8863", fields: [
    ["form8863Line9", "2025 Form 8863 line 9"], ["form8863Line10", "2025 Form 8863 line 10"],
    ["form8863Line14", "2025 Form 8863 line 14"], ["form8863Line18", "2025 Form 8863 line 18"],
    ["form8863Line19", "2025 Form 8863 line 19"], ["form8863Line31", "2025 Form 8863 line 31"],
  ] },
  { legend: "2025 education Credit Limit Worksheet", fields: [
    ["creditLimitWorksheetLine4", "2025 education Credit Limit Worksheet line 4"],
    ["creditLimitWorksheetLine5", "2025 education Credit Limit Worksheet line 5"],
    ["creditLimitWorksheetLine6", "2025 education Credit Limit Worksheet line 6"],
    ["creditLimitWorksheetLine7", "2025 education Credit Limit Worksheet line 7"],
  ] },
];

const priorConfirmations = {
  returnAndWorksheetConfirmed: null, liabilityAndCreditsUnchangedConfirmed: null,
  soleLifetimeLearningCreditConfirmed: null, noEducationMagiExclusionsConfirmed: null,
};
const tuitionConfirmations = { filedStudentAndPaymentConfirmed: null, no2026ExpensesForSamePeriodConfirmed: null };
const refundConfirmations = { actualInstitutionRefundConfirmed: null };

function originalsChanged(previous: object | undefined, next: object | undefined, confirmations: object) {
  const entered = (original?: object) => Object.fromEntries(Object.entries(original ?? {})
    .filter(([key]) => !Object.hasOwn(confirmations, key)));
  return guidedSourceValuesChanged(entered(previous), entered(next));
}

export function invalidateEducationRecapture(
  next: GuidedEducationRecapture,
  previous?: GuidedEducationRecapture,
): GuidedEducationRecapture {
  const priorChanged = !previous || originalsChanged(previous.priorReturn, next.priorReturn, priorConfirmations);
  const tuitionChanged = !previous || originalsChanged(previous.tuition, next.tuition, tuitionConfirmations);
  const refundChanged = tuitionChanged || originalsChanged(previous?.refund, next.refund, refundConfirmations);
  if (!priorChanged && !tuitionChanged && !refundChanged) return next;
  return {
    priorReturn: priorChanged ? { ...next.priorReturn, ...priorConfirmations } : next.priorReturn,
    tuition: tuitionChanged ? { ...next.tuition, ...tuitionConfirmations } : next.tuition,
    refund: refundChanged ? { ...next.refund, ...refundConfirmations } : next.refund,
  };
}

export function supportsGuidedEducationRecapture(year?: number | null, status?: FilingStatus | null): boolean {
  return year === 2026 && status === "single";
}

function enteredCurrency(raw?: string): string | undefined {
  const value = typeof raw === "string" ? raw.trim() : raw;
  if (value === "") return undefined;
  return typeof value === "string" && /^\$?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/u.test(value)
    ? value.replace(/[$,]/g, "") : value;
}

export function buildGuidedEducationRecapture(
  draft: GuidedEducationRecapture | undefined,
  year?: number | null,
  status?: FilingStatus | null,
  taxpayerTin?: string,
): Proof | undefined {
  if (draft === undefined) return undefined;
  if (!supportsGuidedEducationRecapture(year, status)) {
    throw new Error("This prior education credit refund worksheet applies to a 2026 single return. Review or remove it in Tax Credits.");
  }
  const amountFields = filedEducationAmountGroups.flatMap(group => group.fields);
  const amounts = Object.fromEntries(amountFields.map(([key]) => [key, enteredCurrency(draft.priorReturn?.[key])]));
  const source = EducationCreditRecapture2026Schema.safeParse({
    priorReturn: { ...draft.priorReturn, ...amounts, taxYear: 2025, filingStatus: "single" },
    tuition: { ...draft.tuition, amountPaid: enteredCurrency(draft.tuition?.amountPaid) },
    refunds: [{ ...draft.refund, amountReceived: enteredCurrency(draft.refund?.amountReceived) }],
  });
  if (!source.success) {
    const issue = source.error.issues[0];
    const amount = amountFields.find(([key]) => key === issue.path[1]);
    if (amount) throw new Error(`Enter the whole-dollar amount from ${amount[1]}, including zero if confirmed.`);
    throw new Error("Complete the filed 2025 return and worksheets and the matched tuition and refund records. Confirm each source after its last edit.");
  }
  calculateEducationCreditRecapture(source.data, { year: 2026, filingStatus: "single", taxpayerTin: taxpayerTin ?? "" });
  return source.data;
}

export function educationRecaptureFactErrors(
  draft: GuidedEducationRecapture | undefined,
  year?: number | null,
  status?: FilingStatus | null,
  taxpayerTin?: string,
): Record<string, string> {
  try {
    buildGuidedEducationRecapture(draft, year, status, taxpayerTin);
    return {};
  } catch (error) {
    return { educationRecapture: error instanceof Error ? error.message : "Reconcile the actual education refund records." };
  }
}
