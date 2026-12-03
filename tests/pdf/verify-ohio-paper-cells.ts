import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export function verifyOhioPaperCells(
  template: string,
  packet: Uint8Array,
  pages: readonly number[],
  expected: readonly Record<string, string>[],
) {
  const directory = mkdtempSync(join(tmpdir(), "oh-paper-cells-"));
  try {
    const plan = join(directory, "plan.json");
    const printed = join(directory, "printed.pdf");
    writeFileSync(plan, JSON.stringify({ pages, expected }));
    writeFileSync(printed, packet);
    // A completed file avoids waiting for EOF on a PDF pipe during concurrent runs.
    execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? "python3",
      ["tests/pdf/verify-oh-paper-cells.py", template, plan, printed], { timeout: 15_000 });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
