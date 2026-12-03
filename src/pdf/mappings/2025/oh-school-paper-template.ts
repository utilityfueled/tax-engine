import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { PDFDocument, PDFName, PDFDict, PDFTextField, PDFCheckBox, PDFButton, PDFDropdown, ParseSpeeds } from 'pdf-lib';

const sourceHash = '4b065c66f85d9f732e52bc45c78f5ba2d9439c10a9ee1da5dbb95a35bea38a5e';
const templateCounts: Record<string, number> = { '1380 0 R': 53, '1462 0 R': 53, '1296 0 R': 16 };
export async function openOhioSchoolPaperTemplate(bytes: Uint8Array, includePaymentCoupon = false) {
  if (bytesToHex(sha256(bytes)) !== sourceHash) throw new Error('Ohio school official source revision changed.');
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
  const couponPage = includePaymentCoupon ? doc.getPage(4).ref : undefined;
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
    // The paper-check coupon uses the Department's published blank, including its
    // printed tax year and vendor marks. Leave the taxpayer-entry boxes for black ink.
    const printedCouponField = couponPage && field.acroField.getWidgets().every(widget =>
      widget.P() === couponPage && (widget.getFlags() & 7) === 4);
    if (field instanceof PDFTextField) {
      if (!printedCouponField) field.setText('');
    }
    else if (field instanceof PDFCheckBox) field.uncheck();
    else throw new Error('Unexpected Ohio school source field type.');
    for (const widget of field.acroField.getWidgets()) {
      widget.dict.delete(PDFName.of('A')); widget.dict.delete(PDFName.of('AA'));
    }
  }
  doc.catalog.delete(PDFName.of('OpenAction')); doc.catalog.delete(PDFName.of('AA')); doc.catalog.delete(PDFName.of('Names'));
  return doc;
}
