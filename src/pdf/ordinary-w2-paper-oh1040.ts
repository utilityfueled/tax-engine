/**
 * Private identified 2025 state return. Spec: spec/state/oh-ordinary-w2-private-paper.yaml.
 * Additive (spec state/oh-w2-paper-extensions.yaml: additional-copies, balance-due, exemption-credit,
 * blank-lines): up to seven W-2 Copy 2 entries, a balance of $500 or less paid with the return, the Schedule of
 * Credits pages when the only credit is the line 9 exemption credit, and lines 2a and 2b left blank when zero.
 */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { calculateFederalTax } from "@/engine/federal.js";
import { calculateW2StateLocalSources } from "@/engine/forms/w2-state-local.js";
import { calculateOhioResidentReturnFromFederal } from "@/engine/state/oh-engine.js";
import { hasOrdinaryOhioJointW2Sources, readOhio2025OrdinaryBankStatement } from "@/models/ohio-ordinary-bank-interest.js";
import { calculateOhioReturnHeaderSource } from "@/engine/state/oh-return-header-source.js";
import type { TaxYearInput } from "@/models/inputs.js";
import { d, roundDollar } from "@/utils/decimal.js";
import { renderOhioResidentSchoolPaper } from "./ordinary-w2-paper-sd100.js";
import { officialPaperTextWriter } from "./official-paper-text.js";
import { ohio2025PrintedJointCreditPercent, flattenOhioTemplate, ohioIdentified1040Amounts, ohio2025BundleHash, openOhioPaperTemplate, selectOhioStatus } from "./mappings/2025/oh-ordinary-paper-template.js";

export interface OhioW2PaperDetails {
  firstName: string; middleInitial: string; lastName: string; ssn: string; employerEin: string; ohioEmployerID: string;
  wages: string; federalWithheld: string; stateWages: string; stateWithheld: string;
  street: string; apartment: string; city: string; state: string; zip: string; telephone: string; confirmed: boolean;
  /** Copy 2 boxes of the second through seventh W-2, in the return's W-2 order (Schedule of Withholding rows 2-7). */
  additionalCopies?: OhioW2PaperCopy[];
  dependentRecordConfirmed?: boolean;
  schoolWithholdingConfirmed?: boolean;
  schoolPaymentMethod?: "paper-check" | "electronic";
}
/** The employer and wage boxes of one more W-2 Copy 2; a joint return requires the other employee's original identity too. */
export interface OhioW2PaperCopy {
  firstName?: string; middleInitial?: string; lastName?: string; ssn?: string;
  employerEin: string; ohioEmployerID: string; wages: string; federalWithheld: string; stateWages: string; stateWithheld: string;
}

