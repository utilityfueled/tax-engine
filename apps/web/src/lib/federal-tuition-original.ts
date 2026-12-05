import { d } from "@/utils/decimal";
import { readCachedOrdinaryStatementOriginal } from "./ordinary-statement-original-bytes";
import { openUploadedPdf } from "./uploaded-document-detection";

export interface TuitionOriginalFacts2026 {
  institutionName: string;
  institutionEin: string;
  studentName: string;
  alternateStudentName?: string;
  studentTin: string;
  box1: string;
  box5: string;
  box7: boolean;
  box8: boolean;
}

export interface TuitionOriginal2026 {
  documentId: string;
  sha256: string;
}

type Rect = readonly [left: number, bottom: number, right: number, top: number];
type Text = { str: string; transform: number[]; width: number; height: number };

// Official 2026 Form 1098-T, page 3. Rectangles follow the recipient copy's
// value fields and exclude their captions, dollar signs and printed rules.
const print = {
  institutionName: [52.4, 731.999, 294.2, 746],
  institutionState: [137.8, 684, 193.4, 698.001],
  institutionCountry: [195.4, 684, 229.4, 698.001],
  institutionZip: [231.4, 684, 294.2, 698.001],
  institutionEin: [52.4, 648, 171.8, 662.001],
  studentTin: [173.8, 648, 294.2, 662.001],
  studentName: [52.4, 623.999, 294.2, 638],
  box1: [303, 720, 395, 731.999],
  box4: [303, 624.002, 395, 636.001],
  box5: [404, 624.002, 495.8, 636.001],
  box6: [303, 576, 395, 587.999],
  box10: [404, 552.002, 495.8, 564.001],
  corrected: [244.8, 757.5, 254.8, 767.5],
  box7: [484.3, 579.5, 492.3, 587.5],
  box8: [282.7, 556, 290.7, 564],
  box9: [383.5, 556, 391.5, 564],
} satisfies Record<string, Rect>;

const captions = [
  ["1098-T", 424.932, 687.86], ["1098-T", 68.684, 541.86],
  ["20", 403.4, 715.294], ["26", 431.208, 715.294],
  ["Tuition", 536.689, 723.432], ["Statement", 516.889, 711.432],
  ["Copy B", 541.36, 674.861], ["For Student", 525.646, 662.576], ["CORRECTED", 259.2, 758.86],
  ["FILER’S name", 54.4, 748.502], ["FILER’S employer identification no.", 54.4, 664.503],
  ["STUDENT’S TIN", 176.8, 664.503], ["STUDENT’S name", 54.4, 640.502],
  ["State/province", 140.8, 700.503], ["Country", 198.4, 700.503], ["ZIP/foreign code", 234.4, 700.503],
  ["Payments received for", 304.038, 748.502], ["Adjustments made for a", 304.038, 652.501],
  ["Scholarships or grants", 405.838, 652.501], ["Adjustments to", 304.038, 616.501],
  ["March 2027", 405.999, 579.016], ["half-time student", 217.799, 557.505],
  ["Checked if a graduate", 304.038, 568.502], ["Ins. contract reimb./refund", 406.73, 568.502],
] as const;

