import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { d } from "@/utils/decimal";
import { isGuidedSyntheticDocument } from "./workspace-status-copy";
import { openUploadedPdf } from "./uploaded-document-detection";

type Expected = {
  taxYear: number;
  recipient: string;
  ssn: string;
  benefitsPaid: string;
  benefitsRepaid: string;
  netBenefits: string;
  federalWithheld: string;
  medicarePremiums: string;
};
type Text = { str: string; width: number; height: number; transform: number[] };
type Rect = [number, number, number, number];
const hold = (): never => {
  throw new Error(
    "Match the readable year, beneficiary, Boxes 3–6 and premiums on your original SSA-1099. Use the separately held original for a different layout.",
  );
};
const words = (value: string) => value.trim().replace(/\s+/gu, " ").toUpperCase();
const digits = (value: string) => value.replace(/[-\s]/gu, "");
const currency = /^\$?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{2})?$/u;
function matchesMoney(printed: string, expected: string) {
  const value = printed.trim().replace(/^\$\s+/u, "$");
  return currency.test(value)
    ? d(value.replace(/[$,]/gu, "")).eq(expected)
    : /^(?:NONE|-0-)$/iu.test(value) && d(expected).isZero();
}
export function ssaPaperDocuments(workspace: Pick<ReturnWorkspaceRecord, "documents">, year: number | null | undefined) {
  return workspace.documents.filter(
    (doc) =>
      !isGuidedSyntheticDocument(doc) &&
      !doc.matchedFixtureId &&
      (doc.taxYear ?? null) === (year ?? null) &&
      (doc.kind === "ssa-1099" || doc.kind === "unknown"),
  );
}
function expectedCells(items: Text[], expected: Expected) {
  const labels = new Map<number, Text>();
  for (const item of items) {
    const match = /^Box\s+([1-8])\.(?:\s|$)/iu.exec(item.str);
    if (!match) continue;
    const index = Number(match[1]);
    if (labels.has(index)) hold();
    labels.set(index, item);
  }
  if (
    labels.size !== 8 ||
    !items.some((item) => /FORM SSA-1099\s*[-–—]\s*SOCIAL SECURITY BENEFIT STATEMENT/iu.test(item.str))
  )
    hold();
  const coord = (box: number) => labels.get(box)?.transform ?? hold();
  const [x1, y1] = coord(1).slice(4),
    [x2] = coord(2).slice(4),
    [x3, y3] = coord(3).slice(4),
    [x4] = coord(4).slice(4),
    [x5] = coord(5).slice(4);
  const row = y1 - y3,
    width = x4 - x3;
  if (
    !(row > 12 && row < 75 && width > 50 && width < 270 && x3 < x4 && x4 < x5 && x1 < x2) ||
    [2, 4, 5].some((box) => Math.abs(coord(box)[5] - (box === 2 ? y1 : y3)) > 3)
  )
    hold();
  const text = items
    .map((item) => item.str.trim())
    .join(" ")
    .replace(/\s+/gu, " ");
  for (const heading of ["Benefits Paid in ", "Benefits Repaid to SSA in ", "Net Benefits for "]) {
    const years = [...text.matchAll(new RegExp(heading + "(\\d{4})", "gi"))];
    if (years.length !== 1 || years[0][1] !== String(expected.taxYear)) hold();
  }
  const values: Text[] = [];
  const read = (rect: Rect) => {
    const [x, b, r, t] = rect;
    const candidates = items.filter(
      (item) =>
        item.transform[4] >= x - 2 &&
        item.transform[4] < r &&
        item.transform[5] >= b &&
        item.transform[5] <= t,
    );
    if (candidates.length !== 1) return hold();
    const value = candidates[0];
    if (
      value.transform[4] + value.width > r + 2 ||
      value.width <= 0 ||
      value.height <= 0 ||
      value.height > row ||
      value.transform[1] !== 0 ||
      value.transform[2] !== 0
    )
      hold();
    values.push(value);
    return value.str.trim();
  };
  const right = x5 + width;
  const name = read([x1, y3 + 3, x2 - 3, y1 - 3]);
  const ssn = digits(read([x2, y3 + 3, right, y1 - 3]));
  if (
    words(name) !== words(expected.recipient) ||
    !(
      ssn === digits(expected.ssn) ||
      (/^[Xx*]{5}\d{4}$/u.test(ssn) && ssn.slice(-4) === digits(expected.ssn).slice(-4))
    )
  )
    hold();
  const y6 = coord(6)[5],
    y7 = coord(7)[5];
  const amounts: Array<[Rect, string]> = [
    [[x3, y3 - row + 3, x4 - 3, y3 - 3], expected.benefitsPaid],
    [[x4, y3 - row + 3, x5 - 3, y3 - 3], expected.benefitsRepaid],
    [[x5, y3 - row + 3, right, y3 - 3], expected.netBenefits],
    [[coord(6)[4], y7 + 3, right, y6 - 3], expected.federalWithheld],
  ];
  for (const [rect, amount] of amounts) if (!matchesMoney(read(rect), amount)) hold();
  // A prior-year payment changes the benefits worksheet. Keep this original path
  // bounded to a current-year statement and at most one stated Medicare premium.
  const description = items.filter(
    (i) => i.transform[4] < x2 && i.transform[5] < y3 - row && i.transform[5] > coord(8)[5],
  );
  if (
    description.some(
      (i) =>
        !currency.test(i.str.trim()) &&
        [...i.str.matchAll(/\b(?:19|20)\d{2}\b/gu)].some((m) => m[0] !== String(expected.taxYear)),
    )
  )
    hold();
  const premiums = description.filter((i) => /medicare.*premium/iu.test(i.str));
  if (premiums.length || !d(expected.medicarePremiums).isZero()) {
    if (premiums.length !== 1) hold();
    const label = premiums[0],
      baseline = label.transform[5];
    const amount = description.filter(
      (i) => Math.abs(i.transform[5] - baseline) < 2 && currency.test(i.str.trim()),
    );
    if (amount.length !== 1 || !matchesMoney(amount[0].str, expected.medicarePremiums)) hold();
    values.push(label, amount[0]);
  }
  return values;
}

