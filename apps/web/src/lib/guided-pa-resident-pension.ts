import { d } from "@/utils/decimal";
import { Form1099RSchema, type TaxYearInput } from "@/models/inputs";
import type { PARetirementSources } from "@/models/pa-retirement-sources";

type Row = PARetirementSources["statements"][number];
type Qualification = Row["qualification"];

/** An empty amount is the supported no-boxes case. Undefined requires a different method. */
export function readPAResidentPensionWithholding(input: TaxYearInput) {
  const [original] = input.form1099R ?? [];
  if (input.taxpayer.taxYear !== 2025 || input.form1099R?.length !== 1 || !original ||
      original.distributionCode !== "7" || original.iraSepSimple !== false || original.locality ||
      !d(original.localTaxWithheld).isZero()) return undefined;
  const primary = d(original.stateWithheld), alias = d(original.stateTaxWithheld);
  if (primary.isNegative() || alias.isNegative() || (primary.gt(0) && alias.gt(0) && !primary.eq(alias))) return undefined;
  const withheld = primary.gt(0) ? primary : alias;
  if (!original.state && withheld.isZero() && d(original.stateDistribution).isZero()) return "";
  if (input.taxpayer.filingStatus !== "single" || input.w2s.length || input.formSSA1099?.length !== 1 ||
      original.state !== "PA" || !withheld.gt(0) || withheld.decimalPlaces() > 2 ||
      !d(original.stateDistribution).eq(original.grossDistribution)) return undefined;
  return withheld.toFixed(2);
}

export function readBoundPAPensionWithholding(input: TaxYearInput, row: Row, amount: string): Row["withholding"] {
  const current = Form1099RSchema.safeParse(input.form1099R?.[0]);
  const retained = Form1099RSchema.safeParse(row.original);
  if (current.success && retained.success && JSON.stringify(current.data) === JSON.stringify(retained.data) &&
      row.withholding?.state === "PA" && d(row.withholding.amount).eq(amount)) return row.withholding;
  return { state: "PA", amount, sourceReference: "", actuallyWithheldConfirmed: null, notRefundedTransferredOrCreditedElsewhereConfirmed: null };
}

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

/** Bind the plan and the taxpayer's withholding confirmation to the displayed statement. */
export function confirmPAResidentPension(input: TaxYearInput, source: PARetirementSources): PARetirementSources {
  return bindPAResidentPension(input, source, readPAResidentPensionWithholding(input));
}

/** The separate 2026 estimate's engine validates no state/local rows and exact qualification. */
export function bindPA2026PensionEstimateSource(input: TaxYearInput, source: PARetirementSources): PARetirementSources {
  if (input.taxpayer.taxYear !== 2026) throw new Error("Use the actual 2026 employer pension.");
  return bindPAResidentPension(input, source, "");
}

function bindPAResidentPension(input: TaxYearInput, source: PARetirementSources, amount: string | undefined): PARetirementSources {
  const [original] = input.form1099R ?? [], [row] = source.statements;
  if (amount === undefined || !row ||
      !paPensionQuestions.every(question => question.keys.every(key => row.qualification[key] === true))) {
    throw new Error("Check the qualifying plan records and the state boxes on your current Code 7 Form 1099-R.");
  }
  const withholding = amount ? readBoundPAPensionWithholding(input, row, amount) :
    { state: "", amount: "0", actuallyWithheldConfirmed: true, notRefundedTransferredOrCreditedElsewhereConfirmed: true, sourceReference: row.sourceReference };
  if (amount && (!withholding.sourceReference.trim() || withholding.actuallyWithheldConfirmed !== true ||
      withholding.notRefundedTransferredOrCreditedElsewhereConfirmed !== true)) {
    throw new Error("Confirm the actual Pennsylvania withholding and that none was refunded, transferred or credited elsewhere.");
  }
  const owner = startPAResidentPension(input).statements[0].owner;
  return { ...source, sourceReference: row.sourceReference, sourceFactsConfirmed: true, allOriginalRetirementStatementsIncludedConfirmed: true,
    owner: { accountHolder: "primary", originalTaxpayer: owner }, statements: [{ ...row, original: structuredClone(original), owner, withholding, sourceFactsConfirmed: true }] };
}
