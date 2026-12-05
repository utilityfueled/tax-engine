import type { JointChildDraft, JointWageDraft } from "@/lib/guided-joint-wage-paper";
import type { W2EntryData } from "@/lib/guided-interview-flow";
import type { GuidedTraditional401kDraft } from "@/lib/guided-traditional-401k-paper";
import { Traditional401kPaperFields } from "./traditional-401k-paper-fields";
import { RefundableFields } from "./refundable-child-paper-fields";
import { DaycarePaperFields } from "./daycare-paper-fields";
import { BooleanFact, TextFact } from "./fact-fields";

export function JointWagePaperFields({ value, year, childrenNames, planEmployers = [], oneW2, twoW2Estimate, experimentalEstimate, ohio2025, primaryName, spouseName, bankInterest = false, dividend = false, education = false, onChange }: {
  planEmployers?: ReadonlyArray<Pick<W2EntryData, "accountHolder" | "employerName">>;
  ohio2025?: boolean; oneW2?: boolean; twoW2Estimate?: boolean; experimentalEstimate: boolean; primaryName?: string; spouseName?: string;
  education?:boolean; bankInterest?: boolean; dividend?: boolean; value?: JointWageDraft; childrenNames: string[]; year: number | null; onChange: (next: JointWageDraft) => void;
}) {
  const facts = value ?? { spouseMiddleInitial: "", spouseOccupation: "" };
  const edit = (patch: Partial<JointWageDraft>) => onChange({ ...facts, ...patch });
  function editPlan(owner: "primary" | "spouse", plan?: GuidedTraditional401kDraft) {
    const plans = {...facts.retirementPlans};
    if (plan) plans[owner] = plan;
    else delete plans[owner];
    edit({retirementPlans: plans.primary || plans.spouse ? plans : undefined});
  }
  const child = facts.child ?? {};
  const canAddRefundableChild = oneW2 || twoW2Estimate;
  const updateChild = (patch: Partial<JointChildDraft>) => edit({ child: { ...child, ...patch } });
  return <fieldset className="guided-fieldset"><legend>Joint return and spouse’s filing choices</legend>
    {(["primary", "spouse"] as const).map(owner => {
      const employer = planEmployers.find(w2 => w2.accountHolder === owner);
      const name = owner === "primary" ? primaryName || "Taxpayer" : spouseName || "Spouse";
      if (employer) return <Traditional401kPaperFields key={owner} employeeName={name} employerName={employer.employerName}
        value={facts.retirementPlans?.[owner]} onChange={plan => editPlan(owner, plan)} />;
      return facts.retirementPlans?.[owner] && <button key={owner} type="button" className="utility-button"
        onClick={() => editPlan(owner)}>Clear {name}’s prior retirement plan</button>;
    })}
    <TextFact label="Spouse middle initial, if any" value={facts.spouseMiddleInitial}
      onChange={spouseMiddleInitial => edit({ spouseMiddleInitial })} />
    <TextFact label="Spouse occupation" value={facts.spouseOccupation} onChange={spouseOccupation => edit({ spouseOccupation })} />
    <BooleanFact label={`Was your spouse’s main home in the United States for more than half of ${year}?`}
      value={facts.spouseMainHome} onChange={spouseMainHome => edit({ spouseMainHome })} />
    <BooleanFact label="Does your spouse want $3 to go to the Presidential Election Campaign Fund?"
      value={facts.spouseCampaignFund} onChange={spouseCampaignFund => edit({ spouseCampaignFund })} />
    <BooleanFact label="Does your spouse need to answer Yes to the Form 1040 digital asset question?"
      value={facts.spouseDigitalAssets} onChange={spouseDigitalAssets => edit({ spouseDigitalAssets })} />
    <BooleanFact label="Did the IRS assign your spouse an IP PIN for this return?"
      value={facts.spouseIpPin} onChange={spouseIpPin => edit({ spouseIpPin })} />
    {year === 2026 && <BooleanFact label="At filing, is your spouse a U.S. citizen, U.S. national, or an alien lawfully authorized to work in the United States?"
      value={facts.spouseWorkAuthorized} onChange={spouseWorkAuthorized => edit({ spouseWorkAuthorized })} />}
    <BooleanFact label="We were married at year-end, both agree to file jointly and neither spouse needs a nonresident or dual-status election."
      value={facts.bothAgreeToFile} onChange={bothAgreeToFile => edit({ bothAgreeToFile })} />
    {!bankInterest && (facts.bankStatementReference || facts.bankRecipientName || facts.bankRecipientLastFour ||
      facts.jointWagesInterestAndChildCreditConfirmed === true || facts.jointWagesAndInterestOnlyConfirmed != null || facts.noOtherScheduleBTriggersConfirmed != null || facts.spouseWithoutWages || facts.spouseWithoutWagesIncome) &&
      <button type="button" className="utility-button" onClick={()=>edit({bankStatementReference:undefined,bankRecipientName:undefined,
        bankRecipientLastFour:undefined,jointWagesInterestAndChildCreditConfirmed:undefined,spouseWithoutWages:undefined,spouseWithoutWagesIncome:undefined,jointWagesAndInterestOnlyConfirmed:undefined,noOtherScheduleBTriggersConfirmed:undefined})}>Clear prior joint bank answers</button>}
    {facts.daycare && (bankInterest || childrenNames.length !== 1) &&
      <button type="button" onClick={() => edit({ daycare: undefined })}>Remove daycare payment records</button>}
    {oneW2 && (childrenNames.length === 0 || Boolean(facts.refundableChild)) && !bankInterest && !dividend
      ? <label className="guided-field"><span className="guided-field-label">Which spouse confirms they had no wages or other income in {year}?</span>
          <select className="guided-input" value={facts.noIncomeSpouse ?? ""} onChange={event => {
            const role = event.target.value;
            edit({ noIncomeSpouse: role === "primary" || role === "spouse" ? role : undefined });
          }}>
            <option value="">Choose after reviewing both spouses’ income</option>
            <option value="primary">{primaryName || "Taxpayer"} (first on return)</option>
            <option value="spouse">{spouseName || "Spouse"} (second on return)</option>
          </select>
        </label>
      : facts.noIncomeSpouse && <button type="button" className="utility-button" onClick={() => edit({ noIncomeSpouse: undefined })}>Clear prior spouse income confirmation</button>}
    {bankInterest && oneW2 && <>
      <label className="guided-field"><span className="guided-field-label">Which spouse had no wages in {year}?</span>
        <select className="guided-input" value={facts.spouseWithoutWages ?? ""} onChange={event => {
          const role = event.target.value;
          edit({ spouseWithoutWages: role === "primary" || role === "spouse" ? role : undefined, spouseWithoutWagesIncome: undefined });
        }}>
          <option value="">Choose the spouse without wages</option>
          <option value="primary">{primaryName || "Taxpayer"} (first on return)</option>
          <option value="spouse">{spouseName || "Spouse"} (second on return)</option>
        </select>
      </label>
      <label className="guided-field"><span className="guided-field-label">What income did the spouse without wages receive?</span>
        <select className="guided-input" value={facts.spouseWithoutWagesIncome ?? ""} onChange={event => {
          const income = event.target.value;
          edit({ spouseWithoutWagesIncome: income === "none" || income === "savings-interest" ? income : undefined });
        }}>
          <option value="">Choose after checking the bank statement</option>
          <option value="none">No income</option>
          <option value="savings-interest">Only the interest on this savings statement</option>
        </select>
      </label>
    </>}
    {bankInterest && !oneW2 && (facts.spouseWithoutWages || facts.spouseWithoutWagesIncome) &&
      <button type="button" className="utility-button" onClick={() => edit({spouseWithoutWages:undefined,spouseWithoutWagesIncome:undefined})}>Clear prior single-earner savings answers</button>}
    {facts.refundableChild && (bankInterest || !canAddRefundableChild || childrenNames.length !== 1) &&
      <button type="button" onClick={() => edit({ refundableChild:undefined, noIncomeSpouse:undefined })}>Remove refundable child credit records</button>}
    {bankInterest ? <>
      <TextFact label="Reference for the original household Form 1099-INT" value={facts.bankStatementReference ?? ""}
        onChange={bankStatementReference => edit({bankStatementReference,onlyWagesConfirmed:null,jointWagesInterestAndChildCreditConfirmed:null,jointWagesAndInterestOnlyConfirmed:null})}/>
      <TextFact label="Recipient name on the household bank statement" value={facts.bankRecipientName ?? ""}
        onChange={bankRecipientName => edit({bankRecipientName,onlyWagesConfirmed:null,jointWagesInterestAndChildCreditConfirmed:null,jointWagesAndInterestOnlyConfirmed:null})}/>
      <TextFact label="Last four digits of the recipient TIN on the household bank statement" value={facts.bankRecipientLastFour ?? ""}
        onChange={bankRecipientLastFour => edit({bankRecipientLastFour,onlyWagesConfirmed:null,jointWagesInterestAndChildCreditConfirmed:null,jointWagesAndInterestOnlyConfirmed:null})}/>
      {childrenNames.length === 1 && !oneW2 ? <>
        <ChildPaperFields child={child} updateChild={updateChild} joint separateScope />
        <BooleanFact label="We matched both W-2s and the named recipient, payer, account and Box 1 on our domestic savings statement. These are our only income. We claim this child and the standard deduction, with no other credits, adjustments, taxes or payments."
          value={facts.jointWagesInterestAndChildCreditConfirmed} onChange={jointWagesInterestAndChildCreditConfirmed => edit({jointWagesInterestAndChildCreditConfirmed,
            jointWagesAndInterestOnlyConfirmed:undefined, onlyWagesConfirmed:undefined, child:{...child, ordinaryWagesAndChildCreditOnly:undefined}})} />
      </> : childrenNames.length === 0 ? <BooleanFact label={`We matched the bank payer, account, named recipient and Box 1 interest to our original Form 1099-INT. ${oneW2 ? "The wages on our one W-2" : "The wages on our two W-2s"} and this domestic savings interest are our only income. We have no dependents, adjustments, credits, other taxes or other payments.`}
        value={facts.jointWagesAndInterestOnlyConfirmed} onChange={jointWagesAndInterestOnlyConfirmed => edit({jointWagesAndInterestOnlyConfirmed,jointWagesInterestAndChildCreditConfirmed:undefined,child:undefined,onlyWagesConfirmed:null})}/> : <p>This savings return currently supports two wage earners and one qualifying child.</p>}
      <BooleanFact label="Neither of us has nominee or seller-financed interest, a bond adjustment or savings bond exclusion, a foreign account or signature authority, or foreign trust activity."
        value={facts.noOtherScheduleBTriggersConfirmed} onChange={noOtherScheduleBTriggersConfirmed => edit({noOtherScheduleBTriggersConfirmed})}/>
      <p className="guided-hint">If your taxable interest exceeds $1,500, complete the annual foreign account and trust questions for Schedule B.</p>
    </> : childrenNames.length === 2 ? <>
      <fieldset className="guided-fieldset"><legend>Dependent 1 · {childrenNames[0]}</legend>
        <ChildPaperFields child={child} updateChild={updateChild} joint twoChildren />
      </fieldset>
      <fieldset className="guided-fieldset"><legend>Dependent 2 · {childrenNames[1]}</legend>
        <ChildPaperFields child={facts.secondChild ?? {}} updateChild={patch => edit({ secondChild: { ...facts.secondChild, ...patch } })} joint twoChildren second />
      </fieldset>
    </> : childrenNames.length === 1 ? <>
      {canAddRefundableChild && !facts.daycare && (facts.refundableChild
        ? <button type="button" onClick={() => edit({refundableChild:undefined,noIncomeSpouse:undefined})}>Remove refundable child credit records</button>
        : <button type="button" onClick={() => edit({refundableChild:{}, onlyWagesConfirmed:undefined, child:{...child, ordinaryWagesAndChildCreditOnly:undefined}})}>Add earned income and additional child tax credit records</button>)}
      {!facts.refundableChild && (facts.daycare
        ? <button type="button" onClick={() => edit({ daycare: undefined })}>Remove daycare payment records</button>
        : <button type="button" onClick={() => edit({ daycare: {}, onlyWagesConfirmed: undefined,
            child: { ...child, ordinaryWagesAndChildCreditOnly: undefined } })}>Add daycare payment records</button>)}
      {facts.daycare && <DaycarePaperFields receipt={facts.daycare} joint onChange={daycare => edit({ daycare })} />}
      {ohio2025 && !oneW2 && !facts.daycare && <TextFact label="Child’s middle initial for the Ohio Schedule of Dependents, if any"
        value={child.ohioMiddleInitial ?? ""} onChange={ohioMiddleInitial => updateChild({ ohioMiddleInitial })} />}
      <ChildPaperFields child={child} updateChild={updateChild} joint refundable={Boolean(facts.daycare || facts.refundableChild)} />
      {facts.refundableChild && <RefundableFields joint year={year} facts={facts.refundableChild}
        update={patch => edit({refundableChild:{...facts.refundableChild,...patch}})} />}
    </> : dividend ? facts.onlyWagesConfirmed === true && <button type="button" className="utility-button"
      onClick={() => edit({ onlyWagesConfirmed: undefined })}>Clear prior wage-only confirmation</button> : education
      ? oneW2 || twoW2Estimate
        ? <BooleanFact label={`We matched ${oneW2 ? "our one W-2" : "both W-2s"} and one student's Form 1098-T and payment ledger. Neither spouse has other income, dependents, adjustments, credits, taxes or payments beyond this education credit and wage withholding.`}
            value={facts.onlyWagesAndAotcConfirmed} onChange={onlyWagesAndAotcConfirmed => edit({onlyWagesAndAotcConfirmed,onlyWagesConfirmed:undefined})} />
        : <p>The joint education paper review supports one W-2.</p>
      : <BooleanFact label="We reviewed both spouses’ records. The W-2s entered here are all our income. We have no dependents, adjustments, credits, additional taxes or other federal payments."
          value={facts.onlyWagesConfirmed} onChange={onlyWagesConfirmed => edit({ onlyWagesConfirmed })} />}
    {!experimentalEstimate && <p>Both spouses must sign and date the printed joint return.</p>}
  </fieldset>;
}

