import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { ordinary1040MonetaryPages, ordinary1040WidgetName } from "../../src/pdf/ordinary-1040-monetary-fields.js";
import { printedRows, type PrintedItem } from "./printed-page-text.js";

// Independent inventory of supported printed amounts. Widget names come only from the renderer.
const pageOne = "1a 1z 2b 3a 3b 4b 5b 6a 6b 7a 8 9 10 11a";
const pageTwo = {
  2025: "11b 12e 13a 13b 14 15 16 17 18 19 20 21 22 23 24 25a 25b 25d 27a 28 29 31 32 33 34 35a 36 37",
  2026: "11b 12e 12f 13a 13b 14 15 16 18 19 20 21 22 23 24a 24c 25a 25b 25d 27a 28 29 32a 32b 32c 33 34 35a 36 37",
};
const hashes = {
  2025: "3d31c226df0d189ced80e039d01cf0f8820c1019681a0f0ca6264de277b7e982",
  2026: "b9c7d6f6027374fdd5dc4688bd9c8b1098084fabe719910aa2607c8e897ee2ef",
};

function adjacentLine(items: PrintedItem[], rect: { x: number; y: number; height: number }): string {
  // The printed line number ends just left of its amount box, on the same row.
  // The one-point tolerance accounts for the printed baseline at a box edge.
  const neighbors = items.flatMap(item => {
    const label = item.str.trim();
    if (!/^\d+[a-z]?$/.test(label) || item.transform[5] < rect.y - 1 || item.transform[5] > rect.y + rect.height + 1) return [];
    if (!("width" in item) || typeof item.width !== "number") throw new Error("PDF text run is missing its width");
    const gap = rect.x - (item.transform[4] + item.width);
    return gap >= 0 && gap <= 31 ? [{ label, gap }] : [];
  }).sort((left, right) => left.gap - right.gap);
  if (!neighbors.length || neighbors[0].gap === neighbors[1]?.gap) throw new Error("Missing or ambiguous printed line beside widget");
  return neighbors[0].label;
}

for (const year of [2025, 2026] as const) {
  describe(`official ${year} Form 1040`, () => {
    it("matches every supported amount to its adjacent printed line", async () => {
      const bytes = await readFile(new URL(`../../forms/blank/${year}/f1040.pdf`, import.meta.url));
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(hashes[year]);
      const doc = await PDFDocument.load(bytes);
      const rows = await printedRows(bytes, [1, 2]);
      for (const [page, fields] of ordinary1040MonetaryPages(year)) {
        expect(Object.keys(fields).sort()).toEqual((page === 1 ? pageOne : pageTwo[year]).split(" ").sort());
        const check = (line: string, stem: string) => {
          const fieldName = ordinary1040WidgetName(page, stem);
          const widgets = doc.getForm().getTextField(fieldName).acroField.getWidgets();
          expect(widgets, fieldName).toHaveLength(1);
          const [widget] = widgets;
          expect(widget.P(), fieldName).toEqual(doc.getPage(page - 1).ref);
          const beside = adjacentLine(rows[page - 1], widget.getRectangle());
          if (beside !== line) throw new Error(`Expected line ${line}, but ${fieldName} is beside printed line ${beside}`);
        };
        for (const [line, stem] of Object.entries(fields)) check(line, stem);
        if (year === 2026 && page === 2) {
          expect(() => check("13a", fields["13b"])).toThrow(/beside printed line 13b/);
          expect(() => check("13b", fields["14"])).toThrow(/beside printed line 14/);
        }
      }
    });
  });
}
