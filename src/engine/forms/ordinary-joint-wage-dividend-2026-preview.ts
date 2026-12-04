// Spec: spec/federal/ordinary-joint-wage-dividend-2026-preview.yaml.
import { FEDERAL_2026_CONSTANTS, FEDERAL_2026_INDEXED } from "@/models/federal-2026-indexed.js";
import type { TaxYearInput } from "@/models/inputs.js";
import { DomesticScheduleBAnswersSchema, exceedsScheduleBIncomeThreshold } from "@/models/ordinary-bank-interest.js";
import { isActualDate } from "@/utils/civil-date.js";
import { d, roundDollar, zeroFloor } from "@/utils/decimal.js";
import { calculateCapitalGainsTax } from "@/utils/tax-math.js";
import { resolveDirectQualifiedDividend } from "../qualified-dividend-source.js";
import { reportedWageAndSavingsLines, specialW2Boxes } from "./form-1040-ordinary-reported-wages.js";
import { calculateForm8959 } from "./form-8959.js";
import { calculateStandardDeduction } from "./standard-deduction.js";

const allowedSources = new Set<keyof TaxYearInput>([
  "taxpayer", "w2s", "form1099Div", "standardDeductionFacts", "deductionElection", "scheduleBPartThree", "childTaxCredit",
]);
const isActualMoney = (value: unknown): value is string => typeof value === "string" && /^\d+(?:\.\d{1,2})?$/u.test(value);

