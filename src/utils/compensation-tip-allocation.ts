import Decimal from "decimal.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { Form1099Nec, Schedule1AInput, W2 } from "../models/inputs.js";
import { sumSourceMoney, sumSourceMoneyValues } from "./sum-source-money.js";
import { hasMixedTippedOccupationCodes, hasOnlyNonqualifyingTippedOccupationCode, isQualifiedTippedOccupationCode } from "./tipped-occupation-code.js";

type Report = { sourceId: string; originalCommitment?: string; reportedTips?: Decimal; codes: readonly string[] | undefined };
type Allocations = NonNullable<Schedule1AInput["employeeTips"][number]["mixedW2TipAllocations"]>;
export type MixedTipAllocation = Omit<Allocations[number], "sourceId">;

function normalizeMoney(value?: string): string | undefined {
  const text = value?.trim().replaceAll(",", "");
  return text && /^-?\d+(?:\.\d+)?$/.test(text) ? new Decimal(text).toFixed() : text || undefined;
}

function originalCommitment(data: unknown[]): string {
  return bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(data))));
}

export function w2TipOriginalCommitment(source: Pick<W2, "taxYear" | "accountHolder" | "employer" | "wages" | "federalWithheld" |
  "socialSecurityWages" | "socialSecurityTips" | "socialSecurityWithheld" | "medicareWages" | "medicareWithheld" |
  "allocatedTips" | "box12CodeTP" | "box12CodeTT" | "treasuryTippedOccupationCodes" | "stateLocalSources">): string {
  return originalCommitment(["mixed-w2-tip-v1", source.taxYear, source.accountHolder,
    source.employer.name.trim().replace(/\s+/g, " ").toLowerCase(), source.employer.ein.trim().replaceAll("-", ""),
    ...[source.wages, source.federalWithheld, source.socialSecurityWages, source.socialSecurityTips, source.allocatedTips,
      source.box12CodeTP, source.box12CodeTT].map(normalizeMoney),
    ...[source.socialSecurityWithheld, source.medicareWages, source.medicareWithheld].map(value => normalizeMoney(value) ?? "0"),
    source.treasuryTippedOccupationCodes?.slice().sort(), source.stateLocalSources?.sourceReference.trim() || undefined]);
}

export function necTipOriginalCommitment(source: Omit<Form1099Nec, "nonemployeeCompensation" | "federalWithheld" | "stateWithheld"> & {
  nonemployeeCompensation?: string; federalWithheld?: string; stateWithheld?: string;
}): string {
  return originalCommitment(["mixed-nec-tip-v1", source.taxYear, source.accountHolder,
    source.payer.trim().replace(/\s+/g, " ").toLowerCase(), source.payerTin?.trim().replaceAll("-", "") || undefined,
    ...[source.nonemployeeCompensation, source.cashTips, source.qualifiedOvertimeCompensation, source.stateIncome].map(normalizeMoney),
    ...[source.federalWithheld, source.stateWithheld].map(value => normalizeMoney(value) ?? "0"),
    source.treasuryTippedOccupationCodes?.slice().sort(), source.state?.trim().toUpperCase() || undefined]);
}

function reconcileMixedTipAllocation(row: MixedTipAllocation, reportedTips: Decimal, commitment: string | undefined, form: string, box: string): Decimal {
  if (!row.originalCommitment || row.originalCommitment !== commitment) {
    throw new Error(`The mixed ${form} original changed. Remove its saved allocation and enter the supporting records for the current ${form}.`);
  }
  const qualifying = new Decimal(row.qualifiedTips);
  const nonqualifying = new Decimal(row.nonqualifyingTips);
  if (!row.sourceReference.trim() || !qualifying.isFinite() || qualifying.lt(0) || qualifying.decimalPlaces() > 2
      || !nonqualifying.isFinite() || nonqualifying.lte(0) || nonqualifying.decimalPlaces() > 2
      || !sumSourceMoney(qualifying, nonqualifying).eq(reportedTips)) {
    throw new Error(`Reconcile the actual mixed ${form} tip records to ${box} in dollars and cents with positive nonqualifying tips.`);
  }
  return qualifying;
}

export function supported2026NecTips(codes: readonly string[] | undefined, reportedTips: Decimal, commitment: string | undefined, allocation: MixedTipAllocation | undefined, claim: Decimal): Decimal {
  if (!hasMixedTippedOccupationCodes(codes)) {
    if (allocation) throw new Error("Use a mixed Form 1099-NEC tip allocation only for its original mixed report.");
    return hasOnlyNonqualifyingTippedOccupationCode(codes) ? new Decimal(0) : reportedTips;
  }
  const supported = allocation
    ? reconcileMixedTipAllocation(allocation, reportedTips, commitment, "Form 1099-NEC", "Box 1b")
    : new Decimal(0);
  if (claim.gt(supported)) throw new Error("Mixed Form 1099-NEC tip claims cannot exceed the separately documented qualifying tips.");
  return supported;
}

/** Bound an employer claim by the portions supported by its actual 2026 W-2 records. */
export function supported2026W2Tips(reports: Report[], allocations: Allocations, claim: Decimal): Decimal {
  const mixed = new Map(reports.filter(report => hasMixedTippedOccupationCodes(report.codes)).map(report => [report.sourceId, report]));
  const included = reports.flatMap(report => report.reportedTips && report.codes?.length && report.codes.every(isQualifiedTippedOccupationCode)
    ? [report.reportedTips] : []);
  const used = new Set<string>();
  for (const row of allocations) {
    const original = mixed.get(row.sourceId);
    if (!original?.reportedTips || used.has(row.sourceId)) throw new Error("Use one tip allocation for each linked mixed W-2 original with a known TP amount.");
    used.add(row.sourceId);
    included.push(reconcileMixedTipAllocation(row, original.reportedTips, original.originalCommitment, "W-2", "Box 12 code TP"));
  }
  const supported = sumSourceMoneyValues(included);
  if (mixed.size && claim.gt(supported)) throw new Error("Mixed W-2 tip claims cannot exceed the separately documented qualifying tips.");
  return supported;
}

export function requires2026Form4137TipOverlap(codes: readonly string[] | undefined, reportedTips: string | undefined): boolean {
  return !reportedTips?.trim() || !codes?.length || !codes.every(isQualifiedTippedOccupationCode);
}

/** Column (c) includes the same reported receipts as column (d). */
export function assert2026Form4137TipOverlap(reports: Report[], supportedReported: Decimal, received: Decimal, reported: Decimal, claim: Decimal): void {
  const boxTP = sumSourceMoneyValues(reports.flatMap(report => report.reportedTips ? [report.reportedTips] : []));
  const unreported = sumSourceMoney(received, Decimal.max(reported, boxTP).negated());
  if (claim.lte(unreported)) return;
  if (!reported.eq(boxTP)) throw new Error("Form 4137 column 1(d) must reconcile to the original W-2 Box 12 code TP before claiming overlapping tips.");
  if (claim.gt(sumSourceMoney(supportedReported, unreported))) {
    throw new Error("Form 4137 claims must exclude nonqualifying or uncertain tips already reported to the employer.");
  }
}
