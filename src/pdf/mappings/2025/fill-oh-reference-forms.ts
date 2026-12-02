import { ohio2025BundleHash as bundleHash, ohio1040Fields as itFields, openOhioPaperTemplate, selectOhioStatus as group, flattenOhioTemplate as flattenSource } from "./oh-ordinary-paper-template.js";
import {prepareOhioBusinessOfficialReview,stageOhioBusinessOfficialReview,writeOhioBusinessOfficialReview} from './fill-oh-business-official-review.js';
import { prepareOhioResidentCreditOfficialReview, fillOhioResidentCreditOfficialReview } from './fill-oh-resident-credit-official-review.js';
import { fillOhioSchoolDistrictOfficialReview } from './fill-oh-school-district-official-review.js';
import {resolveOhioResidencyReview,type PreparedOhioResidencyReview} from "../../../engine/state/oh-residency-source.js";
import {calculateOhioReturnHeaderSource,isOhioNonreciprocalOtherState,OHIO_RECIPROCAL_STATES} from "../../../engine/state/oh-return-header-source.js";
import { ohioMoverReciprocity } from "../../../engine/state/oh-mover-reciprocity.js";
import { assertPdfExportAllowed, markReviewPdf } from "../../export-policy.js";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { mkdir, readFile, writeFile } from "fs/promises";
import { basename, join } from "path";
import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";
import type { TaxYearInput } from "@/models/inputs.js";
import type { CalculatedLine, TaxReturnResult } from "@/models/outputs.js";
import { d, min, roundDollar, zeroFloor } from "@/utils/decimal.js";
import { OH_SCHEDULE_OF_CREDITS_CONSTANTS } from "@/engine/state/oh-schedule-credits.js";
import { calculateW2StateLocalSources } from "@/engine/forms/w2-state-local.js";
import { redactReviewIdentifiers } from "@/pdf/redact-review-identifiers.js";
import { resolveReviewTemplateDirectory } from "@/pdf/template-registry.js";
import { calculateDigitalAssetStateSources } from "../../../engine/state/digital-asset-sources.js";
import {
  buildOhioResidentReturnInput,
  extractQualifyingBusinessIncome,
  type OhioOverlayInput,
} from "@/engine/state/oh-input-adapter.js";
import {
  calculateOhioResidentReturn,
  type OhioResidentReturnInput,
  type OhioResidentReturnResult,
} from "@/engine/state/oh-return.js";
import {
  calculateOhioLumpSumDistributionCredit,
} from "@/engine/state/oh-lump-sum-distribution-credit.js";
import {
  calculateOhioScheduleOfWithholding,
} from "@/engine/state/oh-schedule-of-withholding.js";

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const PAGE_MARGIN = 40;
const BODY_FONT_SIZE = 10;
const HEADER_COLOR = rgb(0.16, 0.16, 0.16);
const WARNING_COLOR = rgb(0.62, 0.19, 0.14);

export interface OhioReferencePacketResult {
  filledForms: string[];
  /**
   * Spec state/oh-official-review-hold.yaml: set whenever the packet has no IT 1040 review page.
   * It names the specific rule that kept the official pages out, so a packet never loses them silently.
   */
  officialReviewHold?: string;
  /** Generated summaries keyed by their packet path for this invocation. */
  referenceDocuments?: ReadonlyMap<string, PDFDocument>;
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number) {
  const words = text.trim().split(/\s+/).filter(Boolean);

  if (words.length === 0) {
    return [""];
  }

  const lines: string[] = [];
  let current = words[0] ?? "";

  for (const word of words.slice(1)) {
    const candidate = `${current} ${word}`;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }

  lines.push(current);
  return lines;
}

function drawWrappedText(
  page: PDFPage,
  text: string,
  {
    font,
    size,
    x,
    y,
    maxWidth,
    lineHeight = size * 1.25,
    color = HEADER_COLOR,
  }: {
    font: PDFFont;
    size: number;
    x: number;
    y: number;
    maxWidth: number;
    lineHeight?: number;
    color?: ReturnType<typeof rgb>;
  },
) {
  const lines = wrapText(text, font, size, maxWidth);
  let cursorY = y;

  for (const line of lines) {
    page.drawText(line, { x, y: cursorY, font, size, color });
    cursorY -= lineHeight;
  }

  return cursorY;
}

function formatValue(line: CalculatedLine) {
  return line.value.toString();
}

async function renderReferencePdf(
  {
    title,
    subtitle,
    lines,
  }: {
    title: string;
    subtitle: string;
    lines: CalculatedLine[];
  },
) {
  const doc = await PDFDocument.create();
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  let page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = PAGE_HEIGHT - PAGE_MARGIN;

  const newPage = () => {
    page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    y = PAGE_HEIGHT - PAGE_MARGIN;
  };

  y = drawWrappedText(page, title, {
    font: bold,
    size: 20,
    x: PAGE_MARGIN,
    y,
    maxWidth: PAGE_WIDTH - PAGE_MARGIN * 2,
    lineHeight: 24,
  });

  y = drawWrappedText(page, "REFERENCE SUMMARY ONLY", {
    font: bold,
    size: 12,
    x: PAGE_MARGIN,
    y: y - 6,
    maxWidth: PAGE_WIDTH - PAGE_MARGIN * 2,
    lineHeight: 16,
    color: WARNING_COLOR,
  });

  y = drawWrappedText(page, subtitle, {
    font: regular,
    size: BODY_FONT_SIZE,
    x: PAGE_MARGIN,
    y: y - 8,
    maxWidth: PAGE_WIDTH - PAGE_MARGIN * 2,
    lineHeight: 14,
  });

  y = drawWrappedText(
    page,
    "This page is a deterministic summary of computed Ohio lines for review. It is not an official filled Ohio filing form.",
    {
      font: regular,
      size: BODY_FONT_SIZE,
      x: PAGE_MARGIN,
      y: y - 10,
      maxWidth: PAGE_WIDTH - PAGE_MARGIN * 2,
      lineHeight: 14,
    },
  );

  y -= 16;

  for (const line of lines) {
    if (y < 90) {
      newPage();
    }

    y = drawWrappedText(page, `Line ${line.line}: ${line.description}`, {
      font: bold,
      size: BODY_FONT_SIZE,
      x: PAGE_MARGIN,
      y,
      maxWidth: PAGE_WIDTH - PAGE_MARGIN * 2,
      lineHeight: 14,
    });

    y = drawWrappedText(page, `Value: ${formatValue(line)}`, {
      font: regular,
      size: BODY_FONT_SIZE,
      x: PAGE_MARGIN + 12,
      y: y - 2,
      maxWidth: PAGE_WIDTH - PAGE_MARGIN * 2 - 12,
      lineHeight: 13,
    });

    y = drawWrappedText(page, `Formula: ${line.formula}`, {
      font: regular,
      size: BODY_FONT_SIZE - 0.5,
      x: PAGE_MARGIN + 12,
      y: y - 2,
      maxWidth: PAGE_WIDTH - PAGE_MARGIN * 2 - 12,
      lineHeight: 13,
    });

    y -= 6;
  }

  return doc;
}

