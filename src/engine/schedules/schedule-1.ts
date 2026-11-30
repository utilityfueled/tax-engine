import type { Form2555Result } from "@/engine/forms/form-2555.js";
import { resolveForm2555WorksheetAddback } from "@/engine/forms/form-2555-worksheet-source.js";
/**
 * Schedule 1 — Additional Income and Adjustments to Income
 * Spec: spec/federal/schedule-1.yaml
 *
 * Part I: Additional income not on 1040 directly (business, rental, etc.)
 * Part II: Above-the-line adjustments (HSA, SE tax deduction, student loan, etc.)
 */

import Decimal from "decimal.js";
import type { Form8889Input, TaxYearInput } from "@/models/inputs.js";
import type { CalculatedLine } from "@/models/outputs.js";
import { d, min, roundDollar, sum, zeroFloor } from "@/utils/decimal.js";
import { AuditTrail } from "@/utils/audit.js";
import { getConstants } from "@/models/constants.js";
import { assertStatementYear } from "../assert-statement-year.js";
import {
  calculateForm8889,
  mergeW2Box12CodeWIntoForm8889Input,
  type Form8889Result,
} from "@/engine/forms/form-8889.js";
import { calculateForm1099SA, mergeForm1099SAIntoForm8889Input } from "@/engine/forms/form-1099-sa.js";
import { calculateForm1099R, type Form1099RResult } from "@/engine/forms/form-1099-r.js";
import { calculateForm4797, type Form4797Result } from "@/engine/forms/form-4797.js";
import { calculateSocialSecurityBenefitsWorksheet } from "@/engine/forms/social-security-benefits-worksheet.js";
import { calculateIraReturnWorksheet } from "@/engine/forms/ira-return-worksheet.js";
import { calculateForm1099G, type Form1099GResult } from "@/engine/forms/form-1099-g.js";
import { calculateForm1099C } from "@/engine/forms/form-1099-c.js";
import { calculateCodPrincipalResidenceReduction } from "@/engine/forms/cod-principal-residence.js";
import { calculateCodNolReduction } from "@/engine/forms/cod-nol-reductions.js";
import { calculateForm5329Hsa, type Form5329HsaResult } from "@/engine/forms/form-5329-hsa.js";
import { calculateEducatorExpensesDeduction } from "@/engine/forms/educator-expenses.js";
import type { EducatorBondSourceContext } from "@/engine/forms/educator-bond-sources.js";
import { calculateForm3903, type Form3903Result } from "@/engine/forms/form-3903.js";

export interface Schedule1Input {
  /** Reuse retirement income already reconciled on the full 2026 return. */
  form1099R?: Form1099RResult;
  /** Internal exact ownership, independently reconciled to the completed Form8815 by the caller. */
  educatorBondSources?: EducatorBondSourceContext;
  /** Completed canonical return amount after actual source and MAGI coordination. */
  studentLoanDeductionOverride?: Decimal;
  /** Complete return MAGI for the explicitly unverified historical source path. */
  studentLoanModifiedAgi?: Decimal;
  /** Completed canonical return worksheet; prevents recomputation from a partial income subset. */
  iraDeductionOverride?: Decimal;
  /** Actual complete Pub590-A MAGI for standalone source-confirmed worksheet use. */
  iraModifiedAgi?: Decimal;
  /** Schedule C net profit (Line 31) */
  schedCNetProfit?: Decimal;
  /** Schedule F net farm profit (Line 34) */
  schedFNetProfit?: Decimal;
  /** Schedule E total supplemental income (Line 41) */
  schedETotal?: Decimal;
  /** Schedule D capital gain or loss (Line 21) */
  capitalGainLoss?: Decimal;
  /** Schedule SE deductible half */
  seDeductibleHalf?: Decimal;
  /** Self-employed retirement plan contributions (SEP/SIMPLE/qualified) */
  seRetirementContributions?: Decimal;
  /** Taxable state refund from prior year */
  taxableStateRefund?: Decimal;
  /** Alimony received (pre-2019 agreements) */
  alimonyReceived?: Decimal;
  /** HSA deduction override, normally from Form 8889 Line 13 */
  hsaDeduction?: Decimal;
  /** Early withdrawal penalty (1099-INT Box 2 + manual) */
  earlyWithdrawalPenalty?: Decimal;
  /** Alimony paid (pre-2019 agreements) */
  alimonyPaid?: Decimal;
  /** Gambling income from W-2G forms and manual input */
  gamblingIncome?: Decimal;
  /** NOL deduction computed by the federal engine (IRC §172, limited to 80% of pre-NOL taxable income) */
  nolDeduction?: Decimal;
  /** Net Form2555line45, entered as negative Schedule1line8d. */
  form2555IncomeReduction?: Decimal;
  form2555Source?: Form2555Result;
  /** Form 2555 housing deduction for self-employed (Schedule 1 Line 24j) */
  form2555HousingDeduction?: Decimal;
  /** Pre-computed SE health insurance deduction from the Pub 535 worksheet (bypasses manual cap logic) */
  seHealthInsurance?: Decimal;
}

export interface Schedule1Result {
  // Part I
  taxableRefunds: Decimal; // Line 1
  businessIncome: Decimal; // Line 3
  otherGainsOrLosses: Decimal; // Line 4
  supplementalIncome: Decimal; // Line 5
  farmIncome: Decimal; // Line 6
  unemploymentCompensation: Decimal; // Line 7
  governmentPayments: Form1099GResult; // Actual program/source reconciliation
  capitalGainLoss: Decimal; // Form 1040 Line 7 passthrough
  alimonyReceived: Decimal; // Line 2a
  nolDeduction: Decimal; // Line 8a (negative in other income)
  gamblingIncome: Decimal; // Line 8b
  cancelledDebtIncome: Decimal; // Line 8c
  foreignIncomeExclusion: Decimal; // Positive net Form2555line45, negative on8d
  hsaTaxableDistributions: Decimal; // Line 8f
  totalOtherIncome: Decimal; // Line 9
  totalAdditionalIncome: Decimal; // Line 10

