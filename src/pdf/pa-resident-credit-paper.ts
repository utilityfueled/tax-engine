/** 2025 Pennsylvania resident-credit filing attachments. Spec: spec/state/pa-ordinary-resident-credit-private-paper.yaml. */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRawStream, PDFString, type PDFWidgetAnnotation } from "pdf-lib";
import type { PAResidentCreditStateResult } from "@/engine/state/pa-resident-credit-sources.js";
import type { TaxYearInput } from "@/models/inputs.js";
import { d } from "@/utils/decimal.js";
import { flattenForm } from "./flatten-form.js";
import { PA_SCHEDULE_GL_FIELDS as F } from "./mappings/2025/pa-schedule-gl-fields.js";
import { officialPaperTextWriter } from "./official-paper-text.js";

// Decoded page streams of the 2025-01 official Delaware PIT-NON paper interactive revision.
// Changing a field value does not alter these streams. Review overlays and flattened redesigns hold.
const delawarePageStreams = [
  "7967c49810f232f02b99459a7efb26cd6d3fd66900f8f12c823324191916837a",
  "f9e2be5665a0afee504d84ce24f4c29a3669ff93897adb548a7cad033bb58565",
  "4fab628370db18e0d2cd4d5ff605a913d5361846c914bfd71cbdda0e0073d2ff",
  "cf2b61b59ae2db410c6ff6d7a98fb5ce1542c4a76578f95816485457b8a0e8a6",
];
const delawareWidgetLayout = "bb6986002c52327409072e46b96ca11351293dd1e33c2db717e6c03d871b1444";
const otherIncomeLines = ["02", "03", "04", "05", "06", "07a", "07b", "08", "09", "10", "11", "12", "13", "14",
  "16", "18", "19", "20", "22", "23", "24", "25", "26", "26b", "27", "29"];
const useFiledDelaware = "Provide the complete actual filed 2025 Delaware PIT-NON in the official fillable PDF format.";
const printableMismatch = "Use the actual filed Delaware PDF with its confirmed values visible when printed.";
const mismatch = "The filed Delaware return must match the confirmed taxpayer, Delaware wages, tax and W-2 withholding.";
const normalizedName = (value: string) => value.trim().normalize("NFKC").replace(/\s+/gu, " ").toUpperCase();

interface FiledDelawareExpectation {
  taxpayer: { firstName: string; middleInitial: string; lastName: string; ssn: string };
  compensation: string;
  preCreditTax: string;
  taxAfterCredits: string;
  withholding: string;
  filedOn: string;
  nonpaymentCredits: readonly { originalLine: string; amount: string }[];
}

function widgetAppearance(widget: PDFWidgetAnnotation, printedWidgets: ReadonlySet<PDFDict>, allowOfficialBlank = false) {
  const { x, y, width, height } = widget.getRectangle();
  if (!printedWidgets.has(widget.dict) || (!allowOfficialBlank
    && (!widget.hasFlag(4) || widget.hasFlag(1) || widget.hasFlag(2)
      || !(width > 0 && height > 0 && x >= 0 && y >= 0 && x + width <= 612 && y + height <= 792)))) {
    throw new Error(printableMismatch);
  }
  return widget.getAppearances()?.normal;
}

function matchedAppearanceBox(stream: PDFRawStream, widget: PDFWidgetAnnotation) {
  const bounds = stream.dict.lookup(PDFName.of("BBox"));
  const matrix = stream.dict.lookup(PDFName.of("Matrix"));
  if (stream.dict.lookup(PDFName.of("Subtype")) !== PDFName.of("Form") || !(bounds instanceof PDFArray)
    || bounds.size() !== 4 || (matrix && (!(matrix instanceof PDFArray) || matrix.size() !== 6
      || [1, 0, 0, 1, 0, 0].some((value, index) => matrix.lookup(index, PDFNumber).asNumber() !== value)))) return false;
  const rectangle = bounds.asRectangle();
  const widgetSize = widget.getRectangle();
  return rectangle.x === 0 && rectangle.y === 0 && rectangle.width > 0 && rectangle.height > 0
    && Math.abs(rectangle.width - widgetSize.width) < 0.1 && Math.abs(rectangle.height - widgetSize.height) < 0.1;
}

