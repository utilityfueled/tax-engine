import { meetsEicChildlessAgeTest } from "@/utils/eic-age.js";
import { calculateForm8962 } from "./form-8962.js";
import { marketplaceRecords, reconcileMarketplaceOriginal } from "@/models/ordinary-marketplace-paper.js";
import { calculateDraftSchedule3A } from "../schedules/schedule-3-a-draft.js";
import { ordinaryLlcClaim, reconcileLlcTuition } from "@/models/ordinary-lifetime-learning.js";
import { calculateForm8863 } from "./form-8863.js";
import { reportedWageAndSavingsLines, specialW2Boxes } from "./form-1040-ordinary-reported-wages.js";
import type Decimal from "decimal.js";
import { JointDaycareFacts, OrdinaryDaycareFacts, DaycareReceipt, DaycareEmployeeBenefits, calculateOrdinaryDaycare } from "./ordinary-daycare.js";
import { EmployerHsaFacts, calculateEmployerHsa } from "./ordinary-employer-hsa.js";
import { calculateOrdinaryEmployerPension, PensionEvidence, PensionStatement } from "./ordinary-employer-pension.js";
import { calculateOrdinaryHomeowner, HomeownerRecords, HomeownerEvidence } from "./ordinary-w2-homeowner.js";
import { calculateOrdinaryCashGift, CashGiftEvidence, OrdinaryCashGift } from "./ordinary-w2-cash-gift.js";
import {RetirementEvidence, RetirementStatement, reconcileRetirementBenefits} from "./ordinary-retirement-benefits.js";
import { calculateOrdinarySideBusiness, SideBusinessRecords, SideBusinessProof } from "./ordinary-w2-side-business.js";
/** Source-bound Form 1040 workpapers for ordinary wages, bank interest and classroom expenses. */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { z } from "zod";
import { getConstants } from "@/models/constants.js";
import { FEDERAL_2026_CONSTANTS, FEDERAL_2026_INDEXED } from "@/models/federal-2026-indexed.js";
import { DependentSchema, EducatorExpenseSourceSchema, StandardDeductionFactsSchema, TaxpayerSchema, TaxYearInputSchema, W2Schema } from "@/models/inputs.js";
import {
  BankInterestCopyBSchema, BankCdPenaltyReportingSchema, DomesticScheduleBAnswersSchema, JointOrdinaryBankInterestSchema, OrdinaryBankInterestSchema,
  SingleFilerBankInterestSchema, TreasuryInterestReportingSchema, bankStatementPayerCount, exceedsScheduleBIncomeThreshold, taxableStatementInterest,
} from "@/models/ordinary-bank-interest.js";
import { isActualDate } from "@/utils/civil-date.js";
import { CapitalDistributionExceptionSchema, JointQualifiedDividendSchema, OrdinaryQualifiedDividendSchema } from "@/models/ordinary-qualified-dividend.js";
import { resolveDirectQualifiedDividend } from "../qualified-dividend-source.js";
import { d, roundDollar, sumStrings, zeroFloor } from "@/utils/decimal.js";
import { calculateCapitalGainsTax, calculateRegularIncomeTax, regularIncomeTaxSource, type RegularIncomeTaxSource } from "@/utils/tax-math.js";
import { assertObservedStudentLoanOriginations, calculateStudentLoanInterestDeduction } from "./student-loan-interest.js";
import { Form1098ESchema, StudentLoanInterestFactsSchema } from "@/models/inputs.js";
import { calculateEducatorExpensesDeduction } from "./educator-expenses.js";
import { calculateForm1099G } from "./form-1099-g.js";
import { Form1099GSchema } from "@/models/inputs.js";
import { DependentStudentEvidence, verifyOrdinaryDependentStudent } from "./ordinary-dependent-student.js";
import { RefundableChildSources, calculateRefundableChildEic } from "./ordinary-refundable-child.js";
import { calculateForm8812 } from "./form-8812.js";
import { ordinaryPlanPayrollFields, Traditional401kWorkpaperSchema, TwoTraditional401kPlansSchema, verifyOrdinaryW2TraditionalDeferral, verifyTwoTraditional401kPlans } from "./ordinary-w2-traditional-401k.js";
import { calculateForm8880, saverCreditRateAtIncome } from "./form-8880.js";
import { checkOrdinaryW2MinimumTax, OrdinaryW2MinimumTaxSchema } from "./ordinary-w2-minimum-tax.js";
import { calculateForm8959 } from "./form-8959.js";
import { calculateOrdinarySeniorDeduction, OrdinarySeniorWorksheet, SeniorEvidence } from "./ordinary-w2-senior.js";
import { calculateOrdinaryOvertimeDeduction, OrdinaryOvertimeWorksheet, OvertimePayrollProof } from "./ordinary-w2-qualified-overtime.js";
import { ChildlessEicPaperSources, calculateOrdinaryChildlessEic } from "./ordinary-w2-childless-eic.js";
import { calculateStandardDeduction } from "./standard-deduction.js";
import { w2FederalEconomicIdentity } from "./w2-state-local.js";

const supportedYear = z.union([z.literal(2025), z.literal(2026)]);
const dollarsAndCents = z.string().regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/u);
const originalZero = dollarsAndCents.refine(amount => d(amount).isZero());
const reference = z.string().trim().min(1);
const ssn = z.string().trim().regex(/^(?:\d{9}|\d{3}-\d{2}-\d{4})$/u)
  .transform(value => value.replaceAll("-", ""))
  .refine(value => !/^(?:000|666|9)|^\d{3}00|0000$/u.test(value));
const ein = z.string().trim().regex(/^(?:\d{9}|\d{2}-\d{7})$/u)
  .transform(value => value.replaceAll("-", "")).refine(value => value !== "000000000");

const ordinaryW2Schema = W2Schema.omit({ stateLocalSources: true }).strict().extend({
  wages: dollarsAndCents,
  federalWithheld: dollarsAndCents,
  medicareWages: dollarsAndCents,
  medicareWithheld: dollarsAndCents,
});
const sourcesSchema = z.strictObject({
  taxpayer: TaxpayerSchema.strict().safeExtend({ dependents: z.array(DependentSchema).length(0) }),
  standardDeductionFacts: StandardDeductionFactsSchema.pick({
    primaryBlind: true, primaryCanBeClaimedAsDependent: true, dualStatusAlien: true,
    nonresidentAlien: true, shortTaxYear: true, primaryDeathDate: true,
  }).strict().extend({ dependentEarnedIncome: dollarsAndCents.optional() }),
  w2: ordinaryW2Schema,
});
const workpaperSchema = z.strictObject({
  taxYear: supportedYear,
  canonicalInputSha256: z.string().regex(/^[a-f0-9]{64}$/u),
  originalW2: z.strictObject({
    sourceTaxYear: supportedYear,
    sourceReference: reference,
    originalEmployee: z.strictObject({ firstName: reference, lastName: reference, ssn }),
    record: ordinaryW2Schema,
  }),
  settlementWorkpaperReference: reference,
  reconciledCurrentYearOriginalsConfirmed: z.literal(true),
  onlyOrdinaryWagesAndWithholdingConfirmed: z.literal(true),
  noQualifyingEicChildConfirmed: z.literal(true),
  noOtherTaxDeductionsCreditsOrPaymentsConfirmed: z.literal(true),
  noSection1062ElectionOrTransferConfirmed: z.literal(true),
  coveredCredits: z.strictObject({
    eic: originalZero, actc: originalZero, americanOpportunity: originalZero, adoption: originalZero,
  }),
  fullRefundRequested: z.boolean(),
});

const interestEvidence = z.strictObject({sourceReference:reference, taxpayerSsn:ssn, record:OrdinaryBankInterestSchema});
const twoEmployerW2 = ordinaryW2Schema.extend({ socialSecurityWages: dollarsAndCents, socialSecurityWithheld: dollarsAndCents });
const twoW2Sources = sourcesSchema.omit({ w2: true }).extend({
  w2s: z.tuple([twoEmployerW2, twoEmployerW2]),
  bankInterest: OrdinaryBankInterestSchema.optional(),
  scheduleBPartThree: DomesticScheduleBAnswersSchema.optional(),
});
const employerOriginal = workpaperSchema.shape.originalW2.extend({ record: twoEmployerW2 });
const twoW2Workpaper = workpaperSchema.omit({ originalW2: true, onlyOrdinaryWagesAndWithholdingConfirmed: true }).extend({
  originalW2s: z.tuple([employerOriginal, employerOriginal]),
  traditional401k: Traditional401kWorkpaperSchema.optional(),
  twoTraditional401kPlans: TwoTraditional401kPlansSchema.optional(),
  onlyTwoOrdinaryW2sAndWithholdingConfirmed: z.literal(true).optional(),
  bank: z.strictObject({
    onlyTwoWagesAndDomesticInterestConfirmed: z.literal(true),
    noOtherScheduleBTriggersConfirmed: z.literal(true),
    originalInterest: interestEvidence,
  }).optional(),
});

const jointWageSources = sourcesSchema.omit({ w2: true }).extend({
  w2s: z.array(twoEmployerW2).min(1).max(2),
  standardDeductionFacts: sourcesSchema.shape.standardDeductionFacts.extend({
    spouseBlind: z.literal(false), spouseCanBeClaimedAsDependent: z.literal(false), spouseDeathDate: z.null(),
  }),
});
const jointWageWorkpaper = workpaperSchema.omit({ originalW2: true, onlyOrdinaryWagesAndWithholdingConfirmed: true }).extend({
  originalW2s: z.array(employerOriginal).min(1).max(2), jointWagesOnlyConfirmed: z.literal(true),
  bothSpousesAgreeToFile: z.literal(true),
});

const ordinaryJointWageWorkpaper = jointWageWorkpaper.extend({
  noIncomeSpouse: z.enum(["primary", "spouse"]).optional(),
  retirementPlans: z.strictObject({primary: Traditional401kWorkpaperSchema.optional(), spouse: Traditional401kWorkpaperSchema.optional()}).optional(),
});

const jointDividendSources = jointWageSources.extend({
  w2s: z.tuple([twoEmployerW2]), dividend: JointQualifiedDividendSchema,
  scheduleBPartThree: DomesticScheduleBAnswersSchema.optional(),
});
const jointDividendWorkpaper = jointWageWorkpaper.omit({ jointWagesOnlyConfirmed: true }).extend({
  taxYear: z.literal(2025), originalW2s: z.tuple([employerOriginal]),
  onlyDomesticDividendsAndWagesConfirmed: z.literal(true), holdingPeriodAndNoRelatedPaymentsConfirmed: z.literal(true),
  noOtherScheduleBTriggersConfirmed: z.literal(true),
  dividendWithholdingRecipientLastFour: z.string().regex(/^\d{4}$/u).optional(),
  originalDividend: z.strictObject({ sourceReference: reference, taxpayerSsn: ssn, record: JointQualifiedDividendSchema }),
});

const jointBankSources = jointWageSources.extend({
  bankInterest: JointOrdinaryBankInterestSchema,
  scheduleBPartThree: DomesticScheduleBAnswersSchema.optional(),
});
const jointBankOriginals = jointWageWorkpaper.omit({jointWagesOnlyConfirmed:true}).extend({
  spouseWithoutWages: z.enum(["primary", "spouse"]).optional(),
  spouseWithoutWagesIncome: z.enum(["none", "savings-interest"]).optional(),
  jointWagesAndInterestOnlyConfirmed: z.literal(true),
  noOtherScheduleBTriggersConfirmed: z.literal(true),
  originalInterest: z.strictObject({
    sourceReference: reference, recipientName: reference, recipientLastFour: z.string().regex(/^\d{4}$/u), record: JointOrdinaryBankInterestSchema,
  }),
});

const jointFamilySources = jointWageSources.extend({
  taxpayer: TaxpayerSchema.strict().safeExtend({ dependents: z.tuple([DependentSchema.strict()]) }),
});
const jointFamilyWorkpaper = jointWageWorkpaper.omit({
  jointWagesOnlyConfirmed: true, noQualifyingEicChildConfirmed: true, noOtherTaxDeductionsCreditsOrPaymentsConfirmed: true,
}).extend({
  ordinaryWagesAndChildCreditOnly: z.literal(true),
  childRecord: z.strictObject({
    sourceTaxYear: supportedYear, sourceReference: reference, firstName: reference, lastName: reference,
    ssn, dateOfBirth: reference, relationship: z.enum(["Son", "Daughter"]),
    sharedUsHomeConfirmed: z.literal(true), dependencyTestsConfirmed: z.literal(true), noForm8862Required: z.literal(true),
    fullTimeStudent: z.boolean(), permanentlyDisabled: z.boolean(),
  }),
});

const jointFamilyBankSources = jointFamilySources.extend({
  w2s: z.tuple([twoEmployerW2, twoEmployerW2]),
  bankInterest: JointOrdinaryBankInterestSchema, scheduleBPartThree: DomesticScheduleBAnswersSchema.optional(),
});
const jointFamilyBankWorkpaper = jointFamilyWorkpaper.omit({ ordinaryWagesAndChildCreditOnly: true }).extend({
  jointWagesInterestAndChildCreditConfirmed: z.literal(true),
  ...jointBankOriginals.pick({ noOtherScheduleBTriggersConfirmed: true, originalInterest: true }).shape,
});

const jointDaycareSources = jointFamilySources.extend({w2s: z.tuple([twoEmployerW2, twoEmployerW2]), dependentCare: JointDaycareFacts});
const jointDaycareWorkpaper = jointFamilyWorkpaper.omit({ordinaryWagesAndChildCreditOnly:true}).extend({daycareReceipt: DaycareReceipt});

const jointTwoChildSources = jointFamilySources.extend({
  taxpayer: TaxpayerSchema.strict().safeExtend({ dependents: z.tuple([DependentSchema.strict(), DependentSchema.strict()]) }),
});
const jointTwoChildWorkpaper = jointFamilyWorkpaper.extend({ secondChildRecord: jointFamilyWorkpaper.shape.childRecord });

