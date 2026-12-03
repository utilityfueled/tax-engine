/** Private complete-data PA-40. Spec: spec/state/pa-ordinary-w2-private-paper.yaml. */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { PDFButton, PDFCheckBox, PDFDocument, PDFName } from "pdf-lib";
import { calculatePAOrdinaryReturn } from "@/engine/state/pa-ordinary-return.js";
import { calculatePAReciprocalCompensation } from "@/engine/state/pa-reciprocity.js";
import type { TaxYearInput } from "@/models/inputs.js";
import { BankInterestCopyBSchema, bankStatementPayerCount, OrdinaryBankInterestSchema } from "@/models/ordinary-bank-interest.js";
import { isActualDate } from "@/utils/civil-date.js";
import { d, roundDollar } from "@/utils/decimal.js";
import { officialPaperTextWriter } from "./official-paper-text.js";
import { flattenForm } from "./flatten-form.js";
import { PA_40_FIELDS as fields, preparePA40OfficialWidget, selectPA40OfficialWidget } from "./mappings/2025/pa-40-fields.js";
import { removeTrustedTemplateLegacyFormData } from "./trusted-review-template-cleanup.js";
import { fillPAW2ReconciliationWorksheet, reconcilePAW2 } from "./pa-w2-rw-paper.js";
import { preparePACompensationStatement } from "./pa-compensation-statement-paper.js";
import { prepareReciprocalResidencyStatement } from "./reciprocal-residency-statement-paper.js";
import { shouldIncludePAScheduleAReferenceSummary } from "./mappings/2025/pa-schedule-a-inclusion.js";
import { fillPAScheduleAPaper, PA_NONRESIDENCY_PERIOD_INTEREST } from "./pa-schedule-a-paper.js";
import { fillPAScheduleCPaper } from "./pa-schedule-c-paper.js";
import { fillPAOrdinaryResidentCreditPaper, oneDelawareResidentCreditClaim, verifyFiledDelawarePITNON } from "./pa-resident-credit-paper.js";

const pa40TemplateSha256 = "fcd7648601f3ce5a7a258be49c54aa1c604e1c61c1fe9175351451ac6087d8b3";
const text = (value: string) => value.normalize("NFKC").trim().replace(/\s+/gu, " ").toUpperCase();
const sourceAmountPattern = /^\d+(?:\.\d{1,2})?$/u;
const phonePattern = /^(?:\d{10}|\(\d{3}\) ?\d{3}-\d{4}|\d{3}-\d{3}-\d{4})$/u;

export interface OrdinaryPennsylvaniaPaperIdentity {
  daytimeTelephone: string;
  suffix: string;
  paperIdentityConfirmed: boolean;
}

type PennsylvaniaPaperPayment = "none" | "mypath";

export interface PennsylvaniaPaperW2Original {
  firstNameAndInitial: string;
  lastName: string;
  suffix: string;
  employeeSsn: string;
  employerEin: string;
  employerStateId: string;
  wages: string;
  federalWithholding: string;
  stateWages: string;
  stateWithholding: string;
  /** Box 5 as printed ("0" when blank, for a FICA-exempt employee). */
  medicareWages?: string;
  /** 2 only when a reciprocal claim's original prints the home-state row first and the PA row second. */
  pennsylvaniaPrintedRow?: 2;
  /** A second Box 15-17 row printed on the original (for example a commuter's home-state row). */
  otherStateRows?: Array<{ state: string; employerStateId: string; wages: string; withheld: string }>;
  /** Box 18-20 rows printed on the original; they do not change PA-40 line 1a (PA-40 IN 2025 page 10). */
  localRows?: Array<{ wages: string; withheld: string; name: string }>;
}

const upper = (value: string) => value.trim().replace(/\s+/gu, " ").toUpperCase();

/**
 * The confirmed non-PA state rows and local rows must be exactly the rows printed on the original W-2 (adversarial review
 * items 2 and 3). The PA local EIT return reads the same local rows.
 */
function otherRowsMatch(original: PennsylvaniaPaperW2Original, stateRows: ReadonlyArray<{ state: string; employerStateIDStatus: string; employerStateID: string; wages: string; withheld: string }>,
  localRows: ReadonlyArray<{ localityNameStatus: string; localityName: string; wages: string; withheld: string }>) {
  const printedStates = original.otherStateRows ?? [], printedLocals = original.localRows ?? [];
  const amounts = (a: string, b: string) => sourceAmountPattern.test(a) && sourceAmountPattern.test(b) && d(a).eq(b);
  return stateRows.length === printedStates.length && stateRows.every((row, index) => {
    const printed = printedStates[index];
    return printed !== undefined && row.state === printed.state && amounts(printed.wages, row.wages) && amounts(printed.withheld, row.withheld)
      && (row.employerStateIDStatus === "reported" ? row.employerStateID === printed.employerStateId : printed.employerStateId === "");
  }) && localRows.length === printedLocals.length && localRows.every((row, index) => {
    const printed = printedLocals[index];
    return printed !== undefined && amounts(printed.wages, row.wages) && amounts(printed.withheld, row.withheld)
      && (row.localityNameStatus === "reported" ? upper(row.localityName) === upper(printed.name) : printed.name === "");
  });
}

/** One confirmed original W-2. A W-2 without a Pennsylvania row has no inspected PA original. */
export interface PennsylvaniaPaperW2Statement {
  original: PennsylvaniaPaperW2Original | null;
  wageStatement: Uint8Array;
  wageStatementSha256: string;
}

type PaperW2 = TaxYearInput["w2s"][number];
type PaperResidency = NonNullable<TaxYearInput["paResidencySources"]>;
const printedDate = (date: string) => `${date.slice(5, 7)}/${date.slice(8, 10)}/${date.slice(0, 4)}`;

