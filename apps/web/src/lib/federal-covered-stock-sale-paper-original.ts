import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import Decimal from "decimal.js";
import { normalizedCopyName, readRecipientCopy, type RecipientCopyCell } from "./federal-recipient-copy";
import type { readCoveredStockSale } from "./guided-covered-stock-sale";
import { getCachedWorkspaceDocumentFile } from "./workspace-document-file-cache";
import { isGuidedSyntheticDocument } from "./workspace-status-copy";

export type CoveredStockSaleOriginalExpectation = {
  taxYear: 2026;
  recipientName: string;
  recipientNameWithMiddle?: string;
  recipientSsn: string;
  stockSale: ReturnType<typeof readCoveredStockSale>;
};

type Rect = RecipientCopyCell["rect"];
// Archived 2026 Form 1099-B, PDF page 4, recipient Copy B.
const regions = {
  corrected: [244.8, 757.5, 254.8, 767.5],
  broker: [52.4, 720, 294.45, 746],
  brokerStreet: [52.4, 695.999, 208.05, 710],
  brokerUnit: [209.8, 695.999, 294.45, 710],
  brokerCity: [52.4, 671.998, 208.05, 685.999],
  brokerPhone: [209.8, 671.998, 294.45, 685.999],
  brokerState: [52.4, 648, 172.05, 662.001],
  brokerCountry: [173.8, 648, 208.05, 662.001],
  brokerZip: [209.8, 648, 294.45, 662.001],
  brokerTin: [52.4, 623.999, 172.05, 638],
  recipientTin: [173.8, 623.999, 294.45, 638],
  recipient: [52.4, 587.999, 294.45, 613.999],
  recipientStreet: [52.4, 563.998, 244.05, 577.999],
  recipientUnit: [245.8, 563.998, 294.45, 577.999],
  recipientCity: [52.4, 540, 294.45, 554.001],
  recipientState: [52.4, 515.999, 172.05, 530],
  recipientCountry: [173.8, 515.999, 208.05, 530],
  recipientZip: [209.8, 515.999, 294.45, 530],
  account: [52.4, 491.998, 294.45, 505.999],
  cusip: [52.4, 468, 222.45, 482.001],
  fatca: [275.599, 470, 283.599, 478],
  form8949Code: [296.2, 708.001, 423.8, 746],
  description: [296.2, 684, 576, 698.001],
  acquired: [296.2, 659.999, 395, 674],
  sold: [397, 659.999, 495.8, 674],
  proceeds: [309.6, 636.001, 395, 648],
  basis: [410.4, 636.001, 495.8, 648],
  marketDiscount: [309.6, 612, 395, 623.999],
  washSale: [410.4, 612, 495.8, 623.999],
  short: [381.6, 602.001, 389.6, 610.001],
  long: [381.6, 590.002, 389.6, 598.002],
  ordinary: [381.6, 578, 389.6, 586],
  collectibles: [482.4, 590.002, 490.4, 598.002],
  qof: [482.4, 578, 490.4, 586],
  federalWithheld: [309.6, 552.002, 395, 564.001],
  noncovered: [477.199, 554.002, 485.199, 562.002],
  gross: [381.6, 530.001, 389.6, 538.001],
  net: [381.6, 518.002, 389.6, 526.002],
  lossDisallowed: [477.199, 518.002, 485.199, 526.002],
  realizedContracts: [309.6, 486, 395, 497.999],
  priorContracts: [410.4, 486, 495.8, 497.999],
  currentContracts: [309.6, 456.001, 395, 468],
  aggregateContracts: [410.4, 456.001, 495.8, 468],
  basisReported: [376.399, 434, 384.399, 442],
  barter: [410.4, 432, 495.8, 443.999],
  state1: [52.4, 444.002, 128.6, 456.001],
  state2: [52.4, 432, 128.6, 443.999],
  stateId1: [130.6, 444.002, 207.8, 456.001],
  stateId2: [130.6, 432, 207.8, 443.999],
  stateWithholding1: [223.2, 444.002, 294.2, 456.001],
  stateWithholding2: [223.2, 432, 294.2, 443.999],
} as const satisfies Record<string, Rect>;
type Field = keyof typeof regions;
const cells = (Object.keys(regions) as Field[]).map(field => ({ field, rect: regions[field] }));
const blank: Field[] = ["corrected", "fatca", "short", "ordinary", "collectibles", "qof", "noncovered", "net", "lossDisallowed",
  "realizedContracts", "priorContracts", "currentContracts", "aggregateContracts", "barter", "state1", "state2", "stateId1", "stateId2"];
const requiredMarks: Field[] = ["long", "gross", "basisReported"];
const countries: Field[] = ["brokerCountry", "recipientCountry"];
const fullTin = /^(?:\d{9}|\d{3}-\d{2}-\d{4})$/u;
const truncatedTin = /^(?:[Xx*]{5}\d{4}|[Xx*]{3}-[Xx*]{2}-\d{4})$/u;
const brokerTin = /^\d{2}-?\d{7}$/u;
const money = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/u;

function hold(reason: string): never {
  throw new Error("Review the original Form 1099-B. " + reason);
}

function normalizedDate(value: string) {
  const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/u.exec(value);
  const date = slash ? `${slash[3]}-${slash[1].padStart(2, "0")}-${slash[2].padStart(2, "0")}` : value;
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(date)) return null;
  const parsed = new Date(date);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : null;
}

