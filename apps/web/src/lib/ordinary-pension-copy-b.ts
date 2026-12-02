import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { d } from "@/utils/decimal";
import type { GuidedFlowState } from "./guided-interview-flow";
import type { GuidedEmployerPension } from "./guided-employer-pension";
import { loadPdfJs } from "./uploaded-document-detection";
import { getCachedWorkspaceDocumentFile } from "./workspace-document-file-cache";

const mismatch = "The completed, one-page payer Copy B must match the year, payer, recipient, account, distribution code, amounts and withholding you entered. For a different printed layout, use the separately held paper original.";
type Rect = readonly [number, number, number, number];
const boxes = {
  2025: {payer:[52,660,294,732], payerTin:[50,612,173,624], recipientTin:[173,612,295,624], recipient:[52,564,294,600], account:[50,432,238,444],
    gross:[302,720,395,732], taxable:[302,684,395,696], withheld:[403,612,496,624], code:[296,528,366,540]},
  2026: {payer:[52,720,294,744], payerTin:[52,612,172,624], recipientTin:[174,612,294,624], recipient:[52,576,294,600], account:[52,432,237,444],
    gross:[305,720,395,732], taxable:[305,690,395,702], withheld:[406,630,496,642], code:[296,552,345,564]},
} as const;

export async function inspectEmployerPensionCopyB(file: Blob, state: GuidedFlowState, proof: GuidedEmployerPension) {
  const year = state.taxYear, row = state.sectionData["income-retirement"]?.entries[0];
  const ssn = state.sectionData["personal-info"]?.ssn?.replace(/\D/gu, "");
  if ((year !== 2025 && year !== 2026) || !row || !proof.recipientName || !proof.recipientTinLast4 || !ssn || !file.size || file.size > 10_000_000) throw new Error(mismatch);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const hash = bytesToHex(sha256(bytes));
  const pdfjs = await loadPdfJs();
  const task = pdfjs.getDocument({data:bytes, useWorkerFetch:false});
  try {
    const doc = await task.promise;
    if (doc.numPages !== 1) throw new Error(mismatch);
    const page = await doc.getPage(1);
    const items = (await page.getTextContent()).items.flatMap(item => "str" in item && item.str.trim() ? [item] : []);
    const entries = (rect: Rect) => items.filter(item => item.transform[4] >= rect[0]-0.5 && item.transform[4] < rect[2] &&
      item.transform[5] > rect[1] && item.transform[5] <= rect[3]).map(item => item.str.trim());
    const field = (rect:Rect) => entries(rect).join(" ");
    const equals = (a:string, b:string) => a.trim().replace(/\s+/gu," ").toUpperCase() === b.trim().replace(/\s+/gu," ").toUpperCase();
    const money = (rect:Rect, expected:string) => {
      const value = field(rect).replace(/[$,\s]/gu,"");
      return /^\d+(?:\.\d{1,2})?$/u.test(value) && d(value).eq(expected.replaceAll(",",""));
    };
    const b = boxes[year];
    const recipientTin = field(b.recipientTin).replace(/[-\s]/gu,"");
    const payerLines = entries(b.payer);
    if (!items.some(item => item.str.trim() === "Copy B") || !items.some(item => item.str.trim() === "1099-R") ||
        !entries([400,709,460,730]).some(item => item === String(year).slice(2) || item === String(year)) ||
        !payerLines.some(item => equals(item, row.payer)) || !equals(field(b.recipient), proof.recipientName) ||
        field(b.payerTin).replace(/\D/gu,"") !== row.payerTin?.replace(/\D/gu,"") ||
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
  const file = workspaceId && proof.copyBSha256 && await getCachedWorkspaceDocumentFile(workspaceId,"pension-copy-b:"+proof.copyBSha256);
  if (!file || await inspectEmployerPensionCopyB(file,state,proof) !== proof.copyBSha256) throw new Error(mismatch);
  return new Uint8Array(await file.arrayBuffer());
}
