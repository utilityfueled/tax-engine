import { StandardFonts, type PDFDocument } from "pdf-lib";

/** Refuse to truncate a taxpayer identity or amount on an official printed form. */
export async function officialPaperTextWriter(doc: PDFDocument) {
  const form = doc.getForm();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  return function write(name: string, value: string, minimumFontSize = 7) {
    const field = form.getTextField(name);
    const widget = field.acroField.getWidgets()[0];
    if (!widget) throw new Error("Missing official form field.");
    const maxLength = field.getMaxLength();
    const { width } = widget.getRectangle();
    if ((maxLength !== undefined && value.length > maxLength) || font.widthOfTextAtSize(value, minimumFontSize) > width - 3) {
      throw new Error("The complete value will not fit in the official field.");
    }
    field.setText(value);
    field.setFontSize(font.widthOfTextAtSize(value, 9) <= width - 3 ? 9 : minimumFontSize);
  };
}
