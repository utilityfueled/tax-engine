import { calculateOrdinarySeniorRetiree } from "@/engine/forms/ordinary-single-senior-retiree.js";
import { calculateOrdinarySocialSecurityOnlyRefund } from "@/engine/forms/ordinary-social-security-only-refund.js";
import { calculateOrdinaryMarketplaceReturn } from "@/engine/forms/form-1040-ordinary-w2-candidate.js";
import { renderMarketplaceAttachments } from "./ordinary-marketplace-paper.js";
import { renderLlcAttachments } from "./ordinary-llc-paper.js";
import { calculateOrdinaryEducationReturn } from "@/engine/forms/form-1040-ordinary-w2-candidate.js";
import { SCHEDULE_D_FIELDS } from "./mappings/schedule-d-fields.js";
import { renderDaycareAttachments } from "./ordinary-family-daycare.js";
import { calculateOrdinaryW2WithEmployerHsa } from "@/engine/forms/form-1040-ordinary-w2-candidate.js";
import { renderEmployerHsaForm } from "./ordinary-employer-hsa-paper.js";
import { calculateOrdinaryW2WithEmployerPension } from "@/engine/forms/form-1040-ordinary-w2-candidate.js";
import { PensionEvidence } from "@/engine/forms/ordinary-employer-pension.js";
import { ordinaryW2PenaltyTreatment, type OrdinaryW2PenaltyTreatment } from "@/engine/forms/ordinary-w2-withholding-safe-harbor.js";
import { renderOrdinaryHomeownerScheduleA } from "./ordinary-homeowner-schedule-a.js";
import { calculateOrdinaryW2WithHomeowner } from "@/engine/forms/form-1040-ordinary-w2-candidate.js";
import { calculateOrdinaryW2WithCashGift } from "@/engine/forms/form-1040-ordinary-w2-candidate.js";
import {renderRetirementBenefitsWorksheet} from "./ordinary-retirement-benefits-worksheet.js";
import {calculateOrdinaryW2WithRetirementBenefits} from "@/engine/forms/form-1040-ordinary-w2-candidate.js";
import { renderOrdinarySideBusinessAttachments, type SideBusinessTemplates } from "./ordinary-side-business-attachments.js";
import { calculateOrdinaryW2WithSideBusiness } from "@/engine/forms/form-1040-ordinary-w2-candidate.js";
import { SideBusinessRecords } from "@/engine/forms/ordinary-w2-side-business.js";
/** Private, complete-data paper packet. Spec: spec/federal/ordinary-w2-paper-1040.yaml. */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { calculateOrdinaryW2WithStudentLoan, calculateOrdinaryW2WithChildlessEic, calculateOrdinaryW2Form1040WithSaverCredit, calculateOrdinaryW2WithUnemployment, calculateHeadOfHouseholdChildForm1040, calculateJointTwoChildForm1040, calculateJointFamilyForm1040, calculateJointOrdinaryWageForm1040, calculateTwoOrdinaryW2Form1040, calculateOrdinaryW2WithBankInterest, calculateOrdinaryW2Form1040, calculateOrdinaryW2Form1040WithEducatorExpense, type OrdinaryW2Form1040Result } from "@/engine/forms/form-1040-ordinary-w2-candidate.js";
import { TaxpayerSchema, W2Schema } from "@/models/inputs.js";
import { d } from "@/utils/decimal.js";
import { renderQualifiedDividendWorksheet } from "./ordinary-qualified-dividend-worksheet.js";
import { calculateJointWageWithQualifiedDividend, calculateJointWagesWithBankInterest } from "@/engine/forms/form-1040-ordinary-w2-candidate.js";
import { calculateOrdinaryW2WithQualifiedDividends, calculateOrdinaryW2WithStockSale } from "@/engine/forms/form-1040-ordinary-w2-candidate.js";
import { renderOrdinaryBankInterestScheduleB, renderOrdinaryDividendScheduleB } from "./ordinary-bank-interest-schedule-b.js";
import { calculateOrdinaryW2WithSeniorDeduction, calculateOrdinaryW2WithOvertime } from "@/engine/forms/form-1040-ordinary-w2-candidate.js";
import { renderEnhancedSeniorSchedule1A, renderQualifiedOvertimeSchedule1A } from "./ordinary-qualified-overtime-schedule-1a.js";
import { renderOrdinaryChildlessEicSchedule3A } from "./ordinary-childless-eic-schedule-3a.js";
import { renderOrdinaryW2SaverCreditAttachments } from "./ordinary-w2-saver-credit-paper.js";
import { renderOrdinarySchedule1 } from "./single-educator-schedule-1.js";
import { confirmRefundWithoutBank, type RefundWithoutBank, confirmedEstimatedTaxCredit, confirmedSplitOverpayment, type OrdinaryW2CreditElection, readOrdinaryW2RefundElection, type OrdinaryW2RefundElection } from "./ordinary-w2-refund-election.js";
import { renderOrdinaryFamilyScheduleEic } from "./ordinary-family-schedule-eic.js";
import { renderOrdinaryFamilySchedule8812 } from "./ordinary-family-schedule-8812.js";
import { ordinary1040MonetaryPages, ordinary1040WidgetName } from "./ordinary-1040-monetary-fields.js";
import { officialPaperTextWriter } from "./official-paper-text.js";
import { flattenForm } from "./flatten-form.js";
import { removeTrustedTemplateLegacyFormData } from "./trusted-review-template-cleanup.js";

const blanks = {
  2025: "3d31c226df0d189ced80e039d01cf0f8820c1019681a0f0ca6264de277b7e982",
  2026: "b9c7d6f6027374fdd5dc4688bd9c8b1098084fabe719910aa2607c8e897ee2ef",
};
const year = z.union([z.literal(2025), z.literal(2026)]);
const text = z.string().trim().min(1);
const money = z.string().regex(/^\d+(?:\.\d{1,2})?$/u);
const paperFacts = z.object({
  taxYear: year, firstName: text, middleInitial: z.string().trim().max(1).optional(),
  lastName: text, ssn: z.string().regex(/^\d{9}$/u), street: text, apt: z.string().trim().optional(),
  city: text, state: z.string().regex(/^[A-Z]{2}$/u), zip: z.string().regex(/^\d{5}(?:-\d{4})?$/u),
  occupation: text, usMainHomeMoreThanHalfYear: z.boolean(), workAuthorizedAtFiling: z.boolean().optional(),
  digitalAssetAnswer: z.literal(false), presidentialElectionFund: z.boolean(), thirdPartyDesignee: z.literal(false),
  ipPinAssigned: z.literal(false), selfPrepared: z.literal(true),
});
const spousePaperFacts = paperFacts.pick({ firstName: true, middleInitial: true, lastName: true, ssn: true, occupation: true,
  usMainHomeMoreThanHalfYear: true, digitalAssetAnswer: true, ipPinAssigned: true, presidentialElectionFund: true,
}).extend({ workAuthorizedAtFiling: z.boolean().nullish() });
const originalW2Facts = z.object({
  sourceTaxYear: year, sourceReference: text, employeeSsn: z.string().regex(/^\d{9}$/u),
  employerEin: z.string().regex(/^\d{9}$/u), employerName: text, box1Wages: money,
  box2FederalWithholding: money, copyBConfirmed: z.literal(true),
});
const uploadedCopyB = paperFacts.extend({
  originalW2: originalW2Facts.extend({
    copyBDelivery: z.literal("uploaded-original"),
    copyBDocumentId: text, copyBDocumentSha256: z.string().regex(/^[a-f0-9]{64}$/u),
  }),
});
const separateCopyB = paperFacts.extend({
  originalW2: originalW2Facts.extend({
    copyBDelivery: z.literal("separate-paper"),
    paperStatutoryEmployee: z.literal(false),
    copyBDocumentId: z.never().optional(), copyBDocumentSha256: z.never().optional(),
  }),
});
// Other paper paths retain the unassigned-only schema until independently qualified.
const primaryPinMethod = { ipPinAssigned: z.boolean(), ipPinAtPrint: z.literal(true).optional() };
const singleUploadedCopyB = uploadedCopyB.extend(primaryPinMethod);
const singleSeparateCopyB = separateCopyB.extend(primaryPinMethod);
export interface PrivateFilingIpPin {
  digits: string;
  filingCalendarYearConfirmed: boolean;
}
function primaryPinForPrint(paper: { ipPinAssigned: boolean; ipPinAtPrint?: true }, value: PrivateFilingIpPin | undefined) {
  if (!paper.ipPinAssigned && !paper.ipPinAtPrint && value === undefined) return undefined;
  if (paper.ipPinAssigned && paper.ipPinAtPrint && typeof value?.digits === "string"
    && /^[0-9]{6}$/u.test(value.digits) && value.filingCalendarYearConfirmed === true) return value.digits;
  throw new Error("Confirm the private six-digit IP PIN issued for the calendar year you will file.");
}
const sourceIdentity = z.object({ taxpayer: TaxpayerSchema, w2: W2Schema });
const workpaperIdentity = z.object({ originalW2: z.object({ sourceReference: text }) });
const normalized = (value: string) => value.normalize("NFKC").trim().replace(/\s+/gu, " ").toUpperCase();
const pg = (number: 1 | 2, field: string) => `topmostSubform[0].Page${number}[0].${field}`;
export interface OrdinaryW2PaperFormInput {
  readonly sources: unknown;
  readonly workpaper: unknown;
  readonly paper: unknown;
  readonly template: Uint8Array;
  readonly observedThrough: string;
}

