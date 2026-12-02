import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { prepareOrdinaryQualifiedDividendPaperPacket } from "@/pdf/ordinary-w2-paper-1040";
import { ordinaryFundDistribution } from "../fixtures/ordinary-fund-distribution";
import { printed1040Amount, printedRows } from "./printed-page-text";

// Inspect the inside of each printed box at 3x scale, excluding its outline.
async function line7bMarks(bytes: Uint8Array) {
  const requireWeb = createRequire(new URL("../../apps/web/package.json", import.meta.url));
  const entry = pathToFileURL(requireWeb.resolve("pdfjs-dist/legacy/build/pdf.mjs")).href;
  const { getDocument } = await import(/* @vite-ignore */ entry);
  const task = getDocument({ data: Uint8Array.from(bytes), useWorkerFetch: false });
  try {
    const document = await task.promise;
    const page = await document.getPage(1);
    const viewport = page.getViewport({ scale: 3 });
    const surface = document.canvasFactory.create(viewport.width, viewport.height);
    try {
      await page.render({ canvas: surface.canvas, viewport }).promise;
      return [154.5, 262.5].map(left => {
        const [x, y] = viewport.convertToViewportPoint(left, 86.1);
        const pixels: Uint8ClampedArray = surface.context.getImageData(Math.ceil(x), Math.ceil(y), 15, 15).data;
        return pixels.some((channel, i) => i % 4 === 0 && channel < 100 && pixels[i + 1] < 100 && pixels[i + 2] < 100);
      });
    } finally {
      document.canvasFactory.destroy(surface);
    }
  } finally {
    await task.destroy();
  }
}

for (const year of [2025, 2026] as const) {
  describe(`Form 1040 for a domestic fund distribution in ${year}`, () => {
    it("marks the verified exception when the reported distribution rounds to zero", async () => {
      const template = await readFile(new URL(`../../forms/blank/${year}/f1040.pdf`, import.meta.url));
      const packet = await prepareOrdinaryQualifiedDividendPaperPacket({
        ...ordinaryFundDistribution(year, { gain: "0.49" }), template, observedThrough: "2026-12-02",
      });
      const [income] = await printedRows(packet.form1040, [1]);
      expect(printed1040Amount(income, "7a")).toBe("0");
      expect(await line7bMarks(packet.form1040)).toEqual([true, false]);
      expect(packet.dividendWorksheet).toBeUndefined();
    });

    it("prints the domestic fund distribution and retains its preferential tax worksheet", async () => {
      const template = await readFile(new URL(`../../forms/blank/${year}/f1040.pdf`, import.meta.url));
      const packet = await prepareOrdinaryQualifiedDividendPaperPacket({
        ...ordinaryFundDistribution(year, { gain: "35000.50" }), template, observedThrough: "2026-12-02",
      });
      const [income, tax] = await printedRows(packet.form1040, [1, 2]);
      const expectedTax = year === 2025 ? "2960" : "2691";
      expect(printed1040Amount(income, "7a")).toBe("35001");
      expect(printed1040Amount(income, "11a")).toBe("70001");
      expect(printed1040Amount(tax, "16")).toBe(expectedTax);
      expect(printed1040Amount(tax, "25d")).toBe("2000");
      expect(printed1040Amount(tax, "37")).toBe(year === 2025 ? "960" : "691");
      expect(packet.scheduleB).toBeUndefined();
      expect(await line7bMarks(template)).toEqual([false, false]);
      expect(await line7bMarks(packet.form1040)).toEqual([true, false]);
      if (!packet.dividendWorksheet) throw new Error("Missing retained capital gain worksheet");
      const [worksheet] = await printedRows(packet.dividendWorksheet, [1]);
      for (const [line, value] of [["2", "0"], ["3", "35001"], ["25", expectedTax]]) {
        const label = worksheet.find(item => item.str === line && item.transform[4] === 40);
        expect(label).toBeDefined();
        expect(worksheet.some(item => item.str === value && item.transform[4] > 500 &&
          item.transform[5] === label?.transform[5])).toBe(true);
      }
    });
  });
}