const headHouseholdSources = jointFamilySources.extend({
  w2s: z.tuple([twoEmployerW2]), standardDeductionFacts: sourcesSchema.shape.standardDeductionFacts,
});
const headHouseholdWorkpaper = jointFamilyWorkpaper.omit({ bothSpousesAgreeToFile: true }).extend({
  originalW2s: z.tuple([employerOriginal]),
  homeRecord: z.strictObject({ sourceReference: reference, unmarriedAtYearEnd: z.literal(true), totalCost: dollarsAndCents, paidByTaxpayer: dollarsAndCents }),
});
const daycareSources = headHouseholdSources.extend({ dependentCare: OrdinaryDaycareFacts, dependentCareBenefits: DaycareEmployeeBenefits.optional() });
const daycareWorkpaper = headHouseholdWorkpaper.omit({ ordinaryWagesAndChildCreditOnly: true }).extend({ daycareReceipt: DaycareReceipt });
const refundableJointSources = jointFamilySources.extend({ refundableChild: RefundableChildSources });
const refundableJointWorkpaper = jointFamilyWorkpaper.omit({ ordinaryWagesAndChildCreditOnly: true, coveredCredits: true }).extend({
  noIncomeSpouse: z.enum(["primary","spouse"]).optional(), onlyWagesAndRefundableFamilyCreditsConfirmed: z.literal(true),
});
const refundableHeadSources = headHouseholdSources.extend({ refundableChild: RefundableChildSources });
const refundableHeadWorkpaper = headHouseholdWorkpaper.omit({ ordinaryWagesAndChildCreditOnly: true, coveredCredits: true })
  .extend({ onlyWagesAndRefundableFamilyCreditsConfirmed: z.literal(true) });

type ProjectedWageSources = z.output<typeof sourcesSchema> | z.output<typeof twoW2Sources> | z.output<typeof jointWageSources> | z.output<typeof headHouseholdSources>;

const classroomSchool = EducatorExpenseSourceSchema.shape.schools.unwrap().element.strict().extend({
  role: z.literal("teacher"), level: z.literal("k12"), schoolEligible: z.literal(true),
});
const classroomReceipt = EducatorExpenseSourceSchema.shape.expenses.unwrap().element.strict().extend({
  category: z.literal("classroom"), amount: dollarsAndCents,
  ordinaryAndNecessary: z.literal(true), qualifyingUse: z.literal(true),
  healthOrPhysicalEducation: z.literal(false), deductedElsewhere: z.literal(false),
  itemizedReimbursements: originalZero, itemizedTaxFreeFunding: originalZero,
});
const educatorExpenseSchema = EducatorExpenseSourceSchema.omit({ savingsBondReductionMethod: true }).strict().extend({
  taxYear: supportedYear, accountHolder: z.literal("primary"), sourceFactsConfirmed: z.literal(true),
  schools: z.array(classroomSchool).length(1), expenses: z.array(classroomReceipt).min(1),
  reimbursementsNotInWages: originalZero, excludedSavingsBondInterest: originalZero,
  nontaxableQualifiedTuitionProgramAmount: originalZero, nontaxableCoverdellEarnings: originalZero,
});
const educatorSourcesSchema = sourcesSchema.extend({ educatorExpenseSource: educatorExpenseSchema });
const educatorWorkpaperSchema = workpaperSchema.omit({ onlyOrdinaryWagesAndWithholdingConfirmed: true }).extend({
  onlyOrdinaryWagesWithholdingAndEducatorExpenseConfirmed: z.literal(true),
  originalEducatorExpense: z.strictObject({ sourceReference: reference, taxpayerSsn: ssn, record: educatorExpenseSchema }),
});

const loanWorksheet = StudentLoanInterestFactsSchema.strict().extend({
  sourceFactsConfirmed: z.literal(true), primaryClaimedAsDependent: z.literal(false),
  puertoRicoIncomeExclusion: originalZero, americanSamoaIncomeExclusion: originalZero,
  loans: z.tuple([StudentLoanInterestFactsSchema.shape.loans.unwrap().element.strict().extend({
    sourceKind: z.literal("form1098e"), accountHolder: z.literal("primary"),
  })]),
});
const loanStatement = Form1098ESchema.strict().extend({ sourceId: reference, accountHolder: z.literal("primary") });
const employerHsaSources = sourcesSchema.extend({ employerHsa: EmployerHsaFacts.strict() });
const employerHsaWorkpaper = workpaperSchema.omit({ onlyOrdinaryWagesAndWithholdingConfirmed: true }).extend({
  onlyWagesAndEmployerHsaConfirmed: z.literal(true),
});
export function digestOrdinaryEmployerHsaSources(raw: unknown) {
  return sourceDigest(employerHsaSources.parse(raw));
}
export function calculateOrdinaryW2WithEmployerHsa(raw: unknown, original: unknown, observedThrough: string) {
  const sources = employerHsaSources.parse(raw), workpaper = employerHsaWorkpaper.parse(original);
  if (sources.employerHsa.personalDeposit?.reference === workpaper.originalW2.sourceReference) {
    throw new Error("Use the personal HSA deposit record separately from the employer W-2.");
  }
  const form8889 = calculateEmployerHsa(sources.taxpayer, sources.w2, sources.employerHsa, observedThrough);
  const personalHsa = form8889.line13.gt(0) ? roundDollar(form8889.line13) : undefined;
  const form1040 = projectOrdinaryW2(sources, workpaper, observedThrough, { employerHsa: true, personalHsa });
  const schedule1 = personalHsa && {lines: {"9":"0","10":"0","11":"0","13":personalHsa.toFixed(0),"25":"0","26":personalHsa.toFixed(0)}};
  return {form1040, form8889, schedule1};
}

const studentLoanSources = sourcesSchema.extend({ studentLoan: z.strictObject({ facts: loanWorksheet, form: loanStatement }) });
const studentLoanWorkpaper = workpaperSchema.omit({ onlyOrdinaryWagesAndWithholdingConfirmed: true, noOtherTaxDeductionsCreditsOrPaymentsConfirmed: true }).extend({
  onlyWagesAndStudentLoanConfirmed: z.literal(true),
  originalStudentLoan: z.strictObject({ taxpayerSsn: ssn, record: studentLoanSources.shape.studentLoan }),
});

export function digestOrdinaryStudentLoanSources(raw: unknown) {
  return sourceDigest(studentLoanSources.parse(raw));
}

export function calculateOrdinaryW2WithStudentLoan(rawSources: unknown, rawOriginals: unknown, observedThrough: string) {
  const sources = studentLoanSources.parse(rawSources);
  const originals = studentLoanWorkpaper.parse(rawOriginals);
  const { form, facts } = sources.studentLoan;
  const year = originals.taxYear;
  if (originals.originalStudentLoan.taxpayerSsn !== ssn.parse(sources.taxpayer.primary.ssn) ||
      JSON.stringify(sources.studentLoan) !== JSON.stringify(originals.originalStudentLoan.record) ||
      form.sourceId === originals.originalW2.sourceReference || form.taxYear !== year) {
    throw new Error("Check the original 1098-E borrower, year, and amounts against this return.");
  }
  assertObservedStudentLoanOriginations(facts.loans, observedThrough);
  const worksheet = calculateStudentLoanInterestDeduction({taxYear: year, filingStatus: "single", forms: [form], facts,
    modifiedAgi: roundDollar(d(sources.w2.wages))});
  if (!worksheet.calculationComplete) throw new Error("Complete the student loan interest worksheet.");
  const adjustment = roundDollar(worksheet.deduction);
  const form1040 = projectOrdinaryW2(sources, originals, observedThrough, {studentLoan: adjustment});
  return {form1040, schedule1: {lines: {"9":"0", "10":"0", "11":"0", "21":adjustment.toFixed(), "25":"0", "26":adjustment.toFixed()}}};
}

const sideBusinessSources = sourcesSchema.extend({ sideBusiness: SideBusinessRecords });
const sideBusinessOriginals = workpaperSchema.omit({ onlyOrdinaryWagesAndWithholdingConfirmed:true, noOtherTaxDeductionsCreditsOrPaymentsConfirmed:true })
  .extend({ sideBusiness: SideBusinessProof });
export function digestOrdinarySideBusinessSources(raw:unknown) {
  return sourceDigest(sideBusinessSources.parse(raw));
}
export function calculateOrdinaryW2WithSideBusiness(raw:unknown, original:unknown, observedThrough:string) {
  const sources = sideBusinessSources.parse(raw), proof = sideBusinessOriginals.parse(original);
  const base = projectOrdinaryW2(sources,proof,observedThrough);
  return calculateOrdinarySideBusiness(sources.taxpayer,sources.w2,sources.sideBusiness,proof.sideBusiness,
    proof.originalW2.sourceReference,observedThrough,base,proof.fullRefundRequested);
}

const coveredStockStatement = z.strictObject({
  taxYear: supportedYear, accountHolder: z.literal("primary"), broker: reference, payerTin: ein,
  accountReference: reference, statementReference: reference, recipientLastFour: z.string().regex(/^\d{4}$/u),
  description: reference, acquired: z.string().refine(isActualDate), sold: z.string().refine(isActualDate),
  proceeds: dollarsAndCents, costBasis: dollarsAndCents, basisReportedToIRS: z.literal(true),
  holdingPeriod: z.literal("long"), ordinaryBoxChecked: z.literal(false), qofBoxChecked: z.literal(false),
  marketDiscount: originalZero, washSaleDisallowed: originalZero, federalWithheld: originalZero, stateWithheld: originalZero,
  adjustmentsRequired: z.literal(false),
});
const coveredStockSources = sourcesSchema.extend({ stockSale: coveredStockStatement });
const coveredStockWorkpaper = workpaperSchema.omit({ onlyOrdinaryWagesAndWithholdingConfirmed: true }).extend({
  originalStockSale: coveredStockStatement, onlyWagesAndCoveredSaleConfirmed: z.literal(true),
  noCapitalLossCarryoverConfirmed: z.literal(true), noQofElectionConfirmed: z.literal(true),
  deductibleLossConfirmed: z.boolean().optional(),
});

const dividendSources = sourcesSchema.extend({ dividend: OrdinaryQualifiedDividendSchema, bankInterest: BankInterestCopyBSchema.optional(), scheduleBPartThree: DomesticScheduleBAnswersSchema.optional() });
const dividendEvidence = workpaperSchema.omit({onlyOrdinaryWagesAndWithholdingConfirmed:true}).extend({
  holdingPeriodAndNoRelatedPaymentsConfirmed:z.literal(true).optional(),
  capitalDistributionException:CapitalDistributionExceptionSchema.optional(),
  dividendWithholdingRecipientLastFour: z.string().regex(/^\d{4}$/u).optional(),
  originalDividend:z.strictObject({sourceReference:reference, taxpayerSsn:ssn, record:OrdinaryQualifiedDividendSchema}),
});
const dividendOriginals = z.union([
  dividendEvidence.extend({onlyDomesticDividendsAndWagesConfirmed:z.literal(true)}),
  dividendEvidence.extend({onlyDomesticInterestDividendsAndWagesConfirmed:z.literal(true),
    noOtherScheduleBTriggersConfirmed:z.literal(true), originalInterest:interestEvidence.extend({record:BankInterestCopyBSchema}),
    combinedFundBankRecipientLastFour:z.string().regex(/^\d{4}$/u).optional()}),
]).refine(proof => d(proof.originalDividend.record.qualifiedDividends).isZero() || proof.holdingPeriodAndNoRelatedPaymentsConfirmed === true,
  "Confirm the holding period and related-payment facts for the reported qualified dividends.");

const bankSourcesSchema = sourcesSchema.extend({bankInterest: SingleFilerBankInterestSchema, secondBankInterest: OrdinaryBankInterestSchema.optional(), scheduleBPartThree: DomesticScheduleBAnswersSchema.optional()});
const bankWorkpaperSchema = workpaperSchema.omit({onlyOrdinaryWagesAndWithholdingConfirmed: true}).extend({
  traditional401k: Traditional401kWorkpaperSchema.optional(),
  onlyWagesAndDomesticBankInterestConfirmed: z.literal(true),
  noScheduleBTriggersConfirmed: z.literal(true).optional(),
  noOtherScheduleBTriggersConfirmed: z.literal(true).optional(),
  originalInterest: interestEvidence.extend({record: SingleFilerBankInterestSchema}),
  secondOriginalInterest: interestEvidence.optional(),
  twoBankStatementsConfirmed: z.literal(true).optional(),
  treasuryInterest: TreasuryInterestReportingSchema.optional(),
  cdPenalty: BankCdPenaltyReportingSchema.optional(),
  bankWithholdingRecipientLastFour: z.string().regex(/^\d{4}$/u).optional(),
});

const unemploymentStatement = z.strictObject({
  sourceId: reference, accountReference: reference, payer: reference, payerTin: ein,
  taxYear: supportedYear, sourceFormRevision: z.enum(["2024-03", "2026-12"]), accountHolder: z.literal("primary"),
  sourceFactsComplete: z.literal(true).optional(), sourceFactsConfirmed: z.literal(true),
  actualReceiptConfirmed: z.literal(true), additionalWorksheetRequired: z.literal(false), programType: z.literal("government-unemployment"),
  unemploymentCompensation: dollarsAndCents.refine(value => d(value).gt(0)), federalWithheld: dollarsAndCents,
  stateOrLocalTaxRefund: originalZero, stateLocalIncomeTaxRefund: originalZero.optional(), rtaaPayments: originalZero,
  taxableGrants: originalZero, agriculturePayments: originalZero, marketGain: originalZero, familyLeaveBenefits: originalZero.optional(),
  tradeOrBusinessRefund: z.literal(false), currentYearRepaid: originalZero, priorYearRepaid: originalZero,
  unrecoveredAfterTaxContributions: originalZero, stateTaxReporting: z.literal("none"), stateWithheld: originalZero,
}).refine(s => s.taxYear === 2025 ? s.sourceFormRevision === "2024-03" && s.familyLeaveBenefits === undefined
  : s.sourceFormRevision === "2026-12" && s.familyLeaveBenefits !== undefined);
const unemploymentSources = sourcesSchema.extend({ unemployment: unemploymentStatement });
const unemploymentWorkpaper = workpaperSchema.omit({ onlyOrdinaryWagesAndWithholdingConfirmed: true }).extend({
  onlyWagesAndGovernmentUnemploymentConfirmed: z.literal(true),
  originalGovernment: z.strictObject({ sourceReference: reference, taxpayerSsn: ssn, record: unemploymentStatement }),
});

const OrdinaryW2BlindnessEvidence = z.enum(["total", "statement-kept"]);

