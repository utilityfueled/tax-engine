import { isActualDate } from "@/utils/civil-date";
import { d } from "@/utils/decimal";
import { readCachedOrdinaryStatementOriginal } from "./ordinary-statement-original-bytes";
import { openUploadedPdf } from "./uploaded-document-detection";

export interface HomeownerOriginalFacts2026 {
  lenderName: string;
  borrowerName: string;
  borrowerTin: string;
  loanAccountReference: string;
  propertyAddress: string;
  box1: string;
  box2: string;
  box3: string;
}

export interface HomeownerOriginal2026 {
  documentId: string;
  sha256: string;
}

type Rect = readonly [left: number, bottom: number, right: number, top: number];
type Text = { str: string; transform: number[]; width: number; height: number };

// Form 1098 (Rev. April 2025), recipient Copy B on page 3. The form is
// continuous-use, so the value inside Calendar Year is part of the proof.
const fields = {
  year: [410.4, 687, 446.4, 696],
  lender: [52.4, 660, 294.45, 732],
  lenderTin: [50.4, 612, 172.8, 648],
  borrowerTin: [172.8, 612, 295.2, 648],
  borrower: [52.4, 576, 294.45, 600.001],
  borrowerStreet: [52.4, 540, 294.45, 564.001],
  borrowerLocality: [52.4, 504, 294.45, 528.001],
  account: [50.4, 432, 295.2, 456.001],
  box1: [309.6, 660.002, 495.8, 672.001],
  box2: [309.6, 630, 395, 641.999],
  box3: [396, 630, 496.8, 647.999],
  box4: [309.6, 600.001, 395, 612],
  box5: [410.4, 600.001, 495.8, 612],
  box6: [309.6, 576, 495.8, 587.999],
  box8: [297.2, 432, 496.05, 515.999],
  box9: [50.4, 468, 172.8, 479.999],
  box11: [496.8, 432, 576, 443.999],
  sameAddress: [307.999, 566.001, 315.999, 574.001],
  corrected: [244.8, 758, 253.8, 767],
} satisfies Record<string, Rect>;

const captions = [
  [425.574, 729.005, "1098"], [406.906, 712.442, "(Rev. April 2025)"], [404.715, 700.003, "For calendar year"],
  [520.453, 731.832, "Mortgage"], [532.009, 717.432, "Interest"], [516.889, 703.032, "Statement"],
  [541.36, 671.86, "Copy B"], [531.316, 659.574, "For Payer/"], [535.672, 650.574, "Borrower"],
  [259.2, 758.86, "CORRECTED (if checked)"], [54.4, 748.002, "RECIPIENT’S/LENDER’S name, street address, city or town, state or"],
  [54.4, 652.001, "RECIPIENT’S/LENDER’S TIN"], [176.8, 652.001, "PAYER’S/BORROWER’S TIN"],
  [54.4, 604.002, "PAYER’S/BORROWER’S name"], [54.4, 568.002, "Street address (including apt. no.)"],
  [54.4, 460.002, "Account number (see instructions)"], [305.038, 676.002, "Mortgage interest received from payer(s)/borrower(s)*"],
  [305.038, 652.001, "Outstanding mortgage"], [405.838, 652.001, "Mortgage origination date"],
  [305.038, 622.002, "Refund of overpaid"], [405.838, 622.002, "Mortgage insurance"],
  [305.038, 592.003, "Points paid on purchase of principal residence"],
  [318.66, 568.002, "If address of property securing mortgage is the same"],
  [305.038, 532.002, "Address or description of property securing mortgage"],
  [60.238, 496.002, "Number of properties securing the"], [500.8, 464, "acquisition date"],
  [68.684, 422.861, "1098"], [92.87, 422.861, "(Rev. 4-2025)"],
] as const;

const normalized = (value: string) => value.normalize("NFKC").trim().replace(/\s+/gu, " ").toUpperCase();
const address = (value: string) => normalized(value.replace(/[.,]/gu, " "));
const fullBorrowerTin = /^(?:\d{9}|\d{3}-\d{2}-\d{4})$/u;
const fullLenderTin = /^(?:\d{9}|\d{2}-\d{7}|\d{3}-\d{2}-\d{4})$/u;
const maskedBorrowerTin = /^(?:X{5}|\*{5}|XXX-XX-|\*\*\*-\*\*-)\d{4}$/u;
const enteredAmount = /^\d{1,12}(?:\.\d{1,2})?$/u;
const printedAmount = /^(?:\d{1,12}|\d{1,3}(?:,\d{3}){1,3})(?:\.\d{2})?$/u;

