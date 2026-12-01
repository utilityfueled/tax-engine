// Spec: spec/federal/rrta-tip-payroll.yaml.
import { it, expect, vi } from 'vitest';
import { mkdtempSync,existsSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { calculateFederalTax } from '@/engine/federal.js';
import { TaxYearInputSchema } from '@/models/inputs.js';
import { fillReturn } from '@/pdf/fill-return.js';
import { fillForm8959 } from '@/pdf/fill-form-8959.js';
import { requiresRRTAPayrollReview } from '@/pdf/rrta-payroll-review-context.js';
import { rrtaTipInput } from '../fixtures/rrta-tip-payroll.js';
import { simpleW2Fixture } from '../fixtures/simple-w2.js';

vi.mock('@/models/constants.js', async importOriginal => {
 const actual = await importOriginal<typeof import('@/models/constants.js')>();
 const { FEDERAL_2026_CONSTANTS } = await import('@/models/federal-2026-indexed.js');
 return { ...actual, getConstants: (year: number) => year === 2026 ? FEDERAL_2026_CONSTANTS : actual.getConstants(year) };
});
it('denies original RRTA direct mapping before template loading',async()=>{
 const input=rrtaTipInput(2025,'230000','0','270'),result=calculateFederalTax(input),before=structuredClone(input);
 await expect(fillForm8959(input,result,'/missing-rrta-template.pdf')).rejects.toThrow(/RRTA.*review.*unavailable/i);expect(input).toEqual(before);
});
it('denies original RRTA packet before any public packet output',async()=>{
 const parent=mkdtempSync(join(tmpdir(),'rrta-review-denial-')),outputDir=join(parent,'must-not-exist');
 try{const input=rrtaTipInput(2025,'230000','0','270'),result=calculateFederalTax(input),before=structuredClone(input);
 await expect(fillReturn(input,result,{blankFormsDir:'/missing-rrta-templates',outputDir,purpose:'review'})).rejects.toThrow(/RRTA.*review.*unavailable/i);
 expect(existsSync(outputDir)).toBe(false);expect(input).toEqual(before);
 }finally{rmSync(parent,{recursive:true,force:true});}
});
it('denies retained RRTA result even when its source packet is removed',async()=>{
 const parent=mkdtempSync(join(tmpdir(),'rrta-retained-denial-')),outputDir=join(parent,'must-not-exist');
 try{const input=rrtaTipInput(2025,'230000','0','270'),result=calculateFederalTax(input);delete input.rrtaPayrollSources;
 await expect(fillForm8959(input,result,'/missing-rrta-template.pdf')).rejects.toThrow(/RRTA.*review.*unavailable/i);
 await expect(fillReturn(input,result,{blankFormsDir:'/missing-rrta-templates',outputDir,purpose:'review'})).rejects.toThrow(/RRTA.*review.*unavailable/i);expect(existsSync(outputDir)).toBe(false);
 }finally{rmSync(parent,{recursive:true,force:true});}
});
it('preserves nonRRTA template admission',async()=>{
 const input=rrtaTipInput();input.w2s=input.w2s.slice(1);delete input.form4137;delete input.rrtaPayrollSources;delete input.schedule1A;
 const result=calculateFederalTax(input);await expect(fillForm8959(input,result,'/missing-ordinary-template.pdf')).rejects.toThrow(/ENOENT/);
});

it('distinguishes ordinary 2026 audit rows from retained railroad evidence without authorizing export', async () => {
 const ordinary = TaxYearInputSchema.parse({
  ...simpleW2Fixture,
  taxpayer: { ...simpleW2Fixture.taxpayer, taxYear: 2026 },
  w2s: [{ ...simpleW2Fixture.w2s[0], taxYear: 2026 }],
 });
 const ordinaryResult = calculateFederalTax(ordinary);
 expect(ordinaryResult.form8959?.lines.find(row => row.line === '14')?.value.toFixed()).toBe('200000');
 expect(requiresRRTAPayrollReview(ordinary, ordinaryResult)).toBe(false);

 const railroad = rrtaTipInput(2026, '100000', '20000', '0');
 const railroadResult = calculateFederalTax(railroad);
 expect(requiresRRTAPayrollReview(railroad, railroadResult)).toBe(true);
 const withoutRailroadOriginals = { ...railroad, rrtaPayrollSources: undefined };
 expect(railroadResult.form8959?.lines.find(row => row.line === '11')?.value.toFixed()).toBe('0');
 expect(railroadResult.form8959?.lines.find(row => row.line === '23')?.value.toFixed()).toBe('0');
 expect(requiresRRTAPayrollReview(withoutRailroadOriginals, railroadResult)).toBe(true);

 await expect(fillForm8959(ordinary, ordinaryResult, '/missing-ordinary-template.pdf'))
  .rejects.toThrow(/no qualified review PDF mapping.*2026/i);
 await expect(fillForm8959(withoutRailroadOriginals, railroadResult, '/missing-rrta-template.pdf'))
  .rejects.toThrow(/no qualified review PDF mapping.*2026/i);
});
