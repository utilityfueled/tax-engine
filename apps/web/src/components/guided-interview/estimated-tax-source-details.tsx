"use client";

import { ANNUALIZED_PERIOD_FIELDS, SPECIAL_RATE_PERIOD_FIELDS, confirmedReturnPaymentReference, emptyAnnualizedPeriods, emptyAnnualizedOwner, emptyEstimatedTaxFacts, hasOrdinaryPreferentialPeriodAmounts, type EstimatedTaxFactsData, type EstimatedTaxReturnPaymentEntry, type AnnualizedOwnerData } from "@/lib/guided-estimated-tax-facts";
import type { PaymentData } from "@/lib/guided-interview-flow";
import { BooleanFact, TextFact } from "./fact-fields";
import { CurrencyField } from "./currency-field";
import { EstimatedInvestmentElectionDetails } from "./estimated-investment-election-details";
function Choice({ label, value, choices, onChange }: { label: string; value: string; choices: readonly (readonly [string, string])[]; onChange: (value: string) => void }) {
  return <label className="guided-field"><span className="guided-field-label">{label}</span><select className="guided-input" value={value} onChange={event => onChange(event.target.value)}><option value="">Confirm from actual records</option>{value && !choices.some(([id]) => id === value) && <option value={value}>Saved source needs reconciliation</option>}{choices.map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select></label>;
}
export function EstimatedTaxSourceDetails({ data, appliedCredits = [], taxYear, onChange }: {
  data?: EstimatedTaxFactsData; appliedCredits?: PaymentData["priorYearAppliedCredits"]; taxYear?: number | null; onChange: (data: EstimatedTaxFactsData | undefined) => void;
}) {
  if (!data) return <section><h4>Estimated-tax penalty history</h4><p className="guided-hint">Prior-year tax and actual payment timing can change an underpayment penalty. Add the source worksheet when those facts are needed; estimated payments entered above remain separate.</p><button type="button" onClick={() => onChange(structuredClone(emptyEstimatedTaxFacts))}>Add estimated-tax worksheet</button></section>;
  const update = (patch: Partial<EstimatedTaxFactsData>) => {
    const changedMethod = patch.calculationMethod !== undefined && patch.calculationMethod !== data.calculationMethod;
    const next = { ...data, ...patch };
    if (changedMethod) next.selfEmploymentOwnerPeriods = data.selfEmploymentOwnerPeriods?.map(row => ({ ...row, sourceFactsConfirmed: null }));
    if (changedMethod || patch.sourceTaxYear !== undefined || patch.sourceReference !== undefined || patch.annualizedIncomePeriods !== undefined) {
      next.ordinaryPreferentialPeriodsConfirmed = null;
      next.specialRatePeriodsConfirmed = null;
    }
    if (Object.keys(patch).some(key => key !== "sourceFactsConfirmed")) next.sourceFactsConfirmed = null;
    onChange(next);
  };
  const dateRows = (key: "withholdingPayments" | "returnPayments", title: string) => <fieldset><legend>{title}</legend>{data[key].map((payment, index) => {
    const prefix = `${title} ${index + 1}`;
    const set = (patch: Partial<EstimatedTaxReturnPaymentEntry>) => update({ [key]: data[key].map((row, i) => i === index ? { ...row, ...patch } : row) });
    const returnPayment = key === "returnPayments" && taxYear === 2026 ? data.returnPayments[index] : undefined;
    const receipt = returnPayment?.processedReceipt;
    const reference = typeof receipt?.reference === "string" ? receipt.reference : "";
    const resetReceipt = receipt ? { processedReceipt: { reference, confirmedFor: null } } : {};
    return <div key={index} className="guided-form-grid">
      <TextFact label={`${prefix}: Actual date`} type="date" value={payment.date} onChange={date => set({ date, ...resetReceipt })} />
      <CurrencyField label={`${prefix}: Amount`} value={payment.amount} onChange={amount => set({ amount, ...resetReceipt })} required />
      {returnPayment && <>
        <TextFact label={`${prefix}: Processed IRS payment reference`} value={reference} onChange={value => set({ processedReceipt: { reference: value, confirmedFor: null } })} />
        {reference.trim() && <BooleanFact label={`${prefix}: IRS record confirms this distinct payment cleared`}
          value={confirmedReturnPaymentReference(returnPayment) ? true : receipt?.confirmedFor === false ? false : null}
          onChange={confirmed => set({ processedReceipt: { reference, confirmedFor: confirmed ? { date: payment.date, amount: payment.amount, reference } : confirmed } })} />}
      </>}
      <button type="button" onClick={() => update({ [key]: data[key].filter((_, i) => i !== index) })}>{prefix}: Remove</button>
    </div>;
  })}<button type="button" onClick={() => update({ [key]: [...data[key], { date: "", amount: "" }] })}>Add {title.toLowerCase()}</button></fieldset>;
  return <section>
    <h4>Estimated-tax penalty history</h4>
    <p className="guided-hint">Use the actual prior return and IRS payment records. The return calculates current-year tax and withholding. Amounts already entered as estimated or extension payments must not be entered again here. See the <a href="https://www.irs.gov/instructions/i2210" target="_blank" rel="noreferrer">Form 2210 instructions</a> for the prior-tax computation and filing-status allocation.</p>
    {taxYear === 2026 && <p className="guided-hint">If separate payments cleared on the same date for the same amount, enter a different processed IRS reference on each payment row and confirm the return payment against its IRS record.</p>}
    <div className="guided-form-grid">
      <TextFact label="Estimated-tax source year" value={data.sourceTaxYear} onChange={sourceTaxYear => update({ sourceTaxYear })} />
      <TextFact label="Estimated-tax source reference" value={data.sourceReference} onChange={sourceReference => update({ sourceReference })} />
      <BooleanFact label="Calendar-year taxpayer" value={data.calendarYearTaxpayer} onChange={calendarYearTaxpayer => update({ calendarYearTaxpayer })} />
      <BooleanFact label="U.S. resident return" value={data.residentReturn} onChange={residentReturn => update({ residentReturn })} />
      <BooleanFact label="Farmer or fisher estimated-tax special rule applies" value={data.farmerOrFisher} onChange={farmerOrFisher => update({ farmerOrFisher })} />
      <BooleanFact label="Disaster relief applies to these payments" value={data.disasterReliefClaimed} onChange={disasterReliefClaimed => update({ disasterReliefClaimed })} />
      <BooleanFact label="A penalty waiver is requested" value={data.waiverRequested} onChange={waiverRequested => update({ waiverRequested })} />
      <Choice label="Estimated-tax calculation method" value={data.calculationMethod} choices={[["regular", "Regular installments"], ["annualized", "Annualized income (Schedule AI)"]]} onChange={calculationMethod => update({ calculationMethod: calculationMethod as EstimatedTaxFactsData["calculationMethod"] })} />
      <Choice label="Withholding timing method" value={data.withholdingMethod} choices={[["equal-installments", "Statutory equal installments"], ["actual-dates", "Elect actual withholding dates"]]} onChange={withholdingMethod => update({ withholdingMethod: withholdingMethod as EstimatedTaxFactsData["withholdingMethod"] })} />
    </div>
    {data.farmerOrFisher === true && <BooleanFact label="At least two-thirds of gross income for this or last year came from farming or fishing" value={data.farmingIncomeTwoThirdsConfirmed ?? null} onChange={farmingIncomeTwoThirdsConfirmed => update({ farmingIncomeTwoThirdsConfirmed })} />}
    {data.waiverRequested === true && <fieldset style={{ minWidth: 0 }}><legend>Penalty waiver request</legend>
      <p className="guided-hint">A waiver is a request. The IRS decides and may still bill the penalty. Attach a statement and your supporting documents.</p>
      <div className="guided-form-grid">
        <Choice label="Waiver kind" value={data.waiverKind ?? ""} choices={[["full", "All of the penalty"], ["partial", "Part of the penalty"]]} onChange={value => update({ waiverKind: value as EstimatedTaxFactsData["waiverKind"] })} />
        <Choice label="Waiver reason" value={data.waiverReason ?? ""} choices={[["retirement_or_disability", "Retired after 62 or became disabled"], ["casualty_disaster_or_unusual_circumstance", "Casualty, disaster or unusual circumstance"]]} onChange={value => update({ waiverReason: value as EstimatedTaxFactsData["waiverReason"] })} />
        {data.waiverKind === "partial" && <CurrencyField label="Amount to waive" value={data.waiverAmount ?? ""} onChange={waiverAmount => update({ waiverAmount })} />}
        <TextFact label="Waiver statement reference" value={data.waiverStatementReference ?? ""} onChange={waiverStatementReference => update({ waiverStatementReference })} />
      </div></fieldset>}
    {data.calculationMethod === "annualized" && <AnnualizedPeriods data={data} update={update} />}
    {data.calculationMethod === "regular" && data.selfEmploymentOwnerPeriods !== undefined && <p className="guided-hint">Your separate-owner Schedule AI draft is retained. It is excluded from regular installments. Select annualized income to review and reconfirm its sources, or <button type="button" onClick={() => update({ selfEmploymentOwnerPeriods: undefined })}>Remove retained separate owner worksheet</button>.</p>}
    {data.calculationMethod === "regular" && data.investmentElectionSources !== undefined && <p className="guided-hint">The saved period investment election requires annualized income. Select annualized income to review its actual originals, or <button type="button" onClick={()=>update({investmentElectionSources:undefined})}>Remove retained period investment election</button>.</p>}
    <fieldset><legend>Actual prior-year history</legend><div className="guided-form-grid">
      <Choice label="Prior-year return and tax status" value={data.priorYearTaxStatus} choices={[["return-filed", "A return was filed"], ["no-return", "No prior return for the tax comparison"], ["no-tax-liability", "No prior-year tax liability"]]} onChange={priorYearTaxStatus => update({ priorYearTaxStatus: priorYearTaxStatus as EstimatedTaxFactsData["priorYearTaxStatus"] })} />
      <BooleanFact label="Prior return covered a full 12 months" value={data.priorYearFullYear} onChange={priorYearFullYear => update({ priorYearFullYear })} />
      <BooleanFact label="Prior return was joint" value={data.priorYearJointReturn} onChange={priorYearJointReturn => update({ priorYearJointReturn })} />
      <BooleanFact label="U.S. citizen or resident throughout the prior year" value={data.priorYearResidentAllYear} onChange={priorYearResidentAllYear => update({ priorYearResidentAllYear })} />
      <CurrencyField label="Actual prior-year tax before the 110% multiplier" hint="Compute prior-year tax under the Form 2210 line 8 instructions, including any required joint/separate allocation. Enter the amount before the high-income 110% multiplier; the return applies that multiplier once. Do not copy the already-multiplied line 8 amount." value={data.priorYearTaxForForm2210} onChange={priorYearTaxForForm2210 => update({ priorYearTaxForForm2210 })} />
      <CurrencyField label="Actual prior-year AGI" allowNegative value={data.priorYearAgiForForm2210} onChange={priorYearAgiForForm2210 => update({ priorYearAgiForForm2210 })} />
      <BooleanFact label="Prior-year tax computation and filing-status allocation checked" value={data.priorYearTaxComputationConfirmed} onChange={priorYearTaxComputationConfirmed => update({ priorYearTaxComputationConfirmed })} />
    </div></fieldset>
    {(data.withholdingMethod === "actual-dates" || data.withholdingPayments.length > 0) && <><p className="guided-hint">Enter every actual withholding date and amount used in this election, including any separately applicable excess Social Security credit. The calculated return reconciles this total to its withholding sources.</p>{dateRows("withholdingPayments", "Withholding payment")}</>}
    <fieldset><legend>Applied-refund effective dates</legend><p className="guided-hint">Link the prior-year refund entered above. Its IRS-effective payment date can differ from its return year. Split records only when the source establishes separate effective amounts; they must add to the original credit.</p>
      {data.priorYearCreditPayments.map((payment, index) => {
        const prefix = `Applied-credit history ${index + 1}`;
        const set = (patch: Partial<typeof payment>) => update({ priorYearCreditPayments: data.priorYearCreditPayments.map((row, i) => i === index ? { ...row, ...patch } : row) });
        const owners = { primary: "your separate return", spouse: "spouse’s separate return", joint: "joint return" };
        return <div className="guided-form-grid" key={index}>
          <Choice label={`${prefix}: Original applied refund`} value={payment.appliedCreditIndex} choices={appliedCredits.map((credit, i) => {
            const owner = taxYear === 2026 && credit.priorReturnOwner ? `, ${owners[credit.priorReturnOwner]}` : "";
            return [String(i), `Refund ${i + 1}: source year ${credit.sourceTaxYear || "unknown"}, amount ${credit.amount || "unknown"}${owner}`];
          })} onChange={appliedCreditIndex => set({ appliedCreditIndex })} />
          <TextFact label={`${prefix}: IRS-effective date`} type="date" value={payment.date} onChange={date => set({ date })} />
          <CurrencyField label={`${prefix}: Amount`} value={payment.amount} onChange={amount => set({ amount })} required />
          <button type="button" onClick={() => update({ priorYearCreditPayments: data.priorYearCreditPayments.filter((_, i) => i !== index) })}>{prefix}: Remove</button>
        </div>;
      })}<button type="button" onClick={() => update({ priorYearCreditPayments: [...data.priorYearCreditPayments, { appliedCreditIndex: "", date: "", amount: "" }] })}>Add applied-credit effective payment</button>
    </fieldset>
    {dateRows("returnPayments", "Return payment")}
    <div className="guided-form-grid">
      <p className="guided-hint">{data.farmerOrFisher === true ? (taxYear === 2025 ? "For 2025, the farmer and fisher deadline is March 2, 2026." : "For 2026, the farmer and fisher deadline is March 1, 2027.") : taxYear === 2025 ? "For 2025, the early-return deadline is February 2, 2026." : taxYear === 2026 ? "For 2026, the early-return deadline is February 1, 2027." : "Use the applicable early-return deadline."} Actual records must establish filing and full payment. Do not assume a future event.</p>
      <BooleanFact label="Filed and paid in full by the early-return exception deadline" value={data.earlyReturnExceptionClaimed} onChange={earlyReturnExceptionClaimed => update({ earlyReturnExceptionClaimed })} />
      <TextFact label="Actual return filing date" type="date" value={data.returnFiledDate} onChange={returnFiledDate => update({ returnFiledDate })} />
      <TextFact label="Actual return paid-in-full date" type="date" value={data.returnPaidInFullDate} onChange={returnPaidInFullDate => update({ returnPaidInFullDate })} />
      <BooleanFact label="All payment records and applicable history are included" value={data.allPaymentRecordsIncluded} onChange={allPaymentRecordsIncluded => update({ allPaymentRecordsIncluded })} />
      <BooleanFact label="Estimated-tax sources checked after the last edit" value={data.sourceFactsConfirmed} onChange={sourceFactsConfirmed => update({ sourceFactsConfirmed })} />
    </div>
    <button type="button" onClick={() => onChange(undefined)}>Remove estimated-tax worksheet</button>
  </section>;
}

const ANNUALIZED_LABELS = ["January 1 to March 31", "January 1 to May 31", "January 1 to August 31", "January 1 to December 31"];
function AnnualizedPeriods({ data, update }: { data: EstimatedTaxFactsData; update: (patch: Partial<EstimatedTaxFactsData>) => void }) {
  const periods = data.annualizedIncomePeriods ?? emptyAnnualizedPeriods();
  const specialVisible = periods.some(period => SPECIAL_RATE_PERIOD_FIELDS.some(([key]) => period[key] !== undefined));
  return <fieldset style={{ minWidth: 0 }}><legend>Schedule AI cumulative income by period</legend>
    <p className="guided-hint">Enter income, deductions and wages as actual totals from January 1 through each period end, including 0 where that is the amount. Figure lines 9, 16 and 18 as the Schedule AI instructions describe. The full-year column must match your return. Use the same Schedule AI method for all four dates.</p>
    <BooleanFact label="Both spouses had self-employment earnings" value={data.bothSpousesSelfEmployed ?? null} onChange={bothSpousesSelfEmployed => update({ bothSpousesSelfEmployed })} />
    {specialVisible ? <><BooleanFact label="All four special-rate original period worksheets checked after the last edit" value={data.specialRatePeriodsConfirmed ?? null} onChange={specialRatePeriodsConfirmed => update({ specialRatePeriodsConfirmed })} /><button type="button" onClick={() => update({ specialRatePeriodsConfirmed: null, annualizedIncomePeriods: periods.map(({ rate28GainLoss: _rate28, unrecaptured1250BeforeLosses: _section1250, ...row }) => row) })}>Remove special-rate period worksheets</button></> : <button type="button" onClick={() => update({ annualizedIncomePeriods: periods.map(row => ({ ...row, rate28GainLoss: "", unrecaptured1250BeforeLosses: "" })) })}>Add actual special-rate period worksheets</button>}
    <p className="guided-hint">For special-rate gains, enter each original cumulative 28% worksheet signed total after its short-term loss and long-term carryover, and section 1250 worksheet line 13 before that loss offset. Confirm all four originals after editing. Qualified small-business stock retains its separate method. Use actual investment-interest election originals below for the supported ordinary method.</p>
    {periods.map((period, index) => <fieldset key={ANNUALIZED_LABELS[index]} style={{ minWidth: 0 }}><legend>{ANNUALIZED_LABELS[index]}</legend><div className="guided-form-grid">
      {ANNUALIZED_PERIOD_FIELDS.map(([key, label, signed]) => <CurrencyField key={key} label={`Period ${index + 1}: ${label}`} allowNegative={signed} value={period[key]}
        onChange={value => update({ annualizedIncomePeriods: periods.map((row, at) => at === index ? { ...row, [key]: value } : row) })} />)}
      {specialVisible && SPECIAL_RATE_PERIOD_FIELDS.map(([key,label,signed]) => <CurrencyField key={key} label={`Period ${index + 1}: ${label}`} allowNegative={signed} value={period[key] ?? ""} onChange={value => update({annualizedIncomePeriods:periods.map((row,at)=>at===index?{...row,[key]:value}:row)})} />)}
    </div></fieldset>)}
    {hasOrdinaryPreferentialPeriodAmounts(periods) && <>
      <p className="guided-hint">Enter qualified dividends and eligible net capital gain before annualizing. Net capital gain is the positive net long-term gain after any net short-term loss. Use the special-rate originals above for collectibles and unrecaptured section 1250 gain. Qualified small-business stock requires a separate method. Investment-interest elections require the actual four original worksheets below.</p>
      <BooleanFact label="All four periods use the ordinary qualified dividend and capital gain worksheet"
        value={data.ordinaryPreferentialPeriodsConfirmed ?? null}
        onChange={ordinaryPreferentialPeriodsConfirmed => update({ ordinaryPreferentialPeriodsConfirmed })} />
    </>}
    <EstimatedInvestmentElectionDetails data={data.investmentElectionSources} onChange={investmentElectionSources => update({ investmentElectionSources })} />
    <p className="guided-hint">When both spouses have self-employment sources, keep separate actual Part II records. Enter combined profit and payroll above as the sum of the two owner records. Full-year payroll must match each owner's reported Schedule SE line 8d: W-2 boxes 3 plus 7 and applicable Forms 4137/8919 and railroad compensation, using each line's reporting and rounding rules. These are reported worksheet amounts, not an unrounded grand total. Additional Medicare Tax belongs in line 16 other taxes.</p>
    {(data.selfEmploymentOwnerPeriods??[]).map((row,index)=>{
      const set=(patch:Partial<AnnualizedOwnerData>)=>update({selfEmploymentOwnerPeriods:(data.selfEmploymentOwnerPeriods??[]).map((entry,i)=>i===index?{...entry,...patch,...(Object.keys(patch).every(key=>key==='sourceFactsConfirmed')?{}:{sourceFactsConfirmed:null})}:entry)});
      const prefix=`Self-employment owner ${index+1}`;
      return <fieldset key={index} style={{minWidth:0}}><legend>{prefix}</legend><div className="guided-form-grid">
        <Choice label={`${prefix}: Owner`} value={row.accountHolder} choices={[["primary","Primary taxpayer"],["spouse","Spouse"]]} onChange={accountHolder=>set({accountHolder:accountHolder as AnnualizedOwnerData['accountHolder']})}/>
        <TextFact label={`${prefix}: Source year`} value={row.sourceTaxYear} onChange={sourceTaxYear=>set({sourceTaxYear})}/>
        <TextFact label={`${prefix}: Source reference`} value={row.sourceReference} onChange={sourceReference=>set({sourceReference})}/>
        {row.periods.map((period,i)=><fieldset key={i} style={{minWidth:0}}><legend>{ANNUALIZED_LABELS[i]}</legend>
          <CurrencyField label={`${prefix}, period ${i+1}: Net profit`} allowNegative value={period.netProfitFromSelfEmployment} onChange={netProfitFromSelfEmployment=>set({periods:row.periods.map((p,j)=>i===j?{...p,netProfitFromSelfEmployment}:p)})}/>
          <CurrencyField label={`${prefix}, period ${i+1}: Social Security payroll`} value={period.socialSecurityWages} onChange={socialSecurityWages=>set({periods:row.periods.map((p,j)=>i===j?{...p,socialSecurityWages}:p)})}/>
        </fieldset>)}
        <BooleanFact label={`${prefix}: Sources checked after the last edit`} value={row.sourceFactsConfirmed} onChange={sourceFactsConfirmed=>set({sourceFactsConfirmed})}/>
        <button type="button" onClick={()=>update({selfEmploymentOwnerPeriods:(data.selfEmploymentOwnerPeriods??[]).filter((_,i)=>i!==index)})}>{prefix}: Remove</button>
      </div></fieldset>;
    })}
    <button type="button" onClick={()=>update({selfEmploymentOwnerPeriods:[...(data.selfEmploymentOwnerPeriods??[]),emptyAnnualizedOwner()]})}>Add self-employment owner source</button>
    {data.selfEmploymentOwnerPeriods!==undefined&&<button type="button" onClick={()=>update({selfEmploymentOwnerPeriods:undefined})}>Remove separate owner worksheet</button>}
  </fieldset>;
}