function hold(): never {
  throw new Error("Match the readable original 2026 Form 1098 Copy B against the borrower and home loan records.");
}

function matchAmount(printed: string, expected: string) {
  return printedAmount.test(printed) && enteredAmount.test(expected) && d(printed.replaceAll(",", "")).eq(expected);
}

function printedDate(value: string) {
  const slashed = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/u.exec(value);
  if (!slashed) return value;
  const [, month, day, year] = slashed;
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

export async function inspectHomeownerOriginal2026(bytes: Uint8Array, expected: HomeownerOriginalFacts2026): Promise<void> {
  if (!bytes.length || bytes.length > 12 * 1024 * 1024) hold();
  const { task, pdfjs } = await openUploadedPdf(Uint8Array.from(bytes));
  try {
    const document = await task.promise;
    if (document.numPages !== 1) hold();
    const page = await document.getPage(1);
    if (page.rotate !== 0 || page.view.join(",") !== "0,0,612,792" || (await page.getAnnotations()).length) hold();
    const items = (await page.getTextContent()).items.filter(
      (item): item is Text & typeof item => "str" in item && Boolean(item.str.trim()),
    );
    if (items.filter(item => item.str === "1098").length !== 2 ||
        items.filter(item => item.str === "Copy B").length !== 1) hold();
    const visible = captions.map(([x, y, label]) => {
      const found = items.filter(({ str, transform }) => str === label &&
        Math.abs(transform[4] - x) < 0.02 && Math.abs(transform[5] - y) < 0.02);
      if (found.length !== 1) hold();
      return found[0];
    });
    const checkedCells: Rect[] = [];
    function readCell(rect: Rect, multiline = false) {
      checkedCells.push(rect);
      const [left, bottom, right, top] = rect;
      const values = items.filter(({ transform, width }) =>
        transform[4] + width > left && transform[4] < right && transform[5] >= bottom && transform[5] < top,
      ).sort((first, second) => second.transform[5] - first.transform[5]);
      if (!multiline && values.length > 1) hold();
      for (const [index, value] of values.entries()) {
        const [horizontal, skew, shear, vertical, x, y] = value.transform;
        if (horizontal <= 0 || vertical <= 0 || skew !== 0 || shear !== 0 || value.width <= 0 || value.height <= 0 ||
            x < left || x + value.width > right || y - value.height * 0.2 < bottom - 1 || y + value.height * 0.8 > top + 1 ||
            (index > 0 && values[index - 1].transform[5] - y < 4)) hold();
        visible.push(value);
      }
      return values.map(item => item.str.trim()).join("\n");
    }

    if (readCell(fields.year) !== "2026") hold();
    const lender = readCell(fields.lender, true).split("\n")[0];
    const lenderTin = readCell(fields.lenderTin);
    const borrowerTin = readCell(fields.borrowerTin).toUpperCase();
    const borrower = readCell(fields.borrower);
    const account = readCell(fields.account);
    const borrowerStreet = readCell(fields.borrowerStreet);
    const borrowerLocality = readCell(fields.borrowerLocality);
    const property = readCell(fields.box8, true);
    const printedCount = readCell(fields.box9);
    const box3 = printedDate(readCell(fields.box3));
    if (!lender || normalized(lender) !== normalized(expected.lenderName) || !fullLenderTin.test(lenderTin) ||
        !borrower || normalized(borrower) !== normalized(expected.borrowerName) || !fullBorrowerTin.test(expected.borrowerTin) ||
        !(fullBorrowerTin.test(borrowerTin) && borrowerTin.replaceAll("-", "") === expected.borrowerTin.replaceAll("-", "") ||
          maskedBorrowerTin.test(borrowerTin) && borrowerTin.slice(-4) === expected.borrowerTin.slice(-4)) ||
        !account || normalized(account) !== normalized(expected.loanAccountReference) ||
        !matchAmount(readCell(fields.box1), expected.box1) || !d(expected.box1).gt(0) ||
        !matchAmount(readCell(fields.box2), expected.box2) || !d(expected.box2).gt(0) ||
        !isActualDate(box3) || box3 !== expected.box3 || box3 >= "2026-01-01" ||
        !["", "1"].includes(printedCount) || readCell(fields.box11) !== "" ||
        [fields.box4, fields.box5, fields.box6].some(rect => {
          const value = readCell(rect);
          return value !== "" && !matchAmount(value, "0");
        })) hold();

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

      function pixels(context: CanvasRenderingContext2D, [left, bottom, right, top]: Rect) {
        const [x, y] = viewport.convertToViewportPoint(left, top);
        return context.getImageData(Math.floor(x), Math.floor(y),
          Math.max(1, Math.floor((right - left) * 2)), Math.max(1, Math.floor((top - bottom) * 2)));
      }
      const dark = (data: Uint8ClampedArray, offset: number) =>
        Math.max(data[offset], data[offset + 1], data[offset + 2]) < 180;
      function hasInk(context: CanvasRenderingContext2D, rect: Rect) {
        const { data } = pixels(context, rect);
        for (let offset = 0; offset < data.length; offset += 4) if (dark(data, offset)) return true;
        return false;
      }

      for (const value of visible) {
        const [, , , , x, y] = value.transform;
        const bounds: Rect = [x, y - value.height * 0.2, x + value.width, y + value.height * 0.8];
        const pageInk = pixels(whole.context, bounds).data;
        const background = pixels(withoutText.context, bounds).data;
        const glyphs = pixels(textOnly.context, bounds).data;
        let foundInk = false;
        for (let offset = 0; offset < glyphs.length; offset += 4) {
          if (!dark(glyphs, offset)) continue;
          if (!dark(pageInk, offset) || dark(background, offset)) hold();
          foundInk = true;
        }
        if (!foundInk) hold();
      }
      // Text extraction cannot detect amounts or conflicting marks drawn as images or vectors.
      if (checkedCells.some(([left, bottom, right, top]) =>
        hasInk(withoutText.context, [left + 1, bottom + 1, right - 1, top - 1]))) hold();

      function checked([left, bottom, right, top]: Rect) {
        const sides: Rect[] = [
          [left - 1, bottom + 2, left + 1, top - 2], [right - 1, bottom + 2, right + 1, top - 2],
          [left + 2, bottom - 1, right - 2, bottom + 1], [left + 2, top - 1, right - 2, top + 1],
        ];
        if (sides.some(side => !hasInk(whole.context, side))) hold();
        const mark = pixels(whole.context, [left + 1.5, bottom + 1.5, right - 1.5, top - 1.5]);
        const columns = new Set<number>();
        const rows = new Set<number>();
        for (let index = 0; index < mark.width * mark.height; index++) {
          if (!dark(mark.data, index * 4)) continue;
          columns.add(index % mark.width);
          rows.add(Math.floor(index / mark.width));
        }
        if (rows.size === 0) return false;
        if (columns.size < 3 || rows.size < 3) hold();
        return true;
      }
      if (checked(fields.corrected)) hold();
      const sameAddress = checked(fields.sameAddress);
      const securedAddress = sameAddress && borrowerStreet && borrowerLocality ? `${borrowerStreet} ${borrowerLocality}` : property;
      if ((sameAddress && (!borrowerStreet || !borrowerLocality || property)) ||
          !securedAddress || address(securedAddress) !== address(expected.propertyAddress)) hold();
    } finally {
      factory.destroy(whole);
      factory.destroy(withoutText);
      factory.destroy(textOnly);
    }
  } catch {
    hold();
  } finally {
    await task.destroy();
  }
}

export async function verifyHomeownerOriginal2026(
  cache: string | null, documentId: string, expected: HomeownerOriginalFacts2026, confirmedDigest?: string,
): Promise<HomeownerOriginal2026> {
  const original = documentId && await readCachedOrdinaryStatementOriginal(cache, documentId);
  if (!original) throw new Error("Restore the original 2026 Form 1098 in this browser before confirming it.");
  if (confirmedDigest !== undefined && original.digest !== confirmedDigest) {
    throw new Error("The confirmed original 2026 Form 1098 has changed.");
  }
  await inspectHomeownerOriginal2026(original.bytes, expected);
  return { documentId, sha256: original.digest };
}
