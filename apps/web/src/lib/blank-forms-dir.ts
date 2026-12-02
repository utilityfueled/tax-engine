import { stat } from "node:fs/promises";
import { join } from "node:path";

export async function resolveBlankFormsDir() {
  const candidates = [
    join(process.cwd(), "forms", "blank"),
    join(process.cwd(), "..", "forms", "blank"),
    join(process.cwd(), "..", "..", "forms", "blank"),
  ];

  for (const candidate of candidates) {
    try {
      await stat(join(candidate, "2025", "f1040.pdf"));
      return candidate;
    } catch {
      // Try the next possible workspace root.
    }
  }

  throw new Error("Could not locate the blank PDF form templates.");
}
