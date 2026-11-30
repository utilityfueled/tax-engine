// Spec: spec/federal/current-charitable-receipt-categories.yaml.
import {expect,it} from 'vitest';
import {buildTaxInputFromGuidedData} from '@/lib/guided-interview-bridge';
import {emptyDeductionData,emptyDonationEntry,parseGuidedFlowState,validateSection} from '@/lib/guided-interview-flow';
import {calculateScheduleA} from '@/engine/schedules/schedule-a.js';
import {calculateFederalTax} from '@/engine/federal.js';
import {computeGuidedPreview} from '@/lib/guided-preview-compute';
import {FEDERAL_2026_CONSTANTS} from '@/models/federal-2026-indexed.js';
import {TaxYearInputSchema} from '@/models/inputs.js';
import {d} from '@/utils/decimal.js';
import {fillReturn} from '@/pdf/fill-return.js';
import {currentCategoryFixture} from '../fixtures/current-charitable-categories.js';
import {simpleW2Fixture} from '../fixtures/simple-w2.js';
import {actualGuidedCharitableCarryover} from '../fixtures/guided-charitable-carryover';
import {completeW2Entry,startCompleteInterview} from './complete-facts';

it('reopens contradictory 2026 stock facts for guided reconciliation', () => {
  const state = startCompleteInterview({ filingStatus: 'single', incomeTypes: ['w2-wages'], lifeEvents: [], stateCode: null });
  state.taxYear = 2026;
  state.sectionData['income-w2'] = { entries: [{ ...completeW2Entry, wages: '85000', federalWithheld: '10000' }] };
  state.sectionData.deductions = {
    ...emptyDeductionData,
    method: 'itemized',
    charitableContributions: '35000',
    donationEntries: [{
      ...emptyDonationEntry,
      organization: 'Synthetic qualified public charity',
      type: 'appreciated_stock',
      amount: '35000',
      costBasis: '40000',
      date: '2026-05-15',
      qualifiedOrganization: true,
      recipientCategory: 'fifty-percent',
      isLongTermCapitalGain: true,
    }],
  };

  expect.soft(validateSection(state, 'deductions').status).toBe('partial');
  const reopened = parseGuidedFlowState(JSON.stringify(state));
  if (!reopened) throw new Error('Missing reopened guided return');
  const saved = reopened.sectionData.deductions?.donationEntries?.[0];
  if (!saved) throw new Error('Missing saved donation');
  expect(saved).toMatchObject({ amount: '35000', costBasis: '40000', isLongTermCapitalGain: true });
  expect.soft(validateSection(reopened, 'deductions').fieldErrors['donation-0-capital-gain']).toEqual(expect.stringMatching(/fair market value.*adjusted basis/i));
  expect.soft(buildTaxInputFromGuidedData(reopened) === null).toBe(true);

  saved.isLongTermCapitalGain = false;
  expect(validateSection(reopened, 'deductions').status).toBe('complete');
  expect(buildTaxInputFromGuidedData(reopened)?.donations[0].isLongTermCapitalGain).toBe(false);
  saved.isLongTermCapitalGain = true;
  saved.costBasis = '34999.99';
  expect(validateSection(reopened, 'deductions').status).toBe('complete');
  expect(buildTaxInputFromGuidedData(reopened)?.donations[0].isLongTermCapitalGain).toBe(true);
});

it('keeps nonitemizer recipient answers unknown for explicitly itemized cash gifts', () => {
  const state = startCompleteInterview({ filingStatus: 'single', incomeTypes: ['w2-wages'], lifeEvents: [], stateCode: null });
  state.taxYear = 2026;
  state.sectionData['income-w2'] = { entries: [{ ...completeW2Entry, wages: '10000', federalWithheld: '1000' }] };
  state.sectionData.deductions = {
    ...emptyDeductionData,
    method: 'itemized',
    charitableContributions: '1500.25',
    donationEntries: [{
      ...emptyDonationEntry,
      organization: 'Synthetic qualified public charity',
      type: 'cash',
      cashAmountBasis: 'net-contribution',
      amount: '1500.25',
      date: '2026-05-01',
      qualifiedOrganization: true,
      recipientCategory: 'fifty-percent',
    }],
  };

  expect(validateSection(state, 'deductions').status).toBe('complete');
  const input = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state));
  expect(input.deductionElection).toBe('itemized');
  expect(input.donations[0].supportingOrganization).toBeUndefined();
  expect(input.donations[0].donorAdvisedFund).toBeUndefined();

  const result = calculateScheduleA(input, d('10000'), 'single', FEDERAL_2026_CONSTANTS);
  expect(result.charitableTotal.toFixed()).toBe('1450');
  expect(result.nonitemizerCharitableDeduction.toFixed()).toBe('0');
  const confirmedDonation = { ...input.donations[0], supportingOrganization: false, donorAdvisedFund: false };
  const confirmed = calculateScheduleA({ ...input, donations: [confirmedDonation] }, d('10000'), 'single', FEDERAL_2026_CONSTANTS);
  expect(confirmed.nonitemizerCharitableDeduction.toFixed()).toBe('1000');
  expect(() => calculateScheduleA({ ...input, deductionElection: 'automatic' }, d('10000'), 'single', FEDERAL_2026_CONSTANTS))
    .toThrow('Nonitemizer charitable recipient qualification is unknown');
});