type WagePaperFormInput = OrdinaryW2PaperFormInput & { readonly refundElection?: OrdinaryW2RefundElection; readonly creditElection?: OrdinaryW2CreditElection; readonly withholdingReview?: unknown };

type SingleWagePrintInput = WagePaperFormInput & { readonly privateIpPin?: PrivateFilingIpPin; readonly refundWithoutBank?: RefundWithoutBank };

export interface OrdinaryW2PaperPacketInput extends SingleWagePrintInput {
  readonly copyB: Uint8Array;
}

function checkPaperForm(input: OrdinaryW2PaperFormInput, paper: Omit<z.infer<typeof paperFacts>, "ipPinAssigned"> & {
  ipPinAssigned: boolean;
  originalW2: z.infer<typeof uploadedCopyB>["originalW2"] | z.infer<typeof separateCopyB>["originalW2"];
}, jointSpouse?: z.infer<typeof spousePaperFacts>) {
  const { taxpayer, w2 } = sourceIdentity.parse(input.sources);
  const workpaper = workpaperIdentity.parse(input.workpaper);
  const name = [paper.firstName, paper.middleInitial].filter(Boolean).join(" ");
  const address = taxpayer.address;
  const original = paper.originalW2;
  if (paper.taxYear !== taxpayer.taxYear || original.sourceTaxYear !== paper.taxYear
      || (paper.taxYear === 2026 && paper.workAuthorizedAtFiling !== true)
      || normalized(name) !== normalized(taxpayer.primary.firstName) || normalized(paper.lastName) !== normalized(taxpayer.primary.lastName)
      || paper.ssn !== taxpayer.primary.ssn.replaceAll("-", "") || original.employeeSsn !== (jointSpouse && w2.accountHolder === "spouse" ? jointSpouse.ssn : paper.ssn)
      || original.employerEin !== w2.employer.ein.replaceAll("-", "") || normalized(original.employerName) !== normalized(w2.employer.name)
      || !d(original.box1Wages).eq(w2.wages) || !d(original.box2FederalWithholding).eq(w2.federalWithheld)
      || original.sourceReference !== workpaper.originalW2.sourceReference
      || (["street", "apt", "city", "state", "zip"] as const).some(k => normalized(paper[k] ?? "") !== normalized(address[k] ?? ""))) {
    throw new Error("Paper return facts must match the taxpayer, dated W-2 original and confirmed workpaper.");
  }
  const template = Uint8Array.from(input.template);
  if (bytesToHex(sha256(template)) !== blanks[paper.taxYear]) throw new Error("Unexpected Form 1040 revision.");

  return { paper, name, template, jointSpouse };
}

type PaperFormRendering = {
  paper: Omit<z.infer<typeof paperFacts>, "ipPinAssigned"> & { ipPinAssigned: boolean };
  name: string;
  template: Uint8Array;
  jointSpouse?: z.infer<typeof spousePaperFacts>;
  primaryIpPin?: string;
  confirmedRefundWithoutBank?: true;
  largeBalanceTreatment?: OrdinaryW2PenaltyTreatment;
};

