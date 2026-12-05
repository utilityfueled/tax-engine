import Decimal from "decimal.js";
import type {
  SeededFactId,
  WorkspaceDocumentCoverage,
  WorkspaceDocumentDetectedFactRecord,
  WorkspaceDocumentKind,
  WorkspaceStructuredFactMachineValue1099DATransaction,
  WorkspaceStructuredFactMachineValue1099DivSummary,
  WorkspaceStructuredFactMachineValue1099IntSummary,
  WorkspaceStructuredFactMachineValue1099NecSummary,
  WorkspaceStructuredFactMachineValueW2Summary,
} from "@tax-engine/contracts";
import { read20261098ECopyB } from "./read-2026-1098-e-copy-b";
import { read20261099RCopyB } from "./read-2026-1099-r-copy-b";

export interface ParsedUploadedDocument {
  taxYear?: number | null;
  // Transient evidence for attachment review. Workspace records store proposals separately.
  w2OfficialCopyB?: true;
  studentLoanOfficialAmounts?: { box1: string; box2: boolean };
  kind: WorkspaceDocumentKind;
  coverage: WorkspaceDocumentCoverage;
  label: string;
  notes: string;
  seededFactIds: SeededFactId[];
  detectedFacts: WorkspaceDocumentDetectedFactRecord[];
}

export interface PreparedUploadableFile {
  name: string;
  size: number;
  verifiedSampleId?: "irs-w2-2025";
  detectedDocument?: ParsedUploadedDocument | null;
}

interface ExtractedTextItem {
  str?: string;
  transform?: number[];
  width?: number;
}

type NecCopyB = { amount: string | null; taxYear: number | null };
type StateW2CopyB = {
  firstNameAndInitial: string; lastName: string; suffix: string; employeeSsn: string; employerEin: string;
  employerStateId: string; stateWages: string; stateWithholding: string; medicareWages: string;
  /** 2 only when the home-state row is printed first and the PA row second (a reciprocal refund claim). */
  statePrintedRow?: 2;
  /** The second Box 15-17 row when the employer printed one (for example a commuter's home-state row). */
  otherStateRows: Array<{ state: string; employerStateId: string; wages: string; withheld: string }>;
  /** Box 18-20 rows as printed; they do not change PA-40 line 1a. */
  localRows: Array<{ wages: string; withheld: string; name: string }>;
};
type FederalW2Identity = { firstNameAndInitial: string; lastName: string; employeeSsn: string; employerEin: string };
export type W2Box12Entry = {code: string; amount: string};
type PdfPageSurface = {canvas: HTMLCanvasElement; context: CanvasRenderingContext2D};
type PdfSurfaceFactory = {create: (width:number,height:number) => PdfPageSurface; destroy: (surface:PdfPageSurface) => void};
type W2Box12 = {entries: W2Box12Entry[]; blankCells: PdfRectangle[]};
type OhioReciprocalStateRow = {
  printedRow: 1 | 2;
  state: "OH" | "PA";
  employerStateId?: string;
  wages: string;
  withheld: string;
};
type W2PayrollAmount = { amount: string | null; blankCell?: PdfRectangle };
type W2CopyB = {
  taxYear: 2025 | 2026;
  wages: string | null;
  withheld: string | null;
  socialSecurityWages?: W2PayrollAmount;
  socialSecurityWithheld?: W2PayrollAmount;
  medicareWages?: W2PayrollAmount;
  medicareWithheld?: W2PayrollAmount;
  statutoryEmployee?: { marked: boolean; rect: PdfRectangle };
  allocatedTips?: W2PayrollAmount;
  dependentCare?: W2PayrollAmount;
  box12?: W2Box12 | null;
  federalIdentity?: FederalW2Identity;
  informationalPacket?: boolean;
  stateOriginal?: StateW2CopyB;
  ohioReciprocalStateRows?: OhioReciprocalStateRow[];
};
type PdfRectangle = readonly [number, number, number, number];
type PdfAnnotation = {
  subtype?: string;
  fieldName?: string;
  fieldType?: string;
  rect?: number[];
  rotation?: number;
  hidden?: boolean;
  annotationFlags?: number;
  fieldValue?: unknown;
  hasAppearance?: boolean;
  textContent?: unknown;
};

const copyBYearRect: PdfRectangle = [417.6, 687, 446.4, 695.999];
const copyBAmountRect: PdfRectangle = [309.6, 648, 494.8, 659.999];
const copyBFieldPrefix = "topmostSubform[0].CopyB[0].";

// Undefined means no value was supplied. Null means the field has uncertain evidence.
type NecFieldEvidence = string | undefined | null;
type NecFieldParser = (text: string) => string | null;

function parseNecCopyBYear(text: string) {
  return /^20\d{2}$/.test(text) ? text : null;
}

function parseNecCopyBAmount(text: string) {
  return /^(?:\d+|\d{1,3}(?:,\d{3})+)\.\d{2}$/.test(text) ? normalizeAmount(text) : null;
}

function parseNecCopyBWidgetAmount(text: string) {
  const cents = /^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(text) ? `${text}.00` : text;
  return parseNecCopyBAmount(cents);
}

function readTextWidget(
  annotations: PdfAnnotation[], fieldName: string, expected: PdfRectangle, parse: NecFieldParser, multiline = false,
): NecFieldEvidence {
  const [left, bottom, right, top] = expected;
  const candidates = annotations.filter(({ fieldName: name, rect }) => name === fieldName || (
    rect?.length === 4 && rect[0] < right && rect[2] > left && rect[1] < top && rect[3] > bottom
  ));
  if (candidates.length === 0) return undefined;
  const [widget] = candidates;
  const { rect } = widget;
  // PDF annotation flags for Invisible, Hidden and NoView.
  const hiddenFlags = 1 | 2 | 32;
  if (candidates.length !== 1 || widget.fieldName !== fieldName || widget.subtype !== "Widget"
    || widget.fieldType !== "Tx" || widget.rotation !== 0 || widget.hidden !== false
    || typeof widget.annotationFlags !== "number" || (widget.annotationFlags & hiddenFlags) !== 0
    || rect?.length !== 4 || !expected.every((coord, index) => Math.abs(coord - rect[index]) <= 0.001)
    || typeof widget.fieldValue !== "string") return null;

  const value = widget.fieldValue.trim();
  const appearance = widget.textContent;
  if (value === "" && (appearance === undefined || (Array.isArray(appearance) && appearance.length === 0))) return undefined;
  if (!widget.hasAppearance || !Array.isArray(appearance) || appearance.length === 0 || (!multiline && appearance.length !== 1)
    || !appearance.every(line => typeof line === "string")) return null;
  const parsed = parse(value);
  return parsed === parse(appearance.join(" ").trim()) ? parsed : null;
}

function agreeNecCopyBField(text: NecFieldEvidence, widget: NecFieldEvidence): string | null {
  if (text === undefined) return widget ?? null;
  return widget === undefined || widget === text ? text : null;
}

type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
let pdfJsPromise: Promise<{ pdfjs: PdfJs; worker?: InstanceType<PdfJs["PDFWorker"]> }> | undefined;

export async function openUploadedPdf(data: Uint8Array) {
  pdfJsPromise ??= import("pdfjs-dist/legacy/build/pdf.mjs").then((pdfjs) => {
    // Keep one browser worker for the module. An explicitly supplied worker
    // stays alive when any individual document loading task is destroyed.
    const worker = typeof window === "undefined" ? undefined : pdfjs.PDFWorker.create({
      port: new Worker(new URL("pdfjs-dist/legacy/build/pdf.worker.mjs", import.meta.url), { type: "module" }),
    });
    return { pdfjs, worker };
  }).catch((error: unknown) => {
    pdfJsPromise = undefined;
    throw error;
  });
  const { pdfjs, worker } = await pdfJsPromise;
  return { task: pdfjs.getDocument({ data, useWorkerFetch: false, worker }), pdfjs };
}

function groupPageText(items: ExtractedTextItem[]) {
  const rows = new Map<number, Array<{ x: number; text: string }>>();

  for (const item of items) {
    const text = typeof item.str === "string" ? item.str.trim() : "";

    if (!text) {
      continue;
    }

    const [x = 0, y = 0] = Array.isArray(item.transform)
      ? [item.transform[4] ?? 0, item.transform[5] ?? 0]
      : [0, 0];
    const rowKey = Math.round(y);
    const row = rows.get(rowKey) ?? [];

    row.push({ x, text });
    rows.set(rowKey, row);
  }

  return [...rows.entries()]
    .sort((left, right) => right[0] - left[0])
    .map(([, row]) => row.sort((left, right) => left.x - right.x).map((entry) => entry.text).join(" "))
    .join("\n");
}

async function readNecCopyB(items: ExtractedTextItem[], readAnnotations: () => Promise<PdfAnnotation[]>): Promise<NecCopyB | null> {
  const positioned = items.flatMap(source => {
    const { str, transform, width } = source;
    const [scaleX, skewY, skewX, scaleY, x, y] = transform ?? [];
    const text = str?.trim();
    return text && Number.isFinite(x) && Number.isFinite(y)
      && typeof width === "number" && Number.isFinite(width) && width >= 0
      ? [{ source, text, x, y, width, horizontal: scaleX > 0 && scaleY > 0 && skewX === 0 && skewY === 0 }]
      : [];
  });
  const onRow = (y: number) => positioned.filter(item => Math.abs(item.y - y) <= 1);
  const label = (y: number, left: number, right: number) => onRow(y)
    .filter(item => item.horizontal && item.x >= left && item.x <= right)
    .sort((a, b) => a.x - b.x)
    .map(item => item.text).join(" ");

  // Coordinates are in PDF points for the official December 2026 Copy B.
  if (label(729.78, 397, 468) !== "Form 1099-NEC"
    || label(712.44, 396, 469) !== "(Rev. December 2026)"
    || label(669.77, 539, 578) !== "Copy B"
    || label(649.77, 517, 578) !== "For Recipient"
    || label(676, 297, 410) !== "1a Nonemployee compensation"
    || label(640, 297, 387) !== "1b Cash tips"
    || label(650.86, 300, 307) !== "$") return null;

  const inRect = ([, bottom, , top]: PdfRectangle) => positioned.filter(item => item.y >= bottom && item.y <= top);
  const fieldText = (row: typeof positioned, [left, , right]: PdfRectangle, parse: NecFieldParser): NecFieldEvidence => {
    const entries = row.filter(item => item.x < right && item.x + item.width >= left);
    if (entries.length === 0) return undefined;
    const entry = entries[0];
    if (entries.length !== 1 || !entry.horizontal || entry.width === 0
      || entry.x < left || entry.x + entry.width > right) return null;
    return parse(entry.text);
  };
  const annotations = await readAnnotations().catch(() => null);
  if (!annotations) return { amount: null, taxYear: null };
  const widgetAmount = readTextWidget(annotations, copyBFieldPrefix + "RightCol[0].f2_20[0]", copyBAmountRect, parseNecCopyBWidgetAmount);
  const printedAmount = widgetAmount === undefined
    ? fieldText(onRow(650.86), copyBAmountRect, parseNecCopyBAmount)
    : fieldText(inRect(copyBAmountRect), copyBAmountRect, parseNecCopyBWidgetAmount);
  const amount = agreeNecCopyBField(printedAmount, widgetAmount);
  const markers = onRow(700).filter(item => item.horizontal && item.x >= 399 && item.x <= 409
    && item.text === "For calendar year");
  let taxYear: number | null = null;
  const year = agreeNecCopyBField(
    fieldText(inRect(copyBYearRect), copyBYearRect, parseNecCopyBYear),
    readTextWidget(annotations, copyBFieldPrefix + "PgHeader[0].CalendarYear[0].f2_1[0]", copyBYearRect, parseNecCopyBYear),
  );
  if (markers.length === 1 && year !== null) {
    // Removing the printed marker keeps other explicit years in play without
    // interpreting a bare ZIP code or account number as its field value.
    const remaining = items.filter(item => item !== markers[0].source);
    const proposed = Number(year);
    const otherYears = explicitDocumentTaxYears(normalizeParsingText(groupPageText(remaining)));
    if ([...otherYears].every(otherYear => otherYear === proposed)) taxYear = proposed;
  }
  return { amount, taxYear };
}

