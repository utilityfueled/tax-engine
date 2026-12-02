/** Spec: spec/state/pa-ordinary-source-pdf.yaml. */
import { join } from "node:path";
import { PDFDocument, PDFName } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";
import { calculateFederalTax } from "@/engine/federal.js";
import { snapshotPA2026EicChildReview } from "@/engine/state/pa-2026-ordinary-dependencies.js";
import { calculatePA2026OrdinaryDraft, calculatePAOrdinaryReturn } from "@/engine/state/pa-ordinary-return.js";
import { snapshotPAOrdinaryReturnOriginals } from "@/engine/state/pa-ordinary-return-facts.js";
import type { PA2026EicChildInventory } from "@/models/pa-2026-eic-child-inventory.js";
import { PAOrdinaryReturnCompletionSourcesSchema } from "@/models/pa-ordinary-return-completion.js";
import { PAOrdinaryReturnFactsSchema } from "@/models/pa-ordinary-return-facts.js";
import { W2StateLocalSourcesSchema } from "@/models/w2-state-local.js";
import { REVIEW_PDF_NOTICE } from "@/pdf/export-policy.js";
import { fillPA40, PA_40_FIELDS as fields } from "@/pdf/fill-pa-40.js";
import { preparePAOrdinaryReturnReview } from "@/pdf/pa-ordinary-return-review-context.js";
import { redactReviewIdentifiers } from "@/pdf/redact-review-identifiers.js";
import { paOrdinaryReturnFixture } from "../fixtures/pa-ordinary-return.js";

const blank = join(process.cwd(), "forms/blank/2025/pa-40.pdf");
const nameParts = { firstName: "Avery", middleInitial: "R", lastName: "Paperfixture", ssn: "467-38-6917" };

// Same fictional annual W-2 original used for the independent federal control.
function residentW2(year: 2025 | 2026, firstName = "Avery R") {
  const fixture = paOrdinaryReturnFixture("resident", year);
  const { input } = fixture;
  const owner = { firstName, lastName: nameParts.lastName, ssn: nameParts.ssn };
  Object.assign(input.taxpayer.primary, owner, { dateOfBirth: "1980-01-01", occupation: "Office clerk" });
  input.taxpayer.address = { street: "100 Example Avenue", city: "Harrisburg", state: "PA", zip: "17101" };
  const w2 = input.w2s[0];
  Object.assign(w2, {
    employer: { name: "Synthetic Payroll Workshop", ein: "00-5012301", address: "110 Example Avenue, Harrisburg PA 17101" },
    wages: "35000.00", federalWithheld: "2000.00", socialSecurityWages: "35000.00", socialSecurityWithheld: "2170.00",
    medicareWages: "35000.00", medicareWithheld: "507.50", state: "PA", stateWages: "35000.00", stateTaxWithheld: "1074.50",
    socialSecurityTips: "0", allocatedTips: "0", box10DependentCareBenefits: "0", box12CodeW: "0",
  });
  w2.stateLocalSources = W2StateLocalSourcesSchema.parse({
    sourceTaxYear: year, sourceReference: `Confirmed Boxes 15–17 of the ${year} original W-2`, sourceFactsConfirmed: true,
    owner: { accountHolder: "primary", originalTaxpayer: owner }, originalW2: structuredClone(w2),
    currentUncorrectedNonvoidOriginalConfirmed: true, allOriginalBoxesKnownConfirmed: true,
    singleOriginalWithoutContinuationConfirmed: true, allOriginalPagesAndCopiesCheckedConfirmed: true,
    stateReporting: "single", localReporting: "none", legacyScalarProjection: "first_entered_rows", localRows: [],
    stateRows: [{ printedRow: 1, sourceReference: "Actual sole PA row", state: "PA", employerStateIDStatus: "reported",
      employerStateID: "000000001", wages: w2.stateWages, withheld: w2.stateTaxWithheld }],
  });
  input.form1099Int = [];
  const residency = input.paResidencySources;
  residency.interest = [];
  residency.owner.originalTaxpayer = { ...owner };
  Object.assign(residency.residency, { schoolDistrictCode: "22275", schoolDistrictName: "Harrisburg City" });
  const payrollSource = residency.wages[0];
  Object.assign(payrollSource, { original: structuredClone(w2), sourceReference: `Confirmed original ${year} annual W-2` });
  Object.assign(payrollSource.payroll[0], { grossCompensation: "35000.00", paServicesCompensation: "35000.00", outsidePAServicesCompensation: "0.00" });
  const snapshot = snapshotPAOrdinaryReturnOriginals(input);
  const facts = PAOrdinaryReturnFactsSchema.parse({
    ...fixture.facts,
    originalFederalSources: snapshot,
    owner: { accountHolder: "primary", originalTaxpayer: owner },
  });
  const sources = PAOrdinaryReturnCompletionSourcesSchema.parse({
    ...fixture.sources, owner, originalFederalSources: snapshot,
    otherStateTaxes: { ...fixture.sources.otherStateTaxes, jurisdictions: [] },
    local: { ...fixture.sources.local, jurisdictions: [{ name: "Harrisburg City", sourceReference: "Confirmed municipal residence", returnRequired: true }] },
  });
  if (year === 2026) {
    const inventory: PA2026EicChildInventory = {
      sourceTaxYear: 2026, sourceReference: "Complete actual potential EIC child review", sourceFactsConfirmed: true,
      allPotentialQualifyingChildrenReviewedConfirmed: true, noQualifyingEitcChildrenConfirmed: true, candidateChildren: [],
      owner, originalFederalSources: snapshot, originalPAResidencySources: structuredClone(residency), capturedReview: {},
    };
    inventory.capturedReview = snapshotPA2026EicChildReview(inventory);
    sources.eitcChildInventory = inventory;
  }
  return Object.assign(input, { paOrdinaryReturnFacts: facts, paOrdinaryReturnCompletionSources: sources });
}