function shouldIncludeAdjustments(
  lines: ReturnType<typeof calculateOhioResidentReturn>["scheduleOfAdjustments"],
) {
  return lines.line14_totalAdditions.gt(0) || lines.line47_totalDeductions.gt(0);
}

function shouldIncludeScheduleOfCredits(
  result: ReturnType<typeof calculateOhioResidentReturn>["scheduleOfCredits"],
) {
  return result.line40_totalNonrefundableCredits.gt(0) || result.line47_totalRefundableCredits.gt(0);
}

function getLumpSumDistributionWorksheet(
  ohioInput: ReturnType<typeof buildOhioResidentReturnInput>,
) {
  if (
    ohioInput.lumpSumDistributionCredit !== undefined
    || !ohioInput.lumpSumDistributionRecipientAges
    || ohioInput.lumpSumDistributionRecipientAges.length === 0
  ) {
    return null;
  }

  return calculateOhioLumpSumDistributionCredit({
    taxYear: ohioInput.taxYear,
    recipientAges: ohioInput.lumpSumDistributionRecipientAges,
  });
}

/** Specs: state/oh-ordinary-official-review.yaml and state/oh-reciprocal-official-review.yaml. */
const nrcHash = '7e2f83559370510e129a6d720e090ae08aeefffcc75083c0b91561df85639c52';
async function loadExact(sourceDirectory: string, filename: string, hash: string, expectedPages: number) {
  const bytes = await readFile(join(sourceDirectory,filename));
  if (createHash('sha256').update(bytes).digest('hex') !== hash) throw new Error('Ohio official review source revision changed.');
  return openOhioPaperTemplate(bytes, expectedPages);
}
function text(doc: PDFDocument, name: string, value: string) {
  const field = doc.getForm().getTextField(name);field.setText(value);
  if (field.getText() !== value) throw new Error('Ohio canonical review field failed to retain its value.');
}
interface OhioReciprocalPacketCalculation {
  original: TaxYearInput;
  adapted: OhioResidentReturnInput;
  result: OhioResidentReturnResult;
}

/** Fresh private-original replay precedes both source-template and output I/O. */
export function fillOhioOrdinaryOfficialReview(
  input: TaxYearInput, federal: TaxReturnResult, outputDir: string,
  overlay: OhioOverlayInput, context?: PreparedOhioResidencyReview,
  blankFormsDir = join('forms','blank'),
): Promise<string[]> {
  return renderOhioOrdinaryOfficialReview(input, federal, outputDir, overlay, context, blankFormsDir).then(outcome=>outcome.files);
}

/** Either the printed pages, or no pages and the specific reason (never an empty list without one). */
type OhioOrdinaryReviewOutcome={files:string[];hold?:undefined}|{files:[];hold:string};
const held=(reason:string):OhioOrdinaryReviewOutcome=>({files:[],hold:reason});