const w2CopyBLabel = "Copy B—To Be Filed With Employee’s FEDERAL Tax Return.";

function positionW2CopyB(items: ExtractedTextItem[]) {
  return items.flatMap(({ str, transform: t, width }) => (
    str?.trim() && t?.length === 6 && typeof width === "number" && Number.isFinite(width)
      ? [{ text: str.trim(), x: t[4], y: t[5], width, horizontal: t[0] > 0 && t[1] === 0 && t[2] === 0 && t[3] > 0 }]
      : []
  ));
}

function hasW2CopyBAnchors(positioned: ReturnType<typeof positionW2CopyB>, taxYear: 2025 | 2026, offset: number) {
  const anchors = [
    { text: "Wages, tips, other compensation", x: 347.652, y: 328.001 },
    { text: "Federal income tax withheld", x: 470.83, y: 328.001 },
    { text: "W-2", x: 57.6, y: 36.864 },
    { text: "Wage and Tax Statement", x: 106.501, y: 41.454 },
    { text: String(taxYear), x: 289.441, y: 36.828 },
    { text: w2CopyBLabel, x: 36, y: 24.887 },
  ];
  return anchors.every(({ text, x, y }) => positioned.filter(item =>
    item.text === text && item.horizontal && Math.abs(item.x - x) <= 0.5 && Math.abs(item.y - y - offset) <= 0.5
  ).length === 1);
}

function w2CopyBTextInRect(positioned: ReturnType<typeof positionW2CopyB>, [left, bottom, right, top]: PdfRectangle) {
  return positioned.filter(item => item.y >= bottom && item.y <= top && item.x < right && item.x + item.width >= left);
}

function readW2CopyBPrintedAmount(positioned: ReturnType<typeof positionW2CopyB>, rect: PdfRectangle, parse: NecFieldParser): NecFieldEvidence {
  const [entry, ...otherEntries] = w2CopyBTextInRect(positioned, rect);
  if (!entry) return undefined;
  const [left, , right] = rect;
  return otherEntries.length === 0 && entry.horizontal && entry.width > 0
    && entry.x >= left && entry.x + entry.width <= right ? parse(entry.text) : null;
}

function readW2PayrollCells(
  positioned: ReturnType<typeof positionW2CopyB>, annotations: PdfAnnotation[], prefix: string,
  year: 2025 | 2026, bottomPanel = false,
) {
  const offset = bottomPanel ? 396 : 0;
  function readCell(bottom: number, top: number, labelY: number, labels: readonly (readonly [string, number])[],
    field: string, column: "left" | "right"): W2PayrollAmount {
    const [left, right] = column === "left" ? [332.2, 452.6] : [454.6, 574];
    const rect: PdfRectangle = [left, bottom - offset, right, top - offset];
    if (!labels.every(([text, x]) => positioned.filter(item => item.horizontal && item.text === text
        && Math.abs(item.x - x) <= 0.5 && Math.abs(item.y - (labelY - offset)) <= 0.5).length === 1)) {
      return { amount: null };
    }
    const printed = readW2CopyBPrintedAmount(positioned, rect, parseNecCopyBWidgetAmount);
    const widget = readTextWidget(annotations, prefix + field, rect, parseNecCopyBWidgetAmount);
    if (printed === undefined && widget === undefined) return { amount: "0.00", blankCell: rect };
    return { amount: agreeNecCopyBField(printed, widget) };
  }
  // The left checkbox is statutory employment. The adjacent retirement checkbox
  // has different tax consequences and sits outside this rectangle on both forms.
  const bottom = (year === 2025 ? 565.699 : 577.701) - offset;
  const statutoryRect: PdfRectangle = [348.6, bottom, 358.6, bottom + 10];
  const statutoryField = prefix + "Statutory_ReadOrder[0].c2_" + (bottomPanel ? "6" : "2") + "[0]";
  const widget = annotations.find(field => field.fieldName === statutoryField);
  const value = widget?.fieldValue;
  const marked = value != null && value !== "" && value !== false && value !== "Off";
  return {
    statutoryEmployee: { marked, rect: statutoryRect },
    socialSecurityWages: readCell(684, 695.999, 700.003, [["3", 338.7], ["Social security wages", 348.43]],
      "Box3_ReadOrder[0]." + (bottomPanel ? "f2_55[0]" : "f2_11[0]"), "left"),
    socialSecurityWithheld: readCell(684, 695.999, 700.003, [["4", 461.1], ["Social security tax withheld", 470.83]],
      bottomPanel ? "f2_56[0]" : "f2_12[0]", "right"),
    medicareWages: readCell(660.002, 672.001, 676.002, [["5", 338.7], ["Medicare wages and tips", 348.43]],
      "Box5_ReadOrder[0]." + (bottomPanel ? "f2_57[0]" : "f2_13[0]"), "left"),
    medicareWithheld: readCell(660.002, 672.001, 676.002, [["6", 461.1], ["Medicare tax withheld", 470.83]],
      bottomPanel ? "f2_58[0]" : "f2_14[0]", "right"),
    allocatedTips: readCell(636.001, 648, 652.001, [["8", 461.1], ["Allocated tips", 470.83]],
      bottomPanel ? "f2_60[0]" : "f2_16[0]", "right"),
    dependentCare: readCell(612, 623.999, 628.003, [["10", 457.6], ["Dependent care benefits", 471.222]],
      (year === 2026 ? "Box10_ReadOrder[0]." : "") + (bottomPanel ? "f2_62[0]" : "f2_18[0]"), "right"),
  };
}

// Both years use these four code/amount pairs on the checked employee Copy B panel.
function readW2Box12Entries(
  positioned: ReturnType<typeof positionW2CopyB>, annotations: PdfAnnotation[], prefix: string, bottomPanel = false,
): W2Box12 | null {
  const read = (slot: number, rect: PdfRectangle, parse: NecFieldParser) => {
    const field = prefix + "Box12_ReadOrder[0].f2_" + (slot + (bottomPanel ? 44 : 0)) + "[0]";
    const printed = readW2CopyBPrintedAmount(positioned, rect, parse);
    const widget = readTextWidget(annotations, field, rect, parse);
    return printed === undefined && widget === undefined ? undefined : agreeNecCopyBField(printed, widget);
  };
  const entries: W2Box12Entry[] = [];
  const blankCells: PdfRectangle[] = [];
  for (const [index, topPanelBottom] of [588.002, 564.001, 540, 516.002].entries()) {
    const y = topPanelBottom - (bottomPanel ? 396 : 0);
    const codeCell: PdfRectangle = [462.8, y, 488.6, y + 11.999];
    const amountCell: PdfRectangle = [490.6, y, 574, y + 11.999];
    const code = read(20 + 2 * index, codeCell, value => /^[A-Z]{1,2}$/u.test(value) ? value : null);
    const amount = read(21 + 2 * index, amountCell, parseNecCopyBWidgetAmount);
    if (code === undefined && amount === undefined) {
      blankCells.push(codeCell, amountCell);
      continue;
    }
    if (!code || !amount) return null;
    entries.push({code,amount});
  }
  return {entries,blankCells};
}

async function read2025W2CopyB(
  items: ExtractedTextItem[], singleUprightLetterPage: boolean, readAnnotations: () => Promise<PdfAnnotation[]>,
  inspectState: false | "OH" | "PA" | "DE" = false, inspectFederal = false,
): Promise<W2CopyB | null> {
  const positioned = positionW2CopyB(items);
  if (!hasW2CopyBAnchors(positioned, 2025, 396)) return null;

  const manual: W2CopyB = { taxYear: 2025, wages: null, withheld: null };
  if (!singleUprightLetterPage || positioned.filter(({ text }) => text === w2CopyBLabel).length !== 1
    || [...explicitDocumentTaxYears(groupPageText(items))].some(year => year !== 2025)) return manual;

  const annotations = await readAnnotations().catch(() => null);
  if (!annotations) return manual;
  const widgets = annotations.filter(({ subtype }) => subtype === "Widget");
  if (widgets.length > 0) {
    const expected = new Set([
      ...Array.from({ length: 42 }, (_, index) => `Tx:f2_${String(index + 1).padStart(2, "0")}[0]`),
      ...["c2_2", "c2_3", "c2_4"].map(name => `Btn:${name}[0]`),
    ]);
    if (widgets.length !== expected.size || !widgets.every(({ fieldName, fieldType }) =>
      fieldName?.startsWith(copyBFieldPrefix) && expected.delete(`${fieldType}:${fieldName.split(".").at(-1)}`)
    )) return manual;
  }

  const readAmount = (field: string, rect: PdfRectangle) => {
    const printed = readW2CopyBPrintedAmount(positioned, rect, widgets.length > 0 ? parseNecCopyBWidgetAmount : parseNecCopyBAmount);
    return agreeNecCopyBField(
      printed,
      readTextWidget(annotations, copyBFieldPrefix + "Col_Right[0]." + field, rect, parseNecCopyBWidgetAmount),
    );
  };
  return {
    taxYear: 2025,
    box12: readW2Box12Entries(positioned, annotations, copyBFieldPrefix + "Col_Right[0]."),
    wages: readAmount("Box1_ReadOrder[0].f2_09[0]", [333.2, 708.001, 451.6, 720]),
    withheld: readAmount("f2_10[0]", [455.6, 708.001, 574, 720]),
    ...(inspectFederal ? { federalIdentity: readFederalW2Identity(positioned, annotations, copyBFieldPrefix, false),
      ...readW2PayrollCells(positioned, annotations, copyBFieldPrefix + "Col_Right[0].", 2025) } : {}),
    ...(inspectState ? { stateOriginal: readStateW2CopyB(positioned, annotations, widgets.length > 0, inspectState) } : {}),
  };
}

