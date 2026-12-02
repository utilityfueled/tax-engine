/**
 * Synthetic saved interviews: 2025 Ohio part-year residents (into and out of Ohio) and a New York nonresident on the
 * identified paper path. FICTIONAL people, employers and identifiers only. Spec: spec/state/oh-mover-paper.yaml.
 */
import { confirmGuidedFederalOrdinaryPaperDraft } from "@/lib/guided-federal-ordinary-paper-sources";
import { buildGuidedW2SourceContext, buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { confirmGuidedOhioPaymentFacts, type OhioPaymentDraft } from "@/lib/guided-ohio-payment-facts";
import { confirmGuidedOhioResidencyFacts } from "@/lib/guided-ohio-residency-facts";
import { confirmGuidedOhioReturnHeaderSources } from "@/lib/guided-ohio-return-header-sources";
import { confirmGuidedW2StateLocalSources } from "@/lib/guided-w2-state-local-facts";
import { W2_SOURCE_BOX12_FIELDS } from "@/lib/guided-w2-facts";
import { TaxYearInputSchema } from "@/models/inputs";
import { required } from "./guided-oh-resident-credit-complete";
import { ohioOrdinaryOfficialReviewFixture } from "./oh-ordinary-official-review";
import { ohioPaymentFixture } from "./oh-payments";
import { enteredOhioHeaderDraft } from "./oh-return-header-sources";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../guided-interview/ordinary-w2-paper";

export interface OhioMoverPaperShape {
  status: "part_year_resident" | "nonresident";
  periods: Array<{ from: string; to: string; domicileState: string }>;
  wages: string; federalWithheld: string;
  /** Printed W-2 state rows (box 15 ID, 16, 17); the Ohio row is the Copy 2 the filer attaches. */
  rows: Array<{ state: string; id: string; wages: string; withheld: string }>;
  /** IT NRC column B compensation: resident-period wages and Ohio-service nonresident wages. */
  residentWages: string; nonresidentOhioWages: string;
  mailing: { street: string; city: string; state: string; zip: string };
  balanceDue?: string;
}

export const paperMoverIntoOhio: OhioMoverPaperShape = {
  status: "part_year_resident",
  periods: [{ from: "2025-01-01", to: "2025-06-30", domicileState: "VA" }, { from: "2025-07-01", to: "2025-12-31", domicileState: "OH" }],
  wages: "61000", federalWithheld: "5000",
  rows: [{ state: "VA", id: "71000431", wages: "24400", withheld: "900" }, { state: "OH", id: "07100431", wages: "36600", withheld: "800" }],
  residentWages: "36600", nonresidentOhioWages: "0",
  mailing: { street: "825 FICTIONAL RESIDENCE LANE", city: "Columbus", state: "OH", zip: "43215" },
};

export const paperMoverOutOfOhio: OhioMoverPaperShape = {
  status: "part_year_resident",
  periods: [{ from: "2025-01-01", to: "2025-07-31", domicileState: "OH" }, { from: "2025-08-01", to: "2025-12-31", domicileState: "NC" }],
  wages: "62150", federalWithheld: "5000",
  rows: [{ state: "OH", id: "07100432", wages: "37290", withheld: "700" }, { state: "NC", id: "71000432", wages: "24860", withheld: "1000" }],
  residentWages: "37290", nonresidentOhioWages: "0",
  mailing: { street: "200 FICTIONAL PINE ROAD", city: "Raleigh", state: "NC", zip: "27601" }, balanceDue: "66",
};

export const paperNewYorkNonresident: OhioMoverPaperShape = {
  status: "nonresident",
  periods: [{ from: "2025-01-01", to: "2025-12-31", domicileState: "NY" }],
  wages: "70200", federalWithheld: "5000",
  rows: [{ state: "NY", id: "71000433", wages: "70200", withheld: "2600" }, { state: "OH", id: "07100433", wages: "14040", withheld: "350" }],
  residentWages: "0", nonresidentOhioWages: "14040",
  mailing: { street: "300 FICTIONAL LAKE AVENUE", city: "Buffalo", state: "NY", zip: "14202" },
};

/** The guided interview data the web app saves for one fictional mover or nonresident with one W-2. */
export function ohioPrivateMoverGuided(shape: OhioMoverPaperShape, planned = { asOfDate: "2026-04-01", expectedDate: "2026-04-10" }) {
  const state = ordinaryW2Interview(2025);
  state.segmentation.stateCode = "OH";
  Object.assign(required(state.sectionData["personal-info"]), { stateResidency: shape.status === "nonresident" ? "nonresident" : "part-year",
    addressLine1: shape.mailing.street, addressLine2: "", city: shape.mailing.city, state: shape.mailing.state, zip: shape.mailing.zip });
  const source = required(ohioOrdinaryOfficialReviewFixture().w2s[0]);
  const proof = required(source.stateLocalSources);
  const first = required(shape.rows[0]);
  const entry = required(state.sectionData["income-w2"]?.entries[0]);
  Object.assign(entry, { wages: shape.wages, federalWithheld: shape.federalWithheld, socialSecurityWages: shape.wages,
    socialSecurityWithheld: (Number(shape.wages) * 0.062).toFixed(2), medicareWages: shape.wages, medicareWithheld: (Number(shape.wages) * 0.0145).toFixed(2),
    employerName: source.employer.name, employerEin: source.employer.ein, stateTaxReporting: "multiple", state: first.state,
    stateWages: first.wages, stateWithheld: first.withheld, localWages: "0", localTaxWithheld: "0", localityName: "" });
  for (const key of [...W2_SOURCE_BOX12_FIELDS, "allocatedTips"] as const) entry[key] = required(source[key]);
  const { stateLocalSources: _proof, ...base } = structuredClone(source);
  const record = { ...base, wages: shape.wages, federalWithheld: shape.federalWithheld, socialSecurityWages: shape.wages, medicareWages: shape.wages,
    socialSecurityWithheld: entry.socialSecurityWithheld, medicareWithheld: entry.medicareWithheld, state: first.state, stateWages: first.wages, stateTaxWithheld: first.withheld };
  entry.stateLocalSources = {
    ...structuredClone(proof), sourceReference: "PRIVATE-FICTIONAL-MOVER-W2", originalW2: record, stateReporting: "multiple",
    stateRows: shape.rows.map((row, index) => ({ printedRow: index + 1, sourceReference: `PRIVATE-FICTIONAL-MOVER-ROW-${index + 1}`, state: row.state as "OH",
      employerStateIDStatus: "reported" as const, employerStateID: row.id, wages: row.wages, withheld: row.withheld })),
  };
  entry.stateLocalSources = confirmGuidedW2StateLocalSources(required(buildGuidedW2SourceContext(state)), 0, entry.stateLocalSources);
  state.sectionData["state-return"] = { stateEstimatedPayments: [], additionalStateWithholding: "" };
  const input = TaxYearInputSchema.parse(required(buildTaxInputFromGuidedData(state)));
  const template = ohioPaymentFixture("full_year_resident");
  const owner = required(template.ohioResidency.owners[0]);
  Object.assign(owner.amounts.wages, { federalAmount: shape.wages, residentAmount: shape.residentWages, nonresidentOhioAmount: shape.nonresidentOhioWages });
  const data = required(state.sectionData["state-return"]);
  data.ohioResidency = confirmGuidedOhioResidencyFacts(input, { ...template.ohioResidency, taxYear: "2025",
    owners: [{ ...owner, status: shape.status, periods: structuredClone(shape.periods) }] });
  const payment: OhioPaymentDraft = { ...template.ohioPayments, taxYear: "2025", currentTiming: { kind: "expected", ...planned },
    specialFacts: { farmingFishingIncome: "known_none", militaryDisasterRelief: "known_none" }, paymentRows: [],
    remainingTaxPayment: shape.balanceDue
      ? { status: "expected_payment", sourceReference: "PRIVATE-FICTIONAL-APRIL-BALANCE-PLAN", sourceFactsConfirmed: true, date: "2026-04-15", amountAppliedToTax: shape.balanceDue }
      : { status: "no_remaining_tax", sourceReference: "PRIVATE-FICTIONAL-ACCOUNT-NO-BALANCE", sourceFactsConfirmed: true } };
  data.ohioPayments = confirmGuidedOhioPaymentFacts(input, payment);
  const ohio = shape.periods.find(period => period.domicileState === "OH");
  if (ohio) {
    const { firstName, lastName, ssn, dateOfBirth } = input.taxpayer.primary;
    const header = enteredOhioHeaderDraft();
    Object.assign(header, { owner: { accountHolder: "primary", originalTaxpayer: { firstName, lastName, ssn, dateOfBirth: required(dateOfBirth) } },
      residence: { ...header.residence, periods: [{ from: ohio.from, through: ohio.to, sourceReference: "PRIVATE-FICTIONAL-OHIO-RESIDENCE-PERIOD" }] } });
    data.ohioReturnHeaderSources = confirmGuidedOhioReturnHeaderSources(input, header, data.ohioResidency, data.ohioPayments);
  }
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, ordinaryW2PaperFacts(2025));
  return state;
}
