/** Private identified 2025 state return. Spec: spec/state/oh-ordinary-w2-private-paper.yaml. */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { calculateFederalTax } from "@/engine/federal.js";
import { calculateW2StateLocalSources } from "@/engine/forms/w2-state-local.js";
import { calculateOhioResidentReturnFromFederal } from "@/engine/state/oh-engine.js";
import { calculateOhioReturnHeaderSource } from "@/engine/state/oh-return-header-source.js";
import type { TaxYearInput } from "@/models/inputs.js";
import { d, roundDollar } from "@/utils/decimal.js";
import { officialPaperTextWriter } from "./official-paper-text.js";
import { flattenOhioTemplate, ohio1040Fields, ohio2025BundleHash, openOhioPaperTemplate, selectOhioStatus } from "./mappings/2025/oh-ordinary-paper-template.js";

export interface OhioW2PaperDetails {
  firstName: string; middleInitial: string; lastName: string; ssn: string; employerEin: string; ohioEmployerID: string;
  wages: string; federalWithheld: string; stateWages: string; stateWithheld: string;
  street: string; apartment: string; city: string; state: string; zip: string; telephone: string; confirmed: boolean;
}

const upper = (text: string) => text.trim().replace(/\s+/gu, " ").toUpperCase();
const domesticStates = new Set("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" "));

export async function prepareOhioW2PaperPacket(args: { input: TaxYearInput; template: Uint8Array; paper: OhioW2PaperDetails }) {
  const { input, paper } = args;
  const { taxpayer, ohioPayments: payments, ohioResidency: residence } = input;
  const { primary } = taxpayer;
  const [w2] = input.w2s;
  const original = w2?.stateLocalSources;
  if (taxpayer.taxYear !== 2025 || taxpayer.filingStatus !== "single" || taxpayer.spouse || taxpayer.dependents.length
    || !w2 || input.w2s.length !== 1 || w2.accountHolder !== "primary" || w2.taxYear !== 2025 || !original
    || input.standardDeductionFacts?.primaryCanBeClaimedAsDependent !== false || input.standardDeductionFacts.primaryDeathDate
    || !input.ohioReturnHeaderSources || residence?.owners[0]?.status !== "full_year_resident" || residence.residentCreditSources
    || input.ohioSchoolDistrict || residence.businessSources || !payments || payments.returnKind !== "original"
    || payments.currentTiming.kind !== "expected" || payments.filingExtension.kind !== "none" || payments.paymentExtension.kind !== "none"
    || payments.paymentRows.length || payments.remainingTaxPayment.status !== "no_remaining_tax") {
    throw new Error("Complete the 2025 single resident Ohio wage return, current payment records and residential district sources.");
  }
  const row = original.stateRows[0];
  const amounts = [paper.wages, paper.federalWithheld, paper.stateWages, paper.stateWithheld];
  const ssn = paper.ssn.trim().replaceAll("-", ""), ein = paper.employerEin.trim().replaceAll("-", "");
  const phone = paper.telephone.trim().replace(/[ ()-]/gu, "");
  const name = [paper.firstName, paper.middleInitial].map(upper).filter(Boolean).join(" ");
  if (!paper.confirmed || !upper(paper.firstName) || !upper(paper.lastName) || !/^[A-Z]?$/u.test(upper(paper.middleInitial))
    || name !== upper(primary.firstName) || upper(paper.lastName) !== upper(primary.lastName)
    || !/^\d{9}$/u.test(ssn) || ssn !== primary.ssn.replaceAll("-", "") || !/^\d{9}$/u.test(ein) || ein !== w2.employer.ein.replaceAll("-", "")
    || original.stateRows.length !== 1 || original.localRows.length || row?.state !== "OH" || row.employerStateIDStatus !== "reported"
    || !/^\d{8,9}$/u.test(paper.ohioEmployerID) || row.employerStateID !== paper.ohioEmployerID
    || !amounts.every(value => /^\d+(?:\.\d{1,2})?$/u.test(value))
    || !d(paper.wages).eq(w2.wages) || !d(paper.federalWithheld).eq(w2.federalWithheld)
    || !d(paper.stateWages).eq(row.wages) || !d(paper.stateWithheld).eq(row.withheld)
    || !d(row.wages).eq(w2.wages) || !d(row.withheld).gt(0)) {
    throw new Error("Confirm your original 2025 Ohio W-2 Copy 2 and match its employee, employer and wage boxes to the return.");
  }
  if (!upper(paper.street) || !upper(paper.city) || !domesticStates.has(upper(paper.state)) || !/^\d{5}$/u.test(paper.zip)
    || !/^\d{10}$/u.test(phone)) throw new Error("Confirm your current U.S. mailing address and telephone for the Ohio refund check.");

  calculateW2StateLocalSources(input, 0, original);
  const header = calculateOhioReturnHeaderSource(input, input.ohioReturnHeaderSources).header;
  const federal = calculateFederalTax(input);
  const ohio = calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: federal });
  const it = ohio.it1040;
  if (!federal.agi.eq(w2.wages) || !federal.adjustmentsToIncome.isZero() || !ohio.nonresidentCreditResult?.fullResidentOnly
    || ohio.sd100 || ohio.residentCredit || !it.line14_ohioWithholding.eq(roundDollar(d(row.withheld)))
    || !it.line26_refund.gt(1) || !it.line26_refund.eq(it.line14_ohioWithholding.minus(it.line13_totalLiability))
    || [ohio.scheduleOfAdjustments.line14_totalAdditions, ohio.scheduleOfAdjustments.line47_totalDeductions,
      ohio.scheduleOfCredits.line40_totalNonrefundableCredits, it.line16_refundableCredits, it.line11_underpaymentPenalty,
      it.line12_useTax, it.line15_estimatedPayments, it.line18_amendedPriorOverpayment, it.line21_latePaymentInterest,
      it.line24_creditCarryforward, it.line25_donations].some(value => !value.isZero())) {
    throw new Error("This Ohio return needs another schedule, payment or refund choice before it can be printed.");
  }
  const template = Uint8Array.from(args.template);
  if (bytesToHex(sha256(template)) !== ohio2025BundleHash) throw new Error("Unexpected final 2025 Ohio IT 1040 template revision.");
  const bundle = await openOhioPaperTemplate(template, 13);
  const write = await officialPaperTextWriter(bundle);
  const values: Record<string, string> = {
    TP_FN: upper(paper.firstName), TP_MI: upper(paper.middleInitial), TP_LN: upper(paper.lastName), TP_SSN: ssn, TP_SSN1: ssn,
    ADDRESS1: upper(paper.street), ADDRESS2: upper(paper.apartment), CITY: upper(paper.city), STATE: upper(paper.state),
    ZIP: paper.zip, PHONE_NUM: phone, SD_NUM: header.schoolDistrictNumber, COUNTY: header.ohioCounty, L4_EXEMPT: "1",
    L7a: it.line7_taxableNonbusinessIncome.toFixed(0), SchedW_A: it.line14_ohioWithholding.toFixed(0), SchedW_B_L1_PS: "P",
    SchedW_B_L1_EIN: ein, SchedW_B_L1_OHID: paper.ohioEmployerID.slice(0, 8), SchedW_B_L1_WAGE: roundDollar(d(w2.wages)).toFixed(0),
    SchedW_B_L1_FITW: roundDollar(d(w2.federalWithheld)).toFixed(0), SchedW_B_L1_OHWAGE: roundDollar(d(row.wages)).toFixed(0),
    SchedW_B_L1_OHIT: roundDollar(d(row.withheld)).toFixed(0),
  };
  for (const line of it.lines) {
    const field = ohio1040Fields[line.line];
    if (field && !["20", "21", "22"].includes(line.line)) values[field] = line.value.toFixed(0);
  }
  for (const [name, value] of Object.entries(values)) {
    // Some official fields have reversed bounds, including the primary SSN.
    // pdf-lib flattens using the first coordinate as the lower left corner.
    for (const widget of bundle.getForm().getTextField(name).acroField.getWidgets()) {
      const { x, y, width, height } = widget.getRectangle();
      if (width < 0 || height < 0) widget.setRectangle({
        x: Math.min(x, x + width), y: Math.min(y, y + height), width: Math.abs(width), height: Math.abs(height),
      });
    }
    write(name, value);
  }
  bundle.getForm().updateFieldAppearances(await bundle.embedFont(StandardFonts.Helvetica));
  selectOhioStatus(bundle, "CHK_FILING_STATUS", "1");
  selectOhioStatus(bundle, "CHK_PRIM_RES", "1");
  await flattenOhioTemplate(bundle, true);
  const packet = await PDFDocument.create();
  for (const page of await packet.copyPages(bundle, [0, 1, 10, 11])) packet.addPage(page);
  packet.setTitle("2025 Ohio IT 1040 and Schedule of Withholding");
  return { packet: await packet.save(), refund: it.line26_refund.toFixed(0) };
}
