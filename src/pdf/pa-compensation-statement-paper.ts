/** Private PA-40 Line 1a compensation statement. Spec: spec/state/pa-ordinary-w2-private-paper.yaml. */
import type Decimal from "decimal.js";
import { PDFDocument, StandardFonts } from "pdf-lib";

export interface PACompensationStatementRow {
  payor: string;
  ein: string;
  /** W-2 Box 16 PA compensation (cents), or the Box 1 wages of an out-of-state W-2. */
  amount: Decimal;
  withheld: Decimal;
  state: string;
  includedOnLine1a: Decimal;
  /** Why an amount is not PA compensation (PA-40 IN 2025 page 10 item 10). */
  excludedReason?: string;
}

const money = (value: Decimal) => value.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/gu, ",");
const whole = (value: Decimal) => value.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/gu, ",");
const ein = (value: string) => `${value.slice(0, 2)}-${value.slice(2)}`;
const ssn = (value: string) => `${value.slice(0, 3)}-${value.slice(3, 5)}-${value.slice(5)}`;

/**
 * PA-40 IN 2025 page 10: "Taxpayers with multiple W-2s and multiple types of compensation should submit
 * a statement that lists the amounts and payors of the compensation along with the total amount reported
 * on Line 1a." One letter page of plain printed text.
 */
export async function preparePACompensationStatement(args: {
  name: string; ssn: string; rows: PACompensationStatementRow[]; total: Decimal; line1a: Decimal;
}) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let y = 740;
  const line = (value: string, options: { size?: number; strong?: boolean; x?: number } = {}) => {
    const size = options.size ?? 10;
    const used = options.strong ? bold : font;
    const words = value.split(" ");
    let current = "";
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (used.widthOfTextAtSize(next, size) > 612 - 72 - (options.x ?? 54)) {
        page.drawText(current, { x: options.x ?? 54, y, size, font: used });
        y -= size + 4;
        current = word;
      } else current = next;
    }
    if (current) page.drawText(current, { x: options.x ?? 54, y, size, font: used });
    y -= size + 6;
    if (y < 72) throw new Error("The compensation statement does not fit on one page.");
  };
  line("2025 PA-40 STATEMENT: LINE 1a GROSS COMPENSATION", { size: 12, strong: true });
  line(`NAME: ${args.name}    SSN: ${ssn(args.ssn)}`);
  line("Forms W-2 and payors of compensation, with the total amount reported on PA-40 Line 1a.");
  y -= 6;
  args.rows.forEach((row, index) => {
    line(`W-2 ${index + 1}: ${row.payor}    EIN ${ein(row.ein)}    STATE ${row.state}`, { strong: true });
    line(row.state === "PA"
      ? `PA compensation (Box 16): $${money(row.amount)}    PA tax withheld (Box 17): $${money(row.withheld)}`
      : `Wages (Box 1): $${money(row.amount)}    PA tax withheld: $${money(row.withheld)}`, { x: 72 });
    line(`Included on Line 1a: $${money(row.includedOnLine1a)}`, { x: 72 });
    if (row.excludedReason) line(row.excludedReason, { x: 72 });
    y -= 4;
  });
  y -= 6;
  line(`TOTAL PA COMPENSATION: $${money(args.total)}`, { strong: true });
  line(`REPORTED ON PA-40 LINE 1a (WHOLE DOLLARS): ${whole(args.line1a)}`, { strong: true });
  return doc;
}