const usStates = new Set("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" "));
const normalize = (value: string) => value.trim().replace(/\s+/gu, " ").toUpperCase();
const compactTin = (value: string) => value.replace(/[\s-]/gu, "").toUpperCase();
const enteredAmount = /^\d{1,12}(?:\.\d{1,2})?$/u;
const printedAmount = /^(?:\d{1,12}|\d{1,3}(?:,\d{3}){1,3})(?:\.\d{2})?$/u;

function unreadable(): never {
  throw new Error("Match the readable original 2026 Form 1098-T Copy B against the school, student and tuition answers.");
}

function matchAmount(printed: string, expected: string, allowBlank: boolean) {
  if (!enteredAmount.test(expected)) return false;
  if (printed === "") return allowBlank && d(expected).isZero();
  return printedAmount.test(printed) && d(printed.replaceAll(",", "")).eq(expected);
}

function isDark(pixel: Uint8ClampedArray, offset: number) {
  return Math.max(pixel[offset], pixel[offset + 1], pixel[offset + 2]) < 180;
}

export async function inspectTuitionOriginal2026(bytes: Uint8Array, expected: TuitionOriginalFacts2026): Promise<void> {
  if (!bytes.length || bytes.length > 12 * 1024 * 1024) unreadable();
  const { task, pdfjs } = await openUploadedPdf(Uint8Array.from(bytes));
  try {
    const document = await task.promise;
    if (document.numPages !== 1) unreadable();
    const page = await document.getPage(1);
    if (page.rotate !== 0 || page.view.join(",") !== "0,0,612,792" || (await page.getAnnotations()).length) unreadable();

    const items = (await page.getTextContent()).items.filter(
      (item): item is Text & typeof item => "str" in item && Boolean(item.str.trim()),
    );
    const visible: Text[] = [];
    for (const [caption, left, bottom] of captions) {
      const matches = items.filter(({ str, transform }) =>
        str === caption && Math.abs(transform[4] - left) <= 0.02 && Math.abs(transform[5] - bottom) <= 0.02,
      );
      if (matches.length !== 1) unreadable();
      visible.push(matches[0]);
    }
    if (items.filter(item => item.str === "1098-T").length !== 2 ||
      items.filter(item => item.str === "Copy B").length !== 1) unreadable();

    const fieldRects: Rect[] = [];
    function readCell(rect: Rect) {
      fieldRects.push(rect);
      const [left, bottom, right, top] = rect;
      const values = items.filter(({ transform, width }) =>
        transform[4] + width > left && transform[4] < right && transform[5] >= bottom && transform[5] < top,
      );
      if (!values.length) return "";
      const [value] = values;
      if (values.length !== 1 || value.transform[1] !== 0 || value.transform[2] !== 0 ||
        value.width <= 0 || value.height <= 0 || value.transform[4] < left || value.transform[4] + value.width > right) unreadable();
      visible.push(value);
      return value.str.trim();
    }

    const institution = readCell(print.institutionName);
    const state = normalize(readCell(print.institutionState));
    const country = normalize(readCell(print.institutionCountry));
    const zip = readCell(print.institutionZip);
    const ein = compactTin(readCell(print.institutionEin));
    const student = normalize(readCell(print.studentName));
    const studentNames = [expected.studentName, expected.alternateStudentName ?? ""].map(normalize);
    const tin = compactTin(readCell(print.studentTin));
    const expectedTin = compactTin(expected.studentTin);
    if (!institution || normalize(institution) !== normalize(expected.institutionName) ||
      !usStates.has(state) || !["", "US", "USA"].includes(country) || !/^\d{5}(?:-\d{4})?$/u.test(zip) ||
      !/^\d{9}$/u.test(ein) || ein !== compactTin(expected.institutionEin) ||
      !student || !studentNames.includes(student) || !/^\d{9}$/u.test(expectedTin) ||
      !(tin === expectedTin || /^(?:X{5}|\*{5})\d{4}$/u.test(tin) && tin.slice(-4) === expectedTin.slice(-4))) unreadable();

    if (!matchAmount(readCell(print.box1), expected.box1, false) ||
      !matchAmount(readCell(print.box5), expected.box5, true) ||
      [print.box4, print.box6, print.box10].some(rect => !matchAmount(readCell(rect), "0", true))) unreadable();

    const viewport = page.getViewport({ scale: 2 });
    const factory = document.canvasFactory as {
      create: (width: number, height: number) => { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D };
      destroy: (surface: { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D }) => void;
    };
    const surface = () => factory.create(viewport.width, viewport.height);
    const whole = surface(), withoutText = surface(), textOnly = surface();
    try {
      await page.render({ canvas: whole.canvas, viewport }).promise;
      const textOps = new Set<number>([pdfjs.OPS.showText, pdfjs.OPS.showSpacedText,
        pdfjs.OPS.nextLineShowText, pdfjs.OPS.nextLineSetSpacingShowText]);
      const paintOps = new Set<number>([pdfjs.OPS.constructPath, pdfjs.OPS.paintImageXObject,
        pdfjs.OPS.paintImageXObjectRepeat, pdfjs.OPS.paintImageMaskXObject, pdfjs.OPS.paintImageMaskXObjectGroup,
        pdfjs.OPS.paintImageMaskXObjectRepeat, pdfjs.OPS.paintInlineImageXObject, pdfjs.OPS.paintInlineImageXObjectGroup,
        pdfjs.OPS.paintSolidColorImageMask]);
      await page.render({ canvas: withoutText.canvas, viewport,
        operationsFilter: (index, operations) => !textOps.has(operations.fnArray[index]) }).promise;
      await page.render({ canvas: textOnly.canvas, viewport,
        operationsFilter: (index, operations) => !paintOps.has(operations.fnArray[index]) }).promise;

      function readPixels(context: CanvasRenderingContext2D, [left, bottom, right, top]: Rect) {
        const [x, y] = viewport.convertToViewportPoint(left, top);
        return context.getImageData(Math.floor(x), Math.floor(y),
          Math.max(1, Math.floor((right - left) * 2)), Math.max(1, Math.floor((top - bottom) * 2)));
      }
      for (const item of visible) {
        const [, , , , x, y] = item.transform;
        const bounds = [x, y - item.height * 0.2, x + item.width, y + item.height * 0.8] as const;
        const pageInk = readPixels(whole.context, bounds).data;
        const background = readPixels(withoutText.context, bounds).data;
        const glyphs = readPixels(textOnly.context, bounds).data;
        let foundInk = false;
        for (let offset = 0; offset < glyphs.length; offset += 4) {
          if (!isDark(glyphs, offset)) continue;
          if (!isDark(pageInk, offset) || isDark(background, offset)) unreadable();
          foundInk = true;
        }
        if (!foundInk) unreadable();
      }

      function hasInk(context: CanvasRenderingContext2D, rect: Rect) {
        const pixels = readPixels(context, rect).data;
        for (let offset = 0; offset < pixels.length; offset += 4) {
          if (isDark(pixels, offset)) return true;
        }
        return false;
      }
      // Text extraction alone cannot establish that an apparently empty amount
      // cell does not contain an image or vector amount.
      if (fieldRects.some(([left, bottom, right, top]) =>
        hasInk(withoutText.context, [left + 1, bottom + 1.5, right - 1, top]))) unreadable();

      function checkbox([left, bottom, right, top]: Rect) {
        const sides: Rect[] = [
          [left - 1, bottom + 2, left + 1, top - 2], [right - 1, bottom + 2, right + 1, top - 2],
          [left + 2, bottom - 1, right - 2, bottom + 1], [left + 2, top - 1, right - 2, top + 1],
        ];
        if (sides.some(side => !hasInk(whole.context, side))) unreadable();
        const mark = readPixels(whole.context, [left + 1.5, bottom + 1.5, right - 1.5, top - 1.5]);
        const columns = new Set<number>();
        const rows = new Set<number>();
        for (let pixel = 0; pixel < mark.width * mark.height; pixel++) {
          if (!isDark(mark.data, pixel * 4)) continue;
          columns.add(pixel % mark.width);
          rows.add(Math.floor(pixel / mark.width));
        }
        if (rows.size === 0) return false;
        if (columns.size < 3 || rows.size < 3) unreadable();
        return true;
      }
      if (checkbox(print.corrected) || checkbox(print.box7) !== expected.box7 ||
        checkbox(print.box8) !== expected.box8 || checkbox(print.box9)) unreadable();
    } finally {
      factory.destroy(whole);
      factory.destroy(withoutText);
      factory.destroy(textOnly);
    }
  } finally {
    await task.destroy();
  }
}

export async function verifyTuitionOriginal2026(
  cache: string | null, documentId: string, expected: TuitionOriginalFacts2026, confirmedDigest?: string,
): Promise<TuitionOriginal2026> {
  const original = await readCachedOrdinaryStatementOriginal(cache, documentId);
  if (!original) throw new Error("Restore the original 2026 Form 1098-T in this browser before confirming it.");
  if (confirmedDigest !== undefined && original.digest !== confirmedDigest) {
    throw new Error("The confirmed original 2026 Form 1098-T has changed.");
  }
  await inspectTuitionOriginal2026(original.bytes, expected);
  return { documentId, sha256: original.digest };
}
