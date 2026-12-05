import { readFile } from "node:fs/promises";
import { PDFDocument, PDFName, PDFNumber, StandardFonts } from "pdf-lib";

// Only page 4 of the IRS 2026 archive, copied with pdf-lib and Annots removed.
// https://www.irs.gov/pub/irs-prior/f1099b--2026.pdf
// Full archive SHA-256: 31fb17392add548510bc618d64bb525bb36fb35babb59048d9427d13276cc64e
// Extracted blank SHA-256: 3a0661b5e79013e42cd8d6d1681e560cb2f28cdd7cc58ff6c87d5d0ab1740a72
export const coveredStockOriginalBlank = new URL("./2026-1099-b-recipient-blank.pdf", import.meta.url);
const cells: Record<string, [string, number, number]> = {
  broker: ["Independent Example Brokerage", 54, 733],
  brokerTin: ["12-3456789", 54, 629],
  recipient: ["Jordan A Example", 54, 599],
  recipientTin: ["XXX-XX-3333", 177, 629],
  brokerCountry: ["", 176, 653],
  account: ["65178", 54, 498],
  form8949Code: ["D", 298, 725],
  description: ["100 sh Example Common", 298, 693],
  acquired: ["01/02/2023", 298, 665],
  sold: ["06/15/2026", 399, 665],
  proceeds: ["58,500.00", 312, 641],
  basis: ["18500.00", 413, 641],
  marketDiscount: ["0.00", 312, 617],
  washSale: ["0.00", 413, 617],
  short: ["", 383.6, 603.35],
  long: ["X", 383.6, 591.35],
  ordinary: ["", 383.6, 579.35],
  collectibles: ["", 484.4, 591.35],
  qof: ["", 484.4, 579.35],
  federalWithheld: ["0.00", 312, 557],
  noncovered: ["", 479.2, 555.35],
  gross: ["X", 383.6, 531.35],
  net: ["", 383.6, 519.35],
  lossDisallowed: ["", 479.2, 519.35],
  basisReported: ["X", 378.4, 435.35],
  corrected: ["", 247, 759],
  fatca: ["", 277.6, 471.35],
  contracts: ["", 312, 491],
  barter: ["", 413, 437],
  state: ["", 54, 451],
  stateWithheld: ["", 225, 451],
};
const flags = new Set(["short", "long", "ordinary", "collectibles", "qof", "noncovered", "gross", "net",
  "lossDisallowed", "basisReported", "corrected", "fatca"]);

export async function coveredStockSaleOriginalFixture(overrides: Record<string, string> = {},
  layout?: "composite" | "editable" | "extra-text" | "repeated-lot" | "altered-unit") {
  const pdf = await PDFDocument.load(await readFile(coveredStockOriginalBlank));
  const page = pdf.getPage(0);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const [name, [value, x, y]] of Object.entries(cells)) {
    const text = overrides[name] ?? value;
    if (text) page.drawText(text, { x, y, font, size: flags.has(name) ? 5 : 8 });
  }
  if (layout === "composite") pdf.addPage().drawText("Form 1099-DIV", { x: 54, y: 720, font, size: 12 });
  if (layout === "editable") pdf.getForm().createTextField("extra-widget").addToPage(page, { x: 54, y: 600, width: 80, height: 15 });
  if (layout === "extra-text") page.drawText("Form 1099-INT", { x: 54, y: 320, font, size: 8 });
  if (layout === "repeated-lot") page.drawText("Second sale", { x: 400, y: 688, font, size: 8 });
  if (layout === "altered-unit") page.node.set(PDFName.of("UserUnit"), PDFNumber.of(2));
  return new File([Uint8Array.from(await pdf.save())], "1099-B-2026.pdf", { type: "application/pdf" });
}
