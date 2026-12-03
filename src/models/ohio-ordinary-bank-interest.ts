import Decimal from "decimal.js";
import { isActualDate } from "@/utils/civil-date.js";
import { sumStrings } from "@/utils/decimal.js";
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

/** IT withholding projection only. The SD source and its district settlement are validated separately. */
export function hasOrdinaryOhioSchoolWageSources(input: TaxYearInput): boolean {
  return ordinaryOhioWageSources(input, false, true);
}

function ordinaryOhioWageSources(input: TaxYearInput, joint: boolean, school = false): boolean {
  const { taxpayer, w2s, standardDeductionFacts, deductionElection, childTaxCredit, scheduleBPartThree, form1099Int,
    ohioSchoolDistrict, ohioPayments: _payments, ohioResidency: _residence, ohioReturnHeaderSources: _header, ...otherSources } = input;
  if ((!school && ohioSchoolDistrict !== undefined) || (form1099Int.length > 0 && !readOhio2025OrdinaryBankStatement(form1099Int))
    || !Object.values(otherSources).every(absent) || !inactiveCredit(childTaxCredit)
    || (deductionElection !== undefined && deductionElection !== "standard")
    || (scheduleBPartThree && !Object.values(scheduleBPartThree).every(value => value === false || absent(value)))
    || !standardDeductionFacts || standardDeductionFacts.primaryCanBeClaimedAsDependent !== false
    || !Object.values(standardDeductionFacts).every(value => value === false || value == null)) return false;

  if (taxpayer.dependents.length) {
    const [child] = taxpayer.dependents;
    if (!joint || taxpayer.dependents.length !== 1 || w2s.length !== 2 || !child || child.relationship !== "child" ||
      !isActualDate(child.dateOfBirth) || child.dateOfBirth <= "2008-12-31" || child.dateOfBirth > "2025-12-31" ||
      !child.qualifiesForCTC || !child.ctcSsnEligible || child.qualifiesForODC || !child.qualifiesForEIC ||
      child.monthsLivedWithYou <= 6 || sumStrings(...w2s.map(w2 => w2.wages)).lt("57554")) return false;
  }
  const twoEmployersAndBank = !joint && w2s.length === 2 && form1099Int.length === 1 &&
    new Set(w2s.map(w2 => w2.employer.ein.replaceAll("-", ""))).size === 2;
  if (!w2s.length || w2s.length > (joint || twoEmployersAndBank ? 2 : 1) || w2s.some(w2 => w2.taxYear !== 2025)) return false;
  if (joint) {
    const owners = w2s.map(w2 => w2.accountHolder);
    if (taxpayer.taxYear !== 2025 || taxpayer.filingStatus !== "married_filing_jointly" || !taxpayer.spouse || form1099Int.length
      || standardDeductionFacts.spouseCanBeClaimedAsDependent !== false || owners.some(owner => owner !== "primary" && owner !== "spouse")
      || new Set(owners).size !== w2s.length) return false;
  } else if (taxpayer.filingStatus !== "single" || taxpayer.spouse || w2s.some(w2 => w2.accountHolder !== "primary")) return false;
  return w2s.every(w2 => ordinaryOhioW2(w2, school));
}

function ordinaryOhioW2(w2: TaxYearInput["w2s"][number], school: boolean): boolean {
  const { wages, stateLocalSources, taxYear: _year, accountHolder: _owner, employer: _employer,
    federalWithheld: _withholding, socialSecurityWages: _ssWages, socialSecurityWithheld: _ssTax,
    medicareWages: _medicareWages, medicareWithheld: _medicareTax, state: _state,
    stateWages: _stateWages, stateTaxWithheld: _stateTax, localWages, localTaxWithheld, locality, localityName, ...otherBoxes } = w2;
  const state = stateLocalSources?.stateRows[0];
  const localRows = stateLocalSources?.localRows ?? [];
  const row = localRows[0];
  if (school && row) {
    if (localRows.length !== 1 || row.localityNameStatus !== "reported" || !row.localityName || row.localityName !== localityName
      || !(localWages && localTaxWithheld) || !new Decimal(row.wages).eq(localWages) || !new Decimal(row.withheld).eq(localTaxWithheld)) return false;
  } else if (localRows.length || locality || localityName ||
    [localWages, localTaxWithheld].some(value => value != null && !new Decimal(value).isZero())) return false;
  if (!state || stateLocalSources?.stateRows.length !== 1 || state.state !== "OH" || !new Decimal(state.wages).eq(wages)
    || !new Decimal(state.withheld).gt(0) || !Object.values(otherBoxes).every(value =>
      absent(value) || (typeof value === "string" && /^0+(?:\.0+)?$/u.test(value)))) return false;

  return true;
}
