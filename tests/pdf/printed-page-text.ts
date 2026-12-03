import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

export type PrintedItem = { str: string; transform: number[] };
type PdfTextTask = {
  promise: Promise<{ numPages: number; getPage: (pageNumber: number) => Promise<{ getTextContent: () => Promise<{ items: unknown[] }> }> }>;
  destroy: () => Promise<void>;
};

export async function printedRows(bytes: Uint8Array, pageNumbers: number[]): Promise<PrintedItem[][]> {
  return (await readPrintedPages(bytes, pageNumbers)).rows;
}

export async function readPrintedPages(bytes: Uint8Array, pageNumbers: number[]): Promise<{ pageCount: number; rows: PrintedItem[][] }> {
  const webRequire = createRequire(new URL("../../apps/web/package.json", import.meta.url));
  const entry = pathToFileURL(webRequire.resolve("pdfjs-dist/legacy/build/pdf.mjs")).href;
  const { getDocument }: { getDocument: (options: { data: Uint8Array; useWorkerFetch: boolean }) => PdfTextTask }
    = await import(/* @vite-ignore */ entry);
  const load = getDocument({ data: Uint8Array.from(bytes), useWorkerFetch: false });
  try {
    const doc = await load.promise;
    const rows = await Promise.all(pageNumbers.map(async pageNumber => {
      const page = await doc.getPage(pageNumber);
      const { items } = await page.getTextContent();
      return items.filter((item): item is PrintedItem => typeof item === "object" && item !== null && "str" in item);
    }));
    return { pageCount: doc.numPages, rows };
  } finally {
    await load.destroy();
  }
}

/** Read the amount beside the printed Form 1040 line number in the main amount column. */
export function printed1040Amount(page: PrintedItem[], line: string): string {
  const labels = page.filter(item => item.str.trim() === line && item.transform[4] >= 480 && item.transform[4] < 505);
  if (labels.length !== 1) throw new Error("Expected one printed Form 1040 label for line " + line);
  const baseline = labels[0].transform[5];
  return page.filter(item => item.transform[4] >= 504 && item.transform[4] < 576 &&
    Math.abs(item.transform[5] - baseline) < 6)
    .map(item => item.str.trim()).join("");
}
