/** Spec: state/pa-local-eit-final-return.yaml#review-pdf, #review-pdf-continuation. One identified review per municipality return, continued onto further pages when the worksheet rows do not fit.
 * Not the collector's form and not for filing; the official CLGS-32-1 is a flat (non-fillable) document.
 */
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { calculatePALocalEITFinalReturns, type PALocalEITFinalReturn, type PALocalEITFinalReturnsResult } from '@/engine/state/pa-local-eit-final-return.js';
import type { TaxYearInput } from '@/models/inputs.js';
import { assertPdfExportAllowed, markReviewPdf } from './export-policy.js';
import { redactReviewIdentifiers } from './redact-review-identifiers.js';

export const PA_LOCAL_EIT_FINAL_RETURN_REVIEW_FILENAME = 'pa-local-eit-final-return-review.pdf';

const labels: Array<[`line${number}` & keyof PALocalEITFinalReturn, string]> = [
  ['line1', '1. Gross compensation as reported on W-2(s) (PA Box 16)'],
  ['line2', '2. Unreimbursed employee business expenses'],
  ['line3', '3. Other taxable earned income'],
  ['line4', '4. Total taxable earned income (1 - 2 + 3)'],
  ['line5', '5. Net profits'],
  ['line6', '6. Net loss'],
  ['line7', '7. Total taxable net profit'],
  ['line8', '8. Total taxable earned income and net profit (4 + 7)'],
  ['line9', '9. Tax liability (line 8 x resident rate)'],
  ['line10', '10. Earned income tax withheld (worksheet)'],
  ['line11', '11. Quarterly estimated payments / prior-year credit'],
  ['line12', '12. Out-of-state or Philadelphia credits'],
  ['line13', '13. Total payments and credits (10 + 11 + 12)'],
  ['line14', '14. Refund'],
  ['line15', '15. Credit to next year'],
  ['line16', '16. Tax due'],
  ['line17', '17. Penalty'],
  ['line18', '18. Interest'],
  ['line19', '19. Total amount due'],
];

const brand = Symbol('actual prepared PA local EIT review');
/** Opaque: prepared from the unredacted originals; the redacted render input must match them exactly. */
export interface PreparedPALocalEITFinalReturnReview { readonly [brand]: true }
const prepared = new WeakMap<PreparedPALocalEITFinalReturnReview, { redactedDigest: string; result: PALocalEITFinalReturnsResult }>();
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** Calculates from the actual originals (with identifiers) before the packet is redacted for rendering. */
export function preparePALocalEITFinalReturnReview(original: TaxYearInput): PreparedPALocalEITFinalReturnReview {
  const result = calculatePALocalEITFinalReturns(original, original.paLocalEITSources);
  const token = Object.freeze({}) as PreparedPALocalEITFinalReturnReview;
  prepared.set(token, { redactedDigest: digest(redactReviewIdentifiers(original)), result });
  return token;
}