const ordinaryWageWorkpaper = workpaperSchema.extend({
  blindnessEvidence: OrdinaryW2BlindnessEvidence.optional(),
  dependentStudent: DependentStudentEvidence.optional(),
  traditional401k: Traditional401kWorkpaperSchema.optional(), minimumTax: OrdinaryW2MinimumTaxSchema.optional(),
});

export type OrdinaryW2Form1040Sources = z.input<typeof sourcesSchema>;
export type OrdinaryW2Form1040Workpaper = z.input<typeof ordinaryWageWorkpaper>;
export type OrdinaryW2EducatorForm1040Sources = z.input<typeof educatorSourcesSchema>;
export type OrdinaryW2EducatorForm1040Workpaper = z.input<typeof educatorWorkpaperSchema>;
type OrdinaryW2Form1040Line =
  | "7a" | "4b" | "5b" | "6a" | "6b" | "12f" | "13a" | "13b"
  | "1a" | "1z" | "2b" | "3a" | "3b" | "8" | "9" | "10" | "11a" | "11b" | "12e" | "14" | "15" | "16" | "17" | "18" | "19" | "20" | "21" | "22" | "23"
  | "24" | "24a" | "24b" | "24c" | "25a" | "25b" | "25c" | "25d" | "26" | "27a" | "28" | "29" | "30" | "31"
  | "32" | "32a" | "32b" | "32c" | "33" | "34" | "35a" | "36" | "37";
export interface OrdinaryW2Form1040Result {
  primaryClaimedAsDependent?: true;
  primaryBlind?: true;
  noChildEicDueToAge?: true;
  scheduleDNotRequired?: true;
  taxYear: 2025 | 2026;
  authority: {
    annualInstructions: "final" | "awaiting-final";
    taxTable: RegularIncomeTaxSource;
    regularTaxMethod?: "computation-worksheet" | "qualified-dividends" | "schedule-d";
  };
  lines: Readonly<Partial<Record<OrdinaryW2Form1040Line, string | undefined>>>;
}

export interface OrdinaryW2EducatorForm1040Result {
  form1040: OrdinaryW2Form1040Result;
  schedule1: { lines: Readonly<Record<"9" | "10" | "11" | "25" | "26", string>> };
}


function normalizeName(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/gu, " ").toUpperCase();
}

function readSources(rawSources: unknown) {
  const sources = sourcesSchema.safeParse(rawSources);
  if (!sources.success) throw new Error("Form 1040 requires actual ordinary taxpayer and W-2 sources.");
  return sources.data;
}

function readEducatorSources(rawSources: unknown) {
  const sources = educatorSourcesSchema.safeParse(rawSources);
  if (!sources.success) throw new Error("Form 1040 requires the confirmed educator, payroll and classroom receipts.");
  return sources.data;
}

function sourceDigest(sources: ProjectedWageSources): string {
  return bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(sources))));
}

/** Bind a privately retained workpaper to the current schema-normalized source facts. */
export function digestOrdinaryW2Form1040Sources(rawSources: unknown): string {
  return sourceDigest(readSources(rawSources));
}

/** Bind both the W-2 and educator evidence before preparing the paired calculation. */
export function digestOrdinaryW2EducatorForm1040Sources(rawSources: unknown): string {
  return sourceDigest(readEducatorSources(rawSources));
}

export function digestCoveredStockSaleSources(raw: unknown) {
  return sourceDigest(coveredStockSources.parse(raw));
}

export function calculateOrdinaryW2WithStockSale(raw: unknown, original: unknown, observedThrough: string) {
  const sources = coveredStockSources.parse(raw);
  const workpaper = coveredStockWorkpaper.parse(original);
  const sale = sources.stockSale;
  const anniversary = String(Number(sale.acquired.slice(0, 4)) + 1) + sale.acquired.slice(4);
  if (JSON.stringify(sale) !== JSON.stringify(workpaper.originalStockSale) ||
      sale.statementReference === workpaper.originalW2.sourceReference ||
      sale.recipientLastFour !== sources.taxpayer.primary.ssn.slice(-4) || sale.taxYear !== workpaper.taxYear ||
      !sale.sold.startsWith(String(sale.taxYear) + "-") || !isActualDate(observedThrough) ||
      sale.sold > observedThrough || sale.sold <= anniversary) {
    throw new Error("Reconcile the covered stock sale dates, owner and proceeds against the original Form 1099-B.");
  }
  const proceeds = d(sale.proceeds);
  const basis = d(sale.costBasis);
  if (proceeds.lt(basis)) {
    const washSaleEnd = new Date(sale.sold + "T00:00:00Z");
    washSaleEnd.setUTCDate(washSaleEnd.getUTCDate() + 30);
    if (observedThrough <= washSaleEnd.toISOString().slice(0, 10)) {
      throw new Error("The 30-day period after the loss sale must end before checking for replacement shares.");
    }
    if (!workpaper.deductibleLossConfirmed) {
      throw new Error("Check related-party sales and wash sales across all accounts before deducting this loss.");
    }
  }
  const reportedProceeds = roundDollar(proceeds);
  const reportedBasis = roundDollar(basis);
  const gain = reportedProceeds.minus(reportedBasis);
  if (gain.lt(0)) {
    const constants = sale.taxYear === 2025 ? getConstants(2025) : FEDERAL_2026_CONSTANTS;
    const taxableBeforeLoss = roundDollar(d(sources.w2.wages)).minus(constants.standardDeduction.single);
    if (gain.abs().gt(constants.capitalLossLimit) || taxableBeforeLoss.plus(gain).lt(0)) {
      throw new Error("This sale requires a capital loss carryover. The paper return supports losses up to $3,000 fully absorbed by taxable income.");
    }
  }
  const form1040 = projectOrdinaryW2(sources, workpaper, observedThrough, { longTermCapitalGain: gain });
  const scheduleD = { proceeds: reportedProceeds.toFixed(), costBasis: reportedBasis.toFixed(), gain: gain.toFixed() };
  // Line 16 of an attached Schedule D also transfers an explicit zero to Form 1040.
  return { form1040: { ...form1040, lines: { ...form1040.lines, "7a": scheduleD.gain } }, scheduleD };
}

export function digestQualifiedDividendSources(raw: unknown) {
  return sourceDigest(dividendSources.parse(raw));
}

export function calculateOrdinaryW2WithQualifiedDividends(raw: unknown, original: unknown, observedThrough: string) {
  const sources = dividendSources.parse(raw), workpaper = dividendOriginals.parse(original);
  const row = sources.dividend, proof = workpaper.originalDividend;
  const bank = sources.bankInterest;
  const interestProof = "originalInterest" in workpaper ? workpaper.originalInterest : undefined;
  if (Boolean(bank) !== Boolean(interestProof) || (bank && interestProof && (
    bank.taxYear !== workpaper.taxYear ||
    interestProof.taxpayerSsn !== sources.taxpayer.primary.ssn.replaceAll("-", "") ||
    new Set([interestProof.sourceReference, proof.sourceReference, workpaper.originalW2.sourceReference]).size !== 3 ||
    JSON.stringify(interestProof.record) !== JSON.stringify(bank)))) {
    throw new Error("Reconcile the bank statement, dividend statement and W-2 to the same taxpayer and year.");
  }
  const scheduleRequired = exceedsScheduleBIncomeThreshold(row.ordinaryDividends) || Boolean(bank && exceedsScheduleBIncomeThreshold(bank.interestIncome));
  if (scheduleRequired !== Boolean(sources.scheduleBPartThree)) {
    throw new Error("Review the Schedule B threshold and actual foreign account and trust answers for these dividends.");
  }
  if (row.taxYear !== workpaper.taxYear || proof.sourceReference !== row.originalStatementReference ||
      proof.sourceReference === workpaper.originalW2.sourceReference || proof.taxpayerSsn !== sources.taxpayer.primary.ssn.replaceAll("-", "") ||
      JSON.stringify(proof.record) !== JSON.stringify(row)) throw new Error("Reconcile the original dividend statement with the taxpayer and year.");
  const dividendWithheld = d(row.federalWithheld);
  if (dividendWithheld.gt(0) && workpaper.dividendWithholdingRecipientLastFour !== proof.taxpayerSsn.slice(-4)) {
    throw new Error("Match the recipient on the original Form 1099-DIV showing federal withholding.");
  }
  const gain = d(row.totalCapitalGainDistributions);
  const exception = workpaper.capitalDistributionException;
  const bankRecipient = "combinedFundBankRecipientLastFour" in workpaper ? workpaper.combinedFundBankRecipientLastFour : undefined;
  const bankWithholding = d(bank?.federalWithheld);
  if (bank && (exception || bankWithholding.gt(0))) {
    if (!bank.payerTin || !bank.accountReference || !interestProof || bankRecipient !== interestProof.taxpayerSsn.slice(-4)) {
      throw new Error("Match the original bank statement payer, account, and recipient to the combined bank and fund return.");
    }
  } else if (bankRecipient !== undefined) {
    throw new Error("Reconcile the bank recipient with the current capital gain and interest sources.");
  }
  if (gain.gt(0) !== Boolean(exception) || (exception && exception.statementRecipientLastFour !== proof.taxpayerSsn.slice(-4))) {
    throw new Error("Review the original fund distribution, all capital gains and losses, and the opportunity fund deferral decision.");
  }
  const qualified = resolveDirectQualifiedDividend(row,{taxYear:row.taxYear, filingStatus:"single",spousePresent:false,asOfDate:observedThrough}).amount;
  if (!qualified.eq(row.qualifiedDividends)) throw new Error("Check the original qualified dividend and lot records.");
  const result = projectOrdinaryW2(sources, workpaper, observedThrough, {
    dividend: {ordinary: d(row.ordinaryDividends), qualified, withheld: dividendWithheld}, bankWithheld: bankWithholding, longTermCapitalGain: gain, bankInterest: bank && d(bank.interestIncome),
  });
  return {...result, ...(exception ? {scheduleDNotRequired: true as const} : {})};
}

export function digestBankInterestForm1040Sources(rawSources: unknown): string {
  return sourceDigest(bankSourcesSchema.parse(rawSources));
}

export function calculateOrdinaryW2WithBankInterest(rawSources: unknown, rawWorkpaper: unknown, observedThrough: string) {
  const sources = bankSourcesSchema.parse(rawSources);
  const originals = bankWorkpaperSchema.parse(rawWorkpaper);
  const record = originals.originalInterest;
  const second = sources.secondBankInterest;
  const secondProof = originals.secondOriginalInterest;
  if (Boolean(second) !== Boolean(secondProof) || Boolean(second) !== Boolean(originals.twoBankStatementsConfirmed)) {
    throw new Error("Reconcile both original bank statements.");
  }
  if (second && secondProof) {
    const first = OrdinaryBankInterestSchema.parse(sources.bankInterest);
    const references = [originals.originalW2.sourceReference, record.sourceReference, secondProof.sourceReference];
    if (originals.traditional401k) references.push(originals.traditional401k.planSourceReference);
    if (!bankStatementPayerCount(first, second) ||
        new Set(references.map(ref => ref.toLowerCase())).size !== references.length ||
        second.taxYear !== originals.taxYear || secondProof.taxpayerSsn !== record.taxpayerSsn ||
        JSON.stringify(secondProof.record) !== JSON.stringify(second)) {
      throw new Error("Match each original to its own bank, account, tax year and recipient.");
    }
  }
  const taxableInterest = taxableStatementInterest(sources.bankInterest).plus(second?.interestIncome ?? "0");
  const bankWithheld = d(sources.bankInterest.federalWithheld);
  if (bankWithheld.gt(0) && originals.bankWithholdingRecipientLastFour !== record.taxpayerSsn.slice(-4)) {
    throw new Error("Match the owner of the original Form 1099-INT Box 4 withholding.");
  }
  const penalty = d(sources.bankInterest.earlyWithdrawalPenalty);
  if (penalty.gt(0) !== Boolean(originals.cdPenalty) || (originals.cdPenalty &&
      originals.cdPenalty.recipientTinLastFour !== sources.taxpayer.primary.ssn.slice(-4))) {
    throw new Error("Confirm the recipient and the bank CD early withdrawal penalty on the original Form 1099-INT Box 2.");
  }
  const hasTreasuryInterest = d(sources.bankInterest.usSavingsBondInterest).gt(0);
  if (hasTreasuryInterest !== Boolean(originals.treasuryInterest) || (originals.treasuryInterest &&
      originals.treasuryInterest.recipientTinLastFour !== sources.taxpayer.primary.ssn.slice(-4))) {
    throw new Error("Match the original Box 3 recipient and confirm the full interest is taxable this year.");
  }
  const needsSchedule = exceedsScheduleBIncomeThreshold(taxableInterest.toFixed());
  if (needsSchedule ? !sources.scheduleBPartThree || !originals.noOtherScheduleBTriggersConfirmed || originals.noScheduleBTriggersConfirmed
    : !originals.noScheduleBTriggersConfirmed || originals.noOtherScheduleBTriggersConfirmed || sources.scheduleBPartThree) {
    throw new Error("Confirm the Schedule B threshold and the taxpayer's actual foreign account and foreign trust answers.");
  }
  if (record.sourceReference === originals.originalW2.sourceReference ||
      record.taxpayerSsn !== sources.taxpayer.primary.ssn.replaceAll("-", "") ||
      sources.bankInterest.taxYear !== originals.taxYear || JSON.stringify(record.record) !== JSON.stringify(sources.bankInterest)) {
    throw new Error("Reconcile the bank statement with the actual taxpayer, year and interest source.");
  }
  if (originals.traditional401k) {
    if (originals.traditional401k.planSourceReference === record.sourceReference) {
      throw new Error("Identify the employer plan record separately from the bank statement.");
    }
    verifyOrdinaryW2TraditionalDeferral(originals.taxYear, sources.w2.wages, sources.w2,
      originals.originalW2.sourceReference, originals.traditional401k);
  }
  const form1040 = projectOrdinaryW2(sources, originals, observedThrough, {
    bankInterest: taxableInterest, bankWithheld, earlyWithdrawalPenalty: penalty.gt(0) ? roundDollar(penalty) : undefined,
    traditionalDeferral: Boolean(originals.traditional401k),
  });
  if (originals.traditional401k) requireZeroSaverCreditRate(d(form1040.lines["11b"]), originals.taxYear);
  const adjustment = form1040.lines["10"];
  const schedule1 = penalty.gt(0) ? { lines: { "9": "0", "10": "0", "11": "0", "18": adjustment, "25": "0", "26": adjustment } } : undefined;
  return { ...form1040, schedule1 };
}