  // Part II
  businessExpenseAdjustments: Decimal; // Line 12
  hsaDeduction: Decimal; // Line 13
  armedForcesMovingExpenses: Decimal; // Line 14
  seDeduction: Decimal; // Line 15
  seRetirementContributions: Decimal; // Line 16
  seHealthInsurance: Decimal; // Line 17
  earlyWithdrawalPenalty: Decimal; // Line 18
  alimonyPaid: Decimal; // Line 19a
  iraDeduction: Decimal; // Line 20
  studentLoanInterest: Decimal; // Line 21
  archerMSADeduction: Decimal; // Line 23
  otherAdjustmentsTotal: Decimal; // Line 25
  educatorExpenses: Decimal; // Line 11
  totalAdjustments: Decimal; // Line 26

  lines: CalculatedLine[];
  form8889?: Form8889Result;
  form8889ByOwner?: Partial<Record<Form8889Input["accountOwner"], Form8889Result>>;
  form5329HsaByOwner?: Partial<Record<"primary" | "spouse", Form5329HsaResult>>;
  hsaReliefEarnings: Decimal;
  hsaExcessEmployerIncome: Decimal;
  hsaAdditionalTax: Decimal;
  hsaRecaptureTax: Decimal;
}

const MAX_STUDENT_LOAN_DEDUCTION = new Decimal(2500);
const DEFAULT_DOCUMENT_ONLY_HSA_COVERAGE = Array.from({ length: 12 }, () => "none") as Form8889Input["coverageByMonth"];
const ZERO = new Decimal(0);


function normalizeForm8889InputWithDocumentSupport(
  input: Form8889Input | undefined,
  form1099SA: ReturnType<typeof calculateForm1099SA>,
  taxpayer: TaxYearInput["taxpayer"],
  w2s: TaxYearInput["w2s"]
): Form8889Input | undefined {
  return mergeW2Box12CodeWIntoForm8889Input(
    mergeForm1099SAIntoForm8889Input(input, form1099SA, taxpayer),
    w2s,
    taxpayer.filingStatus
  );
}

function buildDocumentOnlyForm8889Input(
  accountOwner: Form8889Input["accountOwner"],
  input: Form8889Input | undefined,
  form1099SA: ReturnType<typeof calculateForm1099SA>,
  taxpayer?: TaxYearInput["taxpayer"]
): Form8889Input | undefined {
  return mergeForm1099SAIntoForm8889Input(
    input ?? {
      accountOwner,
      coverageByMonth: DEFAULT_DOCUMENT_ONLY_HSA_COVERAGE,
      contributionsMade: "0",
    },
    form1099SA,
    taxpayer
  );
}

function ownerHasHsaDocumentSupport(
  ownerSupport: ReturnType<typeof calculateForm1099SA>["accountOwnerSupport"][Form8889Input["accountOwner"]]
): boolean {
  return ownerSupport.hsaGrossDistributions.greaterThan(0)
    || ownerSupport.hsaReturnedExcessContributions.greaterThan(0)
    || ownerSupport.hsaDisabilityExceptionDistributions.greaterThan(0)
    || ownerSupport.hsaDeathDistributionDateOfDeathValue.greaterThan(0)
    || ownerSupport.hsaProhibitedTransactionDistributions.greaterThan(0);
}

function ownerHasTaggedW2HsaContributionSupport(
  accountOwner: Form8889Input["accountOwner"],
  w2s: TaxYearInput["w2s"]
): boolean {
  return w2s.some((w2) => w2.accountHolder === accountOwner && d(w2.box12CodeW).greaterThan(0));
}

function ownerHasDocumentOnlyHsaSupport(
  accountOwner: Form8889Input["accountOwner"],
  form1099SA: ReturnType<typeof calculateForm1099SA>,
  w2s: TaxYearInput["w2s"]
): boolean {
  return ownerHasHsaDocumentSupport(form1099SA.accountOwnerSupport[accountOwner])
    || ownerHasTaggedW2HsaContributionSupport(accountOwner, w2s);
}

function calculateSupplementalOwnerForm8889(
  taxpayer: TaxYearInput["taxpayer"],
  accountOwner: Form8889Input["accountOwner"],
  form1099SA: ReturnType<typeof calculateForm1099SA>,
  w2s: TaxYearInput["w2s"],
  constants: ReturnType<typeof getConstants>
): Form8889Result | undefined {
  if (!ownerHasDocumentOnlyHsaSupport(accountOwner, form1099SA, w2s)) {
    return undefined;
  }

  const normalizedDocumentOnlyInput = buildDocumentOnlyForm8889Input(accountOwner, undefined, form1099SA, taxpayer);
  if (!normalizedDocumentOnlyInput) {
    return undefined;
  }

  const normalizedInput = mergeW2Box12CodeWIntoForm8889Input(
    normalizedDocumentOnlyInput,
    w2s,
    taxpayer.filingStatus
  );
  if (!normalizedInput) {
    return undefined;
  }

  return calculateForm8889(taxpayer, normalizedInput, constants);
}

function calculateStudentLoanInterestDeduction(
  rawInterest: Decimal,
  filingStatus: TaxYearInput["taxpayer"]["filingStatus"],
  modifiedAgi: Decimal,
  constants: ReturnType<typeof getConstants>
): {
  deduction: Decimal;
  phaseOutRatio: Decimal;
  phaseOutStart: Decimal;
  phaseOutEnd: Decimal;
} {
  const cappedInterest = min(Decimal.max(ZERO, rawInterest), MAX_STUDENT_LOAN_DEDUCTION);
  const phaseOutStart = constants.studentLoanInterestDeduction.phaseOutStart[filingStatus];
  const phaseOutEnd = constants.studentLoanInterestDeduction.phaseOutEnd[filingStatus];

  if (filingStatus === "married_filing_separately") {
    return {
      deduction: ZERO,
      phaseOutRatio: new Decimal(1),
      phaseOutStart,
      phaseOutEnd,
    };
  }

  if (cappedInterest.isZero() || modifiedAgi.lessThanOrEqualTo(phaseOutStart)) {
    return {
      deduction: roundDollar(cappedInterest),
      phaseOutRatio: ZERO,
      phaseOutStart,
      phaseOutEnd,
    };
  }

  if (modifiedAgi.greaterThanOrEqualTo(phaseOutEnd)) {
    return {
      deduction: ZERO,
      phaseOutRatio: new Decimal(1),
      phaseOutStart,
      phaseOutEnd,
    };
  }

  // The IRS worksheet says to round this ratio to at least three decimal
  // places, so keep full Decimal precision here instead of clamping to
  // exactly three decimals and prematurely zeroing the deduction near the
  // phase-out ceiling.
  const phaseOutRatio = modifiedAgi
    .minus(phaseOutStart)
    .dividedBy(phaseOutEnd.minus(phaseOutStart));
  const worksheetDeduction = Decimal.max(
    ZERO,
    cappedInterest.minus(cappedInterest.times(phaseOutRatio))
  );

  return {
    deduction: roundDollar(worksheetDeduction),
    phaseOutRatio,
    phaseOutStart,
    phaseOutEnd,
  };
}

