import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { openUploadedPdf } from "./uploaded-document-detection";

type Rect = readonly [number, number, number, number];
export type RecipientCopyCell = { field: string; rect: Rect; flag?: boolean };
type Annotation = {
  fieldName?: string;
  rect?: number[];
  subtype?: string;
  fieldType?: string;
  hidden?: boolean;
  rotation?: number;
  annotationFlags?: number;
  fieldValue?: string;
  textContent?: string[];
  hasAppearance?: boolean;
};
type PdfSurface = { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D };
type SurfaceFactory = {
  create(width: number, height: number): PdfSurface;
  destroy(surface: PdfSurface): void;
};
type Printed = { str: string; width: number; transform: number[] };
export type RecipientCopyLayout = {
  form: "1099-INT" | "1099-DIV" | "1099-G" | "1099-B" | "1095-A";
  cells: RecipientCopyCell[];
  printedOnly?: true;
  pageWidth?: number;
  pageHeight?: number;
  templateOperations: number;
  drawingSha256: string;
  templateTextItems: number;
  instructions?: { templateOperations: number; drawingSha256: string };
};
export function normalizedCopyName(value: string) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}
type RejectCopy = (reason: string) => never;
// PDF.js assigns font IDs per opened document. Compare the official drawing,
// including all labels, geometry and paint operations, independent of those IDs.
// The pinned sample is checked again by the physical test when PDF.js changes.
function verifyTemplate(
  layout: RecipientCopyLayout,
  hold: RejectCopy,
  ops: { fnArray: number[]; argsArray: unknown[][] },
  code: Awaited<ReturnType<typeof openUploadedPdf>>["pdfjs"]["OPS"],
) {
  const start = ops.fnArray[0] === code.save ? 1 : 0;
  const length = layout.templateOperations;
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
  if (bytesToHex(sha256(new TextEncoder().encode(serialized))) !== layout.drawingSha256)
    hold(layout.form === "1095-A" ? "Choose the supported official 2026 Marketplace statement." : "Choose the supported, single official recipient Copy B.");
  const plainText = new Set<number>([
    code.save,
    code.restore,
    code.beginText,
    code.endText,
    code.dependency,
    code.setFont,
    code.setLeading,
    code.setTextMatrix,
    code.showText,
    code.nextLine,
  ]);
  let inField = false;
  for (let i = start + length; i < ops.fnArray.length; i++) {
    const operation = ops.fnArray[i];
    // A printed recipient copy can use the original widget appearance as a
    // form XObject anchored to that field's rectangle. Only admit text there.
    if (layout.form === "1099-DIV" || layout.form === "1099-G") {
      if (operation === code.transform && ops.fnArray[i + 1] === code.paintFormXObjectBegin && !inField) {
        const [a, b, c, d, x, y] = ops.argsArray[i] as number[];
        const [matrix, bounds] = ops.argsArray[i + 1] as [unknown, ArrayLike<number>];
        if (
          a !== 1 ||
          b !== 0 ||
          c !== 0 ||
          d !== 1 ||
          matrix !== null ||
          !bounds ||
          bounds[0] !== 0 ||
          bounds[1] !== 0 ||
          !layout.cells.some(
            ({ rect: [l, b, r, t] }) =>
              Math.abs(x - l) < 0.002 &&
              Math.abs(y - b) < 0.002 &&
              Math.abs(r - l - bounds[2]) < 0.002 &&
              Math.abs(t - b - bounds[3]) < 0.002,
          )
        )
          hold("A printed field has moved.");
        inField = true;
        i++;
        continue;
      }
      if (inField && operation === code.paintFormXObjectEnd) {
        inField = false;
        continue;
      }
      if (
        inField &&
        (operation === code.beginMarkedContent ||
          operation === code.endMarkedContent ||
          operation === code.moveText ||
          operation === code.clip ||
          (operation === code.setFillRGBColor && ops.argsArray[i][0] === "#000080"))
      )
        continue;
    }
    if (operation === code.setFillRGBColor && ops.argsArray[i][0] === "#000000") continue;
    if (!plainText.has(operation)) hold("The original contains additional artwork or unsupported text.");
  }
  if (inField) hold("A printed field is incomplete.");
}

function printedCells({ cells, templateTextItems }: RecipientCopyLayout, hold: RejectCopy, items: Printed[]) {
  const found = cells.map(() => [] as string[]);
  // Skip the already verified printed template.
  for (const item of items.slice(templateTextItems)) {
    const [a, b, c, d, x, y] = item.transform;
    const index = cells.findIndex(
      ({ rect: [l, bottom, r, top] }) => x >= l && x + item.width <= r && y >= bottom && y < top,
    );
    if (index < 0 || a <= 0 || d <= 0 || b !== 0 || c !== 0 || item.width <= 0)
      hold("Printed information is outside the supported fields.");
    found[index].push(item.str.trim());
  }
  return found;
}

function widgetLines(
  hold: RejectCopy,
  widget: Annotation | undefined,
  cell: RecipientCopyCell,
  flag: boolean,
): string[] {
  if (!widget) return [];
  const rect = widget.rect;
  if (
    widget.subtype !== "Widget" ||
    widget.fieldType !== (flag ? "Btn" : "Tx") ||
    widget.hidden !== false ||
    widget.rotation !== 0 ||
    typeof widget.annotationFlags !== "number" ||
    (widget.annotationFlags & 39) !== 4 ||
    rect?.length !== 4 ||
    !cell.rect.every((v, i) => Math.abs(v - rect[i]) <= 0.001)
  )
    hold("A field is hidden, misplaced or unsupported.");
  const value = widget.fieldValue;
  if (flag) {
    if (value !== "Off") hold("A checkbox that must be blank is marked.");
    return [];
  }
  const visible = widget.textContent ?? [];
  if (
    typeof value !== "string" ||
    !Array.isArray(visible) ||
    visible.some((line) => typeof line !== "string")
  )
    hold("A field cannot be verified.");
  if (!value.trim() && !visible.length) return [];
  if (
    !widget.hasAppearance ||
    !visible.length ||
    normalizedCopyName(value) !== normalizedCopyName(visible.join(" "))
  )
    hold("The saved field and printed appearance disagree.");
  return visible.map((line) => line.trim()).filter(Boolean);
}