// Exact 2025 employee Copy B rectangles. Private inspection does not flow into upload summaries.
function readStateW2CopyB(
  positioned: ReturnType<typeof positionW2CopyB>, annotations: PdfAnnotation[], native: boolean, wanted: "PA" | "OH" | "DE",
): StateW2CopyB | undefined {
  const cells = (field: string, rect: PdfRectangle, parse: NecFieldParser = value => value.trim().replace(/\s+/gu, " ") || null) => [
    readW2CopyBPrintedAmount(positioned, rect, parse), readTextWidget(annotations, copyBFieldPrefix + field, rect, parse),
  ] as const;
  const read = (field: string, rect: PdfRectangle, parse?: NecFieldParser) => agreeNecCopyBField(...cells(field, rect, parse));
  const addressBlock = (field: string, rect: PdfRectangle) => {
    const rows = w2CopyBTextInRect(positioned, rect);
    const normalize = (value: string) => value.trim().replace(/\s+/gu, " ");
    if (rows.some(item => !item.horizontal || item.width <= 0 || item.x < rect[0] || item.x + item.width > rect[2])) return null;
    const printed = rows.length ? normalize(rows.map(item => item.text).join(" ")) : undefined;
    const widget = readTextWidget(annotations, copyBFieldPrefix + "Col_Left[0]." + field, rect, normalize, true);
    return agreeNecCopyBField(printed, widget);
  };
  const employerAddress = addressBlock("f2_03[0]", [38, 635.998, 330.2, 695.999]);
  const employeeAddress = addressBlock("f2_08[0]", [38, 515.999, 330.2, 585.999]);
  if (![employerAddress, employeeAddress].every(address => address && /[A-Za-z]/u.test(address) && /\b\d{5}(?:-\d{4})?\b/u.test(address))) return;
  const ssn = read("BoxA_ReadOrder[0].f2_01[0]", [153.2, 732.002, 278.8, 744.001],
    value => /^(?:\d{9}|\d{3}-\d{2}-\d{4})$/u.test(value) ? value.replaceAll("-", "") : null);
  const ein = read("Col_Left[0].f2_02[0]", [38, 708.001, 330.2, 720],
    value => /^\d{2}-?\d{7}$/u.test(value) ? value.replaceAll("-", "") : null);
  const firstNameAndInitial = read("Col_Left[0].FirstName_ReadOrder[0].f2_05[0]", [38, 588.002, 171.8, 600.001]);
  const lastName = read("Col_Left[0].LastName_ReadOrder[0].f2_06[0]", [173.8, 588.002, 308.6, 600.001]);
  const suffixCells = cells("Col_Left[0].f2_07[0]", [310.6, 588.002, 330.2, 600.001]);
  const suffix = suffixCells.every(value => value === undefined) ? "" : agreeNecCopyBField(...suffixCells);
  const state = read("Boxes15_ReadOrder[0].Box15_ReadOrder[0].f2_29[0]", [38, 480.002, 63.8, 492.001]);
  const employerStateId = read("Boxes15_ReadOrder[0].f2_30[0]", [65.8, 480.002, 193.4, 492.001]);
  const parseAmount = native ? parseNecCopyBWidgetAmount : parseNecCopyBAmount;
  // A blank Box 5 (a FICA-exempt employee, for example the student exception) is zero Medicare wages.
  const box5: [string, PdfRectangle] = ["Col_Right[0].Box5_ReadOrder[0].f2_13[0]", [332.2, 660.002, 452.6, 672.001]];
  const medicareWages = cells(...box5).every(value => value === undefined) ? "0" : read(...box5, parseAmount);
  const stateWages = read("Box16_ReadOrder[0].f2_33[0]", [195.4, 480.002, 279.8, 492.001], parseAmount);
  const stateWithholding = read("Box17_ReadOrder[0].f2_35[0]", [281.8, 480.002, 359, 492.001], parseAmount);
  // A row is absent only when every one of its cells is blank; a partly printed row must read completely.
  const row = (fields: ReadonlyArray<readonly [string, PdfRectangle, NecFieldParser?]>) => {
    if (fields.every(([field, rect]) => cells(field, rect).every(value => value === undefined))) return undefined;
    return fields.map(([field, rect, parse]) => cells(field, rect).every(value => value === undefined) ? "" : read(field, rect, parse));
  };
  const second = row([["Boxes15_ReadOrder[0].f2_31[0]", [38, 455.998, 63.8, 467.999]], ["Boxes15_ReadOrder[0].f2_32[0]", [65.8, 456.001, 193.4, 468]],
    ["Box16_ReadOrder[0].f2_34[0]", [195.4, 455.998, 279.8, 467.999], parseAmount], ["Box17_ReadOrder[0].f2_36[0]", [281.8, 455.998, 359, 467.999], parseAmount]]);
  const locals = [
    row([["Box18_ReadOrder[0].f2_37[0]", [361, 480.002, 445.4, 492.001], parseAmount], ["Box19_ReadOrder[0].f2_39[0]", [447.4, 480.002, 524.6, 492.001], parseAmount], ["f2_41[0]", [526.6, 480.002, 574, 492.001]]]),
    row([["Box18_ReadOrder[0].f2_38[0]", [361, 455.998, 445.4, 467.999], parseAmount], ["Box19_ReadOrder[0].f2_40[0]", [447.4, 455.998, 524.6, 467.999], parseAmount], ["f2_42[0]", [526.6, 455.998, 574, 467.999]]]),
  ];
  // A W-2 may print the requested state on either row. Each caller qualifies the other state.
  const first = [state, employerStateId, stateWages, stateWithholding];
  const swapped = state !== wanted && second?.[0] === wanted;
  const [targetState, targetId, targetWages, targetWithheld] = swapped && second ? second : first;
  const otherStateRows = swapped ? [first] : second ? [second] : [];
  if (otherStateRows.some(([code, , wages, withheld]) => !code || !/^[A-Z]{2}$/u.test(code) || code === wanted || !wages || !withheld)) return;
  const localRows = locals.flatMap(cellsOfRow => cellsOfRow ? [cellsOfRow] : []);
  if (localRows.some(([wages, withheld, name]) => !wages || !withheld || name === null)) return;
  if (!firstNameAndInitial || !lastName || suffix === null || !ssn || !ein || targetState !== wanted || !targetId
    // Box 5 may exceed Box 16 (the PA-40 W-2 RW then reconciles it) or fall below it (PA-40 IN page 10 uses Box 16).
    || !targetWages || !medicareWages || !targetWithheld) return;
  return { firstNameAndInitial, lastName, suffix, employeeSsn: ssn, employerEin: ein, employerStateId: targetId, stateWages: targetWages, stateWithholding: targetWithheld, medicareWages,
    ...(swapped ? { statePrintedRow: 2 as const } : {}),
    otherStateRows: otherStateRows.map(([code, id, wages, withheld]) => ({ state: code ?? "", employerStateId: id ?? "", wages: wages ?? "", withheld: withheld ?? "" })),
    localRows: localRows.map(([wages, withheld, name]) => ({ wages: wages ?? "", withheld: withheld ?? "", name: name ?? "" })) };
}

// Read identity only when privately reconciling two original W-2s. Both annual
// templates use the same local rectangles. Only the second 2026 panel is shifted.
function readFederalW2Identity(positioned: ReturnType<typeof positionW2CopyB>, annotations: PdfAnnotation[],
  prefix: string, bottom: boolean): FederalW2Identity | undefined {
  const read = (path: string, number: number, rect: PdfRectangle, parse: NecFieldParser) => {
    const id = String(number + (bottom ? 44 : 0)).padStart(2, "0");
    const [left, low, right, high] = rect;
    const offset = bottom ? 396 : 0;
    const bounds: PdfRectangle = [left, low - offset, right, high - offset];
    return [
      readW2CopyBPrintedAmount(positioned, bounds, parse),
      readTextWidget(annotations, prefix + path + "f2_" + id + "[0]", bounds, parse),
    ] as const;
  };
  const name = (value: string) => value.trim().normalize("NFKC").replace(/\s+/gu, " ").toUpperCase() || null;
  const employeeSsn = agreeNecCopyBField(...read("BoxA_ReadOrder[0].", 1, [153.2, 732.002, 278.8, 744.001],
    value => /^(?:\d{9}|\d{3}-\d{2}-\d{4})$/u.test(value) ? value.replaceAll("-", "") : null));
  const employerEin = agreeNecCopyBField(...read("Col_Left[0].", 2, [38, 708.001, 330.2, 720],
    value => /^\d{2}-?\d{7}$/u.test(value) ? value.replaceAll("-", "") : null));
  const firstNameAndInitial = agreeNecCopyBField(...read("Col_Left[0].FirstName_ReadOrder[0].", 5, [38, 588.002, 171.8, 600.001], name));
  const lastName = agreeNecCopyBField(...read("Col_Left[0].LastName_ReadOrder[0].", 6, [173.8, 588.002, 308.6, 600.001], name));
  const suffix = read("Col_Left[0].", 7, [310.6, 588.002, 330.2, 600.001], name);
  if (!employeeSsn || !employerEin || !firstNameAndInitial || !lastName || suffix.some(value => value !== undefined)) return;
  return { firstNameAndInitial, lastName, employeeSsn, employerEin };
}

// Reconcile every printed state row on the occupied 2026 Copy B panel.
function read2026OhioReciprocalStateRows(positioned: ReturnType<typeof positionW2CopyB>, annotations: PdfAnnotation[],
  prefix: string, bottomPanel: boolean): OhioReciprocalStateRow[] | undefined {
  const offset = bottomPanel ? 396 : 0;
  const read = (path: string, slot: number, rect: PdfRectangle, parse: NecFieldParser) => {
    const [left, low, right, high] = rect;
    const bounds: PdfRectangle = [left, low - offset, right, high - offset];
    const field = prefix + path + "f2_" + (slot + (bottomPanel ? 44 : 0)) + "[0]";
    const printed = readW2CopyBPrintedAmount(positioned, bounds, parse);
    const widget = readTextWidget(annotations, field, bounds, parse);
    return printed === undefined && widget === undefined ? undefined : agreeNecCopyBField(printed, widget);
  };
  const text = (value: string) => value.trim().normalize("NFKC").replace(/\s+/gu, " ").toUpperCase() || null;
  const money = parseNecCopyBWidgetAmount;
  const rows: OhioReciprocalStateRow[] = [];
  for (const [printedRow, bottom, top, idBottom, idTop, statePath, slot] of [
    [1, 480.002, 492.001, 480.002, 492.001, "Boxes15_ReadOrder[0].Box15_ReadOrder[0].", 31],
    [2, 455.998, 467.999, 456.001, 468, "Boxes15_ReadOrder[0].", 33],
  ] as const) {
    const state = read(statePath, slot, [38, bottom, 63.8, top], text);
    const employerStateId = read("Boxes15_ReadOrder[0].", slot + 1, [65.8, idBottom, 193.4, idTop], text);
    const wages = read("Box16_ReadOrder[0].", printedRow + 34, [195.4, bottom, 279.8, top], money);
    const withheld = read("Box17_ReadOrder[0].", printedRow + 36, [281.8, bottom, 359, top], money);
    const local = [
      read("Box18_ReadOrder[0].", printedRow + 38, [361, bottom, 445.4, top], money),
      read("Box19_ReadOrder[0].", printedRow + 40, [447.4, bottom, 524.6, top], money),
      read("", printedRow + 42, [526.6, bottom, 574, top], text),
    ];
    if (local.some(value => value !== undefined)) return undefined;
    if ([state, employerStateId, wages, withheld].every(value => value === undefined)) continue;
    if ((state !== "OH" && state !== "PA") || employerStateId === null || !wages || !withheld) return undefined;
    rows.push({ printedRow, state, employerStateId, wages, withheld });
  }
  return rows.some(row => row.state === "OH") ? rows : undefined;
}