const numeral = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,6})?$/u;
const digits = (value: string) => value.replaceAll(",", "");
const sameNumber = (logical: string, printed: string) =>
  logical === printed || (numeral.test(logical) && numeral.test(printed) && d(digits(logical)).eq(digits(printed)));

function printedText(stream: PDFRawStream) {
  const source = new TextDecoder().decode(decodePDFRawStream(stream).decode());
  // Current appearances on the annual paper form use normal PDF text-show operations.
  // Refuse other renderings whose relationship to the confirmed field cannot be checked.
  const operands = /<([0-9A-Fa-f\s]*)>|\(((?:[^()\\]|\\.)*)\)/gu;
  const textOps = /(?:<([0-9A-Fa-f\s]*)>|\(((?:[^()\\]|\\.)*)\))\s*Tj|\[([^\]]*)\]\s*TJ/gu;
  const operations = Array.from(source.matchAll(textOps));
  if (operations.length !== Array.from(source.matchAll(/\s(?:Tj|TJ)(?=\s|$)/gu)).length
    || /(?:^|\s)(?:Do|BI|gs|Tr)(?:\s|$)/u.test(source)) throw new Error(printableMismatch);
  const decode = (hex?: string, literal?: string) => hex !== undefined
    ? PDFHexString.of(hex.replace(/\s/gu, "")).decodeText() : PDFString.of(literal ?? "").decodeText();
  return operations.map(([, hex, literal, array]) => array === undefined ? decode(hex, literal)
    : Array.from(array.matchAll(operands), ([, wordHex, wordLiteral]) => decode(wordHex, wordLiteral)).join("")).join("").trim();
}

