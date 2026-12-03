import Decimal from "decimal.js";
import type { Form1099Int, TaxYearInput } from "./inputs.js";
import { OrdinaryBankInterestSchema } from "./ordinary-bank-interest.js";

/** Guided canonical originals can contain undefined optional properties after validation. */
export function readOhio2025OrdinaryBankStatement(statements: Form1099Int[]) {
  const [statement] = statements;
  if (statements.length !== 1 || statement?.taxYear !== 2025) return null;
  const defined = Object.fromEntries(Object.entries(statement).filter(([, value]) => value !== undefined));
  const result = OrdinaryBankInterestSchema.safeParse(defined);
  return result.success ? result.data : null;
}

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

export function hasOrdinaryOhioW2Sources(input: TaxYearInput) {
  return ordinaryOhioWageSources(input, false);
}
export function hasOrdinaryOhioJointW2Sources(input: TaxYearInput) {
  return ordinaryOhioWageSources(input, true);
}

function ordinaryOhioWageSources(input: TaxYearInput, joint: boolean): boolean {
  const { taxpayer, w2s, standardDeductionFacts, deductionElection, childTaxCredit, scheduleBPartThree, form1099Int,
    ohioPayments: _payments, ohioResidency: _residence, ohioReturnHeaderSources: _header, ...otherSources } = input;
  if ((form1099Int.length > 0 && !readOhio2025OrdinaryBankStatement(form1099Int))
    || !Object.values(otherSources).every(absent) || !inactiveCredit(childTaxCredit)
    || (deductionElection !== undefined && deductionElection !== "standard")
    || (scheduleBPartThree && !Object.values(scheduleBPartThree).every(value => value === false || absent(value)))
    || !standardDeductionFacts || standardDeductionFacts.primaryCanBeClaimedAsDependent !== false
    || !Object.values(standardDeductionFacts).every(value => value === false || value == null)) return false;

  const w2 = w2s[0];
  if (!w2 || w2s.length !== 1 || w2.taxYear !== 2025 || taxpayer.dependents.length) return false;
  if (joint) {
    if (taxpayer.taxYear !== 2025 || taxpayer.filingStatus !== "married_filing_jointly" || !taxpayer.spouse || form1099Int.length ||
        standardDeductionFacts.spouseCanBeClaimedAsDependent !== false || (w2.accountHolder !== "primary" && w2.accountHolder !== "spouse")) return false;
  } else if (taxpayer.filingStatus !== "single" || taxpayer.spouse || w2.accountHolder !== "primary") return false;
  const { wages, stateLocalSources, taxYear: _year, accountHolder: _owner, employer: _employer,
    federalWithheld: _withholding, socialSecurityWages: _ssWages, socialSecurityWithheld: _ssTax,
    medicareWages: _medicareWages, medicareWithheld: _medicareTax, state: _state,
    stateWages: _stateWages, stateTaxWithheld: _stateTax, locality, localityName, ...otherBoxes } = w2;
  const state = stateLocalSources?.stateRows[0];
  if (!state || stateLocalSources?.stateRows.length !== 1 || stateLocalSources.localRows.length
    || locality || localityName || state.state !== "OH" || !new Decimal(state.wages).eq(wages)
    || !new Decimal(state.withheld).gt(0) || !Object.values(otherBoxes).every(value =>
      absent(value) || (typeof value === "string" && /^0+(?:\.0+)?$/u.test(value)))) return false;

  return true;
}