/**
 * PA-40 IN 2025 page 42: a part-year resident reports income from all sources while a PA resident and
 * only PA-source income while not. A second W-2 with no PA row is admitted only when every payroll period
 * on it was for work outside Pennsylvania, worked and paid while domiciled outside Pennsylvania.
 */
function outOfStateW2Reason(residence: PaperResidency, index: number, state: string, twoW2s: boolean) {
  const { status, domicilePeriods } = residence.residency;
  const payroll = residence.wages.find(row => row.originalIndex === index)?.payroll ?? [];
  const home = payroll.map(period => domicilePeriods.find(row => row.state !== "PA" && row.from <= period.serviceFrom
    && period.serviceThrough <= row.through && row.from <= period.paidOn && period.paidOn <= row.through));
  const pa = domicilePeriods.find(row => row.state === "PA");
  // A full-year nonresident (PA-40 IN 2025 pages 6 and 42) reports only PA-source income, so a W-2 for work outside PA
  // with no PA services is listed at $0.00 (adversarial review item 4).
  const nonresident = status === "nonresident" && !pa;
  if ((status !== "part_year" && !nonresident) || !twoW2s || (!pa && !nonresident) || !payroll.length || home.some(row => !row)
    || payroll.some(period => !d(period.paServicesCompensation).isZero())) {
    throw new Error("An out-of-state W-2 is printed here only for work outside Pennsylvania while domiciled outside Pennsylvania, with no Pennsylvania services.");
  }
  const from = payroll.map(period => period.serviceFrom).sort()[0] ?? "", through = payroll.map(period => period.serviceThrough).sort().at(-1) ?? "";
  const domicile = home[0]?.state ?? state;
  if (!pa) return `NOT PA COMPENSATION: paid for work outside Pennsylvania from ${printedDate(from)} to ${printedDate(through)} while a nonresident domiciled in ${domicile}. A nonresident reports only PA-source income (PA-40 IN pages 6 and 42).`;
  const move = through < pa.from ? `before the ${printedDate(pa.from)} move into Pennsylvania` : `after the ${printedDate(pa.through)} end of Pennsylvania residence`;
  return `NOT PA COMPENSATION: paid for work outside Pennsylvania from ${printedDate(from)} to ${printedDate(through)} while domiciled in ${domicile}, ${move}. A part-year resident reports only PA-source income for the time not a PA resident (PA-40 IN page 42).`;
}

/** Stable order for printed W-2 lists: Pennsylvania rows first, then out-of-state rows, each in entry order. */
function paperOrder<T extends { state: string }>(rows: T[]): T[] {
  return [...rows.filter(row => row.state === "PA"), ...rows.filter(row => row.state !== "PA")];
}

// Official 2025 PA-40 residency ovals: R, N and P (PA-40 IN page 6).
const paperResidencyOvals = new Map<string, "1" | "2" | "3">([["resident", "1"], ["nonresident", "2"], ["part_year", "3"]]);

/** The P oval prints the Pennsylvania domicile period as MM/DD on the 2025 form. */
function paperResidency(residency: NonNullable<TaxYearInput["paResidencySources"]>["residency"]) {
  const status = residency.status;
  const oval = paperResidencyOvals.get(status);
  if (!oval) throw new Error("Confirm the actual Pennsylvania residency status.");
  if (status !== "part_year") return { status, oval };
  const periods = residency.domicilePeriods.filter(period => period.state === "PA");
  const [period] = periods;
  const printed = (date: string) => {
    if (!/^2025-\d{2}-\d{2}$/u.test(date) || !isActualDate(date)) throw new Error("Confirm the actual 2025 Pennsylvania residency dates.");
    return `${date.slice(5, 7)}/${date.slice(8, 10)}`;
  };
  if (periods.length !== 1 || !period || residency.domicilePeriods.length !== 2) throw new Error("Confirm the actual 2025 Pennsylvania residency dates.");
  return { status, oval, from: printed(period.from), through: printed(period.through) };
}

// PA-40 IN 2025 page 11, "Resident of a Reciprocal State Filing for a Refund": "You report zero taxable compensation on
// Line 1a, and the PA tax withheld on Line 13. You must submit a legible photocopy of your Form W-2, a copy of the resident
// income tax return that you filed with your resident state (without the supporting forms and schedules), and a statement
// explaining that you are a resident of a reciprocal state."
const reciprocalStateNames = new Map([["IN", "Indiana"], ["MD", "Maryland"], ["NJ", "New Jersey"], ["OH", "Ohio"], ["VA", "Virginia"], ["WV", "West Virginia"]]);
const reciprocalRefundOnly = "This Pennsylvania paper return prints a reciprocal-state resident's refund only for a full-year nonresident's single W-2 whose PA wages are all excluded reciprocal compensation and whose refund support is complete.";

/** The 2B claim: a full-year nonresident's single W-2, every payroll segment excluded for one reciprocal home state. */
function reciprocalRefundClaim(input: TaxYearInput) {
  const proof = input.paReciprocitySources, residence = input.paResidencySources;
  if (!proof) return undefined;
  const states = new Set(proof.segments.map(segment => segment.reciprocalState));
  const [state] = states;
  const [original] = proof.originals;
  if (!residence || residence.residency.status !== "nonresident" || input.w2s.length !== 1 || proof.originals.length !== 1
    || original?.originalIndex !== 0 || original.refundRequested !== true || states.size !== 1 || !state || !reciprocalStateNames.has(state)
    || proof.segments.some(segment => segment.originalIndex !== 0) || residence.residency.dec31PrincipalResidenceState !== state) {
    throw new Error(reciprocalRefundOnly);
  }
  const classified = calculatePAReciprocalCompensation(input, residence, proof);
  const [support] = classified.originals;
  if (classified.originals.length !== 1 || support?.refundSupportStatus !== "complete" || !support.actualPAWithheld.gt(0)) throw new Error(reciprocalRefundOnly);
  return { state, excluded: classified.totalExcludedPACompensation, withheld: support.actualPAWithheld };
}