async function read2026W2CopyB(
  items: ExtractedTextItem[], singleUprightLetterPage: boolean, readAnnotations: () => Promise<PdfAnnotation[]>,
  inspectFederal = false, inspectOhioState = false,
): Promise<W2CopyB | null> {
  const panels = [
    { name: "Top", offset: 396, firstText: 1, firstCheck: 2, wageField: "f2_09[0]", withheldField: "f2_10[0]" },
    { name: "Bottom", offset: 0, firstText: 45, firstCheck: 6, wageField: "f2_53[0]", withheldField: "f2_54[0]" },
  ];
  const positioned = positionW2CopyB(items);
  const matches = panels.every(({ offset }) => hasW2CopyBAnchors(positioned, 2026, offset));
  if (!matches) return null;

  const manual: W2CopyB = { taxYear: 2026, wages: null, withheld: null };
  if (!singleUprightLetterPage || [...explicitDocumentTaxYears(groupPageText(items))].some(year => year !== 2026)) return manual;
  const annotations = await readAnnotations().catch(() => null);
  if (!annotations) return manual;

  const occupied = [];
  for (const panel of panels) {
    const { name, offset, firstText, firstCheck } = panel;
    const prefix = `topmostSubform[0].CopyB[0].CopyB_${name}[0].`;
    const widgets = annotations.filter(({ subtype, rect }) =>
      subtype === "Widget" && rect?.length === 4 && rect[1] >= offset && rect[3] <= offset + 396
    );
    const expected = new Set([
      ...Array.from({ length: 44 }, (_, index) => `Tx:f2_${String(firstText + index).padStart(2, "0")}[0]`),
      ...Array.from({ length: 3 }, (_, index) => `Btn:c2_${firstCheck + index}[0]`),
    ]);
    // Both original panels must retain their complete widget sets. A partly
    // flattened panel could otherwise hide a separate employer or statement.
    if (widgets.length !== expected.size || !widgets.every(({ fieldName, fieldType }) =>
      fieldName?.startsWith(prefix) && expected.delete(`${fieldType}:${fieldName.split(".").at(-1)}`)
    )) return manual;
    if (widgets.some(({ rect, fieldType, fieldValue, textContent }) => {
      const savedValue = typeof fieldValue === "string" && fieldValue.trim() !== ""
        && (fieldType !== "Btn" || fieldValue !== "Off");
      return savedValue || (Array.isArray(textContent) && textContent.length > 0)
        || (rect?.length === 4 && w2CopyBTextInRect(positioned, [rect[0], rect[1], rect[2], rect[3]]).length > 0);
    })) occupied.push(panel);
  }
  if (occupied.length !== 1) return manual;
  const [{ name, offset, wageField, withheldField }] = occupied;
  const panelPrefix = `topmostSubform[0].CopyB[0].CopyB_${name}[0].`;
  const prefix = panelPrefix + "Col_Right[0].";
  const readAmount = (field: string, left: number, right: number) => {
    const rect: PdfRectangle = [left, 312.001 + offset, right, 324 + offset];
    const amount = readTextWidget(annotations, prefix + field, rect, parseNecCopyBWidgetAmount);
    if (amount == null) return null;
    return agreeNecCopyBField(readW2CopyBPrintedAmount(positioned, rect, parseNecCopyBWidgetAmount), amount);
  };
  return {
    taxYear: 2026,
    ...(inspectFederal ? { federalIdentity: readFederalW2Identity(positioned, annotations, panelPrefix, name === "Bottom"),
      ...readW2PayrollCells(positioned, annotations, prefix, 2026, name === "Bottom") } : {}),
    ...(inspectOhioState ? { ohioReciprocalStateRows: read2026OhioReciprocalStateRows(positioned, annotations, panelPrefix, name === "Bottom") } : {}),
    box12: readW2Box12Entries(positioned, annotations, prefix, name === "Bottom"),
    wages: readAmount("Box1_ReadOrder[0]." + wageField, 333.2, 451.6),
    withheld: readAmount(withheldField, 455.6, 574),
  };
}

async function readPdf(file: File, detectOriginal: boolean, inspectState: false | "OH" | "PA" | "DE" = false, inspectFederal = false): Promise<{
  text: string;
  necCopyB: NecCopyB | null;
  w2CopyB: W2CopyB | null;
  reviewStatement: ParsedUploadedDocument | null;
}> {
  const { task } = await openUploadedPdf(new Uint8Array(await file.arrayBuffer()));
  try {
    const pdf = await task.promise;
    const pageTexts: string[] = [];
    let necCopyB: NecCopyB | null = null;
    let w2CopyB: W2CopyB | null = null;
    let reviewStatement: ParsedUploadedDocument | null = null;
    let w2InformationalCover = false;
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const textContent = await page.getTextContent();
      const items = textContent.items as ExtractedTextItem[];
      const pageText = groupPageText(items);
      pageTexts.push(pageText);
      if (detectOriginal) {
        if (pageNumber === 1 && pdf.numPages > 1) {
          w2InformationalCover = /File Forms W-2 and W-3 Electronically for Free/.test(pageText)
            && /www\.ssa\.gov\/bso\b/.test(pageText)
            && /CAUTION:\s*DO NOT FILE/.test(pageText)
            && /Copy A of this form is provided for informational purposes only\./.test(pageText);
        }
        const letterPage = page.view.join(",") === "0,0,612,792";
        const singleUprightLetterPage = pdf.numPages === 1 && page.rotate === 0 && letterPage;
        const readAnnotations = () => page.getAnnotations({ intent: "any" });
        if (singleUprightLetterPage) necCopyB = await readNecCopyB(items, readAnnotations);
        if (pageNumber === 1 && pdf.numPages <= 2 && letterPage && page.rotate === 0
          && /1099-DIV/u.test(pageText) && /Copy B/u.test(pageText)
          && /Total ordinary dividends/iu.test(pageText) && /Qualified dividends/iu.test(pageText)) {
          reviewStatement = {kind:"1099-div",coverage:"needs-review",taxYear:null,label:"Form 1099-DIV recipient statement",
            notes:"Confirm the printed calendar year and enter the amounts from the recipient statement.",seededFactIds:[],detectedFacts:[]};
        }
        if (pageNumber === 1 && pdf.numPages <= 2 && page.rotate === 0 && page.view.join(",") === "0,0,612,792.008"
          && /1099-G/u.test(pageText) && /Copy B/u.test(pageText) && /Unemployment compensation/iu.test(pageText)
          && /Federal income tax withheld/iu.test(pageText)) {
          reviewStatement = {
            kind: "1099-g", coverage: "needs-review", taxYear: null, label: "Form 1099-G recipient statement",
            notes: "Confirm the printed calendar year and enter the government payments and withholding in the interview.",
            seededFactIds: [], detectedFacts: [],
          };
        }
        // A personal SSA statement may have the same filename as a catalog sample.
        // Keep its year and financial boxes for explicit review against the original.
        if (pdf.numPages === 1 && page.rotate === 0
          && /FORM SSA-1099\s*[-–—]\s*SOCIAL SECURITY BENEFIT STATEMENT/iu.test(pageText)
          && /Box 3\. Benefits Paid in \d{4}/iu.test(pageText)
          && /Box 5\. Net Benefits for \d{4}/iu.test(pageText)) {
          reviewStatement = {
            kind: "ssa-1099", coverage: "needs-review", taxYear: null,
            label: "SSA-1099 beneficiary statement", notes: "Confirm the printed benefit year and enter the beneficiary and benefit boxes in the interview.",
            seededFactIds: [], detectedFacts: [],
          };
        }
        if (letterPage && !reviewStatement) {
          const readReviewAnnotations = singleUprightLetterPage ? readAnnotations : async () => [];
          const statement = await read20261098ECopyB(items, readReviewAnnotations)
            ?? await read20261099RCopyB(items, readReviewAnnotations);
          reviewStatement = statement && !singleUprightLetterPage
            ? { ...statement, taxYear: null, notes: "Upload the upright, single-page Copy B to review the calendar year and individual boxes." }
            : statement;
        }
        if (items.some(({ str }) => str === w2CopyBLabel)) {
          w2CopyB ??= await read2026W2CopyB(items, singleUprightLetterPage, readAnnotations, inspectFederal, inspectState === "OH")
            ?? await read2025W2CopyB(items, singleUprightLetterPage, readAnnotations, inspectState, inspectFederal);
          if (inspectFederal && w2CopyB?.statutoryEmployee) {
            // Flattened images and outlines may report payroll amounts without a text or widget value.
            const viewport = page.getViewport({scale:2});
            const factory = pdf.canvasFactory as PdfSurfaceFactory;
            const surface = factory.create(viewport.width,viewport.height);
            try {
              await page.render({canvas:surface.canvas,viewport}).promise;
              const hasInk = ([left,bottom,right,top]: PdfRectangle) => {
                const [x,y] = viewport.convertToViewportPoint(left+1,top-1);
                const pixels: Uint8ClampedArray = surface.context.getImageData(Math.ceil(x), Math.ceil(y),
                  Math.floor((right-left-2)*2), Math.floor((top-bottom-2)*2)).data;
                return pixels.some((v,i) => i%4===0 && (v+pixels[i+1]+pixels[i+2])<510);
              };
              if (hasInk(w2CopyB.statutoryEmployee.rect)) {
                w2CopyB.statutoryEmployee.marked = true;
              }
              if (w2CopyB.box12?.blankCells.some(hasInk)) w2CopyB.box12 = null;
              for (const cell of [w2CopyB.socialSecurityWages, w2CopyB.socialSecurityWithheld, w2CopyB.medicareWages,
                w2CopyB.medicareWithheld, w2CopyB.allocatedTips, w2CopyB.dependentCare]) {
                if (cell?.blankCell && hasInk(cell.blankCell)) cell.amount = null;
              }
            } finally {
              factory.destroy(surface);
            }
          }
        }
      }
      page.cleanup();
    }
    if (w2CopyB?.taxYear === 2026 && w2InformationalCover) w2CopyB.informationalPacket = true;
    return { text: pageTexts.join("\n\n"), necCopyB, w2CopyB, reviewStatement };
  } finally {
    await task.destroy();
  }
}

