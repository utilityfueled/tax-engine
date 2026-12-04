// @vitest-environment jsdom
/** Spec: state/oh-review-method-disclosures.yaml. Real rendered source and review slots. */
import React from 'react';
import {expect,it,vi} from 'vitest';
import {OhioSchoolDistrictDetails} from '@/components/guided-interview/ohio-school-district-details';
import {OhioReturnHeaderDetails} from '@/components/guided-interview/ohio-return-header-details';
import {SectionStateReturn} from '@/components/guided-interview/section-state-return';
import {SectionReview} from '@/components/guided-interview/section-review';
import {taxYearSupportRows} from '@/lib/tax-year-support';
import {computeGuidedPreview} from '@/lib/guided-preview-compute';
import {calculateOhioReturnHeaderSource} from '@/engine/state/oh-return-header-source';
import {schoolPyHeaderPacket} from '../../fixtures/oh-school-district-part-year-official-review';
import {guidedSchoolDistrictFixture,required} from '../../fixtures/guided-oh-school-district-complete';
import {mountGuidedPanel} from './guided-panel-dom';
const paper='Experimental SD 100 and school withholding review PDFs cover only qualified, current original-bound Hillsdale (0302) full-year or 212-day Ohio / 153-day Virginia payroll methods. The part-year packet requires actual Ashland County / Hillsdale header originals. Other methods and incomplete sources remain unavailable for paper review; filing remains unavailable.';
function assertPaper(text:string|null){expect(text).toContain(paper);expect(text).not.toContain('Physical school-district forms and filing remain unavailable pending their separate qualification.');}
it('Ohio copy source precondition retains the actual Ashland Hillsdale212 method',()=>{const f=schoolPyHeaderPacket(),before=structuredClone(f);const actual=calculateOhioReturnHeaderSource(f.withHeader,f.header);expect(actual).toMatchObject({methodVersion:'oh-2025-py-school-header-212-v1',header:{schoolDistrictNumber:'0302',ohioCounty:'ASHL',residency:'part_year_resident'},residentDays:212});expect(f).toEqual(before);});
it.each([2025,2026])('Ohio school source copy distinguishes qualified review and unavailable broader methods %s',async year=>{const changed=vi.fn();const p=await mountGuidedPanel(<OhioSchoolDistrictDetails data={undefined} originalInput={null} ohioResidency={undefined} ohioPayments={undefined} taxYear={year} onChange={changed}/>);try{const text=p.container.textContent;expect(text).toContain('Experimental SD 100 and school withholding review PDFs');expect(text).toContain('actual Ashland County / Hillsdale (0302) header originals');expect(text).toContain('Part-year sources without that header and broader methods have no qualified paper packet. Filing remains unavailable.');expect(text).toContain('Leave unknown answers blank; enter zero only when your records establish zero.');expect(text).toContain('The application does not submit your address to the Finder.');if(year===2026)expect(text).toContain('The selected year does not have this source method.');expect(text).not.toContain('Part-year school paper forms remain unavailable.');expect(changed).not.toHaveBeenCalled();expect(p.container.querySelector('input')).toBeNull();}finally{await p.dispose();}});
it('Ohio header source copy distinguishes actual business and payroll jurisdictions',async()=>{
  const changed=vi.fn();
  const p=await mountGuidedPanel(<OhioReturnHeaderDetails data={undefined} ohioResidency={undefined} ohioPayments={undefined} taxYear={2025} onChange={changed}/>);
  try {
    const text=p.container.textContent;
    expect(text).toContain('the full-year method covers a single resident at one location in Columbus CSD (2503), Franklin County, or Akron CSD (7701), Summit County.');
    expect(text).toContain('The separate 212-day Ohio and 153-day Virginia methods cover ordinary business income in the Columbus jurisdiction and payroll in Hillsdale LSD (0302), Ashland County.');
    expect(text).toContain('Use your actual residential calendar, official Finder result, independent county record and official district list.');
    expect(text).toContain('Other locations, calendars and sources need a separate supported method. Filing remains unavailable.');
    expect(text).toContain('A mailing address or a missing tax rate does not establish these facts.');
    expect(text).not.toContain('Both require actual Columbus CSD, Franklin County records.');
    expect(changed).not.toHaveBeenCalled();
    expect(p.container.querySelector('input')).toBeNull();
  } finally { await p.dispose(); }
});
it('Ohio state review copy retains actual school amounts and source-qualified paper limits',async()=>{const f=guidedSchoolDistrictFixture(),before=structuredClone(f),preview=required(computeGuidedPreview(f.state));const p=await mountGuidedPanel(<SectionStateReturn stateCode="OH" data={f.data} guidedPreview={preview} onDataChange={()=>{throw Error('Display must not edit source facts');}}/>);try{const region=p.container.querySelector('[aria-label="School district return review"]');expect(region).not.toBeNull();assertPaper(region?.textContent??null);expect(region?.textContent).toContain('$1,000');expect(region?.textContent).toContain('$1,100');expect(region?.textContent).toContain('$100');expect(region?.textContent).toContain('Payments are separate from Ohio IT1040. A calculated refund is not received cash.');expect(f).toEqual(before);}finally{await p.dispose();}});
it('Ohio final review copy retains actual school amounts and source-qualified paper limits',async()=>{const f=guidedSchoolDistrictFixture(),before=structuredClone(f),preview=required(computeGuidedPreview(f.state));const p=await mountGuidedPanel(<SectionReview state={f.state} preview={preview} onJumpToSection={()=>{throw Error('Display must not change the route');}}/>);try{const region=p.container.querySelector('[aria-label="School district final review"]');expect(region).not.toBeNull();assertPaper(region?.textContent??null);expect(region?.textContent).toContain('$1,000');expect(region?.textContent).toContain('$1,100');expect(region?.textContent).toContain('$100');expect(region?.textContent).toContain('these payments are separate from IT1040. A calculated refund is not received cash.');expect(f).toEqual(before);}finally{await p.dispose();}});
it('Ohio public support discloses the finite payroll paper method without year or filing promotion',()=>{
  const ohio=required(taxYearSupportRows.find(row=>row[0]==='2025'&&row[1]==='Ohio'));
  expect(ohio[4]).toContain('212-day Ohio / 153-day Virginia payroll');
  expect(ohio[4]).toContain('actual Ashland County / Hillsdale (0302) header originals');
  expect(ohio[4]).toContain('Part-year school sources without that header and other school methods have no qualified paper packet');
  expect(ohio[4]).toContain('no filled official Ohio forms are qualified for filing');
  expect(ohio[4]).not.toContain('Part-year school district review packets remain unavailable');
  expect(ohio[5]).toBe('Unavailable');
});

