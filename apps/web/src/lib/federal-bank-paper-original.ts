import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import Decimal from "decimal.js";
import { loadPdfJs } from "./uploaded-document-detection";

type ExpectedInterest = {
  taxYear: 2025 | 2026; recipientName: string; recipientSsn: string;
  bank: { payer: string; payerTin?: string; accountReference?: string; interestIncome: string; federalWithheld?: string };
};
type Rect = readonly [number, number, number, number];
type Box = { field: string; rect: Rect };
type Annotation = {
  fieldName?: string; rect?: number[]; subtype?: string; fieldType?: string; hidden?: boolean;
  rotation?: number; annotationFlags?: number; fieldValue?: string; textContent?: string[]; hasAppearance?: boolean;
};
type PdfSurface = { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D };
type SurfaceFactory = { create(width: number, height: number): PdfSurface; destroy(surface: PdfSurface): void };
type Printed = { str: string; width: number; transform: number[] };
const prefix = "topmostSubform[0].CopyB[0].";
const right = "RghtColumn[0].";
const left = "LeftColumn[0].";
function box(path: string, rect: Rect): Box { return { field: prefix + path, rect }; }
// The recipient Copy B widgets of the January 2024 continuous-use form.
const cells: Box[] = [
  box("CopyBHeader[0].CalendarYear2_1[0]", [432,687,460.8,695.999]),
  box(left+"f2_1[0]", [52.4,659.999,294.2,736]), box(left+"f2_2[0]", [52.4,612,171.8,649.999]),
  box(left+"f2_3[0]", [173.8,612,294.2,649.999]), box(left+"f2_4[0]", [52.4,576,294.2,602]),
  box(left+"f2_5[0]", [52.4,540,294.2,566]), box(left+"f2_6[0]", [52.4,504,294.2,530]),
  box(left+"f2_7[0]", [52.4,432,294.2,458]), box(right+"f2_8[0]", [296.2,720,395,746]),
  box(right+"Box1[0].f2_9[0]", [302.4,684,395,695.999]), box(right+"Box2[0].f2_10[0]", [302.4,648,495.8,659.999]),
  box(right+"Box3[0].f2_11[0]", [302.4,612,495.8,623.999]), box(right+"Box4[0].f2_12[0]", [302.4,588.002,395,600.001]),
  box(right+"Box5[0].f2_13[0]", [403.2,588.002,495.8,600.001]), box(right+"Box6[0].f2_14[0]", [302.4,564.001,395,576]),
  box(right+"f2_15[0]", [397,563.998,495.8,575.999]), box(right+"Box8[0].f2_16[0]", [302.4,528.001,395,540]),
  box(right+"Box9[0].f2_17[0]", [403.2,528.001,495.8,540]), box(right+"Box10[0].f2_18[0]", [302.4,492.001,395,504]),
  box(right+"Box11[0].f2_19[0]", [403.2,492.001,495.8,504]), box(right+"Box12[0].f2_20[0]", [302.4,468,395,479.999]),
  box(right+"Box13[0].f2_21[0]", [403.2,468,495.8,479.999]), box(right+"Box14[0].f2_22[0]", [296.2,432,395,444]),
  box(right+"Boxes15_16_17[0].f2_23[0]", [397,443.999,423.8,456]), box(right+"Boxes15_16_17[0].f2_24[0]", [397,432,423.8,443.999]),
  box(right+"Boxes15_16_17[0].f2_25[0]", [425.8,443.999,495.8,456]), box(right+"Boxes15_16_17[0].f2_26[0]", [425.8,432,495.8,443.999]),
  box(right+"Boxes15_16_17[0].f2_27[0]", [504,444.002,576,456.001]), box(right+"Boxes15_16_17[0].f2_28[0]", [504,432,576,443.999]),
  box("CopyBHeader[0].c2_1[0]", [244.8,757.5,254.8,767.5]), box(left+"c2_2[0]", [268.399,474,276.399,482]),
];
function hold(reason: string): never { throw new Error("Review the original Form 1099-INT. " + reason); }
function name(value: string) { return value.trim().replace(/\s+/g, " ").toLowerCase(); }
function money(value: string) {
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(value)) hold("A box amount is missing or has unsupported precision.");
  return new Decimal(value.replaceAll(",", ""));
}

