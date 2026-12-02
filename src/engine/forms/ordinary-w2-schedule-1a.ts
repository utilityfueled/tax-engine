import { z } from "zod";
import { getConstants } from "@/models/constants.js";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed.js";
import type { TaxYearInputSchema } from "@/models/inputs.js";
import { d, roundDollar } from "@/utils/decimal.js";
import { calculateScheduleC } from "../schedules/schedule-c.js";
import { calculateSchedule1AReturn } from "./schedule-1-a-return.js";
import { calculateUnreportedTipPayroll } from "./unreported-tip-payroll.js";

const noExclusion = z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/u).refine(amount => d(amount).isZero());

export const ordinarySchedule1AFields = {
  sourceTaxYear: z.union([z.literal(2025), z.literal(2026)]),
  sourceFactsConfirmed: z.literal(true),
  allSourcesIncluded: z.literal(true),
  sourceReference: z.string().trim().min(1),
  primarySsnEligible: z.literal(true),
  spouseSsnEligible: z.never().optional(),
  employeeTips: z.tuple([]),
  businessTips: z.tuple([]),
  vehicleLoans: z.tuple([]),
  excludedPuertoRicoIncome: noExclusion,
  form4563Exclusion: noExclusion,
};

export function calculateWageSchedule1A(canonical: z.output<typeof TaxYearInputSchema>, additionalTaxableIncome = d(0)) {
  return calculateSchedule1AReturn({
    input: canonical, agi: roundDollar(d(canonical.w2s[0].wages)).plus(additionalTaxableIncome), foreignExcludedIncome: d(0),
    tipPayroll: calculateUnreportedTipPayroll(canonical, canonical.taxpayer.taxYear === 2025 ? getConstants(2025) : FEDERAL_2026_CONSTANTS),
    scheduleC: calculateScheduleC(canonical, canonical.scheduleC),
    businessSources: [], adjustedBusinessSources: [], businessDeductionsVerified: true,
  });
}
