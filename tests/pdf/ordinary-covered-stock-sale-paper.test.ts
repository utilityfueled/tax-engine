import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { digestCoveredStockSaleSources } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { prepareCoveredStockSalePaperPacket } from "@/pdf/ordinary-w2-paper-1040";
import { ordinaryCoveredStockSale } from "../fixtures/ordinary-covered-stock-sale";
import { printed1040Amount, printedRows, type PrintedItem } from "./printed-page-text";

function cell(page: PrintedItem[], left: number, right: number, bottom: number) {
  return page.filter(item => item.transform[4] >= left && item.transform[4] < right &&
    item.transform[5] >= bottom && item.transform[5] < bottom + 12 && /^(?:\d+|\(\d+\))$/.test(item.str)).map(item => item.str);
}

it("prints the actual brokerage proceeds, basis and gain on the annual Schedule D", async () => {
  for (const year of [2025, 2026] as const) {
    const base = ordinaryCoveredStockSale(year);
    const args = { ...base, workpaper: { ...base.workpaper, canonicalInputSha256: digestCoveredStockSaleSources(base.sources) },
      template: await readFile(`forms/blank/${year}/f1040.pdf`), observedThrough: "2026-12-02" };
    const form = year === 2025 ? "f1040sd" : "f1040sd-draft";
    await expect(prepareCoveredStockSalePaperPacket({ ...args, scheduleDTemplate: args.template })).rejects.toThrow(/Schedule D/);
    const packet = await prepareCoveredStockSalePaperPacket({ ...args, scheduleDTemplate: await readFile(`forms/blank/${year}/${form}.pdf`) });
    const page = year === 2025 ? 1 : 2;
    const [front, back] = await printedRows(packet.scheduleD, [page, page + 1]);
    expect(front.map(item => item.str)).toContain("Jordan A Example");
    expect(front.map(item => item.str)).toContain("111223333");
    expect(cell(front, 288, 360, 216)).toEqual(["50000"]);
    expect(cell(front, 360, 432, 216)).toEqual(["10000"]);
    expect(cell(front, 504, 576, 216)).toEqual(["40000"]);
    expect(cell(front, 504, 576, 48)).toEqual(["40000"]);
    expect(cell(back, 489, 576, 696)).toEqual(["40000"]);
    if (year === 2026) {
      const [cover] = await printedRows(packet.scheduleD, [1]);
      expect(cover.map(item => item.str).join(" ")).toMatch(/DRAFT.{0,8}NOT FOR FILING/iu);
    }
    const [income, tax] = await printedRows(packet.form1040, [1, 2]);
    expect(printed1040Amount(income, "7a")).toBe("40000");
    expect(printed1040Amount(tax, "16")).toBe(year === 2025 ? "3710" : "3441");
    assert.ok(packet.dividendWorksheet);
    const [worksheet] = await printedRows(packet.dividendWorksheet, [1]);
    expect(worksheet.map(item => item.str)).toContain("40000");
  }
});

it.each([
  { proceeds: "10000.49", printedProceeds: "10000", gain: "0" },
  { proceeds: "10000.85", printedProceeds: "10001", gain: "1" },
])("carries the printed Schedule D difference for proceeds of $proceeds to Form 1040", async ({ proceeds, printedProceeds, gain }) => {
  const base = ordinaryCoveredStockSale(2025, "2000");
  const stockSale = { ...base.sources.stockSale, proceeds };
  const sources = { ...base.sources, stockSale };
  const packet = await prepareCoveredStockSalePaperPacket({ ...base, sources,
    workpaper: { ...base.workpaper, originalStockSale: stockSale, canonicalInputSha256: digestCoveredStockSaleSources(sources) },
    template: await readFile("forms/blank/2025/f1040.pdf"), scheduleDTemplate: await readFile("forms/blank/2025/f1040sd.pdf"),
    observedThrough: "2026-12-02" });
  const [income] = await printedRows(packet.form1040, [1]);
  const [front, back] = await printedRows(packet.scheduleD, [1, 2]);
  expect(cell(front, 288, 360, 216)).toEqual([printedProceeds]);
  expect(cell(front, 360, 432, 216)).toEqual(["10000"]);
  expect(cell(front, 504, 576, 216)).toEqual([gain]);
  expect(cell(front, 504, 576, 48)).toEqual([gain]);
  expect(cell(back, 489, 576, 696)).toEqual([gain]);
  expect(printed1040Amount(income, "7a")).toBe(gain);
  expect(Boolean(packet.dividendWorksheet)).toBe(gain === "1");
});

it.each([2025, 2026] as const)("prints the deductible loss in the signed fields of the %s return", async year => {
  const base = ordinaryCoveredStockSale(year, "2000");
  const stockSale = { ...base.sources.stockSale, proceeds: "9900.42" };
  const sources = { ...base.sources, stockSale };
  const schedule = year === 2025 ? "f1040sd" : "f1040sd-draft";
  const packet = await prepareCoveredStockSalePaperPacket({ ...base, sources,
    workpaper: { ...base.workpaper, originalStockSale: stockSale, deductibleLossConfirmed: true,
      canonicalInputSha256: digestCoveredStockSaleSources(sources) },
    template: await readFile(`forms/blank/${year}/f1040.pdf`), scheduleDTemplate: await readFile(`forms/blank/${year}/${schedule}.pdf`),
    observedThrough: "2026-12-02" });
  const page = year === 2025 ? 1 : 2;
  const [front, back] = await printedRows(packet.scheduleD, [page, page + 1]);
  expect(cell(front, 504, 576, 216)).toEqual(["(100)"]);
  expect(cell(front, 504, 576, 48)).toEqual(["(100)"]);
  expect(cell(back, 489, 576, 696)).toEqual(["(100)"]);
  const line21 = back.find(item => item.str.trim() === "21" && item.transform[4] > 450);
  expect(line21).toBeDefined();
  const around21 = back.filter(item => item.transform[4] >= 489 && Math.abs(item.transform[5] - line21!.transform[5]) < 7)
    .sort((a,b) => a.transform[4] - b.transform[4]).map(item => item.str.trim()).join("");
  expect(around21.replaceAll(" ", "")).toBe("(100)");
  const [income, tax] = await printedRows(packet.form1040, [1,2]);
  expect(printed1040Amount(income, "7a")).toBe("(100)");
  expect(printed1040Amount(tax, "16")).toBe(year === 2025 ? "2063" : "2011");
  expect(packet.dividendWorksheet).toBeUndefined();
});