// PDF.js assigns font IDs per opened document. Compare the official drawing,
// including all labels, geometry and paint operations, independent of those IDs.
// The pinned sample is checked again by the physical test when PDF.js changes.
function verifyTemplate(ops: { fnArray: number[]; argsArray: unknown[][] }, code: Awaited<ReturnType<typeof loadPdfJs>>["OPS"]) {
  const start = ops.fnArray[0] === code.save ? 1 : 0;
  const length = 1142;
  const fonts = new Map<string, string>();
  const template = ops.fnArray.slice(start, start + length).map((id, i) => [id, ops.argsArray[start + i]]);
  const serialized = JSON.stringify(template, (key, value: unknown) => {
    if (key === "fontChar") return undefined; // PDF.js internal font character.
    if (typeof value === "string" && /^g_d\d+_f\d+$/.test(value)) {
      if (!fonts.has(value)) fonts.set(value, "font-" + fonts.size);
      return fonts.get(value);
    }
    return value;
  });
  if (bytesToHex(sha256(new TextEncoder().encode(serialized))) !== "f6c94b98ccfbeede02e02d57d8a9790b412225070393118f3231b41b8c30caff")
    hold("Choose the supported, single official recipient Copy B.");
  const plainText = new Set<number>([code.save, code.restore, code.beginText, code.endText, code.dependency,
    code.setFont, code.setLeading, code.setTextMatrix, code.showText, code.nextLine]);
  for (let i = start + length; i < ops.fnArray.length; i++) {
    const operation = ops.fnArray[i];
    if (operation === code.setFillRGBColor && ops.argsArray[i][0] === "#000000") continue;
    if (!plainText.has(operation)) hold("The original contains additional artwork or unsupported text.");
  }
}

function printedCells(items: Printed[]) {
  const found = cells.map(() => [] as string[]);
  // The official Copy B contributes 89 nonempty positioned text items.
  for (const item of items.slice(89)) {
    const [a,b,c,d,x,y] = item.transform;
    const index = cells.findIndex(({ rect: [l,bottom,r,top] }) => x >= l && x + item.width <= r && y >= bottom && y < top);
    if (index < 0 || a <= 0 || d <= 0 || b !== 0 || c !== 0 || item.width <= 0) hold("Printed information is outside the supported fields.");
    found[index].push(item.str.trim());
  }
  return found;
}

function widgetLines(widget: Annotation | undefined, cell: Box, flag: boolean): string[] {
  if (!widget) return [];
  const rect = widget.rect;
  if (widget.subtype !== "Widget" || widget.fieldType !== (flag ? "Btn" : "Tx") || widget.hidden !== false ||
      widget.rotation !== 0 || typeof widget.annotationFlags !== "number" || (widget.annotationFlags & 39) !== 4 ||
      rect?.length !== 4 || !cell.rect.every((v,i) => Math.abs(v - rect[i]) <= 0.001))
    hold("A field is hidden, misplaced or unsupported.");
  const value = widget.fieldValue;
  if (flag) {
    if (value !== "Off") hold("A corrected or FATCA box is marked.");
    return [];
  }
  const visible = widget.textContent ?? [];
  if (typeof value !== "string" || !Array.isArray(visible) || visible.some(line => typeof line !== "string")) hold("A field cannot be verified.");
  if (!value.trim() && !visible.length) return [];
  if (!widget.hasAppearance || !visible.length || name(value) !== name(visible.join(" "))) hold("The saved field and printed appearance disagree.");
  return visible.map(line => line.trim()).filter(Boolean);
}

