/** Physical controls for spec/federal/ordinary-head-household-refundable-child.yaml. */
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { calculateForm8812 } from "@/engine/forms/form-8812.js";
import { getConstants } from "@/models/constants.js";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed.js";
import { renderOrdinaryFamilySchedule8812 } from "@/pdf/ordinary-family-schedule-8812.js";
import { renderOrdinaryFamilyScheduleEic } from "@/pdf/ordinary-family-schedule-eic.js";
import { d } from "@/utils/decimal.js";
import { printedRows } from "./printed-page-text.js";

describe.each([2025, 2026] as const)("one-child refundable schedules %i", year => {
  it("prints the distinct taxpayer and child, residence months and additional credit in the annual filing cells", async () => {
    const name = "Jordan Example";
    const ssn = "123456789";
    const child = { firstName: "Avery", lastName: "Example", dateOfBirth: "2017-04-07", relationship: "Daughter", ssn: "345678910" };
    const constants = year === 2025 ? getConstants(2025) : FEDERAL_2026_CONSTANTS;
    const calculated = calculateForm8812({ taxYear: year, qualifyingChildren: 1, otherDependents: 0,
      agi: d(30000), adjustedGrossIncome: d(30000), puertoRicoExcludedIncome: d(0), foreignExcludedIncome: d(0), form4563ExcludedIncome: d(0),
      earnedIncome: d(30000), filingStatus: "head_of_household", taxLiability: d(year === 2025 ? 638 : 588) }, constants);
    const annual = (form: string) => readFile(new URL(`../../forms/blank/${year}/${form}.pdf`, import.meta.url));
    const [childInfo, credits] = await Promise.all([
      renderOrdinaryFamilyScheduleEic(await annual("f1040sei"), year, name, ssn, child, 9),
      renderOrdinaryFamilySchedule8812(await annual("f1040s8"), year, name, ssn, calculated, true),
    ]);
    const [[eic], [partI, partII]] = await Promise.all([printedRows(childInfo, [1]), printedRows(credits, [1, 2])]);
    function cell(rows: typeof eic, x: number, y: number, width: number) {
      return rows.filter(({ transform: [,,,, px, py] }) => px >= x && px < x + width && py >= y && py < y + 12)
        .map(row => row.str).join("").replaceAll(/\s/gu, "");
    }
    expect(cell(eic, 36, 684, 430)).toBe("JordanExample");
    expect(cell(eic, 469, 684, 107)).toBe(ssn);
    expect(cell(eic, 210, 468, 120)).toBe("AveryExample");
    expect(cell(eic, 210, 348, 120)).toBe(child.ssn);
    expect(cell(eic, 244, 330, 81)).toBe("2017");
    expect(cell(eic, 210, 150, 120)).toBe("Daughter");
    expect(cell(eic, 230, 66, 36)).toBe("9");
    expect(cell(partI, 504, 336, 72)).toBe(year === 2025 ? "638" : "588");
    const additional = year === 2025 ? "1562" : "1612";
    expect(cell(partII, 504, 696, 72)).toBe(additional);
    expect(cell(partII, 504, 672, 72)).toBe("1700");
    expect(cell(partII, 410, 636, 72)).toBe("30000");
    expect(cell(partII, 410, 588, 72)).toBe("27500");
    expect(cell(partII, 504, 576, 72)).toBe("4125");
    expect(cell(partII, 504, 312, 72)).toBe(additional);
    await expect(renderOrdinaryFamilyScheduleEic(await annual("f1040s8"), year, name, ssn, child, 9)).rejects.toThrow(/original annual/);
  });
});
