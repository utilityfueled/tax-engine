/** Spec: spec/federal/form-5329-2026-template.yaml. */
import { createHash } from "node:crypto";
import { execFileSync } from "../helpers/file-stdin-exec";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PDFCheckBox, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFTextField, decodePDFRawStream } from "pdf-lib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { calculateFederalTax } from "@/engine/federal.js";
import { TaxYearInputSchema } from "@/models/inputs.js";
import { assertPdfExportAllowed, markReviewPdf, REVIEW_PDF_NOTICE } from "@/pdf/export-policy.js";
import { assertReviewTemplateBytes, REVIEW_TEMPLATE_PACKS } from "@/pdf/template-registry.js";
import { iraEducationOwnerFingerprint } from "@/utils/ira-education-owner.js";
import { annualCashQtpFixture } from "../fixtures/education-annual-cash.js";
import { medicalReceipt2026 } from "../fixtures/medical-receipt-2026.js";
import { simpleW2Fixture } from "../fixtures/simple-w2.js";

const { testConstants } = vi.hoisted(() => ({ testConstants: { useIndexed2026: true } }));
vi.mock("@/models/constants.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/models/constants.js")>();
  const { FEDERAL_2026_CONSTANTS } = await import("@/models/federal-2026-indexed.js");
  return { ...original, getConstants: (year: number) => year === 2026 && testConstants.useIndexed2026
    ? FEDERAL_2026_CONSTANTS : original.getConstants(year) };
});

afterEach(() => {
  testConstants.useIndexed2026 = true;
  vi.useRealTimers();
});

const blank = new URL("../../forms/blank/2026/f5329.pdf", import.meta.url);
const sourceContract = new URL("./sources/form-5329-2026.json", import.meta.url);

type Location = {
  name: string;
  page: number;
  rect: [number, number, number, number];
  type: "/Tx" | "/Btn";
  onState?: string;
};

async function mapping() {
  const { FORM_5329_2026_CANDIDATE } = await import("@/pdf/mappings/2026/form-5329-candidate.js");
  return FORM_5329_2026_CANDIDATE;
}

function expectNonemptyStream(appearance: unknown) {
  expect(appearance).toBeInstanceOf(PDFRawStream);
  expect(decodePDFRawStream(appearance as PDFRawStream).decode().length).toBeGreaterThan(0);
}

function documentedFirstHome(priorDistributions = "4000") {
  const distributionDate = "2026-06-15";
  const accountReference = "SYNTHETIC PRIVATE REVIEW ACCOUNT";
  return TaxYearInputSchema.parse({
    ...simpleW2Fixture, taxpayer: { ...simpleW2Fixture.taxpayer, taxYear: 2026 }, w2s: [],
    form1099R: [{
      taxYear: 2026, payer: "SYNTHETIC PRIVATE TRUSTEE", payerTin: "12-3456789", accountHolder: "primary",
      accountReference, distributionCode: "1", distributionDate, grossDistribution: "7000", taxableAmount: "7000",
      taxableAmountNotDetermined: false, iraSepSimple: true, iraBasisConfirmedZero: true,
      employeeContributions: "0", trumpAccount: false, excessContributionEarnings: "0",
    }],
    form5329FirstHomeSource: {
      sourceTaxYear: 2026, owner: "primary", accountReference, sourceFactsConfirmed: true,
      distributionReceivedDate: distributionDate, singleDistributionReceiptConfirmed: true, distributionRolledOver: false,
      boughtOwnPrincipalResidence: true, purchaseCompleted: true, bindingContractDate: "2026-08-20",
      maritalStatusAtAcquisition: "unmarried", buyerHadNoPrincipalResidenceInterest: true, noFormerSection1034Suspension: true,
      qualifiedPayment: { date: "2026-10-13", amount: "6500", kind: "purchase_price", paidFromMatchedDistribution: true },
      priorQualifiedFirstTimeHomebuyerDistributions: priorDistributions,
    },
  });
}