async function renderPaperForm({ paper, name, template, jointSpouse, largeBalanceTreatment, primaryIpPin, confirmedRefundWithoutBank }: PaperFormRendering,
  result: OrdinaryW2Form1040Result, refundElection?: OrdinaryW2RefundElection, childRecords: ReturnType<typeof calculateJointFamilyForm1040>["childRecords"] = [], primaryAgeBox = false) {
  const refund = refundElection === undefined ? undefined
    : readOrdinaryW2RefundElection(refundElection, paper.taxYear, result.lines["35a"]);
  if ((result.lines["34"] !== undefined && result.lines["36"] === undefined && !refund && !confirmedRefundWithoutBank) || (d(result.lines["37"]).gte(1000) && !largeBalanceTreatment)) {
    throw new Error("This paper return requires separate refund or estimated-payment instructions.");
  }
  const doc = await PDFDocument.load(template);
  removeTrustedTemplateLegacyFormData(doc);
  const form = doc.getForm();
  const write = await officialPaperTextWriter(doc);
  for (const [id, value] of Object.entries({
    ...(jointSpouse ? { f1_17: [jointSpouse.firstName, jointSpouse.middleInitial].filter(Boolean).join(" "),
      f1_18: jointSpouse.lastName, f1_19: jointSpouse.ssn } : {}),
    f1_14: name, f1_15: paper.lastName, f1_16: paper.ssn, "Address_ReadOrder[0].f1_20": paper.street,
    "Address_ReadOrder[0].f1_21": paper.apt, "Address_ReadOrder[0].f1_22": paper.city,
    "Address_ReadOrder[0].f1_23": paper.state, "Address_ReadOrder[0].f1_24": paper.zip,
  })) if (value) write(pg(1, id + "[0]"), value);
  write(pg(2, paper.taxYear === 2026 ? "f2_45[0]" : "f2_40[0]"), paper.occupation);
  if (primaryIpPin) write(pg(2, paper.taxYear === 2026 ? "f2_46[0]" : "f2_41[0]"), primaryIpPin);
  for (const [index, child] of childRecords.entries()) {
    const field = (row: number, id: string) => pg(1, `Table_Dependents[0].Row${row}[0].${id}[0]`);
    const dependentBox = (row: number, id: number) => form.getCheckBox(field(row, `Dependent${index+1}[0].c1_${id}`)).check();
    const shift = paper.taxYear === 2026 ? 2 : 0;
    write(field(1, `f1_${31+index}`), child.firstName);
    write(field(2, `f1_${35+index}`), child.lastName);
    write(field(3, `f1_${39+index}`), child.ssn);
    write(field(4, `f1_${43+index}`), child.relationship);
    dependentBox(5, 12 + 2*index + shift);
    dependentBox(5, 13 + 2*index + shift);
    if (child.fullTimeStudent) dependentBox(6, 20 + 2*index + shift);
    if (child.permanentlyDisabled) dependentBox(6, 21 + 2*index + shift);
    dependentBox(7, 28 + index + shift);
  }
  const status = jointSpouse ? "c1_8[1]" : "c1_8[0]";
  const statusField = childRecords.length && !jointSpouse ? (paper.taxYear === 2026 ? "HOH-QSS_ReadOrder[0].c1_8[0]" : "c1_8[0]")
    : paper.taxYear === 2026 ? status : "Checkbox_ReadOrder[0]." + status;
  form.getCheckBox(pg(1, statusField)).check();
  if (jointSpouse) {
    write(pg(2, paper.taxYear === 2026 ? "f2_47[0]" : "f2_42[0]"), jointSpouse.occupation);
    if (jointSpouse.presidentialElectionFund) form.getCheckBox(pg(1, "c1_7[0]")).check();
    if (paper.taxYear === 2026) form.getCheckBox(pg(1, "c1_12[0]")).check();
  }
  form.getCheckBox(pg(1, "c1_10[1]")).check(); // Digital assets: No.
  if (result.scheduleDNotRequired) form.getCheckBox(pg(1, paper.taxYear === 2025 ? "c1_43[0]" : "c1_45[0]")).check();
  if (paper.taxYear === 2026) form.getCheckBox(pg(1, "c1_11[0]")).check(); // Taxpayer work authorization: Yes.
  if (result.noChildEicDueToAge) form.getCheckBox(pg(2, "c2_13[0]")).check();
  if (result.primaryClaimedAsDependent) form.getCheckBox(pg(2, "c2_1[0]")).check();
  if (primaryAgeBox) form.getCheckBox(pg(2, "c2_5[0]")).check();
  if (result.primaryBlind) form.getCheckBox(pg(2, "c2_6[0]")).check();
  if (paper.usMainHomeMoreThanHalfYear && (!jointSpouse || jointSpouse.usMainHomeMoreThanHalfYear)) form.getCheckBox(pg(1, "c1_5[0]")).check();
  if (paper.presidentialElectionFund) form.getCheckBox(pg(1, "c1_6[0]")).check();
  form.getCheckBox(pg(2, paper.taxYear === 2026 ? "c2_16[1]" : "c2_17[1]")).check();
  for (const [page, cells] of ordinary1040MonetaryPages(paper.taxYear)) {
    for (const [line, field] of Object.entries(cells)) {
      const amount = result.lines[line as keyof typeof result.lines];
      if (line === "32b") {
        if (![result.lines["27a"], result.lines["29"]].some(value => d(value).gt(0))) continue;
        if (amount === undefined) throw new Error("Missing Form 1040 line 32b for a refundable credit.");
      }
      if (amount === undefined) continue;
      if (line === "23" && (!amount || amount === "0")) continue;
      if (["25b", "27a", "28", "29"].includes(line) && (!amount || !d(amount).gt(0))) continue;
      write(ordinary1040WidgetName(page, field), amount.startsWith("-") ? `(${amount.slice(1)})` : amount);
    }
  }
  if (refund) {
    const final2025 = paper.taxYear === 2025;
    write(pg(2, final2025 ? "RoutingNo[0].f2_32[0]" : "RoutingNo[0].f2_37[0]"), refund.routingNumber);
    write(pg(2, final2025 ? "AccountNo[0].f2_33[0]" : "AccountNo[0].f2_38[0]"), refund.accountNumber);
    const accountTypeBox = final2025 ? "c2_16" : "c2_15";
    form.getCheckBox(pg(2, accountTypeBox + (refund.accountType === "checking" ? "[0]" : "[1]"))).check();
  }
  await flattenForm(form, { requireCurrentAppearances: true });
  return { form1040: await doc.save(), lines: result.lines, authority: result.authority,
    ...(largeBalanceTreatment === "irs-bill" && { irsMayBillPenalty: true as const }) };
}

function renderSingleWagePaper(input: SingleWagePrintInput, checked: ReturnType<typeof checkPaperForm> & { primaryIpPin?: string }) {
  const result = calculateOrdinaryW2Form1040(input.sources, input.workpaper, input.observedThrough);
  const workpaper = input.workpaper as { canonicalInputSha256: string; dependentStudent?: unknown; traditional401k?: unknown; minimumTax?: unknown };
  const otherWageWorkpapers = workpaper.dependentStudent || workpaper.traditional401k || workpaper.minimumTax;
  if (checked.primaryIpPin && otherWageWorkpapers) throw new Error("Private IP PIN entry is available for a single ordinary W-2 without additional federal workpapers.");
  if (input.refundWithoutBank !== undefined) {
    if (input.refundElection !== undefined || input.creditElection !== undefined) {
      throw new Error("Choose only one way to receive or apply this refund.");
    }
    confirmRefundWithoutBank(input.refundWithoutBank, result.taxYear, result.lines["35a"]);
    return renderPaperForm({ ...checked, confirmedRefundWithoutBank: true }, result);
  }
  if (input.creditElection?.refundRemainder) {
    const { credit, refund } = confirmedSplitOverpayment(input.creditElection, result.taxYear, result.lines["34"]);
    if (!input.refundElection || result.lines["35a"] !== undefined) throw new Error("Confirm a single deposit for the remainder of the overpayment.");
    return renderPaperForm(checked, { ...result, lines: { ...result.lines, "35a": refund, "36": credit } }, input.refundElection);
  }
  if (input.creditElection !== undefined) {
    if (input.refundElection !== undefined || result.lines["35a"] !== undefined) {
      throw new Error("The same overpayment cannot be refunded and fully applied to estimated tax.");
    }
    const credit = confirmedEstimatedTaxCredit(input.creditElection, result.taxYear, result.lines["34"]);
    return renderPaperForm(checked, { ...result, lines: { ...result.lines, "36": credit } });
  }
  let largeBalanceTreatment: OrdinaryW2PenaltyTreatment | undefined;
  if (d(result.lines["37"]).gte(1000)) {
    if (otherWageWorkpapers) {
      throw new Error("Estimated tax review for this wage return is unavailable.", { cause: "unsupported-wage-penalty-treatment" });
    }
    largeBalanceTreatment = ordinaryW2PenaltyTreatment(result, checked.paper.originalW2.box2FederalWithholding, workpaper.canonicalInputSha256, input.withholdingReview);
    if (!largeBalanceTreatment) throw new Error("Review estimated payments, your prior filing status and your withholding method for this balance.", { cause: "ordinary-w2-withholding-review" });
  }
  return renderPaperForm({ ...checked, largeBalanceTreatment }, result, input.refundElection);
}

/** Prepare the private specimen for a taxpayer who will attach their own physical Copy B. */
export async function prepareOrdinaryW2PaperSpecimen(input: SingleWagePrintInput) {
  const paper = singleSeparateCopyB.parse(input.paper);
  const checked = { ...checkPaperForm(input, paper), primaryIpPin: primaryPinForPrint(paper, input.privateIpPin) };
  return { ...await renderSingleWagePaper(input, checked), copyBDelivery: paper.originalW2.copyBDelivery };
}

/** Prepare the private Form 1040 and the verified, unchanged employee Copy B. */
export async function prepareOrdinaryW2PaperPacket(input: OrdinaryW2PaperPacketInput) {
  const paper = singleUploadedCopyB.parse(input.paper);
  const checked = { ...checkPaperForm(input, paper), primaryIpPin: primaryPinForPrint(paper, input.privateIpPin) };
  const employeeCopyB = await verifiedCopyB(input.copyB, paper.originalW2.copyBDocumentSha256);
  return { ...await renderSingleWagePaper(input, checked), employeeCopyB };
}

