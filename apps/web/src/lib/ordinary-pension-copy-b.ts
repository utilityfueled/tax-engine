import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { d } from "@/utils/decimal";
import type { GuidedFlowState } from "./guided-interview-flow";
import { hasPARetireePensionStateBoxes, readPARetireePensionStateBoxes, type GuidedEmployerPension } from "./guided-employer-pension";
import { openUploadedPdf } from "./uploaded-document-detection";
import { getCachedWorkspaceDocumentFile, MAX_PENSION_COPY_B_BYTES, pensionCopyBDocumentId } from "./workspace-document-file-cache";

const mismatch = "The completed, one-page payer Copy B must match the year, payer, recipient, account, distribution code, amounts and withholding you entered. For a different printed layout, use the separately held paper original.";
type Rect = readonly [number, number, number, number];
type PensionCopyBStateBoxes = NonNullable<ReturnType<typeof readPARetireePensionStateBoxes>>;
const boxes = {
  2025: {payer:[52,660,294,732], payerTin:[50,612,173,624], recipientTin:[173,612,295,624], recipient:[52,564,294,600], account:[50,432,238,444],
    gross:[302,720,395,732], taxable:[302,684,395,696], withheld:[403,612,496,624], code:[296,528,366,540]},
  2026: {payer:[52,720,294,744], payerTin:[52,612,172,624], recipientTin:[174,612,294,624], recipient:[52,576,294,600], account:[52,432,237,444],
    gross:[305,720,395,732], taxable:[305,690,395,702], withheld:[406,630,496,642], code:[296,552,345,564]},
} as const;