function documentedTuition(distributionAmount = "3000", tuitionAmount = "2000") {
  const taxpayer = { ...simpleW2Fixture.taxpayer, taxYear: 2026 };
  const distribution = {
    payerName: "SYNTHETIC PRIVATE TRUSTEE", payerTin: "987654321", accountReference: "PRIVATE IRA ACCOUNT",
    receiptDate: "2026-09-15", amount: distributionAmount, employeeContributions: "0",
  };
  return TaxYearInputSchema.parse({
    ...simpleW2Fixture, taxpayer, w2s: [],
    form1099R: [{
      taxYear: 2026, accountHolder: "primary", distributionCode: "1", payer: distribution.payerName,
      payerTin: "98-7654321", accountReference: distribution.accountReference, distributionDate: distribution.receiptDate,
      grossDistribution: distributionAmount, taxableAmount: distributionAmount, taxableAmountNotDetermined: false,
      iraSepSimple: true, iraBasisConfirmedZero: true, employeeContributions: "0", trumpAccount: false, excessContributionEarnings: "0",
    }],
    form5329EducationSource: {
      sourceTaxYear: 2026, owner: "primary", ownerFingerprint: iraEducationOwnerFingerprint(taxpayer.primary), distribution,
      tuition: { institutionName: "SYNTHETIC PRIVATE COLLEGE", billAccountReference: "PRIVATE STUDENT ACCOUNT",
        receiptAccountReference: "PRIVATE STUDENT ACCOUNT", paymentDate: "2026-08-25",
        billedAmount: tuitionAmount, paidAmount: tuitionAmount, taxFreeAssistance: "0" },
      ordinaryTraditionalIraConfirmed: true, ownEligibleTuitionConfirmed: true, refundedOrReimbursed: false,
      coveredByEducationAccount: false, allocatedToEducationCredit: false,
    },
  });
}

function documentedRmd(fullyCorrectedWithinWindow = false, required = "10000", timely = "5000") {
  return TaxYearInputSchema.parse({
    ...simpleW2Fixture,
    taxpayer: { ...simpleW2Fixture.taxpayer, taxYear: 2026, primary: { ...simpleW2Fixture.taxpayer.primary, dateOfBirth: "1952-01-15" } },
    form5329: {
      requiredMinimumDistribution: required, actualDistributionsForRMD: timely,
      rmdShortfallCorrectedWithinWindow: fullyCorrectedWithinWindow,
      rmdDeadlineSource: {
        kind: "regular_current_year", distributionYear: 2026, requiredByDate: "2026-12-31",
        sourceReference: "SYNTHETIC RMD ACCOUNT AND PAYMENT REGISTER",
        sourceFactsConfirmed: true, singleOrdinaryDeadlineConfirmed: true,
        ...(fullyCorrectedWithinWindow ? { correctionReceivedDate: "2027-01-08" } : {}),
      },
    },
  });
}

function rmdReview(input: ReturnType<typeof documentedRmd>, asOfDate = "2027-01-08") {
  const part = input.form5329;
  if (!part?.rmdDeadlineSource) throw new Error("Missing synthetic RMD source.");
  return {
    asOfDate, sourceReference: part.rmdDeadlineSource.sourceReference,
    singlePlanConfirmed: true, fullyCorrectedWithinWindow: part.rmdShortfallCorrectedWithinWindow,
  };
}