async function verifiedCopyB(bytes: Uint8Array, expectedSha256: string) {
  const employeeCopyB = Uint8Array.from(bytes);
  if (bytesToHex(sha256(employeeCopyB)) !== expectedSha256) throw new Error("The confirmed W-2 Copy B has changed.");
  const originalDocument = await PDFDocument.load(employeeCopyB);
  if (originalDocument.getPageCount() !== 1) throw new Error("Choose the single employee Copy B page confirmed for this workpaper.");
  return employeeCopyB;
}

const paperOriginal = z.discriminatedUnion("copyBDelivery", [uploadedCopyB.shape.originalW2, separateCopyB.shape.originalW2]);
const twoStatementPaper = paperFacts.extend({ originalW2s: z.tuple([paperOriginal, paperOriginal]) });

export async function prepareTwoOrdinaryW2PaperPacket(input: WagePaperFormInput & {
  copyBs: readonly [Uint8Array | undefined, Uint8Array | undefined]; scheduleBTemplate?: Uint8Array;
}) {
  const result = calculateTwoOrdinaryW2Form1040(input.sources, input.workpaper, input.observedThrough);
  const sources = z.object({ taxpayer: TaxpayerSchema, w2s: z.tuple([W2Schema, W2Schema]) }).parse(input.sources);
  const reference = workpaperIdentity.shape.originalW2;
  const workpaper = z.object({ originalW2s: z.tuple([reference, reference]), twoTraditional401kPlans: z.object({}).optional() }).parse(input.workpaper);
  const { originalW2s, ...paper } = twoStatementPaper.parse(input.paper);
  const [first, second] = originalW2s;
  if (workpaper.twoTraditional401kPlans && originalW2s.some(original => original.copyBDelivery !== "uploaded-original")) {
    throw new Error("Both original W-2 Copy Bs are required for the 2026 two-plan packet.");
  }
  if (first.copyBDelivery === "uploaded-original" && second.copyBDelivery === "uploaded-original" &&
      (first.copyBDocumentId === second.copyBDocumentId || first.copyBDocumentSha256 === second.copyBDocumentSha256)) {
    throw new Error("Confirm a distinct employee Copy B from each employer.");
  }
  const checked = originalW2s.map((originalW2, index) => checkPaperForm({
    ...input, sources: { taxpayer: sources.taxpayer, w2: sources.w2s[index] },
    workpaper: { originalW2: workpaper.originalW2s[index] },
  }, { ...paper, originalW2 }));
  async function copyAt(index: 0 | 1) {
    const original = originalW2s[index];
    const bytes = input.copyBs[index];
    if (original.copyBDelivery === "separate-paper") {
      if (bytes) throw new Error("Attach the separately confirmed paper Copy B.");
      return undefined;
    }
    if (!bytes) throw new Error("The confirmed W-2 Copy B is missing.");
    return verifiedCopyB(bytes, original.copyBDocumentSha256);
  }
  const employeeCopyBs = await Promise.all([copyAt(0), copyAt(1)]);
  const interest = result.lines["2b"];
  const scheduleB = interest === undefined ? undefined : await renderOrdinaryBankInterestScheduleB(
    input.sources, checked[0].name + " " + paper.lastName, paper.ssn, interest, input.scheduleBTemplate);
  return { ...await renderPaperForm(checked[0], result, input.refundElection), employeeCopyBs, scheduleB };
}

export async function prepareJointEducationPaperPacket(input: WagePaperFormInput & {
  copyBs:readonly (Uint8Array|undefined)[]; schedule3Template:Uint8Array;form8863Template:Uint8Array;schedule3ATemplate?:Uint8Array;
}) {
  const result=calculateOrdinaryEducationReturn(input.sources,input.workpaper,input.observedThrough);
  if (!result.tuition.jointStudent) throw new Error("Match both spouses to the joint school records.");
  const [packet,attachments,schedule3A]=await Promise.all([
    renderJointPacket(input,result.form1040),renderLlcAttachments(result,input.schedule3Template,input.form8863Template),
    result.schedule3A ? renderOrdinaryChildlessEicSchedule3A(input.schedule3ATemplate,result.returnName,result.returnSsn,result.schedule3A):undefined,
  ]);
  return {...packet,...attachments,schedule3A};
}

export async function prepareJointOrdinaryWagePaperPacket(input: WagePaperFormInput & {
  copyBs: readonly (Uint8Array | undefined)[];
}) {
  const result = calculateJointOrdinaryWageForm1040(input.sources, input.workpaper, input.observedThrough);
  return renderJointPacket(input, result);
}

function jointScheduleIdentity(raw: unknown) {
  const { taxpayer } = z.object({ taxpayer: TaxpayerSchema }).parse(raw);
  if (!taxpayer.spouse) throw new Error("Missing joint spouse.");
  const names = [taxpayer.primary, taxpayer.spouse].map(person => `${person.firstName} ${person.lastName}`).join(" & ");
  return { names, primarySsn: taxpayer.primary.ssn.replaceAll("-", "") };
}

export async function prepareJointWagesWithInterestPaperPacket(input: WagePaperFormInput & {
  copyBs: readonly (Uint8Array | undefined)[]; scheduleBTemplate?: Uint8Array;
}) {
  const result = calculateJointWagesWithBankInterest(input.sources, input.workpaper, input.observedThrough);
  const interest = result.lines["2b"];
  if (interest === undefined) throw new Error("Missing joint return interest on Form 1040 line 2b.");
  const packet = await renderJointPacket(input, result);
  const { names, primarySsn } = jointScheduleIdentity(input.sources);
  const scheduleB = await renderOrdinaryBankInterestScheduleB(input.sources, names, primarySsn, interest, input.scheduleBTemplate);
  return { ...packet, scheduleB };
}

export async function prepareJointWageWithQualifiedDividendPacket(input: WagePaperFormInput & {
  copyBs: readonly (Uint8Array | undefined)[]; scheduleBTemplate?: Uint8Array;
}) {
  const result = calculateJointWageWithQualifiedDividend(input.sources, input.workpaper, input.observedThrough);
  if (!result.dividendWorksheet || result.lines["3b"] === undefined) {
    throw new Error("Missing the joint qualified dividend tax worksheet or Form 1040 line 3b.");
  }
  const packet = await renderJointPacket(input, result);
  const { names, primarySsn } = jointScheduleIdentity(input.sources);
  const [scheduleB, dividendWorksheet] = await Promise.all([
    renderOrdinaryDividendScheduleB(input.sources, names, primarySsn, result.lines["3b"], input.scheduleBTemplate),
    renderQualifiedDividendWorksheet(result.taxYear, names, result.dividendWorksheet),
  ]);
  return { ...packet, scheduleB, dividendWorksheet };
}

export async function prepareJointFamilyPaperPacket(input: WagePaperFormInput & {
  copyBs: readonly (Uint8Array | undefined)[]; schedule8812Template: Uint8Array;
  form2441Template?: Uint8Array; schedule3Template?: Uint8Array; scheduleBTemplate?: Uint8Array; scheduleEicTemplate?: Uint8Array; schedule3ATemplate?: Uint8Array;
}) {
  const two = input.workpaper && typeof input.workpaper === "object" && "secondChildRecord" in input.workpaper;
  const { form1040, schedule8812, childRecords, daycare, familyCredits } = (two ? calculateJointTwoChildForm1040 : calculateJointFamilyForm1040)(input.sources, input.workpaper, input.observedThrough);
  const packet = await renderJointPacket(input, form1040, childRecords);
  const { names, primarySsn } = jointScheduleIdentity(input.sources);
  const [schedule, careAttachments, scheduleB, scheduleEic, schedule3A] = await Promise.all([
    renderOrdinaryFamilySchedule8812(input.schedule8812Template, form1040.taxYear, names, primarySsn, schedule8812, Boolean(familyCredits)),
    daycare && renderDaycareAttachments(form1040.taxYear, names, primarySsn, daycare, input.form2441Template, input.schedule3Template),
    form1040.lines["2b"] === undefined ? undefined : renderOrdinaryBankInterestScheduleB(input.sources, names, primarySsn, form1040.lines["2b"], input.scheduleBTemplate),
    familyCredits && renderOrdinaryFamilyScheduleEic(input.scheduleEicTemplate, form1040.taxYear, names, primarySsn, childRecords[0], familyCredits.months),
    familyCredits?.schedule3A && renderOrdinaryChildlessEicSchedule3A(input.schedule3ATemplate, names, primarySsn, familyCredits.schedule3A),
  ]);
  return { ...packet, ...careAttachments, schedule8812: schedule, scheduleB, scheduleEic, schedule3A };
}

