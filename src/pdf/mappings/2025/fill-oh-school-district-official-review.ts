/** Spec: state/oh-school-district-official-review.yaml. Static redacted review only. */
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PDFDocument, PDFName, PDFDict, PDFTextField, PDFCheckBox, PDFButton, PDFDropdown, ParseSpeeds, StandardFonts } from 'pdf-lib';
import type { TaxYearInput } from '@/models/inputs.js';
import type { TaxReturnResult } from '@/models/outputs.js';
import { resolveOhioResidencyReview, type PreparedOhioResidencyReview } from '@/engine/state/oh-residency-source.js';
import { buildOhioResidentReturnInput, type OhioOverlayInput } from '@/engine/state/oh-input-adapter.js';
import { calculateOhioResidentReturn } from '@/engine/state/oh-return.js';
import { calculateOhioReturnHeaderSource } from '@/engine/state/oh-return-header-source.js';
import { calculateW2StateLocalSources } from '@/engine/forms/w2-state-local.js';
import { redactReviewIdentifiers } from '@/pdf/redact-review-identifiers.js';
import { assertPdfExportAllowed, markReviewPdf } from '@/pdf/export-policy.js';
import { resolveReviewTemplateDirectory } from '@/pdf/template-registry.js';
import { d, roundDollar } from '@/utils/decimal.js';
import Decimal from 'decimal.js';
import { lookupOhio2025RegisteredDistrict } from '@/engine/state/oh-sd-100-district-register.js';