export function digestOrdinaryUnemploymentSources(raw: unknown): string {
  return sourceDigest(unemploymentSources.parse(raw));
}

export function calculateOrdinaryW2WithUnemployment(rawSources: unknown, rawWorkpaper: unknown, observedThrough: string) {
  const sources = unemploymentSources.parse(rawSources);
  const work = unemploymentWorkpaper.parse(rawWorkpaper);
  const original = work.originalGovernment;
  if (work.taxYear !== sources.unemployment.taxYear || original.taxpayerSsn !== sources.taxpayer.primary.ssn.replaceAll("-", "") ||
      original.sourceReference === work.originalW2.sourceReference || JSON.stringify(original.record) !== JSON.stringify(sources.unemployment)) {
    throw new Error("Reconcile the original government unemployment statement with the taxpayer, year and confirmed payment.");
  }
  const government = calculateForm1099G([Form1099GSchema.parse(sources.unemployment)], work.taxYear, "single");
  if (!government.sourceFactsVerified || !government.taxableUnemployment.eq(sources.unemployment.unemploymentCompensation) ||
      government.federalWithheld.gt(government.taxableUnemployment)) throw new Error("Review government benefits and withholding before preparing this return.");
  const form1040 = projectOrdinaryW2(sources, work, observedThrough, { government });
  const benefits = roundDollar(government.taxableUnemployment).toFixed();
  return { form1040, schedule1: { lines: { "7": benefits, "9": "0", "10": benefits, "11": "0", "25": "0", "26": "0" } } };
}

export function digestTwoOrdinaryW2Form1040Sources(rawSources: unknown): string {
  return sourceDigest(twoW2Sources.parse(rawSources));
}

export function calculateTwoOrdinaryW2Form1040(rawSources: unknown, rawWorkpaper: unknown, observedThrough: string): OrdinaryW2Form1040Result {
  const sources = twoW2Sources.parse(rawSources);
  const originals = twoW2Workpaper.parse(rawWorkpaper);
  const bank = sources.bankInterest;
  const proof = originals.bank?.originalInterest;
  if (bank) {
    if (!proof || originals.onlyTwoOrdinaryW2sAndWithholdingConfirmed || originals.traditional401k || originals.twoTraditional401kPlans ||
        proof.taxpayerSsn !== sources.taxpayer.primary.ssn.replaceAll("-", "") || bank.taxYear !== originals.taxYear ||
        JSON.stringify(proof.record) !== JSON.stringify(bank) ||
        originals.originalW2s.some(w2 => w2.sourceReference.toLowerCase() === proof.sourceReference.toLowerCase()) ||
        exceedsScheduleBIncomeThreshold(bank.interestIncome) !== Boolean(sources.scheduleBPartThree)) {
      throw new Error("Reconcile both employers, the bank statement recipient and the annual Schedule B answers.");
    }
  } else if (originals.bank || !originals.onlyTwoOrdinaryW2sAndWithholdingConfirmed || sources.scheduleBPartThree) {
    throw new Error("Confirm the current income sources from both employers and any bank statement.");
  }
  const [first, second] = sources.w2s;
  if (ein.parse(first.employer.ein) === ein.parse(second.employer.ein) ||
      originals.originalW2s[0].sourceReference === originals.originalW2s[1].sourceReference) {
    throw new Error("Reconcile separate W-2 originals from two different employers.");
  }
  const constants = originals.taxYear === 2025 ? getConstants(2025) : FEDERAL_2026_CONSTANTS;
  const employeeRate = constants.selfEmploymentTax.socialSecurityRate.div(2);
  const maximum = constants.selfEmploymentTax.socialSecurityWageBase.mul(employeeRate);
  if (d(first.socialSecurityWithheld).plus(second.socialSecurityWithheld).gt(maximum) ||
      sources.w2s.some(w2 => d(w2.socialSecurityWages).gt(constants.selfEmploymentTax.socialSecurityWageBase) ||
        d(w2.socialSecurityWithheld).gt(d(w2.socialSecurityWages).mul(employeeRate).toDecimalPlaces(2)))) {
    throw new Error("Review excess Social Security withholding before preparing this return.");
  }
  const plan = originals.traditional401k;
  if (plan) {
    const [firstPlan, secondPlan] = sources.w2s.map(w2 => ordinaryPlanPayrollFields.some(field => d(w2[field]).gt(0)));
    if (firstPlan === secondPlan || originals.originalW2s.some(original => original.sourceReference === plan.planSourceReference)) {
      throw new Error("Reconcile the annual plan statement separately from both W-2s and identify the one contributing employer.");
    }
    const employer = firstPlan ? 0 : 1;
    const w2 = sources.w2s[employer];
    verifyOrdinaryW2TraditionalDeferral(originals.taxYear, w2.wages, w2, originals.originalW2s[employer].sourceReference, plan);
  }
  const twoPlans = originals.twoTraditional401kPlans;
  if (twoPlans) {
    if (originals.taxYear !== 2026 || plan || sources.taxpayer.primary.dateOfBirth <= "1976-12-31") {
      throw new Error("The two-plan review supports a single taxpayer under 50 at the end of 2026 with two regular traditional 401(k)s.");
    }
    verifyTwoTraditional401kPlans(sources.w2s, [originals.originalW2s[0].sourceReference, originals.originalW2s[1].sourceReference], twoPlans);
  }
  const hasPlan = Boolean(plan || twoPlans);
  const result = projectOrdinaryW2(sources, originals, observedThrough, { traditionalDeferral: hasPlan, bankInterest: bank ? d(bank.interestIncome) : undefined });
  if (hasPlan) requireZeroSaverCreditRate(d(result.lines["11b"]), originals.taxYear);
  return result;
}

export function digestJointWageSources(raw: unknown) {
  return sourceDigest(jointWageSources.parse(raw));
}

export function calculateJointOrdinaryWageForm1040(rawSources: unknown, rawWorkpaper: unknown, observedThrough: string) {
  const sources = jointWageSources.parse(rawSources);
  const originals = ordinaryJointWageWorkpaper.parse(rawWorkpaper);
  const nonEarner = sources.w2s.length === 1 ? (sources.w2s[0].accountHolder === "primary" ? "spouse" : "primary") : undefined;
  if (originals.noIncomeSpouse !== nonEarner) {
    throw new Error("Confirm which spouse had no income and match the W-2 to the person who earned the wages.");
  }
  checkJointOriginals(sources, originals, observedThrough);
  const planReferences = new Set(originals.originalW2s.map(original => original.sourceReference));
  const hasPlan = Boolean(originals.retirementPlans?.primary || originals.retirementPlans?.spouse);
  for (const owner of ["primary", "spouse"] as const) {
    const index = sources.w2s.findIndex(w2 => w2.accountHolder === owner);
    const w2 = sources.w2s[index];
    const plan = originals.retirementPlans?.[owner];
    const contributes = w2 && ordinaryPlanPayrollFields.some(field => d(w2[field]).gt(0));
    if (Boolean(contributes) !== Boolean(plan) || (plan && planReferences.has(plan.planSourceReference))) {
      throw new Error("Match each contributing spouse’s W-2 to a separate annual retirement plan statement.");
    }
    if (plan) {
      verifyOrdinaryW2TraditionalDeferral(originals.taxYear, w2.wages, w2, originals.originalW2s[index].sourceReference, plan);
      planReferences.add(plan.planSourceReference);
    }
  }
  const result = projectOrdinaryW2(sources, originals, observedThrough, {joint: true, traditionalDeferral: hasPlan});
  if (hasPlan) requireZeroSaverCreditRate(d(result.lines["11b"]), originals.taxYear, "married_filing_jointly");
  return result;
}

export function digestJointBankInterestSources(raw: unknown) {
  return sourceDigest(jointBankSources.parse(raw));
}

export function calculateJointWagesWithBankInterest(raw: unknown, original: unknown, observedThrough: string) {
  const sources = jointBankSources.parse(raw), workpaper = jointBankOriginals.parse(original);
  checkJointOriginals(sources, workpaper, observedThrough);
  const spouseWithoutWages = sources.w2s.length === 1
    ? (sources.w2s[0].accountHolder === "primary" ? "spouse" : "primary") : undefined;
  const otherIncome = spouseWithoutWages && (sources.bankInterest.accountHolder === spouseWithoutWages ? "savings-interest" : "none");
  if (workpaper.spouseWithoutWages !== spouseWithoutWages || workpaper.spouseWithoutWagesIncome !== otherIncome) {
    throw new Error("Confirm who had no wages and whether that spouse received the savings interest.");
  }
  checkJointBankOriginal(sources, workpaper);
  return projectOrdinaryW2(sources, workpaper, observedThrough, {joint:true, bankInterest:d(sources.bankInterest.interestIncome)});
}

export function digestJointDividendSources(raw: unknown) {
  return sourceDigest(jointDividendSources.parse(raw));
}

export function calculateJointWageWithQualifiedDividend(raw: unknown, original: unknown, observedThrough: string) {
  const sources = jointDividendSources.parse(raw);
  const workpaper = jointDividendWorkpaper.parse(original);
  checkJointOriginals(sources, workpaper, observedThrough);
  const { dividend, taxpayer } = sources;
  const proof = workpaper.originalDividend;
  const recipient = dividend.accountHolder === "primary" ? taxpayer.primary : taxpayer.spouse;
  const withheld = d(dividend.federalWithheld);
  if (!recipient || taxpayer.dependents.length ||
      proof.taxpayerSsn !== ssn.parse(recipient.ssn) || proof.sourceReference !== dividend.originalStatementReference ||
      proof.sourceReference === workpaper.originalW2s[0].sourceReference ||
      JSON.stringify(proof.record) !== JSON.stringify(dividend) ||
      (withheld.gt(0) && workpaper.dividendWithholdingRecipientLastFour !== proof.taxpayerSsn.slice(-4)) ||
      exceedsScheduleBIncomeThreshold(dividend.ordinaryDividends) !== Boolean(sources.scheduleBPartThree)) {
    throw new Error("Reconcile the original dividend recipient, the W-2 and the annual Schedule B answers.");
  }
  const qualified = resolveDirectQualifiedDividend(dividend, {
    taxYear: dividend.taxYear, filingStatus: "married_filing_jointly", spousePresent: true, asOfDate: observedThrough,
  }).amount;
  if (!qualified.eq(dividend.qualifiedDividends)) throw new Error("Check the original qualified dividend and holding records.");
  return projectOrdinaryW2(sources, workpaper, observedThrough, {
    joint: true, dividend: { ordinary: d(dividend.ordinaryDividends), qualified, withheld },
  });
}

function checkJointBankOriginal(sources: z.output<typeof jointBankSources> | z.output<typeof jointFamilyBankSources>,
  workpaper: Pick<z.output<typeof jointBankOriginals>, "taxYear" | "originalInterest" | "originalW2s">) {
  const bank = sources.bankInterest, proof = workpaper.originalInterest;
  const recipient = bank.accountHolder === "primary" ? sources.taxpayer.primary : sources.taxpayer.spouse;
  const namedSpouses = [sources.taxpayer.primary,sources.taxpayer.spouse].filter(person => {
    if (!person || person.ssn.replaceAll("-", "").slice(-4) !== proof.recipientLastFour) return false;
    const given = normalizeName(person.firstName), surname = normalizeName(person.lastName);
    const printedName = normalizeName(proof.recipientName).replace(/\b(\p{L})\.(?=\s|$)/gu, "$1");
    return [given, given.replace(/\s+\p{L}\.?$/u,"")].some(name => name + " " + surname === printedName);
  });
  if (bank.taxYear !== workpaper.taxYear || !recipient ||
      namedSpouses.length !== 1 || namedSpouses[0] !== recipient ||
      JSON.stringify(proof.record) !== JSON.stringify(bank) ||
      new Set([proof.sourceReference, ...workpaper.originalW2s.map(row => row.sourceReference)]).size !== sources.w2s.length + 1 ||
      exceedsScheduleBIncomeThreshold(bank.interestIncome) !== Boolean(sources.scheduleBPartThree)) {
    throw new Error("Reconcile each W-2, the bank statement recipient and the annual Schedule B answers.");
  }

}

function checkJointOriginals(sources: z.output<typeof jointWageSources>, originals: Pick<z.output<typeof jointWageWorkpaper>, "taxYear" | "originalW2s">, observedThrough: string) {
  const { taxpayer, w2s } = sources;
  const spouse = taxpayer.spouse;
  if (taxpayer.filingStatus !== "married_filing_jointly" || !spouse || !ssn.safeParse(spouse.ssn).success ||
      ssn.parse(taxpayer.primary.ssn) === ssn.parse(spouse.ssn) || w2s.length !== originals.originalW2s.length ||
      new Set(w2s.map(w2 => w2.accountHolder)).size !== w2s.length ||
      new Set(originals.originalW2s.map(w2 => w2.sourceReference)).size !== w2s.length) {
    throw new Error("Confirm both spouses and a distinct W-2 for each wage earner.");
  }
  const constants = originals.taxYear === 2025 ? getConstants(2025) : FEDERAL_2026_CONSTANTS;
  const employeeRate = constants.selfEmploymentTax.socialSecurityRate.div(2);
  if ([taxpayer.primary, spouse].some(person => !isActualDate(person.dateOfBirth) ||
      person.dateOfBirth > observedThrough || person.dateOfBirth > `${originals.taxYear-18}-12-31` ||
      person.dateOfBirth <= `${originals.taxYear-64}-01-01`) ||
      w2s.some(w2 => d(w2.socialSecurityWages).gt(constants.selfEmploymentTax.socialSecurityWageBase) ||
        d(w2.socialSecurityWithheld).gt(d(w2.socialSecurityWages).mul(employeeRate).toDecimalPlaces(2)) ||
        d(w2.federalWithheld).gt(w2.wages))) {
    throw new Error("Review both spouses’ dates of birth and each original payroll statement.");
  }
}

export function digestJointFamilySources(raw: unknown) {
  return sourceDigest(jointFamilySources.parse(raw));
}

