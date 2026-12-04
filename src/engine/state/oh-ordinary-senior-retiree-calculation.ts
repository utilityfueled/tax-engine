import { z } from "zod";
import { d } from "@/utils/decimal.js";
import { calculateOhioResidentReturn } from "./oh-return.js";
import { computeMedicalHealthCareExpensesWorksheet } from "./oh-schedule-adjustments.js";

const reportedDollars = z.string().regex(/^\d{1,12}$/u);
const sources = z.strictObject({
  taxYear: z.literal(2025),
  dateOfBirth: z.iso.date().refine(date => date <= "1960-12-31"),
  federalPension: reportedDollars,
  federalTaxableSocialSecurity: reportedDollars,
  federalAgi: reportedDollars,
  medicarePremiums: z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/u),
  pensionOnAccountOfRetirement: z.literal(true),
  priorLumpSumRetirementCredit: z.literal(false),
  priorLumpSumDistributionCredit: z.literal(false),
  otherOhioAdjustmentsOrCredits: z.literal(false),
  onlyUnreimbursedSsaMedicare: z.literal(true),
});

const creditLines = new Set(["2", "4", "9", "40"]);
const it1040IncomeTaxLines = new Set(["1", "2a", "2b", "3", "4", "5", "6", "7", "8a", "8b", "8c", "9", "10"]);

/** Spec: state/oh-ordinary-senior-retiree-calculation.yaml. */
export function calculateOhioOrdinarySeniorRetiree(input: unknown) {
  const parsed = sources.safeParse(input);
  if (!parsed.success) throw new Error("Review your 2025 Ohio credit answers, age, and reported federal amounts.");
  const { taxYear, federalAgi, federalPension, federalTaxableSocialSecurity, medicarePremiums } = parsed.data;
  if (!d(federalPension).gt(0) || !d(federalPension).plus(federalTaxableSocialSecurity).eq(federalAgi)) {
    throw new Error("The reported 2025 pension and taxable Social Security must add up to federal adjusted gross income.");
  }

  const medicalSources = {
    federalAgi,
    medicalInsurancePremiumsDuringMedicareOrEmployerEligibility: medicarePremiums,
  };
  const { it1040, scheduleOfAdjustments, scheduleOfCredits } = calculateOhioResidentReturn({
    ...medicalSources,
    taxYear,
    filingStatus: "single",
    exemptions: 1,
    taxableSocialSecurity: federalTaxableSocialSecurity,
    retirementIncome: federalPension,
    isSenior: true,
  });
  return {
    lines: {
      federalAgi: it1040.line1_federalAgi,
      socialSecurityDeduction: scheduleOfAdjustments.line17_socialSecurityDeduction,
      medicalDeduction: scheduleOfAdjustments.line44_medicalHealthCareExpensesDeduction,
      deductions: it1040.line2b_deductions,
      ohioAgi: it1040.line3_ohioAgi,
      exemption: it1040.line4_exemptions,
      ohioTaxableIncome: it1040.line5_ohioTaxableIncome,
      taxBeforeCredits: it1040.line8c_totalTax,
      retirementCredit: scheduleOfCredits.line2_retirementIncomeCredit,
      seniorCredit: scheduleOfCredits.line4_seniorCitizenCredit,
      exemptionCredit: scheduleOfCredits.line9_exemptionCredit,
      nonrefundableCredits: it1040.line9_nonrefundableCredits,
      taxAfterCredits: it1040.line10_taxAfterCredits,
    },
    medicalWorksheet: computeMedicalHealthCareExpensesWorksheet(medicalSources),
    audit: [
      ...scheduleOfAdjustments.lines
        .filter(({ line }) => line === "27" || line === "44" || line === "47")
        // The shared workpaper still labels this deduction with its legacy line.
        .map(entry => entry.line === "27" ? { ...entry, line: "16" } : entry),
      ...scheduleOfCredits.lines.filter(({ line }) => creditLines.has(line)),
      ...it1040.lines.filter(({ line }) => it1040IncomeTaxLines.has(line)),
    ],
  };
}