const readSavedReview = `
import io, json, sys
from pypdf import PdfReader
from pypdf.generic import ContentStream
reader = PdfReader(io.BytesIO(sys.stdin.buffer.read()))
fields = reader.get_fields()
expected, hidden, notice, protected = [json.loads(arg) for arg in sys.argv[1:]]
for name, value in expected.items():
    assert fields[name].get("/V") == value, name
for name in hidden:
    assert not fields[name].get("/V"), name
widgets = {}
for page in reader.pages:
    for reference in page.get("/Annots", []):
        widget = reference.get_object()
        if widget.get("/Subtype") != "/Widget":
            continue
        field, segments, value = widget, [], None
        while field is not None:
            if field.get("/T") is not None:
                segments.append(str(field["/T"]))
            if value is None:
                value = field.get("/V")
            parent = field.get("/Parent")
            field = parent.get_object() if parent is not None else None
        widgets[".".join(reversed(segments))] = (value, widget)
for name, value in expected.items():
    effective_value, widget = widgets[name]
    assert effective_value == value, name
    assert widget["/AP"]["/N"].get_object().get_data(), name
page_text = [page.extract_text() for page in reader.pages]
assert len(page_text) == 3 and all(notice in text for text in page_text)
for number, page in enumerate(reader.pages, 1):
    streams = [reference.get_object() for reference in page["/Contents"]]
    notices = [stream for stream in streams if stream.get("/TaxEngineReviewNotice")]
    assert len(notices) == 1, f"page {number}: expected one review notice stream"
    operations = ContentStream(notices[0], reader).operations
    translations = [operands for operands, operator in operations if operator == b"cm"]
    assert translations and all(matrix[:4] == [1, 0, 0, 1] for matrix in translations), f"page {number}: unexpected banner transform"
    path_y = [float(operands[1]) for operands, operator in operations if operator in (b"m", b"l")]
    offset_y = sum(float(matrix[5]) for matrix in translations)
    bottom, banner_top = offset_y + min(path_y), offset_y + max(path_y)
    [text_matrix] = [operands for operands, operator in operations if operator == b"Tm"]
    top = float(page.mediabox.top)
    assert top - 33 <= bottom < banner_top <= top, f"page {number}: review banner overlaps the form"
    text_x, text_y = map(float, text_matrix[4:])
    assert bottom <= text_y < banner_top, f"page {number}: review text is outside the banner"
    assert text_x >= 36 and top - text_y >= 26, f"page {number}: review text is too close to the page edge"
all_values = " ".join(str(field.get("/V", "")) for field in fields.values())
assert all(value not in all_values and all(value not in text for text in page_text) for value in protected)
`;

