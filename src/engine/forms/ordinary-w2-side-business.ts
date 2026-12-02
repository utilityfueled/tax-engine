import {z} from "zod";
import {BusinessExpensesSchema, Form1099NecSchema, ScheduleCInputSchema, TaxYearInputSchema, type Taxpayer, type W2} from "@/models/inputs.js";
import {getConstants} from "@/models/constants.js";
import {FEDERAL_2026_CONSTANTS} from "@/models/federal-2026-indexed.js";
import {d, roundDollar, zeroFloor} from "@/utils/decimal.js";
import {isActualDate} from "@/utils/civil-date.js";
import {calculateRegularIncomeTax} from "@/utils/tax-math.js";
import {calculateScheduleC} from "../schedules/schedule-c.js";
import {calculateScheduleSE} from "../schedules/schedule-se.js";
import {calculateForm8995} from "./form-8995.js";
import type {OrdinaryW2Form1040Result} from "./form-1040-ordinary-w2-candidate.js";

const money = z.string().regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/);
const zero = money.refine(value => d(value).isZero());
const label = z.string().trim().min(1);
const expenseFields = BusinessExpensesSchema.strict().extend({supplies:money}).refine(expenses =>
  Object.entries(expenses).every(([k,v]) => k === "supplies" || v === undefined || zero.safeParse(v).success));
const business = ScheduleCInputSchema.pick({accountHolder:true, accountingMethod:true, allInvestmentAtRisk:true, qbiMateriallyParticipated:true,
  principalBusinessActivity:true,businessCode:true, grossReceipts:true, returnsAndAllowances:true, costOfGoodsSold:true,otherIncome:true,
  w2WagesPaid:true,ubiaQualifiedProperty:true,isSST:true,expenses:true}).strict().extend({
    accountHolder:z.literal("primary"), accountingMethod:z.literal("cash"), allInvestmentAtRisk:z.literal(true), qbiMateriallyParticipated:z.literal(true),
    principalBusinessActivity:label,businessCode:z.literal("541430"),grossReceipts:money, returnsAndAllowances:zero,costOfGoodsSold:zero,otherIncome:zero,
    w2WagesPaid:zero,ubiaQualifiedProperty:zero,isSST:z.literal(false),expenses:expenseFields});
const nec = Form1099NecSchema.pick({taxYear:true, payer:true,payerTin:true,accountHolder:true,nonemployeeCompensation:true,federalWithheld:true,
  cashTips:true,qualifiedOvertimeCompensation:true,treasuryTippedOccupationCodes:true,stateWithheld:true,stateIncome:true}).strict().extend({
    taxYear:z.number().int(),payer:label,payerTin:z.string().regex(/^\d{2}-?\d{7}$/),accountHolder:z.literal("primary"),nonemployeeCompensation:money,
    federalWithheld:zero,cashTips:zero.optional(),qualifiedOvertimeCompensation:zero.optional(),treasuryTippedOccupationCodes:z.tuple([]).optional(),stateWithheld:zero,stateIncome:zero});
export const SideBusinessRecords = z.strictObject({business, nec});
export const SideBusinessProof = z.strictObject({necReference:label,recipientSsn:z.string().regex(/^(?:\d{9}|\d{3}-\d{2}-\d{4})$/),
  ledgerReference:label,supplyDate:z.string().refine(isActualDate),suppliesReference:label,suppliesPaid:money,
  receiptsReconciled:z.literal(true),otherItemsExcluded:z.literal(true),businessAtHomeAddress:z.literal(true),
  existingBusiness:z.literal(true),no1099Payments:z.literal(true),noTradeNameOrEin:z.literal(true),qualifiedDomesticBusiness:z.literal(true)});

