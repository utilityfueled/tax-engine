import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { PDFDocument } from "pdf-lib";
import { vi } from "vitest";

// Unfilled Copy B, page 4 of each official IRS Form 1099-R, with empty widgets
// removed to model the printed statement that a payer sends to its recipient.
export async function payerCopy(year: 2025 | 2026, ira: boolean, state?: { withholding: string; payer: string; distribution: string }) {
  const blank = await readFile(new URL(`./blank-${year}.pdf`, import.meta.url));
  const doc = await PDFDocument.load(blank);
  const page = doc.getPage(0);
  const draw = (text: string, x: number, y: number) => page.drawText(text, { x, y, size: 9 });
  draw("Example Retirement Plan", 54, 727);
  draw("12-3456789", 53, 617);
  draw("***-**-3333", 175, 617);
  draw("Jordan A Example", 54, 584);
  draw("Test-4490", 54, 437);
  draw("10,000.00", 310, 725);
  draw("10,000.00", 310, year === 2025 ? 689 : 695);
  draw("1,000.00", 410, year === 2025 ? 617 : 635);
  draw("7", 300, year === 2025 ? 533 : 557);
  if (ira) draw("X", year === 2025 ? 379 : 366, year === 2025 ? 531 : 558);
  if (state) {
    draw(state.withholding, 315, 485);
    draw(state.payer, 405, 485);
    draw(state.distribution, 515, 485);
  }
  return new File([Uint8Array.from(await doc.save())], `fictional-1099-r-${year}.pdf`, { type: "application/pdf" });
}

export function enablePdfCanvas() {
  const webRequire = createRequire(new URL("../../../apps/web/package.json", import.meta.url));
  const pdfRequire = createRequire(webRequire.resolve("pdfjs-dist/package.json"));
  const { createCanvas } = pdfRequire("@napi-rs/canvas");
  vi.stubGlobal("document", { createElement: (tag: string) => {
    if (tag !== "canvas") throw new Error("Expected the retirement statement raster canvas");
    return createCanvas(1, 1);
  } });
}