export async function inspectFederalW2PaperOriginal(file: File) {
  const { w2CopyB } = await readPdf(file, true, false, true);
  if (!w2CopyB?.federalIdentity || !w2CopyB.wages || !w2CopyB.withheld) return null;
  return {
    ...w2CopyB.federalIdentity,
    year: w2CopyB.taxYear, wages: w2CopyB.wages, federalWithholding: w2CopyB.withheld,
    socialSecurityWages: w2CopyB.socialSecurityWages?.amount ?? null,
    socialSecurityWithheld: w2CopyB.socialSecurityWithheld?.amount ?? null,
    medicareWages: w2CopyB.medicareWages?.amount ?? null,
    medicareWithheld: w2CopyB.medicareWithheld?.amount ?? null,
    statutoryEmployee: w2CopyB.statutoryEmployee?.marked ?? null,
    allocatedTips: w2CopyB.allocatedTips?.amount ?? null,
    dependentCareBenefits: w2CopyB.dependentCare?.amount ?? null,
    box12Entries: w2CopyB.box12?.entries ?? null,
  };
}

/** Box 5 must equal Box 16 unless the caller is preparing the PA-40 W-2 RW that reconciles a larger Box 5. */
export async function inspectPennsylvaniaW2PaperOriginal(file: File, options: { medicareAboveStateWages?: boolean; reciprocalState?: string } = {}) {
  const { w2CopyB } = await readPdf(file, true, "PA");
  if (w2CopyB?.taxYear !== 2025 || !w2CopyB.stateOriginal || !w2CopyB.wages || !w2CopyB.withheld) return null;
  // A PA row printed second is read only for the confirmed reciprocal refund claim of the state printed first.
  const { statePrintedRow, ...read } = w2CopyB.stateOriginal;
  if (statePrintedRow === 2 && read.otherStateRows[0]?.state !== options.reciprocalState) return null;
  const { medicareWages, stateWages } = w2CopyB.stateOriginal;
  if (!options.medicareAboveStateWages && new Decimal(medicareWages).gt(stateWages)) return null;
  return { ...read, ...(statePrintedRow === 2 ? { pennsylvaniaPrintedRow: statePrintedRow } : {}),
    wages: w2CopyB.wages, federalWithholding: w2CopyB.withheld };
}

/** Read the one Delaware wage row on the actual W-2 for the PA resident-credit filing packet. */
export async function inspectDelawareW2PaperOriginal(file: File) {
  const { w2CopyB } = await readPdf(file, true, "DE");
  if (w2CopyB?.taxYear !== 2025 || !w2CopyB.stateOriginal || !w2CopyB.wages || !w2CopyB.withheld) return null;
  const { statePrintedRow, ...original } = w2CopyB.stateOriginal;
  if (statePrintedRow || original.otherStateRows.length || original.localRows.length) return null;
  return { ...original, wages: w2CopyB.wages, federalWithholding: w2CopyB.withheld };
}

/** Read private identity and the complete annual state rows for the Ohio reciprocal estimate. */
export async function inspectOhio2026ReciprocalW2Original(file: File) {
  const { w2CopyB } = await readPdf(file, true, "OH", true);
  if (w2CopyB?.taxYear !== 2026 || !w2CopyB.federalIdentity || !w2CopyB.wages || !w2CopyB.withheld) return null;
  return { ...w2CopyB.federalIdentity, wages: w2CopyB.wages, federalWithheld: w2CopyB.withheld,
    rows: w2CopyB.ohioReciprocalStateRows };
}

/** Read a sole Ohio row for school withholding, or the complete Ohio–Pennsylvania pair for a resident refund. */
export async function inspectOhioW2PaperOriginal(file: File, requirePennsylvaniaRow = false) {
  const { w2CopyB } = await readPdf(file, true, "OH");
  const original = w2CopyB?.stateOriginal;
  if (w2CopyB?.taxYear !== 2025 || !original) return null;
  const otherStates = original.otherStateRows;
  const matches = requirePennsylvaniaRow ? otherStates.length === 1 && otherStates[0]?.state === "PA" : otherStates.length === 0;
  return matches ? original : null;
}

export async function extractPdfTextFromFile(file: File) {
  return (await readPdf(file, false)).text;
}

function normalizeParsingText(text: string) {
  return text
    .replace(/\r/g, "\n")
    .replace(/\u2019/g, "'")
    .replace(/\u2018/g, "'")
    .replace(/\u2013/g, "-")
    .replace(/\u2014/g, "-")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n");
}

function buildLogicalLines(text: string) {
  const rawLines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const logicalLines: string[] = [];

  for (let index = 0; index < rawLines.length; index += 1) {
    const currentLine = rawLines[index] ?? "";
    const nextLine = rawLines[index + 1] ?? "";

    if (/^\d{1,2}[a-z]?$/i.test(currentLine) && /^[A-Za-z]/.test(nextLine)) {
      logicalLines.push(`${currentLine} ${nextLine}`);
      index += 1;
      continue;
    }

    logicalLines.push(currentLine);
  }

  return logicalLines;
}

function normalizeAmount(value: string) {
  const normalized = value.replace(/[,\s]/g, "").trim();

  return /^\d+(\.\d{2})?$/.test(normalized) ? normalized : null;
}

function normalizeSignedAmount(value: string) {
  const normalized = value.replace(/[,\s]/g, "").trim();
  return /^-?\d+(\.\d{2})?$/.test(normalized) ? normalized : null;
}