describe("Final 2026 Form 5329 physical candidate", () => {
  it("pins the exact final annual PDF", async () => {
    const [bytes, candidate] = await Promise.all([readFile(blank), mapping()]);
    expect(bytes.length).toBe(113310);
    expect(createHash("sha256").update(bytes).digest("hex"))
      .toBe("ebc438f7a940285815d43980a59c6cd5fed3ac76c4aab0e85ce0895df53fca2e");
    expect(candidate.sha256).toBe(createHash("sha256").update(bytes).digest("hex"));
    expect(candidate.sourceRevision).toBe("Created 11/12/26");
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getTitle()?.trim()).toBe("2026 Form 5329");
    expect(pdf.getPages().map(page => page.getSize())).toEqual([
      { width: 612, height: 792 }, { width: 612, height: 792 }, { width: 612, height: 792 },
    ]);
  });

  it("locates all three pages and every unique field", async () => {
    const [source, candidate, pdf] = await Promise.all([
      readFile(sourceContract, "utf8").then(text => JSON.parse(text) as Record<string, Location>),
      mapping(),
      readFile(blank).then(bytes => PDFDocument.load(bytes)),
    ]);
    const form = pdf.getForm();
    expect(form.getFields()).toHaveLength(85);
    expect(Object.keys(candidate.fields).sort()).toEqual(Object.keys(source).sort());
    expect(Object.values(candidate.fields).sort()).toEqual(form.getFields().map(field => field.getName()).sort());
    for (const [key, location] of Object.entries(source)) {
      const name = candidate.fields[key as keyof typeof candidate.fields];
      expect(name, key).toBe(location.name);
      const field = form.getField(name);
      expect(field).toBeInstanceOf(location.type === "/Tx" ? PDFTextField : PDFCheckBox);
      const widgets = field.acroField.getWidgets();
      expect(widgets).toHaveLength(1);
      const [widget] = widgets;
      const { x, y, width, height } = widget.getRectangle();
      const [left, bottom, right, top] = location.rect;
      expect(x).toBeCloseTo(left, 3);
      expect(y).toBeCloseTo(bottom, 3);
      expect(width).toBeCloseTo(right - left, 3);
      expect(height).toBeCloseTo(top - bottom, 3);
      expect(widget.P()).toEqual(pdf.getPage(location.page - 1).ref);
      if (field instanceof PDFCheckBox) expect(field.acroField.getOnValue()?.toString()).toBe(location.onState);
    }
  });

  it("records the changed parent and retirement source references", async () => {
    const candidate = await mapping();
    expect(candidate.printedReferences).toEqual({
      schedule2Line5From: ["4", "8", "63"],
      schedule2Line18From: ["17", "25", "33", "41", "49", "51", "55", "61"],
      line55OtherDestination: "Form 1041, Schedule G, line 8",
      line62From: "Form 1099-R, box 7d",
    });
  });

  it("retains stored values and native appearances after save", async () => {
    const [candidate, bytes] = await Promise.all([mapping(), readFile(blank)]);
    for (const checked of [false, true]) {
      const pdf = await PDFDocument.load(bytes);
      const form = pdf.getForm();
      const textValues = new Map<string, string>();
      const selections = new Map<string, boolean>();
      for (const name of Object.values(candidate.fields)) {
        const field = form.getField(name);
        if (field instanceof PDFCheckBox) {
          selections.set(name, checked);
          if (checked) field.check(); else field.uncheck();
        } else if (field instanceof PDFTextField) {
          const value = "0";
          textValues.set(name, value);
          field.setText(value);
        }
      }
      expect(textValues.size).toBe(83);
      expect(selections.size).toBe(2);
      await markReviewPdf(pdf);
      const reopened = await PDFDocument.load(await pdf.save());
      const saved = reopened.getForm();
      for (const [name, value] of textValues) {
        const field = saved.getTextField(name);
        expect(field.getText()).toBe(value);
        expect(field.acroField.getValue()?.decodeText()).toBe(value);
        expectNonemptyStream(field.acroField.getWidgets()[0].getAppearances()?.normal);
      }
      for (const [name, selected] of selections) {
        const field = saved.getCheckBox(name);
        const widget = field.acroField.getWidgets()[0];
        const state = selected ? field.acroField.getOnValue() : PDFName.of("Off");
        if (!state) throw new Error(`Missing checkbox on-state for ${name}`);
        expect(field.isChecked()).toBe(selected);
        expect(widget.getAppearanceState()).toEqual(state);
        const normal = widget.getAppearances()?.normal;
        expect(normal).toBeInstanceOf(PDFDict);
        expectNonemptyStream((normal as PDFDict).lookup(state));
      }
    }
  });

  it("renders exact first-home Part I amounts and isolated transfer from the confirmed original", async () => {
    vi.setSystemTime(new Date(2026, 9, 13, 12));
    const input = documentedFirstHome();
    const { FORM_5329_2026_CANDIDATE: { fields }, fillForm53292026FirstHomeCandidate } =
      await import("@/pdf/mappings/2026/form-5329-candidate.js");
    const bytes = await readFile(blank);
    const { document, schedule2Line5Transfer } = await fillForm53292026FirstHomeCandidate(input, bytes);
    expect(schedule2Line5Transfer.toFixed()).toBe("100");
    const expected = {
      [fields.name]: "Jane Doe", [fields.line1]: "7000", [fields.line2ExceptionNumber]: "09",
      [fields.line2]: "6000", [fields.line3]: "1000", [fields.line4]: "100",
    };
    const saved = await document.save();
    const reopened = await PDFDocument.load(saved);
    for (const [fieldName, value] of Object.entries(expected)) {
      const field = reopened.getForm().getTextField(fieldName);
      expect(field.acroField.getValue()?.decodeText()).toBe(value);
      expectNonemptyStream(field.acroField.getWidgets()[0].getAppearances()?.normal);
    }
    const hidden = [fields.ssn, fields.streetAddress, fields.line5, fields.line8, fields.line17, fields.line63, fields.preparerName];
    const protectedValues = [input.taxpayer.primary.ssn, input.taxpayer.primary.ssn.replaceAll("-", ""),
      input.form1099R![0]!.payer!, input.form1099R![0]!.payerTin!, input.form5329FirstHomeSource!.accountReference];
    execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? "python3", ["-c", readSavedReview,
      JSON.stringify(expected), JSON.stringify(hidden), JSON.stringify(REVIEW_PDF_NOTICE), JSON.stringify(protectedValues),
    ], { input: saved });

    const full = documentedFirstHome("3000");
    full.form5329FirstHomeSource!.qualifiedPayment.amount = "7000";
    const fullyExcepted = await fillForm53292026FirstHomeCandidate(full, bytes);
    expect(fullyExcepted.schedule2Line5Transfer.toFixed()).toBe("0");
    expect(fullyExcepted.document.getForm().getTextField(fields.line4).getText()).toBe("0");
    expect(fullyExcepted.document.getForm().getTextField(fields.line2ExceptionNumber).getText()).toBe("09");
  });

  it("renders the whole-dollar Code 08 Part I candidate and isolated transfer", async () => {
    vi.setSystemTime(new Date(2026, 9, 12, 12));
    const input = documentedTuition();
    const { fillForm53292026EducationCandidate } = await import("@/pdf/mappings/2026/form-5329-candidate.js");
    const [bytes, source] = await Promise.all([readFile(blank), readFile(sourceContract, "utf8")
      .then(text => JSON.parse(text) as Record<string, Location>)]);
    const { document, schedule2Line5Transfer } = await fillForm53292026EducationCandidate(input, bytes);
    expect(schedule2Line5Transfer.toFixed()).toBe("100");
    const expected: Record<string, string> = {
      [source.line1!.name]: "3000", [source.line2ExceptionNumber!.name]: "08",
      [source.line2!.name]: "2000", [source.line3!.name]: "1000", [source.line4!.name]: "100",
    };
    const saved = await document.save();
    const reopened = await PDFDocument.load(saved);
    for (const [name, value] of Object.entries(expected)) {
      const field = reopened.getForm().getTextField(name);
      expect(field.acroField.getValue()?.decodeText()).toBe(value);
      expectNonemptyStream(field.acroField.getWidgets()[0].getAppearances()?.normal);
    }
    const hidden = Object.values(source).filter(field => field.type === "/Tx" && !Object.hasOwn(expected, field.name)).map(field => field.name);
    const { ownerFingerprint, distribution, tuition } = input.form5329EducationSource!;
    const protectedValues = [`${input.taxpayer.primary.firstName} ${input.taxpayer.primary.lastName}`,
      input.taxpayer.primary.ssn, input.taxpayer.primary.ssn.replaceAll("-", ""), ownerFingerprint,
      distribution.payerName, distribution.payerTin, "98-7654321", distribution.accountReference,
      tuition.institutionName, tuition.receiptAccountReference];
    execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? "python3", ["-c", readSavedReview,
      JSON.stringify(expected), JSON.stringify(hidden), JSON.stringify(REVIEW_PDF_NOTICE), JSON.stringify(protectedValues),
    ], { input: saved });
  });

  it("holds unsupported Code 08 sources and precision before rendering", async () => {
    vi.setSystemTime(new Date(2026, 9, 12, 12));
    const { fillForm53292026EducationCandidate } = await import("@/pdf/mappings/2026/form-5329-candidate.js");
    const [input, bytes] = [documentedTuition(), await readFile(blank)];
    const proof = input.form5329EducationSource!;
    const original = input.form1099R![0]!;
    for (const [changedInput, message] of [
      [documentedFirstHome(), /2026.*education source/],
      [{ ...input, taxpayer: { ...input.taxpayer, filingStatus: "married_filing_jointly" } }, /single.*primary/],
      [{ ...input, taxpayer: { ...input.taxpayer, primary: { ...input.taxpayer.primary, ssn: "333-22-1111" } } }, /actual primary taxpayer/],
      [{ ...input, form1099R: [original, original] }, /one distribution/],
      [{ ...input, form1099R: [{ ...original, employeeContributions: undefined }] }, /Box 5/],
      [TaxYearInputSchema.parse({ ...input, form1099R: [{ ...original, employeeContributions: undefined }] }), /Box 5/],
      [{ ...input, form1099R: [{ ...original, accountReference: "other account" }] }, /match one actual/],
      [{ ...input, form5329EducationSource: { ...proof, tuition: { ...proof.tuition, paymentDate: "2026-12-15" } } }, /on or before.*as-of/],
      [{ ...input, form5329EducationSource: { ...proof, tuition: { ...proof.tuition, receiptAccountReference: "other student" } } }, /matching college tuition/],
      [{ ...input, form5329: { qualifiedHigherEducationExpenseExceptionAmount: "2000" } }, /other retirement or education/],
      [TaxYearInputSchema.parse({ ...input, scheduleA: { medicalReceipt: { ...medicalReceipt2026, grossPaid: "1000", reimbursement: { received: false } } } }), /sole.*08/],
      [documentedTuition("3000", "3500.01"), /whole dollar/],
      [documentedTuition("3001", "2000"), /whole dollar/],
    ] as const) {
      await expect(fillForm53292026EducationCandidate(changedInput as typeof input, bytes).then(() => undefined)).rejects.toThrow(message);
    }
    const cents = documentedTuition("3000.45", "2000.15");
    const part = calculateFederalTax(cents).form5329!;
    expect([part.line1, part.line2, part.line3, part.line4].map(amount => amount.toFixed())).toEqual(["3000.45", "2000.15", "1000.3", "100.03"]);
    await expect(fillForm53292026EducationCandidate(cents, bytes)).rejects.toThrow(/whole dollar/);
    await expect(fillForm53292026EducationCandidate(input, new Uint8Array(1))).rejects.toThrow(/revision/);
  });

  it("holds the Code 08 candidate under the unqualified annual constants", async () => {
    vi.setSystemTime(new Date(2026, 9, 12, 12));
    testConstants.useIndexed2026 = false;
    const { fillForm53292026EducationCandidate } = await import("@/pdf/mappings/2026/form-5329-candidate.js");
    await expect(fillForm53292026EducationCandidate(documentedTuition(), await readFile(blank)))
      .rejects.toThrow(/2026 rule pack.*incomplete/);
  });

  it("holds unsupported first-home preparations before writing PDF fields", async () => {
    vi.setSystemTime(new Date(2026, 9, 14, 12));
    const { fillForm53292026FirstHomeCandidate } = await import("@/pdf/mappings/2026/form-5329-candidate.js");
    const bytes = await readFile(blank);
    const input = documentedFirstHome();
    const firstHome = input.form5329FirstHomeSource!;
    const [original] = input.form1099R!;
    for (const [changedInput, message] of [
      [{ ...input, form5329FirstHomeSource: undefined }, /2026.*first-home/],
      [{ ...input, taxpayer: { ...input.taxpayer, taxYear: 2025 } }, /2026.*first-home/],
      [{ ...input, taxpayer: { ...input.taxpayer, filingStatus: "married_filing_jointly" as const } }, /single.*primary/],
      [{ ...input, form1099R: [{ ...original!, accountHolder: "spouse" as const }] }, /single.*primary/],
      [{ ...input, form1099R: [original!, original!] }, /single.*primary/],
      [{ ...input, form5329: { qualifiedFirstTimeHomebuyerDistributionAmount: "5" } }, /manual/],
      [{ ...input, form1099R: [{ ...original!, employeeContributions: undefined }] }, /Box 5/],
      [{ ...input, form1099R: [{ ...original!, trumpAccount: true }] }, /Trump|Box 7/],
      [{ ...input, form1099R: [{ ...original!, excessContributionEarnings: "1" }] }, /Box 7/],
      [{ ...input, form5329FirstHomeSource: { ...firstHome, accountReference: "other original" } }, /match the actual IRA/],
      [{ ...input, form5329FirstHomeSource: { ...firstHome, distributionRolledOver: true } }, /distributionRolledOver/],
      [{ ...input, form5329FirstHomeSource: { ...firstHome, qualifiedPayment: { ...firstHome.qualifiedPayment, date: "2026-10-14" } } }, /day 120/],
      [{ ...input, form5329FirstHomeSource: { ...firstHome, priorQualifiedFirstTimeHomebuyerDistributions: "4000.01" } }, /whole dollar/],
    ] as const) {
      await expect(fillForm53292026FirstHomeCandidate(changedInput as typeof input, bytes).then(() => undefined)).rejects.toThrow(message);
    }
    const education = annualCashQtpFixture(2026).input;
    const withEducationPenalty = TaxYearInputSchema.parse({
      ...input, form1099Q: education.form1099Q, qualifiedEducationExpenses: education.qualifiedEducationExpenses,
    });
    await expect(fillForm53292026FirstHomeCandidate(withEducationPenalty, bytes)).rejects.toThrow(/other Form 5329 parts or transfers/);
    await expect(fillForm53292026FirstHomeCandidate(input, new Uint8Array(1))).rejects.toThrow(/revision/i);
    vi.setSystemTime(new Date(2026, 9, 12, 23, 59, 59));
    await expect(fillForm53292026FirstHomeCandidate(input, bytes)).rejects.toThrow(/occurred/);
  });

  it("renders the two observed ordinary Part IX rate cases and line 55 transfer", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2027, 0, 8, 12));
    const { FORM_5329_2026_CANDIDATE: { fields }, fillForm53292026RmdCandidate } =
      await import("@/pdf/mappings/2026/form-5329-candidate.js");
    const bytes = await readFile(blank);
    for (const corrected of [false, true]) {
      const input = documentedRmd(corrected);
      const review = rmdReview(input, corrected ? "2027-01-08" : "2027-01-01");
      const amount = corrected ? "500" : "1250";
      const { document, schedule2Line18Transfer } = await fillForm53292026RmdCandidate(input, bytes, review);
      expect(schedule2Line18Transfer.toFixed()).toBe(amount);
      const expected: Record<string, string> = {
        [corrected ? fields.line52a : fields.line52b]: "10000",
        [corrected ? fields.line53a : fields.line53b]: "5000",
        [corrected ? fields.line54a : fields.line54b]: amount,
        [fields.line55]: amount,
      };
      const saved = await document.save();
      const form = (await PDFDocument.load(saved)).getForm();
      const hidden = form.getFields().filter(field => field instanceof PDFTextField && !Object.hasOwn(expected, field.getName()))
        .map(field => field.getName());
      const primary = input.taxpayer.primary;
      const protectedValues = [`${primary.firstName} ${primary.lastName}`, primary.ssn, primary.ssn.replaceAll("-", ""),
        primary.dateOfBirth, input.taxpayer.address.street, review.sourceReference];
      execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? "python3", ["-c", readSavedReview,
        JSON.stringify(expected), JSON.stringify(hidden), JSON.stringify(REVIEW_PDF_NOTICE), JSON.stringify(protectedValues),
      ], { input: saved });

      const evidence = process.env.TAX_CANDIDATE_ARTIFACT_DIR;
      if (evidence) await writeFile(join(evidence, `form-5329-ordinary-rmd-${corrected ? "corrected" : "uncorrected"}.pdf`), saved, { mode: 0o600 });
    }
    const noTimelyPayments = documentedRmd(false, "10000", "0");
    const observedZero = await fillForm53292026RmdCandidate(noTimelyPayments, bytes, rmdReview(noTimelyPayments));
    expect(observedZero.document.getForm().getTextField(fields.line53b).getText()).toBe("0");
    expect(observedZero.schedule2Line18Transfer.toFixed()).toBe("2500");
  });

  it("holds unsupported ordinary Part IX sources and precision before rendering", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2027, 0, 8, 12));
    const { fillForm53292026RmdCandidate } = await import("@/pdf/mappings/2026/form-5329-candidate.js");
    const [input, bytes] = [documentedRmd(), await readFile(blank)];
    const proof = rmdReview(input);
    const part = input.form5329;
    const deadline = part?.rmdDeadlineSource;
    if (!part || !deadline) throw new Error("Missing synthetic RMD source.");
    const education = annualCashQtpFixture(2026).input;
    const priorFirst = { ...input, form5329: { ...part, rmdDeadlineSource: {
      ...deadline, kind: "first_distribution_prior_year" as const, distributionYear: 2025, requiredByDate: "2026-04-01",
    } } };
    expect(calculateFederalTax(priorFirst, { asOfDate: "2026-04-02" }).form5329?.line57.toFixed()).toBe("1250");

    for (const [changed, review, reason] of [
      [{ ...input, taxpayer: { ...input.taxpayer, taxYear: 2025 } }, proof, /2026.*ordinary RMD/],
      [{ ...input, taxpayer: { ...input.taxpayer, filingStatus: "married_filing_jointly" as const } }, proof, /single primary/],
      [{ ...input, form5329: { ...part, rmdDeadlineSource: undefined } }, proof, /documented.*source/],
      [input, { ...proof, sourceReference: "unrelated plan" }, /link.*source/],
      [input, { ...proof, singlePlanConfirmed: false }, /one.*plan/],
      [input, { ...proof, fullyCorrectedWithinWindow: true }, /correction status/],
      [input, { ...proof, asOfDate: "" }, /explicit.*date/],
      [input, { ...proof, asOfDate: "2026-12-31" }, /after the documented RMD deadline/],
      [input, { ...proof, asOfDate: "2027-01-09" }, /valid calculation as-of date/],
      [documentedRmd(true), { ...proof, fullyCorrectedWithinWindow: true, asOfDate: "2027-01-07" }, /corrective distribution date/],
      [priorFirst, { ...proof, asOfDate: "2026-04-02" }, /prior-year first RMD.*review/],
      [{ ...input, form5329: { ...part, actualDistributionsForRMD: undefined } }, proof, /actual required and timely/],
      [documentedRmd(false, "10000", "10000"), proof, /positive.*shortfall/],
      [documentedRmd(false, "10000.40", "5000.20"), proof, /whole dollar/],
      [documentedRmd(false, "10001", "5000"), proof, /whole dollar/],
      [{ ...input, form5329: { ...part, ableCurrentYearExcessContributions: "1000", ableValueDec31: "10000" } }, proof, /other Form 5329 parts/],
      [{ ...input, form1099Q: education.form1099Q, qualifiedEducationExpenses: education.qualifiedEducationExpenses }, proof, /other Form 5329 parts or transfers/],
    ] as const) {
      await expect(fillForm53292026RmdCandidate(changed, bytes, review)).rejects.toThrow(reason);
    }
    const cents = documentedRmd(false, "10000.40", "5000.20");
    expect(calculateFederalTax(cents, { asOfDate: proof.asOfDate }).form5329?.line57.toFixed()).toBe("1250.05");
    await expect(fillForm53292026RmdCandidate(input, new Uint8Array(1), proof)).rejects.toThrow(/revision/);
  });

  it("holds the ordinary Part IX candidate under the unqualified annual constants", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2027, 0, 8, 12));
    testConstants.useIndexed2026 = false;
    const { fillForm53292026RmdCandidate } = await import("@/pdf/mappings/2026/form-5329-candidate.js");
    const input = documentedRmd();
    await expect(fillForm53292026RmdCandidate(input, await readFile(blank), rmdReview(input)))
      .rejects.toThrow(/2026 rule pack.*incomplete/);
  });

  it("keeps every export gate closed", async () => {
    const [candidate, bytes] = await Promise.all([mapping(), readFile(blank)]);
    expect(candidate).toMatchObject({
      taxYear: 2026, exportsEnabled: false, filingQualified: false, reviewStatus: "independent-review-pending",
    });
    expect(Object.isFrozen(candidate)).toBe(true);
    expect(Object.isFrozen(candidate.fields)).toBe(true);
    expect(Object.hasOwn(REVIEW_TEMPLATE_PACKS, 2026)).toBe(false);
    expect(() => assertPdfExportAllowed(2026, 2026)).toThrow(/No qualified review/);
    expect(() => assertPdfExportAllowed(2026, 2026, "filing")).toThrow(/unavailable/);
    expect(() => assertReviewTemplateBytes("f5329.pdf", bytes, 2025)).toThrow(/Unreviewed template revision/);
    expect(() => assertReviewTemplateBytes("f5329.pdf", bytes, 2026)).toThrow(/No qualified review/);
  });
});