// These are the writing areas of Boxes 3, 5, 6, 7d (2026), 8, 9 and 10.
// In this particular return both the worksheet and these source boxes must be zero.
const additionalAmounts: Record<2025 | 2026, readonly Rect[]> = {
  2025: [[302.4,612,395,624],[302.4,564,395,576],[403.2,564,495.8,576],[403.2,528,452.6,540],
    [454.6,528,486.8,540],[352.8,504,386,516],[403.2,504,495.8,516],[57.6,468,164.6,480]],
  2026: [[305.2,630,395,642],[305.2,588,395,600],[406,588,495.8,600],[449.2,552,495.8,564],
    [305.2,528,395,540],[454.6,528,486.8,540],[352.8,504,386,516],[406,504,495.8,516],[60.4,468,164.6,480]],
};
const amountText = /^\$?\s*(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/u;

export function reconcileRetirementOriginalBoxes(year: 2025 | 2026, text: (rect: Rect) => string, hasInk: (rect: Rect) => boolean,
  firstStateBoxes: PensionCopyBStateBoxes | null = null) {
  const amounts = [...additionalAmounts[year]];
  // An explicitly verified state method supplies the one printed original state row.
  const empty: Rect[] = [[166.6,468,236.6,480],[238.6,432,294.4,444]];
  for (const bottom of [480,468,444,432]) {
    const withheld = [year === 2025 ? 302.4 : 305.2,bottom,395,bottom+12] as const;
    const jurisdiction = [397,bottom,495.8,bottom+12] as const;
    const distribution = [year === 2025 ? 504 : 506.8,bottom,576,bottom+12] as const;
    if (bottom === 480 && firstStateBoxes) {
      const matchesAmount = (rect: Rect, expected: string) => {
        const printed = text(rect).trim();
        return expected === "" ? !printed && !hasInk(rect) : amountText.test(printed) && d(printed.replace(/[$,\s]/gu, "")).eq(expected);
      };
      if (!matchesAmount(withheld, firstStateBoxes.withheld) || !matchesAmount(distribution, firstStateBoxes.distribution) ||
          text(jurisdiction).trim().replace(/\s+/gu, " ").toUpperCase() !== firstStateBoxes.jurisdictionAndPayer) throw new Error(mismatch);
    } else {
      amounts.push(withheld, distribution);
      empty.push(jurisdiction);
    }
  }
  for (const rect of amounts) {
    const printed = text(rect).trim();
    if (printed ? !(printed === "-0-" || amountText.test(printed) && d(printed.replace(/[$,\s]/gu,"")).isZero()) : hasInk(rect)) {
      throw new Error(mismatch);
    }
  }
  for (const rect of empty) if (text(rect).trim() || hasInk(rect)) throw new Error(mismatch);
}

export async function inspectEmployerPensionCopyB(file: Blob, state: GuidedFlowState, proof: GuidedEmployerPension,
  ohioStateBoxes?: PensionCopyBStateBoxes, uncorrected2026 = false) {
  const year = state.taxYear, row = state.sectionData["income-retirement"]?.entries[0];
  const ssn = state.sectionData["personal-info"]?.ssn?.replace(/\D/gu, "");
  if ((year !== 2025 && year !== 2026) || !row || !proof.recipientName || !proof.recipientTinLast4 || !ssn || !file.size || file.size > MAX_PENSION_COPY_B_BYTES) throw new Error(mismatch);
  const paStateBoxes = readPARetireePensionStateBoxes(state, proof);
  if ((hasPARetireePensionStateBoxes(state) && !paStateBoxes) ||
      (uncorrected2026 && year !== 2026) ||
      (ohioStateBoxes && (year !== 2026 || state.segmentation.stateCode !== 'OH' || row.state !== 'OH'))) throw new Error(mismatch);
  const firstStateBoxes = ohioStateBoxes ?? paStateBoxes;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const hash = bytesToHex(sha256(bytes));
  const { task } = await openUploadedPdf(bytes);
  try {
    const doc = await task.promise;
    if (doc.numPages !== 1) throw new Error(mismatch);
    const page = await doc.getPage(1);
    const items = (await page.getTextContent()).items.flatMap(item => "str" in item && item.str.trim() ? [item] : []);
    const entries = (rect: Rect) => items.filter(item => item.transform[4] >= rect[0]-0.5 && item.transform[4] < rect[2] &&
      item.transform[5] > rect[1] && item.transform[5] <= rect[3]).map(item => item.str.trim());
    const annotations = await page.getAnnotations({intent:"any"});
    const field = (rect: Rect) => {
      const printed = entries(rect).join(" ");
      for (const widget of annotations) {
        if (widget.subtype !== "Widget" || !widget.rect || widget.rect[0] >= rect[2]-0.01 || widget.rect[2] <= rect[0]+0.01 ||
            widget.rect[1] >= rect[3]-0.01 || widget.rect[3] <= rect[1]+0.01) continue;
        const saved = widget.fieldValue;
        if (saved == null || saved === "") continue;
        if (typeof saved !== "string" || (saved.trim() !== printed && !(amountText.test(saved) && amountText.test(printed) &&
            d(saved.replace(/[$,\s]/gu,"")).eq(printed.replace(/[$,\s]/gu,""))))) throw new Error(mismatch);
      }
      return printed;
    };
    const equals = (a:string, b:string) => a.trim().replace(/\s+/gu," ").toUpperCase() === b.trim().replace(/\s+/gu," ").toUpperCase();
    const money = (rect:Rect, expected:string) => {
      const value = field(rect);
      return amountText.test(value) && d(value.replace(/[$,\s]/gu,"")).eq(expected.replaceAll(",",""));
    };
    const b = boxes[year];
    const recipientTin = field(b.recipientTin).replace(/[-\s]/gu,"");
    const payerLines = entries(b.payer);
    if (!items.some(item => item.str.trim() === "Copy B") || !items.some(item => item.str.trim() === "1099-R") ||
        !entries([400,709,460,730]).some(item => item === String(year).slice(2) || item === String(year)) ||
        !equals(payerLines[0] ?? "", row.payer) || !equals(field(b.recipient), proof.recipientName) ||
        !/^\d{2}-?\d{7}$/u.test(field(b.payerTin)) || field(b.payerTin).replace("-","") !== row.payerTin?.replace("-","") ||
        !(recipientTin === ssn || /^[*Xx]{5}\d{4}$/u.test(recipientTin) && recipientTin.endsWith(ssn.slice(-4))) ||
        !recipientTin.endsWith(proof.recipientTinLast4) || !equals(field(b.account), row.accountReference ?? "") ||
        field(b.code) !== "7" || !money(b.gross,row.grossDistribution) || !money(b.taxable,row.taxableAmount) || !money(b.withheld,row.federalWithheld)) {
      throw new Error(mismatch);
    }
    // The same code and dollar boxes can identify either a pension or an IRA.
    // Read the printed marks on the two annual IRS layouts, including flat payer copies.
    const viewport = page.getViewport({scale: 3});
    if (viewport.width !== 1836 || viewport.height !== 2376) throw new Error(mismatch);
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const context = canvas.getContext("2d", {willReadFrequently:true});
    if (!context) throw new Error(mismatch);
    try {
      await page.render({canvas, viewport}).promise;
      const checked = (left: number, bottom: number) => {
        const [x, y] = viewport.convertToViewportPoint(left + 2, bottom + 8);
        const pixels = context.getImageData(Math.round(x),Math.round(y),18,18).data;
        let ink = 0;
        for (let i=0; i<pixels.length; i+=4) if (pixels[i]<110 && pixels[i+1]<110 && pixels[i+2]<110) ink++;
        if (ink>2 && ink<14) throw new Error(mismatch);
        return ink>=14;
      };
      // An empty text extraction can also mean a scanned number or a drawn glyph.
      const hasInteriorInk = ([left,bottom,right,top]: Rect) => {
        const [x,y] = viewport.convertToViewportPoint(left+1,top-1);
        const pixels=context.getImageData(Math.ceil(x),Math.ceil(y),Math.floor((right-left-2)*3),Math.floor((top-bottom-2)*3)).data;
        return pixels.some((value,index) => index%4===0 && value<140 && pixels[index+1]<140 && pixels[index+2]<140);
      };
      reconcileRetirementOriginalBoxes(year, field, hasInteriorInk, firstStateBoxes);
      if ((ohioStateBoxes || uncorrected2026) && checked(244.8, 757.75)) throw new Error(mismatch);
      const ira = year===2025 ? checked(377.3,529.501) : checked(364.4,556.501);
      const row2b = year===2025 ? 664.5 : 670.501;
      if (ira !== row.isIraSepSimple || checked(374.8,row2b) !== row.taxableAmountNotDetermined ||
          checked(461.2,row2b) || (year===2026 && checked(411.6,556.501))) throw new Error(mismatch);
    } finally {
      canvas.width = canvas.height = 0;
    }
    return hash;
  } finally {
    await task.destroy();
  }
}

export async function readConfirmedPensionCopyB(state:GuidedFlowState, proof:GuidedEmployerPension, workspaceId:string|null) {
  if (proof.copyBDelivery !== "local-copy-b") return undefined;
  const file = workspaceId && proof.copyBSha256 && await getCachedWorkspaceDocumentFile(workspaceId, pensionCopyBDocumentId(proof.copyBSha256));
  if (!file || await inspectEmployerPensionCopyB(file,state,proof) !== proof.copyBSha256) throw new Error(mismatch);
  return new Uint8Array(await file.arrayBuffer());
}