export function ChildPaperFields({ child, updateChild, joint, twoChildren = false, second = false, refundable = false, separateScope = false }: {
  child: JointChildDraft; updateChild: (patch: Partial<JointChildDraft>) => void; joint: boolean; twoChildren?: boolean; second?: boolean; refundable?: boolean; separateScope?: boolean;
}) {
  return <>
      <TextFact label="Record used to confirm the child’s identity, birth date and residence" value={child.sourceReference ?? ""}
        onChange={sourceReference => updateChild({ sourceReference })} />
      <label className="guided-field"><span className="guided-field-label">Relationship to print on Form 1040</span>
        <select className="guided-input" value={child.relationship ?? ""} onChange={event => updateChild({ relationship: event.target.value as JointChildDraft["relationship"] })}>
          <option value="">Select the relationship</option><option>Son</option><option>Daughter</option>
        </select></label>
      <BooleanFact label={joint ? "Did this child live with both of you in the United States for more than half the year?" : "Did this child live with you in the United States for more than half the year?"}
        value={child.sharedUsHomeConfirmed} onChange={sharedUsHomeConfirmed => updateChild({ sharedUsHomeConfirmed })} />
      <BooleanFact label={joint ? "We checked this child's name, SSN and date of birth. This is our U.S. citizen child, who did not pay over half their own support or file a joint return. No other taxpayer can claim this child and we did not release the claim." : "I checked this child’s name, SSN and birth date. This is my U.S. citizen child, who did not pay over half their own support or file a joint return. No other taxpayer can claim this child and I did not release the claim."}
        value={child.dependencyTestsConfirmed} onChange={dependencyTestsConfirmed => updateChild({ dependencyTestsConfirmed })} />
      <BooleanFact label={joint ? "Can we claim this child tax credit without a prior disallowance, credit ban or Form 8862?" : "Can you claim this child tax credit without a prior disallowance, credit ban or Form 8862?"}
        value={child.noForm8862Required} onChange={noForm8862Required => updateChild({ noForm8862Required })} />
      <BooleanFact label="Was the child a full-time student for part of at least five calendar months?"
        value={child.fullTimeStudent} onChange={fullTimeStudent => updateChild({ fullTimeStudent })} />
      <BooleanFact label="Was this child permanently and totally disabled?"
        value={child.permanentlyDisabled} onChange={permanentlyDisabled => updateChild({ permanentlyDisabled })} />
      {!second && !refundable && !separateScope && <BooleanFact label={twoChildren ? "These W-2s are all our income. We claim both children listed here and the standard deduction. We have no other adjustments, credits, taxes, elections or payments." : joint ? "These W-2s are all our income. We claim only this child and the standard deduction. We have no other adjustments, credits, taxes, elections or payments." : "My W-2 is all my income. I claim this child and the standard deduction, with no other adjustments, credits, taxes, elections or payments."}
        value={child.ordinaryWagesAndChildCreditOnly} onChange={ordinaryWagesAndChildCreditOnly => updateChild({ ordinaryWagesAndChildCreditOnly })} />}
  </>;
}