/** Reads the already-filed attachment identified by the taxpayer; filing attestation comes from the canonical PA sources. */
export async function verifyFiledDelawarePITNON(bytes: Uint8Array | undefined, expected: FiledDelawareExpectation) {
  if (!bytes?.length || bytes.length > 10 * 1024 * 1024 || expected.filedOn < "2026-04-14") throw new Error(useFiledDelaware);
  const original = Uint8Array.from(bytes);
  try {
    const doc = await PDFDocument.load(original);
    const pages = doc.getPages();
    if (pages.length !== delawarePageStreams.length || pages.some((page, index) => {
      const stream = page.node.lookup(PDFName.of("Contents"));
      const boxes = [page.getMediaBox(), page.getCropBox(), page.getBleedBox(), page.getTrimBox(), page.getArtBox()];
      const unit = page.node.lookup(PDFName.of("UserUnit"));
      return boxes.some(({ x, y, width, height }) => x !== 0 || y !== 0 || width !== 612 || height !== 792)
        || (unit !== undefined && (!(unit instanceof PDFNumber) || unit.asNumber() !== 1))
        || page.getRotation().angle !== 0 || !(stream instanceof PDFRawStream)
        || bytesToHex(sha256(decodePDFRawStream(stream).decode())) !== delawarePageStreams[index];
    })) throw new Error(useFiledDelaware);
    const form = doc.getForm();
    const printedWidgets = new Set<PDFDict>();
    const layout = pages.map(page => {
      const annotations = page.node.Annots();
      return Array.from({ length: annotations?.size() ?? 0 }, (_, index) => {
        const annotation = annotations?.lookup(index);
        if (!(annotation instanceof PDFDict) || annotation.lookup(PDFName.of("Subtype")) !== PDFName.of("Widget")) {
          throw new Error(printableMismatch);
        }
        printedWidgets.add(annotation);
        const parent = annotation.lookup(PDFName.of("Parent"));
        const title = annotation.lookup(PDFName.of("T")) ?? (parent instanceof PDFDict ? parent.lookup(PDFName.of("T")) : undefined);
        const name = title instanceof PDFString || title instanceof PDFHexString ? title.decodeText() : "";
        return [name, annotation.lookup(PDFName.of("Rect"), PDFArray).asRectangle()];
      });
    });
    if (bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(layout)))) !== delawareWidgetLayout) throw new Error(printableMismatch);
    const read = (name: string, equivalent = (value: string, printed: string) => value === printed) => {
      const field = form.getTextField(name);
      const value = field.getText()?.trim() ?? "";
      const widgets = field.acroField.getWidgets();
      if (!widgets.length || widgets.some(widget => {
        const appearance = widgetAppearance(widget, printedWidgets, !value);
        return !(appearance instanceof PDFRawStream) || (Boolean(value) && !matchedAppearanceBox(appearance, widget))
          || !equivalent(value, printedText(appearance));
      })) throw new Error(printableMismatch);
      return value;
    };
    const markCount = (widgets: PDFWidgetAnnotation[], value: PDFName | undefined) => {
      let count = 0;
      for (const widget of widgets) {
        const normal = widgetAppearance(widget, printedWidgets);
        const selected = widget.getAppearanceState();
        if (!(normal instanceof PDFDict) || !selected) throw new Error(printableMismatch);
        if (selected === PDFName.of("Off")) continue;
        const mark = normal.lookup(selected);
        if (selected !== value || selected !== widget.getOnValue() || !(mark instanceof PDFRawStream)
          || !matchedAppearanceBox(mark, widget) || !/\s(?:f\*?|s|S|[Bb]\*?)(?=\s|$)/u.test(new TextDecoder().decode(decodePDFRawStream(mark).decode()))) {
          throw new Error(printableMismatch);
        }
        count++;
      }
      return count;
    };
    const checked = (name: string, selected: boolean) => {
      const field = form.getCheckBox(name);
      return field.isChecked() === selected && markCount(field.acroField.getWidgets(), field.acroField.getValue()) === Number(selected);
    };
    const option = (name: string, selection: string) => {
      const field = form.getRadioGroup(name);
      return field.getSelected() === selection && markCount(field.acroField.getWidgets(), field.acroField.getValue()) === 1;
    };
    const taxLine = (field: string, expectedAmount: string, blankAsZero = false) => {
      const value = read(field, sameNumber);
      return ((!value && blankAsZero) || numeral.test(value)) && d(digits(value) || "0").eq(expectedAmount);
    };
    const allLines = (names: string[], amount: string, blankAsZero = false) =>
      names.every(name => taxLine(name, amount, blankAsZero));
    const federalLines = (numbers: string[]) => numbers.flatMap(line => [`ln${line}ColA`, `ln${line}ColB`]);
    const person = expected.taxpayer;
    const compensation = d(expected.compensation).toFixed();
    const separateCredits = ["44a", "44b"].map(line => expected.nonpaymentCredits
      .filter(credit => credit.originalLine === line).reduce((total, credit) => total.plus(credit.amount), d(0)).toFixed());
    if (read("taxpayerID").replaceAll("-", "") !== person.ssn.replaceAll("-", "")
      || normalizedName(read("taxpayerFirstName")) !== normalizedName(person.firstName)
      || normalizedName(read("taxpayerMI")).replace(/\.$/u, "") !== normalizedName(person.middleInitial)
      || normalizedName(read("taxpayerLastName")) !== normalizedName(person.lastName)
      || read("taxpayerState").toUpperCase() !== "PA"
      || !option("filingStatus", "Choice1") || !checked("fullYearNonResident", true)
      || !option("ln39RadioDeduction", "standard") || !checked("amendedChkBox", false)
      || !checked("pitund", false)
      || ["fiscalStart", "fiscalEnd", "partYearStart", "partYearEnd", "ln74Detail", "ln76Detail"].some(field => read(field))
      || !allLines([...federalLines(["01", "15", "17", "21", "28"]), "ln30aColB", "ln30bColA", "ln38ColA", "ln43a", "ln43b"], compensation)
      || !allLines(federalLines(otherIncomeLines), "0", true)
      || !allLines(["ln31ColA", "ln32ColA", "ln33ColA", "ln34ColA", "ln35ColA", "ln36ColA", "ln37ColA", "ln40ColA"], "0", true)
      || !allLines(["ln39ColA", "ln41ColA"], "3250") || !taxLine("ln42ColA", d(compensation).minus(3250).toFixed())
      || !taxLine("ln43ProrationWhole", "1") || !allLines(["ln43ScheduleAmt", "ln43ColA"], expected.preCreditTax)
      || expected.nonpaymentCredits.some(credit => !["44a", "44b"].includes(credit.originalLine))
      || !taxLine("ln44aColA", separateCredits[0], true) || !taxLine("ln44bColA", separateCredits[1], true)
      || !taxLine("ln47ColA", d(expected.preCreditTax).minus(expected.taxAfterCredits).toFixed(), true)
      || !taxLine("ln48ColA", expected.taxAfterCredits)
      || !d(expected.taxAfterCredits).eq(expected.withholding)
      || !allLines(["ln49ColA", "ln54ColA"], expected.withholding)
      || !allLines(["ln45ColA", "ln46ColA", "ln50ColA", "ln51ColA", "ln52ColA", "ln53ColA", "ln55ColA", "ln56ColA",
        "ln57ColA", "ln58ColA", "ln59ColA", "ln60ColA", "ln62ColB", "ln63ColB", "ln64ColB", "ln65ColB", "ln66ColB",
        "ln67ColB", "ln68ColB", "ln69ColB", "ln70ColB", "ln71ColB", "ln72ColB", "ln73ColB"], "0", true)
      || !taxLine("ln61ColA", "0")) throw new Error(mismatch);
    return original;
  } catch (error) {
    if (error instanceof Error && [mismatch, printableMismatch].includes(error.message)) throw error;
    throw new Error(useFiledDelaware, { cause: error });
  }
}