export async function prepareHeadOfHouseholdChildPacket(input: WagePaperFormInput & {
  copyBs: readonly (Uint8Array | undefined)[]; schedule8812Template: Uint8Array; scheduleEicTemplate?: Uint8Array; schedule3ATemplate?: Uint8Array; form2441Template?: Uint8Array; schedule3Template?: Uint8Array;
}) {
  const { form1040, schedule8812, childRecords, familyCredits, daycare } = calculateHeadOfHouseholdChildForm1040(input.sources, input.workpaper, input.observedThrough);
  const { taxpayer, w2s: [w2] } = z.object({ taxpayer: TaxpayerSchema, w2s: z.tuple([W2Schema]) }).parse(input.sources);
  const { originalW2s: [proof] } = z.object({ originalW2s: z.tuple([workpaperIdentity.shape.originalW2]) }).parse(input.workpaper);
  const { originalW2s: [originalW2], ...identity } = paperFacts.extend({ spouse: z.never().optional(), originalW2s: z.tuple([paperOriginal]) }).parse(input.paper);
  if (!identity.usMainHomeMoreThanHalfYear || input.copyBs.length !== 1) throw new Error("Confirm the original W-2 and the qualifying shared home.");
  const checked = checkPaperForm({ ...input, sources: { taxpayer, w2 }, workpaper: { originalW2: proof } }, { ...identity, originalW2 });
  const bytes = input.copyBs[0];
  if ((originalW2.copyBDelivery === "uploaded-original") !== Boolean(bytes)) throw new Error("Reconcile the wage statement attachment.");
  const copy = bytes && originalW2.copyBDelivery === "uploaded-original" ? await verifiedCopyB(bytes, originalW2.copyBDocumentSha256) : undefined;
  const name = checked.name + " " + identity.lastName;
  const [schedule, scheduleEic, schedule3A] = await Promise.all([
    renderOrdinaryFamilySchedule8812(input.schedule8812Template, form1040.taxYear, name, identity.ssn, schedule8812, Boolean(familyCredits)),
    familyCredits && renderOrdinaryFamilyScheduleEic(input.scheduleEicTemplate, form1040.taxYear, name, identity.ssn, childRecords[0], familyCredits.months),
    familyCredits?.schedule3A && renderOrdinaryChildlessEicSchedule3A(input.schedule3ATemplate, name, identity.ssn, familyCredits.schedule3A),
  ]);
  const careAttachments = daycare && await renderDaycareAttachments(form1040.taxYear, name, identity.ssn, daycare, input.form2441Template, input.schedule3Template);
  return { ...await renderPaperForm(checked, form1040, input.refundElection, childRecords), ...careAttachments, employeeCopyBs: [copy], schedule8812: schedule, scheduleEic, schedule3A };
}

async function renderJointPacket(input: WagePaperFormInput & { copyBs: readonly (Uint8Array | undefined)[] }, result: OrdinaryW2Form1040Result,
  childRecords: ReturnType<typeof calculateJointFamilyForm1040>["childRecords"] = []) {
  const sources = z.object({ taxpayer: TaxpayerSchema, w2s: z.array(W2Schema) }).parse(input.sources);
  const originals = z.object({ originalW2s: z.array(workpaperIdentity.shape.originalW2) }).parse(input.workpaper).originalW2s;
  const { originalW2s, spouse, ...identity } = paperFacts.extend({ originalW2s: z.array(paperOriginal).min(1).max(2),
    spouse: spousePaperFacts }).parse(input.paper);
  const taxpayerSpouse = sources.taxpayer.spouse;
  if (childRecords.length && (!identity.usMainHomeMoreThanHalfYear || !spouse.usMainHomeMoreThanHalfYear)) throw new Error("Confirm the shared U.S. home for the joint family.");
  const uploads = originalW2s.filter(w2 => w2.copyBDelivery === "uploaded-original");
  if (!taxpayerSpouse || normalized([spouse.firstName, spouse.middleInitial].filter(Boolean).join(" ")) !== normalized(taxpayerSpouse.firstName) ||
      normalized(spouse.lastName) !== normalized(taxpayerSpouse.lastName) || spouse.ssn !== taxpayerSpouse.ssn.replaceAll("-", "") ||
      (identity.taxYear === 2026 && spouse.workAuthorizedAtFiling !== true) || originalW2s.length !== sources.w2s.length ||
      originalW2s.length !== input.copyBs.length || new Set(uploads.map(w2 => w2.copyBDocumentId)).size !== uploads.length ||
      new Set(uploads.map(w2 => w2.copyBDocumentSha256)).size !== uploads.length) throw new Error("Match both spouses and each original W-2 before printing.");
  const checked = originalW2s.map((originalW2, index) => checkPaperForm({
    ...input, sources: { taxpayer: sources.taxpayer, w2: sources.w2s[index] }, workpaper: { originalW2: originals[index] },
  }, { ...identity, originalW2 }, spouse));
  const employeeCopyBs = await Promise.all(originalW2s.map(async (original, index) => {
    const bytes = input.copyBs[index];
    if (original.copyBDelivery === "separate-paper" && !bytes) return undefined;
    if (original.copyBDelivery !== "uploaded-original" || !bytes) throw new Error("Reconcile each W-2 attachment against its delivery choice.");
    return verifiedCopyB(bytes, original.copyBDocumentSha256);
  }));
  return { ...await renderPaperForm(checked[0], result, input.refundElection, childRecords), employeeCopyBs };
}

const coveredStockScheduleDHashes = {
  2025: "90564c8b7e49280363612639b804d113ebedb516c2e87c70649f29c844da1d2e",
  2026: "0df9af0711964b3198ea04bb0037b29d6afa85578a671553daed46251630b5f1",
};