const upper = (text: string) => text.trim().replace(/\s+/gu, " ").toUpperCase();
const domesticStates = new Set("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" "));

type OhioPaperPerson = { firstName: string; middleInitial?: string; lastName: string; ssn: string };
type JointOhioPaper = {
  primary: OhioPaperPerson; spouse: OhioPaperPerson; form1040Agi: string;
  child?: { firstName: string; lastName: string; ssn: string; dateOfBirth: string; middleInitial: string; relationship?: string };
};

function matchesOhioPaperPerson(printed: OhioPaperPerson, person: TaxYearInput["taxpayer"]["primary"]) {
  const given = upper([printed.firstName, printed.middleInitial].filter(Boolean).join(" "));
  return printed.ssn.replaceAll("-", "") === person.ssn.replaceAll("-", "") && upper(printed.lastName) === upper(person.lastName)
    && (upper(printed.firstName) === upper(person.firstName) || given === upper(person.firstName));
}

export async function prepareOhioW2PaperPacket(args: { input: TaxYearInput; template: Uint8Array; paper: OhioW2PaperDetails; schoolTemplate?: Uint8Array; bankForm1040Agi?: string; overtimeForm1040Agi?: string; joint?: JointOhioPaper }) {
  const { input, paper } = args;
  const { taxpayer, ohioPayments: payments, ohioResidency: residence } = input;
  const { primary } = taxpayer;
  const school = input.ohioSchoolDistrict;
  if (school && (!args.schoolTemplate || !paper.schoolWithholdingConfirmed || args.joint))
    throw new Error("Confirm the original W-2 school withholding and school settlement and include the official SD 100.");
  const joint = args.joint;
  const twoEarners = Boolean(joint && input.w2s.length === 2);
  if (joint && (!hasOrdinaryOhioJointW2Sources(input) || residence?.owners.length !== 2
    || residence.owners.some(owner => owner.status !== "full_year_resident") || !taxpayer.spouse
    || (!twoEarners && payments?.remainingTaxPayment.status !== "no_remaining_tax") || !matchesOhioPaperPerson(joint.primary, primary)
    || !matchesOhioPaperPerson(joint.spouse, taxpayer.spouse))) {
    throw new Error("Confirm both spouses' federal identities, their original wage statements and both full-year Ohio residence records.");
  }
  const child = joint?.child;
  const dependent = taxpayer.dependents[0];
  if (child || dependent || paper.dependentRecordConfirmed) {
    if (!child || !dependent || taxpayer.dependents.length !== 1 || !twoEarners || !paper.dependentRecordConfirmed ||
      typeof child.middleInitial !== "string" || !/^[A-Z]?$/u.test(upper(child.middleInitial)) ||
      !(child.relationship === "Son" || child.relationship === "Daughter") || dependent.relationship !== "child" ||
      upper(child.firstName) !== upper(dependent.firstName) || upper(child.lastName) !== upper(dependent.lastName) ||
      child.dateOfBirth !== dependent.dateOfBirth || child.ssn.replaceAll("-", "") !== dependent.ssn.replaceAll("-", "") ||
      [primary.ssn, taxpayer.spouse?.ssn].some(ssn => ssn?.replaceAll("-", "") === child.ssn.replaceAll("-", "")) ||
      payments?.remainingTaxPayment.status !== "no_remaining_tax") {
      throw new Error("Confirm the dependent’s name, middle initial, relationship, birth date and SSN against the joint federal return and child records.");
    }
  }
  const [w2] = input.w2s;
  const original = w2?.stateLocalSources;
  const copies = [paper, ...(paper.additionalCopies ?? [])];
  const balance = payments?.remainingTaxPayment.status === "expected_payment";
  if (taxpayer.taxYear !== 2025 || (!joint && (taxpayer.filingStatus !== "single" || taxpayer.spouse))
    || !w2 || input.w2s.length !== copies.length || copies.length > 7 || input.w2s.some(item => (!joint && item.accountHolder !== "primary") || item.taxYear !== 2025 || !item.stateLocalSources)
    || (!joint && w2.accountHolder !== "primary") || w2.taxYear !== 2025 || !original
    || input.standardDeductionFacts?.primaryCanBeClaimedAsDependent !== false || input.standardDeductionFacts.primaryDeathDate
    || !input.ohioReturnHeaderSources || residence?.owners[0]?.status !== "full_year_resident" || residence.residentCreditSources
    || residence.businessSources || !payments || payments.returnKind !== "original"
    || payments.currentTiming.kind !== "expected" || payments.filingExtension.kind !== "none" || payments.paymentExtension.kind !== "none"
    || payments.paymentRows.length || !(payments.remainingTaxPayment.status === "no_remaining_tax" || balance)) {
    throw new Error("Complete the 2025 single resident Ohio wage return, current payment records and residential district sources.");
  }
  // The Ohio schedule includes only the Ohio row even when the same W-2 also reports Pennsylvania.
  const rows = input.w2s.map(item => item.stateLocalSources?.stateRows.find(row => row.state === "OH"));
  const [row] = rows;
  const pennsylvaniaAndOhio = !joint && !school && input.w2s.length === 1 && !balance
    && !input.form1099Int.length && args.overtimeForm1040Agi === undefined
    && original.stateRows.length === 2 && original.stateRows.some(row => row.state === "PA");
  const amounts = [paper.wages, paper.federalWithheld, paper.stateWages, paper.stateWithheld];
  const ssn = paper.ssn.trim().replaceAll("-", ""), ein = paper.employerEin.trim().replaceAll("-", "");
  const phone = paper.telephone.trim().replace(/[ ()-]/gu, "");
  const employee = joint && (w2.accountHolder === "spouse" ? joint.spouse : joint.primary);
  const canonicalEmployee = w2.accountHolder === "spouse" ? taxpayer.spouse : primary;
  const printedGiven = employee ? [employee.firstName, employee.middleInitial].filter(Boolean).join(" ") : primary.firstName;
  const name = [paper.firstName, paper.middleInitial].map(upper).filter(Boolean).join(" ");
  if (!paper.confirmed || !upper(paper.firstName) || !upper(paper.lastName) || !/^[A-Z]?$/u.test(upper(paper.middleInitial))
    || !canonicalEmployee || name !== upper(printedGiven) || upper(paper.lastName) !== upper(canonicalEmployee.lastName)
    || !/^\d{9}$/u.test(ssn) || ssn !== canonicalEmployee.ssn.replaceAll("-", "") || !/^\d{9}$/u.test(ein) || ein !== w2.employer.ein.replaceAll("-", "")
    || (original.stateRows.length !== 1 && !pennsylvaniaAndOhio) || (!school && original.localRows.length) || row?.state !== "OH" || row.employerStateIDStatus !== "reported"
    || !/^\d{8,9}$/u.test(paper.ohioEmployerID) || row.employerStateID !== paper.ohioEmployerID
    || !amounts.every(value => /^\d+(?:\.\d{1,2})?$/u.test(value))
    || !d(paper.wages).eq(w2.wages) || !d(paper.federalWithheld).eq(w2.federalWithheld)
    || !d(paper.stateWages).eq(row.wages) || !d(paper.stateWithheld).eq(row.withheld)
    || !d(row.wages).eq(w2.wages) || !d(row.withheld).gt(0)) {
    throw new Error("Confirm your original 2025 Ohio W-2 Copy 2 and match its employee, employer and wage boxes to the return.");
  }
  for (const [index, copy] of copies.entries()) {
    const item = input.w2s[index], sources = item?.stateLocalSources, copyRow = rows[index];
    const copyEin = copy.employerEin.trim().replaceAll("-", "");
    const copyAmounts = [copy.wages, copy.federalWithheld, copy.stateWages, copy.stateWithheld];
    if (index === 0) continue;
    if (joint && item) {
      const person = item.accountHolder === "spouse" ? joint.spouse : joint.primary;
      if (upper(copy.firstName ?? "") !== upper(person.firstName) || upper(copy.middleInitial ?? "") !== upper(person.middleInitial ?? "")
        || upper(copy.lastName ?? "") !== upper(person.lastName) || (copy.ssn ?? "").replaceAll("-", "") !== person.ssn.replaceAll("-", "")) {
        throw new Error("Match the employee name and SSN on the second Ohio Copy 2 to the spouse who earned those wages.");
      }
    }
    if (!item || !sources || sources.stateRows.length !== 1 || (!school && sources.localRows.length) || copyRow?.state !== "OH" || copyRow.employerStateIDStatus !== "reported"
      || !/^\d{9}$/u.test(copyEin) || copyEin !== item.employer.ein.replaceAll("-", "")
      || !/^\d{8,9}$/u.test(copy.ohioEmployerID) || copyRow.employerStateID !== copy.ohioEmployerID
      || !copyAmounts.every(value => /^\d+(?:\.\d{1,2})?$/u.test(value))
      || !d(copy.wages).eq(item.wages) || !d(copy.federalWithheld).eq(item.federalWithheld)
      || !d(copy.stateWages).eq(copyRow.wages) || !d(copy.stateWithheld).eq(copyRow.withheld)
      || !d(copyRow.wages).eq(item.wages) || !d(copyRow.withheld).gt(0)) {
      throw new Error(`Confirm your original 2025 Ohio W-2 Copy 2 number ${index + 1} and match its employer and wage boxes to the return.`);
    }
  }
  if (!upper(paper.street) || !upper(paper.city) || !domesticStates.has(upper(paper.state)) || !/^\d{5}$/u.test(paper.zip)
    || !/^\d{10}$/u.test(phone)) throw new Error("Confirm your current U.S. mailing address and telephone for the Ohio refund check.");

  for (const [index, item] of input.w2s.entries()) if (item.stateLocalSources) calculateW2StateLocalSources(input, index, item.stateLocalSources);
  const header = calculateOhioReturnHeaderSource(input, input.ohioReturnHeaderSources).header;
  const federal = calculateFederalTax(input);
  const ohio = calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: federal });
  const totalWages = input.w2s.reduce((sum, item) => sum.plus(item.wages), d(0));
  let income = totalWages;
  if (input.form1099Int.length || args.bankForm1040Agi !== undefined) {
    const bank = readOhio2025OrdinaryBankStatement(input.form1099Int);
    if (input.w2s.length > 2 || !bank
      || !args.bankForm1040Agi || !ohio.it1040.line1_federalAgi.eq(args.bankForm1040Agi)) {
      throw new Error("Match the filed federal AGI to all Ohio W-2s and the ordinary Box 1 bank statement.");
    }
    income = income.plus(bank.interestIncome);
  }
  const it = ohio.it1040, credits = ohio.scheduleOfCredits;
  if ((input.schedule1A?.overtime?.length || args.overtimeForm1040Agi !== undefined) &&
    (!input.schedule1A?.overtime?.length || input.w2s.length !== 1 || input.form1099Int.length || !args.overtimeForm1040Agi ||
      !it.line1_federalAgi.eq(args.overtimeForm1040Agi))) {
    throw new Error("Match the Ohio resident's wages and overtime to the AGI on the confirmed federal return.");
  }
  const totalWithheld = rows.reduce((sum, item) => sum.plus(roundDollar(d(item?.withheld ?? "0"))), d(0));
  // Spec #exemption-credit: the only admitted credit is Schedule of Credits line 9 (line 10 = line 9; lines 36, 38, 39 zero).
  const jointCredit = twoEarners ? credits.line12_jointFilingCredit : d(0);
  const ordinaryCreditsOnly = credits.line10_totalFirstBatch.eq(credits.line9_exemptionCredit) && credits.line36_totalSecondBatch.eq(jointCredit)
    && credits.line38_nonresidentCredit.isZero() && credits.line39_residentCredit.isZero()
    && credits.line40_totalNonrefundableCredits.eq(credits.line9_exemptionCredit.plus(jointCredit)) && it.line9_nonrefundableCredits.eq(credits.line40_totalNonrefundableCredits);
  const due = it.line13_totalLiability.minus(it.line14_ohioWithholding);
  // Spec #balance-due: a balance of more than $1 and at most $500 (R.C. 5747.09: no estimated-payment interest penalty at
  // or below $500), paid in full with the return; larger balances need the IT/SD 2210 method.
  const interest = twoEarners && payments.remainingTaxPayment.status === "expected_payment" && payments.remainingTaxPayment.noAssessmentAndFullElectronicPaymentConfirmed
    ? it.line21_latePaymentInterest : d(0);
  const balanceOk = balance && payments.remainingTaxPayment.status === "expected_payment" && due.gt(1) && due.lte(500)
    && d(payments.remainingTaxPayment.amountAppliedToTax).eq(due) && it.line26_refund.isZero() && it.line22_totalAmountDue.eq(due.plus(interest));
  const noExchange = !balance && due.abs().lte(1) && it.line22_totalAmountDue.isZero() && it.line26_refund.isZero();
  const refundOk = !balance && it.line26_refund.gt(1) && it.line26_refund.eq(it.line14_ohioWithholding.minus(it.line13_totalLiability));
  if (!federal.agi.eq(income) || !federal.adjustmentsToIncome.isZero() || !ohio.nonresidentCreditResult?.fullResidentOnly
    || Boolean(ohio.sd100) !== Boolean(school) || ohio.residentCredit || !it.line14_ohioWithholding.eq(totalWithheld)
    || !(refundOk || balanceOk || noExchange) || (pennsylvaniaAndOhio && !refundOk) || !ordinaryCreditsOnly
    || [ohio.scheduleOfAdjustments.line14_totalAdditions, ohio.scheduleOfAdjustments.line47_totalDeductions,
      it.line16_refundableCredits, it.line11_underpaymentPenalty,
      it.line12_useTax, it.line15_estimatedPayments, it.line18_amendedPriorOverpayment, it.line21_latePaymentInterest.minus(interest),
      it.line24_creditCarryforward, it.line25_donations].some(value => !value.isZero())) {
    if (balance && due.gt(500)) throw new Error("An Ohio balance above $500 needs the IT/SD 2210 interest penalty worksheet, which this paper return does not include.");
    throw new Error("This Ohio return needs another schedule, payment or refund choice before it can be printed.");
  }
  if (joint && (!it.line1_federalAgi.eq(joint.form1040Agi) || (!twoEarners && !refundOk)))
    throw new Error("Check the settlement against the Ohio return and the income against the current joint Form 1040.");
  if (child && (!refundOk || !it.line4_exemptions.eq(it.exemptionAmountPerPerson.times(3)))) {
    throw new Error("Review the three Ohio exemptions and the refund on this family return.");
  }
  const includeCredits = !credits.line40_totalNonrefundableCredits.isZero();
  const template = Uint8Array.from(args.template);
  if (bytesToHex(sha256(template)) !== ohio2025BundleHash) throw new Error("Unexpected final 2025 Ohio IT 1040 template revision.");
  const bundle = await openOhioPaperTemplate(template, 13);
  const write = await officialPaperTextWriter(bundle);
  const values: Record<string, string> = {
    TP_FN: upper(joint?.primary.firstName ?? paper.firstName), TP_MI: upper(joint ? joint.primary.middleInitial ?? "" : paper.middleInitial),
    TP_LN: upper(joint?.primary.lastName ?? paper.lastName), TP_SSN: primary.ssn.replaceAll("-", ""), TP_SSN1: primary.ssn.replaceAll("-", ""),
    ...(joint ? { SP_FN: upper(joint.spouse.firstName), SP_MI: upper(joint.spouse.middleInitial ?? ""),
      SP_LN: upper(joint.spouse.lastName), SP_SSN: joint.spouse.ssn.replaceAll("-", "") } : {}),
    ADDRESS1: upper(paper.street), ADDRESS2: upper(paper.apartment), CITY: upper(paper.city), STATE: upper(paper.state),
    ZIP: paper.zip, PHONE_NUM: phone, SD_NUM: header.schoolDistrictNumber, COUNTY: header.ohioCounty, L4_EXEMPT: String(1 + Number(Boolean(joint)) + taxpayer.dependents.length),
    L7a: it.line7_taxableNonbusinessIncome.toFixed(0), SchedW_A: it.line14_ohioWithholding.toFixed(0), SchedW_B_L1_PS: w2.accountHolder === "spouse" ? "S" : "P",
    SchedW_B_L1_EIN: ein, SchedW_B_L1_OHID: paper.ohioEmployerID.slice(0, 8), SchedW_B_L1_WAGE: roundDollar(d(w2.wages)).toFixed(0),
    SchedW_B_L1_FITW: roundDollar(d(w2.federalWithheld)).toFixed(0), SchedW_B_L1_OHWAGE: roundDollar(d(row.wages)).toFixed(0),
    SchedW_B_L1_OHIT: roundDollar(d(row.withheld)).toFixed(0),
  };
  if (child) {
    const [year, month, day] = child.dateOfBirth.split("-");
    Object.assign(values, {
      SchedJ_L1_DEP_FN: upper(child.firstName), SchedJ_L1_DEP_MI: upper(child.middleInitial), SchedJ_L1_DEP_LN: upper(child.lastName),
      SchedJ_L1_DEP_RS: upper(child.relationship ?? ""), SchedJ_L1_DEP_DOB: [month, day, year].join("-"), SchedJ_L1_DEP_SSN: child.ssn.replaceAll("-", ""),
    });
  }
  for (const [index, copy] of copies.entries()) {
    const item = input.w2s[index], copyRow = rows[index];
    if (index === 0 || !item || !copyRow) continue;
    const line = `SchedW_B_L${index + 1}_`;
    Object.assign(values, { [`${line}PS`]: item.accountHolder === "spouse" ? "S" : "P", [`${line}EIN`]: copy.employerEin.trim().replaceAll("-", ""), [`${line}OHID`]: copy.ohioEmployerID.slice(0, 8),
      [`${line}WAGE`]: roundDollar(d(item.wages)).toFixed(0), [`${line}FITW`]: roundDollar(d(item.federalWithheld)).toFixed(0),
      [`${line}OHWAGE`]: roundDollar(d(copyRow.wages)).toFixed(0), [`${line}OHIT`]: roundDollar(d(copyRow.withheld)).toFixed(0) });
  }
  Object.assign(values, ohioIdentified1040Amounts(it));
  if (includeCredits) {
    for (const line of credits.lines) if (/^\d+$/u.test(line.line)) values[`SchedC_L${line.line}`] = line.value.toFixed(0);
    if (jointCredit.gt(0)) values.SchedC_L12_JFC = ohio2025PrintedJointCreditPercent(ohio);
    values.SchedC_L40 = credits.line40_totalNonrefundableCredits.toFixed(0);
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
  if (joint) selectOhioStatus(bundle, "CHK_SP_RES", "1");
  bundle.getForm().updateFieldAppearances(await bundle.embedFont(StandardFonts.Helvetica));
  selectOhioStatus(bundle, "CHK_FILING_STATUS", joint ? "2" : "1");
  selectOhioStatus(bundle, "CHK_PRIM_RES", "1");
  await flattenOhioTemplate(bundle, true);
  const packet = await PDFDocument.create();
  const pages = [0, 1, ...(includeCredits ? [6, 7] : []), ...(child ? [8, 9] : []), 10, 11];
  for (const page of await packet.copyPages(bundle, pages)) packet.addPage(page);
  if (joint && jointCredit.gt(0)) {
    // Ohio 2025 booklet p. 29 requires a separate statement listing qualifying income for each spouse.
    const statement = packet.addPage([612, 792]);
    const font = await packet.embedFont(StandardFonts.Helvetica);
    const text = (value: string, x: number, y: number, size = 12) => {
      const width = font.widthOfTextAtSize(value, size);
      statement.drawText(value, { x, y, font, size: width > 520 ? size * 520 / width : size });
    };
    text("2025 Ohio IT 1040", 46, 737, 14);
    text("Joint filing credit", 46, 700, 22);
    text("Qualifying income for each spouse | Schedule of Credits, line 12", 46, 674);
    text("Primary taxpayer SSN: " + joint.primary.ssn, 46, 648);
    for (const [index, item] of input.w2s.entries()) {
      const owner = item.accountHolder === "spouse" ? joint.spouse : joint.primary;
      const top = 586 - 126 * index;
      text(item.accountHolder === "spouse" ? "Spouse" : "Primary taxpayer", 46, top);
      text(upper([owner.firstName, owner.middleInitial, owner.lastName].filter(Boolean).join(" ")), 46, top - 23, 14);
      text("Form W-2 wages, Box 1. Employer EIN " + item.employer.ein, 46, top - 48);
      text(d(item.wages).toFixed(2), 46, top - 72);
    }
  }
  packet.setTitle(includeCredits ? "2025 Ohio IT 1040, Schedule of Credits and Schedule of Withholding" : "2025 Ohio IT 1040 and Schedule of Withholding");
  const schoolReturn = school && args.schoolTemplate ? await renderOhioResidentSchoolPaper(input, ohio, paper, args.schoolTemplate) : undefined;
  return { schoolReturn, packet: await packet.save(), refund: it.line26_refund.toFixed(0), amountDue: balance ? it.line22_totalAmountDue.toFixed(0) : "0", pageCount: packet.getPageCount() };
}
