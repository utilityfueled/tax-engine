"use client";

import type { AdoptionChildData, AdoptionCreditData, GuidedSingleDomesticAdoptionAttempt } from "@/lib/guided-adoption-facts";
import { invalidateEditedMfsAdoptionCarryforward, type GuidedMfsAdoptionCarryforward } from "@/lib/guided-adoption-facts";
import type { FilingStatus } from "@/lib/guided-interview-flow";
import { BooleanFact, TextFact } from "./fact-fields";
import { CurrencyField } from "./currency-field";
import { AdoptionPriorBenefitDetails } from "./adoption-prior-benefit-details";
import { updateAdoptionSources } from "@/lib/guided-adoption-prior-benefits";

type ExpenseRow = NonNullable<AdoptionChildData["expensesByYear"]>[number];

export function AdoptionSourceDetails({ data, taxYear, filingStatus, onChange }: { data: AdoptionCreditData | undefined; taxYear?: number | null; filingStatus?: FilingStatus | null; onChange: (data: AdoptionCreditData) => void }) {
  const current = data ?? { children: [] };
  const update = (values: Partial<AdoptionCreditData>) => onChange(invalidateEditedMfsAdoptionCarryforward(current, updateAdoptionSources(current, values)));
  const domesticAttempt = current.singleDomesticAttempt2026;
  const separateProof = current.mfsCarryforward2026;
  const separateCarryforwardYear = taxYear === 2026 && filingStatus === "mfs";
  const changeSeparateProof = (values: Partial<GuidedMfsAdoptionCarryforward>) =>
    update({ mfsCarryforward2026: { ...separateProof, ...values } });
  const changeAttempt = (values: Partial<GuidedSingleDomesticAdoptionAttempt>) =>
    update({ singleDomesticAttempt2026: { ...domesticAttempt, ...values } });
  function changeAttemptSource(values: Partial<GuidedSingleDomesticAdoptionAttempt>) {
    changeAttempt({
      ...values,
      authorizedAgencyHomeStudyConfirmed: null,
      eligibleDomesticPlacementConfirmed: null,
      soleEffortAndNoChildIdentifiedConfirmed: null,
      qualifiedExpensesReconciledConfirmed: null,
      noPriorUsageCarryforwardOrEmployerBenefitsConfirmed: null,
    });
  }
  return <div className="guided-w2-card" style={{ padding: "12px" }}>
    <h3 className="guided-w2-card-title">Adoption Credit and Employer Benefits (Form 8839)</h3>
    <p className="guided-hint">Use actual child records, unreimbursed qualified expenses, employer benefits and prior returns. Expenses must exclude reimbursements, surrogate parenting and adoption of a spouse's child. Special needs require a qualifying state or tribal determination. <a href="https://www.irs.gov/instructions/i8839" target="_blank" rel="noreferrer">Review the IRS eligibility and expense timing rules.</a></p>
    {current.children.map((child, index) => {
      const change = (values: Partial<AdoptionChildData>) => update({ children: current.children.map((item, itemIndex) => itemIndex === index ? { ...item, ...values } : item) });
      function changeExpense(expenseIndex: number, values: Partial<ExpenseRow>) {
        const paymentChanged = values.year !== undefined || values.amount !== undefined;
        change({
          expensesByYear: child.expensesByYear?.map((row, rowIndex) => rowIndex !== expenseIndex ? row : {
            ...row, ...values, ...(paymentChanged ? { incapableOfSelfCareWhenPaid: undefined } : {}),
          }),
          ...(paymentChanged ? { expensesConfirmed: null } : {}),
        });
      }
      return <fieldset className="guided-fieldset" key={index}><legend>Adopted child {index + 1}</legend>
        {([ ["childFirstName", "Child's actual first name"], ["childLastName", "Child's actual last name"], ["childBirthYear", "Child's actual birth year"], ["childIdentifyingNumber", "Child's SSN, ATIN or ITIN"] ] as const).map(([field, label]) => <TextFact key={field} label={label} value={child[field] ?? ""} onChange={(value) => change({
          [field]: value, expensesByYear: child.expensesByYear?.map(({ year, amount }) => ({ year, amount })),
        })} />)}
        <BooleanFact label="Was the child physically or mentally incapable of self-care?" value={child.childPermanentlyDisabled} onChange={(value) => change({ childPermanentlyDisabled: value })} />
        <BooleanFact label="Is this a foreign adoption under the IRS rules?" value={child.isForeignAdoption} onChange={(value) => change({ isForeignAdoption: value })} />
        <BooleanFact label="Does the child have the required special-needs determination?" value={child.isSpecialNeeds} onChange={(value) => change({ isSpecialNeeds: value })} />
        <BooleanFact label="Was this adoption finalized by the end of this tax year?" value={child.adoptionFinalized} onChange={(value) => change({ adoptionFinalized: value })} />
        {(child.adoptionFinalized || child.adoptionFinalizedYear?.trim()) && <TextFact label="Actual year the adoption became final" value={child.adoptionFinalizedYear ?? ""} onChange={(value) => change({ adoptionFinalizedYear: value })} />}
        <p className="guided-hint">{separateProof ? "The separate-return method uses the prior filed amounts below. Confirm that you are claiming no current adoption expenses." : "Enter one total for each actual year expenses were paid. The calculation applies domestic or foreign adoption timing rules. Confirm an empty history only when there were no qualified unreimbursed expenses."}</p>
        {(child.expensesByYear ?? []).map((entry, expenseIndex) => <div className="guided-form-grid" key={expenseIndex}>
          <TextFact label={`Expense year ${expenseIndex + 1}`} value={entry.year} onChange={year => changeExpense(expenseIndex, { year })} />
          <CurrencyField label={`Qualified unreimbursed expenses ${expenseIndex + 1}`} value={entry.amount} onChange={amount => changeExpense(expenseIndex, { amount })} />
          {taxYear === 2026 && /^\d{4}$/.test(entry.year) && Number(entry.year) - Number(child.childBirthYear) >= 18 &&
            <BooleanFact label={`Do records confirm the child was physically or mentally incapable of self-care when all of these ${entry.year} expenses were paid?`} value={entry.incapableOfSelfCareWhenPaid} onChange={incapableOfSelfCareWhenPaid => changeExpense(expenseIndex, { incapableOfSelfCareWhenPaid })} />}
          <button type="button" className="utility-button" onClick={() => change({ expensesByYear: child.expensesByYear?.filter((_, itemIndex) => itemIndex !== expenseIndex), expensesConfirmed: null })}>Remove expense year {expenseIndex + 1}</button>
        </div>)}
        {!separateProof && <button type="button" className="utility-button" onClick={() => change({ expensesByYear: [...(child.expensesByYear ?? []), { year: "", amount: "" }], expensesConfirmed: null })}>Add expense year for child {index + 1}</button>}
        <BooleanFact label={separateProof ? "Do your records confirm no current adoption expenses for this child?" : "Is the complete unreimbursed expense history confirmed, including no expenses if applicable?"} value={child.expensesConfirmed} onChange={(value) => change({ expensesConfirmed: value, expensesByYear: child.expensesByYear ?? [] })} />
        {([ ["employerBenefits", "Current-year employer adoption benefits for this child"], ["priorYearCreditsClaimed", "Prior adoption credit limit already used for this child"], ["priorYearExclusionsClaimed", "Prior employer-benefit exclusion limit already used for this child"] ] as const).filter(([field]) => !separateProof || field !== "priorYearCreditsClaimed").map(([field, label]) => <CurrencyField key={field} label={label} value={child[field] ?? ""} onChange={(value) => change({ [field]: value })} />)}
        <BooleanFact label="Does the employer adoption assistance plan meet the IRS qualification requirements?" value={child.employerPlanQualified} onChange={(value) => change({ employerPlanQualified: value })} />
        {(child.isForeignAdoption || child.priorYearForeignBenefitHistory) && <><CurrencyField label="Prior-year foreign-adoption employer benefits" value={child.priorYearForeignBenefits ?? ""} onChange={(value) => change({ priorYearForeignBenefits: value })} /><AdoptionPriorBenefitDetails data={child.priorYearForeignBenefitHistory} onChange={priorYearForeignBenefitHistory => change({ priorYearForeignBenefitHistory })} /></>}
        <button type="button" className="utility-button" onClick={() => update({ children: current.children.filter((_, itemIndex) => itemIndex !== index) })}>Remove adopted child {index + 1}</button>
      </fieldset>;
    })}
    {!domesticAttempt && (!separateProof || current.children.length === 0) && <button type="button" className="utility-button" onClick={() => update({ children: [...current.children, {}] })}>Add adopted child</button>}
    {separateCarryforwardYear && !separateProof && !domesticAttempt && <button type="button" className="utility-button"
      onClick={() => update({ mfsCarryforward2026: {}, eligibilityConfirmed: null })}>Add 2025 adoption credit carryforward for a separate return</button>}
    {separateProof && <fieldset className="guided-fieldset"><legend>2025 filed adoption credit carryforward</legend>
      {!separateCarryforwardYear && <p className="guided-hint">This proof applies to a 2026 married filing separately return.</p>}
      <p className="guided-hint">Use the filed 2025 single return and the corrected carryforward worksheet. Enter amounts as printed, including zero when shown.</p>
      {([ ["priorReturnReference", "Private 2025 adoption return reference"], ["priorReturnFiledOn", "Actual filing date of the 2025 return"],
        ["priorTaxpayerTin", "Taxpayer TIN on the filed 2025 return"], ["priorChildTin", "Child TIN on the filed 2025 Form 8839"] ] as const).map(([field, label]) =>
        <TextFact key={field} label={label} type={field === "priorReturnFiledOn" ? "date" : undefined} value={separateProof[field] ?? ""} onChange={value => changeSeparateProof({ [field]: value })} />)}
      {([ ["filedChildLine3", "2025 Form 8839 child line 3 prior credit usage"], ["filedChildLine6", "2025 Form 8839 child line 6 eligible expenses"],
        ["filedForm8839Line14", "2025 Form 8839 line 14 nonrefundable amount"], ["filedForm8839Line18", "2025 Form 8839 line 18 credit used"],
        ["correctedWorksheetLine20", "Corrected 2025 worksheet line 20 balance for the 2025 credit"],
        ["correctedWorksheetLine23", "Corrected 2025 worksheet line 23 total carryforward"] ] as const).map(([field, label]) =>
        <CurrencyField key={field} label={label} value={separateProof[field] ?? ""} onChange={value => changeSeparateProof({ [field]: value })} />)}
      <BooleanFact label="Does the filed 2025 return show Single status and these original identities?" value={separateProof.filedSingleReturnConfirmed} onChange={filedSingleReturnConfirmed => changeSeparateProof({ filedSingleReturnConfirmed })} />
      <BooleanFact label="Do the entered balances reconcile to the corrected 2025 carryforward worksheet?" value={separateProof.correctedCarryforwardReconciled} onChange={correctedCarryforwardReconciled => changeSeparateProof({ correctedCarryforwardReconciled })} />
      <BooleanFact label="Do the records confirm no credit carryforward entered 2025 from earlier years?" value={separateProof.noPre2025CarryforwardConfirmed} onChange={noPre2025CarryforwardConfirmed => changeSeparateProof({ noPre2025CarryforwardConfirmed })} />
      <BooleanFact label="Do the records confirm no current adoption credit or employer adoption benefits?" value={separateProof.noCurrentAdoptionCreditOrBenefitsConfirmed} onChange={noCurrentAdoptionCreditOrBenefitsConfirmed => changeSeparateProof({ noCurrentAdoptionCreditOrBenefitsConfirmed })} />
      <button type="button" className="utility-button" onClick={() => update({ mfsCarryforward2026: undefined, eligibilityConfirmed: null })}>Remove separate adoption carryforward</button>
    </fieldset>}
    {taxYear === 2026 && !domesticAttempt && !separateProof && current.children.length === 0 &&
      <button type="button" className="utility-button" onClick={() => update({ singleDomesticAttempt2026: {}, eligibilityConfirmed: null, carryforwardHistoryConfirmed: null })}>Add domestic attempt without an identified child</button>}
    {domesticAttempt && <fieldset className="guided-fieldset"><legend>Unsuccessful domestic adoption attempt</legend>
      <p className="guided-hint">Use the completed home study, the agency’s closure record and your payment records for this private 2026 estimate. Keep the documents with your tax records. Use your own short reference for the three records, without personal identifiers.</p>
      <TextFact label="Private adoption records reference" value={domesticAttempt.packetReference ?? ""} onChange={packetReference => changeAttemptSource({ packetReference })} />
      <TextFact label="Actual date the authorized agency completed the home study" type="date" value={domesticAttempt.homeStudyCompletedOn ?? ""} onChange={homeStudyCompletedOn => changeAttemptSource({ homeStudyCompletedOn })} />
      <TextFact label="Actual date the agency closed the attempt unsuccessfully" type="date" value={domesticAttempt.closedUnsuccessfullyOn ?? ""} onChange={closedUnsuccessfullyOn => changeAttemptSource({ closedUnsuccessfullyOn })} />
      <CurrencyField label="Qualified unreimbursed expenses actually paid in 2025" value={domesticAttempt.paid2025QualifiedExpenses ?? ""} onChange={paid2025QualifiedExpenses => changeAttemptSource({ paid2025QualifiedExpenses })} />
      <BooleanFact label="Do records confirm the home study was completed by an authorized placement agency?" value={domesticAttempt.authorizedAgencyHomeStudyConfirmed} onChange={authorizedAgencyHomeStudyConfirmed => changeAttempt({ authorizedAgencyHomeStudyConfirmed })} />
      <BooleanFact label="Do records show one intended placement of a U.S. citizen or resident child under 18, with no intercountry, spouse-child, surrogacy or special-needs adoption claim?" value={domesticAttempt.eligibleDomesticPlacementConfirmed} onChange={eligibleDomesticPlacementConfirmed => changeAttempt({ eligibleDomesticPlacementConfirmed })} />
      <BooleanFact label="Do the closure and other records show no child was ever identified, no other or related attempt, and no other adopter outside this return?" value={domesticAttempt.soleEffortAndNoChildIdentifiedConfirmed} onChange={soleEffortAndNoChildIdentifiedConfirmed => changeAttempt({ soleEffortAndNoChildIdentifiedConfirmed })} />
      <BooleanFact label="Do payment records support the full qualified 2025 amount?" value={domesticAttempt.qualifiedExpensesReconciledConfirmed} onChange={qualifiedExpensesReconciledConfirmed => changeAttempt({ qualifiedExpensesReconciledConfirmed })} />
      <p className="guided-hint">Use one total after removing reimbursements, government-funded amounts and amounts already used for another tax benefit.</p>
      <BooleanFact label="Do prior returns and benefit records confirm zero adoption credit usage, carryforwards and employer adoption benefits or exclusions?" value={domesticAttempt.noPriorUsageCarryforwardOrEmployerBenefitsConfirmed} onChange={noPriorUsageCarryforwardOrEmployerBenefitsConfirmed => changeAttempt({ noPriorUsageCarryforwardOrEmployerBenefitsConfirmed })} />
      <button type="button" className="utility-button" onClick={() => update({ singleDomesticAttempt2026: undefined, eligibilityConfirmed: null, carryforwardHistoryConfirmed: null })}>Remove domestic adoption attempt</button>
    </fieldset>}
    {(current.children.length > 0 || domesticAttempt || separateProof) && <fieldset className="guided-fieldset"><legend>Adoption worksheet and carryforward history</legend>
      <BooleanFact label={separateProof ? "Are you eligible to claim this prior adoption credit on your separate return?" : domesticAttempt ? "Do actual records establish ordinary taxpayer and expense eligibility for this adoption attempt?" : "Do actual records establish taxpayer, child and expense eligibility under Form 8839?"} value={current.eligibilityConfirmed} onChange={(value) => update({ eligibilityConfirmed: value })} />
      {([ ["foreignEarnedIncomeExclusion", "Adoption MAGI foreign earned income exclusion"], ["foreignHousingExclusion", "Adoption MAGI foreign housing exclusion"], ["possessionIncomeExclusion", "Adoption MAGI Puerto Rico / American Samoa exclusion"] ] as const).map(([field, label]) => <CurrencyField key={field} label={label} value={current[field] ?? ""} onChange={(value) => update({ [field]: value })} />)}
      {(!separateProof || current.exclusionMagi) && <CurrencyField label="Employer-benefit exclusion MAGI from the actual worksheet" value={current.exclusionMagi ?? ""} onChange={(exclusionMagi) => update({ exclusionMagi })} />}
      <p className="guided-hint">{separateProof ? "Clear any saved employer-benefit worksheet amount and remove old carryforward rows below before using the verified worksheet." : "Enter each unused credit by the year it originated. The employer-benefit exclusion MAGI is required when benefits or an eligible special-needs plan are present."}</p>
      {(current.carryforwards ?? []).map((entry, index) => <div className="guided-form-grid" key={index}>
        <TextFact label={`Carryforward origin year ${index + 1}`} value={entry.originTaxYear} onChange={(value) => update({ carryforwards: current.carryforwards?.map((item, itemIndex) => itemIndex === index ? { ...item, originTaxYear: value } : item), carryforwardHistoryConfirmed: null })} />
        <CurrencyField label={`Unused adoption credit ${index + 1}`} value={entry.amount} onChange={(value) => update({ carryforwards: current.carryforwards?.map((item, itemIndex) => itemIndex === index ? { ...item, amount: value } : item), carryforwardHistoryConfirmed: null })} />
        <button type="button" className="utility-button" onClick={() => update({ carryforwards: current.carryforwards?.filter((_, itemIndex) => itemIndex !== index), carryforwardHistoryConfirmed: null })}>Remove adoption carryforward {index + 1}</button>
      </div>)}
      {!domesticAttempt && !separateProof && !separateCarryforwardYear && <button type="button" className="utility-button" onClick={() => update({ carryforwards: [...(current.carryforwards ?? []), { originTaxYear: "", amount: "" }], carryforwardHistoryConfirmed: null })}>Add adoption carryforward</button>}
      {!separateProof && <BooleanFact label="Have all prior adoption-credit carryforwards been reviewed, including none if applicable?" value={current.carryforwardHistoryConfirmed} onChange={(value) => update({ carryforwardHistoryConfirmed: value })} />}
      {(current.carryforwards?.length ?? 0) > 0 && <BooleanFact label="Do carryforwards reconcile to the corrected 2025 refundable-credit worksheet?" value={current.carryforwardReconciled2025} onChange={(value) => update({ carryforwardReconciled2025: value })} />}
    </fieldset>}
  </div>;
}
