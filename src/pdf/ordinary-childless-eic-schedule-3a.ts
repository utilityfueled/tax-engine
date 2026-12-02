import { bytesToHex } from "@noble/hashes/utils.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { PDFDocument, StandardFonts } from "pdf-lib";
import type { calculateDraftSchedule3A } from "@/engine/schedules/schedule-3-a-draft.js";

type Calculation = ReturnType<typeof calculateDraftSchedule3A>;

/** The IRS draft has no form widgets. Coordinates correspond to the printed amount boxes on page 2. */
export async function renderOrdinaryChildlessEicSchedule3A(template: Uint8Array | undefined, name: string, ssn: string, calculated: Calculation) {
  if (!template || bytesToHex(sha256(template)) !== "787e1ae1eaa3e23a184074d0f437f6b2a8fe3f01290f366201f14eeecc82b8db") {
    throw new Error("The official annual Schedule 3-A draft is required.");
  }
  if (calculated.status !== "eligible" && calculated.status !== "no-benefit") throw new Error("Review the 2026 federal public benefit election.");
  const doc = await PDFDocument.load(template);
  const page = doc.getPage(1);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  function write(text: string, x: number, y: number) { page.drawText(text, {font, size: 9, x, y}); }
  write(name,38,687); write(ssn,451,687);
  const cells = { "1a":[412,609],"1b":[412,579],"2":[506,549],"3":[412,519],"4":[412,489],"5":[506,471],"6":[506,405],"8":[506,273] };
  for (const [line,[x,y]] of Object.entries(cells)) {
    const amount = calculated.lines.find(item=>item.line===line)?.value;
    if (amount !== undefined) write(amount.toFixed(),x,y);
  }
  if (calculated.status === "eligible") { write("X",67,441); write("X",67,375); write("X",67,309); }
  else write("X",67,417);
  doc.removePage(0); // The schedule page retains its IRS draft legend.
  return doc.save();
}