export function matchesPayer(lines: string[], expected: string): boolean {
  const [institution, ...address] = lines;
  if (!institution || !expected.trim() || normalizedCopyName(institution) !== normalizedCopyName(expected))
    return false;
  if (address.length === 0) return true;
  // The official payer field can include mailing and telephone information.
  // Recognize a domestic address block without accepting a second issuer name.
  if (
    /^(?:tel(?:ephone)?[ .:]*)?(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}$/i.test(address.at(-1) ?? "")
  )
    address.pop();
  const locality = address.pop() ?? "";
  if (!/^[A-Z][A-Z .'-]+,? [A-Z]{2} \d{5}(?:-\d{4})?$/i.test(locality)) return false;
  const [street, unit] = address;
  if (unit && !/^(?:suite|ste\.?|unit|floor|fl\.?|#)\s*[A-Z0-9-]+$/i.test(unit)) return false;
  return address.length <= 2 && /^(?:\d+[A-Z]?\s+\S.+|P\.?\s*O\.?\s+Box\s+\d+)$/i.test(street ?? "");
}

export async function readRecipientCopy(file: File, layout: RecipientCopyLayout) {
  const cells = layout.cells;
  const dimensions = [0, 0, layout.pageWidth ?? 612, layout.pageHeight ?? 792].join(",");
  const copy = layout.form === "1095-A" ? "Marketplace statement" : "recipient Copy B";
  const hold: RejectCopy = (reason) => {
    throw new Error("Review the original Form " + layout.form + ". " + reason);
  };
  const { task, pdfjs } = await openUploadedPdf(new Uint8Array(await file.arrayBuffer()));
  try {
    const pdf = await task.promise;
    if (pdf.numPages === 2 && layout.instructions) {
      const back = await pdf.getPage(2);
      const ops = await back.getOperatorList({ annotationMode: pdfjs.AnnotationMode.DISABLE });
      if (
        back.rotate !== 0 ||
        back.view.join(",") !== dimensions ||
        back.userUnit !== 1 ||
        (await back.getAnnotations({ intent: "any" })).length ||
        ops.fnArray.length !== layout.instructions.templateOperations
      ) {
        hold(`Choose the ${copy} and its original instruction page.`);
      }
      verifyTemplate({ ...layout, ...layout.instructions }, hold, ops, pdfjs.OPS);
    } else if (pdf.numPages !== 1) hold(`Choose one ${copy}.`);
    const page = await pdf.getPage(1);
    if (page.rotate !== 0 || page.view.join(",") !== dimensions || page.userUnit !== 1)
      hold(layout.form === "1095-A" ? "Choose the original upright Marketplace statement." : "Choose the original upright letter-size Copy B.");
    const ops = await page.getOperatorList({ annotationMode: pdfjs.AnnotationMode.DISABLE });
    verifyTemplate(layout, hold, ops, pdfjs.OPS);
    const printed = printedCells(
      layout,
      hold,
      (await page.getTextContent()).items.filter(
        (item): item is Printed & typeof item => "str" in item && Boolean(item.str.trim()),
      ),
    );
    const annotations: Annotation[] = await page.getAnnotations({ intent: "any" });
    if (layout.printedOnly && annotations.length) hold("Choose a printed copy without editable fields.");
    const widgets = new Map(annotations.map((w) => [w.fieldName, w]));
    if (
      annotations.length &&
      (annotations.length !== cells.length || !cells.every((cell) => widgets.has(cell.field)))
    )
      hold("A form field is duplicated, missing or unsupported.");
    const viewport = page.getViewport({ scale: 2 });
    const factory = pdf.canvasFactory as SurfaceFactory;
    const surface = factory.create(viewport.width, viewport.height);
    try {
      await page.render({ canvas: surface.canvas, viewport }).promise;
      const values = cells.map((cell, i) => {
        const native = widgetLines(hold, widgets.get(cell.field), cell, Boolean(cell.flag));
        if (
          native.length &&
          printed[i].length &&
          normalizedCopyName(native.join(" ")) !== normalizedCopyName(printed[i].join(" "))
        )
          hold("The printed and editable fields disagree.");
        const lines = native.length ? native : printed[i];
        if (cell.flag && lines.length) hold("A checkbox that must be blank is marked.");
        const [l, b, r, t] = cell.rect;
        const inset = cell.flag ? 2 : 1;
        const [x, y] = viewport.convertToViewportPoint(l + inset, t - inset);
        const pixels = surface.context.getImageData(
          Math.ceil(x),
          Math.ceil(y),
          Math.floor(2 * (r - l - 2 * inset)),
          Math.floor(2 * (t - b - 2 * inset)),
        ).data;
        const ink = pixels.some(
          (v: number, j: number) => j % 4 === 0 && v + pixels[j + 1] + pixels[j + 2] < 550,
        );
        if (ink !== Boolean(lines.length))
          hold("Visible marks differ from the readable contents of a field.");
        return lines;
      });
      return values;
    } finally {
      factory.destroy(surface);
    }
  } finally {
    await task.destroy();
  }
}
