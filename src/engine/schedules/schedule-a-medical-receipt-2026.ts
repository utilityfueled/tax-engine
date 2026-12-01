// Spec: spec/federal/schedule-a-medical-receipt-2026.yaml
import type Decimal from "decimal.js";
import { ScheduleAMedicalReceipt2026Schema } from "@/models/schedule-a-medical-receipt-2026.js";
import { isActualDate } from "@/utils/civil-date.js";
import { d } from "@/utils/decimal.js";
import { sumSourceMoney } from "@/utils/sum-source-money.js";

export function calculateScheduleAMedicalReceipt2026({
  source, taxYear, singleWithoutSpouse, hasMileage, retainedAmounts, today, asOfDate = today,
}: {
  source?: unknown;
  taxYear?: number | null;
  singleWithoutSpouse: boolean;
  hasMileage: boolean;
  retainedAmounts: readonly (Decimal | undefined)[];
  today: string;
  asOfDate?: string;
}) {
  if (source === undefined) {
    if (taxYear === 2026 && !hasMileage && retainedAmounts.some(amount => amount !== undefined && !amount.isZero())) {
      throw new Error("Confirm the original 2026 medical receipt and any insurance reimbursement before claiming the saved medical amount.");
    }
    return undefined;
  }
  if (taxYear !== 2026 || !singleWithoutSpouse) throw new Error("The medical receipt requires a 2026 single taxpayer claiming their own care.");
  if (hasMileage) throw new Error("The medical receipt and medical mileage require separate reconciliation.");
  const receipt = ScheduleAMedicalReceipt2026Schema.safeParse(source);
  if (!receipt.success) throw new Error("Complete the medical receipt, actual payment dates and amounts, and all applicable confirmations.");
  if (!isActualDate(asOfDate) || asOfDate > today) {
    throw new Error("The medical receipt requires a valid calculation as-of date on or before today.");
  }
  const facts = receipt.data;
  const reimbursement = facts.reimbursement;
  if (facts.paidOn > asOfDate || (reimbursement.received && reimbursement.receivedOn > asOfDate)) {
    throw new Error("The medical receipt and reimbursement must have actual dates on or before the calculation as-of date.");
  }
  if (reimbursement.received && reimbursement.receivedOn < facts.paidOn) {
    throw new Error("The medical receipt reimbursement must be received on or after the date the taxpayer paid.");
  }
  const grossPaid = d(facts.grossPaid);
  const reimbursed = d(reimbursement.received ? reimbursement.amount : "0");
  if (reimbursed.gt(grossPaid)) throw new Error("The medical receipt reimbursement cannot exceed the amount paid.");
  const net = sumSourceMoney(grossPaid, reimbursed.negated());
  if (retainedAmounts.some(amount => amount !== undefined && !amount.eq(grossPaid) && !amount.eq(net))) {
    throw new Error("The medical receipt must reconcile to the saved total using either the gross or net paid amount.");
  }
  return { facts, grossPaid, reimbursed, net };
}