export function oneDelawareResidentCreditClaim(input: TaxYearInput) {
  const claims = input.paOrdinaryReturnCompletionSources?.otherStateTaxes.residentCreditSources?.claims;
  const residence = input.paResidencySources?.residency;
  const [w2] = input.w2s;
  if (input.taxpayer.taxYear !== 2025 || residence?.status !== "resident" || residence.domicilePeriods.length !== 1
    || residence.domicilePeriods[0]?.state !== "PA" || residence.domicilePeriods[0]?.from !== "2025-01-01"
    || residence.domicilePeriods[0]?.through !== "2025-12-31" || input.paReciprocitySources
    || input.w2s.length !== 1 || w2?.state !== "DE" || w2.stateLocalSources?.stateRows.length !== 1
    || w2.stateLocalSources.stateRows[0]?.state !== "DE" || w2.stateLocalSources.localRows.length
    || input.form1099Int.length || input.form1099Nec.length || input.form1099R?.length || input.formSSA1099?.length
    || claims?.length !== 1 || claims[0]?.state !== "DE") return undefined;
  return claims[0];
}

const scheduleGLTemplateSha256 = "b30072eb0bacf5c2cb4cd15344f1a6b9fabc01de99820c5508381c8004c3cd68";

/** Only the populated physical MOD03-24 Schedule G-L page is placed in the filing copy. */
export async function fillPAOrdinaryResidentCreditPaper(args: {
  template: Uint8Array;
  name: string;
  ssn: string;
  employer: string;
  compensation: string;
  source: PAResidentCreditStateResult;
}) {
  if (bytesToHex(sha256(args.template)) !== scheduleGLTemplateSha256) {
    throw new Error("Use the official 2025 Pennsylvania Schedule G-L revision.");
  }
  const { source } = args;
  const doc = await PDFDocument.load(args.template);
  const form = doc.getForm();
  const write = await officialPaperTextWriter(doc);
  for (const [field, value] of [
    [F.year, "25"], [F.name, args.name], [F.ssn, args.ssn], [F.state, "Delaware"],
    [F.a, args.compensation], [F.aNet, args.compensation], [F.b, args.compensation],
    [F.bNet, args.compensation], [F.c, args.compensation], [F.line3, args.compensation],
    [F.due, source.taxLiabilityAfterCredits.toFixed(0)], [F.paid, source.reportedNetPayments.toFixed(0)],
    [F.bound, source.paidLiabilityBound.toFixed(0)], [F.adjustment, "0"], [F.adjusted, source.paidLiabilityBound.toFixed(0)],
    [F.cap, source.paTaxOnEligibleCompensation.toFixed(0)], [F.credit, source.credit.toFixed(0)],
    ["A.2. Income by class; Compensation", args.compensation],
    ["E. 2. Income by class; Compensation", args.compensation],
  ]) write(field, value);
  write("A.Source: (Entity name)", args.employer, 6);
  await flattenForm(form, { requireCurrentAppearances: true });
  for (const page of doc.getPages()) page.node.delete(PDFName.of("Annots"));
  return doc;
}
