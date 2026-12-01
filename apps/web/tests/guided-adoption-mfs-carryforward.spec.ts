// Spec: spec/federal/guided-form-8839-mfs-carryforward-2026.yaml.
import { expect, test } from '@playwright/test';
import { calculateForm8839 } from '../../../src/engine/forms/form-8839';
import { FEDERAL_2026_CONSTANTS } from '../../../src/models/federal-2026-indexed';
import { TaxYearInputSchema } from '../../../src/models/inputs';
import { d } from '../../../src/utils/decimal';
import { buildTaxInputFromGuidedData } from '../src/lib/guided-interview-bridge';
import { buildSectionRoute, emptyCreditsData, emptyPersonalInfo, emptyW2Entry, startInterview, validateSection, type GuidedFlowState } from '../src/lib/guided-interview-flow';

const taxpayerTin = '111-22-3333';
const childTin = '333-44-5555';
const worksheetReference = 'SYNTH-MFS-ADOPTION-ORIGINAL';
const limitedRoutes = /^\/api\/(?:workspace\/filled-return|provider|business-expense-analysis|self-employment-income-analysis)(?:\/|$)/u;

test.use({ serviceWorkers: 'block' });

test('replaces older adoption rows and reopens the verified 2026 separate-return source', async ({ page, baseURL }) => {
  const server = new URL(baseURL ?? 'http://127.0.0.1:3099');
  test.skip(!['127.0.0.1', 'localhost', '[::1]'].includes(server.hostname), 'This scenario uses a local browser draft.');
  const attemptedLimitedRoutes: string[] = [];
  const privateMarkers = [worksheetReference, taxpayerTin, childTin, taxpayerTin.replaceAll('-', ''), childTin.replaceAll('-', '')];
  let attemptedPrivateSource = false;
  await page.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    const protectedRoute = limitedRoutes.test(url.pathname);
    if (protectedRoute) attemptedLimitedRoutes.push(url.pathname);
    const requestText = `${request.url()}\n${request.postData() ?? ''}`;
    attemptedPrivateSource ||= privateMarkers.some(marker => requestText.includes(marker));
    return url.origin === server.origin && !protectedRoute ? route.continue() : route.abort();
  });
  await page.clock.setFixedTime(new Date('2026-12-01T17:00:00Z'));
  await page.goto('/returns/new?local=1');
  await expect(page).toHaveURL(/\/returns\/(?!new(?:[/?#]|$))[a-z0-9-]+(?:\?.*)?$/i);
  const id = new URL(page.url()).pathname.split('/').at(-1);
  if (!id) throw new Error('Missing synthetic return ID');
  await expect.poll(() => page.evaluate(id => JSON.parse(localStorage.getItem('tax-engine.return-workspaces.v1') ?? '{}')
    .workspaces?.[id]?.storageMode, id)).toBe('local-browser');

  const original = startInterview({ filingStatus: 'mfs', incomeTypes: ['w2-wages'], lifeEvents: [], stateCode: null }, 2026);
  const sections = buildSectionRoute(original.segmentation);
  original.currentSectionIndex = sections.findIndex(section => section.id === 'credits');
  original.completedSections = sections.slice(0, original.currentSectionIndex).map(section => section.id);
  original.sectionData['personal-info'] = { ...emptyPersonalInfo,
    firstName: 'Jordan', lastName: 'Example', ssn: taxpayerTin, dateOfBirth: '1990-02-15', usResidencyMonths: '12', stateResidency: 'full-year',
    addressLine1: '42 Example Road', city: 'Columbus', state: 'OH', zip: '43215',
    dependentCount: '0', dependentCountConfirmedForYear: 2026, dependents: [], livedWithSpouseAtAnyTimeDuringYear: true,
    employmentValidSsnIssuedByDueDate: true, tinIssuedByDueDate: true,
    standardDeductionFacts: { primaryBlind: false, spouseBlind: false, primaryCanBeClaimedAsDependent: false,
      spouseCanBeClaimedAsDependent: false, primaryDeceased: false, spouseDeceased: false, dualStatusAlien: false,
      nonresidentAlien: false, shortTaxYear: false, spouseItemizes: false, claimSpouseAdditionalDeduction: false },
    childTaxCredit: { bonaFidePuertoRicoResident: false, puertoRicoExcludedIncome: '0', form4563ExcludedIncome: '0' },
    spouse: { firstName: 'Taylor', lastName: 'Example', ssn: '222-33-4444', dateOfBirth: '1992-09-10', usResidencyMonths: '12',
      employmentValidSsnIssuedByDueDate: true, tinIssuedByDueDate: true },
  };
  original.sectionData['income-w2'] = { entries: [{ ...emptyW2Entry, employerName: 'Synthetic Employer', employerEin: '12-3456789',
    accountHolder: 'primary', wages: '60000', federalWithheld: '7000', socialSecurityWages: '60000', socialSecurityTips: '0',
    socialSecurityWithheld: '3720', medicareWages: '60000', medicareWithheld: '870', box10DependentCareBenefits: '0',
    box12CodeW: '0', box12CodeT: '0', stateTaxReporting: 'none' }] };
  original.sectionData.credits = { ...emptyCreditsData, adoption: {
    eligibilityConfirmed: true, carryforwardHistoryConfirmed: true, carryforwardReconciled2025: false,
    carryforwards: [{ originTaxYear: '2024', amount: '12.00' }, { originTaxYear: '2025', amount: '2280.00' }],
    foreignEarnedIncomeExclusion: '0', foreignHousingExclusion: '0', possessionIncomeExclusion: '0', exclusionMagi: '0.00',
    children: [{ childFirstName: 'Alex', childLastName: 'Example', childBirthYear: '2025', childIdentifyingNumber: childTin,
      childPermanentlyDisabled: false, isSpecialNeeds: true, isForeignAdoption: false, adoptionFinalized: true, adoptionFinalizedYear: '2025',
      expensesConfirmed: true, expensesByYear: [], employerBenefits: '0', employerPlanQualified: true, priorYearExclusionsClaimed: '0' }],
  } };
  const draftKey = `tax-engine.guided-flow-state.v1:${id}`;
  // Seed only an older draft. The separate-return proof is entered and saved through the browser controls.
  await page.evaluate(({ id, draftKey, original }) => {
    localStorage.setItem(`tax-engine:guided-mode:${id}`, 'true');
    localStorage.setItem(draftKey, JSON.stringify(original));
  }, { id, draftKey, original });
  const saved = (): Promise<GuidedFlowState> => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null'), draftKey);
  await page.reload();

  const input = (caption: string) => page.locator('label.guided-field')
    .filter({ has: page.getByText(caption, { exact: true }) }).locator('input');
  const select = (name: string) => page.getByRole('combobox', { name, exact: true });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const oldReconciliation = select('Do carryforwards reconcile to the corrected 2025 refundable-credit worksheet?');
  const employerWorksheet = input('Employer-benefit exclusion MAGI from the actual worksheet');
  const fields = [
    ['Private 2025 adoption return reference', worksheetReference],
    ['Actual filing date of the 2025 return', '2026-04-10'],
    ['Taxpayer TIN on the filed 2025 return', taxpayerTin],
    ['Child TIN on the filed 2025 Form 8839', childTin],
    ['2025 Form 8839 child line 3 prior credit usage', '0.00'],
    ['2025 Form 8839 child line 6 eligible expenses', '7,280.00'],
    ['2025 Form 8839 line 14 nonrefundable amount', '2,280.00'],
    ['2025 Form 8839 line 18 credit used', '0.00'],
    ['Corrected 2025 worksheet line 20 balance for the 2025 credit', '2,280.00'],
    ['Corrected 2025 worksheet line 23 total carryforward', '2,280.00'],
  ] as const;
  const confirmations = [
    'Does the filed 2025 return show Single status and these original identities?',
    'Do the entered balances reconcile to the corrected 2025 carryforward worksheet?',
    'Do the records confirm no credit carryforward entered 2025 from earlier years?',
    'Do the records confirm no current adoption credit or employer adoption benefits?',
    'Are you eligible to claim this prior adoption credit on your separate return?',
  ];
  await expect(oldReconciliation).toHaveValue('false');
  await button('Add 2025 adoption credit carryforward for a separate return').click();
  await expect(input(fields[4][0])).toHaveValue('');
  for (const [label, value] of fields) await input(label).fill(value);
  for (const label of confirmations) await select(label).selectOption('true');
  expect(buildTaxInputFromGuidedData(await saved())).toBeNull();

  await button('Remove adoption carryforward 2').click();
  await button('Remove adoption carryforward 1').click();
  await expect(oldReconciliation).toHaveCount(0);
  await expect(employerWorksheet).toHaveValue('0.00');
  await employerWorksheet.fill('');
  await expect(employerWorksheet).toHaveCount(0);
  await expect.poll(async () => validateSection(await saved(), 'credits').status).toBe('complete');

  await page.reload();
  for (const [label, value] of fields) await expect(input(label)).toHaveValue(value);
  for (const label of confirmations) await expect(select(label)).toHaveValue('true');
  await expect(oldReconciliation).toHaveCount(0);
  await expect(employerWorksheet).toHaveCount(0);
  await expect(page.getByRole('status').filter({
    hasText: /This return cannot be figured yet: Tax year 2026 rule pack .* is incomplete; calculation is unavailable\./u,
  })).toBeVisible();
  await expect(page.locator('.guided-ticker-value-hero').first()).toHaveText('Enter more info for an estimate');

  const reopened = await saved();
  expect(reopened.sectionData.credits?.adoption).toMatchObject({ carryforwards: [], carryforwardReconciled2025: false, exclusionMagi: '' });
  const built = buildTaxInputFromGuidedData(reopened);
  expect(built?.form8839).not.toHaveProperty('carryforwardReconciled2025');
  const { taxpayer, form8839 } = TaxYearInputSchema.parse(built);
  if (!form8839?.mfsCarryforward2026) throw new Error('Missing verified separate-return adoption original');
  expect(form8839.carryforwards).toEqual([]);
  expect(form8839.exclusionMagi).toBeUndefined();
  expect(form8839.mfsCarryforward2026).toMatchObject({ priorTaxYear: 2025, priorFilingStatus: 'single',
    priorReturnReference: worksheetReference, filedChildLine6: '7280.00', filedForm8839Line18: '0.00', correctedWorksheetLine23: '2280.00' });
  // Replay only the bounded worksheet with an explicit synthetic remaining-tax amount.
  const estimate = calculateForm8839({ ...form8839, taxYear: taxpayer.taxYear, filingStatus: taxpayer.filingStatus,
    sourceTaxpayer: taxpayer, asOfDate: '2026-04-10', agi: d('60000'), taxLiabilityLimit: d('5000'),
    foreignEarnedIncomeExclusion: d(form8839.foreignEarnedIncomeExclusion), foreignHousingExclusion: d(form8839.foreignHousingExclusion),
    possessionIncomeExclusion: d(form8839.possessionIncomeExclusion), exclusionMagi: undefined,
    carryforwards: form8839.carryforwards?.map(row => ({ ...row, amount: d(row.amount) })), constants: FEDERAL_2026_CONSTANTS.adoptionCredit });
  expect(estimate.nonrefundableAdoptionCredit.toFixed()).toBe('2280');
  expect(estimate.refundableAdoptionCredit.toFixed()).toBe('0');
  expect(estimate.carryforwardByYear).toEqual([]);
  expect(attemptedLimitedRoutes).toEqual([]);
  expect(attemptedPrivateSource).toBe(false);
});
