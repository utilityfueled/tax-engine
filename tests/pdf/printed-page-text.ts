import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

export type PrintedItem = { str: string; transform: number[] };
type PdfTextTask = {
  promise: Promise<{ getPage: (pageNumber: number) => Promise<{ getTextContent: () => Promise<{ items: unknown[] }> }> }>;
  destroy: () => Promise<void>;
};

export async function printedRows(bytes: Uint8Array, pageNumbers: number[]): Promise<PrintedItem[][]> {
  const webRequire = createRequire(new URL("../../apps/web/package.json", import.meta.url));
  const entry = pathToFileURL(webRequire.resolve("pdfjs-dist/legacy/build/pdf.mjs")).href;
  const { getDocument }: { getDocument: (options: { data: Uint8Array; useWorkerFetch: boolean }) => PdfTextTask }
    = await import(/* @vite-ignore */ entry);
  const load = getDocument({ data: Uint8Array.from(bytes), useWorkerFetch: false });
  try {
    const doc = await load.promise;
    return await Promise.all(pageNumbers.map(async pageNumber => {
      const page = await doc.getPage(pageNumber);
      const { items } = await page.getTextContent();
      return items.filter((item): item is PrintedItem => typeof item === "object" && item !== null && "str" in item);
    }));
  } finally {
    await load.destroy();
  }
}
