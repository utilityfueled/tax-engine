import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { OhioResidencyDetails } from "@/components/guided-interview/ohio-residency-details";
import { emptyOhioResidencyDraft, emptyOhioResidencyOwner } from "@/lib/guided-ohio-residency-facts";

it("asks the full-year resident for the actual source confirmations needed by the paper return", () => {
  const owner = emptyOhioResidencyOwner("primary");
  owner.status = "full_year_resident";
  const draft = { ...emptyOhioResidencyDraft, taxYear: "2025", schoolDistrictStatus: "no_ohio_taxing_district_residency" as const, owners: [owner] };
  const html = renderToStaticMarkup(<OhioResidencyDetails filingStatus="single" data={draft} onChange={() => {}} taxYear={2025} />);
  for (const label of ["All actual federal income and adjustment sources included", "Actual sources contain no business income requiring Ohio apportionment"]) {
    expect(html).toContain(label);
  }
  expect(draft.allFederalSourcesIncludedConfirmed).toBeNull();
  expect(draft.noBusinessIncomeConfirmed).toBeNull();
});
