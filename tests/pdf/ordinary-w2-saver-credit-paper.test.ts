/** Spec: spec/federal/ordinary-w2-saver-credit-paper.yaml. */
import { readFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { calculateForm8880 } from "@/engine/forms/form-8880.js";
import { renderOrdinaryW2SaverCreditAttachments } from "@/pdf/ordinary-w2-saver-credit-paper.js";
import { printedRows, type PrintedItem } from "./printed-page-text.js";

async function specimen(year: 2025 | 2026, agi = "35000", deferral = "1000", taxBeforeCredits = year === 2025 ? "2075" : "2023") {
  const form8880 = calculateForm8880({ filingStatus: "single", agi, taxYear: year, primaryDateOfBirth: "1990-01-02",
    primaryElectiveDeferrals: deferral, primaryIraContributions: "0", primaryAbleContributions: "0",
    primaryRecentDistributions: "0", primaryIsFullTimeStudent: false, primaryCanBeClaimedAsDependent: false,
    taxLiabilityBeforeCredit: taxBeforeCredits, priorNonrefundableCredits: "0" });
  return { year, taxBeforeCredits, form8880, name: "Casey T Example", ssn: "900701234",
    schedule3Template: await readFile(`forms/blank/${year}/f1040s3.pdf`), form8880Template: await readFile(`forms/blank/${year}/f8880.pdf`) };
}

function cell(page: PrintedItem[], x: number, y: number, right = 576, height = 12) {
  return page.filter(({ str, transform: [,,,, left, bottom] }) => str.trim() && left >= x && left < right && bottom >= y && bottom < y + height)
    .map(item => item.str).join("").replaceAll(/\s/gu, "");
}

describe("identified single W-2 Saver's Credit paper attachments", () => {
  it.each([2025, 2026] as const)("prints the actual annual filing cells and separates the retained credit-limit worksheet in %i", async year => {
    const input = await specimen(year);
    const result = await renderOrdinaryW2SaverCreditAttachments(input);
    for (const bytes of Object.values(result)) {
      const doc = await PDFDocument.load(bytes);
      expect(doc.getPageCount()).toBe(1);
      expect(doc.getForm().getFields()).toHaveLength(0);
    }
    const [[schedule], [form], [worksheet]] = await Promise.all([result.schedule3, result.form8880, result.creditLimitWorksheet].map(b => printedRows(b, [1])));
    for (const page of [schedule, form]) {
      expect(cell(page, 36, 684, 445, 14)).toBe("CaseyTExample");
      expect(cell(page, 447, 684, 576, 14)).toBe("900701234");
      expect(page.some(item => /review only|not for filing/i.test(item.str))).toBe(false);
    }
    expect(cell(schedule, 504, 624)).toBe("100"); // Schedule 3 line 4
    expect(cell(schedule, 504, 372)).toBe("100"); // Schedule 3 line 8
    for (const [y, amount] of [[588,"0"],[564,"1000"],[552,"1000"],[516,"0"],[504,"1000"],[492,"1000"]] as const) {
      expect(cell(form, 432, y, 503)).toBe(amount);
      expect(cell(form, 504, y)).toBe("");
    }
    for (const [x,y,amount] of [[504,480,"1000"],[410,468,"35000"],[554,360,"1"],[504,252,"100"],
      [504,240,input.taxBeforeCredits],[504,216,"100"]] as const) expect(cell(form, x, y)).toBe(amount);
    for (const [y,amount] of [[139,input.taxBeforeCredits],[113,"0"],[77,input.taxBeforeCredits]] as const) {
      expect(cell(worksheet, 518, y)).toBe(amount);
    }
    expect(form.some(i => /Credit Limit Worksheet/i.test(i.str) && i.transform[5] < 200)).toBe(false);
    expect(worksheet.some(i => /Credit Limit Worksheet/i.test(i.str))).toBe(true);
  });

  it("prints both the contribution cap and the lower tax liability when they bind", async () => {
    const input = await specimen(2025, "20000", "2200", "40");
    const result = await renderOrdinaryW2SaverCreditAttachments(input);
    const [form] = await printedRows(result.form8880, [1]);
    expect(cell(form, 432, 564, 503)).toBe("2200");
    expect(cell(form, 432, 492, 503)).toBe("2000");
    expect(cell(form, 554, 360)).toBe("5");
    expect(cell(form, 504, 252)).toBe("1000");
    expect(cell(form, 504, 216)).toBe("40");
    const [schedule] = await printedRows(result.schedule3, [1]);
    expect(cell(schedule, 504, 372)).toBe("40");
  });

  it("rejects a wrong annual blank, invalid identity, or a credit-limit worksheet that disagrees with Form 1040", async () => {
    const input = await specimen(2025);
    for (const change of [{year: 2026 as const}, {ssn: "123"}, {taxBeforeCredits: "199"}, {name: " "}]) {
      await expect(renderOrdinaryW2SaverCreditAttachments({...input,...change})).rejects.toThrow();
    }
  });
});