async function renderOhioOrdinaryOfficialReview(
  input: TaxYearInput, federal: TaxReturnResult, outputDir: string,
  overlay: OhioOverlayInput, context: PreparedOhioResidencyReview | undefined,
  blankFormsDir: string,
  packetCalculation?: OhioReciprocalPacketCalculation,
): Promise<OhioOrdinaryReviewOutcome> {
  assertPdfExportAllowed(input.taxpayer.taxYear,federal.taxYear);
  if(!input.ohioResidency||!input.ohioPayments)return held('the Ohio residency and payment confirmations are not complete');
  if(Object.keys(overlay).length)return held('caller-supplied Ohio amounts replace the confirmed sources');
  const original=resolveOhioResidencyReview(input,federal,context);
  // Recheck current sources at the same boundary even when the packet has already
  // calculated this exact return. Only the packet can supply its own calculation.
  const verified = packetCalculation && isDeepStrictEqual(packetCalculation.original, original)
    ? packetCalculation
    : undefined;
  const adapted = verified?.adapted ?? buildOhioResidentReturnInput(original, federal);
  const result = verified?.result ?? calculateOhioResidentReturn(adapted);
  // The canonical adapter and return have already replayed this opaque source context.
  // A domicile label or caller deduction never selects the reciprocal physical method.
  const reciprocal=adapted.residencyReciprocalWageSource!==undefined;
  // Retained originals need their own physical companions even when net zero.
  // A saved interview with an untouched deductions section carries an all-zero Schedule A; nothing on it can reach Ohio.
  const allZero=(value:unknown):boolean=>value===undefined||value===null||value===false||value===''||(typeof value==='string'&&/^-?0*(?:\.0*)?$/.test(value.trim()))||
    (Array.isArray(value)?value.every(allZero):typeof value==='object'&&Object.values(value).every(allZero));
  const otherOriginal=Object.entries(original).find(([key,value])=>key!=='scheduleBPartThree'&&key!=='form1099Int'&&key!=='form1099R'&&key!=='formSSA1099'&&key!=='scheduleC'&&!(key==='scheduleA'&&allZero(value))&&/^(?:form|schedule)/.test(key)&&value!==undefined&&value!==null&&(!Array.isArray(value)||value.length>0))?.[0]??
    (original.royaltyPropertySources?'royaltyPropertySources':(original.rentalProperties?.length??0)>0?'rentalProperties':original.cryptoIncome?'cryptoIncome':original.netOperatingLoss?'netOperatingLoss':original.adjustments?'adjustments':undefined);
  if(otherOriginal)return held(`the ${otherOriginal} entries are outside the W-2, interest, pension, Social Security and resident Schedule C method`);
  if(original.ohioResidency?.businessSources)return held('IT NRC business apportionment sources print on the business review method');
  const owner=original.ohioResidency?.owners[0],nrc=result.nonresidentCreditResult;
  // Spec state/oh-ordinary-multiple-w2-official-review.yaml: Schedule of Withholding Part B prints seven W-2 rows.
  const w2s=original.w2s,w2Wages=w2s.reduce((sum,item)=>sum.plus(d(item.wages)),d(0));
  // Spec state/oh-ordinary-interest-retirement-official-review.yaml: Box 1-only bank interest and one
  // code 7 non-IRA pension (full-year residents only); every other box must be absent or zero.
  const zeroOrAbsent=(...values:Array<string|undefined>)=>values.every(value=>value===undefined||d(value).isZero());
  const interestForms=original.form1099Int??[],pensionForms=original.form1099R??[];
  if(interestForms.some(form=>form.taxYear!==2025||form.accountHolder!=='primary'||!d(form.interestIncome).gt(0)||!zeroOrAbsent(form.earlyWithdrawalPenalty,form.usSavingsBondInterest,
    form.federalWithheld,form.foreignTaxPaid,form.taxExemptInterest,form.privateActivityBondInterest,form.stateWithheld,form.paDirectObligationInterest)))
    return held('a 1099-INT has boxes other than box 1 bank interest, or is not the primary taxpayer\'s 2025 statement');
  // Spec state/oh-pension-nonresident-official-review.yaml: part-year residents and nonreciprocal nonresidents
  // also admit the pension; IT NRC line 11 column B carries only payments received while an Ohio resident.
  if(pensionForms.length>1||pensionForms.some(form=>(reciprocal&&owner?.status!=='full_year_resident')||form.taxYear!==2025||form.accountHolder!=='primary'||form.distributionCode!=='7'||
    form.iraSepSimple!==false||form.taxableAmount===undefined||!d(form.taxableAmount).eq(form.grossDistribution)||form.taxableAmountNotDetermined===true||
    (!zeroOrAbsent(form.stateWithheld)&&form.state!=='OH')||!zeroOrAbsent(form.localTaxWithheld,form.rothConversionAmount,form.qualifiedCharitableDistribution,form.capitalGainIncluded)))
    return held('the 1099-R is not one fully taxable code 7 non-IRA pension of the primary taxpayer');
  // Spec state/oh-retiree-social-security-official-review.yaml: primary SSA-1099s of full-year residents; the
  // taxable benefits in federal AGI are deducted on Schedule of Adjustments line 16.
  const ssaForms=original.formSSA1099??[];
  if(ssaForms.some(form=>owner?.status!=='full_year_resident'||(form.sourceTaxYear!==undefined&&form.sourceTaxYear!==2025)||(form.accountHolder??'primary')!=='primary'||!d(form.netBenefits).gt(0)))
    return held('Social Security benefits print only for a primary full-year resident');
  const taxableBenefits=ssaForms.length?federal.socialSecurityBenefitsTaxable:d(0);
  const interestTotal=interestForms.reduce((sum,form)=>sum.plus(d(form.interestIncome)),d(0)),pensionTotal=pensionForms.reduce((sum,form)=>sum.plus(d(form.grossDistribution)),d(0));
  const resident=owner?.status==='full_year_resident',partYear=owner?.status==='part_year_resident';
  // Spec state/oh-mover-nonresident-official-review.yaml: a nonreciprocal other state prints on IT 1040 and
  // a part-year mover needs its separately confirmed majority-year Ohio residence header.
  const otherState=resident?undefined:owner?.periods.find(period=>period.domicileState!=='OH')?.domicileState;
  const fullYearDomicile=resident?'OH':reciprocal?'PA':otherState;
  if(partYear&&reciprocal)return held('a part-year resident with reciprocal-state wages needs the separate reciprocal mover method');
  if(partYear&&!original.ohioReturnHeaderSources)return held('the part-year resident has no confirmed Ohio return header (majority-year school district and county)');
  // Spec state/oh-mover-reciprocity.yaml: a part-year resident whose other domicile is a reciprocity state prints with
  // Schedule of Adjustments line 14 for any Ohio pay earned during that period.
  const moverReciprocity=partYear&&!reciprocal&&!!otherState&&OHIO_RECIPROCAL_STATES.has(otherState);
  const moverLine14=moverReciprocity&&original.ohioResidency?ohioMoverReciprocity(original.ohioResidency)?.deduction??d(0):d(0);
  if(!resident&&!reciprocal&&!moverReciprocity&&(!otherState||!isOhioNonreciprocalOtherState(otherState)))return held('the other domicile state is outside the nonreciprocal nonresident method');
  // Spec state/oh-joint-dependents-official-review.yaml: joint returns need both spouses as full-year residents;
  // dependents (Schedule of Dependents page 1, seven rows) print only for full-year residents.
  const spouseOwner=original.ohioResidency?.owners[1];
  const joint=original.taxpayer.filingStatus==='married_filing_jointly'&&original.taxpayer.spouse!==undefined&&resident&&!reciprocal&&
    spouseOwner?.accountHolder==='spouse'&&spouseOwner.status==='full_year_resident'&&isDeepStrictEqual(spouseOwner.periods,owner?.periods);
  const dependents=original.taxpayer.dependents;
  if((original.taxpayer.filingStatus!=='single'||original.taxpayer.spouse)&&!joint)return held('the filing status is outside single or married filing jointly with both spouses full-year residents');
  if(dependents.length>7)return held('more than seven dependents need a continuation Schedule of Dependents');
  if(dependents.length>0&&!resident)return held('dependents print only for full-year residents');
  // Spec state/oh-schedule-c-resident-official-review.yaml: one primary Schedule C of a single full-year resident
  // (no apportionment sources); federal adjustments are only the deductible half of self-employment tax.
  const scheduleC=original.scheduleC;
  if(scheduleC&&(!resident||joint||reciprocal||(scheduleC.accountHolder??'primary')!=='primary'||original.ohioResidency?.noBusinessIncomeConfirmed!==false||
    !federal.scheduleC||!federal.scheduleSE))return held('the Schedule C is outside the single full-year resident method with a confirmed business');
  const businessProfit=scheduleC&&federal.scheduleC?federal.scheduleC.netProfit:d(0);
  const halfSelfEmploymentTax=scheduleC&&federal.scheduleSE?federal.scheduleSE.deductibleHalf:d(0);
  const retirementOnly=w2s.length===0&&resident&&(pensionForms.length>0||ssaForms.length>0||scheduleC!==undefined);
  // Spec state/oh-pa-reciprocal-outside-w2.yaml and oh-pa-reciprocal-bank-interest.yaml: the calculation admits other Ohio AGI
  // beside reciprocal wages, but the reciprocal official review prints no IT NRC page, so it holds by name.
  if(reciprocal&&!result.scheduleOfAdjustments.line14_reciprocityWages.eq(adapted.federalAgi))return held('reciprocal wages beside other Ohio AGI (bank interest or a W-2 for work outside Ohio) need the IT NRC page on the reciprocal official review, which is not built; the reference summaries carry the calculation');
  if((w2s.length<1&&!retirementOnly)||w2s.length>(reciprocal?1:7))return held(w2s.length>7?'more than seven W-2s need a continuation Schedule of Withholding':'the W-2 count is outside the method');
  if(w2s.some(item=>(item.accountHolder!=='primary'&&!(joint&&item.accountHolder==='spouse'))||item.stateLocalSources===undefined))return held('a W-2 is not the primary taxpayer\'s (or the spouse\'s on a joint return) with confirmed state rows');
  if(original.ohioResidency?.owners.length!==(joint?2:1)||owner?.accountHolder!=='primary'||(!resident&&!partYear&&owner.status!=='nonresident')||
    (!partYear&&(owner.periods.length!==1||owner.periods[0]?.from!=='2025-01-01'||owner.periods[0]?.to!=='2025-12-31'||owner.periods[0]?.domicileState!==fullYearDomicile)))
    return held('the residency owners or periods are outside one full-year or part-year primary period set');
  if(original.ohioSchoolDistrict)return held('the school district packet does not print IT 1040 review pages yet');
  if(!nrc||nrc.fullResidentOnly!==resident)return held('the IT NRC result disagrees with the residency status');
  if(!federal.agi.eq(w2Wages.plus(interestTotal).plus(pensionTotal).plus(taxableBenefits).plus(businessProfit).minus(halfSelfEmploymentTax)))
    return held('federal AGI includes income other than the W-2, interest, pension, Social Security and Schedule C sources');
  if(!federal.adjustmentsToIncome.eq(halfSelfEmploymentTax))return held('federal adjustments other than the deductible half of self-employment tax are outside the method');
  if(!result.scheduleOfAdjustments.line14_totalAdditions.isZero())return held('Schedule of Adjustments additions are outside the method');
  if(reciprocal?(!result.scheduleOfAdjustments.line14_reciprocityWages.eq(adapted.federalAgi)||!result.scheduleOfAdjustments.line47_totalDeductions.eq(adapted.federalAgi)):!result.scheduleOfAdjustments.line47_totalDeductions.eq(roundDollar(taxableBenefits).plus(result.scheduleOfAdjustments.line15_businessIncomeDeduction).plus(roundDollar(moverLine14)))||!result.scheduleOfAdjustments.line14_reciprocityWages.eq(roundDollar(moverLine14))||
      (!scheduleC&&!result.scheduleOfAdjustments.line15_businessIncomeDeduction.isZero())||!result.scheduleOfAdjustments.line17_socialSecurityDeduction.eq(roundDollar(taxableBenefits)))
    return held('Schedule of Adjustments deductions other than Social Security, the business income deduction or reciprocal wages are outside the method');
  // Spec state/oh-official-review-hold.yaml#exemption-credit: line 9 (exemption credit) is admitted; every other
  // nonzero credit line outside the list holds by name, on the reciprocal method too.
  const otherCredit=result.scheduleOfCredits.lines.find(line=>/^\d+$/.test(line.line)&&!['1','2','4','9','10','11','37','38','40',...(joint?['12','36']:[])].includes(line.line)&&!line.value.isZero());
  if(otherCredit)return held(`Schedule of Credits line ${otherCredit.line} (${otherCredit.description}) is outside the method`);
  if(!result.it1040.line16_refundableCredits.isZero())return held('refundable credits are outside the method');
  if(!result.it1040.line11_underpaymentPenalty.isZero())return held('an interest penalty (IT/SD 2210) is outside the method');
  if(!result.it1040.line12_useTax.isZero())return held('use tax is outside the method');
  if((original.ohioPayments?.paymentRows??[]).some(row=>row.kind!=='estimated'||row.accountHolder!=='primary')||!result.it1040.line15_estimatedPayments.eq((original.ohioPayments?.paymentRows??[]).reduce((sum,row)=>sum.plus(row.kind==='estimated'?d(row.amount):d(0)),d(0))))
    return held('Ohio payment rows other than the primary taxpayer\'s estimated payments are outside the method');
  if(!result.it1040.line18_amendedPriorOverpayment.isZero()||!result.it1040.line21_latePaymentInterest.isZero()||!result.it1040.line24_creditCarryforward.isZero()||!result.it1040.line25_donations.isZero())
    return held('amended-return amounts, late-payment interest, a credit carryforward or donations are outside the method');
  if(result.it1040.line3_ohioAgi.isNegative())return held('a negative Ohio AGI is outside the method');
  const statements=w2s.map((item,index)=>{const sources=calculateW2StateLocalSources(original,index,item.stateLocalSources);return{w2:item,sources,oh:sources.stateRows.filter(row=>row.state==='OH')};});
  // Part B (lines 10-15) is completed only by part-year residents; its only admitted source is resident-period interest.
  if([nrc.line2,nrc.line3,nrc.line4,nrc.line5,nrc.line6,nrc.line7,nrc.line8].some(value=>!value.isZero())||
    (!resident&&([nrc.line12,nrc.line13,nrc.line14].some(value=>!value.isZero())||nrc.line10.gt(roundDollar(interestTotal))||nrc.line11.gt(roundDollar(pensionTotal))||(!partYear&&!nrc.line11.isZero()))))
    return held('IT NRC Part A or Part B amounts other than wages, interest and the pension are outside the method');
  // Other-state withholding on the actual domicile-state row is not an Ohio payment and never prints here.
  if(statements.some(({oh})=>oh.length>1))return held('a W-2 has more than one Ohio state row');
  if(statements.some(({sources})=>sources.localRows.length))return held('W-2 local rows (boxes 18-20) print on the school district or municipal method');
  if(statements.some(({sources})=>!sources.stateRows.every(row=>row.state==='OH'||(reciprocal?row.state==='PA':row.state===otherState||row.withheld.isZero()))))
    return held('a W-2 has withholding for a state other than Ohio or the domicile state, which needs the resident credit method');
  // Spec state/oh-official-review-hold.yaml#resident-w2-rows: a full-year resident reports federal AGI on line 1 whatever
  // box 16 says, and Schedule W lists only statements with Ohio withholding (2025 Schedule of Withholding, page 1), so a
  // resident W-2 with no Ohio row, or an Ohio box 16 that differs from box 1, prints. Part-year and nonresident returns
  // still need an Ohio row, because IT NRC line 1 column B starts from it.
  if(!resident&&!retirementOnly&&!statements.some(({oh})=>oh.length===1))return held('a part-year or nonresident return needs a W-2 with an Ohio row');
  // Each Schedule W row prints whole dollars; their sum must be the IT 1040 line 14 total.
  const withholdingRows=statements.flatMap(({w2,oh})=>oh.filter(row=>row.withheld.gt(0)).map(row=>({w2,row})));
  const pensionRows=pensionForms.filter(form=>d(form.stateWithheld??'0').gt(0));
  const printedWithholding=withholdingRows.reduce((sum,{row})=>sum.plus(roundDollar(row.withheld)),d(0))
    .plus(pensionRows.reduce((sum,form)=>sum.plus(roundDollar(d(form.stateWithheld??'0'))),d(0)));
  // Spec state/oh-cents-source-rounding.yaml#two-employer-box17-cents: the adapter rounds each row once
  // (booklet p. 5; Part A line 1 totals the rows), so a difference here is a defect, never a cohort exit.
  // Hold with a message rather than silently dropping every official page.
  if(!result.it1040.line14_ohioWithholding.eq(printedWithholding))
    throw new Error('Ohio official review: Schedule of Withholding rows do not total IT 1040 line 14');
  if(resident&&!original.ohioReturnHeaderSources)return held('the full-year resident has no confirmed Ohio return header (school district and county)');
  if(resident&&(original.ohioResidency?.residentCreditSources||result.residentCredit))return held('resident credit returns print on the resident credit method');
  if(resident&&(original.standardDeductionFacts?.primaryCanBeClaimedAsDependent!==false||(joint&&original.standardDeductionFacts.spouseCanBeClaimedAsDependent!==false)))
    return held('the dependent-claim confirmation for the taxpayer or spouse is missing or yes');
  if(resident&&(original.standardDeductionFacts?.primaryDeathDate||(joint&&original.standardDeductionFacts?.spouseDeathDate)))return held('a deceased taxpayer or spouse is outside the method');
  const residentHeader=resident||partYear?calculateOhioReturnHeaderSource(original,original.ohioReturnHeaderSources):undefined;
  if(partYear&&residentHeader?.methodVersion!=='oh-2025-py-ordinary-header-v1')return held('the part-year header is not the ordinary majority-year header method');
  const ohioPeriod=partYear?owner.periods.find(period=>period.domicileState==='OH'):undefined;
  if(partYear&&!ohioPeriod)throw new Error('Actual Ohio residence dates required.');
  // Schedule W lists only statements with actual Ohio withholding; raw cents
  // remain source facts even when the reported whole-dollar total rounds to zero.
  const includeWithholding=withholdingRows.length>0||pensionRows.length>0;
  // Printed Credits40 sums nominal lines10/36/38/39 and transfers to IT1040L9.
  // Spec state/oh-official-review-hold.yaml#line40-nominal: Schedule of Credits line 40 adds lines 10, 36, 38 and 39
  // (no limit by the tax) and IT 1040 line 10 is line 8c minus line 9, not below zero. The engine's line 40 is that
  // same sum, so the printed page and the engine agree; any disagreement holds.
  const printedCreditTotal=result.scheduleOfCredits.line10_totalFirstBatch
    .plus(result.scheduleOfCredits.line36_totalSecondBatch)
    .plus(result.scheduleOfCredits.line38_nonresidentCredit)
    .plus(result.scheduleOfCredits.line39_residentCredit);
  if(!printedCreditTotal.eq(result.scheduleOfCredits.line40_totalNonrefundableCredits)||!printedCreditTotal.eq(result.it1040.line9_nonrefundableCredits))
    return held('Schedule of Credits line 40 does not equal lines 10, 36, 38 and 39 and IT 1040 line 9');
  if(!result.it1040.line10_taxAfterCredits.eq(zeroFloor(result.it1040.line8c_totalTax.minus(printedCreditTotal))))
    throw new Error('Ohio printed review credit arithmetic disagrees with canonical tax.');
  const includeCredits=!resident||!printedCreditTotal.isZero();
  const sourceDirectory=resolveReviewTemplateDirectory(blankFormsDir,input.taxpayer.taxYear);
  const display=redactReviewIdentifiers(original),bundle=await loadExact(sourceDirectory,'oh-it1040-bundle.pdf',bundleHash,13);
  const nrcDoc=resident?undefined:await loadExact(sourceDirectory,'oh-it-nrc.pdf',nrcHash,3);
  const primary=display.taxpayer.primary,address=display.taxpayer.address;
  for(const[name,value]of Object.entries({TP_FN:primary.firstName.toUpperCase(),TP_LN:primary.lastName.toUpperCase(),ADDRESS1:address.street.toUpperCase(),CITY:address.city.toUpperCase(),STATE:address.state,ZIP:address.zip,
    ...(residentHeader?{SD_NUM:residentHeader.header.schoolDistrictNumber,COUNTY:residentHeader.header.ohioCounty}:{SD_NUM:'9999'}),
    ...(resident?{}:{PRIM_NON_RES_STATE:reciprocal?'PA':otherState??''}),L4_EXEMPT:String(1+(joint?1:0)+dependents.length),
    ...(joint&&display.taxpayer.spouse?{SP_FN:display.taxpayer.spouse.firstName.toUpperCase(),SP_LN:display.taxpayer.spouse.lastName.toUpperCase()}:{})}))text(bundle,name,value);
  // Schedule of Dependents: names, relationship and date of birth; the redacted review leaves the SSN boxes empty.
  for(const[index,dependent]of display.taxpayer.dependents.entries()){const line=`SchedJ_L${index+1}_DEP_`;
    for(const[name,value]of Object.entries({FN:dependent.firstName.toUpperCase(),LN:dependent.lastName.toUpperCase(),RS:dependent.relationship.toUpperCase(),
      DOB:`${dependent.dateOfBirth.slice(5,7)}-${dependent.dateOfBirth.slice(8,10)}-${dependent.dateOfBirth.slice(0,4)}`}))text(bundle,line+name,value);}
  // Booklet printed page 29: the joint filing credit percentage follows MAGI less exemptions (line 5 here: no Sch. Adj. line 13 amount).
  const jointCredit=result.scheduleOfCredits.line12_jointFilingCredit;
  if(joint&&!jointCredit.isZero()){
    const constants=OH_SCHEDULE_OF_CREDITS_CONSTANTS[2025];
    const rate=constants?.jointFilingCreditTiers.find(tier=>tier.maxMagiLessExemptions===null||result.it1040.line5_ohioTaxableIncome.lte(tier.maxMagiLessExemptions))?.rate;
    if(!constants||!rate||!jointCredit.eq(min(roundDollar(result.scheduleOfCredits.line11_taxLessFirstBatch.times(rate)),constants.jointFilingCreditMax)))
      throw new Error('Ohio official review: the joint filing credit percentage does not reproduce Schedule of Credits line 12');
    text(bundle,'SchedC_L12_JFC',rate.times(100).toFixed(0));
  }
  if(residentHeader&&address.apt?.trim())text(bundle,'ADDRESS2',address.apt.trim().toUpperCase());
  const skipsAmountDue=result.it1040.line19_netPayments.gt(result.it1040.line13_totalLiability);
  // Booklet printed page 16: with no additions or deductions, leave line 2a or 2b blank. Printed page 14: without a
  // donation, enter nothing on lines 25a-g (they are never written here; donations hold above).
  for(const line of result.it1040.lines){const name=itFields[line.line];
    if(name&&!(skipsAmountDue&&['20','21','22'].includes(line.line))&&!(['2a','2b'].includes(line.line)&&line.value.isZero()))text(bundle,name,line.value.toFixed(0));}
  text(bundle,'L7a',result.it1040.line7_taxableNonbusinessIncome.toFixed(0));
  if(includeCredits)for(const line of result.scheduleOfCredits.lines){if(/^\d+$/.test(line.line))text(bundle,`SchedC_L${line.line}`,line.value.toFixed(0));}
  text(bundle,'SchedC_L40',printedCreditTotal.toFixed(0));
  text(bundle,'L9',printedCreditTotal.toFixed(0));
  if(scheduleC){
    // Booklet printed pages 26-27: recompute the printed IT BUS Part 1-3 lines and hold on any disagreement.
    const it=result.it1040,line10=roundDollar(businessProfit),line11=min(line10,it.line1_federalAgi),line12=d(250000);
    const line13=min(line11,line12),line14=line11.minus(line13),line15=min(line14,it.line5_ohioTaxableIncome),line16=roundDollar(line15.times('0.03'));
    if(line10.lte(0)||!line13.eq(result.scheduleOfAdjustments.line15_businessIncomeDeduction)||!line15.eq(it.line6_taxableBusinessIncome)||!line16.eq(it.line8b_businessTax))
      throw new Error('Ohio official review: the Schedule of Business Income does not reproduce the canonical business income deduction');
    for(let line=1;line<=16;line++)text(bundle,`SchedITBUS_L${line}`,'0');
    for(const[line,value]of Object.entries({2:line10,10:line10,11:line11,12:line12,13:line13,14:line14,15:line15,16:line16}))text(bundle,`SchedITBUS_L${line}`,value.toFixed(0));
    text(bundle,'SchedITBUS_L1_NAME',`${primary.firstName} ${primary.lastName}`.toUpperCase());text(bundle,'SchedITBUS_L1_PRIM_PCT_INT','100');
  }
  const includeAdjustments=reciprocal||!result.scheduleOfAdjustments.line47_totalDeductions.isZero();
  if(!reciprocal&&includeAdjustments){
    // Only official line 16 (taxable Social Security, the engine's line17 field) can be nonzero here.
    for(let line=1;line<=47;line++)text(bundle,`SchedA_L${line}`,'0');
    text(bundle,'SchedA_L16',result.scheduleOfAdjustments.line17_socialSecurityDeduction.toFixed(0));
    // Official line 13 is the business income deduction (IT BUS line 13; the engine's line15 field).
    text(bundle,'SchedA_L13',result.scheduleOfAdjustments.line15_businessIncomeDeduction.toFixed(0));
    text(bundle,'SchedA_L14',result.scheduleOfAdjustments.line14_reciprocityWages.toFixed(0));
    text(bundle,'SchedA_L47',result.scheduleOfAdjustments.line47_totalDeductions.toFixed(0));
  }
  if(reciprocal){
    // This validated finite inventory has only the printed line14 reciprocal deduction.
    // Preserve the existing federal-wage NRC column A below; the canonical NRC view
    // already excludes the same deducted compensation from Ohio column B.
    for(let line=1;line<=47;line++)text(bundle,`SchedA_L${line}`,'0');
    text(bundle,'SchedA_L14',result.scheduleOfAdjustments.line14_reciprocityWages.toFixed(0));
    text(bundle,'SchedA_L47',result.scheduleOfAdjustments.line47_totalDeductions.toFixed(0));
  }
  if(includeWithholding)text(bundle,'SchedW_A',result.it1040.line14_ohioWithholding.toFixed(0));
  for(const[index,{w2,row}]of withholdingRows.entries()){const line=`SchedW_B_L${index+1}_`;
    for(const[name,value]of Object.entries({PS:w2.accountHolder==='spouse'?'S':'P',WAGE:roundDollar(d(w2.wages)).toFixed(0),FITW:roundDollar(d(w2.federalWithheld)).toFixed(0),OHWAGE:roundDollar(row.wages).toFixed(0),OHIT:roundDollar(row.withheld).toFixed(0)}))text(bundle,line+name,value);}
  for(const[index,form]of pensionRows.entries()){const line=`SchedW_C_L${index+1}_`;
    for(const[name,value]of Object.entries({PS:'P',GROSS:roundDollar(d(form.grossDistribution)).toFixed(0),DIST:form.distributionCode??'',FITW:roundDollar(d(form.federalWithheld??'0')).toFixed(0),OHTW:roundDollar(d(form.stateWithheld??'0')).toFixed(0)}))text(bundle,line+name,value);}
  const nrcDate=(value:string)=>`${value.slice(5,7)} ${value.slice(8,10)} ${value.slice(2,4)}`;
  if(nrcDoc&&ohioPeriod)for(const[name,value]of Object.entries({'prim-start':nrcDate(ohioPeriod.from),'prim-end':nrcDate(ohioPeriod.to),
    '10a':roundDollar(interestTotal).toFixed(0),'10b':nrc.line10.toFixed(0),'11a':roundDollar(pensionTotal).toFixed(0),'11b':nrc.line11.toFixed(0),'12a':'0','12b':'0','13a':'0','13b':'0','14a':'0','14b':'0','15b':nrc.line15.toFixed(0)}))text(nrcDoc,name,value);
  if(nrcDoc)for(const[name,value]of Object.entries({'1a':roundDollar(federal.totalWages).toFixed(0),'1b':nrc.line1.toFixed(0),'2a':'0','2b':'0','3a':'0','3b':'0','4a':'0','4b':'0','5b':'0','6b':'0','7b':'0','8b':'0','9b':nrc.line9.toFixed(0),'16b':nrc.line16.toFixed(0),'17b':nrc.line17.toFixed(0),'18b':nrc.line18.toFixed(0),'19':nrc.line19.toFixed(4).replace(/^0\./,'.'),'20':nrc.line20.toFixed(0)}))text(nrcDoc,name,value);
  await bundle.getForm().updateFieldAppearances(await bundle.embedFont(StandardFonts.Helvetica));
  if(nrcDoc)await nrcDoc.getForm().updateFieldAppearances(await nrcDoc.embedFont(StandardFonts.Helvetica));
  group(bundle,'CHK_PRIM_RES',resident?'1':partYear?'2':'3');group(bundle,'CHK_FILING_STATUS',joint?'2':'1');if(joint)group(bundle,'CHK_SP_RES','1');
  await flattenSource(bundle,true);if(nrcDoc)await flattenSource(nrcDoc,false);
  // Booklet p.5 assembly order: IT 1040, Schedule of Adjustments, Business Income, Credits, Dependents, Withholding, then
  // "Worksheets and attachments" (the IT NRC), as on the identified paper path.
  const plans=[{source:bundle,pages:[0,1],name:'oh-it-1040-review.pdf'},
    ...(includeAdjustments?[{source:bundle,pages:[2,3],name:'oh-schedule-adjustments-review.pdf'}]:[]),
    ...(scheduleC?[{source:bundle,pages:[4,5],name:'oh-schedule-business-income-review.pdf'}]:[]),
    ...(includeCredits?[{source:bundle,pages:[6,7],name:'oh-schedule-credits-review.pdf'}]:[]),
    ...(dependents.length?[{source:bundle,pages:[8],name:'oh-schedule-dependents-review.pdf'}]:[]),
    ...(includeWithholding?[{source:bundle,pages:[10,11],name:'oh-schedule-of-withholding-review.pdf'}]:[]),
    ...(nrcDoc?[{source:nrcDoc,pages:[0],name:'oh-it-nrc-review.pdf'}]:[])];
  const prepared: Array<{path:string;bytes:Uint8Array}>=[];
  for(const plan of plans){
    const clean=await PDFDocument.create();for(const page of await clean.copyPages(plan.source,plan.pages))clean.addPage(page);
    clean.setTitle('Ohio 2025 redacted review');clean.setAuthor('Tax Engine');clean.setCreator('Tax Engine');clean.setProducer('Tax Engine');
    await markReviewPdf(clean);prepared.push({path:join(outputDir,plan.name),bytes:await clean.save()});
  }
  await mkdir(outputDir,{recursive:true});for(const file of prepared)await writeFile(file.path,file.bytes);
  return {files:prepared.map(file=>file.path)};
}