it('preserves the full ordinary receipt packet and closed year boundaries',async()=>{
 const state=startCompleteInterview({filingStatus:'mfs',incomeTypes:['w2-wages'],lifeEvents:[],stateCode:null});state.taxYear=2026;
 const personal=state.sectionData['personal-info'];if(!personal?.standardDeductionFacts)throw Error('Missing actual source');personal.standardDeductionFacts.spouseItemizes=true;
 state.sectionData['income-w2']={entries:[{...completeW2Entry,wages:'10000',federalWithheld:'1000'}]};
 const history=actualGuidedCharitableCarryover();history.sourceTaxYear='2026';history.vintages=[];
 const receipts=currentCategoryFixture('1000','500','1000','2000','1500').donations;
 state.sectionData.deductions={...emptyDeductionData,method:'nonitemized',medicalExpenses:'0',stateLocalTaxes:'0',realEstateTaxes:'0',mortgageInterest:'0',casualtyLosses:'0',otherItemized:'0',gamblingWinnings:'0',nonW2IncomeTaxesDeductedElsewhere:'0',charitableContributions:'6000',charitableCarryoverSources:history,
 donationEntries:receipts.map(row=>({...emptyDonationEntry,organization:row.organization,type:row.type,...(row.type==='cash'?{cashAmountBasis:'net-contribution' as const}:{}),amount:row.amount,date:row.dateOfDonation,costBasis:row.costBasis??'',isLongTermCapitalGain:row.isLongTermCapitalGain??null,qualifiedOrganization:row.qualifiedOrganization,recipientCategory:row.recipientCategory,supportingOrganization:false,donorAdvisedFund:false}))};
 const before=JSON.stringify(state);const validation=validateSection(state,'deductions');expect(validation.status,JSON.stringify(validation)).toBe('complete');
 const input=TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state));expect(input.donations.map(row=>[row.type,row.amount,row.recipientCategory])).toEqual(receipts.map(row=>[row.type,row.amount,row.recipientCategory]));
 const r=calculateScheduleA(input,d('10000'),'married_filing_separately',FEDERAL_2026_CONSTANTS);expect(r.charitableTotal.toFixed()).toBe('5450');expect(r.currentCharitableCandidates?.nonitemizedCarryforwards.map(row=>[row.category,row.medium,row.amount.toFixed()])).toEqual([['capital_gain_20','noncash','550']]);
 expect(computeGuidedPreview(state)).toBeNull();expect(()=>calculateFederalTax(input)).toThrow(/not.*ready|incomplete|unavailable|not.*available/i);
 await expect(fillReturn(input,{...calculateFederalTax(simpleW2Fixture),taxYear:2026,deductionUsed:'nonitemized'},{outputDir:'tmp/unsupported-five-category-current'})).rejects.toThrow(/2026.*unavailable|no.*2026|2026.*not/i);
 expect(JSON.stringify(state)).toBe(before);
 const rows=state.sectionData.deductions.donationEntries;if(!rows)throw Error('Missing source');rows[3].isLongTermCapitalGain=null;expect(validateSection(state,'deductions').status).toBe('partial');expect(buildTaxInputFromGuidedData(state)).toBeNull();
 rows[3].isLongTermCapitalGain=true;history.sourceFactsConfirmed=null;expect(buildTaxInputFromGuidedData(state)).toBeNull();
});