it('public 2026 support discloses Pennsylvania and Ohio source work without promoting returns',()=>{
  const rows=taxYearSupportRows.filter(row=>row[0]==='2026');
  const generic='Save facts and encrypted local backups; full return calculation and PDFs unavailable';
  expect(rows).toHaveLength(8);
  for(const [,jurisdiction,residency,notes,capabilities,filing] of rows){
    expect(residency).toBe('No qualified residency scenarios');
    if(jurisdiction==='Pennsylvania'||jurisdiction==='Ohio'){
      expect(notes).toContain('draft methods under review');
    }else if(jurisdiction==='Federal'){
      expect(notes).toContain('Experimental federal estimates');
      expect(notes).toContain('retirement cases');
      expect(notes).toContain('Final Form 1040 instructions are pending.');
      expect(capabilities).toContain('confirm the income and the period covered by the records');
      expect(capabilities).toContain('one qualified student loan');
      expect(capabilities).toContain('Form 1098-E');
      expect(capabilities).toContain('confirm the interest and any assistance');
    }else{
      expect(notes).toBe('Year-specific rules, conformity, facts and final forms remain under review');
      expect(capabilities).toBe(generic);
    }
    expect(capabilities).toContain(generic);
    expect(filing).toBe('Unavailable');
  }
  const pennsylvania=required(rows.find(row=>row[1]==='Pennsylvania'));
  expect(pennsylvania[4]).toContain('record and confirm an inventory showing no qualifying children for the earned income credit (EIC)');
  expect(pennsylvania[4]).toContain('preview Pennsylvania taxable income and state tax after year end');
  expect(pennsylvania[4]).toContain('single full-year residents, part-year residents and nonresidents with confirmed records');
  const ohio=required(rows.find(row=>row[1]==='Ohio'));
  expect(ohio[4]).toContain('For supported full-year employee cases, confirm earned-income school district sources');
  expect(ohio[4]).toContain('preview the district rate, resident compensation and school withholding');
});