export async function prepareCoveredStockSalePaperPacket(input: WagePaperFormInput & { copyB?: Uint8Array; scheduleDTemplate?: Uint8Array }) {
  const paper = z.union([uploadedCopyB, separateCopyB]).parse(input.paper);
  const checked = checkPaperForm(input, paper);
  const { form1040, scheduleD } = calculateOrdinaryW2WithStockSale(input.sources, input.workpaper, input.observedThrough);
  if (!input.scheduleDTemplate || bytesToHex(sha256(input.scheduleDTemplate)) !== coveredStockScheduleDHashes[paper.taxYear]) {
    throw new Error("Load the verified annual Schedule D for the covered stock sale.");
  }
  const reportedGain = d(scheduleD.gain).gt(0);
  const worksheetRows = form1040.dividendWorksheet;
  if (reportedGain && !worksheetRows?.length) throw new Error("The capital gain tax worksheet is required for this return.");
  const doc = await PDFDocument.load(input.scheduleDTemplate);
  removeTrustedTemplateLegacyFormData(doc);
  const write = await officialPaperTextWriter(doc);
  const fields = SCHEDULE_D_FIELDS;
  const name = checked.name + " " + paper.lastName;
  write(fields.name, name);
  write(fields.ssn, paper.ssn);
  write(fields.line8aProceeds, scheduleD.proceeds);
  write(fields.line8aCostBasis, scheduleD.costBasis);
  const loss = d(scheduleD.gain).lt(0);
  const gainOrLoss = loss ? `(${scheduleD.gain.slice(1)})` : scheduleD.gain;
  write(fields.line8aGainLoss, gainOrLoss);
  write(fields.line15, gainOrLoss);
  write(fields.line16, gainOrLoss);
  if (loss) write(fields.line21, scheduleD.gain.slice(1)); // The annual blank already prints parentheses.
  const form = doc.getForm();
  form.getCheckBox(fields.qofDispositionNo).check();
  for (const field of reportedGain ? [fields.line17Yes, fields.line20Yes] : [fields.line22No]) form.getCheckBox(field).check();
  await flattenForm(form, { requireCurrentAppearances: true });
  const [packet, employeeCopyB, dividendWorksheet, scheduleBytes] = await Promise.all([
    renderPaperForm(checked, form1040, input.refundElection), originalAttachment(paper.originalW2, input.copyB),
    worksheetRows?.length ? renderQualifiedDividendWorksheet(paper.taxYear, name, worksheetRows) : undefined, doc.save(),
  ]);
  return { ...packet, employeeCopyB, dividendWorksheet, scheduleD: scheduleBytes };
}

export async function prepareOrdinaryQualifiedDividendPaperPacket(input: WagePaperFormInput & {copyB?: Uint8Array; scheduleBTemplate?: Uint8Array}) {
  const paper = z.union([uploadedCopyB, separateCopyB]).parse(input.paper);
  const checked = checkPaperForm(input, paper);
  const result = calculateOrdinaryW2WithQualifiedDividends(input.sources, input.workpaper, input.observedThrough);
  const employeeCopyB = await originalAttachment(paper.originalW2, input.copyB);
  const dividendWorksheet = result.dividendWorksheet?.length
    ? await renderQualifiedDividendWorksheet(paper.taxYear, checked.name + " " + paper.lastName, result.dividendWorksheet) : undefined;
  const scheduleB = await renderOrdinaryDividendScheduleB(input.sources, checked.name + " " + paper.lastName, paper.ssn, result.lines["3b"], input.scheduleBTemplate, result.lines["2b"]);
  return {...await renderPaperForm(checked, result, input.refundElection), employeeCopyB, dividendWorksheet, scheduleB};
}

export async function prepareOrdinaryBankInterestPaperPacket(input: WagePaperFormInput & { copyB?: Uint8Array; scheduleBTemplate?: Uint8Array; schedule1Template?: Uint8Array }) {
  const paper = z.union([uploadedCopyB, separateCopyB]).parse(input.paper);
  const checked = checkPaperForm(input, paper);
  const result = calculateOrdinaryW2WithBankInterest(input.sources, input.workpaper, input.observedThrough);
  const employeeCopyB = await originalAttachment(paper.originalW2, input.copyB);
  const name = [checked.name, paper.lastName].join(" ");
  if (result.schedule1 && !input.schedule1Template) throw new Error("Restore the official annual Schedule 1 for the bank CD penalty.");
  const schedule1 = result.schedule1 && input.schedule1Template
    ? await renderOrdinarySchedule1(input.schedule1Template, paper.taxYear, name, paper.ssn, {form1040: result, schedule1: result.schedule1}) : undefined;
  const scheduleB = await renderOrdinaryBankInterestScheduleB(input.sources, name, paper.ssn, result.lines["2b"]!, input.scheduleBTemplate);
  return { ...await renderPaperForm(checked, result, input.refundElection), employeeCopyB, scheduleB, schedule1 };
}

async function originalAttachment(original: z.infer<typeof paperOriginal>, bytes?: Uint8Array) {
  if (original.copyBDelivery === "uploaded-original") {
    if (!bytes) throw new Error("The confirmed W-2 Copy B is missing.");
    return verifiedCopyB(bytes, original.copyBDocumentSha256);
  }
  if (bytes) throw new Error("Attach the separately confirmed paper Copy B.");
  return undefined;
}

type Schedule1PaperInput = WagePaperFormInput & { schedule1Template: Uint8Array; copyB?: Uint8Array };

async function schedule1PaperPacket(input: Schedule1PaperInput, calculation: Parameters<typeof renderOrdinarySchedule1>[4]) {
  const paper = z.union([uploadedCopyB, separateCopyB]).parse(input.paper);
  const checked = checkPaperForm(input, paper);
  const [return1040, schedule1, employeeCopyB] = await Promise.all([
    renderPaperForm(checked, calculation.form1040, input.refundElection),
    renderOrdinarySchedule1(input.schedule1Template, paper.taxYear, [checked.name, paper.lastName].join(" "), paper.ssn, calculation),
    originalAttachment(paper.originalW2, input.copyB),
  ]);
  return { ...return1040, schedule1, employeeCopyB, copyBDelivery: paper.originalW2.copyBDelivery };
}

function check2025RetirementPaper(input: { taxpayer: unknown; paper: unknown; template: Uint8Array }) {
  const paper = paperFacts.parse(input.paper);
  const taxpayer = TaxpayerSchema.parse(input.taxpayer);
  const name = [paper.firstName, paper.middleInitial].filter(Boolean).join(" ");
  if (paper.taxYear !== 2025 || paper.taxYear !== taxpayer.taxYear ||
      normalized(name) !== normalized(taxpayer.primary.firstName) ||
      normalized(paper.lastName) !== normalized(taxpayer.primary.lastName) ||
      paper.ssn !== taxpayer.primary.ssn.replaceAll("-", "") ||
      (["street", "apt", "city", "state", "zip"] as const).some(key => normalized(paper[key] ?? "") !== normalized(taxpayer.address[key] ?? ""))) {
    throw new Error("Confirm that this paper return belongs to the current taxpayer and tax year.");
  }
  const template = Uint8Array.from(input.template);
  if (bytesToHex(sha256(template)) !== blanks[2025]) throw new Error("Unexpected Form 1040 revision.");
  return { paper, name, template };
}

/** Spec: spec/federal/ordinary-single-senior-retiree-paper.yaml */
export async function prepareSingleSeniorRetireePaperForms(input: {
  sources: Parameters<typeof calculateOrdinarySeniorRetiree>[0];
  paper: unknown;
  template: Uint8Array;
  schedule1ATemplate: Uint8Array;
  refundElection?: OrdinaryW2RefundElection;
  refundWithoutBank?: RefundWithoutBank;
}) {
  const { paper, name, template } = check2025RetirementPaper({ ...input, taxpayer: input.sources.taxpayer });
  const { form1040, worksheet, senior } = calculateOrdinarySeniorRetiree(input.sources);
  if (input.refundWithoutBank) confirmRefundWithoutBank(input.refundWithoutBank, 2025, form1040.lines["35a"]);
  const taxpayerName = [name, paper.lastName].join(" ");
  const [form, schedule1A, benefitsWorksheet] = await Promise.all([
    renderPaperForm({ paper, name, template, confirmedRefundWithoutBank: input.refundWithoutBank ? true : undefined },
      form1040, input.refundElection, [], true),
    renderEnhancedSeniorSchedule1A(2025, input.schedule1ATemplate, taxpayerName, paper.ssn, senior),
    renderRetirementBenefitsWorksheet(2025, taxpayerName, worksheet),
  ]);
  return { ...form, schedule1A, benefitsWorksheet };
}