/** Calculates from the current originals, or replays a prepared review whose redacted originals match; the caller never supplies amounts. */
export async function fillPALocalEITFinalReturnReview(input: TaxYearInput, outputDir: string, review?: PreparedPALocalEITFinalReturnReview): Promise<string> {
  let result: PALocalEITFinalReturnsResult;
  if (review === undefined) result = calculatePALocalEITFinalReturns(input, input.paLocalEITSources);
  else {
    const context = prepared.get(review);
    if (!context) throw new Error('PA local EIT review: the prepared review context is invalid');
    if (context.redactedDigest !== digest(input) && context.redactedDigest !== digest(redactReviewIdentifiers(input))) throw new Error('PA local EIT review: the render input differs from the prepared actual originals');
    result = context.result;
  }
  assertPdfExportAllowed(input.taxpayer.taxYear, result.taxYear);
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const person = input.taxpayer.primary;
  // Spec #review-pdf-continuation: rows never go below the footer band (markReviewPdf draws it at y 3-18 on every page);
  // a return that does not fit continues on further pages, each with a "continued" heading.
  const bottom = 40;
  // Spec #review-pdf-wrap (finding P-1): every line wraps inside the 36-point right margin; a word wider than the line
  // (a long hyphenated name) breaks by characters.
  const right = 612 - 36;
  const wrap = (value: string, size: number, font: PDFFont, x: number): string[] => {
    const width = right - x, fits = (text: string) => font.widthOfTextAtSize(text, size) <= width, lines: string[] = [];
    let line = '';
    for (const word of value.split(/(?<= )/u)) {
      if (fits(line + word.trimEnd())) { line += word; continue; }
      if (line.trim()) lines.push(line.trimEnd());
      let rest = word;
      while (!fits(rest.trimEnd())) {
        let cut = rest.length - 1;
        while (cut > 1 && !fits(rest.slice(0, cut))) cut -= 1;
        lines.push(rest.slice(0, cut)); rest = rest.slice(cut);
      }
      line = rest;
    }
    if (line.trim() || !lines.length) lines.push(line.trimEnd());
    return lines;
  };
  for (const r of result.returns) {
    let page = doc.addPage([612, 792]), y = 750, continuation = 0;
    const write = (value: string, size = 10, font = regular, x = 48) => {
      for (const line of wrap(value, size, font, x)) { page.drawText(line, { x, y, size, font, color: rgb(0, 0, 0) }); y -= size + 5; }
    };
    const height = (value: string, size = 10, font = regular, x = 48) => wrap(value, size, font, x).length * (size + 5);
    const room = (height: number, heading: string) => {
      if (y - height >= bottom) return;
      continuation += 1;
      page = doc.addPage([612, 792]); y = 750;
      write(`${result.taxYear} PA local EIT review - ${r.municipality} (PSD ${r.psdCode}) continued, page ${continuation + 1}`, 12, bold);
      write(`${heading} (continued)`, 11, bold);
    };
    write(`${result.taxYear} Pennsylvania Local Earned Income Tax Return - review copy`, 14, bold);
    write('Line structure of DCED CLGS-32-1 (04/2024). File the collector\'s own form; this page is not that form.', 9);
    y -= 4;
    write(`Taxpayer: ${person.firstName} ${person.lastName}`.toUpperCase(), 11, bold);
    // Spec #married-columns: CLGS-32-1 taxpayer and spouse columns, never combined.
    const spouse = r.spouse, spousePerson = input.taxpayer.spouse;
    if (spouse && spousePerson) write(`Spouse: ${spousePerson.firstName} ${spousePerson.lastName}   (separate column; combining income is not permitted)`.toUpperCase(), 11, bold);
    write(`Resident PSD code: ${r.psdCode}   Municipality: ${r.municipality}   School district: ${r.schoolDistrict}`);
    write(`County: ${r.county}   Tax collection district: ${r.taxCollectionDistrict}`);
    write(`Collector: ${r.collector ?? 'NOT NAMED IN THE REGISTER - CONFIRM WITH THE TAX COLLECTION DISTRICT'}`);
    write(`Dates living at this address: ${r.from} to ${r.through}   Months: ${r.months}   Resident rate: ${r.residentRate.times(100).toString()}%`);
    y -= 6;
    // Amounts are right-aligned to their column edge so a long amount never runs past the margin.
    const atRight = (text: string, edge: number, size: number) => page.drawText(text, { x: edge - bold.widthOfTextAtSize(text, size), y, size, font: bold });
    const [first, second] = spouse ? [490, right] : [right, right];
    if (spouse) { atRight('Taxpayer', first, 9); atRight('Spouse', second, 9); y -= 13; }
    for (const [key, label] of labels) {
      page.drawText(label, { x: 48, y, size: 10, font: regular });
      atRight(r[key].toFixed(0), first, 10);
      if (spouse) atRight(spouse[key].toFixed(0), second, 10);
      y -= 15;
    }
    y -= 6;
    const worksheet = 'Line 10 worksheet and W-2 local rows (Boxes 18-20)';
    room(16 + 28, worksheet);
    write(worksheet, 11, bold);
    const rows = [...r.w2Rows.map(row => ({ row, owner: '' })), ...(spouse?.w2Rows ?? []).map(row => ({ row, owner: 'Spouse ' }))];
    for (const { row, owner } of rows) {
      // A row and its worksheet line stay together.
      const head = `${owner}W-2 ${row.w2Index + 1} row ${row.printedRow}: ${row.classification}${row.workPsdCode ? ` work PSD ${row.workPsdCode}` : ''}  wages ${row.localWages.toFixed(2)}  withheld ${row.withheld.toFixed(2)}`;
      const detail = row.classification === 'act32_eit' ? `   prorated wages ${row.proratedWages.toFixed(2)}  prorated withheld ${row.proratedWithheld.toFixed(2)}  disallowed ${row.disallowed.toFixed(2)}  allowed ${row.allowed.toFixed(2)}` : '';
      room(height(head, 9) + (detail ? height(detail, 9) : 0), worksheet);
      write(head, 9);
      if (detail) write(detail, 9);
    }
  }
  doc.setTitle('Pennsylvania local earned income tax review'); doc.setAuthor('Tax Engine'); doc.setCreator('Tax Engine'); doc.setProducer('Tax Engine');
  await markReviewPdf(doc);
  await mkdir(outputDir, { recursive: true });
  const path = join(outputDir, PA_LOCAL_EIT_FINAL_RETURN_REVIEW_FILENAME);
  await writeFile(path, await doc.save());
  return path;
}
