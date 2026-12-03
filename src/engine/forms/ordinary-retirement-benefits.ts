/** Spec: spec/federal/ordinary-w2-social-security.yaml */
import {z} from "zod";
import type {Taxpayer} from "@/models/inputs.js";
import {d, roundDollar} from "@/utils/decimal.js";
import {calculateSocialSecurityBenefitsWorksheet} from "./social-security-benefits-worksheet.js";

const amount = z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/u);
const source = z.string().trim().min(1);
export const RetirementStatement = z.strictObject({
  sourceType:z.literal("ssa-1099"), sourceTaxYear:z.enum(["2025","2026"]), accountReference:source,
  beneficiaryRole:z.literal("primary"), recipient:source, beneficiaryTaxIdLast4:z.string().regex(/^\d{4}$/u),
  benefitsPaid:amount, benefitsRepaid:amount, netBenefits:amount, federalWithheld:amount,
  priorYearBenefits:z.literal(false), priorYearBenefitsAmount:amount.optional(), sourceFactsConfirmed:z.literal(true),
});
export const RetirementEvidence = z.strictObject({
  recipientSsn:z.string().regex(/^(?:\d{9}|\d{3}-\d{2}-\d{4})$/u), medicarePremiums:amount,
  retirementOnlyConfirmed:z.literal(true), noOtherItemsConfirmed:z.literal(true),
});

export function reconcileRetirementBenefits(taxpayer:Taxpayer, wages:string, statement:z.output<typeof RetirementStatement>,
  evidence:z.output<typeof RetirementEvidence>, wageReference:string, wholeDollarWorksheet = false) {
  const normalize = (v:string) => v.trim().replace(/\s+/gu," ").toUpperCase();
  const person = taxpayer.primary;
  const ssn = person.ssn?.replaceAll("-","");
  if (person.dateOfBirth > `${taxpayer.taxYear-62}-12-31` || !ssn || ssn !== evidence.recipientSsn.replaceAll("-","") || !ssn.endsWith(statement.beneficiaryTaxIdLast4) ||
      normalize(statement.recipient) !== normalize(person.firstName+" "+person.lastName) ||
      statement.sourceTaxYear !== String(taxpayer.taxYear) || normalize(wageReference)===normalize(statement.accountReference) ||
      !d(statement.benefitsPaid).minus(statement.benefitsRepaid).eq(statement.netBenefits) || !d(statement.netBenefits).gt(0) ||
      !d(statement.priorYearBenefitsAmount).isZero() || d(statement.federalWithheld).plus(evidence.medicarePremiums).gt(statement.benefitsPaid)) {
    throw new Error("Reconcile the beneficiary, year, benefits, premiums and withholding on the original SSA-1099.");
  }
  const benefits = d(statement.netBenefits);
  return calculateSocialSecurityBenefitsWorksheet({taxYear:taxpayer.taxYear,filingStatus:"single",
    benefitsReceived:wholeDollarWorksheet ? roundDollar(benefits) : benefits,otherIncome:d(wages),taxExemptInterest:d(0)});
}
