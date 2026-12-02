/**
 * PA-40 A 2025 page 1: Schedule A is submitted only when Lines 2-15 carry an amount (never for a nonresident).
 * Pure so the client-reachable private paper builder does not import the review renderer's fs code.
 */
import type { PAScheduleAResult } from "@/engine/state/pa-schedule-a.js";

export function shouldIncludePAScheduleAReferenceSummary(
  result: PAScheduleAResult,
  residencyStatus?: "resident" | "part_year" | "nonresident",
) {
  if (residencyStatus === "nonresident") return false;
  return [
      result.line2,
      result.line3,
      result.line5,
      result.line6,
      result.line7,
      result.line8,
      result.line11,
      result.line12,
      result.line13,
      result.line14,
      result.line15,
    ].some((line) => !line.isZero());
}
