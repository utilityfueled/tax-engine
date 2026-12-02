/** Spec: spec/state/oh-late-ordinary-w2-refund.yaml. */
import Decimal from "decimal.js";
import type { TaxYearInput } from "@/models/inputs.js";
import type { OhioPaymentFacts } from "@/models/ohio-payments.js";

export const OHIO_LATE_W2_REFUND = "ohio-2025-late-original-w2-refund" as const;

function absent(value: unknown): boolean {
  return value == null || (Array.isArray(value) && value.length === 0);
}

/** The guided bridge emits an inactive child-credit questionnaire even without dependents. */
function inactiveCredit(credit: TaxYearInput["childTaxCredit"]): boolean {
  if (!credit) return true;
  const { bonaFidePuertoRicoResident, puertoRicoExcludedIncome, form4563ExcludedIncome,
    possessionIncomeExclusion, nonTaxableCombatPayElection, ...other } = credit;
  return !bonaFidePuertoRicoResident && Object.values(other).every(absent)
    && [puertoRicoExcludedIncome, form4563ExcludedIncome, possessionIncomeExclusion, nonTaxableCombatPayElection]
      .every(amount => amount === undefined || new Decimal(amount).isZero());
}

export function lateW2RefundAccount(input: TaxYearInput, facts: OhioPaymentFacts): boolean {
  const { taxpayer, w2s, standardDeductionFacts, deductionElection, childTaxCredit, scheduleBPartThree,
    ohioPayments: _payments, ohioResidency: _residence, ohioReturnHeaderSources: _header, ...otherSources } = input;
  if (!Object.values(otherSources).every(absent) || !inactiveCredit(childTaxCredit)
    || (deductionElection !== undefined && deductionElection !== "standard")
    || (scheduleBPartThree && !Object.values(scheduleBPartThree).every(value => value === false || absent(value)))
    || !standardDeductionFacts || standardDeductionFacts.primaryCanBeClaimedAsDependent !== false
    || !Object.values(standardDeductionFacts).every(value => value === false || value == null)) return false;

  const w2 = w2s[0];
  if (taxpayer.filingStatus !== "single" || taxpayer.spouse || taxpayer.dependents.length || w2s.length !== 1
    || !w2 || w2.accountHolder !== "primary" || w2.taxYear !== 2025) return false;
  const { wages, stateLocalSources, taxYear: _year, accountHolder: _owner, employer: _employer,
    federalWithheld: _withholding, socialSecurityWages: _ssWages, socialSecurityWithheld: _ssTax,
    medicareWages: _medicareWages, medicareWithheld: _medicareTax, state: _state,
    stateWages: _stateWages, stateTaxWithheld: _stateTax, locality, localityName, ...otherBoxes } = w2;
  const state = stateLocalSources?.stateRows[0];
  if (!state || stateLocalSources?.stateRows.length !== 1 || stateLocalSources.localRows.length
    || locality || localityName || state.state !== "OH" || !new Decimal(state.wages).eq(wages)
    || !new Decimal(state.withheld).gt(0) || !Object.values(otherBoxes).every(value =>
      absent(value) || (typeof value === "string" && /^0+(?:\.0+)?$/u.test(value)))) return false;

  return facts.currentTiming.kind === "expected" && facts.returnKind === "original"
    && facts.filingExtension.kind === "none" && facts.paymentExtension.kind === "none"
    && facts.remainingTaxPayment.status === "no_remaining_tax" && !facts.paymentRows.length
    && facts.priorCreditCarryforward.status === "none"
    && [facts.balanceFacts.useTax, facts.balanceFacts.outgoingCarryforward, facts.balanceFacts.donations]
      .every(amount => new Decimal(amount).isZero());
}