const sourceHash = '4b065c66f85d9f732e52bc45c78f5ba2d9439c10a9ee1da5dbb95a35bea38a5e';
const templateCounts: Record<string, number> = { '1380 0 R': 53, '1462 0 R': 53, '1296 0 R': 16 };
// Official printed labels control; the source keeps legacy names from older revisions.
const printedFields: Record<string, string> = {
  '1':'L1','2':'L2','3':'L3','4':'L4','5':'L5','6':'L6','7':'L7','8':'L8','9':'L9','10':'L10',
  '11':'L11','12':'L12','13':'L14','15':'L16','16':'L17','17':'L18','18':'L19','19':'L20','20':'L21','21':'L22',
};
function text(doc: PDFDocument, name: string, value: string) {
  const field = doc.getForm().getTextField(name);
  field.setText(value); field.setFontSize(0);
  if ((field.getText() ?? '') !== value) throw new Error('Ohio school official canonical value was not retained.');
}
function selectActualStatus(doc: PDFDocument, name: string, value: string) {
  const field = doc.getForm().getField(name);
  field.acroField.dict.set(PDFName.of('V'), PDFName.of(value));
  let selected = 0;
  for (const widget of field.acroField.getWidgets()) {
    const normal = widget.getAppearances()?.normal;
    if (!(normal instanceof PDFDict)) throw new Error('Ohio school official status appearance missing.');
    const on = normal.has(PDFName.of(value));
    widget.setAppearanceState(PDFName.of(on ? value : 'Off'));
    if (on) selected++;
  }
  if (selected !== 1) throw new Error('Ohio school official status source inventory changed.');
}
async function loadOfficialSource(sourceDirectory: string) {
  const bytes = await readFile(join(sourceDirectory,'oh-sd100-bundle.pdf'));
  if (createHash('sha256').update(bytes).digest('hex') !== sourceHash) throw new Error('Ohio school official source revision changed.');
  // Match the cooperative parser cadence used by the other review templates.
  const doc = await PDFDocument.load(bytes, { parseSpeed: ParseSpeeds.Medium });
  if (doc.getPageCount() !== 5) throw new Error('Ohio school official page inventory changed.');
  const form = doc.getForm(), realPages = new Set(doc.getPages().map(page => page.ref.toString()));
  const removed: Record<string, number> = {};
  // Exact source has three non-page templates, not missing rendered page widgets.
  // Validate all122 identities before removing only their widgets; never reattach.
  for (const field of form.getFields()) {
    const widgets = field.acroField.getWidgets();
    for (let index = widgets.length - 1; index >= 0; index--) {
      const widget = widgets[index]; if (!widget) throw new Error('Ohio school source widget missing.');
      const page = widget.P();
      if (!page) throw new Error('Ohio school source widget page missing.');
      if (!realPages.has(page.toString())) {
        const key = page.toString();
        if (!(key in templateCounts) || doc.context.lookup(page, PDFDict).get(PDFName.of('Type'))?.toString() !== '/Template')
          throw new Error('Unexpected Ohio school non-page widget.');
        removed[key] = (removed[key] ?? 0) + 1; field.acroField.removeWidget(index);
      }
    }
    if (!field.acroField.getWidgets().length) form.acroForm.removeField(field.acroField);
  }
  for (const [key, count] of Object.entries(templateCounts)) {
    if (removed[key] !== count) throw new Error('Ohio school template widget inventory changed.');
  }
  for (const field of form.getFields()) {
    if (field instanceof PDFButton || field instanceof PDFDropdown) {
      // Authoring controls and UPC-only selectors are never taxpayer source facts.
      for (const widget of field.acroField.getWidgets()) {
        const ref = doc.context.getObjectRef(widget.dict);
        if (!ref) throw new Error('Ohio school authoring widget reference missing.');
        for (const page of doc.getPages()) page.node.removeAnnot(ref);
      }
      form.acroForm.removeField(field.acroField); continue;
    }
    field.acroField.dict.delete(PDFName.of('AA')); field.acroField.dict.delete(PDFName.of('DV'));
    if (field instanceof PDFTextField) field.setText('');
    else if (field instanceof PDFCheckBox) field.uncheck();
    else throw new Error('Unexpected Ohio school source field type.');
    for (const widget of field.acroField.getWidgets()) {
      widget.dict.delete(PDFName.of('A')); widget.dict.delete(PDFName.of('AA'));
    }
  }
  doc.catalog.delete(PDFName.of('OpenAction')); doc.catalog.delete(PDFName.of('AA')); doc.catalog.delete(PDFName.of('Names'));
  return doc;
}
/** Current private replay and actual printed-row qualification precede template/output I/O. */
export async function fillOhioSchoolDistrictOfficialReview(
  input: TaxYearInput, federal: TaxReturnResult, outputDir: string,
  overlay: OhioOverlayInput, context?: PreparedOhioResidencyReview,
  blankFormsDir = join('forms','blank'),
): Promise<string[]> {
  assertPdfExportAllowed(input.taxpayer.taxYear, federal.taxYear);
  if (!input.ohioSchoolDistrict || Object.keys(overlay).length) return [];
  const original = resolveOhioResidencyReview(input, federal, context);
  const adapted = buildOhioResidentReturnInput(original, federal), result = calculateOhioResidentReturn(adapted);
  const sd = result.sd100, source = result.schoolDistrictSource, facts = original.ohioSchoolDistrict;
  const partYear = source?.methodVersion === 'oh-2025-sd100-part-year-payroll-sources-v1';
  // Default no-header PY still has no qualified county or second printed residence row.
  if (partYear && !original.ohioReturnHeaderSources) return [];
  const header = partYear ? calculateOhioReturnHeaderSource(original,original.ohioReturnHeaderSources) : undefined;
  if (partYear && header?.methodVersion !== 'oh-2025-py-school-header-212-v1') return [];
  const w2 = original.w2s[0], coverage = facts?.w2Sources[0];
  if (!sd || !source || !facts || original.w2s.length !== 1 || !w2?.stateLocalSources || !coverage || facts.w2Sources.length !== 1
      || original.taxpayer.dependents.length || coverage.w2Index !== 0) return [];
  const declaredSchool = coverage.localRows.filter(row => row.classification === 'school_district');
  if (declaredSchool.length !== 1) return []; // Multiple same-district originals need their separately reviewed printed-row method.
  const declared = declaredSchool[0]; if (!declared) throw new Error('Actual school local classification missing.');
  const checked = calculateW2StateLocalSources(original, 0, w2.stateLocalSources);
  const local = w2.stateLocalSources.localRows.find(row => row.printedRow === declared.printedRow);
  const states = checked.stateRows.filter(row => row.state === 'OH');
  if (!local || states.length !== 1) return [];
  const state = states[0]; if (!state) throw new Error('Actual Ohio employer state row missing.');
  const rawState = w2.stateLocalSources.stateRows.find(row => row.printedRow === state.printedRow);
  if (!rawState) throw new Error('Actual Ohio employer state original missing.');
  let ohioId = '';
  if (rawState.employerStateIDStatus === 'reported') {
    const actual = rawState.employerStateID?.trim() ?? '';
    if (!/^\d{8,9}$/.test(actual)) throw new Error('Ohio school official review needs the actual eight or nine digit employer Ohio ID.');
    ohioId = actual.slice(0, 8);
  }
  if (!sd.line11_sdWithholding.eq(roundDollar(d(local.withheld)))) throw new Error('Ohio school official local withholding differs from fresh return.');
  // Spec: state/oh-sd-100-district-register.yaml#official-review-output.
  const residence = lookupOhio2025RegisteredDistrict(facts.residence.lookup.districtCode);
  const withheldFor = declared.districtCode === undefined ? undefined : lookupOhio2025RegisteredDistrict(declared.districtCode);
  const detail = sd.districtDetails[0];
  // Spec: state/oh-sd-100-district-register.yaml#in-ohio-move. The one taxing district of the move calendar.
  const schedule = source.residencySchedule;
  const moveTaxing = schedule?.filter(row => row.district.taxing).map(row => row.district);
  if (schedule && (schedule.length !== 2 || schedule[1]?.district.code !== residence?.code || (moveTaxing?.length ?? 0) > 1)) throw new Error('Ohio school official move schedule differs from its actual source cohort.');
  const columnDistrict = schedule ? moveTaxing?.[0] : residence?.taxing ? residence : undefined;
  if (!residence || !withheldFor?.taxing || (partYear && residence.code !== '0302')
      || (columnDistrict?.taxing ? sd.districtDetails.length !== 1 || !detail || detail.districtNumber !== columnDistrict.code || detail.taxType !== columnDistrict.taxType || !detail.rate.eq(columnDistrict.rate)
        : sd.districtDetails.length !== 0))
    throw new Error('Ohio school official district result differs from its actual source cohort.');
  // The form's own residency script truncates days/365 to four places.
  const formFactor = (days: number) => new Decimal(days).div(365).toDecimalPlaces(4, Decimal.ROUND_DOWN).toFixed(4).replace(/^0(?=\.)/, '');
  const monthDay = (value: string) => value.slice(5);
  const moveRows = schedule ? { SD_NUM0: schedule[0]?.district.code ?? '', RES_END0: monthDay(schedule[0]?.through ?? ''), day0: String(schedule[0]?.residentDays ?? ''), res_factor0: formFactor(schedule[0]?.residentDays ?? 0),
    SD_NUM1A: schedule[1]?.district.code ?? '', RES_START1: monthDay(schedule[1]?.from ?? ''), RES_END1: monthDay(schedule[1]?.through ?? ''), day1: String(schedule[1]?.residentDays ?? ''), res_factor1: formFactor(schedule[1]?.residentDays ?? 0) } : undefined;
  const display = redactReviewIdentifiers(original), primary = display.taxpayer.primary, address = display.taxpayer.address;
  const doc = await loadOfficialSource(resolveReviewTemplateDirectory(blankFormsDir,input.taxpayer.taxYear));
  // Pinned2025 source COLA37 incorrectly allows4chars; the official table's
  // four-place earned decimals (.0125, .0025) need5. Only this marked review-copy field changes.
  const earned = detail?.taxType === 'earned_income', rateText = detail ? detail.rate.toFixed(4).replace(/^0(?=\.)/, '') : '';
  if (detail) {
    // Traditional column A rate (printed line 24) is field COLA25 with the same four-character limit.
    const rateField = doc.getForm().getTextField(earned ? 'COLA37' : 'COLA25');
    if (rateField.getMaxLength() !== 4 || !/^\.\d{4}$/.test(rateText)) throw new Error('Ohio school official rate source representation changed.');
    rateField.setMaxLength(5);
  }
  for (const [name, value] of Object.entries({ TP_FN:primary.firstName.toUpperCase(), TP_LN:primary.lastName.toUpperCase(),
    ADDRESS1:address.street.toUpperCase(), ADDRESS2:address.apt?.toUpperCase() ?? '', CITY:address.city.toUpperCase(), STATE:address.state,
    ZIP:address.zip, SD_NUM0:residence.code, RES_END0:partYear?'07-31':'12-31', day0:partYear?'212':'365',
    res_factor0:partYear?'.5808':source.residentIncome.residencyFactor.toFixed(4),
    ...(partYear?{COUNTY:header?.header.ohioCounty??'',SD_NUM1A:'9999',RES_START1:'08-01',RES_END1:'12-31',day1:'153',res_factor1:'.4191'}:{}),
    ...(moveRows ?? {}),
  })) text(doc, name, value);
  const skipAmountDue = sd.line15_netPayments.gt(sd.line10_totalLiability);
  for (const line of sd.lines) {
    const name = printedFields[line.line];
    if (name && !(skipAmountDue && ['16','17','18'].includes(line.line))) text(doc, name, line.value.toFixed(0));
  }
  const income = source.residentIncome;
  if (detail && earned) for (const [name, value] of Object.entries({ COLASD2:detail.districtNumber, COLA30:income.line29.toFixed(0), COLA31:income.line30.toFixed(0),
    COLA32:income.line31.toFixed(0), COLA35:income.line32.toFixed(0), COLA36:income.line33.toFixed(0),
    COLA37:rateText, COLA38:detail.grossTax.toFixed(0),
    COLA39:detail.seniorCredit.toFixed(0), COLA40:detail.taxAfterCredits.toFixed(0),
    LINE41:sd.line7_earnedIncomeTax.toFixed(0),
  })) text(doc, name, value);
  // Traditional column A: printed lines 22-28 use fields COLA23-COLA28 and LINE29.
  if (detail && !earned) for (const [name, value] of Object.entries({ COLASD:detail.districtNumber, COLA23:detail.taxBase.toFixed(0),
    COLA24:Decimal.min(detail.taxBase, sd.line5_magiLessExemptions).toFixed(0), COLA25:rateText, COLA26:detail.grossTax.toFixed(0),
    COLA27:detail.seniorCredit.toFixed(0), COLA28:detail.taxAfterCredits.toFixed(0), LINE29:sd.line6_traditionalTax.toFixed(0),
  })) text(doc, name, value);
  const hasWithholding = sd.line11_sdWithholding.gt(0);
  if (hasWithholding) for (const [name, value] of Object.entries({ TotalWithholding:sd.line11_sdWithholding.toFixed(0), SchedW_B_L1_PS:'P',
    SchedW_B_L1_SD:withheldFor.code, SchedW_B_L1_EIN:display.w2s[0]?.employer.ein ?? '', SchedW_B_L1_WAGE:roundDollar(d(w2.wages)).toFixed(0),
    SchedW_B_L1_FITW:roundDollar(d(w2.federalWithheld)).toFixed(0), SchedW_B_L1_OHID:ohioId,
    SchedW_B_L1_OHWAGE:roundDollar(d(local.wages)).toFixed(0), SchedW_B_L1_OHIT:sd.line11_sdWithholding.toFixed(0),
  })) text(doc, name, value);
  await doc.getForm().updateFieldAppearances(await doc.embedFont(StandardFonts.Helvetica));
  selectActualStatus(doc, 'CHK_FILING_STATUS', '1'); selectActualStatus(doc, 'PRIMARY_CHK0', '1');
  if(partYear||schedule)selectActualStatus(doc,'PRIMARY_CHK1','1');
  doc.getForm().flatten({ updateFieldAppearances: false });
  doc.catalog.delete(PDFName.of('AcroForm')); doc.catalog.delete(PDFName.of('Names'));
  for (const page of doc.getPages()) { page.node.delete(PDFName.of('Annots')); page.node.delete(PDFName.of('AA')); }
  const plans = [{ pages:[0,1,2], name:'oh-sd-100-review.pdf' }, ...(hasWithholding ? [{ pages:[3], name:'oh-sd-withholding-review.pdf' }] : [])];
  const prepared: Array<{ path:string; bytes:Uint8Array }> = [];
  for (const plan of plans) {
    const clean = await PDFDocument.create();
    for (const page of await clean.copyPages(doc, plan.pages)) clean.addPage(page);
    clean.setTitle('Ohio 2025 school district redacted review'); clean.setAuthor('Tax Engine'); clean.setCreator('Tax Engine'); clean.setProducer('Tax Engine');
    await markReviewPdf(clean); prepared.push({ path:join(outputDir, plan.name), bytes:await clean.save() });
  }
  await mkdir(outputDir, { recursive:true });
  for (const file of prepared) await writeFile(file.path, file.bytes);
  return prepared.map(file => file.path);
}