export function digestRefundableJointFamilySources(raw: unknown) {
  return sourceDigest(refundableJointSources.parse(raw));
}

export function digestJointFamilyBankSources(raw: unknown) {
  return sourceDigest(jointFamilyBankSources.parse(raw));
}

export function digestJointDaycareSources(raw: unknown) {
  return sourceDigest(jointDaycareSources.parse(raw));
}

export function calculateJointFamilyForm1040(
  rawSources: unknown, rawWorkpaper: unknown, observedThrough: string, reviewMode: "paper" | "estimate" = "paper",
) {
  const sources = z.union([refundableJointSources, jointFamilyBankSources, jointDaycareSources, jointFamilySources]).parse(rawSources);
  if ("refundableChild" in sources) {
    const originals = refundableJointWorkpaper.parse(rawWorkpaper);
    checkJointOriginals(sources, originals, observedThrough);
    const oneEarner = sources.w2s.length === 1;
    if (!oneEarner && (originals.taxYear !== 2026 || reviewMode !== "estimate")) {
      throw new Error("Refundable credits for two wage earners are available on the 2026 joint estimate only.");
    }
    const noIncomeSpouse = oneEarner ? (sources.w2s[0].accountHolder === "primary" ? "spouse" : "primary") : undefined;
    if (originals.noIncomeSpouse !== noIncomeSpouse) {
      throw new Error("Reconcile the original W-2s and identify the spouse who had no income only for a one-earner return.");
    }
    return calculateFamilyCredit(sources, originals, observedThrough, reviewMode === "estimate");
  }
  if ("bankInterest" in sources) {
    const originals = jointFamilyBankWorkpaper.parse(rawWorkpaper);
    checkJointOriginals(sources, originals, observedThrough);
    checkJointBankOriginal(sources, originals);
    if (originals.childRecord.sourceReference === originals.originalInterest.sourceReference) {
      throw new Error("Confirm separate bank and child records.");
    }
    return calculateFamilyCredit(sources, originals, observedThrough);
  }
  const originals = "dependentCare" in sources ? jointDaycareWorkpaper.parse(rawWorkpaper) : jointFamilyWorkpaper.parse(rawWorkpaper);
  checkJointOriginals(sources, originals, observedThrough);
  return calculateFamilyCredit(sources, originals, observedThrough);
}

export function digestJointTwoChildSources(raw: unknown) {
  return sourceDigest(jointTwoChildSources.parse(raw));
}

export function calculateJointTwoChildForm1040(rawSources: unknown, rawWorkpaper: unknown, observedThrough: string) {
  const sources = jointTwoChildSources.parse(rawSources);
  const originals = jointTwoChildWorkpaper.parse(rawWorkpaper);
  checkJointOriginals(sources, originals, observedThrough);
  return calculateFamilyCredit(sources, originals, observedThrough);
}

export function digestHeadOfHouseholdChildSources(raw: unknown) {
  return sourceDigest(headHouseholdSources.parse(raw));
}

export function digestDaycareHouseholdSources(raw: unknown) {
  return sourceDigest(daycareSources.parse(raw));
}

export function digestRefundableHeadHouseholdSources(raw: unknown) {
  return sourceDigest(refundableHeadSources.parse(raw));
}

export function calculateHeadOfHouseholdChildForm1040(
  rawSources: unknown, rawWorkpaper: unknown, observedThrough: string, reviewMode: "paper" | "estimate" = "paper",
) {
  const sources = z.union([daycareSources, refundableHeadSources, headHouseholdSources]).parse(rawSources);
  const originals = "dependentCare" in sources ? daycareWorkpaper.parse(rawWorkpaper) : "refundableChild" in sources ? refundableHeadWorkpaper.parse(rawWorkpaper) : headHouseholdWorkpaper.parse(rawWorkpaper);
  const { homeRecord: home } = originals;
  const { taxpayer } = sources;
  const total = d(home.totalCost);
  const paid = d(home.paidByTaxpayer);
  const w2 = sources.w2s[0];
  const constants = originals.taxYear === 2025 ? getConstants(2025) : FEDERAL_2026_CONSTANTS;
  if (taxpayer.filingStatus !== "head_of_household" || taxpayer.spouse || w2.accountHolder !== "primary" ||
      taxpayer.primary.dateOfBirth > `${originals.taxYear-18}-12-31` || taxpayer.primary.dateOfBirth <= `${originals.taxYear-64}-01-01` ||
      paid.gt(total) || paid.times(2).lte(total) || home.sourceReference === originals.originalW2s[0].sourceReference ||
      d(w2.socialSecurityWages).gt(constants.selfEmploymentTax.socialSecurityWageBase) ||
      d(w2.socialSecurityWithheld).gt(d(w2.socialSecurityWages).times(constants.selfEmploymentTax.socialSecurityRate).div(2).toDecimalPlaces(2))) {
    throw new Error("Review unmarried filing status, qualifying household costs, birth date and the original W-2.");
  }
  return calculateFamilyCredit(sources, originals, observedThrough, reviewMode === "estimate");
}

function calculateFamilyCredit(sources: z.output<typeof refundableJointSources> | z.output<typeof jointFamilyBankSources> | z.output<typeof jointDaycareSources> | z.output<typeof jointFamilySources> | z.output<typeof jointTwoChildSources> | z.output<typeof headHouseholdSources> | z.output<typeof refundableHeadSources> | z.output<typeof daycareSources>,
  originals: z.output<typeof refundableJointWorkpaper> | z.output<typeof jointFamilyBankWorkpaper> | z.output<typeof jointDaycareWorkpaper> | z.output<typeof jointFamilyWorkpaper> | z.output<typeof jointTwoChildWorkpaper> | z.output<typeof headHouseholdWorkpaper> | z.output<typeof refundableHeadWorkpaper> | z.output<typeof daycareWorkpaper>, observedThrough: string, oneChildEstimate = false) {
  const joint = sources.taxpayer.filingStatus === "married_filing_jointly";
  const { taxYear } = originals;
  const childRecords = "secondChildRecord" in originals ? [originals.childRecord, originals.secondChildRecord] : [originals.childRecord];
  const { taxpayer, w2s } = sources;
  const adults = [taxpayer.primary, ...(taxpayer.spouse ? [taxpayer.spouse] : [])];
  const identifiers = [...adults.map(adult => ssn.parse(adult.ssn)), ...childRecords.map(record => record.ssn)];
  if (new Set(identifiers).size !== identifiers.length || adults.some(person => !person.employmentValidSsnIssuedByDueDate)) {
    throw new Error("Reconcile the household’s distinct timely employment-valid SSNs.");
  }
  for (const [index,record] of childRecords.entries()) {
    const child = taxpayer.dependents[index];
    if (!child || record.sourceTaxYear !== taxYear || originals.originalW2s.some(w => w.sourceReference === record.sourceReference) ||
      ssn.parse(child.ssn) !== record.ssn ||
      normalizeName(child.firstName) !== normalizeName(record.firstName) || normalizeName(child.lastName) !== normalizeName(record.lastName) ||
      child.relationship !== "child" || child.dateOfBirth !== record.dateOfBirth || !isActualDate(child.dateOfBirth) ||
      child.dateOfBirth <= `${taxYear-17}-12-31` || child.dateOfBirth > observedThrough || child.dateOfBirth > `${taxYear}-12-31` ||
      child.monthsLivedWithYou <= 6 || !child.qualifiesForCTC || !child.ctcSsnEligible || child.qualifiesForODC || !child.qualifiesForEIC) {
      throw new Error("Reconcile the qualifying child’s age, identity, relationship and residency.");
    }
  }
  const wages = sumStrings(...w2s.map(w2 => w2.wages));
  const eicLimit = joint ? taxYear === 2025 ? (childRecords.length === 2 ? "64430" : "57554") : FEDERAL_2026_INDEXED.eitc.completedPhaseOutMFJ[childRecords.length]
    : taxYear === 2025 ? "50434" : FEDERAL_2026_INDEXED.eitc.completedPhaseOutSingleHoH[1];
  const refundable = "refundableChild" in sources ? sources.refundableChild : undefined;
  if (!refundable && wages.lt(eicLimit)) {
    throw new Error("Review the EIC when income falls below the annual filing-status limit.");
  }
  const regular = projectOrdinaryW2(sources, originals, observedThrough, { joint, bankInterest: "bankInterest" in sources ? d(sources.bankInterest.interestIncome) : undefined, headOfHousehold: !joint, allowEarnedIncomeCredit: Boolean(refundable), employeeDaycare: "dependentCareBenefits" in sources && Boolean(sources.dependentCareBenefits) });
  const agi = d(regular.lines["11b"]!);
  const tax = d(regular.lines["18"]!);
  const constants = taxYear === 2025 ? getConstants(taxYear) : FEDERAL_2026_CONSTANTS;
  const daycare = "dependentCare" in sources && "daycareReceipt" in originals
    ? calculateOrdinaryDaycare({ source: sources.dependentCare, benefits:"dependentCareBenefits" in sources ? sources.dependentCareBenefits : undefined, box10:w2s[0].box10DependentCareBenefits, receipt: originals.daycareReceipt, year: taxYear, observedThrough,
        child: originals.childRecord, wages: d(w2s.find(w2 => w2.accountHolder === "primary")?.wages),
        spouseWages: joint ? d(w2s.find(w2 => w2.accountHolder === "spouse")?.wages) : undefined, agi, tax,
        otherReferences: [...originals.originalW2s.map(w2 => w2.sourceReference), originals.childRecord.sourceReference,
          ...("homeRecord" in originals ? [originals.homeRecord.sourceReference] : [])] }) : undefined;
  const taxAfterCare = tax.minus(daycare?.calculation.credit ?? 0);
  const schedule8812 = calculateForm8812({ taxYear, qualifyingChildren: childRecords.length, otherDependents: 0, agi, adjustedGrossIncome: agi,
    puertoRicoExcludedIncome: d(0), foreignExcludedIncome: d(0), form4563ExcludedIncome: d(0),
    earnedIncome: refundable ? agi : wages, filingStatus: taxpayer.filingStatus, taxLiability: taxAfterCare }, constants);
  if (!refundable && (schedule8812.unusedCTC.gt(0) || schedule8812.actc.gt(0))) throw new Error("Review the family's refundable child credit.");
  const credit = schedule8812.nonrefundableCTC.toFixed();
  const assessed = taxAfterCare.minus(credit);
  // Specs: federal/ordinary-head-household-refundable-child.yaml and federal/form-1040-ordinary-family-child.yaml.
  const allowZeroActc = oneChildEstimate && schedule8812.nonrefundableCTC.gt(0) && schedule8812.unusedCTC.isZero();
  const familyCredits = refundable && calculateRefundableChildEic({ year: taxYear, taxpayer, standardDeductionFacts: sources.standardDeductionFacts,
    sources: refundable, wages: agi, assessed, actc: schedule8812.actc, observedThrough, allowZeroActc });
  const totalCredits = familyCredits ? familyCredits.credit.plus(schedule8812.actc) : d(0);
  const payments = d(regular.lines["33"]!).plus(familyCredits?.schedule3A?.form1040Line32c ?? totalCredits);
  const refund = payments.gt(assessed) ? payments.minus(assessed).toFixed() : undefined;
  const form1040 = { ...regular, lines: { ...regular.lines, "19": credit, ...(daycare ? { "20": daycare.calculation.credit.toFixed() } : {}),
    "21": tax.minus(assessed).toFixed(), "22": assessed.toFixed(),
    ...(taxYear === 2025 ? { "24": assessed.toFixed() } : { "24a": assessed.toFixed(), "24c": assessed.toFixed() }),
    ...(familyCredits ? { "27a": familyCredits.credit.toFixed(), "28": schedule8812.actc.toFixed(),
      ...(familyCredits.schedule3A ? { "32a": totalCredits.toFixed(), "32b": familyCredits.schedule3A.form1040Line32b!.toFixed(), "32c": familyCredits.schedule3A.form1040Line32c!.toFixed() } : { "32": totalCredits.toFixed() }),
      "33": payments.toFixed() } : {}),
    "34": refund, "35a": originals.fullRefundRequested ? refund : undefined, "37": assessed.gt(payments) ? assessed.minus(payments).toFixed() : undefined } };
  return { form1040, schedule8812, childRecords, familyCredits, daycare };
}

function hasSpecialPayroll(w2: z.output<typeof ordinaryW2Schema>, traditionalDeferral = false, overtime = false, employerHsa = false, employeeDaycare = false): boolean {
  return specialW2Boxes.some(box => !(employeeDaycare && box === "box10DependentCareBenefits") && !(employerHsa && box === "box12CodeW") && !(overtime && box === "box12CodeTT") && !(traditionalDeferral && ordinaryPlanPayrollFields.some(field => field === box)) && w2[box] !== undefined && !originalZero.safeParse(w2[box]).success) ||
    Boolean(w2.treasuryTippedOccupationCodes?.length || w2.militaryService);
}

/** Project printed amounts for the finite one-W-2, base-standard-deduction cohort. */
export function calculateOrdinaryW2Form1040(rawSources: unknown, rawWorkpaper: unknown, observedThrough: string): OrdinaryW2Form1040Result {
  const sources = readSources(rawSources);
  const workpaper = ordinaryWageWorkpaper.safeParse(rawWorkpaper);
  if (!workpaper.success) throw new Error("Form 1040 requires confirmed originals and each covered credit to equal zero.");
  const { taxYear, originalW2, traditional401k, dependentStudent, blindnessEvidence } = workpaper.data;
  if (Boolean(blindnessEvidence) !== sources.standardDeductionFacts.primaryBlind ||
      (blindnessEvidence && (traditional401k || dependentStudent || workpaper.data.minimumTax))) {
    throw new Error("Confirm the primary taxpayer’s year-end blindness and any required certified statement for this wage return.");
  }
  if (dependentStudent) {
    if (traditional401k || workpaper.data.minimumTax) throw new Error("Review the additional retirement or minimum-tax records separately.");
    verifyOrdinaryDependentStudent(dependentStudent, taxYear, sources.taxpayer.primary, sources.w2.wages,
      sources.standardDeductionFacts.dependentEarnedIncome, originalW2.sourceReference, observedThrough);
  }
  if (traditional401k) {
    verifyOrdinaryW2TraditionalDeferral(taxYear, sources.w2.wages, sources.w2, originalW2.sourceReference, traditional401k);
    requireZeroSaverCreditRate(roundDollar(d(sources.w2.wages)), taxYear);
  }
  const form1040 = projectOrdinaryW2(sources, workpaper.data, observedThrough, {
    claimedStudent: Boolean(dependentStudent), traditionalDeferral: Boolean(traditional401k),
    minimumTax: workpaper.data.minimumTax, confirmedBlind: Boolean(blindnessEvidence),
  });
  if (dependentStudent && !meetsEicChildlessAgeTest(sources.taxpayer.primary.dateOfBirth,
      sources.standardDeductionFacts.primaryDeathDate, taxYear, true, "student")) {
    return { ...form1040, noChildEicDueToAge: true };
  }
  return form1040;
}