/** Renders the same source-qualified account using the PA-40 IN whole-dollar method. */
export async function preparePennsylvaniaW2PaperPacket(args: {
  input: TaxYearInput;
  paper: OrdinaryPennsylvaniaPaperIdentity & { payment: PennsylvaniaPaperPayment };
  occupation: string;
  observedThrough: string;
  /** The first entered W-2's inspected PA original; null when that W-2 has only another state's row. */
  original: PennsylvaniaPaperW2Original | null;
  template: Uint8Array;
  wageStatement: Uint8Array;
  wageStatementSha256: string;
  /** Official PA-40 W-2 RW (09-25); required only when Box 5 exceeds Box 16. */
  w2rwTemplate?: Uint8Array;
  /** The second original W-2 of a two-employer return. */
  secondW2?: PennsylvaniaPaperW2Statement;
  /** Official PA-40 Schedule A (04-25); required only when Schedule A Lines 2-15 carry an amount. */
  scheduleATemplate?: Uint8Array;
  /** Official PA Schedule C (PA-40 C 03-26); required only for the business confirmed at the identified federal Schedule C step. */
  scheduleCTemplate?: Uint8Array;
  residentCreditPaper?: { filedDelawareReturn: Uint8Array; scheduleGLTemplate: Uint8Array };
}) {
  const { input, paper, occupation } = args;
  const template = Uint8Array.from(args.template);
  const statements = [{ original: args.original, wageStatement: args.wageStatement, wageStatementSha256: args.wageStatementSha256 },
    ...(args.secondW2 ? [args.secondW2] : [])].map(statement => ({ ...statement, wageStatement: Uint8Array.from(statement.wageStatement) }));
  if (bytesToHex(sha256(template)) !== pa40TemplateSha256) throw new Error("Unexpected final 2025 PA-40 template revision.");
  if (statements.some(statement => bytesToHex(sha256(statement.wageStatement)) !== statement.wageStatementSha256)) throw new Error("The confirmed Pennsylvania W-2 has changed.");
  const { taxpayer, paResidencySources: residence, paOrdinaryReturnFacts: facts, paOrdinaryReturnCompletionSources: completion } = input;
  const { primary, address } = taxpayer;
  const name = facts?.paperName;
  const reciprocal = reciprocalRefundClaim(input);
  const delawareClaim = oneDelawareResidentCreditClaim(input);
  if (taxpayer.taxYear !== 2025 || input.w2s.length !== statements.length || input.w2s.some(w2 => w2.taxYear !== 2025 || w2.accountHolder !== "primary")
    || taxpayer.filingStatus !== "single" || taxpayer.spouse || taxpayer.dependents.length || !facts || !completion || !residence
    || !paperResidencyOvals.has(residence.residency.status)
    || (residence.residency.status === "resident" && residence.residency.dec31PrincipalResidenceState !== "PA")
    || residence.wages.length !== input.w2s.length || residence.employeeSources
    || facts.filing.choice !== "S" || facts.filing.claimedAsDependentOnAnotherReturn !== false || facts.filing.aliveEntireYear !== true
    || facts.timing.returnKind !== "original" || facts.timing.kind !== "expected" || facts.timing.filingExtension !== "none" || facts.timing.paymentExtension !== "none"
    || facts.payments.rows.length || !["no_overpayment", "allocation"].includes(facts.disposition.kind) || !name || name.sourceFactsConfirmed !== true) {
    throw new Error("Complete the confirmed single 2025 Pennsylvania W-2 return to prepare these private papers.");
  }
  if (paper.paperIdentityConfirmed !== true || !phonePattern.test(paper.daytimeTelephone.trim())
    || !/^[A-Za-z0-9]{0,5}\.?$/u.test(paper.suffix.trim()) || !occupation.trim()) {
    throw new Error("Confirm your daytime telephone number, suffix and occupation for the Pennsylvania paper return.");
  }
  if (!isActualDate(args.observedThrough) || facts.timing.asOfDate !== args.observedThrough || facts.timing.date < args.observedThrough) {
    throw new Error("Confirm the current planned filing date and the actual observation date before printing the Pennsylvania return.");
  }
  const suffix = text(paper.suffix).replace(/\.$/u, "");
  if (name.sourceTaxYear !== 2025 || !name.sourceReference.trim() || !name.firstName.trim() || !/^[A-Z]?$/u.test(text(name.middleInitial))
    || text([name.firstName, name.middleInitial].filter(Boolean).join(" ")) !== text(primary.firstName)
    || text(name.lastName) !== text(primary.lastName) || primary.ssn.replaceAll("-", "") !== name.ssn.replaceAll("-", "")) {
    throw new Error("The original W-2 employee and employer must match the confirmed Pennsylvania paper identity.");
  }
  let w2rw: { lines: ReturnType<typeof reconcilePAW2>; original: PennsylvaniaPaperW2Original } | undefined;
  const statementRows = input.w2s.map((w2: PaperW2, index) => {
    const { original } = statements[index] ?? { original: null };
    const stateSources = w2.stateLocalSources;
    const rows = stateSources?.stateRows ?? [];
    const paRows = rows.filter(stateRow => stateRow.state === "PA");
    const row = paRows[0] ?? (rows.length === 1 ? rows[0] : undefined);
    if (!stateSources || !row || paRows.length > 1 || rows.length > 2 || (row.state !== "PA" && stateSources.localRows.length)) {
      throw new Error("The printed W-2 state wages and withholding must match the confirmed Pennsylvania row exactly.");
    }
    // 2B (PA-40 IN 2025 page 11): the other printed row is the claim's home state, in the confirmed printed order;
    // its amounts are matched with every other printed row below.
    if (reciprocal && (rows.length !== 2 || rows.find(stateRow => stateRow.state !== "PA")?.state !== reciprocal.state
      || (original?.pennsylvaniaPrintedRow ?? 1) !== row.printedRow)) {
      throw new Error("The printed W-2 reciprocal home-state row must match the confirmed state rows exactly.");
    }
    if (row.state !== "PA" && !delawareClaim) {
      // The second original carries no PA row to inspect; its identity and Boxes 1 and 2 were matched at the federal Copy B step.
      if (original) throw new Error("The printed W-2 state wages and withholding must match the confirmed Pennsylvania row exactly.");
      return { w2, state: row.state, paWages: d(0), paWithheld: d(0), amount: d(w2.wages), withheld: d(0),
        excludedReason: outOfStateW2Reason(residence, index, row.state, statements.length > 1) };
    }
    if (!original || text(original.firstNameAndInitial) !== text(primary.firstName)
      || text(original.lastName) !== text(primary.lastName) || text(original.suffix).replace(/\.$/u, "") !== suffix
      || !/^\d{9}$/u.test(original.employeeSsn) || original.employeeSsn !== primary.ssn.replaceAll("-", "")
      || original.employeeSsn !== name.ssn.replaceAll("-", "") || original.employerEin !== w2.employer.ein.replaceAll("-", "")) {
      throw new Error("The original W-2 employee and employer must match the confirmed Pennsylvania paper identity.");
    }
    // PA-40 W-2 RW instructions (09-25): the worksheet is required when Box 5 exceeds Box 16 and the
    // W-2 itself cannot reconcile the difference. Box 1 below Box 16 is explained by Box 12 deferrals.
    // Box 5 below Box 16 (for example a FICA-exempt employee) needs nothing more: line 1a uses Box 16 (PA-40 IN 2025 page 10).
    const box5 = d(w2.medicareWages), box16 = d(row.wages);
    if (delawareClaim) {
      if (!args.w2rwTemplate || !box5.eq(box16) || !box5.eq(w2.wages) || !d(row.withheld).gt(0)) {
        throw new Error("Use the complete Delaware W-2 and the official Pennsylvania W-2 Reconciliation Worksheet.");
      }
      w2rw = { lines: reconcilePAW2(w2, d(0)), original };
    } else if (box5.gt(box16)) {
      const status = residence.residency.status;
      // Out-of-state services while domiciled outside Pennsylvania are not PA compensation (PA-40 IN page 42).
      const periods = residence.residency.domicilePeriods;
      const outside = (residence.wages.find(wageRow => wageRow.originalIndex === index)?.payroll ?? []).reduce((sum, period) => {
        const domicile = periods.find(period2 => period2.from <= period.serviceFrom && period.serviceThrough <= period2.through);
        return domicile && domicile.state !== "PA" ? sum.plus(period.outsidePAServicesCompensation) : sum;
      }, d(0));
      if (status !== "part_year" || !args.w2rwTemplate || statements.length !== 1) {
        throw new Error("This W-2's Medicare wages exceed its Pennsylvania wages. The W-2 Reconciliation Worksheet is prepared here only for a part-year resident's single W-2 with out-of-state wages before or after the move.");
      }
      w2rw = { lines: reconcilePAW2(w2, outside), original };
    }
    if (row.employerStateIDStatus !== "reported" || row.employerStateID !== original.employerStateId
      || ![original.wages, original.federalWithholding, original.stateWages, original.stateWithholding].every(value => sourceAmountPattern.test(value))
      || !d(original.wages).eq(w2.wages) || !d(original.medicareWages ?? original.stateWages).eq(w2.medicareWages)
      || !d(original.stateWages).eq(box16) || !d(original.federalWithholding).eq(w2.federalWithheld)
      || !d(original.stateWages).eq(row.wages) || !d(original.stateWithholding).eq(row.withheld)
      || !otherRowsMatch(original, rows.filter(stateRow => stateRow !== row), stateSources.localRows)) {
      throw new Error("The printed W-2 state wages and withholding must match the confirmed Pennsylvania row exactly.");
    }
    return { w2, state: row.state, paWages: d(original.stateWages), paWithheld: delawareClaim ? d(0) : d(original.stateWithholding),
      amount: d(original.stateWages), withheld: d(original.stateWithholding), excludedReason: undefined };
  });
  const result = calculatePAOrdinaryReturn(input, facts, completion);
  const pa = result.pa40;
  const pensions = input.form1099R ?? [];
  if (pensions.length && (residence.residency.status !== "resident" || pensions.length !== 1 ||
      pensions[0].distributionCode !== "7" || pensions[0].iraSepSimple !== false ||
      !residence.retirementSources || !d(pensions[0].stateWithheld ?? "0").isZero() || !d(pensions[0].stateTaxWithheld ?? "0").isZero())) {
    throw new Error("This PA-40 requires one eligible employer pension with no state withholding for a full-year resident.");
  }
  if (result.residencyStatus !== residence.residency.status) {
    throw new Error("The calculated Pennsylvania residency differs from the confirmed residency records.");
  }
  if (!delawareClaim && !statementRows.some(row => row.state === "PA")) throw new Error("Use the complete printed W-2 with its single Pennsylvania wages and withholding row.");
  // PA-40 IN page 4: whole dollars. Line 1a and Line 13 round the summed W-2 amounts once.
  const wages = statementRows.reduce((sum, row) => sum.plus(row.paWages), d(0));
  const withholding = statementRows.reduce((sum, row) => sum.plus(row.paWithheld), d(0));
  const delawareCredit = delawareClaim ? result.residentCreditSources?.perState[0] : undefined;
  const residentCredit = delawareCredit?.credit ?? d(0);
  let filedDelawareReturn: Uint8Array | undefined;
  if (delawareClaim) {
    if (result.residentCreditSources?.perState.length !== 1 || !delawareCredit || delawareCredit.state !== "DE"
      || !residentCredit.gt(0) || !pa.residentCredit.eq(residentCredit) || !delawareCredit.taxAdjustment.isZero()
      || !delawareCredit.eligibleCompensation.eq(wages) || !delawareCredit.reportedEligibleCompensation.eq(roundDollar(wages))
      || !d(delawareClaim.filedReturn.reportedTaxableCompensation).eq(wages) || !args.residentCreditPaper) {
      throw new Error("Complete the one Delaware compensation-only resident credit and its actual filed 2025 Delaware return.");
    }
    const [payment] = delawareClaim.payments;
    const reportedWithholding = statementRows[0].withheld;
    if (delawareClaim.payments.length !== 1 || payment?.kind !== "withholding" || delawareClaim.refunds.length
      || !reportedWithholding.eq(payment.amountAppliedToTax)
      || !reportedWithholding.eq(delawareCredit.actualNetPayments) || !reportedWithholding.eq(delawareCredit.taxLiabilityAfterCredits)
      || !d(delawareClaim.account.unpaidTaxReported).isZero() || !d(delawareClaim.account.overpaymentOutstandingReported).isZero()) {
      throw new Error("The filed Delaware copy requires a reconciled account settled entirely by its original W-2 withholding.");
    }
    filedDelawareReturn = await verifyFiledDelawarePITNON(args.residentCreditPaper.filedDelawareReturn, {
      taxpayer: name, compensation: wages.toFixed(), preCreditTax: delawareClaim.filedReturn.taxBeforeNonpaymentCredits,
      taxAfterCredits: delawareClaim.filedReturn.taxAfterNonpaymentCredits, withholding: reportedWithholding.toFixed(),
      filedOn: delawareClaim.filedReturn.filedOn, nonpaymentCredits: delawareClaim.filedReturn.nonpaymentCredits,
    });
  }
  // PA-40 line 2 uses Schedule A line 16 even when Schedule A need not be attached.
  // Schedule A (PA-40 A 04-25) page 1: no amounts on Lines 2 through 15 means no Schedule A; there is no dollar threshold.
  const scheduleA = result.scheduleA;
  const scheduleARequired = shouldIncludePAScheduleAReferenceSummary(scheduleA, residence.residency.status);
  const banks = input.form1099Int;
  if (banks.some(bank => d(bank.federalWithheld).gt(0))) {
    const bank = BankInterestCopyBSchema.safeParse(Object.fromEntries(Object.entries(banks[0]).filter(([, value]) => value !== undefined)));
    if (banks.length !== 1 || statements.length !== 1 || residence.residency.status !== "resident" || !bank.success ||
        scheduleARequired || !roundDollar(d(bank.data.interestIncome)).eq(scheduleA.line1)) {
      throw new Error("This Pennsylvania paper return supports federal Box 4 withholding for one full-year resident, one W-2 and one ordinary savings statement.");
    }
  }
  if (banks.length > 2) throw new Error("This Pennsylvania paper return supports at most two original bank statements.");
  if (banks.length === 1 && statements.length === 2) {
    const bank = OrdinaryBankInterestSchema.safeParse(Object.fromEntries(Object.entries(banks[0]).filter(([, value]) => value !== undefined)));
    if (!bank.success || (residence.residency.status !== "part_year" && scheduleARequired) ||
        (residence.residency.status === "nonresident" && !pa.interest.isZero()) ||
        !roundDollar(d(bank.data.interestIncome)).eq(scheduleA.line1)) {
      throw new Error("Match both W-2s and the dated Box 1 interest from one domestic bank to the Pennsylvania residency records.");
    }
  }
  if (banks.length === 2) {
    const box1Total = banks.reduce((sum, bank) => sum.plus(bank.interestIncome), d(0));
    const [first, second] = banks.map(bank => OrdinaryBankInterestSchema.safeParse(
      Object.fromEntries(Object.entries(bank).filter(([, value]) => value !== undefined)),
    ));
    if (residence.residency.status !== "resident" || input.w2s.length !== 1 || !first.success || !second.success ||
        !bankStatementPayerCount(first.data, second.data) || scheduleARequired ||
        !roundDollar(box1Total).eq(pa.interest)) {
      throw new Error("This Pennsylvania paper return requires a full-year resident with one W-2 and two separately identified Box 1 statements.");
    }
  }
  if (banks.length === 0 ? pa.interest.gt(0) : !pa.interest.eq(scheduleA.line16)) {
    throw new Error("Reconcile taxable interest from the original statements with PA Schedule A line 16.");
  }
  // Line 7 (PA-40 A IN p.4): the one statement's U.S. Treasury interest (Box 3), admitted by the PA engine for a full-year
  // 2025 resident only. Any other Line 7 amount (for example OID from U.S. obligations) has no printed source here.
  const statementTreasuryInterest = roundDollar(d(input.form1099Int[0]?.usSavingsBondInterest || "0"));
  if (scheduleARequired && ([scheduleA.line2, scheduleA.line3, scheduleA.line5, scheduleA.line6, scheduleA.line11, scheduleA.line12,
    scheduleA.line13, scheduleA.line14, scheduleA.line15].some(value => !value.isZero()) || !scheduleA.line7.eq(statementTreasuryInterest)
    || scheduleA.additionAdjustments.length
    || scheduleA.reductionAdjustments.some(row => row.description.toUpperCase() !== PA_NONRESIDENCY_PERIOD_INTEREST))) {
    throw new Error("This PA Schedule A adjustment is not printed here. Only U.S. Treasury interest from the one statement (Line 7) and interest earned while a nonresident (Line 8) are supported.");
  }
  if (scheduleARequired && !args.scheduleATemplate) throw new Error("This return requires PA Schedule A. Provide the official 2025 PA Schedule A to prepare these papers.");
  // PA-40 Line 4 is PA Schedule C Line 39 (PA-40 C page 1). Printed for a full-year resident's one profitable cash service
  // business whose only expense is supplies (the federal identified Schedule C step's scope); anything else is held.
  const scheduleC = result.scheduleC;
  const business = input.scheduleC;
  if (scheduleC || business || input.form1099Nec.length || residence.businesses?.length) {
    if (!scheduleC || !business || input.form1099Nec.length !== 1 || residence.businesses?.length !== 1 || residence.residency.status !== "resident"
      || !scheduleC.line39.gt(0) || !pa.netBusinessIncome.eq(scheduleC.line39)
      || business.businessCode !== "541430" || !business.principalBusinessActivity?.trim() || business.businessName || business.ein) {
      throw new Error("This Pennsylvania paper return prints PA Schedule C only for a full-year resident's one profitable business confirmed with the federal Schedule C.");
    }
    if (!args.scheduleCTemplate) throw new Error("This return requires PA Schedule C. Provide the official PA Schedule C to prepare these papers.");
  }
  // 2B: Line 1a is zero and every PA wage on the original is excluded reciprocal compensation (PA-40 IN page 11).
  const reportedWages = reciprocal ? d(0) : roundDollar(wages);
  const businessIncome = scheduleC ? pa.netBusinessIncome : d(0);
  if (!wages.gt(0) || (reciprocal && (!reciprocal.excluded.eq(wages) || !reciprocal.withheld.eq(withholding) || result.reciprocalOhioRefund))
    || ![pa.compensation, pa.netCompensation].every(value => value.eq(reportedWages))
    || ![pa.totalPATaxableIncome, pa.adjustedPATaxableIncome].every(value => value.eq(reportedWages.plus(pa.interest).plus(businessIncome)))
    || !pa.stateWithholding.eq(roundDollar(withholding)) || !pa.totalPaymentsAndCredits.eq(pa.stateWithholding.plus(residentCredit))
    || [pa.dividends, pa.netBusinessIncome.minus(businessIncome), pa.netGainOrLoss, pa.netRentalIncome, pa.estateTrustIncome, pa.gamblingIncome,
      pa.unreimbursedExpenses, pa.otherDeductions, pa.useTax, pa.totalCredits.minus(residentCredit), pa.refundableCredits, pa.totalEstimatedPaymentsAndCredits,
      result.wptcProcessing.credit].some(value => !value.isZero())
    || result.scheduleD || result.scheduleE || result.scheduleDC || (result.residentCreditSources && !delawareCredit) || result.rev1630.penaltyRequired) {
    throw new Error("This Pennsylvania paper return requires a separate schedule, payment or refund decision.");
  }
  const late = facts.timing.date > "2026-04-15" && !(reciprocal && result.voluntaryReciprocalRefund);
  const due = pa.taxDue, overpayment = pa.netOverpayment;
  const refundAfterPenalty = late && overpayment.gt(0) && pa.totalAmountDue.isZero();
  if (late ? !due.isZero() || result.penaltyCode !== "L" || !pa.penaltiesAndInterest.eq(5)
    || !(refundAfterPenalty || (overpayment.isZero() && pa.totalAmountDue.eq(5)))
    : !pa.penaltiesAndInterest.isZero() || !pa.totalAmountDue.eq(due)) {
    throw new Error("This Pennsylvania paper return needs a separate penalty calculation.");
  }
  // PA-40 IN page 24: no payment is required for $1.00 or less, and no refund of $1.00 or less is issued.
  const refund = result.refundDisposition.refund, credit = result.refundDisposition.nextYearCredit;
  if (overpayment.gt(0) && (facts.disposition.kind !== "allocation" || result.refundDisposition.donations.length)) {
    throw new Error("Allocate the whole overpayment to a refund or a 2026 estimated credit. Donations on Lines 32 to 36 are not printed here.");
  }
  if (overpayment.isZero() && facts.disposition.kind !== "no_overpayment") throw new Error("This return has no overpayment to allocate.");
  if (refund.gt(0) && refund.lte(1)) {
    throw new Error("The department does not issue refunds of $1.00 or less. Apply this overpayment as a 2026 estimated credit instead.");
  }
  if (paper.payment !== (pa.totalAmountDue.gt(1) ? "mypath" : "none")) {
    throw new Error("Confirm the separate myPATH payment for a late return or a balance due, or confirm no payment due.");
  }
  const district = residence.residency;
  // PA-40 IN page 6: anyone not living in Pennsylvania on December 31 enters 99999.
  const outsideOnDecember31 = district.dec31PrincipalResidenceState !== "PA";
  if (outsideOnDecember31 ? district.schoolDistrictCode !== "99999"
    : !/^\d{5}$/u.test(district.schoolDistrictCode) || district.schoolDistrictCode === "99999" || !district.schoolDistrictName.trim()) {
    throw new Error("Confirm the actual December 31 Pennsylvania school district before preparing the form.");
  }
  const residency = paperResidency(district);

  const doc = await PDFDocument.load(template);
  removeTrustedTemplateLegacyFormData(doc);
  const form = doc.getForm();
  const write = await officialPaperTextWriter(doc);
  // Flatten only printable appearances. The state's screen-only buttons include
  // red guidance that would otherwise cover the taxpayer's signature line.
  for (const field of form.getFields()) {
    const screenOnlyButton = field instanceof PDFButton && field.acroField.getWidgets().every(widget => (widget.getFlags() & 4) === 0);
    // The original paper already contains empty ovals. Regenerating unused
    // checkbox appearances paints extra rectangles around those ovals.
    if (screenOnlyButton) form.removeField(field);
    else if (field instanceof PDFCheckBox) preparePA40OfficialWidget(form, field.getName());
  }
  for (const [field, value] of Object.entries({
    [fields.primaryFirstName]: text(name.firstName), [fields.primaryMiddleInitial]: text(name.middleInitial),
    [fields.primaryLastName]: text(name.lastName), [fields.primarySuffix]: suffix, [fields.primarySSN]: primary.ssn.replaceAll("-", ""),
    [fields.addressLine1]: text(address.apt?.trim() || address.street), [fields.addressLine2]: address.apt?.trim() ? text(address.street) : "",
    [fields.city]: text(address.city), [fields.state]: address.state, [fields.zip]: address.zip,
    [fields.phone]: paper.daytimeTelephone.replace(/\D/gu, ""), [fields.yourOccupation]: text(occupation),
    [fields.schoolCode]: district.schoolDistrictCode, [fields.schoolDistrictName]: outsideOnDecember31 ? "" : text(district.schoolDistrictName),
    [fields.partYearFrom]: residency.from ?? "", [fields.partYearTo]: residency.through ?? "",
    [fields.page2Names]: `${text(name.lastName)}, ${text(primary.firstName)}${suffix ? ` ${suffix}` : ""}`,
  })) if (value) write(field, value);
  selectPA40OfficialWidget(form, fields.residencyStatus, residency.oval);
  selectPA40OfficialWidget(form, fields.filingStatus, "1");
  const lines: Record<string, string> = {};
  function writeLine(number: string, field: string, value: string) {
    write(field, value);
    lines[number] = value;
  }
  writeLine("1a", fields.line1a, pa.compensation.toFixed(0));
  writeLine("1c", fields.line1c, pa.netCompensation.toFixed(0));
  if (pa.interest.gt(0)) writeLine("2", fields.line2, pa.interest.toFixed(0));
  if (scheduleC) writeLine("4", fields.line4, businessIncome.toFixed(0));
  writeLine("9", fields.line9, pa.totalPATaxableIncome.toFixed(0));
  writeLine("11", fields.line11, pa.adjustedPATaxableIncome.toFixed(0));
  writeLine("12", fields.line12, pa.taxLiability.toFixed(0));
  writeLine("13", fields.line13, pa.stateWithholding.toFixed(0));
  if (delawareCredit) writeLine("22", fields.line22, residentCredit.toFixed(0));
  writeLine("24", fields.line24, pa.totalPaymentsAndCredits.toFixed(0));
  writeLine("25", fields.line25, pa.useTax.toFixed(0));
  if (due.gt(0)) writeLine("26", fields.line26, due.toFixed(0));
  writeLine("28", fields.line28, pa.totalAmountDue.toFixed(0));
  if (late) {
    writeLine("27", fields.line27, pa.penaltiesAndInterest.toFixed(0));
    writeLine("27-code", fields.line27Code, "L");
  }
  if ((!late && due.isZero()) || refundAfterPenalty) {
    writeLine("29", fields.line29, overpayment.toFixed(0));
    if (refund.gt(0)) writeLine("30", fields.line30, refund.toFixed(0));
    if (credit.gt(0)) writeLine("31", fields.line31, credit.toFixed(0));
  }
  await flattenForm(form, { requireCurrentAppearances: true });
  // Copy the two physical pages into a fresh static document to leave the form's UI behind.
  // Removing shared pushbutton widgets can leave dangling annotation references.
  // All printable form data is now page content on this fixed, two-page blank.
  for (const page of doc.getPages()) page.node.delete(PDFName.of("Annots"));
  const print = await PDFDocument.create();
  for (const page of await print.copyPages(doc, [0, 1])) print.addPage(page);
  let scheduleALines: string[] | undefined;
  if (scheduleARequired && args.scheduleATemplate) {
    const filled = await fillPAScheduleAPaper({ template: Uint8Array.from(args.scheduleATemplate), schedule: scheduleA,
      name: `${text(name.lastName)}, ${text(primary.firstName)}${suffix ? ` ${suffix}` : ""}`, ssn: primary.ssn.replaceAll("-", "") });
    if (filled.lines[15] !== pa.interest.toFixed(0)) throw new Error("PA Schedule A Line 16 must equal PA-40 Line 2.");
    const [page] = await print.copyPages(filled.doc, [0]);
    print.addPage(page);
    scheduleALines = filled.lines;
  }
  let scheduleCLines: Record<string, string> | undefined;
  if (scheduleC && business && args.scheduleCTemplate) {
    const filled = await fillPAScheduleCPaper({ template: Uint8Array.from(args.scheduleCTemplate), schedule: scheduleC,
      name: `${text(name.lastName)}, ${text(primary.firstName)}${suffix ? ` ${suffix}` : ""}`, ssn: primary.ssn.replaceAll("-", ""),
      // The federal step confirmed the business is run from the home address with no trade name or EIN; NAICS 541430 is a service.
      business: { activity: text(business.principalBusinessActivity ?? ""), product: "SERVICES", street: text(address.street),
        cityStateZip: text(`${address.city}, ${address.state} ${address.zip}`), naics: business.businessCode ?? "" } });
    if (filled.lines["39"] !== lines["4"]) throw new Error("PA Schedule C Line 39 must equal PA-40 Line 4.");
    const [page] = await print.copyPages(filled.doc, [0]);
    print.addPage(page);
    scheduleCLines = filled.lines;
  }
  if (w2rw && args.w2rwTemplate) {
    const worksheet = await fillPAW2ReconciliationWorksheet({ template: Uint8Array.from(args.w2rwTemplate),
      name: `${text(primary.firstName)} ${text(primary.lastName)}`, ssn: w2rw.original.employeeSsn, ein: w2rw.original.employerEin, lines: w2rw.lines });
    const [page] = await print.copyPages(worksheet, [0]);
    print.addPage(page);
  }
  if (delawareCredit && args.residentCreditPaper) {
    const gl = await fillPAOrdinaryResidentCreditPaper({
      template: Uint8Array.from(args.residentCreditPaper.scheduleGLTemplate),
      name: text(`${name.firstName} ${name.middleInitial} ${name.lastName} ${suffix}`),
      ssn: primary.ssn.replaceAll("-", ""), employer: text(statementRows[0].w2.employer.name),
      compensation: reportedWages.toFixed(0), source: delawareCredit,
    });
    for (const page of await print.copyPages(gl, [0])) print.addPage(page);
  }
  let compensationStatement: { rows: Array<{ payor: string; includedOnLine1a: string }>; total: string; line1a: string } | undefined;
  if (statementRows.length > 1) {
    // PA-40 IN page 10: multiple W-2s need a statement of payors and amounts with the Line 1a total.
    // The statement and the attached originals list W-2s with PA compensation first, so entry order never changes the papers.
    const rows = paperOrder(statementRows).map(row => ({ payor: text(row.w2.employer.name), ein: row.w2.employer.ein.replaceAll("-", ""), amount: row.amount,
      withheld: row.withheld, state: row.state, includedOnLine1a: row.paWages, ...(row.excludedReason ? { excludedReason: row.excludedReason } : {}) }));
    const statement = await preparePACompensationStatement({ name: `${text(name.lastName)}, ${text(primary.firstName)}${suffix ? ` ${suffix}` : ""}`,
      ssn: primary.ssn.replaceAll("-", ""), rows, total: wages, line1a: pa.compensation });
    const [page] = await print.copyPages(statement, [0]);
    print.addPage(page);
    compensationStatement = { rows: rows.map(row => ({ payor: row.payor, includedOnLine1a: row.includedOnLine1a.toFixed(2) })),
      total: wages.toFixed(2), line1a: pa.compensation.toFixed(0) };
  }
  if (reciprocal) {
    // PA-40 IN 2025 page 11: "a statement explaining that you are a resident of a reciprocal state", from confirmed facts only.
    const [w2] = input.w2s;
    if (!w2) throw new Error(reciprocalRefundOnly);
    const statement = await prepareReciprocalResidencyStatement({ name: `${text(name.lastName)}, ${text(primary.firstName)}${suffix ? ` ${suffix}` : ""}`,
      ssn: primary.ssn.replaceAll("-", ""), address: text(`${[address.street, address.apt?.trim()].filter(Boolean).join(" ")}, ${address.city}, ${address.state} ${address.zip}`),
      homeStateName: reciprocalStateNames.get(reciprocal.state) ?? reciprocal.state, homeState: reciprocal.state, domicilePeriods: residence.residency.domicilePeriods,
      employer: { name: text(w2.employer.name), ein: w2.employer.ein.replaceAll("-", "") }, paWithheld: reciprocal.withheld, line13: d(lines["13"] ?? "0") });
    const [page] = await print.copyPages(statement, [0]);
    print.addPage(page);
  }
  const wageStatements = paperOrder(statementRows.map((row, index) => ({ ...row, statement: statements[index] })))
    .flatMap(row => row.statement ? [row.statement.wageStatement] : []);
  return { pa40: await print.save(), wageStatement: wageStatements[0] ?? args.wageStatement, wageStatements, lines, residency, taxpayerSignatureRequired: true as const,
    w2rw: w2rw && Object.fromEntries(Object.entries({ startA: w2rw.lines.startA, startC: w2rw.lines.startC, additions: w2rw.lines.additions,
      outsidePA: w2rw.lines.outsidePA, finishA: w2rw.lines.finishA, finishB: w2rw.lines.finishB, finishC: w2rw.lines.finishC }).map(([key, value]) => [key, value.toFixed(0)])),
    compensationStatement, scheduleA: scheduleALines, scheduleC: scheduleCLines, filedDelawareReturn,
    pensionPhotocopies: pensions.map(pension => pension.payer),
    necPhotocopies: input.form1099Nec.map(nec => ({ payer: text(nec.payer), amount: d(nec.nonemployeeCompensation).toFixed(2) })), payment: { kind: paper.payment, amountDue: pa.totalAmountDue.toFixed(0) },
    ...(reciprocal ? { reciprocalRefund: reciprocalRefundAttachments(reciprocal.state) } : {}) };
}

/** PA-40 IN 2025 page 11: the W-2 photocopy and the residency statement are in this packet; the filed home-state return is the taxpayer's own. */
function reciprocalRefundAttachments(state: string) {
  const home = reciprocalStateNames.get(state) ?? state;
  return { state, source: "PA-40 IN 2025 page 11, Resident of a Reciprocal State Filing for a Refund", attachments: [
    { document: "Legible photocopy of Form W-2", provided: true },
    { document: `Copy of the 2025 ${home} resident income tax return you filed, without its supporting forms and schedules`, provided: false },
    { document: `Statement explaining that you are a resident of ${home}, a reciprocal state`, provided: true },
  ] };
}