export function calculateSchedule1(
  input: TaxYearInput,
  extra?: Schedule1Input,
  precomputedForm4797?: Form4797Result,
  precomputedForm3903?: Form3903Result,
): Schedule1Result {
  const audit = new AuditTrail();
  const adjustments = input.adjustments;
  const returnYear = input.taxpayer.taxYear;
  const constants = getConstants(returnYear);
  assertStatementYear("Form W-2", input.w2s, returnYear);
  assertStatementYear("Form 1099-INT", input.form1099Int, returnYear);
  assertStatementYear("Form 1099-DIV", input.form1099Div, returnYear);
  assertStatementYear("Form 1099-MISC", input.form1099Misc, returnYear);
  assertStatementYear("Form SSA-1099", (input.formSSA1099 ?? []).map(form => ({ taxYear: form.sourceTaxYear })), returnYear);
  assertStatementYear("Form RRB-1099", input.formRRB1099 ?? [], returnYear);
  const filingStatus = input.taxpayer.filingStatus;

  // ── Part I: Additional Income ─────────────────────────

  const taxableRefunds = extra?.taxableStateRefund ?? new Decimal(0);
  audit.record("Sched 1", "1", "Taxable refunds", taxableRefunds, "Prior-year state refund (if itemized)");

  const businessIncome = extra?.schedCNetProfit ?? new Decimal(0);
  audit.record("Sched 1", "3", "Business income or loss", businessIncome, "Schedule C Line 31");

  const form4797 = precomputedForm4797 ?? calculateForm4797(input);
  if (precomputedForm4797 === undefined) {
    audit.merge(form4797.lines);
  }
  const otherGainsOrLosses = form4797.ordinaryGainOrLoss;
  audit.record("Sched 1", "4", "Other gains or losses", otherGainsOrLosses,
    "Form 4797 Part I ordinary (Line 11 + Line 12) + Part II ordinary (recapture + short-term) + supported Form 8824 ordinary recapture", {
      "Form 4797 Line 11": form4797.line11,
      "Form 4797 Line 12": form4797.line12,
      "Form 4797 Part II ordinary": form4797.partIIOrdinaryTotal,
      "Form 4797 supported Form 8824 ordinary income": form4797.supportedForm8824OrdinaryIncome,
    });

  const supplementalIncome = extra?.schedETotal ?? new Decimal(0);
  audit.record("Sched 1", "5", "Supplemental income", supplementalIncome, "Schedule E Line 41");

  // Line 6: Farm income or loss (Schedule F Line 34)
  const farmIncome = extra?.schedFNetProfit ?? new Decimal(0);
  audit.record("Sched 1", "6", "Farm income or loss", farmIncome, "Schedule F Line 34");

  const governmentPayments = calculateForm1099G(input.form1099G ?? [], input.taxpayer.taxYear, filingStatus, input);
  audit.merge(governmentPayments.lines);
  const unemploymentCompensation = governmentPayments.taxableUnemployment;
  audit.record("Sched 1", "7", "Unemployment compensation", unemploymentCompensation,
    "Actual government receipts less current-year repayments and nondeductible contribution recovery",
    { "Current-year benefits repaid": governmentPayments.currentYearRepaid });
  audit.record("Sched 1", "7-repaid", "Current-year unemployment repaid", governmentPayments.currentYearRepaid,
    "Actual source repayment amount; retained even when Box1 already reflects it");
  audit.record("Sched 1", "8z", "Other government income", governmentPayments.otherIncome,
    "Actual RTAA, nonbusiness taxable grants and state family-leave benefits; not self-employment income");

  const capitalGainLoss = extra?.capitalGainLoss ?? new Decimal(0);

  const alimonyReceived = extra?.alimonyReceived ?? new Decimal(0);
  audit.record("Sched 1", "2a", "Alimony received", alimonyReceived, "Pre-2019 agreements only");

  // Line 8b: Gambling income (W-2G + manual)
  const gamblingIncome = extra?.gamblingIncome ?? new Decimal(0);
  audit.record("Sched 1", "8b", "Gambling income", gamblingIncome,
    gamblingIncome.greaterThan(0)
      ? "Total gambling winnings from W-2G forms and manual input"
      : "No gambling income reported");

  // Line 8c: Cancellation of debt income (Form 1099-C / Form 982)
  const form1099CForms = input.form1099C ?? [];
  const principalResidence = calculateCodPrincipalResidenceReduction(input);
  if (form1099CForms.some(form => form.taxYear !== undefined && form.taxYear !== input.taxpayer.taxYear)) {
    // The reporting header is not the actual cancellation date. Preserve only
    // the existing complete source methods that independently validate that date.
    const actualDischargeVerified = principalResidence !== undefined
      || (input.form982NolSources !== undefined && calculateCodNolReduction(input).sourceFactsVerified === true);
    if (!actualDischargeVerified) {
      throw new Error("Form 1099-C statement year requires actual cancellation-year source reconciliation");
    }
  }
  const form1099CResult = form1099CForms.length > 0
    ? calculateForm1099C(form1099CForms, principalResidence?.codExclusion ?? input.codExclusion, filingStatus, constants)
    : undefined;
  if (form1099CResult) {
    audit.merge(form1099CResult.lines);
  }
  const cancelledDebtIncome = form1099CResult?.taxableCodIncome ?? new Decimal(0);
  audit.record("Sched 1", "8c", "Cancellation of debt income", cancelledDebtIncome,
    form1099CForms.length > 0
      ? `Taxable COD income from ${form1099CForms.length} Form 1099-C document(s) after IRC §108 exclusions`
      : "No Form 1099-C cancellation of debt income reported");

  const form1099SA = calculateForm1099SA(input.form1099SA, input.taxpayer.taxYear);
  const normalizedForm8889 = input.form8889ByOwner === undefined
    ? normalizeForm8889InputWithDocumentSupport(input.form8889, form1099SA, input.taxpayer, input.w2s)
    : undefined;
  const normalizedExplicitForm8889ByOwner = input.form8889ByOwner === undefined
    ? undefined
    : {
      primary: input.form8889ByOwner.primary === undefined
        ? undefined
        : normalizeForm8889InputWithDocumentSupport(
          input.form8889ByOwner.primary,
          form1099SA,
          input.taxpayer,
          input.w2s
        ),
      spouse: input.form8889ByOwner.spouse === undefined
        ? undefined
        : normalizeForm8889InputWithDocumentSupport(
          input.form8889ByOwner.spouse,
          form1099SA,
          input.taxpayer,
          input.w2s
        ),
    } satisfies Partial<Record<Form8889Input["accountOwner"], Form8889Input | undefined>>;
  let form8889 = extra?.hsaDeduction === undefined && normalizedForm8889
    ? calculateForm8889(input.taxpayer, normalizedForm8889, constants)
    : undefined;
  let form8889ByOwner: Partial<Record<Form8889Input["accountOwner"], Form8889Result>> | undefined;

  if (extra?.hsaDeduction === undefined && normalizedExplicitForm8889ByOwner !== undefined) {
    const primaryExplicitResult = normalizedExplicitForm8889ByOwner.primary
      ? calculateForm8889(input.taxpayer, normalizedExplicitForm8889ByOwner.primary, constants)
      : undefined;
    const spouseExplicitResult = normalizedExplicitForm8889ByOwner.spouse
      ? calculateForm8889(input.taxpayer, normalizedExplicitForm8889ByOwner.spouse, constants)
      : undefined;

    if (primaryExplicitResult || spouseExplicitResult) {
      form8889ByOwner = {};

      if (primaryExplicitResult) {
        form8889ByOwner.primary = primaryExplicitResult;
      }

      if (spouseExplicitResult) {
        form8889ByOwner.spouse = spouseExplicitResult;
      }
    }
  }

  if (extra?.hsaDeduction === undefined) {
    const selectedAccountOwner = normalizedForm8889?.accountOwner;
    const explicitOwners = new Set<Form8889Input["accountOwner"]>(
      form8889ByOwner
        ? (Object.keys(form8889ByOwner) as Array<Form8889Input["accountOwner"]>)
        : []
    );
    const shouldBuildPrimaryStatement = (
      input.form8889ByOwner !== undefined
        ? !explicitOwners.has("primary")
        : selectedAccountOwner !== undefined
        ? selectedAccountOwner !== "primary"
        : ownerHasDocumentOnlyHsaSupport("primary", form1099SA, input.w2s)
    );
    const shouldBuildSpouseStatement = input.taxpayer.spouse !== undefined && (
      input.form8889ByOwner !== undefined
        ? !explicitOwners.has("spouse")
        : selectedAccountOwner !== undefined
        ? selectedAccountOwner !== "spouse"
        : ownerHasDocumentOnlyHsaSupport("spouse", form1099SA, input.w2s)
    );
    const primaryResult = shouldBuildPrimaryStatement
      ? calculateSupplementalOwnerForm8889(input.taxpayer, "primary", form1099SA, input.w2s, constants)
      : undefined;
    const spouseResult = shouldBuildSpouseStatement
      ? calculateSupplementalOwnerForm8889(input.taxpayer, "spouse", form1099SA, input.w2s, constants)
      : undefined;

    if (primaryResult || spouseResult) {
      form8889ByOwner ??= {};
      if (primaryResult && form8889ByOwner.primary === undefined) {
        form8889ByOwner.primary = primaryResult;
      }
      if (spouseResult && form8889ByOwner.spouse === undefined) {
        form8889ByOwner.spouse = spouseResult;
      }
    }
  }
  let form5329HsaByOwner: Partial<Record<"primary" | "spouse", Form5329HsaResult>> | undefined;
  if (input.form5329HsaByOwner !== undefined) {
    // Original personal packets identify separate actual accounts and source records.
    // Do not let two household owners reuse a single original under different tags.
    const personalOriginalIdentities = new Set<string>();
    const originals = Object.values(input.form5329HsaByOwner)
      .map(facts => facts?.timelyPersonalContributionReturn).filter(original => original !== undefined);
    const originalReferences = originals.map(original => [original.contributionSourceReference, original.distributionSourceReference,
      original.followingYearTrusteeReceipt?.settledReceiptReference].filter(reference => reference !== undefined).map(reference => reference.trim()));
    originals.forEach((original, index) => {
      for (const identity of [`contribution:${original.contributionSourceReference.trim()}`, `distribution:${original.distributionSourceReference.trim()}`, `account:${original.payerTin.replace(/-/g, "")}|${original.accountReference.trim()}`]) {
        if (personalOriginalIdentities.has(identity)) throw new Error("Form5329 HSA original identity cannot be reused across owners");
        personalOriginalIdentities.add(identity);
      }
      if (original.followingYearTrusteeReceipt !== undefined && originalReferences.some((references, otherIndex) =>
        otherIndex !== index && references.some(reference => originalReferences[index].includes(reference)))) {
        throw new Error("Form5329 HSA original identity cannot be reused across owners");
      }
    });
    for (const source of input.form1099SA ?? []) {
      if (source.accountType !== "hsa") continue;
      if (source.accountHolder === undefined) throw new Error("Form5329 HSA requires an actual owner for each Form1099-SA source");
      if (source.distributionCode !== "2") continue;
      if (source.earningsOnExcessContributions === undefined) {
        throw new Error("Form5329 HSA timely corrections require actual Form1099-SA Box2 earnings, including known zero");
      }
      const sourceGross = d(source.grossDistribution);
      const sourceEarnings = d(source.earningsOnExcessContributions);
      if (!sourceGross.isFinite() || sourceGross.lt(0) || !sourceEarnings.isFinite() || sourceEarnings.lt(0) || sourceEarnings.gt(sourceGross)) {
        throw new Error("Form5329 HSA actual Form1099-SA Box2 earnings must be within its gross Box1 distribution");
      }
    }
    if (extra?.hsaDeduction !== undefined) throw new Error("Actual owner HSA5329 sources cannot use an aggregate HSA deduction override");
    const aggregateHsa = input.form5329;
    if (aggregateHsa && Object.entries(aggregateHsa).some(([key, value]) =>
      (/^hsa|^supportedHsa/.test(key)) && typeof value === "string" && !d(value).isZero())) {
      throw new Error("Aggregate HSA5329 amounts cannot accompany separate owner sources");
    }
    form5329HsaByOwner = {};
    for (const owner of ["primary", "spouse"] as const) {
      const facts = input.form5329HsaByOwner[owner];
      const mainOwner = normalizedForm8889?.accountOwner === owner;
      const ownerResult = mainOwner ? form8889 : form8889ByOwner?.[owner];
      if (facts && owner === "spouse" && (input.taxpayer.spouse === undefined || filingStatus !== "married_filing_jointly")) {
        throw new Error("Form5329 HSA spouse sources require an actual joint-return spouse");
      }
      if (!facts && ownerResult) throw new Error(`Form5329 HSA ${owner} actual sources are required`);
      if (!facts) continue;
      if (!ownerResult) throw new Error(`Form5329 HSA ${owner} requires its actual Form8889 source worksheet`);
      const sourceResult = calculateForm5329Hsa({ taxYear: input.taxpayer.taxYear, owner, facts, form8889: ownerResult, taxpayer: input.taxpayer, standardDeductionFacts: input.standardDeductionFacts, distributionSources: input.form1099SA, sourceForm8889: mainOwner ? input.form8889 : input.form8889ByOwner?.[owner] });
      form5329HsaByOwner[owner] = sourceResult;
      if (mainOwner) form8889 = sourceResult.correctedForm8889;
      else {
        form8889ByOwner ??= {};
        form8889ByOwner[owner] = sourceResult.correctedForm8889;
      }
      audit.merge(sourceResult.lines);
    }
    if (Object.keys(form5329HsaByOwner).length === 0) throw new Error("Form5329 HSA actual owner sources cannot be empty");
  } else if (input.taxpayer.taxYear >= 2026) {
    const actualResults = [form8889, ...Object.values(form8889ByOwner ?? {})].filter((value): value is Form8889Result => value !== undefined);
    if (d(input.form5329?.hsaPriorYearExcessContributions).gt(0)
      || d(input.form5329?.hsaCurrentYearExcessContributions).gt(0)
      || actualResults.some(value => value.line2.plus(value.line11).gt(value.line8))) {
      throw new Error("Form5329 HSA excess requires actual separate owner sources for2026");
    }
  }
  if (form8889) audit.merge(form8889.lines);
  for (const ownerResult of Object.values(form8889ByOwner ?? {})) if (ownerResult) audit.merge(ownerResult.lines);
  const hsaReliefEarnings = sum(...Object.values(form5329HsaByOwner ?? {}).map(value => value?.reliefEarnings ?? d("0")));
  const hsaExcessEmployerIncome = sum(...Object.values(form5329HsaByOwner ?? {}).map(value => value?.taxableExcessEmployerContributions ?? d("0")));
  const ownerForm8889Results = form8889ByOwner
    ? (Object.values(form8889ByOwner).filter((result): result is Form8889Result => result !== undefined))
    : [];
  const combinedForm8889Results = [
    ...(form8889 ? [form8889] : []),
    ...ownerForm8889Results,
  ];
  const usingOwnerSpecificStatements = form8889 === undefined && ownerForm8889Results.length > 0;
  const usingSupplementalOwnerStatements = form8889 !== undefined && ownerForm8889Results.length > 0;
  const hsaTaxableDistributions = sum(...combinedForm8889Results.map((result) => result.line16.plus(result.line20)));
  audit.record(
    "Sched 1",
    "8f",
    "HSA income",
    hsaTaxableDistributions,
    usingSupplementalOwnerStatements
      ? "Sum the main supported Form 8889 Line 16 and Line 20 amounts plus any supplemental owner-specific supported Form 8889 statement amounts"
      : usingOwnerSpecificStatements
      ? "Sum each owner-specific supported Form 8889 statement's Line 16 taxable HSA distributions and Line 20 HSA recapture income"
      : "Form 8889 Line 16 + Line 20",
    {
      "Form 8889 Line 16": form8889?.line16 ?? new Decimal(0),
      "Form 8889 Line 20": form8889?.line20 ?? new Decimal(0),
      "Primary owner Form 8889 Line 16": form8889ByOwner?.primary?.line16 ?? new Decimal(0),
      "Primary owner Form 8889 Line 20": form8889ByOwner?.primary?.line20 ?? new Decimal(0),
      "Spouse owner Form 8889 Line 16": form8889ByOwner?.spouse?.line16 ?? new Decimal(0),
      "Spouse owner Form 8889 Line 20": form8889ByOwner?.spouse?.line20 ?? new Decimal(0),
    }
  );

  // Line 8a: NOL deduction (entered as negative, reduces total additional income)
  const nolDeduction = Decimal.max(new Decimal(0), extra?.nolDeduction ?? new Decimal(0));
  if (nolDeduction.greaterThan(0)) {
    audit.record("Sched 1", "8a", "Net operating loss deduction", nolDeduction.negated(),
      "IRC §172 NOL deduction limited to 80% of taxable income computed without the deduction",
      { "Available NOL deducted": nolDeduction });
  }

  const foreignIncomeExclusion = extra?.form2555IncomeReduction ?? new Decimal(0);
  resolveForm2555WorksheetAddback(foreignIncomeExclusion, extra?.form2555Source?.housingDeduction ?? new Decimal(0), extra?.form2555Source, input.taxpayer.taxYear);
  if (extra?.form2555IncomeReduction !== undefined) {
    audit.record("Sched 1", "8d", "Foreign earned income and housing exclusion", foreignIncomeExclusion.negated(), "Negative net Form2555line45; gross wages remain on1040line1z");
  }
  const totalOtherIncome = sum(gamblingIncome, cancelledDebtIncome, hsaTaxableDistributions, governmentPayments.otherIncome)
    .minus(nolDeduction).minus(foreignIncomeExclusion);
  audit.record("Sched 1", "9", "Total other income", totalOtherIncome,
    "Sum Lines 8a through 8z, including signed NOL and foreign exclusions");
  const totalAdditionalIncome = sum(
    taxableRefunds, alimonyReceived, businessIncome, otherGainsOrLosses,
    supplementalIncome, farmIncome, unemploymentCompensation, totalOtherIncome
  );
  audit.record("Sched 1", "10", "Total additional income", totalAdditionalIncome,
    "Sum Lines 1 through 7 plus Line 9 → 1040 Line 8; Schedule D remains on 1040 Line 7");

  // ── Part II: Adjustments to Income ────────────────────

  const hsaDeductionFromSupportedForms = combinedForm8889Results.length > 0
    ? sum(...combinedForm8889Results.map((result) => result.line13))
    : undefined;
  const businessExpenseAdjustments = d(adjustments?.businessExpenseAdjustments);
  audit.record(
    "Sched 1",
    "12",
    "Business expense adjustments",
    businessExpenseAdjustments,
    "Validated manual Schedule 1 Line 12 total from deductible Form 2106 business expenses"
  );
  const hsaDeduction = extra?.hsaDeduction
    ?? hsaDeductionFromSupportedForms
    ?? d(adjustments?.hsaDeduction);
  audit.record(
    "Sched 1",
    "13",
    "HSA deduction",
    hsaDeduction,
    usingSupplementalOwnerStatements
      ? "Sum the main supported Form 8889 Line 13 amount plus any supplemental owner-specific supported Form 8889 statement amounts"
      : usingOwnerSpecificStatements
      ? "Sum each owner-specific supported Form 8889 statement's Line 13 amount"
      : "Form 8889",
    {
      "Single Form 8889 Line 13": form8889?.line13 ?? new Decimal(0),
      "Primary owner Form 8889 Line 13": form8889ByOwner?.primary?.line13 ?? new Decimal(0),
      "Spouse owner Form 8889 Line 13": form8889ByOwner?.spouse?.line13 ?? new Decimal(0),
      "Manual HSA adjustment fallback": d(adjustments?.hsaDeduction),
    }
  );
  const hsaAdditionalTax = sum(...combinedForm8889Results.map((result) => result.line17b));
  const hsaRecaptureTax = sum(...combinedForm8889Results.map((result) => result.line21));

  // Form 3903 qualifying moving expenses.
  let form3903Result: Form3903Result | undefined;
  let armedForcesMovingExpenses: Decimal;
  const manualMovingExpenses = d(adjustments?.armedForcesMovingExpenses);
  if (input.taxpayer.taxYear === 2026 && !manualMovingExpenses.isZero()) {
    throw new Error("2026 moving expenses require confirmed Form 3903 sources without a separate manual adjustment.");
  }
  if (input.form3903) {
    form3903Result = precomputedForm3903 ?? calculateForm3903(input.form3903, input.taxpayer.taxYear);
    audit.merge(form3903Result.lines);
    armedForcesMovingExpenses = form3903Result.totalDeductible;
    audit.record(
      "Sched 1",
      "14",
      input.form3903.taxYear === 2026 ? "Qualifying moving expenses" : "Armed Forces moving expenses",
      armedForcesMovingExpenses,
      `Deductible moving expenses from Form 3903 (${input.form3903.moves.length} move${input.form3903.moves.length > 1 ? "s" : ""})`
    );
  } else {
    armedForcesMovingExpenses = manualMovingExpenses;
    audit.record(
      "Sched 1",
      "14",
      "Armed Forces moving expenses",
      armedForcesMovingExpenses,
      "Validated manual Schedule 1 Line 14 amount for eligible active-duty military moves"
    );
  }

  const seDeduction = extra?.seDeductibleHalf ?? new Decimal(0);
  audit.record("Sched 1", "15", "Deductible SE tax", seDeduction, "Schedule SE Line 13 (50% of SE tax)");

  const seRetirementContributions = extra?.seRetirementContributions ?? new Decimal(0);
  audit.record("Sched 1", "16", "SE retirement contributions", seRetirementContributions, "SEP/SIMPLE/qualified plans");

  // Per IRS Schedule 1 Instructions, Line 17: "You can't deduct more than the net
  // profit you earned from the trade or business under which the insurance plan was
  // established (reduced by any deductions you claim on Schedule 1, lines 15 and 16)."
  // Cap = max(0, net_profit - deductible_SE_tax - SE_retirement_contributions)
  if (input.form7206 && extra?.seHealthInsurance === undefined) throw new Error("Actual Form7206 requires completed canonical income context before Schedule1.");
  if (input.taxpayer.taxYear >= 2026 && !input.form7206 && (d(adjustments?.selfEmployedHealthInsurance).gt(0) || (extra?.seHealthInsurance?.gt(0) ?? false))) throw new Error("2026 SE health insurance requires actual Form7206 source facts.");
  let seHealthInsurance: Decimal;
  if (extra?.seHealthInsurance !== undefined) {
    // Pre-computed from the Pub 535 Self-Employed Health Insurance Deduction Worksheet
    seHealthInsurance = extra.seHealthInsurance;
    audit.record("Sched 1", "17", "SE health insurance", seHealthInsurance,
      input.form7206 ? "Completed actual Form7206 business deductions, transferred once" : "Computed from Self-Employed Health Insurance Deduction Worksheet (Pub 535)");
  } else {
    const seHealthInsuranceRaw = d(adjustments?.selfEmployedHealthInsurance);
    if (extra?.schedCNetProfit !== undefined) {
      const cap = zeroFloor(
        extra.schedCNetProfit
          .minus(extra?.seDeductibleHalf ?? new Decimal(0))
          .minus(extra?.seRetirementContributions ?? new Decimal(0))
      );
      seHealthInsurance = min(seHealthInsuranceRaw, cap);
    } else {
      seHealthInsurance = seHealthInsuranceRaw;
    }
    audit.record("Sched 1", "17", "SE health insurance", seHealthInsurance,
      extra?.schedCNetProfit !== undefined
        ? `min(${seHealthInsuranceRaw}, cap=${zeroFloor(extra.schedCNetProfit.minus(extra?.seDeductibleHalf ?? new Decimal(0)).minus(extra?.seRetirementContributions ?? new Decimal(0)))})`
        : `${seHealthInsuranceRaw} (cap not applied — no business profit context)`);
  }

  // IRA deduction is computed below after all other adjustments are available for MAGI

  const archerMSADeduction = d(adjustments?.archerMSADeduction);
  audit.record("Sched 1", "23", "Archer MSA deduction", archerMSADeduction, "Validated manual Archer MSA deduction input");

  const educatorExpensesDeduction = calculateEducatorExpensesDeduction(adjustments, filingStatus, input.taxpayer.taxYear, extra?.educatorBondSources);
  const educatorExpenses = educatorExpensesDeduction.amount;
  audit.record(
    "Sched 1",
    "11",
    "Educator expenses",
    educatorExpenses,
    educatorExpensesDeduction.formula,
    educatorExpensesDeduction.inputs
  );

  const form2555HousingDeduction = extra?.form2555HousingDeduction ?? new Decimal(0);
  const otherAdjustmentsTotal = d(adjustments?.otherAdjustmentsTotal).plus(form2555HousingDeduction);
  audit.record(
    "Sched 1",
    "25",
    "Total other adjustments",
    otherAdjustmentsTotal,
    "Other actual Lines 24a through 24z amounts plus Form2555 housing deduction on Line24j",
    { "Other actual adjustment sources": d(adjustments?.otherAdjustmentsTotal), "Form2555 housing deduction": form2555HousingDeduction }
  );

  const earlyWithdrawalPenalty = extra?.earlyWithdrawalPenalty ?? d(adjustments?.earlyWithdrawalPenalty);
  audit.record("Sched 1", "18", "Early withdrawal penalty", earlyWithdrawalPenalty, "1099-INT Box 2 + manual adjustments");

  const alimonyPaid = extra?.alimonyPaid ?? d(adjustments?.alimonyPaid);
  audit.record("Sched 1", "19a", "Alimony paid", alimonyPaid, "Pre-2019 divorce/separation agreements only");

  // ── Income components shared by IRA and student loan MAGI ─────────
  const currentReturn = input.taxpayer.taxYear === 2026;
  const form1099R = extra?.form1099R ?? calculateForm1099R(input.form1099R ?? [], {
    qcdAnnualLimit: constants.qcd.annualLimit,
    taxYear: currentReturn ? input.taxpayer.taxYear : undefined,
    isJointReturn: filingStatus === "married_filing_jointly",
    hasJointSpouse: filingStatus === "married_filing_jointly" && input.taxpayer.spouse !== undefined,
    qcdReturnContext: currentReturn ? input : undefined,
  });
  const magiWages = sum(
    ...input.w2s.map((w2) => d(w2.wages)),
    form1099R.disabilityPensionWages
  );
  const magiInterest = sum(
    ...input.form1099Int.map((form) => d(form.interestIncome)),
    ...input.scheduleK1.map((k1) => d(k1.interestIncome))
  );
  const magiDividends = sum(
    ...input.form1099Div.map((form) => d(form.ordinaryDividends)),
    ...input.scheduleK1.map((k1) => d(k1.ordinaryDividends))
  );
  const magiMiscOtherIncome = sum(
    ...input.form1099Misc.map((form) => d(form.otherIncome))
  );
  const magiOtherIncome = sum(
    magiMiscOtherIncome,
    governmentPayments.otherIncome,
    taxableRefunds,
    unemploymentCompensation,
    alimonyReceived,
    gamblingIncome,
    cancelledDebtIncome,
    hsaTaxableDistributions,
    form1099SA.hsaReturnedExcessContributionEarnings,
    form1099SA.hsaPostDeathEarnings
  );
  const socialSecurityBenefitsGross = sum(
    ...(input.formSSA1099 ?? []).map((form) => d(form.netBenefits)),
    ...(input.formRRB1099 ?? []).map((form) => d(form.netSocialSecurityEquivalentBenefitPortion))
  );
  const magiTaxExemptInterest = sum(
    ...input.form1099Int.map((form) => d(form.taxExemptInterest)),
    ...input.form1099Div.map((form) => d(form.exemptInterestDividends))
  );

  // ── Line 20: IRA deduction ────────────────────────────────────────
  const adjustmentsExcludingIraAndStudentLoan = sum(
    businessExpenseAdjustments,
    hsaDeduction,
    armedForcesMovingExpenses,
    seDeduction,
    seRetirementContributions,
    seHealthInsurance,
    earlyWithdrawalPenalty,
    alimonyPaid,
    archerMSADeduction,
    educatorExpenses,
    otherAdjustmentsTotal
  ).minus(form2555HousingDeduction); // Pub590-A/Pub970 MAGI adds housing deduction back.

  let iraDeduction: Decimal;
  if (extra?.iraDeductionOverride !== undefined) {
    iraDeduction = extra.iraDeductionOverride;
    if (!iraDeduction.isFinite() || iraDeduction.lt(0)) throw new Error("IRA completed deduction must be finite and nonnegative");
    audit.record("Sched 1","20","IRA deduction",iraDeduction,"Canonical completed Publication590-A return worksheet");
  } else if (input.iraDeductionWorksheet) {
    // Standalone legacy preview only. Source-confirmed/current calculations
    // require complete return MAGI supplied explicitly by the caller.
    const legacyMagiBase = sum(magiWages,magiInterest,magiDividends,form1099R.iraTaxable,form1099R.pensionTaxable,
      capitalGainLoss,businessIncome,supplementalIncome,farmIncome,magiOtherIncome).minus(adjustmentsExcludingIraAndStudentLoan);
    const legacyBenefits = socialSecurityBenefitsGross.gt(0) ? calculateSocialSecurityBenefitsWorksheet({
      taxYear: returnYear, filingStatus, benefitsReceived: socialSecurityBenefitsGross,
      otherIncome: legacyMagiBase, taxExemptInterest: magiTaxExemptInterest,
      livedWithSpouseAtAnyTimeDuringYear:input.taxpayer.livedWithSpouseAtAnyTimeDuringYear,
    }).taxableBenefits : ZERO;
    const result = calculateIraReturnWorksheet(input,extra?.iraModifiedAgi ?? legacyMagiBase.plus(legacyBenefits),extra?.iraModifiedAgi !== undefined);
    audit.merge(result.primary.lines);
    if (result.spouse) audit.merge(result.spouse.lines);
    iraDeduction = result.totalDeduction;
    audit.record("Sched 1","20","IRA deduction",iraDeduction,
      extra?.iraModifiedAgi === undefined ? "Historical standalone preview from available income; complete MAGI sources unverified" : "Completed Pub590-A actual modified AGI worksheet");
  } else {
    iraDeduction = d(adjustments?.iraDeduction);
    audit.record("Sched 1", "20", "IRA deduction", iraDeduction, "Subject to plan participation/income limits");
  }

  // ── Line 21: Student loan interest ────────────────────────────────
  const studentLoanRaw = d(adjustments?.studentLoanInterest);
  let studentLoanInterest: Decimal;
  if (extra?.studentLoanDeductionOverride !== undefined) {
    studentLoanInterest = extra.studentLoanDeductionOverride;
    if (!studentLoanInterest.isFinite() || studentLoanInterest.lt(0) || studentLoanInterest.gt(MAX_STUDENT_LOAN_DEDUCTION)) {
      throw new Error("Completed student-loan deduction must be finite and within its statutory limit");
    }
    audit.record("Sched 1", "21", "Student loan interest", studentLoanInterest,
      "Canonical completed return source and Publication970 MAGI worksheet");
  } else {
    if (input.studentLoanInterestFacts || (input.taxpayer.taxYear >= 2026 && studentLoanRaw.gt(0))) {
      throw new Error("Student-loan actual source calculation requires a completed canonical return deduction");
    }
    const adjustmentsExcludingStudentLoan = adjustmentsExcludingIraAndStudentLoan.plus(iraDeduction);
    const socialSecurityBenefitsTaxable = socialSecurityBenefitsGross.greaterThan(0)
      ? calculateSocialSecurityBenefitsWorksheet({
        taxYear: returnYear,
        filingStatus,
        benefitsReceived: socialSecurityBenefitsGross,
        otherIncome: sum(
          magiWages,
          magiInterest,
          magiDividends,
          form1099R.iraTaxable,
          form1099R.pensionTaxable,
          capitalGainLoss,
          businessIncome,
          supplementalIncome,
          farmIncome,
          magiOtherIncome
        ),
        taxExemptInterest: magiTaxExemptInterest,
        livedWithSpouseAtAnyTimeDuringYear: input.taxpayer.livedWithSpouseAtAnyTimeDuringYear,
        adjustments: {
          businessExpenseAdjustments,
          hsaDeduction,
          armedForcesMovingExpenses,
          seDeduction,
          seRetirementContributions,
          seHealthInsurance,
          earlyWithdrawalPenalty,
          alimonyPaid,
          iraDeduction,
          archerMSADeduction,
          educatorExpenses,
          otherAdjustmentsTotal,
          studentLoanInterest: ZERO,
        },
      }).taxableBenefits
      : ZERO;
    const supportedStudentLoanModifiedAgi = extra?.studentLoanModifiedAgi ?? sum(
      magiWages,
      magiInterest,
      magiDividends,
      form1099R.iraTaxable,
      form1099R.pensionTaxable,
      socialSecurityBenefitsTaxable,
      capitalGainLoss,
      businessIncome,
      supplementalIncome,
      farmIncome,
      magiOtherIncome
    ).minus(adjustmentsExcludingStudentLoan);
    if (!supportedStudentLoanModifiedAgi.isFinite()) throw new Error("Complete student-loan modified AGI must be finite");
    const {
      deduction: legacyStudentLoanInterest,
      phaseOutRatio: studentLoanPhaseOutRatio,
      phaseOutStart: studentLoanPhaseOutStart,
      phaseOutEnd: studentLoanPhaseOutEnd,
    } = calculateStudentLoanInterestDeduction(
      studentLoanRaw,
      filingStatus,
      supportedStudentLoanModifiedAgi,
      constants
    );
    studentLoanInterest = legacyStudentLoanInterest;
    const studentLoanCappedInterest = min(
      Decimal.max(ZERO, studentLoanRaw),
      MAX_STUDENT_LOAN_DEDUCTION
    );
    const studentLoanWorksheetDeductionBeforeRounding = studentLoanPhaseOutRatio.isZero()
      ? studentLoanCappedInterest
      : Decimal.max(
        ZERO,
        studentLoanCappedInterest.minus(studentLoanCappedInterest.times(studentLoanPhaseOutRatio))
      );
    audit.record(
      "Sched 1",
      "21",
      "Student loan interest",
      studentLoanInterest,
      filingStatus === "married_filing_separately"
        ? "No deduction allowed for married filing separately"
        : studentLoanPhaseOutRatio.isZero()
        ? `Smaller of qualified interest paid or $2,500 because supported modified AGI does not exceed the 2025 phase-out threshold`
        : studentLoanInterest.isZero()
        ? "Reduced to $0 because supported modified AGI reaches the 2025 phase-out ceiling"
        : "Qualified interest paid reduced by the 2025 modified-AGI phase-out worksheet",
      {
        "Qualified student loan interest paid": studentLoanRaw,
        "Capped student loan interest before phase-out": studentLoanCappedInterest,
        "Supported modified AGI before student loan deduction": supportedStudentLoanModifiedAgi,
        "2025 phase-out threshold": studentLoanPhaseOutStart,
        "2025 phase-out ceiling": studentLoanPhaseOutEnd,
        "Phase-out ratio": studentLoanPhaseOutRatio,
        "Worksheet deduction before whole-dollar rounding": studentLoanWorksheetDeductionBeforeRounding,
      }
    );
  }

  // Form 2555 housing deduction (self-employed only) — included in Line25 above.
  if (form2555HousingDeduction.greaterThan(0)) {
    audit.record("Sched 1", "24j", "Form 2555 housing deduction",
      form2555HousingDeduction,
      "Self-employed foreign housing deduction from Form2555 PartIX line50");
  }

  const totalAdjustments = sum(
    businessExpenseAdjustments,
    hsaDeduction,
    armedForcesMovingExpenses,
    seDeduction,
    seRetirementContributions,
    seHealthInsurance,
    iraDeduction,
    studentLoanInterest,
    archerMSADeduction,
    educatorExpenses,
    otherAdjustmentsTotal,
    earlyWithdrawalPenalty,
    alimonyPaid
  );
  audit.record("Sched 1", "26", "Total adjustments", totalAdjustments, "Sum Lines 11-25 → 1040 Line 10");

  return {
    taxableRefunds,
    businessIncome,
    otherGainsOrLosses,
    supplementalIncome,
    farmIncome,
    unemploymentCompensation,
    governmentPayments,
    capitalGainLoss,
    alimonyReceived,
    nolDeduction,
    gamblingIncome,
    cancelledDebtIncome,
    foreignIncomeExclusion,
    hsaTaxableDistributions,
    totalOtherIncome,
    totalAdditionalIncome,
    businessExpenseAdjustments,
    hsaDeduction,
    armedForcesMovingExpenses,
    seDeduction,
    seRetirementContributions,
    seHealthInsurance,
    earlyWithdrawalPenalty,
    alimonyPaid,
    iraDeduction,
    studentLoanInterest,
    archerMSADeduction,
    otherAdjustmentsTotal,
    educatorExpenses,
    totalAdjustments,
    lines: audit.getLines(),
    form8889,
    form8889ByOwner,
    form5329HsaByOwner,
    hsaReliefEarnings,
    hsaExcessEmployerIncome,
    hsaAdditionalTax,
    hsaRecaptureTax,
  };
}
