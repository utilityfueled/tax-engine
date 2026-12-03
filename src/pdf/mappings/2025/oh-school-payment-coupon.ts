import {
  beginText, endText, PDFDict, PDFHexString, PDFName, setFontAndSize, setFillingGrayscaleColor, setTextMatrix,
  showText, type PDFDocument,
} from "pdf-lib";
import type { OhioW2PaperDetails } from "../../ordinary-w2-paper-oh1040.js";

// The published 2025 OUPC alternates weights 1 and 2 from the left and sums decimal digits.
function checkDigit(digits: string) {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    const weighted = Number(digits[i]) * (i % 2 + 1);
    sum += weighted > 9 ? weighted - 9 : weighted;
  }
  return String((10 - sum % 10) % 10);
}

/** Native page-five return coupon, reconciled to its published field calculations and OCR-A font. */
export function fillOhioSchoolPaymentCoupon(doc: PDFDocument, paper: OhioW2PaperDetails, district: string,
  dollarsAndCents: string, asOf: string, write: (name: string, value: string) => void) {
  const ssn = paper.ssn.replaceAll("-", "");
  const surname = paper.lastName.trim().toUpperCase();
  if (surname.length < 2) throw new Error("Verify the surname on the Ohio school payment coupon.");
  const printDate = asOf.slice(5, 7) + " " + asOf.slice(8, 10) + " " + asOf.slice(2, 4);
  const primary: Record<string, string> = {
    UPC_FName: paper.firstName.trim().toUpperCase(), "40P_MI": paper.middleInitial.trim().toUpperCase(),
    UPC_LName: surname, UPC_address1: [paper.street, paper.apartment].map(s => s.trim()).filter(Boolean).join(" ").toUpperCase(),
    UPC_CityStateZip: paper.city.trim().toUpperCase() + ", " + paper.state.toUpperCase() + " " + paper.zip,
    UPC_SDN: district, UPC_Identifier: ssn, UPC_Payment: dollarsAndCents, UPC_1st3LName: surname.slice(0, 3),
    today: printDate,
  };
  for (const [field, value] of Object.entries(primary)) write(field, value);

  const form = doc.getForm();
  const resources = form.acroForm.dict.lookup(PDFName.of("DR"), PDFDict).lookup(PDFName.of("Font"), PDFDict);
  const fontName = PDFName.of("OCRAStd"), font = resources.get(fontName);
  if (!font || resources.lookup(fontName, PDFDict).get(PDFName.of("BaseFont")) !== fontName)
    throw new Error("The official Ohio coupon OCR font is missing.");
  const period = "1225", reason = "54", prefix = "00000";
  const scan: Record<string, string> = {
    Scan4: "7", checkdigit1: checkDigit(prefix + ssn + period), checkdigit2: checkDigit(reason), checkdigitSD: checkDigit(district),
  };
  for (const [group, digits] of [["sdnum", "441"], ["Scan_Reason", reason], ["sd", district], ["fc", "222"],
    ["ScanDate", period], ["ScanPH", prefix], ["ScanID", "018"], ["ScanSSN", ssn]] as const)
    for (let i = 0; i < digits.length; i++) scan[group + (i + 1)] = digits.charAt(i);

  for (const [name, digit] of Object.entries(scan)) {
    const field = form.getTextField(name), widgets = field.acroField.getWidgets(), widget = widgets[0];
    if (widgets.length !== 1 || !widget || widget.P() !== doc.getPage(4).ref ||
      !field.acroField.getDefaultAppearance()?.includes("/OCRAStd 11 Tf") || !/^\d$/u.test(digit))
      throw new Error("The official Ohio coupon scanline changed.");
    const { width, height } = widget.getRectangle();
    field.setText(digit);
    // Retain the embedded OCR-A glyph at its native size in the official digit cell.
    const appearance = doc.context.formXObject([
      beginText(), setFillingGrayscaleColor(0), setFontAndSize(fontName, 11), setTextMatrix(1, 0, 0, 1, 2, 2),
      showText(PDFHexString.of(digit.charCodeAt(0).toString(16))), endText(),
    ], { BBox: [0, 0, width, height], Resources: { Font: { OCRAStd: font } } });
    widget.setNormalAppearance(doc.context.register(appearance));
    form.markFieldAsClean(field.ref);
  }
}
