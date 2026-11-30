/** Actual original-bound W-2 state/local drafts. Missing is never a verified zero. */
import { z } from "zod";
const answer = z.boolean().nullable();
const year = z.number().int().nullable();
const position = z.number().int().nullable();
export const W2StateLocalSourcesSchema = z.object({
  sourceTaxYear: year, sourceReference: z.string(), sourceFactsConfirmed: answer,
  owner: z.object({ accountHolder: z.enum(["", "primary", "spouse"]), originalTaxpayer: z.object({ firstName: z.string(), lastName: z.string(), ssn: z.string() }).strict().optional() }).strict(),
  originalW2: z.record(z.string(), z.unknown()).optional(),
  currentUncorrectedNonvoidOriginalConfirmed: answer, allOriginalBoxesKnownConfirmed: answer,
  singleOriginalWithoutContinuationConfirmed: answer, allOriginalPagesAndCopiesCheckedConfirmed: answer,
  stateReporting: z.enum(["", "none", "single", "multiple"]), localReporting: z.enum(["", "none", "single", "multiple"]),
  legacyScalarProjection: z.enum(["", "unused", "first_entered_rows"]),
  stateRows: z.array(z.object({ printedRow: position, sourceReference: z.string(), state: z.enum(["", "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL", "GA", "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY"]),
    employerStateIDStatus: z.enum(["", "reported", "blank_original"]), employerStateID: z.string(), wages: z.string(), withheld: z.string() }).strict()),
  localRows: z.array(z.object({ printedRow: position, sourceReference: z.string(), localityNameStatus: z.enum(["", "reported", "blank_original"]), localityName: z.string(), wages: z.string(), withheld: z.string() }).strict()),
}).strict();
export type W2StateLocalSources = z.infer<typeof W2StateLocalSourcesSchema>;

const stateOrDistrictCode = W2StateLocalSourcesSchema.shape.stateRows.element.shape.state.exclude([""]);
const usTerritoryCodes = new Set(["AS", "GU", "MP", "PR", "VI"]);

export function isUSStateOrTerritoryCode(code: string): boolean {
  return stateOrDistrictCode.safeParse(code).success || usTerritoryCodes.has(code);
}
/** Source identity only; supported state returns and tax eligibility are separate. */
export type W2SourceState = Exclude<W2StateLocalSources["stateRows"][number]["state"], "">;