function matchesPayer(lines: string[], expected: string): boolean {
  const [institution, ...address] = lines;
  if (!institution || !expected.trim() || name(institution) !== name(expected)) return false;
  if (address.length === 0) return true;
  // The official payer field can include mailing and telephone information.
  // Recognize a domestic address block without accepting a second issuer name.
  if (/^(?:tel(?:ephone)?[ .:]*)?(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}$/i.test(address.at(-1) ?? "")) address.pop();
  const locality = address.pop() ?? "";
  if (!/^[A-Z][A-Z .'-]+,? [A-Z]{2} \d{5}(?:-\d{4})?$/i.test(locality)) return false;
  const [street, unit] = address;
  if (unit && !/^(?:suite|ste\.?|unit|floor|fl\.?|#)\s*[A-Z0-9-]+$/i.test(unit)) return false;
  return address.length <= 2 && /^(?:\d+[A-Z]?\s+\S.+|P\.?\s*O\.?\s+Box\s+\d+)$/i.test(street ?? "");
}

function checkFacts(values: string[][], expected: ExpectedInterest) {
  const one = (i: number) => {
    if (values[i].length > 1) hold("A field contains more than one value.");
    return values[i][0] ?? "";
  };
  const bank = expected.bank;
  if (one(0) !== String(expected.taxYear)) hold("The calendar year differs or is missing.");
  if (!matchesPayer(values[1], bank.payer)) hold("The payer name differs or is missing.");
  const tin = one(2);
  if (!/^\d{2}-?\d{7}$/.test(tin) || !bank.payerTin || !/^\d{2}-?\d{7}$/.test(bank.payerTin) ||
      tin.replace("-","") === "000000000" || tin.replace("-","") !== bank.payerTin.replace("-","")) hold("Confirm the complete payer EIN.");
  const ssn = one(3);
  if (!/^(?:\d{9}|\d{3}-\d{2}-\d{4})$/.test(ssn) || !/^(?:\d{9}|\d{3}-\d{2}-\d{4})$/.test(expected.recipientSsn) ||
      ssn.replaceAll("-","") === "000000000" || ssn.replaceAll("-","") !== expected.recipientSsn.replaceAll("-","") || !name(expected.recipientName) || name(one(4)) !== name(expected.recipientName))
    hold("Confirm the recipient name and full SSN on the printed original.");
  if (bank.accountReference?.trim() && one(7) !== bank.accountReference.trim()) hold("The account reference differs or is missing.");
  if (one(8) && !/^\d{9}$/.test(one(8))) hold("The payer routing number cannot be read.");
  const interest = money(one(9));
  if (!interest.gt(0) || !interest.eq(money(bank.interestIncome))) hold("The original box 1 amount differs.");
  const withholding = money(one(12) || "0");
  if (!withholding.eq(money(bank.federalWithheld ?? "0"))) hold("The original Box 4 federal withholding differs.");
  for (let i = 10; i < cells.length; i++) {
    if (i === 12) continue;
    const value = one(i);
    if (!value) continue;
    const monetary = (i <= 21 && i !== 15) || i === 27 || i === 28;
    if (!monetary || !money(value).isZero()) hold("Another box or election requires review.");
  }
}

/** Verify domestic interest and any Box 4 withholding against the recipient's original. */
export async function inspectFederalBankPaperOriginal(file: File, expected: ExpectedInterest): Promise<void> {
  const pdfjs = await loadPdfJs();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), useWorkerFetch: false });
  try {
    const pdf = await task.promise;
    if (pdf.numPages !== 1) hold("Choose one recipient Copy B.");
    const page = await pdf.getPage(1);
    if (page.rotate !== 0 || page.view.join(",") !== "0,0,612,792" || page.userUnit !== 1) hold("Choose the original upright letter-size Copy B.");
    const ops = await page.getOperatorList({ annotationMode: pdfjs.AnnotationMode.DISABLE });
    verifyTemplate(ops, pdfjs.OPS);
    const printed = printedCells((await page.getTextContent()).items.filter((item): item is Printed & typeof item => "str" in item && Boolean(item.str.trim())));
    const annotations: Annotation[] = await page.getAnnotations({ intent: "any" });
    const widgets = new Map(annotations.map(w => [w.fieldName,w]));
    if (annotations.length && (annotations.length !== cells.length || !cells.every(cell => widgets.has(cell.field)))) hold("A form field is duplicated, missing or unsupported.");
    const viewport = page.getViewport({ scale: 2 });
    const factory = pdf.canvasFactory as SurfaceFactory;
    const surface = factory.create(viewport.width, viewport.height);
    try {
      await page.render({ canvas: surface.canvas, viewport }).promise;
      const values = cells.map((cell, i) => {
        const native = widgetLines(widgets.get(cell.field), cell, i >= 29);
        if (native.length && printed[i].length && name(native.join(" ")) !== name(printed[i].join(" "))) hold("The printed and editable fields disagree.");
        const lines = native.length ? native : printed[i];
        const [l,b,r,t] = cell.rect;
        const inset = i >= 29 ? 2 : 1;
        const [x,y] = viewport.convertToViewportPoint(l + inset, t - inset);
        const pixels = surface.context.getImageData(Math.ceil(x), Math.ceil(y), Math.floor(2*(r-l-2*inset)), Math.floor(2*(t-b-2*inset))).data;
        const ink = pixels.some((v: number,j: number) => j%4 === 0 && v + pixels[j+1] + pixels[j+2] < 550);
        if (ink !== Boolean(lines.length)) hold("Visible marks differ from the readable contents of a field.");
        return lines;
      });
      checkFacts(values, expected);
    } finally { factory.destroy(surface); }
  } finally { await task.destroy(); }
}
