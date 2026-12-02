/**
 * Private PA-40 statement of reciprocal-state residence for a refund of PA tax withheld.
 * Spec: spec/state/pa-oh-reciprocal-pairs.yaml paper-2b-residency-statement.
 *
 * PA-40 IN 2025 page 11, "Resident of a Reciprocal State Filing for a Refund": "You must submit a legible photocopy of your
 * Form W-2, a copy of the resident income tax return that you filed with your resident state (without the supporting forms
 * and schedules), and a statement explaining that you are a resident of a reciprocal state." One letter page of plain
 * printed text, built only from confirmed facts.
 */
import type Decimal from "decimal.js";
import { PDFDocument, StandardFonts } from "pdf-lib";

export const reciprocalResidencyStatementFullYearOnly
  = "The reciprocal residency statement prints only for a taxpayer domiciled in the reciprocal state for all of 2025.";

const money = (value: Decimal) => value.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/gu, ",");
const whole = (value: Decimal) => value.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/gu, ",");
const ssn = (value: string) => `${value.slice(0, 3)}-${value.slice(3, 5)}-${value.slice(5)}`;
const ein = (value: string) => `${value.slice(0, 2)}-${value.slice(2)}`;

export async function prepareReciprocalResidencyStatement(args: {
  /** Printed as on the PA-40: LAST, FIRST [SUFFIX], upper case. */
  name: string;
  /** Nine digits. */
  ssn: string;
  /** Printed mailing address lines, upper case. */
  address: string;
  /** The reciprocal state's name, for example "Ohio". */
  homeStateName: string;
  homeState: string;
  domicilePeriods: ReadonlyArray<{ from: string; through: string; state: string }>;
  employer: { name: string; ein: string };
  /** W-2 Box 17 PA tax withheld, in cents, and its whole-dollar PA-40 Line 13. */
  paWithheld: Decimal;
  line13: Decimal;
}) {
  const [period] = args.domicilePeriods;
  if (args.domicilePeriods.length !== 1 || !period || period.state !== args.homeState || period.from !== "2025-01-01" || period.through !== "2025-12-31") {
    throw new Error(reciprocalResidencyStatementFullYearOnly);
  }
  if (!/^\d{9}$/u.test(args.ssn) || !/^\d{9}$/u.test(args.employer.ein)) throw new Error("The reciprocal residency statement needs the confirmed SSN and employer EIN.");
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let y = 740;
  const line = (value: string, options: { size?: number; strong?: boolean } = {}) => {
    const size = options.size ?? 10, used = options.strong ? bold : font;
    let current = "";
    for (const word of value.split(" ")) {
      const next = current ? `${current} ${word}` : word;
      if (used.widthOfTextAtSize(next, size) > 612 - 72 - 54) {
        page.drawText(current, { x: 54, y, size, font: used });
        y -= size + 4;
        current = word;
      } else current = next;
    }
    if (current) page.drawText(current, { x: 54, y, size, font: used });
    y -= size + 6;
    if (y < 72) throw new Error("The reciprocal residency statement does not fit on one page.");
  };
  line("2025 PA-40 STATEMENT: RESIDENT OF A RECIPROCAL STATE FILING FOR A REFUND", { size: 12, strong: true });
  line(`NAME: ${args.name}    SSN: ${ssn(args.ssn)}    TAX YEAR: 2025`);
  line(`ADDRESS: ${args.address}`);
  y -= 6;
  line(`I was a resident of ${args.homeStateName}, a reciprocal state, for all of 2025 (01/01/2025 through 12/31/2025). I was not a resident of Pennsylvania at any time in 2025.`);
  line(`My compensation for work in Pennsylvania is not taxable to Pennsylvania under the reciprocal agreement between Pennsylvania and ${args.homeStateName}, and I request a refund of the Pennsylvania income tax my employer withheld.`);
  y -= 6;
  line(`EMPLOYER: ${args.employer.name}    EIN ${ein(args.employer.ein)}`, { strong: true });
  line(`PA-40 Line 1a: $0    PA income tax withheld (W-2 Box 17): $${money(args.paWithheld)}    PA-40 Line 13: $${whole(args.line13)}`);
  y -= 6;
  line("Attached: a legible photocopy of Form W-2. The taxpayer attaches a copy of the resident income tax return filed with the resident state, without its supporting forms and schedules.");
  line("Source: PA-40 IN 2025 page 11, Resident of a Reciprocal State Filing for a Refund.");
  return doc;
}
