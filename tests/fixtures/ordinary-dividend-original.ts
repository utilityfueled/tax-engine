import { readFile } from "node:fs/promises";
import { PDFDocument, PDFName, StandardFonts } from "pdf-lib";

export async function originalDividendStatement(overrides: Record<string, string> = {}) {
  const template = await PDFDocument.load(await readFile(new URL("../../sample-documents/downloads/irs-1099-div-2024.pdf", import.meta.url)));
  const doc = await PDFDocument.create();
  const [page] = await doc.copyPages(template, [3]);
  page.node.delete(PDFName.of("Annots"));
  doc.addPage(page);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const cells: [string, string, number, number][] = [
    ["year", "2026", 423, 688],
    ["payer", "Domestic Corporation", 55, 702],
    ["ein", "12-3456789", 55, 628],
    ["ssn", "XXX-XX-3333", 176, 628],
    ["name", "Jordan A Example", 55, 587],
    ["account", "2187", 54, 444],
    ["1a", "1000.00", 307, 725],
    ["1b", "600.00", 307, 690],
    ["4", "120.50", 407, 593],
    ["5", "", 307, 569],
    ["corrected", "", 246, 759],
    ["fatca", "", 264, 474],
  ];
  for (const [key, defaultValue, x, y] of cells) {
    const text = overrides[key] ?? defaultValue;
    if (text) page.drawText(text, { x, y, font, size: 8 });
  }
  return new File([Uint8Array.from(await doc.save())], "1099-DIV.pdf", { type: "application/pdf" });
}
