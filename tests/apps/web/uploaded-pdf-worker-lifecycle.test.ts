import { MessageChannel, type MessagePort } from "node:worker_threads";
import { PDFDocument } from "pdf-lib";
import { expect, it, vi } from "vitest";
import { WorkerMessageHandler } from "../../../apps/web/node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs";
import { extractPdfTextFromFile } from "../../../apps/web/src/lib/uploaded-document-detection";

async function makePDF(text: string) {
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText(text);
  return new File([new Uint8Array(await pdf.save())], "original.pdf", { type: "application/pdf" });
}

it("lets another uploaded PDF load while a current document's transport is closing", async () => {
  const firstClosing = Promise.withResolvers<void>();
  const finishClosing = Promise.withResolvers<void>();
  const channels: MessageChannel[] = [];
  let firstTermination = true;

  // The browser port is backed by the pinned, real PDF.js worker on a MessageChannel.
  // Pause its first document termination to make the overlap deterministic.
  class BrowserWorker {
    readonly port: MessagePort;

    constructor() {
      const channel = new MessageChannel();
      channels.push(channel);
      this.port = channel.port1;
      WorkerMessageHandler.initializeFromPort(channel.port2);
      channel.port1.start();
      channel.port2.start();
    }

    addEventListener(...args: Parameters<MessagePort["addEventListener"]>) {
      this.port.addEventListener(...args);
    }

    postMessage(message: { action?: string }, transfer?: Parameters<MessagePort["postMessage"]>[1]) {
      if (message.action === "Terminate" && firstTermination) {
        firstTermination = false;
        firstClosing.resolve();
        void finishClosing.promise.then(() => this.port.postMessage(message, transfer));
        return;
      }
      this.port.postMessage(message, transfer);
    }
  }

  const [firstPDF, anotherPDF] = await Promise.all([makePDF("First original"), makePDF("Second original")]);
  vi.stubGlobal("window", {});
  vi.stubGlobal("Worker", BrowserWorker);
  const first = extractPdfTextFromFile(firstPDF);
  try {
    await Promise.race([firstClosing.promise, first]);
    await expect(extractPdfTextFromFile(anotherPDF)).resolves.toBe("Second original");
    await expect(extractPdfTextFromFile(new File(["bad PDF"], "invalid.pdf"))).rejects.toThrow();
    await expect(extractPdfTextFromFile(anotherPDF)).resolves.toBe("Second original");
    expect(channels).toHaveLength(1);
  } finally {
    finishClosing.resolve();
    try {
      await expect(first).resolves.toBe("First original");
    } finally {
      for (const channel of channels) {
        channel.port1.close();
        channel.port2.close();
      }
      vi.unstubAllGlobals();
    }
  }
});
