/** Exact-template controls shared by the identified paper and redacted Ohio reviews. */
import { min, roundDollar } from "@/utils/decimal.js";
import { OH_SCHEDULE_OF_CREDITS_CONSTANTS } from "@/engine/state/oh-schedule-credits.js";
import type { OhioResidentReturnResult } from "@/engine/state/oh-return.js";
import type { OhioIT1040Result } from "@/engine/state/oh-it-1040.js";
import { PDFButton, PDFCheckBox, PDFDict, PDFDocument, PDFDropdown, PDFName, PDFTextField } from "pdf-lib";

export const ohio2025BundleHash = '4e6432e23df3bf181a8e9d7ee5d5bb7e2e96a6a21dd65fa39c625fb8a7e2f57c';
export const ohio1040Fields: Record<string, string> = {
  '1':'L1','2a':'L2A','2b':'L2B','3':'L3','4':'L4','5':'L5','6':'L6','7':'L7',
  '8a':'L8A','8b':'L8B','8c':'L8C','9':'L9','10':'L10','11':'L11','12':'L12','13':'L13',
  '14':'L14','15':'L15','16':'L16','17':'L17','19':'L19','20':'L20',
  '21':'L21','22':'L22','23':'L23','24':'L24','26':'L26',
};
/** IT 1040 page 2 uses the arithmetic totals even when no dollar is remitted or refunded. */
export function ohioIdentified1040Amounts(it: OhioIT1040Result): Record<string, string> {
  const overpaid = it.line19_netPayments.gt(it.line13_totalLiability);
  const skipped = overpaid ? ["20", "21", "22"] : ["23", "24", "26"];
  const values: Record<string, string> = {};
  for (const line of it.lines) {
    const field = ohio1040Fields[line.line];
    if (field && !skipped.includes(line.line) && !(["2a", "2b"].includes(line.line) && line.value.isZero())) {
      values[field] = line.value.toFixed(0);
    }
  }
  if (overpaid) {
    values.L26 = it.line23_overpayment.minus(it.line24_creditCarryforward).minus(it.line25_donations).toFixed(0);
  } else {
    values.L22 = it.line20_taxDue.plus(it.line21_latePaymentInterest).toFixed(0);
  }
  return values;
}

/** The admitted source families have no additions to MAGI beyond the income on IT 1040 line 5 after exemptions. */
export function ohio2025PrintedJointCreditPercent(result: OhioResidentReturnResult): string {
  const constants = OH_SCHEDULE_OF_CREDITS_CONSTANTS[2025];
  const rate = constants?.jointFilingCreditTiers.find(tier => tier.maxMagiLessExemptions === null
    || result.it1040.line5_ohioTaxableIncome.lte(tier.maxMagiLessExemptions))?.rate;
  const credit = result.scheduleOfCredits;
  if (!rate || !constants || !credit.line12_jointFilingCredit.eq(min(roundDollar(credit.line11_taxLessFirstBatch.times(rate)), constants.jointFilingCreditMax))) {
    throw new Error("The joint filing credit rate must reproduce Ohio Schedule of Credits line 12.");
  }
  return rate.times(100).toFixed(0);
}

