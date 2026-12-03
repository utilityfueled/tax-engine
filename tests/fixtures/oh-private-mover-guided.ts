/**
 * Synthetic saved interviews: 2025 Ohio part-year residents (into and out of Ohio) and a New York nonresident on the
 * identified paper path. FICTIONAL people, employers and identifiers only. Spec: spec/state/oh-mover-paper.yaml.
 */
import Decimal from 'decimal.js';
import { confirmGuidedFederalOrdinaryPaperDraft } from "@/lib/guided-federal-ordinary-paper-sources";
import { buildGuidedW2SourceContext, buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { confirmGuidedOhioPaymentFacts, type OhioPaymentDraft } from "@/lib/guided-ohio-payment-facts";
import { confirmGuidedOhioResidencyFacts } from "@/lib/guided-ohio-residency-facts";
import { confirmGuidedOhioReturnHeaderSources } from "@/lib/guided-ohio-return-header-sources";
import { confirmGuidedW2StateLocalSources } from "@/lib/guided-w2-state-local-facts";
import { confirmTwoEmployerPaperDraft } from "@/lib/guided-two-employer-paper";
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
  /** Separate W-2s (each with its own printed rows); when present, wages and rows above are the totals and unused. */
  statements?: Array<{ ein: string; wages: string; federalWithheld: string; rows: OhioMoverPaperShape["rows"] }>;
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

/** Mover into Ohio with a Virginia employer (no Ohio row) and a Columbus employer (Ohio row only). */
export const paperMoverIntoOhioTwoEmployers: OhioMoverPaperShape = { ...paperMoverIntoOhio, statements: [
  { ein: "90-7000614", wages: "24400", federalWithheld: "2000", rows: [{ state: "VA", id: "71000414", wages: "24400", withheld: "900" }] },
  { ein: "90-7000615", wages: "36600", federalWithheld: "3000", rows: [{ state: "OH", id: "07100415", wages: "36600", withheld: "800" }] },
] };

/** Inspector D1 (round four): the same mover with the inspector's employer numbers, VA job 90-7000703, Columbus job 90-7000704. */
export const paperMoverIntoOhioInspector: OhioMoverPaperShape = { ...paperMoverIntoOhio, statements: [
  { ein: "90-7000703", wages: "24400", federalWithheld: "2000", rows: [{ state: "VA", id: "71000703", wages: "24400", withheld: "900" }] },
  { ein: "90-7000704", wages: "36600", federalWithheld: "3000", rows: [{ state: "OH", id: "07100704", wages: "36600", withheld: "800" }] },
] };

/** Mover out of Ohio with an Ohio employer (Ohio row only) and then a North Carolina employer (no Ohio row). */
export const paperMoverOutOfOhioTwoEmployers: OhioMoverPaperShape = { ...paperMoverOutOfOhio, statements: [
  { ein: "90-7000705", wages: "37290", federalWithheld: "3000", rows: [{ state: "OH", id: "07100705", wages: "37290", withheld: "700" }] },
  { ein: "90-7000706", wages: "24860", federalWithheld: "2000", rows: [{ state: "NC", id: "71000706", wages: "24860", withheld: "1000" }] },
] };

/** The guided interview data the web app saves for one fictional mover or nonresident with one or two W-2s. */
export function ohioPrivateMoverGuided(shape: OhioMoverPaperShape, planned = { asOfDate: "2026-04-01", expectedDate: "2026-04-10" }) {
  const state = ordinaryW2Interview(2025);
  state.segmentation.stateCode = "OH";
  Object.assign(required(state.sectionData["personal-info"]), { stateResidency: shape.status === "nonresident" ? "nonresident" : "part-year",
    addressLine1: shape.mailing.street, addressLine2: "", city: shape.mailing.city, state: shape.mailing.state, zip: shape.mailing.zip });
  const source = required(ohioOrdinaryOfficialReviewFixture().w2s[0]);
  const proof = required(source.stateLocalSources);
  const statements = shape.statements ?? [{ ein: source.employer.ein, wages: shape.wages, federalWithheld: shape.federalWithheld, rows: shape.rows }];
  const wageSection = required(state.sectionData["income-w2"]);
  const template = required(wageSection.entries[0]);
  wageSection.entries = statements.map(() => structuredClone(template));
  for (const [index, statement] of statements.entries()) {
    const first = required(statement.rows[0]);
    const entry = required(wageSection.entries[index]);
    Object.assign(entry, { wages: statement.wages, federalWithheld: statement.federalWithheld, socialSecurityWages: statement.wages,
      socialSecurityWithheld: new Decimal(statement.wages).times('0.062').toFixed(2), medicareWages: statement.wages, medicareWithheld: new Decimal(statement.wages).times('0.0145').toFixed(2),
      employerName: statements.length === 1 ? source.employer.name : `FICTIONAL MOVER EMPLOYER ${index + 1}`, employerEin: statement.ein,
      stateTaxReporting: statement.rows.length === 1 ? "single" : "multiple", state: first.state,
      stateWages: first.wages, stateWithheld: first.withheld, localWages: "0", localTaxWithheld: "0", localityName: "" });
    for (const key of [...W2_SOURCE_BOX12_FIELDS, "allocatedTips"] as const) entry[key] = required(source[key]);
    const { stateLocalSources: _proof, ...base } = structuredClone(source);
    const record = { ...base, employer: { name: entry.employerName, ein: statement.ein }, wages: statement.wages, federalWithheld: statement.federalWithheld,
      socialSecurityWages: statement.wages, medicareWages: statement.wages, socialSecurityWithheld: entry.socialSecurityWithheld, medicareWithheld: entry.medicareWithheld,
      state: first.state, stateWages: first.wages, stateTaxWithheld: first.withheld };
    entry.stateLocalSources = {
      ...structuredClone(proof), sourceReference: `PRIVATE-FICTIONAL-MOVER-W2-${index + 1}`, originalW2: record, stateReporting: statement.rows.length === 1 ? "single" : "multiple",
      stateRows: statement.rows.map((row, position) => ({ printedRow: position + 1, sourceReference: `PRIVATE-FICTIONAL-MOVER-W2-${index + 1}-ROW-${position + 1}`, state: row.state as "OH",
        employerStateIDStatus: "reported" as const, employerStateID: row.id, wages: row.wages, withheld: row.withheld })),
    };
  }
  for (const [index, entry] of wageSection.entries.entries()) {
    entry.stateLocalSources = confirmGuidedW2StateLocalSources(required(buildGuidedW2SourceContext(state)), index, required(entry.stateLocalSources));
  }
  state.sectionData["state-return"] = { stateEstimatedPayments: [], additionalStateWithholding: "" };
  const input = TaxYearInputSchema.parse(required(buildTaxInputFromGuidedData(state)));
  const facts = ohioPaymentFixture("full_year_resident");
  const owner = required(facts.ohioResidency.owners[0]);
  Object.assign(owner.amounts.wages, { federalAmount: shape.wages, residentAmount: shape.residentWages, nonresidentOhioAmount: shape.nonresidentOhioWages });
  const data = required(state.sectionData["state-return"]);
  data.ohioResidency = confirmGuidedOhioResidencyFacts(input, { ...facts.ohioResidency, taxYear: "2025",
    owners: [{ ...owner, status: shape.status, periods: structuredClone(shape.periods) }] });
  const payment: OhioPaymentDraft = { ...facts.ohioPayments, taxYear: "2025", currentTiming: { kind: "expected", ...planned },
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
  const base = ordinaryW2PaperFacts(2025);
  state.federalOrdinaryPaperDraft = statements.length === 1 ? confirmGuidedFederalOrdinaryPaperDraft(state, base)
    : confirmTwoEmployerPaperDraft(state, { ...base, sourceReference: "FICTIONAL MOVER EMPLOYER 1 W-2", twoEmployersConfirmed: true,
      secondW2: { paperStatutoryEmployee: false, copyBDelivery: "separate-paper" as const, copyBDocumentId: "", sourceReference: "FICTIONAL MOVER EMPLOYER 2 W-2",
        employeeFirstName: base.employeeFirstName, employeeMiddleInitial: base.employeeMiddleInitial, employeeLastName: base.employeeLastName,
        employeeSsn: base.employeeSsn, copyBConfirmed: true } });
  return state;
}
