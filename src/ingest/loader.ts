/**
 * Load and validate tax input data from JSON files or objects.
 */

import { readFileSync, existsSync, statSync } from "fs";
import { join } from "path";
import { StandardDeductionFactsSchema, TaxYearInputSchema, type TaxYearInput } from "@/models/inputs.js";

const CliInputSchema = TaxYearInputSchema.safeExtend({
  standardDeductionFacts: StandardDeductionFactsSchema.strict().optional(),
});

/**
 * Load tax data from a directory of JSON files.
 * Expects taxpayer.json and optional source files, including
 * mortgage-interest-worksheet.json for the documented home debt worksheet.
 */
export function loadFromDirectory(dirPath: string): TaxYearInput {
  const readJson = (filename: string): unknown => {
    const filePath = join(dirPath, filename);
    if (!existsSync(filePath)) return undefined;
    return JSON.parse(readFileSync(filePath, "utf-8"));
  };

  const taxpayer = readJson("taxpayer.json");
  if (!taxpayer) {
    throw new Error(`taxpayer.json not found in ${dirPath}`);
  }

  const standardDeductionFacts = readJson("standard-deduction-facts.json");
  const mortgageInterestWorksheet = readJson("mortgage-interest-worksheet.json");
  const raw = {
    taxpayer,
    ...(standardDeductionFacts === undefined ? {} : { standardDeductionFacts }),
    w2s: readJson("w2s.json"),
    form1099Int: readJson("1099-int.json"),
    form1099Div: readJson("1099-div.json"),
    form1099G: readJson("1099-g.json"),
    form1099B: readJson("1099-b.json"),
    form1099Nec: readJson("1099-nec.json"),
    form1099Misc: readJson("1099-misc.json"),
    form1099R: readJson("1099-r.json"),
    form1099SA: readJson("1099-sa.json"),
    formSSA1099: readJson("ssa-1099.json"),
    formRRB1099: readJson("rrb-1099.json"),
    socialSecurityLumpSumElection: readJson("social-security-lump-sum-election.json"),
    form8606: readJson("8606.json"),
    form8606ByOwner: readJson("8606-by-owner.json"),
    form8889: readJson("8889.json"),
    form8889ByOwner: readJson("8889-by-owner.json"),
    scheduleK1: readJson("k1s.json"),
    form1098: readJson("1098.json"),
    ...(mortgageInterestWorksheet === undefined ? {} : { mortgageInterestWorksheet }),
    form1095A: readJson("1095-a.json"),
    scheduleA: readJson("schedule-a.json"),
    taxableRefundWorksheet: readJson("taxable-refund-worksheet.json"),
    taxableStateRefundRecoveries: readJson("taxable-state-refund-recoveries.json"),
    donations: readJson("donations.json"),
    priorYear: readJson("prior-year.json"),
    adjustments: readJson("adjustments.json"),
  };

  return CliInputSchema.parse(raw);
}

/** Read a complete return JSON file or the historical per-form directory. */
export function loadCalculationInput(inputPath: string): TaxYearInput {
  const stat = statSync(inputPath);
  if (stat.isDirectory()) return loadFromDirectory(inputPath);
  if (!stat.isFile()) throw new Error("Expected a return JSON file or an input directory.");
  const raw: unknown = JSON.parse(readFileSync(inputPath, "utf8"));
  return CliInputSchema.strict().parse(raw);
}

/**
 * Validate and parse tax input from a raw object.
 */
export function parseInput(raw: unknown): TaxYearInput {
  return TaxYearInputSchema.parse(raw);
}