export async function inspectFederalCoveredStockSaleOriginal(file: File, expected: CoveredStockSaleOriginalExpectation) {
  const positions = await readRecipientCopy(file, {
    form: "1099-B", printedOnly: true, cells,
    templateOperations: 1781, templateTextItems: 125,
    drawingSha256: "80a797463590eed7340f1ae3accb3c282292583266f2926c9cd4a99a702a7c51",
  });
  const printed = new Map<Field, string>();
  for (const [index, { field }] of cells.entries()) {
    if (positions[index].length > 1) hold("A printed field contains more than one value.");
    printed.set(field, positions[index][0] ?? "");
  }
  const one = (field: Field) => printed.get(field) ?? "";
  const { stockSale } = expected;
  const issuerTin = one("brokerTin").replace("-", "");
  const ssn = expected.recipientSsn.replaceAll("-", "");
  const sourceTin = one("recipientTin");
  const sourceName = normalizedCopyName(one("recipient")).replace(/\b(\p{L})\.(?=\s)/gu, "$1");
  const nameMatches = [expected.recipientName, expected.recipientNameWithMiddle].some(name =>
    name && sourceName === normalizedCopyName(name).replace(/\b(\p{L})\.(?=\s)/gu, "$1"));
  if (expected.taxYear !== 2026 || stockSale.taxYear !== 2026 || stockSale.accountHolder !== "primary" ||
      !stockSale.broker.trim() || normalizedCopyName(one("broker")) !== normalizedCopyName(stockSale.broker) ||
      !brokerTin.test(one("brokerTin")) || !brokerTin.test(stockSale.payerTin) || issuerTin === "000000000" ||
      issuerTin !== stockSale.payerTin.replace("-", "") || !nameMatches ||
      !fullTin.test(expected.recipientSsn) || ssn === "000000000" || stockSale.recipientLastFour !== ssn.slice(-4) ||
      !((fullTin.test(sourceTin) && sourceTin.replaceAll("-", "") === ssn) ||
        (truncatedTin.test(sourceTin) && sourceTin.slice(-4) === stockSale.recipientLastFour)) ||
      !one("account") || one("account") !== stockSale.accountReference) {
    hold("Match the printed year, broker, recipient and account.");
  }
  const acquired = normalizedDate(one("acquired"));
  const sold = normalizedDate(one("sold"));
  if (!stockSale.description.trim() || normalizedCopyName(one("description")) !== normalizedCopyName(stockSale.description) ||
      acquired !== stockSale.acquired || sold !== stockSale.sold || !sold?.startsWith("2026-")) {
    hold("Match the one printed property and acquisition and sale dates.");
  }
  if (stockSale.basisReportedToIRS !== true || stockSale.holdingPeriod !== "long" || stockSale.ordinaryBoxChecked !== false ||
      stockSale.qofBoxChecked !== false || stockSale.adjustmentsRequired !== false || one("form8949Code") !== "D" ||
      requiredMarks.some(field => one(field) !== "X") || blank.some(field => one(field) !== "") ||
      !countries.every(field => /^(?:|US|USA|United States(?: of America)?)$/iu.test(one(field)))) {
    hold("Check the reported basis, long-term classification and other printed boxes.");
  }
  const matchesAmount = (field: Field, amount: string, optional = false) => {
    const value = one(field) || (optional ? "0" : "");
    return money.test(value) && money.test(amount) && new Decimal(value.replaceAll(",", "")).eq(new Decimal(amount.replaceAll(",", "")));
  };
  const zero = (amount: string) => money.test(amount) && new Decimal(amount.replaceAll(",", "")).isZero();
  if (!matchesAmount("proceeds", stockSale.proceeds) || !matchesAmount("basis", stockSale.costBasis) ||
      ![stockSale.marketDiscount, stockSale.washSaleDisallowed, stockSale.federalWithheld, stockSale.stateWithheld].every(zero) ||
      !matchesAmount("marketDiscount", stockSale.marketDiscount, true) || !matchesAmount("washSale", stockSale.washSaleDisallowed, true) ||
      !matchesAmount("federalWithheld", stockSale.federalWithheld, true) || !matchesAmount("stateWithholding1", stockSale.stateWithheld, true) ||
      !matchesAmount("stateWithholding2", stockSale.stateWithheld, true)) {
    hold("Match the exact proceeds, basis and adjustments or withholding boxes.");
  }
}

export function coveredStockSaleOriginalDocuments(workspace: ReturnWorkspaceRecord, taxYear: 2026 | null = 2026) {
  return workspace.documents.filter(doc => !isGuidedSyntheticDocument(doc) && !doc.matchedFixtureId &&
    (doc.taxYear ?? null) === taxYear && (doc.kind === "1099-b" || doc.kind === "unknown"));
}

export async function readCoveredStockSaleOriginal(cache: string | null, id: string,
  expected: CoveredStockSaleOriginalExpectation, confirmedHash?: string) {
  const file = cache && await getCachedWorkspaceDocumentFile(cache, id);
  if (!file) hold("Restore the original in this browser.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const digest = bytesToHex(sha256(bytes));
  if (confirmedHash !== undefined && digest !== confirmedHash) hold("The confirmed original has changed.");
  await inspectFederalCoveredStockSaleOriginal(file, expected);
  return { attachment: { documentId: id, sha256: digest }, bytes };
}