function formatAmountLabel(value: string) {
  const amount = new Decimal(value);
  if (!amount.isFinite()) return value;
  const [whole, cents] = amount.toFixed(2, Decimal.ROUND_HALF_UP).split(".");
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${cents}`;
}

function dedupeSeededFactIds(entries: SeededFactId[]) {
  return [...new Set(entries)];
}

function toIsoDate(value: string) {
  const match = value.match(/^(\d{2})\/(\d{2})\/(\d{2})$/);

  if (!match) {
    return value;
  }

  const [, month, day, year] = match;
  return `20${year}-${month}-${day}`;
}

function extractAccountNumber(text: string) {
  return text.match(/Account Number[:\s]+(\d{4}-\d{4})/i)?.[1] ?? null;
}

function extractAmountByPatterns(text: string, patterns: RegExp[]) {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    const amount = normalizeAmount(match?.[1] ?? "");

    if (amount) {
      return amount;
    }
  }

  return null;
}

function buildReviewedDocument(
  label: string,
  notes: string,
): ParsedUploadedDocument {
  return {
    kind: "unknown",
    coverage: "reviewed",
    label,
    notes,
    seededFactIds: [],
    detectedFacts: [],
  };
}

function extractEmployerName(lines: string[]) {
  const names = lines.flatMap((line, index) => {
    if (!/^(?:c\s+)?Employer'?s name, address, and ZIP code$/i.test(line)) return [];
    const candidate = lines[index + 1]?.trim();
    if (!candidate || /^(?:[a-f](?:\/f)?\s+|\d{1,2}[a-z]?\s+|Employer'?s\s+.*(?:number|EIN)|Employee'?s\s+|Batch\b)/i.test(candidate)) return [];
    return [candidate];
  });
  return new Set(names).size === 1 ? names[0] : null;
}

function extractEmployerEin(text: string) {
  const candidates = [...text.matchAll(/(?:Employer'?s (?:FED ID number|identification number(?: \(EIN\))?)|\bb\s+Employer identification number(?: \(EIN\))?)[ \t]*:?[ \t]*(?:\n[ \t]*)?(\d{2}-?\d{7})(?=\s|$)/gi)].map(match => match[1]);
  const distinct = new Set(candidates.map(value => value.replace(/-/g, "")));
  return distinct.size === 1 ? candidates[0] : null;
}

/** Accept an explicit single-box value or an exact labeled two-column layout. */
function w2SourceAmount(text: string, label: string, grids: Array<{ pattern: RegExp; index: number }> = []): string | undefined {
  const pattern = new RegExp(`(?:^|\\n)[ \\t]*${label}[ \\t]*(?:\\n[ \\t]*)?\\$?[ \\t]*([\\d,]+\\.\\d{2})[ \\t]*(?=\\n|$)`, "gi");
  const values = [...text.matchAll(pattern)].map(match => match[1]);
  for (const grid of grids) values.push(...[...text.matchAll(grid.pattern)].map(match => match[grid.index]));
  const amounts = values.map(normalizeAmount).filter((value): value is string => value !== null);
  return new Set(amounts.map(value => new Decimal(value).toFixed())).size === 1 ? amounts[0] : undefined;
}

export function parseUploadedW2Text(text: string, fileName = ""): ParsedUploadedDocument | null {
  const normalizedText = normalizeParsingText(text);
  const signalText = `${fileName}\n${normalizedText}`;

  if (
    !/w-?2\b/i.test(signalText)
    || !/Federal income tax withheld/i.test(normalizedText)
    || !/Wages, tips, other comp\./i.test(normalizedText)
  ) {
    return null;
  }

  const lines = buildLogicalLines(normalizedText);
  const employerName = extractEmployerName(lines) ?? "";
  const employerEin = extractEmployerEin(normalizedText) ?? "";
  const wageGrid = /(?:^|\n)1\s+Wages, tips, other comp\.\s+2\s+Federal income tax withheld[ \t]*\n[ \t]*([\d,]+\.\d{2})[ \t]+([\d,]+\.\d{2})[ \t]*(?=\n|$)/gi;
  const socialGrid = /(?:^|\n)(?:3\s+Social security wages\s+4\s+Social security tax withheld|3\s+4\s+Social security tax withheld[ \t]*\n[ \t]*Social security wages)[ \t]*\n[ \t]*([\d,]+\.\d{2})[ \t]+([\d,]+\.\d{2})[ \t]*(?=\n|$)/gi;
  const medicareGrid = /(?:^|\n)5\s+Medicare wages(?: and tips)?\s+6\s+Medicare tax withheld[ \t]*\n[ \t]*([\d,]+\.\d{2})[ \t]+([\d,]+\.\d{2})[ \t]*(?=\n|$)/gi;
  const wages = w2SourceAmount(normalizedText, "1\\s+Wages, tips, other comp\\.", [{ pattern: wageGrid, index: 1 }]);
  const federalWithheld = w2SourceAmount(normalizedText, "2\\s+Federal income tax withheld", [{ pattern: wageGrid, index: 2 }]);
  const socialSecurityWages = w2SourceAmount(normalizedText, "3\\s+Social security wages", [{ pattern: socialGrid, index: 1 }]);
  const socialSecurityWithheld = w2SourceAmount(normalizedText, "4\\s+Social security tax withheld", [{ pattern: socialGrid, index: 2 }]);
  const medicareWages = w2SourceAmount(normalizedText, "5\\s+Medicare wages(?: and tips)?", [{ pattern: medicareGrid, index: 1 }]);
  const medicareWithheld = w2SourceAmount(normalizedText, "6\\s+Medicare tax withheld", [{ pattern: medicareGrid, index: 2 }]);
  const socialSecurityTips = w2SourceAmount(normalizedText, "7\\s+Social security tips");
  const box10DependentCareBenefits = w2SourceAmount(normalizedText, "10\\s+Dependent care benefits");
  const stateWages = w2SourceAmount(normalizedText, "16\\s+State wages, tips, etc\\.", [{ pattern: /(?:^|\n)15\s+State Employer'?s state ID no\.?\s+16\s+State wages, tips, etc\.[ \t]*\n[ \t]*[A-Z]{2}[ \t]+[\d-]+[ \t]+([\d,]+\.\d{2})[ \t]*(?=\n|$)/gi, index: 1 }]);
  const stateWithheld = w2SourceAmount(normalizedText, "17\\s+State income tax", [{ pattern: /(?:^|\n)(?:17\s+)?State income tax\s+18\s+Local wages, tips, etc\.[ \t]*\n(?:[ \t]*17[ \t]*\n)?[ \t]*([\d,]+\.\d{2})[ \t]+([\d,]+\.\d{2})[ \t]*(?=\n|$)/gi, index: 1 }]);
  const sourceStates = [...new Set([...normalizedText.matchAll(/^15[ \t]+State(?:[ \t]+Employer['’]?s state ID(?: no\.?| number))?(?:[ \t]+16[^\n]*)?[ \t]*:?[ \t]*(?:\n[ \t]*)?([A-Z]{2})(?=[ \t]|$)/gm)].map((match) => match[1]))];
  const sourceState = sourceStates.length === 1 ? sourceStates[0] : undefined;

  if (wages === undefined && federalWithheld === undefined) {
    return null;
  }

  const machineValue: WorkspaceStructuredFactMachineValueW2Summary = {
    entryKind: "w2-summary",
    sourceFactsVersion: 2,
    employerName,
    employerEin,
    wages: wages ?? "",
    federalWithheld: federalWithheld ?? "",
    ...(socialSecurityWages ? { socialSecurityWages } : {}),
    ...(socialSecurityTips !== undefined ? { socialSecurityTips } : {}),
    ...(box10DependentCareBenefits !== undefined ? { box10DependentCareBenefits } : {}),
    ...(socialSecurityWithheld ? { socialSecurityWithheld } : {}),
    ...(medicareWages ? { medicareWages } : {}),
    ...(medicareWithheld ? { medicareWithheld } : {}),
    ...(stateWages ? { stateWages } : {}),
    ...(stateWithheld ? { stateWithheld } : {}),
    ...(sourceState ? { state: sourceState, stateTaxReporting: "single" as const } : sourceStates.length > 1 ? { stateTaxReporting: "multiple" as const } : {}),
  };

  const complete = Boolean(employerName && employerEin && sourceState)
    && [wages, federalWithheld, socialSecurityWages, socialSecurityTips, box10DependentCareBenefits, socialSecurityWithheld, medicareWages, medicareWithheld, stateWages, stateWithheld].every(value => value !== undefined);
  return buildParsedW2(machineValue, extractExplicitDocumentTaxYear(normalizedText), complete ? "supported" : "partially-supported");
}

function buildParsedW2(
  machineValue: WorkspaceStructuredFactMachineValueW2Summary,
  taxYear: number | null,
  coverage: WorkspaceDocumentCoverage,
): ParsedUploadedDocument {
  const { employerName, wages, federalWithheld } = machineValue;
  return {
    kind: "w2",
    taxYear,
    coverage,
    label: employerName ? `${employerName} W-2` : "Form W-2 upload",
    notes: "Parsed W-2 wage and withholding boxes from an uploaded W-2 PDF.",
    seededFactIds: ["wages", "withholding"],
    detectedFacts: [
      {
        idSuffix: "parsed-w2-summary",
        factId: "wages",
        label: "Wages",
        value: `Parsed uploaded W-2: ${employerName || "payer identity unconfirmed"} box 1 wages $${wages === "" ? "unknown" : formatAmountLabel(wages)} and box 2 federal withholding $${federalWithheld === "" ? "unknown" : formatAmountLabel(federalWithheld)}.`,
        confidence: "high",
        machineValue,
      },
      {
        idSuffix: "parsed-w2-withholding",
        factId: "withholding",
        label: "Federal withholding",
        value: `Parsed uploaded W-2 withholding: box 2 federal income tax withheld $${federalWithheld === "" ? "unknown" : formatAmountLabel(federalWithheld)}.`,
        confidence: "high",
      },
    ],
  };
}

function parseW2CopyB({ taxYear, wages, withheld, informationalPacket, box12 }: W2CopyB): ParsedUploadedDocument {
  const dd = box12?.entries.filter(entry => entry.code === "DD");
  const box12CodeDD = dd?.length === 1 ? dd[0].amount : undefined;
  if (informationalPacket) return {
    kind: "w2",
    taxYear: 2026,
    coverage: "partially-supported",
    label: "2026 Form W-2 (official info-copy PDF)",
    notes: "Use the taxpayer's original wage statement to confirm payroll facts.",
    seededFactIds: ["wages", "withholding"],
    detectedFacts: [],
  };
  if (wages === null && withheld === null) return {
    kind: "w2",
    taxYear: null,
    coverage: "partially-supported",
    label: "Form W-2 Copy B upload",
    notes: "Review the original and confirm one statement, its year, wages and withholding.",
    seededFactIds: ["wages", "withholding"],
    detectedFacts: [],
  };
  const parsed = buildParsedW2({
    entryKind: "w2-summary",
    sourceFactsVersion: 2,
    employerName: "",
    employerEin: "",
    ...(box12CodeDD === undefined ? {} : { box12CodeDD }),
    wages: wages ?? "",
    federalWithheld: withheld ?? "",
  }, taxYear, "partially-supported");
  return wages !== null && withheld !== null ? { ...parsed, w2OfficialCopyB: true } : parsed;
}

function sourcePayer(text: string): string {
  const names = [...text.matchAll(/^(?:Payer(?:'s)?(?: name)?|Broker(?:'s)?(?: name)?):[ \t]*([^\n]+)$/gim)].map((match) => (match[1] ?? "").trim());
  const distinct = [...new Set(names)];
  return distinct.length === 1 ? (distinct[0] ?? "") : "";
}

function sourceFormCount(text: string, form: string): number {
  return [...text.matchAll(new RegExp(`\\bForm\\s+${form}\\b`, "gi"))].length;
}

function sourceBoxAmounts(text: string, boxLabel: string): string[] {
  const pattern = new RegExp(`(?:^|\\n)[ \\t]*${boxLabel}\\s*\\$?\\s*([\\d,]+\\.\\d{2})(?!\\d)`, "gi");
  const amounts = [...text.matchAll(pattern)].map((match) => normalizeAmount(match[1] ?? "")).filter((amount): amount is string => amount !== null);
  return [...new Set(amounts)];
}

/** A missing box cannot borrow a later box's amount. Conflicting copies remain unknown. */
function sourceBoxAmount(text: string, boxLabel: string): string | undefined {
  const distinct = sourceBoxAmounts(text, boxLabel);
  return distinct.length === 1 ? distinct[0] : undefined;
}

function sourceFormSection(text: string, form: string): string {
  const header = new RegExp(`\\bForm\\s+${form}\\b`, "i").exec(text);
  if (!header) return "";
  const section = text.slice(header.index + header[0].length);
  const nextHeader = /\bForm\s+1099-[A-Z]+\b/i.exec(section);
  return nextHeader ? section.slice(0, nextHeader.index) : section;
}

function knownSourceAmounts(values: Record<string, string | undefined>): Record<string, string> {
  return Object.fromEntries(Object.entries(values).filter((entry): entry is [string, string] => entry[1] !== undefined));
}

function interestSourceFacts(text: string, payer: string): WorkspaceStructuredFactMachineValue1099IntSummary | null {
  const interestIncome = sourceBoxAmount(text, "1\\s+Interest Income");
  if (interestIncome === undefined) return null;
  return { entryKind: "1099-int-summary", sourceFactsVersion: 2, payer, interestIncome, ...knownSourceAmounts({
    earlyWithdrawalPenalty: sourceBoxAmount(text, "2\\s+Early [Ww]ithdrawal [Pp]enalty"),
    federalWithheld: sourceBoxAmount(text, "4\\s+Federal Income Tax Withheld"),
    usSavingsBondInterest: sourceBoxAmount(text, "3\\s+Interest on U\\.S\\. Savings Bonds and Treasury Obligations"),
    taxExemptInterest: sourceBoxAmount(text, "8\\s+Tax[- ]Exempt Interest"),
  }) };
}

function completeInterestSource(entry: WorkspaceStructuredFactMachineValue1099IntSummary): boolean {
  return Boolean(entry.payer) && [entry.earlyWithdrawalPenalty, entry.federalWithheld, entry.usSavingsBondInterest, entry.taxExemptInterest].every((value) => value !== undefined);
}

function necInlineSourceFields(text: string) {
  const tins = [...new Set([...text.matchAll(/^Payer(?:'s)?\s+TIN:[ \t]*(\d{2}-?\d{7})\b/gim)].map(match => match[1]))];
  const states = [...new Set([...text.matchAll(/(?:^|\n)[ \t]*6\s+State(?:\/|\s+and\s+)Payer(?:'s)?\s+state\s+(?:no\.?|number)[ \t]*(?:\n[ \t]*)?([A-Z]{2})\b/gi)].map(match => match[1].toUpperCase()))];
  return {
    payer: sourcePayer(text),
    ...(tins.length === 1 ? { payerTin: tins[0] } : {}),
    ...knownSourceAmounts({ federalWithheld: sourceBoxAmount(text, "4\\s+Federal [Ii]ncome [Tt]ax [Ww]ithheld"), stateWithheld: sourceBoxAmount(text, "5\\s+State [Tt]ax [Ww]ithheld"), stateIncome: sourceBoxAmount(text, "7\\s+State [Ii]ncome") }),
    ...(states.length === 1 ? { state: states[0], stateTaxReporting: "single" as const } : states.length > 1 ? { stateTaxReporting: "multiple" as const } : {}),
  };
}

function parseUploaded1099NecText(text: string, copyB: NecCopyB | null): ParsedUploadedDocument | null {
  // IRS cover pages can mention NEC revisions while the actual statement is for another form.
  const headings = text.match(/^[ \t]*(?:20\d{2}[ \t]+)?(?:Form[ \t]+)?1099[- ]?NEC(?:[ \t]+20\d{2})?[ \t]*$/gim);
  // PDF.js joins both TIN labels with box 1 on the archived 2025 form.
  const boxOneLabel = /^[ \t]*(?:Payer's[ \t]+TIN[ \t]+Recipient's[ \t]+TIN[ \t]+)?1a?[ \t]+Nonemployee[ \t]+compensation\b/im;
  if (!headings || !boxOneLabel.test(text)) return null;
  const base = {
    kind: "1099-nec" as const,
    coverage: "partially-supported" as const,
    label: "Form 1099-NEC source review",
    notes: "Confirm the actual recipient, source boxes and separate business facts in the guided interview before calculating.",
    seededFactIds: ["nonemployee-compensation", "schedule-c-expense-review"] as SeededFactId[],
  };
  if (headings.length > 1) return { ...base, taxYear: null, notes: "Multiple Forms 1099-NEC need separate source records and recipient confirmation.", detectedFacts: [] };
  const source = { ...base, taxYear: copyB ? copyB.taxYear : extractExplicitDocumentTaxYear(text) };
  const inlineAmounts = sourceBoxAmounts(text, "1(?:a)?\\s+Nonemployee [Cc]ompensation");
  const compensation = copyB ? copyB.amount : inlineAmounts[0];
  if (compensation == null || inlineAmounts.some(amount => amount !== compensation)) {
    return { ...source, detectedFacts: [] };
  }
  const machineValue: WorkspaceStructuredFactMachineValue1099NecSummary = {
    entryKind: "1099-nec-summary", sourceFactsVersion: 2, nonemployeeCompensation: compensation,
    ...(copyB ? { payer: "" } : necInlineSourceFields(text)),
  };
  const { payer } = machineValue;
  return { ...source, label: payer ? `${payer} 1099-NEC` : source.label, detectedFacts: [{ idSuffix: "parsed-1099-nec-summary", factId: "nonemployee-compensation", label: "Nonemployee compensation source", value: `Parsed actual NEC compensation $${formatAmountLabel(compensation)}; business and recipient facts still require confirmation.`, confidence: "high", machineValue }] };
}

function parseUploadedComposite1099Text(text: string, fileName = ""): ParsedUploadedDocument | null {
  const normalizedText = normalizeParsingText(text);
  if (!/1099 composite/i.test(`${fileName}\n${normalizedText}`)) return null;
  const payer = sourcePayer(normalizedText);
  const accountNumber = extractAccountNumber(normalizedText);
  const label = `${payer || "Uploaded brokerage"}${accountNumber ? ` ending in ${accountNumber.slice(-4)}` : ""}`;
  const interest = interestSourceFacts(sourceFormSection(normalizedText, "1099-INT"), payer);
  const dividendsText = sourceFormSection(normalizedText, "1099-DIV");
  const ordinaryDividends = sourceBoxAmount(dividendsText, "1a\\s+Total Ordinary Dividends");
  const dividendAmounts = knownSourceAmounts({
    qualifiedDividends: sourceBoxAmount(dividendsText, "1b\\s+Qualified Dividends"),
    capitalGainDistributions: sourceBoxAmount(dividendsText, "2a\\s+Total Capital Gain Distributions"),
    federalWithheld: sourceBoxAmount(dividendsText, "4\\s+Federal Income Tax Withheld"),
    section199ADividends: sourceBoxAmount(dividendsText, "5\\s+Section 199A Dividends"),
    foreignTaxPaid: sourceBoxAmount(dividendsText, "7\\s+Foreign Tax Paid"),
  });
  const totals = sourceFormSection(normalizedText, "1099-B").match(/Total Short-Term \(Cost basis is reported to the IRS\)\s*\$\s*([\d,]+\.\d{2})\s*\$\s*([\d,]+\.\d{2})/i);
  const proceeds = totals ? normalizeAmount(totals[1]) : null;
  const basis = totals ? normalizeAmount(totals[2]) : null;
  const detectedFacts: WorkspaceDocumentDetectedFactRecord[] = [];
  const seededFactIds: SeededFactId[] = [];
  if (interest) {
    seededFactIds.push("taxable-interest");
    detectedFacts.push({ idSuffix: "parsed-composite-interest", factId: "taxable-interest", label: "Taxable interest", value: `Parsed uploaded composite statement: taxable interest $${formatAmountLabel(interest.interestIncome)}. Missing boxes require confirmation.`, confidence: "high", machineValue: interest });
  }
  if (ordinaryDividends !== undefined) {
    const machineValue: WorkspaceStructuredFactMachineValue1099DivSummary = { entryKind: "1099-div-summary", sourceFactsVersion: 2, payer, ordinaryDividends, ...dividendAmounts };
    seededFactIds.push("ordinary-dividends");
    detectedFacts.push({ idSuffix: "parsed-composite-dividends", factId: "ordinary-dividends", label: "Ordinary dividends", value: `Parsed uploaded composite statement: ordinary dividends $${formatAmountLabel(ordinaryDividends)}. Missing dividend boxes require confirmation.`, confidence: "high", machineValue });
    for (const [field, factId, title] of [["qualifiedDividends", "qualified-dividends", "Qualified dividends"], ["capitalGainDistributions", "capital-gain-distributions", "Capital gain distributions"]] as const) {
      if (dividendAmounts[field] === undefined) continue;
      seededFactIds.push(factId);
      detectedFacts.push({ idSuffix: `parsed-composite-${factId}`, factId, label: title, value: `${title} $${formatAmountLabel(dividendAmounts[field])} from the actual dividend section.`, confidence: "high" });
    }
  }
  if (proceeds !== null && basis !== null) {
    seededFactIds.push("broker-proceeds", "cost-basis-review");
    detectedFacts.push({ idSuffix: "parsed-composite-short-term-summary", factId: "broker-proceeds", label: "Broker sale proceeds", value: `Parsed short-term covered summary: proceeds $${formatAmountLabel(proceeds)} and basis $${formatAmountLabel(basis)}. Actual dates and adjustments remain unconfirmed.`, confidence: "high", machineValue: {
      entryKind: "1099-b-transaction", sourceFactsVersion: 2, description: `${label} short-term covered summary`, dateAcquired: "", dateSold: "", proceeds, costBasis: basis, basisReportedToIRS: true, holdingPeriod: "short",
    } });
    detectedFacts.push({ idSuffix: "parsed-composite-cost-basis-review", factId: "cost-basis-review", label: "Cost basis review", value: "The summary reports short-term basis to the IRS; actual transaction dates, adjustments and wash-sale facts require confirmation.", confidence: "high" });
  }
  if (!detectedFacts.length) return null;
  // Repeated form headings may be duplicate copies or separate statements. A
  // single extracted section cannot establish which, or a complete total.
  const unambiguousSections = ["1099-INT", "1099-DIV", "1099-B"].every((form) => sourceFormCount(normalizedText, form) <= 1);
  const complete = unambiguousSections && !proceeds && (!sourceFormCount(normalizedText, "1099-INT") || (interest !== null && completeInterestSource(interest))) && (!sourceFormCount(normalizedText, "1099-DIV") || (ordinaryDividends !== undefined && payer !== "" && Object.keys(dividendAmounts).length === 5));
  return { kind: proceeds !== null ? "1099-b" : ordinaryDividends !== undefined ? "1099-div" : "1099-int", coverage: complete ? "supported" : "partially-supported", label: `${label} composite tax statement`, notes: "Parsed only explicitly labeled source fields; missing boxes, payer identity and transaction details require confirmation.", seededFactIds: dedupeSeededFactIds(seededFactIds), detectedFacts };
}

function parseUploaded1099IntText(text: string, fileName = ""): ParsedUploadedDocument | null {
  const normalizedText = normalizeParsingText(text);
  const signalText = `${fileName}\n${normalizedText}`;
  if (!/1099-?int\b/i.test(signalText) || /1099 composite/i.test(signalText)) return null;
  const machineValue = interestSourceFacts(normalizedText, sourcePayer(normalizedText));
  if (!machineValue) return null;
  return { kind: "1099-int", coverage: completeInterestSource(machineValue) && sourceFormCount(normalizedText, "1099-INT") <= 1 ? "supported" : "partially-supported", label: `${machineValue.payer || "Uploaded"} 1099-INT`, notes: "Parsed actual labeled interest boxes; missing payer identity or boxes require confirmation.", seededFactIds: ["taxable-interest"], detectedFacts: [{ idSuffix: "parsed-1099-int-summary", factId: "taxable-interest", label: "Taxable interest", value: `Parsed uploaded 1099-INT: taxable interest $${formatAmountLabel(machineValue.interestIncome)}.`, confidence: "high", machineValue }] };
}

function parseUploaded1099DAText(text: string, fileName = ""): ParsedUploadedDocument | null {
  const normalizedText = normalizeParsingText(text);
  const signalText = `${fileName}\n${normalizedText}`;

  if (!/1099-?da\b/i.test(signalText)) {
    return null;
  }

  const assetMatch = normalizedText.match(/\b([A-Z0-9]{2,10})\s*\/\s*([A-Z0-9]{4,})\b/);
  const assetName = assetMatch?.[1] ?? "";
  const longTerm = /\bLong[- ]Term Transactions\b/i.test(normalizedText);
  const shortTerm = /\bShort[- ]Term Transactions\b/i.test(normalizedText);
  const holdingPeriod = longTerm !== shortTerm ? (longTerm ? "long" : "short") : undefined;
  const notReported = /cost basis (?:is|was) not reported to the IRS/i.test(normalizedText);
  const reported = /cost basis (?:is|was) reported to the IRS/i.test(normalizedText);
  const basisReportedToIRS = reported !== notReported ? reported : undefined;
  const rowPattern = /(\d{2}\/\d{2}\/\d{2})\s+([0-9]+(?:\.[0-9]+)?)\s+([0-9]+\.[0-9]{2})\s+(\d{2}\/\d{2}\/\d{2}|--)\s+([0-9]+\.[0-9]{2}|--)\s+(-?[0-9]+\.[0-9]{2}|--)/g;
  const detectedFacts: WorkspaceDocumentDetectedFactRecord[] = [];
  const transactions = [...normalizedText.matchAll(rowPattern)];

  for (const [index, match] of transactions.entries()) {
    const rowAsset = [...normalizedText.slice(0, match.index).matchAll(/\b([A-Z0-9]{2,10})\s*\/\s*([A-Z0-9]{4,})\b/g)].at(-1);
    const dateSold = toIsoDate(match[1] ?? "");
    const proceeds = normalizeAmount(match[3] ?? "");
    const dateAcquired = match[4] === "--" ? null : toIsoDate(match[4] ?? "");
    const costBasis = match[5] === "--" ? null : normalizeAmount(match[5] ?? "");
    const gainOrLoss = match[6] === "--" ? undefined : normalizeSignedAmount(match[6] ?? "") ?? undefined;

    if (!proceeds || !dateSold || (match[4] !== "--" && !dateAcquired) || (match[5] !== "--" && !costBasis)) {
      continue;
    }

    const machineValue: WorkspaceStructuredFactMachineValue1099DATransaction = {
      entryKind: "1099-da-transaction",
      sourceFactsVersion: 2,
      transactionEvidence: "individual",
      ...(rowAsset?.[1] ? { digitalAssetName: rowAsset[1] } : {}),
      ...(rowAsset?.[2] ? { digitalAssetCode: rowAsset[2] } : {}),
      quantity: match[2],
      reportedDateAcquired: dateAcquired,
      dateSold,
      proceeds,
      reportedCostBasis: costBasis,
      ...(gainOrLoss === undefined ? {} : { gainOrLoss }),
      ...(basisReportedToIRS === undefined ? {} : { basisReportedToIRS }),
      ...(holdingPeriod === undefined ? {} : { holdingPeriod }),
    };

    detectedFacts.push({
      idSuffix: `parsed-1099-da-transaction-${index + 1}`,
      factId: "broker-proceeds",
      label: "Digital asset sale",
      value: `Parsed uploaded 1099-DA: ${rowAsset?.[1] ?? assetName} sold ${dateSold} for $${formatAmountLabel(proceeds)} with ${costBasis === null ? "blank reported basis" : `reported basis $${formatAmountLabel(costBasis)}`}.`,
      confidence: "high",
      machineValue,
    });
  }

  if (detectedFacts.length === 0) {
    const summaryProceeds = extractAmountByPatterns(normalizedText, [
      /Coinbase\s+Long\s+\$\s*([\d,]+\.\d{2})\s+\$\s*[\d,]+\.\d{2}\s+-?\$?\s*[\d,]+\.\d{2}/i,
      /Total¹?\s+\$\s*([\d,]+\.\d{2})\s+\$\s*[\d,]+\.\d{2}\s+-?\$?\s*[\d,]+\.\d{2}/i,
    ]);
    const summaryBasis = extractAmountByPatterns(normalizedText, [
      /Coinbase\s+Long\s+\$\s*[\d,]+\.\d{2}\s+\$\s*([\d,]+\.\d{2})\s+-?\$?\s*[\d,]+\.\d{2}/i,
      /Total¹?\s+\$\s*[\d,]+\.\d{2}\s+\$\s*([\d,]+\.\d{2})\s+-?\$?\s*[\d,]+\.\d{2}/i,
    ]);

    if (!summaryProceeds || !summaryBasis) {
      return null;
    }

    detectedFacts.push({
      idSuffix: "parsed-1099-da-summary",
      factId: "broker-proceeds",
      label: "Digital asset sale",
      value: `Parsed uploaded 1099-DA summary: proceeds $${formatAmountLabel(summaryProceeds)} and basis $${formatAmountLabel(summaryBasis)}.`,
      confidence: "high",
      machineValue: {
        entryKind: "1099-da-transaction",
        sourceFactsVersion: 2,
        transactionEvidence: "summary",
        ...(assetName ? { digitalAssetName: assetName } : {}),
        proceeds: summaryProceeds,
        reportedCostBasis: summaryBasis,
        ...(basisReportedToIRS === undefined ? {} : { basisReportedToIRS }),
        ...(holdingPeriod === undefined ? {} : { holdingPeriod }),
      },
    });
  }

  detectedFacts.push({
    idSuffix: "parsed-1099-da-cost-basis-review",
    factId: "cost-basis-review",
    label: "Cost basis review",
    value: "Confirm actual basis reporting, holding period, adjustments and wash-sale treatment from the source transaction records.",
    confidence: "high",
  });

  return {
    kind: "1099-da",
    coverage: "partially-supported",
    label: "Uploaded 1099-DA",
    notes: "Parsed digital asset rows or totals. Summary-only amounts require actual transaction dates and review before calculation.",
    seededFactIds: ["broker-proceeds", "cost-basis-review"],
    detectedFacts,
  };
}

function explicitDocumentTaxYears(text: string): Set<number> {
  const years = new Set<number>();
  for (const pattern of [/\b(?:tax\s+year|(?:for\s+)?calendar\s+year)\s*[:-]?\s*(20\d{2})\b/gi, /\b(20\d{2})\s+(?:Form\s+)?(?:W-?2|1099-[A-Z]+|1098-[A-Z]+|1095-[A-Z]+)\b/gi]) {
    for (const match of text.matchAll(pattern)) years.add(Number(match[1]));
  }
  return years;
}

export function extractExplicitDocumentTaxYear(text: string): number | null {
  const years = explicitDocumentTaxYears(text);
  return years.size === 1 ? [...years][0] : null;
}

function parseUploadedMarketplaceStatement(text: string): ParsedUploadedDocument | null {
  // The official2025 PDF includes an informational page before the statement.
  if (!/^Health Insurance Marketplace Statement[ \t]*$/m.test(text)
    || !/^Form[ \t]+1095-A[ \t]*$/m.test(text)) return null;

  // PDF.js extracts the decorative header as "20 26". Use an actual printed
  // four-digit form anchor instead, never a filename or creation date.
  const footer = [...text.matchAll(/\bCat\.\s+No\.\s+60703Q[ \t]+Form[ \t]+1095-A[ \t]*\((20\d{2})\)(?:[ \t]+Created[ \t]+\d{1,2}\/\d{1,2}\/\d{2,4})?[ \t]*$/gm)];
  const pageTwo = [...text.matchAll(/^Form[ \t]+1095-A[ \t]*\((20\d{2})\)[ \t]+Page[ \t]+2[ \t]*$/gm)];
  const years = new Set([...footer, ...pageTwo].map(match => Number(match[1])));
  for (const pattern of [/\b(?:tax\s+year|(?:for\s+)?calendar\s+year)\s*[:-]?\s*(20\d{2})\b/gi, /\b(20\d{2})\s+(?:Form\s+)?(?:W-?2|1099-[A-Z]+|1098-[A-Z]+|1095-[A-Z]+)\b/gi, /\bForm[ \t]+1095-A[ \t]*\((20\d{2})\)/g]) {
    for (const match of text.matchAll(pattern)) years.add(Number(match[1]));
  }
  return {
    taxYear: (footer.length > 0 || pageTwo.length > 0) && years.size === 1 ? [...years][0] : null,
    kind: "1095-a",
    coverage: "needs-review",
    label: "Form 1095-A needs source review",
    notes: "Only the explicit printed statement year is retained when its source anchors agree. Confirm original monthly amounts and the actual VOID or CORRECTED checkbox designation in the Marketplace guided flow before calculation.",
    seededFactIds: [],
    detectedFacts: [],
  };
}

export function parseUploadedDocumentText(text: string, fileName = ""): ParsedUploadedDocument | null {
  return parseDocumentText(text, fileName, null);
}

function hasLongTermCarePremiumStatement(text: string): boolean {
  return text.split("\n\n").some(page =>
    /\bForm[ \t]+1099-LPS\b/i.test(page)
    && /\bLong-Term Care\b/i.test(page)
    && /\bPremiums Paid\b/i.test(page)
    && /\b1[ \t]+Long-term care premiums and charges paid\b/i.test(page));
}

function parseDocumentText(
  text: string, fileName: string, necCopyB: NecCopyB | null, w2CopyB: W2CopyB | null = null,
  reviewStatement: ParsedUploadedDocument | null = null,
): ParsedUploadedDocument | null {
  const normalizedText = normalizeParsingText(text);
  const signalText = `${fileName}\n${normalizedText}`;

  // A guide contains example tax forms: classify its actual cover before those
  // parsers. The printed RETURNS year is metadata, not a taxpayer source fact.
  const cover = normalizedText.slice(0, 4000);
  if (/\bPublication\s+4491(?:\s*-\s*X)?\b/i.test(cover)
    && /VITA\/TCE\s+Training\s+(?:Guide|Supplement)/i.test(cover)) {
    const years = new Set<number>();
    // PDF reading order may put RETURNS immediately before its printed year.
    for (const pattern of [/\b(20\d{2})\s+RETURNS\b/gi, /\bRETURNS\s+(20\d{2})\b/gi]) {
      for (const match of cover.matchAll(pattern)) years.add(Number(match[1]));
    }
    return {
      kind: "training-scenario",
      coverage: "planned",
      taxYear: years.size === 1 ? [...years][0] : null,
      label: "Publication 4491 training material",
      notes: "The printed return year identifies training material only. Review actual taxpayer documents separately; no financial facts are imported from guide examples.",
      seededFactIds: [],
      detectedFacts: [],
    };
  }

  if (hasLongTermCarePremiumStatement(normalizedText)) {
    return {
      kind: "1099-lps",
      coverage: "unsupported",
      taxYear: null,
      label: "Form 1099-LPS needs review",
      notes: "Form 1099-LPS reports premiums paid. Review it with the matching Form 1099-R and separate retirement plan records. Upload other forms in separate files.",
      seededFactIds: [],
      detectedFacts: [],
    };
  }

  const marketplace = parseUploadedMarketplaceStatement(normalizedText);
  if (marketplace) return marketplace;
  if (w2CopyB?.informationalPacket) return parseW2CopyB(w2CopyB);
  if (reviewStatement) return reviewStatement;
  if (w2CopyB) return parseW2CopyB(w2CopyB);

  const parsed = parseUploadedW2Text(normalizedText, fileName)
    ?? parseUploadedComposite1099Text(normalizedText, fileName)
    ?? parseUploaded1099IntText(normalizedText, fileName)
    ?? parseUploaded1099NecText(normalizedText, necCopyB)
    ?? parseUploaded1099DAText(normalizedText, fileName)
    ?? (/1095.?c/i.test(signalText)
      ? buildReviewedDocument(
          "Form 1095-C reviewed",
          "Employer health-coverage statements were reviewed. Form 1095-C does not create a deterministic federal tax input for this return and no additional engine mapping is required."
        )
      : null)
    ?? ((/amex/i.test(signalText) && /year.?end summary/i.test(signalText))
      ? buildReviewedDocument(
          "Amex year-end summary reviewed",
          "Card year-end summaries were reviewed as bookkeeping support only. Viva still requires Schedule C expenses to be confirmed explicitly in the guided self-employment flow."
        )
      : null)
    ?? ((/capital one/i.test(signalText) && /year.?end summary/i.test(signalText))
      ? buildReviewedDocument(
          "Capital One year-end summary reviewed",
          "Bank year-end summaries were reviewed as supplemental records only. The actual 1099-INT should be used for deterministic interest income."
        )
      : null);
  if (!parsed || parsed.kind === "1099-nec") return parsed;
  return { ...parsed, taxYear: extractExplicitDocumentTaxYear(normalizedText) };
}

export async function prepareUploadableFiles(files: File[]): Promise<PreparedUploadableFile[]> {
  if (files.length === 0) {
    return [];
  }

  return Promise.all(files.map(async (file): Promise<PreparedUploadableFile> => {
    const base = { name: file.name, size: file.size };
    // Recognize the distributed public blank before interpreting its example Copy B.
    if (file.size === 1343180) {
      const { sha256 } = await import("@noble/hashes/sha2.js");
      const { bytesToHex } = await import("@noble/hashes/utils.js");
      if (bytesToHex(sha256(new Uint8Array(await file.arrayBuffer()))) === "6a52ad63693de54220a3326b22c4d0fb34f4c25084366537087312975a55ae96") {
        return { ...base, verifiedSampleId: "irs-w2-2025", detectedDocument: null };
      }
    }
    return { ...base, detectedDocument: await detectUploadedDocumentFromFile(file) };
  }));
}

export async function detectUploadedDocumentFromFile(
  file: File,
): Promise<ParsedUploadedDocument | null> {
  const looksLikePdf = /\.pdf$/i.test(file.name) || /pdf/i.test(file.type || "");
  const looksLikeImage = /^image\//i.test(file.type || "");

  if (!looksLikePdf && !looksLikeImage) {
    return null;
  }

  if (looksLikeImage) {
    return {
      kind: "unknown",
      coverage: "unsupported",
      label: "Unclassified image upload",
      notes: "Image uploads stay local until we have a fully local OCR and redaction flow.",
      seededFactIds: [],
      detectedFacts: [],
    };
  }

  try {
    const { text, necCopyB, w2CopyB, reviewStatement } = await readPdf(file, true);
    return parseDocumentText(text, file.name, necCopyB, w2CopyB, reviewStatement);
  } catch {
    return null;
  }
}