export async function fillOhioReferenceForms(
  taxInput: TaxYearInput,
  federalResult: TaxReturnResult,
  outputDir: string,
  overlay: OhioOverlayInput = {},
  reviewContext?:PreparedOhioResidencyReview,
  blankFormsDir = join('forms','blank'),
  options: { inMemoryReferences?: boolean } = {},
): Promise<OhioReferencePacketResult> {
  assertPdfExportAllowed(taxInput.taxpayer.taxYear, federalResult.taxYear);
  const hasResidency=Boolean((taxInput as TaxYearInput&{ohioResidency?:unknown;ohioPayments?:unknown}).ohioResidency??overlay.residency)||Boolean((taxInput as TaxYearInput&{ohioPayments?:unknown}).ohioPayments??overlay.payments);
  const hasActualW2 = (taxInput.w2s ?? []).some(statement => statement.stateLocalSources !== undefined);
  const original = hasResidency || hasActualW2 || reviewContext !== undefined
    ? resolveOhioResidencyReview(taxInput, federalResult, reviewContext)
    : taxInput;
  const residentCreditOfficialReview = prepareOhioResidentCreditOfficialReview(taxInput, federalResult, overlay, reviewContext);
  const businessOfficialReview = prepareOhioBusinessOfficialReview(taxInput, federalResult, overlay, reviewContext);
  const ohioInput = buildOhioResidentReturnInput(original, federalResult, overlay);
  const ohioResult = calculateOhioResidentReturn(ohioInput);
  const reciprocalPacketCalculation = ohioInput.residencyReciprocalWageSource !== undefined && Object.keys(overlay).length === 0
    ? { original, adapted: ohioInput, result: ohioResult }
    : undefined;
  const digitalCapitalInput = calculateDigitalAssetStateSources(original, "OH");
  const itBusResult = extractQualifyingBusinessIncome(
    federalResult,
    original.scheduleK1 ?? [],
    overlay.otherBusinessIncome,
  );
  const withholdingResult = calculateOhioScheduleOfWithholding({
    w2s: original.w2s,
    w2SourceContext: original,
    formW2Gs: original.formW2G,
    form1099Gs: original.form1099G,
    form1099Ks: original.form1099K,
    form1099Rs: original.form1099R,
    form1099Necs: original.form1099Nec,
    form1099Miscs: original.form1099Misc,
    form1099Ints: original.form1099Int,
    form1099Divs: original.form1099Div,
    form1099Bs: digitalCapitalInput.form1099B,
    form1099OIDs: original.form1099OID,
  });
  const lumpSumDistributionWorksheet = getLumpSumDistributionWorksheet(ohioInput);

  // Complete business source/template staging before any reference output directory exists.
  const stagedBusinessReview = businessOfficialReview ? await stageOhioBusinessOfficialReview(businessOfficialReview,blankFormsDir) : undefined;

  const filledForms: string[] = [];
  const referenceDocuments = options.inMemoryReferences ? new Map<string, PDFDocument>() : undefined;

  async function createReferencePdf(definition: Parameters<typeof renderReferencePdf>[0] & { fileName: string }) {
    const doc = await renderReferencePdf(definition);
    const filePath = join(outputDir, definition.fileName);
    if (referenceDocuments) {
      referenceDocuments.set(filePath, doc);
    } else {
      await mkdir(outputDir, { recursive: true });
      await markReviewPdf(doc);
      await writeFile(filePath, await doc.save());
    }
    return filePath;
  }

  filledForms.push(
    await createReferencePdf(
      {
        title: "Ohio IT 1040",
        subtitle: "Ohio individual income tax return summary",
        fileName: "oh-it-1040-reference.pdf",
        lines: ohioResult.it1040.lines,
      },
    ),
  );

  if (ohioResult.nonresidentCreditResult && !ohioResult.nonresidentCreditResult.fullResidentOnly) {
    const nrcForms = ["OH-IT-NRC", "OH-IT-NRC-II", "OH-IT-NRC-III"];
    const nrcLines = ohioResult.lines.filter(row => nrcForms.includes(row.form));
    filledForms.push(await createReferencePdf({
      title: "Ohio IT NRC",
      subtitle: "Actual owner nonresident and part-year source allocation - reference worksheet",
      fileName: "oh-it-nrc-reference.pdf",
      lines: nrcLines,
    }));
  }

  if (shouldIncludeAdjustments(ohioResult.scheduleOfAdjustments)) {
    filledForms.push(
      await createReferencePdf(
        {
          title: "Ohio Schedule of Adjustments",
          subtitle: "Additions and deductions to federal AGI",
          fileName: "oh-schedule-adjustments-reference.pdf",
          lines: ohioResult.scheduleOfAdjustments.lines,
        },
      ),
    );
  }

  if (itBusResult.line6_totalQualifyingBusinessIncome.gt(0)) {
    filledForms.push(
      await createReferencePdf(
        {
          title: "Ohio Schedule of Business Income",
          subtitle: "Qualifying business income breakdown",
          fileName: "oh-it-bus-reference.pdf",
          lines: itBusResult.lines,
        },
      ),
    );
  }

  const totalWithholding = overlay.ohioWithholdingOverride ?? withholdingResult.line6_totalOhioWithholding;
  const reportedWithholding = ohioResult.it1040.lines.find(line => line.line === "14");
  const withholdingLines = hasActualW2 && reportedWithholding
    ? [...withholdingResult.lines, { ...reportedWithholding, description: "Reported Ohio IT1040 line14", formula: "Already calculated return line14; exact source cents remain above and existing qualified-return rounding is unchanged" }]
    : withholdingResult.lines;

  if (withholdingResult.line6_totalOhioWithholding.gt(0) || d(totalWithholding).gt(0)) {
    filledForms.push(
      await createReferencePdf(
        {
          title: "Ohio Schedule of Withholding",
          subtitle: "Ohio withholding support for IT 1040 line 14",
          fileName: "oh-schedule-of-withholding-reference.pdf",
          lines: withholdingLines,
        },
      ),
    );
  }

  if (shouldIncludeScheduleOfCredits(ohioResult.scheduleOfCredits)) {
    filledForms.push(
      await createReferencePdf(
        {
          title: "Ohio Schedule of Credits",
          subtitle: "Nonrefundable and refundable Ohio credit summary",
          fileName: "oh-schedule-credits-reference.pdf",
          lines: ohioResult.scheduleOfCredits.lines,
        },
      ),
    );
  }

  if (ohioResult.scheduleOfCredits.lumpSumRetirementWorksheet?.line6_totalCredit.gt(0)) {
    filledForms.push(
      await createReferencePdf(
        {
          title: "Ohio Lump Sum Retirement Credit Worksheet",
          subtitle: "Ohio Schedule of Credits line 3 worksheet summary",
          fileName: "oh-lump-sum-retirement-credit-reference.pdf",
          lines: ohioResult.scheduleOfCredits.lumpSumRetirementWorksheet.lines,
        },
      ),
    );
  }

  if (lumpSumDistributionWorksheet?.line3_totalCredit.gt(0)) {
    filledForms.push(
      await createReferencePdf(
        {
          title: "Ohio Lump Sum Distribution Credit Worksheet",
          subtitle: "Ohio Schedule of Credits line 5 worksheet summary",
          fileName: "oh-lump-sum-distribution-credit-reference.pdf",
          lines: lumpSumDistributionWorksheet.lines,
        },
      ),
    );
  }

  if (ohioResult.residentCredit) {
    filledForms.push(
      await createReferencePdf(
        {
          title: "Ohio Resident Credit",
          subtitle: "Taxes paid to other states",
          fileName: "oh-resident-credit-reference.pdf",
          lines: ohioResult.residentCredit.lines,
        },
      ),
    );
  }

  if (ohioResult.itsd2210) {
    filledForms.push(
      await createReferencePdf(
        {
          title: "Ohio IT/SD 2210",
          subtitle: "Underpayment of estimated tax summary",
          fileName: "oh-it-sd-2210-reference.pdf",
          lines: [...ohioResult.itsd2210.lines,...(ohioInput.paymentSourceDigest?[{form:'OH-IT/SD-2210',line:'actual-payment-source',inputs:{},description:ohioInput.paymentTaxCoverage?.status==='expected_payment'?'Expected remaining-tax payment':ohioInput.paymentTaxCoverage?.status==='actual_payment'?'Actual remaining-tax payment':'Actual no remaining tax',value:d(ohioInput.paymentTaxCoverage?.amountAppliedToTax),formula:`${ohioInput.paymentTaxCoverage?.date??'No tax remains'}; ${ohioInput.paymentMethodVersion}; original commitment ${ohioInput.paymentSourceDigest}`}]:[])],
        },
      ),
    );
  }

  if (ohioResult.sd100) {
    filledForms.push(
      await createReferencePdf(
        {
          title: "Ohio SD 100",
          subtitle: "School district income tax return summary",
          fileName: "oh-sd-100-reference.pdf",
          lines: ohioResult.sd100.lines,
        },
      ),
    );
  }

  // The ordinary physical review omits school packets. Use the prior canonical
  // calculation to skip its replay when the school renderer will check the input.
  let ordinaryHold: string | undefined = 'the school district packet does not print IT 1040 review pages yet';
  if (!original.ohioSchoolDistrict || !taxInput.ohioSchoolDistrict) {
    const ordinary = await renderOhioOrdinaryOfficialReview(
      taxInput, federalResult, outputDir, overlay, reviewContext, blankFormsDir, reciprocalPacketCalculation,
    );
    filledForms.push(...ordinary.files);
    ordinaryHold = ordinary.hold;
  }
  filledForms.push(...await fillOhioSchoolDistrictOfficialReview(taxInput,federalResult,outputDir,overlay,reviewContext,blankFormsDir));
  if (residentCreditOfficialReview) filledForms.push(...await fillOhioResidentCreditOfficialReview(residentCreditOfficialReview,outputDir,blankFormsDir));
  if (stagedBusinessReview) filledForms.push(...await writeOhioBusinessOfficialReview(stagedBusinessReview,outputDir));
  // Spec state/oh-official-review-hold.yaml#structural: a packet without the IT 1040 review page always says why.
  const officialReviewHold = filledForms.some(file => basename(file) === 'oh-it-1040-review.pdf')
    ? undefined
    : `Ohio official review pages not printed: ${stagedBusinessReview
      ? 'the business review prints the IT NRC and schedules but not the IT 1040 for a part-year resident without the confirmed Ohio return header'
      : ordinaryHold ?? 'no official review method admitted this return'}.`;
  return { filledForms, ...(referenceDocuments ? { referenceDocuments } : {}), ...(officialReviewHold ? { officialReviewHold } : {}) };
}
