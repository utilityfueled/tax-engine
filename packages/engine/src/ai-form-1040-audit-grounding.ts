import Decimal from "decimal.js";
import type { ApplicationTaxContext } from "./ai-application-bindings";

const Money = Decimal.clone({ precision: 80 });
// Explicit form references resolve only against an exact, cited, same-year audit entry.
const auditId = /^(?:audit:(\d{4}):)?(\d{4}[a-z]?|Schedule[a-z\d]+):(\d{1,3}[a-z]?)$/i;
const printedReference = /(?<![\w:/-])(?:(?:audit:\d{4}:)?(\d{4}[a-z]?|Schedule[a-z\d]+):(\d{1,3}[a-z]?)|(?:(?:Form\s+([a-z\d-]+)|Schedule\s+([a-z\d-]+))\s*,?\s+)?line\s+(\d{1,3}[a-z]?))(?![\w:/-]|\.\d)/gi;
const numericAmount = /(?<![\w.,$+\u2212-])(\(\s*)?([+\u2212-]\s*|(?:minus|negative|plus|positive)\s+)?(\$\s*|USD\s*)?([+\u2212-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)(\s+(?:(?:U\.?S\.?\s+)?dollars?|USD)\b)?(\s*\))?(?![\w/-]|\.\d)/gi;
const connectsAmountBefore = /^\s*(?:(?:on|from|at|in)\s+|\(\s*)$/i;
const connectsAmountAfter = /^\s*\)?(?:\s*(?:as|is|equals|shows?|says?|lists?|reports?|[:,=])\s*|\s+)$/i;
const arithmeticJoin = /^\s*(?:[+\u2212*/-]|plus|minus|less|times|divided by|multiplied by)\s*$/i;
const compoundValue = /\b(?:sum|difference|average|ratio|product)\s+(?:of|between)\s*$/i;
const unstatedRelation = /^\s*(?:%|(?:percent|per|each|more|less|higher|lower|greater|smaller)\b)/i;

function readAmount(match: RegExpMatchArray) {
  const [, open, prefix, , digits, , close] = match;
  const accounting = Boolean(open && close);
  const embeddedSign = /^[+\u2212-]/.test(digits);
  if ((prefix && embeddedSign) || (accounting && (prefix || embeddedSign))) {
    throw new Error("Invalid Form 1040 audit amount sign.");
  }
  const sign = accounting || /^(?:[-\u2212]|minus|negative)/i.test(prefix ?? "") ? "-" : "";
  return new Money(sign + digits.replaceAll(",", "").replace("\u2212", "-"));
}

export function hasPrintedForm1040AuditReference(text: string): boolean {
  return text.search(printedReference) !== -1;
}

/** Bounded printed audit references, with numbers checked against the line they describe. */
export function validateForm1040AuditProse(text: string, tax: ApplicationTaxContext, sourceIds: readonly string[]): boolean {
  const matches = [...text.matchAll(printedReference)];
  if (!matches.length) return false;
  const cited = tax.auditEntries.flatMap(entry => {
    const id = auditId.exec(entry.id);
    return id && sourceIds.includes(entry.id) && (!id[1] || Number(id[1]) === tax.taxYear)
      ? [{ entry, form: id[2].toLowerCase(), line: id[3].toLowerCase() }] : [];
  });
  const references = matches.map(match => {
    const [reference, inlineForm, inlineLine, form, schedule, printedLine] = match;
    const formId = (inlineForm ?? form ?? (schedule ? "Schedule" + schedule : "1040")).toLowerCase();
    const matches = cited.filter(item => item.form === formId && item.line === (inlineLine ?? printedLine).toLowerCase()
      && (!inlineLine || item.entry.id === reference));
    if (matches.length !== 1) throw new Error("Unverified Form 1040 audit line citation.");
    return { entry: matches[0].entry, start: match.index, end: match.index + reference.length };
  });
  const compoundReferences = new Set<(typeof references)[number]>();
  for (let index = 1; index < references.length; index += 1) {
    const left = references[index - 1];
    const right = references[index];
    const join = text.slice(left.end, right.start);
    if (left.entry.id !== right.entry.id && /^\s*\(\s*$/.test(join)) {
      throw new Error("Conflicting Form 1040 audit lines.");
    }
    if (arithmeticJoin.test(join) || (/^\s+(?:and|to)\s+$/i.test(join) && compoundValue.test(text.slice(0, left.start)))) {
      compoundReferences.add(left);
      compoundReferences.add(right);
    }
  }
  const unmasked = text.replace(printedReference, reference => " ".repeat(reference.length));
  const referencesDescending = [...references].reverse();
  for (const amount of unmasked.matchAll(numericAmount)) {
    const [raw, open, sign, currency, digits, suffix] = amount;
    const end = amount.index + raw.length;
    const left = referencesDescending.find(ref => ref.end <= amount.index);
    const right = references.find(ref => ref.start >= end);
    const after = left && connectsAmountAfter.test(text.slice(left.end, amount.index)) ? left : undefined;
    const before = right && connectsAmountBefore.test(text.slice(end, right.start)) ? right : undefined;
    const reference = after ?? before;
    // A labeled year remains a year unless it is stated as the value of a line.
    if (!reference && !open && !sign && !currency && !suffix && digits === String(tax.taxYear)
      && (/\b(?:tax\s+)?year\s+$/i.test(text.slice(0, amount.index))
        || /^\s+(?:tax\s+year|audit)\b/i.test(text.slice(end)))) continue;
    if (!reference || compoundReferences.has(reference) || unstatedRelation.test(text.slice(end))
      || (after && before && after.entry.id !== before.entry.id) || !readAmount(amount).eq(reference.entry.value)) {
      throw new Error("Unverified amount for the cited Form 1040 audit line.");
    }
  }
  // Additional unparsed digits, including unfamiliar monetary notation, remain held.
  if (/\d|\$|\b(?:dollars?|USD)\b/i.test(unmasked.replace(numericAmount, ""))) throw new Error("Unverified numeric audit claim.");
  return true;
}