function nameSource(change: Partial<typeof nameParts> = {}) {
  return { ...nameParts, ...change, sourceTaxYear: 2025, sourceReference: "Confirmed PA-40 separate name parts from taxpayer's original", sourceFactsConfirmed: true };
}

async function saveReview(input: ReturnType<typeof residentW2>, redact = false) {
  const prepared = preparePAOrdinaryReturnReview(input);
  const federal = calculateFederalTax(input);
  const pa = calculatePAOrdinaryReturn(input, input.paOrdinaryReturnFacts, input.paOrdinaryReturnCompletionSources);
  federal.stateReturns = { pennsylvania: pa };
  const rendered = await fillPA40(redact ? redactReviewIdentifiers(input) : input, federal, blank, undefined, prepared);
  return PDFDocument.load(await rendered.save());
}

const text = (pdf: PDFDocument, name: string) => pdf.getForm().getTextField(name).getText() ?? "";
const selection = (pdf: PDFDocument, name: string) => pdf.getForm().getField(name).acroField.dict.get(PDFName.of("V"))?.toString();

describe("Same single W-2 on the ordinary Pennsylvania return", () => {
  it("prints the final 2025 PA-40 resident identity, wages, withholding and even settlement", async () => {
    const input = residentW2(2025);
    Object.assign(input.paOrdinaryReturnFacts, { paperName: nameSource() });
    const pdf = await saveReview(input);
    expect(pdf.getPageCount()).toBe(2);
    expect(pdf.getSubject()).toBe(REVIEW_PDF_NOTICE);
    expect([text(pdf, fields.primaryFirstName), text(pdf, fields.primaryMiddleInitial), text(pdf, fields.primaryLastName), text(pdf, fields.primarySSN)]).toEqual(["AVERY", "R", "PAPERFIXTURE", "467386917"]);
    expect([text(pdf, fields.addressLine1), text(pdf, fields.city), text(pdf, fields.state), text(pdf, fields.zip)]).toEqual(["100 EXAMPLE AVENUE", "HARRISBURG", "PA", "17101"]);
    expect([selection(pdf, fields.filingStatus), selection(pdf, fields.residencyStatus), text(pdf, fields.schoolCode)]).toEqual(["/1", "/1", "22275"]);
    expect([fields.line1a, fields.line1c, fields.line9, fields.line11, fields.line12, fields.line13, fields.line24].map(cell => text(pdf, cell).replaceAll(",", ""))).toEqual(["35000", "35000", "35000", "35000", "1075", "1075", "1075"]);
    for (const cell of [fields.line26, fields.line28, fields.line29, fields.line30]) expect(text(pdf, cell)).toMatch(/^0?$/);
    const redacted = await saveReview(input, true);
    expect(text(redacted, fields.primarySSN)).toBe("");
    expect(text(redacted, fields.primaryMiddleInitial)).toBe("R");
  });

  it("preserves multiword given names and holds a contradictory paper identity", async () => {
    const input = residentW2(2025, "Avery Jo");
    const existing = await saveReview(input);
    expect([text(existing, fields.primaryFirstName), text(existing, fields.primaryMiddleInitial)]).toEqual(["AVERY JO", ""]);
    Object.assign(input.paOrdinaryReturnFacts, { paperName: nameSource({ firstName: "Avery Jo", middleInitial: "" }) });
    const confirmedNoMiddleInitial = await saveReview(input);
    expect([text(confirmedNoMiddleInitial, fields.primaryFirstName), text(confirmedNoMiddleInitial, fields.primaryMiddleInitial)]).toEqual(["AVERY JO", ""]);
    for (const contradictory of [
      nameSource({ middleInitial: "J" }),
      { ...nameSource({ firstName: "Avery Jo", middleInitial: "" }), sourceTaxYear: 2026 },
      { ...nameSource({ firstName: "Avery Jo", middleInitial: "" }), sourceFactsConfirmed: false },
      nameSource({ firstName: "Avery Jo", middleInitial: "", ssn: "467-38-6918" }),
    ]) {
      Object.assign(input.paOrdinaryReturnFacts, { paperName: contradictory });
      expect(() => preparePAOrdinaryReturnReview(input)).toThrow(/paper name/i);
    }
  });

  it("calculates the same 2026 state-only wage control and holds its annual paper release", () => {
    const input = residentW2(2026);
    // Synthetic completed-year original control. No 2026 physical form is used.
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date(2027, 0, 1, 12));
      const draft = calculatePA2026OrdinaryDraft(input, input.paOrdinaryReturnFacts, input.paOrdinaryReturnCompletionSources);
      expect(draft.readiness).toMatchObject({ filingEligible: false, fullFederalCalculated: false });
      expect(draft.readiness.blockers).toContain("final-2026-forms-unqualified");
      expect(draft.pa.residencyStatus).toBe("resident");
      expect(draft.dependencyProof.confirmedChildlessCompletedEitcPhaseout?.toFixed()).toBe("19540");
      const pa = draft.pa.pa40;
      expect([pa.compensation, pa.taxLiability, pa.stateWithholding, pa.taxDue, pa.netOverpayment].map(value => value.toFixed())).toEqual(["35000", "1075", "1075", "0", "0"]);
      expect(() => preparePAOrdinaryReturnReview(input)).toThrow(/final2026 mapping remains unavailable/);
    } finally {
      vi.useRealTimers();
    }
  });
});