/** Read the selectable printed SSA-1099 front and verify that removing its
 * text actually changes the visible ink at each checked field. */
export async function inspectSsaOriginal(file: File, expected: Expected) {
  if (!file.size || file.size > 12 * 1024 * 1024) hold();
  const { task, pdfjs } = await openUploadedPdf(new Uint8Array(await file.arrayBuffer()));
  try {
    const doc = await task.promise;
    if (doc.numPages !== 1) hold();
    const page = await doc.getPage(1);
    if (page.rotate !== 0 || (await page.getAnnotations()).length) hold();
    const items = (await page.getTextContent()).items.filter(
      (item): item is Extract<typeof item, { str: string }> => "str" in item && Boolean(item.str.trim()),
    );
    const checked = expectedCells(items, expected);
    const viewport = page.getViewport({ scale: 1.5 });
    if (viewport.width > 1600 || viewport.height > 2000) hold();
    const factory = doc.canvasFactory as {
      create: (
        width: number,
        height: number,
      ) => { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D };
      destroy: (surface: { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D }) => void;
    };
    const surface = () => factory.create(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const whole = surface(),
      without = surface(),
      textOnly = surface();
    try {
      await page.render({ canvas: whole.canvas, viewport }).promise;
      const textOps = new Set<number>([
        pdfjs.OPS.showText,
        pdfjs.OPS.showSpacedText,
        pdfjs.OPS.nextLineShowText,
        pdfjs.OPS.nextLineSetSpacingShowText,
      ]);
      await page.render({
        canvas: without.canvas,
        viewport,
        operationsFilter: (index, ops) => !textOps.has(ops.fnArray[index]),
      }).promise;
      // The presence of some ink alone would let a white overlay hide a digit.
      // Compare the text by itself with the visible page at the same pixels.
      const paintOps = new Set<number>([
        pdfjs.OPS.constructPath,
        pdfjs.OPS.paintImageXObject,
        pdfjs.OPS.paintImageXObjectRepeat,
        pdfjs.OPS.paintImageMaskXObject,
        pdfjs.OPS.paintImageMaskXObjectGroup,
        pdfjs.OPS.paintImageMaskXObjectRepeat,
        pdfjs.OPS.paintInlineImageXObject,
        pdfjs.OPS.paintInlineImageXObjectGroup,
        pdfjs.OPS.paintSolidColorImageMask,
      ]);
      await page.render({
        canvas: textOnly.canvas,
        viewport,
        operationsFilter: (i, ops) => !paintOps.has(ops.fnArray[i]),
      }).promise;
      for (const item of checked) {
        const [x, y] = viewport.convertToViewportPoint(
          item.transform[4],
          item.transform[5] + item.height * 0.8,
        );
        const width = Math.max(1, Math.floor(item.width * 1.5)),
          height = Math.max(1, Math.ceil(item.height * 1.5));
        const first = whole.context.getImageData(Math.floor(x), Math.floor(y), width, height).data;
        const second = without.context.getImageData(Math.floor(x), Math.floor(y), width, height).data;
        const glyphs = textOnly.context.getImageData(Math.floor(x), Math.floor(y), width, height).data;
        let visibleInk = false;
        for (let i = 0; i < glyphs.length; i += 4) {
          if (glyphs[i] > 110) continue;
          if (first[i] + 55 >= second[i]) hold();
          visibleInk = true;
        }
        if (!visibleInk) hold();
      }
    } finally {
      factory.destroy(whole);
      factory.destroy(without);
      factory.destroy(textOnly);
    }
  } finally {
    await task.destroy();
  }
}

async function readSsaOriginalBytes(cache: string | null, documentId: string) {
  const { getCachedWorkspaceDocumentFile } = await import("./workspace-document-file-cache");
  const file = cache && (await getCachedWorkspaceDocumentFile(cache, documentId));
  if (!file) return null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  return { file, bytes, digest: bytesToHex(sha256(bytes)) };
}

/** The saved digest binds bytes that already passed inspection at confirmation. */
export async function matchesCachedSsaOriginal(cache: string, proof: { documentId: string; sha256: string }) {
  return (await readSsaOriginalBytes(cache, proof.documentId))?.digest === proof.sha256;
}

export async function readSsaOriginal(
  cache: string | null,
  documentId: string,
  expected: Expected,
  confirmedDigest?: string,
) {
  const original = await readSsaOriginalBytes(cache, documentId);
  if (!original) throw new Error("Restore the original SSA-1099 in this browser before preparing the return.");
  const { file, bytes, digest } = original;
  if (confirmedDigest !== undefined && digest !== confirmedDigest)
    throw new Error("The confirmed original SSA-1099 has changed.");
  await inspectSsaOriginal(file, expected);
  return { attachment: { documentId, sha256: digest }, bytes };
}