export function calculateOrdinaryJointWageDividend2026Preview(input: TaxYearInput, observedThrough: string, today: string) {
  const { taxpayer, standardDeductionFacts: facts, scheduleBPartThree: foreign, childTaxCredit: child } = input;
  const { primary, spouse, filingStatus } = taxpayer;
  const [wage] = input.w2s;
  const [dividend] = input.form1099Div;
  if (taxpayer.taxYear !== 2026 || filingStatus !== "married_filing_jointly" || !spouse || taxpayer.dependents.length ||
      input.deductionElection !== "standard" || input.w2s.length !== 1 || input.form1099Div.length !== 1 ||
      Object.entries(input).some(([key, value]) => !allowedSources.has(key as keyof TaxYearInput) &&
        value != null && !(Array.isArray(value) && !value.length))) {
    throw new Error("This estimate covers one W-2 and one domestic dividend statement for spouses who use the standard deduction.");
  }
  if (!isActualDate(today) || !isActualDate(observedThrough) || !observedThrough.startsWith("2026-") || observedThrough > today) {
    throw new Error("Enter an actual 2026 date through which you checked both spouses’ records.");
  }
  const taxpayerId = (ssn: string) => ssn.replaceAll("-", "");
  if (!/^\d{9}$/u.test(taxpayerId(primary.ssn)) || !/^\d{9}$/u.test(taxpayerId(spouse.ssn)) ||
      taxpayerId(primary.ssn) === taxpayerId(spouse.ssn) || [primary, spouse].some(person =>
        !isActualDate(person.dateOfBirth) || person.dateOfBirth > "2008-12-31") || facts?.primaryDeathDate !== null || facts.spouseDeathDate !== null ||
      facts.nonresidentAlien !== false || facts.dualStatusAlien !== false || facts.shortTaxYear !== false ||
      facts.residentJointElection === true || child?.bonaFidePuertoRicoResident ||
      [child?.puertoRicoExcludedIncome, child?.form4563ExcludedIncome, child?.possessionIncomeExclusion,
        child?.nonTaxableCombatPayElection].some(value => !d(value).isZero())) {
    throw new Error("Review both spouses’ identities, residence and tax-year facts.");
  }
  if (wage.taxYear !== 2026 || !wage.accountHolder || !wage.employer.name.trim() || !wage.employer.ein.trim() ||
      !isActualMoney(wage.wages) || !isActualMoney(wage.federalWithheld) ||
      !isActualMoney(wage.box10DependentCareBenefits) ||
      d(wage.federalWithheld).gt(wage.wages) || wage.militaryService || wage.treasuryTippedOccupationCodes?.length ||
      specialW2Boxes.some(key => !d(wage[key]).isZero())) {
    throw new Error("Review the original 2026 W-2, its recipient and the actual wage and withholding boxes.");
  }
  if (!isActualMoney(wage.medicareWages) || !isActualMoney(wage.medicareWithheld)) {
    throw new Error("Enter the actual Medicare wages and withholding from W-2 Box 5 and Box 6.");
  }
  const constants = FEDERAL_2026_CONSTANTS;
  const medicare = calculateForm8959(input, d(0), filingStatus, constants);
  // Employers use a $200,000 withholding threshold regardless of filing status.
  if (d(wage.medicareWages).gt("200000") || !medicare.additionalMedicareTax.isZero() || !medicare.withholdingCredit.isZero()) {
    throw new Error("Review Additional Medicare Tax and withholding on Form 8959 before using this estimate.");
  }
  const holding = dividend.directQualifiedDividendFacts2026;
  if (dividend.taxYear !== 2026 || !dividend.accountHolder || !dividend.payer.trim() ||
      !isActualMoney(dividend.ordinaryDividends) || !isActualMoney(dividend.qualifiedDividends) || !isActualMoney(dividend.federalWithheld) ||
      d(dividend.qualifiedDividends).lt("0.50") || d(dividend.federalWithheld).gt(dividend.ordinaryDividends) ||
      !holding || holding.positionEnded !== false || holding.relatedPaymentObligation !== false ||
      dividend.foreignCountry || dividend.directReitDividendFacts || dividend.privateActivityBondFacts ||
      [dividend.totalCapitalGainDistributions, dividend.section1250Gain, dividend.section1202Gain, dividend.collectiblesGain,
        dividend.nondividendDistributions, dividend.section199ADividends, dividend.foreignTaxPaid, dividend.exemptInterestDividends,
        dividend.specifiedPrivateActivityBondInterest, dividend.paExemptInterestDividendAllocation].some(value => !d(value).isZero())) {
    throw new Error("Review the original domestic Form 1099-DIV, its recipient and the purchased common-stock lot.");
  }
  if ((foreign || exceedsScheduleBIncomeThreshold(dividend.ordinaryDividends)) &&
      !DomesticScheduleBAnswersSchema.safeParse(foreign).success) {
    throw new Error("Complete both domestic Schedule B answers for this estimate.");
  }
  const qualified = resolveDirectQualifiedDividend(dividend, {
    taxYear: 2026, filingStatus, spousePresent: true, asOfDate: observedThrough,
  }).amount;
  if (!qualified.eq(dividend.qualifiedDividends)) throw new Error("The Box 1b amount must qualify from the observed lot records.");

  const standard = calculateStandardDeduction({ taxpayer, facts, constants, asOfDate: observedThrough });
  if (!standard.eligibleForStandardDeduction || standard.dependentLimited || standard.additionalBoxes) {
    throw new Error("Confirm the ordinary joint standard deduction for both spouses.");
  }
  const reported = reportedWageAndSavingsLines(d(wage.wages), d(0), d(wage.federalWithheld), d(dividend.federalWithheld));
  const ordinaryDividend = roundDollar(d(dividend.ordinaryDividends));
  const totalIncome = reported.line1a.plus(ordinaryDividend);
  if (d(wage.wages).lt(FEDERAL_2026_INDEXED.eitc.completedPhaseOutMFJ[0]) ||
      d(wage.wages).plus(dividend.ordinaryDividends).gte(constants.amt.exemption[filingStatus]) ||
      totalIncome.gte(constants.amt.exemption[filingStatus])) {
    throw new Error("This income may need a credit or additional tax worksheet outside the estimate.");
  }
  const taxableIncome = zeroFloor(totalIncome.minus(standard.standardDeduction));
  const worksheet = calculateCapitalGainsTax(taxableIncome, qualified, d(0), filingStatus, constants);
  const tax = roundDollar(worksheet.tax);
  const balanceDue = zeroFloor(tax.minus(reported.withholding));
  if (balanceDue.gte(1000)) throw new Error("Review estimated payments and possible underpayment tax for this balance.");
  return { totalIncome, standardDeduction: standard.standardDeduction, taxableIncome, worksheet, tax, reported,
    refund: zeroFloor(reported.withholding.minus(tax)), balanceDue };
}