function requireZeroSaverCreditRate(agi: Decimal, year: 2025 | 2026, status: "single" | "married_filing_jointly" = "single") {
  if (!saverCreditRateAtIncome(status, agi, year).isZero()) {
    throw new Error("Review eligibility and actual contributions on Form 8880 before preparing this return.");
  }
}

const employerPensionSources = sourcesSchema.extend({ pensionStatement: PensionStatement });
const employerPensionWorkpaper = workpaperSchema.omit({ onlyOrdinaryWagesAndWithholdingConfirmed: true, noOtherTaxDeductionsCreditsOrPaymentsConfirmed: true }).extend({ pensionEvidence: PensionEvidence });
export function digestOrdinaryEmployerPensionSources(raw: unknown) {
  return sourceDigest(employerPensionSources.parse(raw));
}
export function calculateOrdinaryW2WithEmployerPension(raw: unknown, original: unknown, observedThrough: string) {
  const sources = employerPensionSources.parse(raw), work = employerPensionWorkpaper.parse(original);
  const pension = calculateOrdinaryEmployerPension(sources.taxpayer, sources.pensionStatement, work.pensionEvidence, work.originalW2.sourceReference, observedThrough);
  return projectOrdinaryW2(sources, work, observedThrough, { pension });
}

const homeownerSources = sourcesSchema.extend({ homeowner: HomeownerRecords });
const homeownerOriginals = workpaperSchema.omit({ noOtherTaxDeductionsCreditsOrPaymentsConfirmed: true })
  .extend({ homeownerEvidence: HomeownerEvidence });
export function digestOrdinaryHomeownerSources(raw: unknown) {
  return sourceDigest(homeownerSources.parse(raw));
}
export function calculateOrdinaryW2WithHomeowner(raw: unknown, original: unknown, observedThrough: string) {
  const sources = homeownerSources.parse(raw), work = homeownerOriginals.parse(original);
  const scheduleA = calculateOrdinaryHomeowner(sources.taxpayer, sources.w2, sources.homeowner,
    work.homeownerEvidence, work.originalW2.sourceReference, observedThrough);
  return { scheduleA, form1040: projectOrdinaryW2(sources, work, observedThrough, { itemized: scheduleA.total }) };
}

const cashGiftSources = sourcesSchema.extend({ cashGift: OrdinaryCashGift });
const cashGiftOriginals = workpaperSchema.omit({ noOtherTaxDeductionsCreditsOrPaymentsConfirmed: true })
  .extend({ cashGiftEvidence: CashGiftEvidence });

export function digestOrdinaryCashGiftSources(raw: unknown) {
  return sourceDigest(cashGiftSources.parse(raw));
}

export function calculateOrdinaryW2WithCashGift(raw: unknown, original: unknown, observedThrough: string) {
  const sources = cashGiftSources.parse(raw);
  const work = cashGiftOriginals.parse(original);
  const gift = calculateOrdinaryCashGift(sources.taxpayer, sources.w2.wages, sources.cashGift,
    work.cashGiftEvidence, work.originalW2.sourceReference, observedThrough);
  return projectOrdinaryW2(sources, work, observedThrough, { cashGift: gift });
}

const retirementSources = sourcesSchema.extend({retirementStatement:RetirementStatement, seniorWorksheet:OrdinarySeniorWorksheet.optional()});
const retirementOriginals = workpaperSchema.omit({onlyOrdinaryWagesAndWithholdingConfirmed:true,noOtherTaxDeductionsCreditsOrPaymentsConfirmed:true})
  .extend({retirementEvidence:RetirementEvidence, seniorEvidence:SeniorEvidence.optional()});
export function digestOrdinaryRetirementSources(raw:unknown) {
  return sourceDigest(retirementSources.parse(raw));
}
export function calculateOrdinaryW2WithRetirementBenefits(raw:unknown, original:unknown, observedThrough:string) {
  const sources = retirementSources.parse(raw), work = retirementOriginals.parse(original);
  const statement = sources.retirementStatement;
  const reportedWages = roundDollar(d(sources.w2.wages));
  const worksheet = reconcileRetirementBenefits(
    sources.taxpayer, reportedWages.toFixed(), statement, work.retirementEvidence, work.originalW2.sourceReference, true,
  );
  if (Boolean(work.seniorEvidence) !== Boolean(sources.seniorWorksheet)) throw new Error("Reconcile the senior deduction and identity records.");
  const taxableBenefits = roundDollar(worksheet.taxableBenefits);
  const senior = work.seniorEvidence && sources.seniorWorksheet ? calculateOrdinarySeniorDeduction({
    taxpayer:sources.taxpayer, standardDeductionFacts:sources.standardDeductionFacts, w2s:[sources.w2], schedule1A:sources.seniorWorksheet,
  }, work.seniorEvidence,work.originalW2.sourceReference,taxableBenefits) : undefined;
  const form1040 = projectOrdinaryW2(sources,work,observedThrough,{senior:senior?.allowed,retirement:{
    total:worksheet.line1,taxable:taxableBenefits,withheld:d(statement.federalWithheld)}});
  return {form1040, worksheet, senior};
}

const seniorSources = sourcesSchema.extend({ seniorWorksheet: OrdinarySeniorWorksheet });
const seniorWorkpaper = workpaperSchema.omit({ noOtherTaxDeductionsCreditsOrPaymentsConfirmed: true })
  .extend({ seniorEvidence: SeniorEvidence });

export function digestOrdinarySeniorSources(raw: unknown) {
  return sourceDigest(seniorSources.parse(raw));
}

export function calculateOrdinaryW2WithSeniorDeduction(rawSources: unknown, rawWorkpaper: unknown, observedThrough: string) {
  const sources = seniorSources.parse(rawSources);
  const originals = seniorWorkpaper.parse(rawWorkpaper);
  const senior = calculateOrdinarySeniorDeduction({
    taxpayer: sources.taxpayer, standardDeductionFacts: sources.standardDeductionFacts,
    w2s: [sources.w2], schedule1A: sources.seniorWorksheet,
  }, originals.seniorEvidence, originals.originalW2.sourceReference);
  const form1040 = projectOrdinaryW2(sources, originals, observedThrough, { senior: senior.allowed });
  return { form1040, senior };
}

const overtimeSources = sourcesSchema.extend({ overtimeWorksheet: OrdinaryOvertimeWorksheet });
const overtimeWorkpaper = workpaperSchema.omit({ noOtherTaxDeductionsCreditsOrPaymentsConfirmed: true })
  .extend({ overtimePayroll: OvertimePayrollProof });

export function digestOrdinaryOvertimeSources(raw: unknown) {
  return sourceDigest(overtimeSources.parse(raw));
}

export function calculateOrdinaryW2WithOvertime(rawSources: unknown, rawWorkpaper: unknown, observedThrough: string) {
  const sources = overtimeSources.parse(rawSources);
  const originals = overtimeWorkpaper.parse(rawWorkpaper);
  if (originals.taxYear === 2025 && originals.originalW2.record.box12CodeTT !== undefined) {
    throw new Error("Use the employer’s itemized 2025 payroll statement for the qualified overtime amount.");
  }
  const overtime = calculateOrdinaryOvertimeDeduction({
    taxpayer: sources.taxpayer, standardDeductionFacts: sources.standardDeductionFacts,
    w2s: [sources.w2], schedule1A: sources.overtimeWorksheet,
  }, originals.overtimePayroll, originals.originalW2.sourceReference, observedThrough);
  const form1040 = projectOrdinaryW2(sources, originals, observedThrough, { overtime: overtime.schedule1A.totalDeduction });
  return { form1040, overtime };
}

const childlessEicSources = sourcesSchema.extend({ eic: ChildlessEicPaperSources });
const childlessEicWorkpaper = workpaperSchema.omit({ noOtherTaxDeductionsCreditsOrPaymentsConfirmed: true, coveredCredits: true })
  .extend({ onlyCreditIsChildlessEicConfirmed: z.literal(true) });

export function digestOrdinaryChildlessEicSources(raw: unknown) {
  return sourceDigest(childlessEicSources.parse(raw));
}

export function calculateOrdinaryW2WithChildlessEic(rawSources: unknown, rawWorkpaper: unknown, observedThrough: string) {
  const sources = childlessEicSources.parse(rawSources);
  const originals = childlessEicWorkpaper.parse(rawWorkpaper);
  const base = projectOrdinaryW2(sources, originals, observedThrough, { allowEarnedIncomeCredit: true });
  const assessed = base.lines["24"] ?? base.lines["24a"]!;
  const { credit, schedule3A } = calculateOrdinaryChildlessEic({
    taxYear: originals.taxYear, taxpayer: sources.taxpayer, standardDeductionFacts: sources.standardDeductionFacts,
    wages: sources.w2.wages, assessedTax: assessed, evidence: sources.eic, observedThrough,
  });
  const netCredit = schedule3A?.form1040Line32c ?? credit;
  const paid = d(base.lines["25d"]!).plus(netCredit);
  const balance = d(assessed).minus(paid);
  const refund = balance.isNegative() ? balance.negated().toFixed() : undefined;
  const form1040 = { ...base, lines: { ...base.lines, "27a": credit.toFixed(),
    ...(originals.taxYear === 2025 ? { "32": credit.toFixed() } : { "32a": credit.toFixed(), "32b": schedule3A!.form1040Line32b!.toFixed(), "32c": netCredit.toFixed() }),
    "33": paid.toFixed(), "34": refund, "35a": originals.fullRefundRequested ? refund : undefined, "37": balance.gt(0) ? balance.toFixed() : undefined } };
  return { form1040, schedule3A };
}

const saverWorkpaper = workpaperSchema.omit({ noOtherTaxDeductionsCreditsOrPaymentsConfirmed: true }).extend({
  noOtherItemsExceptSaverCreditConfirmed: z.literal(true),
  traditional401k: Traditional401kWorkpaperSchema,
  saverCredit: z.strictObject({
    sourceReference: reference, notFullTimeStudentConfirmed: z.literal(true),
    noOtherRetirementOrAbleContributionsConfirmed: z.literal(true), noAgiRestorationsConfirmed: z.literal(true),
    noCountableRecentDistributionsConfirmed: z.literal(true), ordinaryUnextendedDueDateConfirmed: z.literal(true),
    distributionRecordsFrom: z.string(), distributionRecordsThrough: z.string(),
  }),
});

const marketplaceSources = sourcesSchema.extend({ marketplace: marketplaceRecords });
const marketplaceWorkpaper = workpaperSchema.omit({ noOtherTaxDeductionsCreditsOrPaymentsConfirmed: true })
  .extend({ noOtherItemsExceptMarketplaceConfirmed: z.literal(true) });

export function digestOrdinaryMarketplaceSources(raw: unknown) {
  return sourceDigest(marketplaceSources.parse(raw));
}

export function calculateOrdinaryMarketplaceReturn(raw: unknown, proof: unknown, observedThrough: string) {
  const sources = marketplaceSources.parse(raw);
  const originals = marketplaceWorkpaper.parse(proof);
  const base = projectOrdinaryW2(sources, originals, observedThrough);
  const { taxYear } = base;
  const { facts, policy, sourceReference } = sources.marketplace;
  if (sourceReference === originals.originalW2.sourceReference) throw new Error("Identify the Marketplace statement separately from the W-2.");
  const agi = base.lines["11b"]!;
  reconcileMarketplaceOriginal(sources.marketplace, taxYear, originals.originalW2.originalEmployee, agi);
  const credit = calculateForm8962({taxYear, filingStatus: "single", form1095A: [policy], facts: {...facts, taxpayerModifiedAGI: agi}});
  if (!credit.sourceFactsVerified) throw new Error("Complete the source-confirmed Marketplace reconciliation.");
  const extra = credit.excessAPTCRepayment, net = credit.netPTC;
  const tax = d(base.lines["16"]).plus(extra), paid = d(base.lines["25d"]).plus(net);
  const balance = tax.minus(paid), refund = balance.isNegative() ? balance.negated().toFixed() : undefined;
  const form1040 = {...base, lines: {...base.lines, "17": extra.gt(0) ? extra.toFixed() : undefined,
    "18": tax.toFixed(), "22": tax.toFixed(), ...(taxYear === 2025 ? {"24":tax.toFixed()} : {"24a":tax.toFixed(),"24c":tax.toFixed()}),
    "31": net.gt(0) ? net.toFixed() : undefined,
    ...(net.gt(0) ? taxYear === 2025 ? {"32": net.toFixed()} : {"32a":net.toFixed(),"32c":net.toFixed()} : {}),
    "33": paid.toFixed(), "34": refund, "35a": originals.fullRefundRequested ? refund : undefined, "37": balance.gt(0) ? balance.toFixed() : undefined}};
  return { form1040, credit, region: facts.fplRegion! };
}

const llcSources = sourcesSchema.extend({ tuition: ordinaryLlcClaim });
const jointEducationSources = jointWageSources.extend({tuition:ordinaryLlcClaim});
const jointEducationOriginals = jointWageWorkpaper.omit({jointWagesOnlyConfirmed:true,noOtherTaxDeductionsCreditsOrPaymentsConfirmed:true,coveredCredits:true}).extend({
  noIncomeSpouse:z.enum(["primary","spouse"]).optional(), onlyWagesAndAotcConfirmed:z.literal(true),
  coveredCredits:workpaperSchema.shape.coveredCredits.omit({americanOpportunity:true}),
});
export function digestJointEducationSources(raw:unknown) { return sourceDigest(jointEducationSources.parse(raw)); }

