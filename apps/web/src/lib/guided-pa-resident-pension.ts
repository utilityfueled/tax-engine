import { d } from "@/utils/decimal";
import type { TaxYearInput } from "@/models/inputs";
import type { PARetirementSources } from "@/models/pa-retirement-sources";

type Row = PARetirementSources["statements"][number];
type Qualification = Row["qualification"];

export const paPensionQuestions = [
  { label: "My former employer’s written, eligible retirement plan provides separation benefits for old age or long service, offers recurring lifetime payments, and restricts early distributions to permitted contributions or disability.",
    keys: ["eligiblePlanConfirmed", "writtenPlanConfirmed", "separationOldAgeLongServiceBenefitsConfirmed", "recurringLifetimePaymentsAvailableConfirmed", "noPreretirementDistributionsExceptPermittedContributionsOrDisabilityConfirmed"] },
  { label: "I retired after meeting the plan’s age and service requirements. These payments are my recurring retirement benefit. I have not returned to work for the plan sponsor. If I have a current employer, it is different.",
    keys: ["retirementAgeAndServiceConditionsMetConfirmed", "recurringOrLumpSumRetirementBenefitConfirmed", "formerEmployerDistinctFromCurrentEmploymentConfirmed", "noReturnToServiceWithSponsoringEmployerConfirmed"] },
  { label: "I checked my full contribution history. This benefit involves no rollover, conversion, insurance or investment contract, death, disability, survivor or early retirement incentive payment, ESOP, KSOP, excess contribution, self-employed or partner plan.",
    keys: ["allEmployeeContributionsKnownConfirmed", "noRolloverOrConversionConfirmed", "noAnnuityInsuranceOrInvestmentContractConfirmed", "noDeathDisabilityOrSurvivorBenefitConfirmed", "noESOPKSOPOrExcessContributionConfirmed", "noEarlyRetirementIncentiveConfirmed", "noSelfEmploymentOrPartnerPlanConfirmed"] },
  { label: "I checked every box on my only 1099-R against the current, uncorrected statement. It shows no state or local withholding or distribution.",
    keys: ["allOriginalBoxesKnownConfirmed", "currentUncorrectedNonvoidOriginalConfirmed"] },
] as const satisfies ReadonlyArray<{ label: string; keys: ReadonlyArray<keyof Qualification> }>;

export function startPAResidentPension(input: TaxYearInput): PARetirementSources {
  const { firstName, lastName, ssn, dateOfBirth } = input.taxpayer.primary;
  const owner = { firstName, lastName, ssn, dateOfBirth };
  const qualification: Qualification = {
    planType: "", planSource: { sourceReference: "" }, formerEmployer: { name: "", ein: "", sourceReference: "" }, administrator: { sourceReference: "" },
    normalRetirementAge: null, actualRetirementDate: "", distributionDate: "", paEmployeeContributions: "", priorRecoveredContributions: "",
    eligiblePlanConfirmed: null, writtenPlanConfirmed: null, separationOldAgeLongServiceBenefitsConfirmed: null, recurringOrLumpSumRetirementBenefitConfirmed: null,
    recurringLifetimePaymentsAvailableConfirmed: null, noPreretirementDistributionsExceptPermittedContributionsOrDisabilityConfirmed: null,
    retirementAgeAndServiceConditionsMetConfirmed: null, allEmployeeContributionsKnownConfirmed: null, noRolloverOrConversionConfirmed: null,
    noAnnuityInsuranceOrInvestmentContractConfirmed: null, noDeathDisabilityOrSurvivorBenefitConfirmed: null, noESOPKSOPOrExcessContributionConfirmed: null,
    allOriginalBoxesKnownConfirmed: null, currentUncorrectedNonvoidOriginalConfirmed: null, formerEmployerDistinctFromCurrentEmploymentConfirmed: null,
    noReturnToServiceWithSponsoringEmployerConfirmed: null, noEarlyRetirementIncentiveConfirmed: null, noSelfEmploymentOrPartnerPlanConfirmed: null,
  };
  return { sourceTaxYear: input.taxpayer.taxYear, sourceReference: "", sourceFactsConfirmed: null, allOriginalRetirementStatementsIncludedConfirmed: null,
    owner: { accountHolder: "primary", originalTaxpayer: owner }, statements: [{ sourceTaxYear: input.taxpayer.taxYear, sourceReference: "",
      sourceFactsConfirmed: null, originalIndex: 0, owner, qualification,
      withholding: { state: "", amount: "", actuallyWithheldConfirmed: null, notRefundedTransferredOrCreditedElsewhereConfirmed: null, sourceReference: "" } }] };
}

/** Explicitly bind the plan and the taxpayer's no-state-box confirmation to the displayed statement. */
export function confirmPAResidentPension(input: TaxYearInput, source: PARetirementSources): PARetirementSources {
  const [original] = input.form1099R ?? [], [row] = source.statements;
  if (input.taxpayer.taxYear !== 2025 || input.form1099R?.length !== 1 || !row || original.distributionCode !== "7" ||
      original.iraSepSimple !== false || original.state || original.locality ||
      [original.stateWithheld, original.stateTaxWithheld, original.stateDistribution, original.localTaxWithheld].some(value => value !== undefined && !d(value).isZero()) ||
      !paPensionQuestions.every(question => question.keys.every(key => row.qualification[key] === true))) {
    throw new Error("Check the qualifying plan records and the state boxes on your current Code 7 Form 1099-R.");
  }
  const owner = startPAResidentPension(input).statements[0].owner;
  return { ...source, sourceReference: row.sourceReference, sourceFactsConfirmed: true, allOriginalRetirementStatementsIncludedConfirmed: true,
    owner: { accountHolder: "primary", originalTaxpayer: owner }, statements: [{ ...row, original: structuredClone(original), owner,
      withholding: { state: "", amount: "0", actuallyWithheldConfirmed: true, notRefundedTransferredOrCreditedElsewhereConfirmed: true, sourceReference: row.sourceReference },
      sourceFactsConfirmed: true }] };
}