export function calculateOrdinarySideBusiness(taxpayer: Taxpayer,w2: W2, records:z.output<typeof SideBusinessRecords>, proof:z.output<typeof SideBusinessProof>,
  wageReference:string, observedThrough:string, base:OrdinaryW2Form1040Result, fullRefund:boolean) {
  const year = base.taxYear;
  const {business,nec} = records;
  if (nec.taxYear !== year || proof.recipientSsn.replaceAll("-","") !== taxpayer.primary.ssn?.replaceAll("-","") ||
      new Set([proof.necReference,proof.ledgerReference,proof.suppliesReference,wageReference]).size !== 4 ||
      !proof.supplyDate.startsWith(year+"-") || proof.supplyDate > observedThrough || !d(business.expenses.supplies).eq(proof.suppliesPaid) ||
      !d(business.grossReceipts).eq(nec.nonemployeeCompensation) || !d(proof.suppliesPaid).gt(0) ||
      (year === 2026 && (nec.cashTips === undefined || nec.qualifiedOvertimeCompensation === undefined)) ||
      nec.payerTin.replaceAll("-","") === w2.employer.ein.replaceAll("-","")) {
    throw new Error("Reconcile this taxpayer's original 1099-NEC, receipts and supply costs to the same business and year.");
  }
  const constants = year === 2025 ? getConstants(2025) : FEDERAL_2026_CONSTANTS;
  const input = TaxYearInputSchema.parse({taxpayer,w2s:[w2],form1099Nec:[nec],scheduleC:business});
  const scheduleC = calculateScheduleC(input,input.scheduleC);
  const profit = roundDollar(scheduleC.netProfit);
  if (!profit.eq(roundDollar(scheduleC.grossReceipts).minus(roundDollar(scheduleC.totalExpenses)))) {
    throw new Error("Check the rounded Schedule C receipts and expenses before copying net profit.");
  }
  const scheduleSE = calculateScheduleSE(input,constants,profit);
  if (!scheduleSE.sourceFactsVerified || !scheduleSE.totalSETax.gt(0) || d(w2.medicareWages).plus(scheduleSE.earningsSubjectToSETax).gt(constants.additionalMedicareTax.threshold.single)) throw new Error("Review profit and the regular Schedule SE source facts.");
  const income = d(base.lines["1a"]).plus(profit);
  const agi = income.minus(scheduleSE.deductibleHalf);
  if (agi.gt(constants.amt.exemption.single)) throw new Error("Check the alternative minimum tax before preparing this business return.");
  const beforeQbi = zeroFloor(agi.minus(base.lines["12e"]!));
  const form8995 = calculateForm8995({taxYear:year, priorYearActiveQBILoss:d(0),priorYearQBILoss:d(0),priorYearReitPtpLoss:d(0),
    qbiSources:[{name:business.principalBusinessActivity,qbi:profit.minus(scheduleSE.deductibleHalf),materiallyParticipated:true}],
    taxableIncomeBeforeQBI:beforeQbi,netCapitalGain:d(0),qualifiedDividends:d(0)});
  const totalDeductions = d(base.lines["12e"]).plus(form8995.qbiDeduction);
  const taxable = zeroFloor(agi.minus(totalDeductions)), regular = roundDollar(calculateRegularIncomeTax(taxable,"single",constants));
  const total = regular.plus(scheduleSE.totalSETax), balance=total.minus(base.lines["33"]!);
  if (balance.gte(1000)) throw new Error("Review estimated payments and the potential underpayment penalty before preparing this return.");
  const form1040 = {...base, lines:{...base.lines,"8":profit.toFixed(),"9":income.toFixed(),"10":scheduleSE.deductibleHalf.toFixed(),
    "11a":agi.toFixed(),"11b":agi.toFixed(),[year===2025?"13a":"13b"]:form8995.qbiDeduction.toFixed(),
    "14":totalDeductions.toFixed(),"15":taxable.toFixed(),"16":regular.toFixed(),"18":regular.toFixed(),"22":regular.toFixed(),
    "23":scheduleSE.totalSETax.toFixed(),...(year===2025?{"24":total.toFixed()}:{"24a":total.toFixed(),"24c":total.toFixed()}),
    "34":balance.lt(0)?balance.neg().toFixed():undefined,"35a":fullRefund&&balance.lt(0)?balance.neg().toFixed():undefined,"37":balance.gt(0)?balance.toFixed():undefined}};
  return {form1040,scheduleC,scheduleSE,form8995};
}