const llcWorkpaper = workpaperSchema.omit({noOtherTaxDeductionsCreditsOrPaymentsConfirmed: true}).extend({
  noOtherItemsExceptLlcConfirmed: z.literal(true),
});
export function digestOrdinaryLlcSources(raw: unknown) {
  return sourceDigest(llcSources.parse(raw));
}

/** Specs: federal/ordinary-w2-lifetime-learning-paper.yaml, federal/ordinary-w2-american-opportunity-paper.yaml and federal/ordinary-joint-student-aotc.yaml. */
export function calculateOrdinaryEducationReturn(
  raw: unknown, proof: unknown, observedThrough: string, reviewMode: "paper" | "estimate" = "paper",
) {
  const sources = z.union([llcSources,jointEducationSources]).parse(raw);
  const joint="w2s" in sources, wages=joint?sources.w2s[0].wages:sources.w2.wages;
  const originals = joint ? jointEducationOriginals.parse(proof) : sources.tuition.degree
    ? llcWorkpaper.omit({noOtherItemsExceptLlcConfirmed:true,coveredCredits:true}).extend({
      noOtherItemsExceptAotcConfirmed:z.literal(true),coveredCredits:workpaperSchema.shape.coveredCredits.omit({americanOpportunity:true}),
    }).parse(proof) : llcWorkpaper.parse(proof);
  if (Boolean(sources.tuition.degree) !== (sources.tuition.records.kind === "american-opportunity")) {
    throw new Error("Match the education credit election with the student records.");
  }
  const { tuition, taxpayer: { primary, spouse } } = sources;
  const filer=tuition.jointStudent?.role==="spouse" ? spouse : primary;
  if (joint !== Boolean(tuition.jointStudent) || !filer || (!joint && tuition.records.spouseUsCitizen !== undefined)) throw new Error("Match the student and election to this household.");
  if (joint && "originalW2s" in originals) {
    checkJointOriginals(sources,originals,observedThrough);
    const twoWages = sources.w2s.length === 2;
    if (twoWages && (originals.taxYear !== 2026 || reviewMode !== "estimate")) {
      throw new Error("The joint education return with two wage earners is available for the 2026 estimate.");
    }
    const noIncomeSpouse = twoWages ? undefined : sources.w2s[0].accountHolder === "primary" ? "spouse" : "primary";
    if (!tuition.degree || !spouse || originals.noIncomeSpouse !== noIncomeSpouse || tuition.degree.refundableAocFacts || tuition.records.noEicQualifyingChild !== undefined ||
        (tuition.taxYear===2026 && (typeof tuition.jointStudent?.spouseSsnEligible !== "boolean" || typeof tuition.jointStudent.studentSsnEligible !== "boolean" || (primary.employmentValidSsnIssuedByDueDate !== undefined && primary.employmentValidSsnIssuedByDueDate !== tuition.timelyClaimantSsn) ||
        (spouse.employmentValidSsnIssuedByDueDate !== undefined && spouse.employmentValidSsnIssuedByDueDate !== tuition.jointStudent?.spouseSsnEligible) ||
        tuition.jointStudent?.studentSsnEligible !== (tuition.jointStudent?.role==="spouse"?tuition.jointStudent.spouseSsnEligible:tuition.timelyClaimantSsn)))) {
      throw new Error("Reconcile both spouses' identification, the wage earner, the student and the spouse without income.");
    }
  }
  const originalW2s = "originalW2s" in originals ? originals.originalW2s : [originals.originalW2];
  const records = reconcileLlcTuition(tuition.records, tuition.taxYear, tuition.qualifiedExpenses);
  if (tuition.taxYear !== originals.taxYear || tuition.studentId !== filer.ssn.replaceAll("-", "") ||
      normalizeName(tuition.name) !== normalizeName(filer.firstName + " " + filer.lastName) ||
      records.studentLastFour !== tuition.studentId.slice(-4) ||
      records.statementSchoolEin.replaceAll("-", "") !== tuition.schoolEin.replaceAll("-", "") ||
      originalW2s.some(w2 => [records.schoolStatementReference, records.paymentLedgerReference].includes(w2.sourceReference)) ||
      records.paymentDate > observedThrough || !tuition.timelyStudentTin || (tuition.taxYear === 2026 && !tuition.timelyClaimantSsn && !tuition.jointStudent?.spouseSsnEligible)) {
    throw new Error("Match the current school, student, year and dated tuition payment to the original statement and W-2.");
  }
  if (records.noEicQualifyingChild === false) throw new Error("Review the qualifying child before preparing the education credit return.");
  const childlessCutoff = tuition.taxYear === 2025 ? d("19104") : FEDERAL_2026_INDEXED.eitc.completedPhaseOutSingleHoH[0];
  const noChildEicDueToAge = Boolean(!joint && tuition.degree && records.noEicQualifyingChild === true &&
    d(wages).lt(childlessCutoff) && roundDollar(d(wages)).lt(childlessCutoff) &&
    !meetsEicChildlessAgeTest(primary.dateOfBirth, sources.standardDeductionFacts.primaryDeathDate, tuition.taxYear, true, "student"));
  const base = projectOrdinaryW2(sources, originals, observedThrough, {joint, allowEarnedIncomeCredit: noChildEicDueToAge });
  const regularTax = d(base.lines["18"]!);
  // Form 8863 rounds the reconciled net on the elected credit’s student expense line.
  const qualifiedExpenses = d(tuition.qualifiedExpenses);
  const student = {name:tuition.name, studentTaxId:tuition.studentId, studentRole:tuition.jointStudent?.role ?? "primary" as const, qualifiedExpenses,
    studentSsnEligible:tuition.jointStudent?.studentSsnEligible ?? tuition.timelyClaimantSsn, studentTinEligible:tuition.timelyStudentTin, expensesEligibilityConfirmed:tuition.expensesEligibilityConfirmed,
    form1098TRequirementMet:tuition.form1098TRequirementMet, institutionEligible:tuition.institutionEligible};
  const degree=tuition.degree, support=degree?.refundableAocFacts;
  const age = tuition.taxYear - Number(primary.dateOfBirth.slice(0,4)) + (primary.dateOfBirth.endsWith("-01-01") ? 1 : 0);
  if (!joint && degree && ((age < 24 && !support) || (support && (!d(support.earnedIncome).eq(wages) || !d(support.totalSupport).gt(0))))) {
    throw new Error("Reconcile the student's actual W-2 earnings, age, enrollment, parent and total support for the refundable credit.");
  }
  const form8863 = calculateForm8863({taxYear:tuition.taxYear,filingStatus:joint?"married_filing_jointly":"single",spouseSsnEligible:tuition.jointStudent?.spouseSsnEligible,magi:d(base.lines["11a"]),taxLiabilityLimit:regularTax,
    claimedAsDependent:tuition.claimedAsDependent,nonresidentAlien:tuition.nonresidentAlien,primarySsnEligible:tuition.timelyClaimantSsn,
    aocStudents:degree ? [{...student,...degree,institutionEin:tuition.schoolEin,institutions:[{ein:tuition.schoolEin}]}] : [],
    llcStudents:degree ? [] : [{...student,courseEligibilityConfirmed:tuition.courseEligibilityConfirmed}],
    llcExpenses:degree?d(0):qualifiedExpenses, requireAocPriorClaimHistory:true,
    aocBanInEffect:degree?.aocBanInEffect, form8862Required:degree?.form8862Required, primaryTinEligible:degree?.primaryTinEligible,
    primaryDateOfBirth:primary.dateOfBirth, refundableAocEligible:degree?.refundableAocEligible,
    refundableAocFacts:support && {...support,earnedIncome:d(support.earnedIncome),totalSupport:d(support.totalSupport)},
  });
  const credit = form8863.totalNonrefundable, refundable=form8863.totalRefundable;
  if (!credit.gt(0) && !refundable.gt(0)) throw new Error("The annual education credit worksheet shows no allowable education credit.");
  const tax = regularTax.minus(credit);
  const benefit = tuition.records;
  const schedule3A = tuition.taxYear === 2026 && refundable.gt(0) ? calculateDraftSchedule3A({
    taxYear:2026, returnForm:"1040",filingStatus:joint?"married_filing_jointly":"single",earnedIncomeCredit:"0",additionalChildTaxCredit:"0",refundableAmericanOpportunityCredit:refundable,
    refundableAdoptionCredit:"0",schedule3Payments:"0",totalTaxBeforeForm1062:tax,schedule2Line20:"0",
    claimContext:benefit.originalReturn===true?"original":undefined,benefitElection:benefit.receiveBenefit===true?"receive":undefined,
    taxpayerEligibility:benefit.usCitizen===true?"yes":undefined,spouseEligibility:joint && benefit.spouseUsCitizen===true?"yes":undefined,
  }):undefined;
  if (schedule3A && !["no-benefit","eligible"].includes(schedule3A.status)) throw new Error("Confirm the original 2026 return, election to receive the benefit and U.S. citizenship for draft Schedule 3-A.");
  if (!schedule3A && [benefit.originalReturn,benefit.receiveBenefit,benefit.usCitizen,benefit.spouseUsCitizen].some(answer=>answer!==undefined)) {
    throw new Error("Clear the 2026 Schedule 3-A answers for this return without a refundable 2026 education benefit.");
  }
  const paid = d(base.lines["25d"]).plus(schedule3A?.form1040Line32c ?? refundable);
  const refund = paid.gt(tax) ? paid.minus(tax).toFixed() : undefined;
  const form1040 = { ...base, ...(noChildEicDueToAge ? {noChildEicDueToAge:true as const}:{}), lines: { ...base.lines, "20": credit.toFixed(), "21": credit.toFixed(), "22": tax.toFixed(),
    ...(tuition.taxYear === 2025 ? {"24": tax.toFixed()} : {"24a": tax.toFixed(), "24c": tax.toFixed()}),
    ...(degree ? {"29":refundable.toFixed(), "33":paid.toFixed(), ...(tuition.taxYear===2025 ? {"32":refundable.toFixed()} :
      {"32a":refundable.toFixed(),"32b":schedule3A?.form1040Line32b?.toFixed(),"32c":(schedule3A?.form1040Line32c ?? refundable).toFixed()})} : {}),
    "34": refund, "35a": originals.fullRefundRequested ? refund : undefined, "37": tax.gt(paid) ? tax.minus(paid).toFixed() : undefined,
  }};
  const returnName=joint && spouse ? [primary,spouse].map(adult => adult.firstName+" "+adult.lastName).join(" & ") : tuition.name;
  return { form1040, form8863, tuition, schedule3A, returnName,returnSsn:primary.ssn.replaceAll("-","") };
}

export function calculateOrdinaryLlcReturn(raw:unknown,proof:unknown,observedThrough:string) {
  const result=calculateOrdinaryEducationReturn(raw,proof,observedThrough);
  if(result.tuition.degree) throw new Error("Use the American Opportunity Credit return for this student.");
  return result;
}

/** One W-2, employee 401(k) deferrals and Form 8880 as the sole credit. */
export function calculateOrdinaryW2Form1040WithSaverCredit(rawSources: unknown, rawWorkpaper: unknown, observedThrough: string) {
  const sources = readSources(rawSources);
  const originals = saverWorkpaper.parse(rawWorkpaper);
  const { taxYear, originalW2, traditional401k, saverCredit } = originals;
  if (saverCredit.distributionRecordsFrom !== `${taxYear - 2}-01-01` ||
      saverCredit.distributionRecordsThrough !== `${taxYear + 1}-04-14` ||
      !isActualDate(observedThrough) || observedThrough < `${taxYear + 1}-04-15`) {
    throw new Error("Review all countable distributions before the ordinary return due date, including the two preceding years.");
  }
  verifyOrdinaryW2TraditionalDeferral(taxYear, sources.w2.wages, sources.w2, originalW2.sourceReference, traditional401k);
  const base = projectOrdinaryW2(sources, originals, observedThrough, { traditionalDeferral: true });
  const regularTax = d(base.lines["18"]!);
  const form8880 = calculateForm8880({
    filingStatus: "single", taxYear, primaryDateOfBirth: sources.taxpayer.primary.dateOfBirth,
    primaryCanBeClaimedAsDependent: false, primaryIsFullTimeStudent: false,
    primaryRecentDistributions: "0", supportedW2PrimaryElectiveDeferrals: roundDollar(d(traditional401k.totalElectiveDeferrals)),
    agi: base.lines["11a"]!, taxLiabilityBeforeCredit: regularTax, priorNonrefundableCredits: "0",
  });
  if (!form8880.line12.gt(0)) throw new Error("This paper return requires a positive retirement savings contributions credit.");
  const credit = form8880.line12.toFixed();
  const assessed = regularTax.minus(form8880.line12);
  const paid = d(base.lines["33"]!);
  const refund = paid.gt(assessed) ? paid.minus(assessed).toFixed() : undefined;
  const form1040 = { ...base, lines: { ...base.lines, "20": credit, "21": credit, "22": assessed.toFixed(),
    ...(taxYear === 2025 ? { "24": assessed.toFixed() } : { "24a": assessed.toFixed(), "24c": assessed.toFixed() }),
    "34": refund, "35a": originals.fullRefundRequested ? refund : undefined, "37": assessed.gt(paid) ? assessed.minus(paid).toFixed() : undefined,
  } };
  return { form1040, form8880, schedule3: { lines: { "4": credit, "8": credit } } };
}

/** Project an ordinary W-2 with one eligible classroom educator adjustment. */
export function calculateOrdinaryW2Form1040WithEducatorExpense(
  rawSources: unknown, rawWorkpaper: unknown, observedThrough: string,
): OrdinaryW2EducatorForm1040Result {
  const sources = readEducatorSources(rawSources);
  const workpaper = educatorWorkpaperSchema.safeParse(rawWorkpaper);
  if (!workpaper.success) throw new Error("Form 1040 requires confirmed educator and payroll originals and zero other credits.");
  const form1040 = projectOrdinaryW2(sources, workpaper.data, observedThrough, { educator: {
    source: sources.educatorExpenseSource, original: workpaper.data.originalEducatorExpense,
  } });
  const adjustment = form1040.lines["10"];
  return { form1040, schedule1: { lines: { "9": "0", "10": "0", "11": adjustment, "25": "0", "26": adjustment } } };
}