export async function openOhioPaperTemplate(bytes: Uint8Array, expectedPages: number) {
  const doc = await PDFDocument.load(bytes);
  if (doc.getPageCount() !== expectedPages) throw new Error('Ohio official review page inventory changed.');
  const form = doc.getForm();
  for (const field of form.getFields()) {
    if(field instanceof PDFButton||field instanceof PDFDropdown){
      // These are authoring buttons and out-of-cohort payment/business selectors,
      // never source facts for the selected ordinary SectionI review pages.
      for(const widget of field.acroField.getWidgets()){
        const ref=doc.context.getObjectRef(widget.dict);if(!ref)throw new Error('Ohio control widget reference missing.');
        for(const page of doc.getPages())page.node.removeAnnot(ref);
      }
      form.acroForm.removeField(field.acroField);continue;
    }
    field.acroField.dict.delete(PDFName.of('AA'));
    field.acroField.dict.delete(PDFName.of('DV'));
    if (field instanceof PDFTextField) field.setText('');
    else if (field instanceof PDFCheckBox) field.uncheck();
    else throw new Error('Unexpected Ohio official review field type.');
    for (const widget of field.acroField.getWidgets()) {
      widget.dict.delete(PDFName.of('A')); widget.dict.delete(PDFName.of('AA'));
    }
  }
  doc.catalog.delete(PDFName.of('OpenAction'));doc.catalog.delete(PDFName.of('AA'));
  return doc;
}
export function selectOhioStatus(doc: PDFDocument, name: string, value: string) {
  const field = doc.getForm().getField(name);
  field.acroField.dict.set(PDFName.of('V'),PDFName.of(value));
  let selected = 0;
  for (const widget of field.acroField.getWidgets()) {
    const normal = widget.getAppearances()?.normal;
    if (!(normal instanceof PDFDict)) throw new Error('Ohio grouped status appearance missing.');
    // The official spouse residency group supplies the mark for each option but omits its empty appearance.
    // Reuse the matching primary group's blank so flattening preserves the printed Ohio mark.
    if (name === 'CHK_SP_RES' && !normal.has(PDFName.of('Off'))) {
      const primary = doc.getForm().getField('CHK_PRIM_RES').acroField.getWidgets()[0]?.getAppearances()?.normal;
      const off = primary instanceof PDFDict && primary.get(PDFName.of('Off'));
      if (!off) throw new Error('Ohio residency blank appearance missing.');
      normal.set(PDFName.of('Off'), off);
    }
    const on = normal.has(PDFName.of(value));
    if(on){
      // pdf-lib flattens from the raw rectangle origin; the exact Single widget
      // reverses its y endpoints. Preserve the same printed bounds and AP.
      const rect=widget.getRectangle();
      if(rect.width<0||rect.height<0)widget.setRectangle({x:Math.min(rect.x,rect.x+rect.width),y:Math.min(rect.y,rect.y+rect.height),width:Math.abs(rect.width),height:Math.abs(rect.height)});
    }
    widget.setAppearanceState(PDFName.of(on ? value : 'Off'));if(on)selected++;
  }
  if(selected!==1)throw new Error('Ohio grouped status source inventory changed.');
}
export async function flattenOhioTemplate(doc: PDFDocument, sourceHasOrphan: boolean) {
  const form=doc.getForm(),pages=new Set(doc.getPages().map(p=>p.ref.toString()));let orphans=0;
  // The exact-hash bundle retains 103 text/check widgets on three non-page templates.
  // None can appear on the selected review pages; clear and remove them before flattening.
  for(const field of form.getFields()) {
    const widgets=field.acroField.getWidgets();
    for(let index=widgets.length-1;index>=0;index--){
      const widget=widgets[index];if(!widget)throw new Error('Missing Ohio widget.');
      const page=widget.P();
      if(page&&!pages.has(page.toString())){
        if(!sourceHasOrphan||!['2436 0 R','2365 0 R','2344 0 R'].includes(page.toString())||
          doc.context.lookup(page,PDFDict).get(PDFName.of('Type'))?.toString()!=='/Template')throw new Error('Unexpected unrendered Ohio source widget.');
        field.acroField.removeWidget(index);orphans++;
      }
    }
  }
  if(orphans!==(sourceHasOrphan?103:0))throw new Error('Ohio source orphan inventory changed.');
  form.flatten({updateFieldAppearances:false});
  doc.catalog.delete(PDFName.of('AcroForm'));doc.catalog.delete(PDFName.of('Names'));
  for(const page of doc.getPages()){page.node.delete(PDFName.of('Annots'));page.node.delete(PDFName.of('AA'));}
}