/** Spec: spec/federal/ordinary-social-security-only-refund.yaml */
export async function prepareSocialSecurityOnlyRefundPaperForms(input: {
  sources: { taxpayer: unknown };
  paper: unknown;
  template: Uint8Array;
  schedule1ATemplate?: Uint8Array;
  refundElection?: OrdinaryW2RefundElection;
  refundWithoutBank?: RefundWithoutBank;
}) {
  const { paper, name, template } = check2025RetirementPaper({ ...input, taxpayer: input.sources.taxpayer });
  const { form1040, worksheet, schedule1A, seniorAge } = calculateOrdinarySocialSecurityOnlyRefund(input.sources);
  if (input.refundElection && input.refundWithoutBank) throw new Error("Choose one refund method.");
  if (input.refundWithoutBank) confirmRefundWithoutBank(input.refundWithoutBank, 2025, form1040.lines["35a"]);
  if (schedule1A && !input.schedule1ATemplate) throw new Error("Load the official Schedule 1-A for this return.");
  const senior = schedule1A && {
    magi: schedule1A.magi, excess: d(0), reduction: schedule1A.seniorPhaseoutReduction, allowed: schedule1A.seniorDeduction,
  };
  const taxpayerName = [name, paper.lastName].join(" ");
  const [form, schedule, benefitsWorksheet] = await Promise.all([
    renderPaperForm({ paper, name, template, confirmedRefundWithoutBank: input.refundWithoutBank ? true : undefined },
      form1040, input.refundElection, [], seniorAge),
    senior && input.schedule1ATemplate && renderEnhancedSeniorSchedule1A(2025, input.schedule1ATemplate, taxpayerName, paper.ssn, senior),
    renderRetirementBenefitsWorksheet(2025, taxpayerName, worksheet),
  ]);
  return { ...form, schedule1A: schedule, benefitsWorksheet };
}

export async function prepareRetirementBenefitsPaperPacket(input:WagePaperFormInput & {schedule1ATemplate?:Uint8Array;copyB?:Uint8Array}) {
  const paper=z.union([uploadedCopyB,separateCopyB]).parse(input.paper);
  const checked=checkPaperForm(input,paper);
  const {form1040,worksheet,senior}=calculateOrdinaryW2WithRetirementBenefits(input.sources,input.workpaper,input.observedThrough);
  if(senior && !input.schedule1ATemplate) throw new Error("Restore the official senior deduction Schedule 1-A.");
  const name=[checked.name,paper.lastName].join(" ");
  const [form,employeeCopyB,benefitsWorksheet,schedule1A]=await Promise.all([
    renderPaperForm(checked,form1040,input.refundElection,[],Boolean(senior)), originalAttachment(paper.originalW2,input.copyB),
    renderRetirementBenefitsWorksheet(paper.taxYear,name,worksheet),
    senior && input.schedule1ATemplate ? renderEnhancedSeniorSchedule1A(paper.taxYear,input.schedule1ATemplate,name,paper.ssn,senior) : undefined,
  ]);
  return {...form,employeeCopyB,benefitsWorksheet,schedule1A,copyBDelivery:paper.originalW2.copyBDelivery};
}

export async function prepareOrdinaryW2SeniorPaperPacket(input: WagePaperFormInput & { schedule1ATemplate: Uint8Array; copyB?: Uint8Array }) {
  const paper = z.union([uploadedCopyB, separateCopyB]).parse(input.paper);
  const checked = checkPaperForm(input, paper);
  const { form1040, senior } = calculateOrdinaryW2WithSeniorDeduction(input.sources, input.workpaper, input.observedThrough);
  const [return1040, employeeCopyB, schedule1A] = await Promise.all([
    renderPaperForm(checked, form1040, input.refundElection, [], true), originalAttachment(paper.originalW2, input.copyB),
    renderEnhancedSeniorSchedule1A(paper.taxYear, input.schedule1ATemplate, [checked.name, paper.lastName].join(" "), paper.ssn, senior),
  ]);
  return { ...return1040, employeeCopyB, schedule1A, copyBDelivery: paper.originalW2.copyBDelivery };
}

export async function prepareOrdinaryW2OvertimePaperPacket(input: WagePaperFormInput & { schedule1ATemplate: Uint8Array; copyB?: Uint8Array }) {
  const paper = z.union([uploadedCopyB, separateCopyB]).parse(input.paper);
  const checked = checkPaperForm(input, paper);
  const { form1040, overtime } = calculateOrdinaryW2WithOvertime(input.sources, input.workpaper, input.observedThrough);
  const [return1040, employeeCopyB, schedule1A] = await Promise.all([
    renderPaperForm(checked, form1040, input.refundElection), originalAttachment(paper.originalW2, input.copyB),
    renderQualifiedOvertimeSchedule1A(paper.taxYear, input.schedule1ATemplate, [checked.name, paper.lastName].join(" "), paper.ssn, overtime),
  ]);
  return { ...return1040, employeeCopyB, schedule1A, copyBDelivery: paper.originalW2.copyBDelivery };
}

export async function prepareOrdinaryW2ChildlessEicPaperPacket(input: WagePaperFormInput & { schedule3ATemplate?: Uint8Array; copyB?: Uint8Array }) {
  const paper = z.union([uploadedCopyB, separateCopyB]).parse(input.paper);
  if (!paper.usMainHomeMoreThanHalfYear) throw new Error("The paper home answer must agree with the EIC main-home records.");
  const checked = checkPaperForm(input, paper);
  const { form1040, schedule3A: calculated } = calculateOrdinaryW2WithChildlessEic(input.sources, input.workpaper, input.observedThrough);
  const [return1040, employeeCopyB, schedule3A] = await Promise.all([
    renderPaperForm(checked, form1040, input.refundElection), originalAttachment(paper.originalW2, input.copyB),
    calculated ? renderOrdinaryChildlessEicSchedule3A(input.schedule3ATemplate, [checked.name, paper.lastName].join(" "), paper.ssn, calculated) : undefined,
  ]);
  return { ...return1040, employeeCopyB, schedule3A, copyBDelivery: paper.originalW2.copyBDelivery };
}

export async function prepareOrdinaryW2SaverCreditPaperPacket(input: WagePaperFormInput & {
  schedule3Template: Uint8Array; form8880Template: Uint8Array; copyB?: Uint8Array;
}) {
  const paper = z.union([uploadedCopyB, separateCopyB]).parse(input.paper);
  const checked = checkPaperForm(input, paper);
  const { form1040, form8880 } = calculateOrdinaryW2Form1040WithSaverCredit(input.sources, input.workpaper, input.observedThrough);
  const [return1040, attachments, employeeCopyB] = await Promise.all([
    renderPaperForm(checked, form1040, input.refundElection),
    renderOrdinaryW2SaverCreditAttachments({
      year: paper.taxYear, name: [checked.name, paper.lastName].join(" "), ssn: paper.ssn,
      taxBeforeCredits: form1040.lines["18"]!, form8880,
      schedule3Template: input.schedule3Template, form8880Template: input.form8880Template,
    }),
    originalAttachment(paper.originalW2, input.copyB),
  ]);
  return { ...return1040, ...attachments, employeeCopyB, copyBDelivery: paper.originalW2.copyBDelivery };
}

export async function prepareOrdinarySideBusinessPacket(input: WagePaperFormInput & {businessTemplates:SideBusinessTemplates;copyB?:Uint8Array}) {
  const paper = z.union([uploadedCopyB,separateCopyB]).parse(input.paper);
  const checked = checkPaperForm(input,paper);
  const result = calculateOrdinaryW2WithSideBusiness(input.sources,input.workpaper,input.observedThrough);
  const {sideBusiness:{business}} = z.object({sideBusiness:SideBusinessRecords}).parse(input.sources);
  const [fed,attachments,employeeCopyB] = await Promise.all([renderPaperForm(checked,result.form1040,input.refundElection),
    renderOrdinarySideBusinessAttachments(paper.taxYear,input.businessTemplates,[checked.name,paper.lastName].join(" "),paper.ssn,
      business.principalBusinessActivity,business.businessCode,result),originalAttachment(paper.originalW2,input.copyB)]);
  return {...fed,...attachments,employeeCopyB,copyBDelivery:paper.originalW2.copyBDelivery};
}