function projectOrdinaryW2(
  sources: ProjectedWageSources,
  originals: Pick<z.output<typeof workpaperSchema>, "taxYear" | "canonicalInputSha256" | "fullRefundRequested"> &
    (Pick<z.output<typeof workpaperSchema>, "originalW2"> | Pick<z.output<typeof jointWageWorkpaper>, "originalW2s">),
  observedThrough: string,
  { employeeDaycare = false, employerHsa = false, personalHsa, claimedStudent = false, confirmedBlind = false, senior, pension, retirement, cashGift, itemized, overtime, educator, studentLoan, bankInterest, bankWithheld, earlyWithdrawalPenalty, dividend, longTermCapitalGain, allowEarnedIncomeCredit = false, traditionalDeferral = false, minimumTax, joint = false, headOfHousehold = false, government }: {
    employeeDaycare?: boolean;
    employerHsa?: boolean;
    personalHsa?: ReturnType<typeof d>;
    claimedStudent?: boolean;
    confirmedBlind?: boolean;
    cashGift?: ReturnType<typeof d>;
    itemized?: ReturnType<typeof d>;
    senior?: ReturnType<typeof d>;
    pension?: ReturnType<typeof calculateOrdinaryEmployerPension>;
    retirement?: {total:ReturnType<typeof d>; taxable:ReturnType<typeof d>; withheld:ReturnType<typeof d>};
    overtime?: ReturnType<typeof d>;
    studentLoan?: ReturnType<typeof d>;
    educator?: { source: z.output<typeof educatorExpenseSchema>; original: z.output<typeof educatorWorkpaperSchema>["originalEducatorExpense"] };
    dividend?: {ordinary:ReturnType<typeof d>; qualified:ReturnType<typeof d>; withheld:ReturnType<typeof d>};
    longTermCapitalGain?: ReturnType<typeof d>;
    bankInterest?: ReturnType<typeof d>;
    bankWithheld?: ReturnType<typeof d>;
    earlyWithdrawalPenalty?: ReturnType<typeof d>;
    allowEarnedIncomeCredit?: boolean;
    traditionalDeferral?: boolean;
    minimumTax?: z.output<typeof OrdinaryW2MinimumTaxSchema>;
    joint?: boolean;
    headOfHousehold?: boolean;
    government?: Pick<ReturnType<typeof calculateForm1099G>, "taxableUnemployment" | "federalWithheld">;
  } = {},
): OrdinaryW2Form1040Result & { lines: { readonly "10": string }; dividendWorksheet?: ReturnType<typeof calculateCapitalGainsTax>["lines"] } {
  const { taxpayer, standardDeductionFacts } = sources;
  const w2s = "w2s" in sources ? sources.w2s : [sources.w2];
  const statements = "originalW2s" in originals ? originals.originalW2s : [originals.originalW2];
  const { taxYear } = originals;
  if (originals.canonicalInputSha256 !== sourceDigest(sources)) {
    throw new Error("Form 1040 workpaper does not match the current source facts.");
  }
  if (taxpayer.taxYear !== taxYear || (joint ? taxpayer.filingStatus !== "married_filing_jointly" || !taxpayer.spouse : taxpayer.filingStatus !== (headOfHousehold ? "head_of_household" : "single") || taxpayer.spouse) ||
      standardDeductionFacts.primaryDeathDate !== null || standardDeductionFacts.primaryBlind !== confirmedBlind ||
      standardDeductionFacts.primaryCanBeClaimedAsDependent !== claimedStudent || (!claimedStudent && standardDeductionFacts.dependentEarnedIncome !== undefined) || standardDeductionFacts.shortTaxYear !== false ||
      standardDeductionFacts.nonresidentAlien !== false || standardDeductionFacts.dualStatusAlien !== false) {
    throw new Error("Form 1040 requires confirmed full-year ordinary single-filer originals.");
  }
  const { primary } = taxpayer;
  if (!isActualDate(observedThrough) || !isActualDate(primary.dateOfBirth) ||
      primary.dateOfBirth > observedThrough || primary.dateOfBirth > `${taxYear}-12-31`) {
    throw new Error("Form 1040 requires an actual birth date by the observation date and tax-year end.");
  }
  const employeeId = ssn.safeParse(primary.ssn);
  if (!employeeId.success) throw new Error("Form 1040 requires the original W-2 employee SSN.");
  for (const [index, w2] of w2s.entries()) {
    const owner = joint && w2.accountHolder === "spouse" ? taxpayer.spouse : primary;
    const recipientSsn = ssn.safeParse(owner?.ssn);
    const employerId = ein.safeParse(w2.employer.ein);
    const { sourceTaxYear, originalEmployee, record: originalW2 } = statements[index];
    const originalEmployerId = ein.safeParse(originalW2.employer.ein);
    if (sourceTaxYear !== taxYear || w2.taxYear !== taxYear || originalW2.taxYear !== taxYear ||
        (!joint && w2.accountHolder !== "primary") || !["primary","spouse"].includes(w2.accountHolder ?? "") ||
        originalW2.accountHolder !== w2.accountHolder || !owner || !recipientSsn.success || recipientSsn.data !== originalEmployee.ssn ||
        normalizeName(owner.firstName) !== normalizeName(originalEmployee.firstName) ||
        normalizeName(owner.lastName) !== normalizeName(originalEmployee.lastName) ||
        !employerId.success || !originalEmployerId.success || employerId.data !== originalEmployerId.data ||
        !normalizeName(w2.employer.name) || normalizeName(w2.employer.name) !== normalizeName(originalW2.employer.name) ||
        (w2.box12CodeDD === undefined) !== (originalW2.box12CodeDD === undefined) ||
        !d(w2.box12CodeDD).eq(d(originalW2.box12CodeDD)) ||
        w2FederalEconomicIdentity(w2, taxYear) !== w2FederalEconomicIdentity(originalW2, taxYear)) {
      throw new Error("Form 1040 requires the original W-2 employee, employer, year, and federal boxes to match.");
    }
    if (hasSpecialPayroll(w2, traditionalDeferral, Boolean(overtime), employerHsa, employeeDaycare) || hasSpecialPayroll(originalW2, traditionalDeferral, Boolean(overtime), employerHsa, employeeDaycare)) throw new Error("Form 1040 requires ordinary W-2 boxes and exact original amounts.");
  }

  const constants = taxYear === 2025 ? getConstants(taxYear) : FEDERAL_2026_CONSTANTS;
  const wages = sumStrings(...w2s.map(w2 => w2.wages));
  const withholding = sumStrings(...w2s.map(w2 => w2.federalWithheld));
  const medicareWages = sumStrings(...w2s.map(w2 => w2.medicareWages));
  // Final 2025 Publication 596 sets the first ineligible childless Single amount.
  const childlessEicEnd = joint
    ? taxYear === 2025 ? d("26214") : FEDERAL_2026_INDEXED.eitc.completedPhaseOutMFJ[0]
    : taxYear === 2025 ? d("19104") : FEDERAL_2026_INDEXED.eitc.completedPhaseOutSingleHoH[0];
  if ((!claimedStudent && !allowEarnedIncomeCredit && wages.lt(childlessEicEnd)) || (!minimumTax && wages.plus(pension?.taxable ?? 0).plus(retirement?.taxable ?? 0).plus(bankInterest ?? 0).plus(dividend?.ordinary ?? 0).plus(longTermCapitalGain ?? 0).plus(government?.taxableUnemployment ?? 0).gt(constants.amt.exemption[taxpayer.filingStatus])) || withholding.gt(wages) ||
      medicareWages.gt(constants.additionalMedicareTax.threshold[taxpayer.filingStatus])) {
    throw new Error("Form 1040 sources are outside the bounded ordinary wage range.");
  }
  const standard = calculateStandardDeduction({ taxpayer, facts: standardDeductionFacts, constants });
  if (!standard.eligibleForStandardDeduction || standard.additionalBoxes !== (senior || confirmedBlind ? 1 : 0)) {
    throw new Error("Form 1040 requires confirmed eligibility for the standard deduction.");
  }
  const ordinaryInput = TaxYearInputSchema.safeParse({
    taxpayer, standardDeductionFacts, w2s,
    ...(educator ? { adjustments: { educatorExpenseSources: [educator.source] } } : {}),
  });
  if (!ordinaryInput.success) throw new Error("Form 1040 requires valid original payroll data.");
  const medicare = calculateForm8959(ordinaryInput.data, d(0), taxpayer.filingStatus, constants);
  if (!medicare.additionalMedicareTax.isZero() || !medicare.withholdingCredit.isZero()) {
    throw new Error("Form 1040 does not cover additional Medicare tax or withholding.");
  }

  let adjustment = personalHsa ?? studentLoan ?? earlyWithdrawalPenalty ?? d(0);
  if (educator) {
    const { source, original } = educator;
    if (source.taxYear !== taxYear || original.taxpayerSsn !== employeeId.data ||
        original.sourceReference === statements[0].sourceReference || JSON.stringify(source) !== JSON.stringify(original.record)) {
      throw new Error("Form 1040 requires a distinct educator original for the same taxpayer, year and actual record.");
    }
    if (source.expenses.some(({ datePaid }) => !isActualDate(datePaid) || !datePaid.startsWith(`${taxYear}-`) || datePaid > observedThrough)) {
      throw new Error("Form 1040 requires an actual educator paid date in the selected year on or before observation.");
    }
    const deduction = calculateEducatorExpensesDeduction(ordinaryInput.data.adjustments, taxpayer.filingStatus, taxYear);
    adjustment = roundDollar(deduction.amount);
    if (!deduction.sourceFactsVerified || !adjustment.gt(0)) {
      throw new Error("Form 1040 educator calculation requires a positive adjustment from eligible original expenses.");
    }
    if (taxYear === 2026 && (!deduction.itemizedCalculationComplete || !deduction.itemizedDeduction ||
        deduction.itemizedDeduction.gt(standard.standardDeduction))) {
      throw new Error("Form 1040 educator calculation requires the standard deduction after the itemized comparison.");
    }
  }
  const { line1a: reportedWages, line2b: reportedInterest, line25a: payrollPaid, line25b: statementWithholding, withholding: payments } = reportedWageAndSavingsLines(
    wages, bankInterest ?? d(0), withholding, government?.federalWithheld ?? pension?.withheld ?? retirement?.withheld ?? (bankWithheld ?? d(0)).plus(dividend?.withheld ?? 0),
  );
  const benefits = roundDollar(government?.taxableUnemployment ?? d(0));
  const reportedGain = roundDollar(d(longTermCapitalGain));
  const totalIncome = reportedWages.plus(pension?.taxable ?? 0).plus(retirement?.taxable ?? 0).plus(reportedInterest).plus(benefits).plus(roundDollar(d(dividend?.ordinary))).plus(reportedGain);
  const agi = totalIncome.minus(adjustment);
  const schedule1A = overtime ?? senior;
  if (itemized && itemized.lte(standard.standardDeduction)) {
    throw new Error("The standard deduction equals or exceeds your itemized deductions. Review your deduction choice.");
  }
  const deductionUsed = itemized ?? standard.standardDeduction;
  const totalDeductions = deductionUsed.plus(schedule1A ?? 0).plus(cashGift ?? 0);
  const taxable = zeroFloor(agi.minus(totalDeductions));
  const capital = dividend || reportedGain.gt(0)
    ? calculateCapitalGainsTax(taxable, d(dividend?.qualified), reportedGain, taxpayer.filingStatus, constants) : undefined;
  const tax = roundDollar(capital?.tax ?? calculateRegularIncomeTax(taxable, taxpayer.filingStatus, constants));
  if (minimumTax) checkOrdinaryW2MinimumTax(taxYear, agi, standard.standardDeduction, tax);
  const overpayment = payments.gt(tax) ? payments.minus(tax).toFixed() : undefined;
  const owing = tax.gt(payments) ? tax.minus(payments).toFixed() : undefined;
  const income = reportedWages.toFixed();
  const deduction = deductionUsed.toFixed();
  const assessed = tax.toFixed();
  const paid = payments.toFixed();
  return {
    taxYear, ...(claimedStudent ? { primaryClaimedAsDependent: true as const } : {}),
    ...(confirmedBlind ? { primaryBlind: true as const } : {}),
    authority: { annualInstructions: taxYear === 2025 ? "final" : "awaiting-final", taxTable: regularIncomeTaxSource(constants),
      ...(capital && capital.method !== "ordinary" ? { regularTaxMethod: capital.method }
        : taxable.gte("100000") ? { regularTaxMethod: "computation-worksheet" as const } : {}),
    },
    ...(capital ? {dividendWorksheet:capital.lines} : {}),
    lines: {
      "1a": income, "1z": income, ...(educator || government || studentLoan || personalHsa || earlyWithdrawalPenalty ? { "8": benefits.toFixed() } : {}),
      ...(dividend ? { "3a": roundDollar(dividend.qualified).toFixed(), "3b": roundDollar(dividend.ordinary).toFixed() } : {}),
      ...(longTermCapitalGain?.gt(0) ? { "7a": reportedGain.toFixed() } : {}),
      ...(bankInterest ? { "2b": reportedInterest.toFixed() } : {}),
      ...(pension?.ira ? { "4b": pension.taxable.toFixed() } : pension ? { "5b": pension.taxable.toFixed() } : {}),
      ...(retirement ? {"6a":retirement.total.toFixed(),"6b":retirement.taxable.toFixed()} : {}), "9": totalIncome.toFixed(),
      "10": adjustment.toFixed(), "11a": agi.toFixed(), "11b": agi.toFixed(),
      ...(schedule1A ? { [taxYear === 2025 ? "13b" : "13a"]: schedule1A.toFixed() } : {}),
      ...(cashGift && taxYear === 2026 ? { "12f": cashGift.toFixed() } : {}),
      "12e": deduction, "14": totalDeductions.toFixed(), "15": taxable.toFixed(), "16": assessed, "17": "0", "18": assessed,
      "21": "0", "22": assessed, "23": "0",
      ...(taxYear === 2025 ? { "24": assessed, "32": "0" } : { "24a": assessed, "24b": "0", "24c": assessed, "32a": "0", "32b": "0", "32c": "0" }),
      "25a": payrollPaid.toFixed(), "25b": statementWithholding.toFixed(), "25c": "0", "25d": paid, "26": "0", "27a": "0", "28": "0", "29": "0", "30": "0", "31": "0",
      "33": paid, "34": overpayment, "35a": originals.fullRefundRequested ? overpayment : undefined, "37": owing,
    },
  };
}