export function prepareOrdinaryStudentLoanPaperPacket(input: Schedule1PaperInput) {
  return schedule1PaperPacket(input, calculateOrdinaryW2WithStudentLoan(input.sources, input.workpaper, input.observedThrough));
}

export async function prepareOrdinaryUnemploymentPaperPacket(input: Schedule1PaperInput) {
  return schedule1PaperPacket(input, calculateOrdinaryW2WithUnemployment(input.sources, input.workpaper, input.observedThrough));
}

/** Complete private 1040 and Schedule 1 for a teacher with one W-2 and dated classroom receipts. */
export async function prepareOrdinaryEducatorPaperPacket(input: Schedule1PaperInput) {
  return schedule1PaperPacket(input, calculateOrdinaryW2Form1040WithEducatorExpense(input.sources, input.workpaper, input.observedThrough));
}

export async function prepareOrdinaryCashGiftPaperPacket(input: WagePaperFormInput & { copyB?: Uint8Array }) {
  const paper = z.union([uploadedCopyB, separateCopyB]).parse(input.paper);
  const checked = checkPaperForm(input, paper);
  const result = calculateOrdinaryW2WithCashGift(input.sources, input.workpaper, input.observedThrough);
  const employeeCopyB = await originalAttachment(paper.originalW2, input.copyB);
  return { ...await renderPaperForm(checked, result, input.refundElection), employeeCopyB };
}

export async function prepareOrdinaryHomeownerPaperPacket(input: WagePaperFormInput & { scheduleATemplate: Uint8Array; copyB?: Uint8Array }) {
  const paper = z.union([uploadedCopyB, separateCopyB]).parse(input.paper);
  const checked = checkPaperForm(input, paper);
  const result = calculateOrdinaryW2WithHomeowner(input.sources, input.workpaper, input.observedThrough);
  const [federal, scheduleA, employeeCopyB] = await Promise.all([
    renderPaperForm(checked, result.form1040, input.refundElection),
    renderOrdinaryHomeownerScheduleA(paper.taxYear, input.scheduleATemplate, checked.name + " " + paper.lastName, paper.ssn, result.scheduleA.lines),
    originalAttachment(paper.originalW2, input.copyB),
  ]);
  return { ...federal, scheduleA, employeeCopyB };
}

export async function prepareOrdinaryEmployerPensionPacket(input: WagePaperFormInput & { copyB?: Uint8Array; pensionCopyB?: Uint8Array }) {
  const paper = z.union([uploadedCopyB, separateCopyB]).parse(input.paper);
  const checked = checkPaperForm(input, paper);
  const result = calculateOrdinaryW2WithEmployerPension(input.sources,input.workpaper,input.observedThrough);
  const { pensionEvidence } = z.object({ pensionEvidence: PensionEvidence }).parse(input.workpaper);
  if (pensionEvidence.copyBDelivery === "local-copy-b") {
    if (!input.pensionCopyB || !pensionEvidence.copyBSha256 || bytesToHex(sha256(input.pensionCopyB)) !== pensionEvidence.copyBSha256 ||
        (await PDFDocument.load(input.pensionCopyB)).getPageCount() !== 1 ||
        (paper.originalW2.copyBDelivery === "uploaded-original" && paper.originalW2.copyBDocumentSha256 === pensionEvidence.copyBSha256)) {
      throw new Error("Restore this pension’s confirmed single-page original Copy B.");
    }
  } else if (input.pensionCopyB) throw new Error("Reconcile the selected pension Copy B delivery.");
  const employeeCopyB = await originalAttachment(paper.originalW2, input.copyB);
  return { ...await renderPaperForm(checked,result,input.refundElection), employeeCopyB, pensionCopyB: input.pensionCopyB,
    pensionCopyBDelivery: pensionEvidence.copyBDelivery };
}

export async function prepareEmployerHsaPacket(input: WagePaperFormInput & { hsaTemplate: Uint8Array; schedule1Template?: Uint8Array; copyB?: Uint8Array }) {
  const paper = z.union([uploadedCopyB, separateCopyB]).parse(input.paper);
  const checked = checkPaperForm(input, paper);
  const result = calculateOrdinaryW2WithEmployerHsa(input.sources, input.workpaper, input.observedThrough);
  let schedule1: Uint8Array | undefined;
  if (result.schedule1) {
    if (!input.schedule1Template) throw new Error("A personal HSA deduction requires the annual Schedule 1 blank.");
    schedule1 = await renderOrdinarySchedule1(input.schedule1Template,paper.taxYear,checked.name + " " + paper.lastName,paper.ssn,
      {form1040:result.form1040,schedule1:result.schedule1});
  }
  const [federal, form8889, employeeCopyB] = await Promise.all([
    renderPaperForm(checked,result.form1040,input.refundElection),
    renderEmployerHsaForm(paper.taxYear,input.hsaTemplate,checked.name + " " + paper.lastName,paper.ssn,result.form8889),
    originalAttachment(paper.originalW2,input.copyB),
  ]);
  return { ...federal, form8889, schedule1, employeeCopyB };
}

export async function prepareOrdinaryMarketplacePacket(input: WagePaperFormInput & {
  form8962Template: Uint8Array; scheduleTemplate?: Uint8Array; copyB?: Uint8Array;
}) {
  const paper = z.union([uploadedCopyB, separateCopyB]).parse(input.paper);
  if (paper.taxYear !== 2025) throw new Error("The final 2026 Form 8962 and its instructions are pending.");
  const checked = checkPaperForm(input, paper);
  const result = calculateOrdinaryMarketplaceReturn(input.sources, input.workpaper, input.observedThrough);
  const [federal, attachments, employeeCopyB] = await Promise.all([
    renderPaperForm(checked, result.form1040, input.refundElection),
    renderMarketplaceAttachments(result.credit, result.region, checked.name + " " + paper.lastName, paper.ssn, input.form8962Template, input.scheduleTemplate),
    originalAttachment(paper.originalW2,input.copyB),
  ]);
  return {...federal, ...attachments, employeeCopyB, copyBDelivery: paper.originalW2.copyBDelivery};
}

export async function prepareOrdinaryEducationPacket(input: WagePaperFormInput & {
  schedule3Template: Uint8Array; form8863Template: Uint8Array; schedule3ATemplate?: Uint8Array; copyB?: Uint8Array;
}) {
  const paper = z.union([uploadedCopyB, separateCopyB]).parse(input.paper);
  const checked = checkPaperForm(input, paper);
  const result = calculateOrdinaryEducationReturn(input.sources, input.workpaper, input.observedThrough);
  const [return1040, attachments, employeeCopyB, schedule3A] = await Promise.all([
    renderPaperForm(checked, result.form1040, input.refundElection),
    renderLlcAttachments(result, input.schedule3Template, input.form8863Template),
    originalAttachment(paper.originalW2, input.copyB),
    result.schedule3A ? renderOrdinaryChildlessEicSchedule3A(input.schedule3ATemplate, result.tuition.name, paper.ssn, result.schedule3A) : undefined,
  ]);
  return { ...return1040, ...attachments, employeeCopyB, schedule3A, copyBDelivery: paper.originalW2.copyBDelivery };
}

export async function prepareOrdinaryLlcPacket(input: Parameters<typeof prepareOrdinaryEducationPacket>[0]) {
  z.object({ tuition: z.object({ degree: z.undefined().optional() }) }).parse(input.sources);
  return prepareOrdinaryEducationPacket(input);
}
