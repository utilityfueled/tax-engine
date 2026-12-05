/** Spec: spec/federal/form-8815-2026-template.yaml. */
import { execFileSync } from "../helpers/file-stdin-exec";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { calculateFederalTax } from "@/engine/federal.js";
import { calculateForm8815 } from "@/engine/forms/form-8815.js";
import { TaxYearInputSchema } from "@/models/inputs.js";
import { assertPdfExportAllowed, PDF_MAPPING_PACKS, REVIEW_PDF_NOTICE } from "@/pdf/export-policy.js";
import { assertReviewTemplateBytes, REVIEW_TEMPLATE_PACKS } from "@/pdf/template-registry.js";
import { d } from "@/utils/decimal.js";
import { simpleW2Fixture } from "../fixtures/simple-w2.js";

const blank = new URL("../../forms/blank/2026/f8815.pdf", import.meta.url);
const readCandidate = () => import("@/pdf/mappings/2026/form-8815-candidate.js");
const sha256 = "d4d100ec4c5e18b5ecb5f0b185965a18a158a4d2da64c377dd2c40d344964419";
const page = "topmostSubform[0].Page1[0].";
const rects = [
  [36, 671.966, 460.05, 685.967], [460.8, 671.966, 576, 685.967],
  [36, 611.968, 294.45, 635.969], [296.2, 611.968, 576, 635.969],
  [36, 587.967, 294.45, 611.968], [296.2, 587.967, 576, 611.968],
  [36, 563.966, 294.45, 587.967], [296.2, 563.966, 576, 587.967],
  [504, 527.969, 576, 539.968], [504, 503.968, 576, 515.967], [504, 491.969, 576, 503.968],
  [504, 467.968, 576, 479.967], [504, 455.969, 576, 467.968], [532.8, 431.968, 547.2, 443.967],
  [554.4, 431.968, 576, 443.967], [504, 419.969, 576, 431.968], [410.4, 407.97, 481.65, 419.969],
  [410.4, 347.969, 481.65, 359.968], [410.4, 323.968, 481.65, 335.967], [532.8, 299.97, 547.2, 311.969],
  [554.4, 299.97, 576, 311.969], [504, 287.968, 576, 299.967], [504, 263.97, 576, 275.969],
];
const fieldNames = rects.map((_, index) => {
  const row = index >= 2 && index < 8 ? `Table_Line1[0].Row${Math.floor(index / 2)}[0].` : "";
  const column = row && index % 2 === 1 ? "ColB[0]." : "";
  return `${page}${row}${column}f1_${index + 1}[0]`;
});

const readPhysical = `
import io, json, sys
from pypdf import PdfReader
from pypdf.generic import ContentStream
reader = PdfReader(io.BytesIO(sys.stdin.buffer.read()), strict=True)
page = reader.pages[0]
acro = reader.root_object["/AcroForm"]
fields = { name: field for name, field in reader.get_fields().items() if field.get("/FT") }
widgets = []
for ref in page["/Annots"]:
    w = ref.get_object()
    parents = [w]
    while "/Parent" in parents[-1]:
        parents.append(parents[-1]["/Parent"])
    name = ".".join(str(obj["/T"]) for obj in reversed(parents) if "/T" in obj)
    value = next((obj["/V"] for obj in parents if "/V" in obj), "")
    appearance = w.get("/AP", {}).get("/N")
    strings = []
    if appearance is not None:
        for ops, op in ContentStream(appearance.get_object(), reader).operations:
            if op == b"Tj" and ops[0]:
                strings.append(str(ops[0]))
    widgets.append([name, [round(float(n), 3) for n in w["/Rect"]], str(value), strings])
print(json.dumps(dict(
    pages=len(reader.pages), text=page.extract_text(), subject=reader.metadata.subject,
    xfa="/XFA" in acro, widgets=widgets,
    fields={name: [str(field["/FT"]), str(field.get("/V", ""))] for name, field in fields.items()}
)))
`;

function inspect(bytes: Uint8Array) {
  return JSON.parse(execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? "python3", ["-c", readPhysical],
    { input: bytes, encoding: "utf8" })) as {
    pages: number; text: string; subject: string; xfa: boolean;
    widgets: Array<[name: string, rect: number[], value: string, appearance: string[]]>;
    fields: Record<string, [type: string, value: string]>;
  };
}

function annualInput(wages = "103300", tuitionPaid = "6500") {
  const birth = "1980-01-01";
  const input = TaxYearInputSchema.parse({
    ...simpleW2Fixture,
    taxpayer: { ...simpleW2Fixture.taxpayer, taxYear: 2026, primary: { ...simpleW2Fixture.taxpayer.primary, dateOfBirth: birth } },
    w2s: [{ ...simpleW2Fixture.w2s[0], taxYear: 2026, accountHolder: "primary", wages, federalWithheld: "16000" }],
    form1099Int: [{
      taxYear: 2026, payer: "Fictional Treasury", payerTin: "12-0000017", accountReference: "PRIVATE-TREASURY-ACCOUNT",
      accountHolder: "primary", interestIncome: "0", usSavingsBondInterest: "1500",
    }],
    savingsBondRedemptions: [{
      sourceId: "PRIVATE-TREASURY-REDEMPTION", bondIdentifier: "PRIVATE-SERIES-I-IDENTIFIER", proceeds: "8000",
      bondType: "series_i", issueDate: "2010-01-01", redemptionDate: "2026-06-15", ownerDateOfBirth: birth,
      registeredOwner: "taxpayer", ownershipConfirmed: true, faceValue: "6500", priorYearInterestReported: "0",
    }],
    form8815: {
      sourceFactsConfirmed: true, currentStatementReconciliationConfirmed: true, priorYearInterestIncludedInCurrentStatements: "0",
      americanSamoaIncomeExclusion: "0", puertoRicoIncomeExclusion: "0", royaltyInterestAdjustment: "0",
      educationExpenses: [{
        sourceId: "PRIVATE-TUITION-RECEIPT", beneficiaryName: "Jane Doe", beneficiaryTaxId: simpleW2Fixture.taxpayer.primary.ssn,
        relationship: "taxpayer", institutionName: "Fictional College", institutionAddress: "1 College Rd, Seattle, WA 98101",
        expenseType: "tuition_and_required_fees", paidTaxYear: 2026, amountPaid: tuitionPaid, qualificationConfirmed: true,
        coordinationConfirmed: true, directInstitutionBenefits: "0", educationCreditExpenses: "0",
        taxFreeDistributionExpenses: "0", beneficiaryBenefits: "500",
      }],
    },
  });
  const { standardDeductionFacts, savingsBondRedemptions, form8815 } = input;
  const educationExpenses = form8815?.educationExpenses;
  if (!standardDeductionFacts || !savingsBondRedemptions || !form8815 || !educationExpenses) {
    throw new Error("Missing synthetic Form 8815 originals");
  }
  return {
    ...input, standardDeductionFacts, savingsBondRedemptions, form8815: { ...form8815, educationExpenses },
  };
}

function magiWorkpaper(wages = "103300", line9 = d(wages).plus(1500).toFixed()) {
  const { firstName, lastName, ssn } = simpleW2Fixture.taxpayer.primary;
  return {
    taxYear: 2026, sourceReference: "Private Form 8815 line 9 workpaper", line9,
    noOtherIncomeConfirmed: true, noAgiAdjustmentsConfirmed: true, noMagiAddbacksConfirmed: true,
    originalW2: {
      taxYear: 2026, sourceReference: "Private original Form W-2", box1: wages,
      employee: { firstName, lastName, ssn }, employer: simpleW2Fixture.w2s[0].employer,
    },
  };
}

it("pins the final IRS blank and every native widget", async () => {
  const template = await readFile(blank);
  expect(template.byteLength).toBe(62835);
  expect(createHash("sha256").update(template).digest("hex")).toBe(sha256);
  const official = inspect(template);
  expect(official.pages).toBe(1);
  expect(official.xfa).toBe(true);
  for (const text of ["Created 5/7/26", "cashed during 2026", "$101,800", "$116,800", "$152,650", "$182,650"]) {
    expect(official.text.replace(/\s+/gu, " ")).toContain(text);
  }
  expect(official.widgets.map(([name, rect]) => [name, rect])).toEqual(fieldNames.map((name, index) => [name, rects[index]]));
  expect(official.fields).toEqual(Object.fromEntries(fieldNames.map(name => [name, ["/Tx", ""]])));
});

it("reopens the projected annual lines and reconciles Schedule B", async () => {
  const template = await readFile(blank);
  // First case by hand: ($6,500 - $500) / $8,000 = .750; $1,500 x .750 = $1,125.
  // ($104,800 - $101,800) / $15,000 = .200, yielding $225 off and a $900 exclusion.
  const scenarios = [
    { wages: "103300", tuition: "6500", expected: ["6500", "500", "6000", "8000", "1500", "0", "750", "1125",
      "104800", "101800", "3000", "0", "200", "225", "900"], taxableInterest: "600" },
    { wages: "100300", tuition: "8501", expected: ["8501", "500", "8001", "8000", "1500", "1", "000", "1500",
      "101800", "101800", "0", "", "", "-0-", "1500"], taxableInterest: "0" },
    { wages: "100200", tuition: "6500", expected: ["6500", "500", "6000", "8000", "1500", "0", "750", "1125",
      "101700", "101800", "-100", "", "", "-0-", "1125"], taxableInterest: "375" },
  ];
  const { fillForm88152026OrdinaryCandidate } = await readCandidate();
  for (const scenario of scenarios) {
    const input = annualInput(scenario.wages, scenario.tuition);
    const result = await fillForm88152026OrdinaryCandidate(input, template, magiWorkpaper(scenario.wages, scenario.expected[8]));
    expect(result.scheduleBLine3.toFixed()).toBe(scenario.expected.at(-1));
    expect(result.scheduleB.savingsBondExclusion.toFixed()).toBe(scenario.expected.at(-1));
    expect(result.scheduleB.taxableInterest.toFixed()).toBe(scenario.taxableInterest);
    const saved = inspect(await result.document.save());
    const expected = ["Jane Doe", "", "Jane Doe", "Fictional College\n1 College Rd, Seattle, WA 98101",
      "", "", "", "", ...scenario.expected];
    expect(saved.pages).toBe(1);
    expect(saved.xfa).toBe(false);
    expect(saved.subject).toBe(REVIEW_PDF_NOTICE);
    expect(saved.text).toContain(REVIEW_PDF_NOTICE);
    expect(saved.fields).toEqual(Object.fromEntries(fieldNames.map((name, i) => [name, ["/Tx", expected[i]]])));
    expect(saved.widgets).toEqual(fieldNames.map((name, i) => [name, rects[i], expected[i], expected[i] ? expected[i].split("\n") : []]));
    const printed = JSON.stringify(saved);
    for (const privateValue of [input.taxpayer.primary.ssn, "PRIVATE-", "12-0000017"]) expect(printed).not.toContain(privateValue);
  }
});

it("holds missing or contradicted Line 9 originals without opening the full return", async () => {
  const { fillForm88152026OrdinaryCandidate: fill } = await readCandidate();
  const template = await readFile(blank);
  const input = annualInput();
  expect(() => calculateFederalTax(input)).toThrow(/rule pack .*incomplete/i);
  for (const workpaper of [undefined, { ...magiWorkpaper(), line9: "104801" }, { ...magiWorkpaper(), taxYear: 2025 },
    { ...magiWorkpaper(), sourceReference: "" }, { ...magiWorkpaper(), noOtherIncomeConfirmed: false },
    { ...magiWorkpaper(), noAgiAdjustmentsConfirmed: undefined }, { ...magiWorkpaper(), noMagiAddbacksConfirmed: false },
    { ...magiWorkpaper(), originalW2: { ...magiWorkpaper().originalW2, box1: "103299.99" } },
    { ...magiWorkpaper(), originalW2: { ...magiWorkpaper().originalW2, employee: { firstName: "Jane", lastName: "Doe", ssn: "900-70-3115" } } },
  ]) await expect(fill(input, template, workpaper)).rejects.toThrow(/Line 9|original W-2/i);

  const changes: Array<(candidate: ReturnType<typeof annualInput>) => void> = [
    row => { row.w2s[0].taxYear = 2025; },
    row => { row.w2s[0].accountHolder = undefined; },
    row => { row.w2s[0].allocatedTips = "15"; },
    row => { row.adjustments = { hsaDeduction: "25" }; },
    row => { row.form1099Int[0].earlyWithdrawalPenalty = "25"; },
    row => { row.form1099Misc = [{ payer: "Other income original", otherIncome: "300" }]; },
    row => { row.form1099Div = [{ payer: "Actual capital gain distribution", ordinaryDividends: "0", totalCapitalGainDistributions: "300", taxYear: 2026, accountHolder: "primary" }]; },
    row => { row.form8815.americanSamoaIncomeExclusion = undefined; },
    row => { row.form8815.puertoRicoIncomeExclusion = "1"; },
    row => { row.form8815.royaltyInterestAdjustment = "-25"; },
  ];
  for (const change of changes) {
    const changed = annualInput();
    change(changed);
    await expect(fill(changed, template, magiWorkpaper())).rejects.toThrow(/Line 9|original W-2/i);
  }
  const changed = annualInput();
  changed.form8815.educationExpenses[0].institutionName = "Fictional College Private original Form W-2";
  await expect(fill(changed, template, magiWorkpaper())).rejects.toThrow(/private identifier/i);
});

it("holds unknown, mismatched or unsupported review sources", async () => {
  const template = await readFile(blank);
  const { fillForm88152026OrdinaryCandidate } = await readCandidate();
  const changes: Array<(input: ReturnType<typeof annualInput>) => void> = [
    input => { input.taxpayer.taxYear = 2025; },
    input => { input.standardDeductionFacts.shortTaxYear = true; },
    input => { input.standardDeductionFacts.primaryDeathDate = undefined; },
    input => { input.savingsBondRedemptions[0].faceValue = undefined; },
    input => { input.savingsBondRedemptions[0].ownershipConfirmed = false; },
    input => { input.savingsBondRedemptions[0].ownerDateOfBirth = "1979-01-01"; },
    input => { input.savingsBondRedemptions[0].priorYearInterestReported = "1"; },
    input => { input.form8815.currentStatementReconciliationConfirmed = undefined; },
    input => { input.form8815.educationExpenses[0].beneficiaryTaxId = "900-70-3115"; },
    input => { input.form8815.educationExpenses[0].institutionName = "Fictional ".repeat(50); },
    input => { input.form8815.educationExpenses[0].institutionAddress = "Example Rd\nPrivate next line"; },
    input => { input.form8815.educationExpenses[0].educationCreditExpenses = "1"; },
    input => { input.form8815.educationExpenses[0].taxFreeDistributionExpenses = "1"; },
    input => { input.form1099Int[0].usSavingsBondInterest = "1501"; },
    input => { input.form1099Int[0].usSavingsBondInterest = "1500.01"; },
    input => { input.form1099Int[0].taxYear = undefined; },
    input => { input.form1099Int[0].accountHolder = "spouse"; },
    input => { input.form1099Int.push({ ...input.form1099Int[0] }); },
  ];
  for (const change of changes) {
    const input = annualInput();
    change(input);
    await expect(fillForm88152026OrdinaryCandidate(input, template, magiWorkpaper())).rejects.toThrow(/Form 8815/);
  }
  await expect(fillForm88152026OrdinaryCandidate(annualInput("115300"), template, magiWorkpaper("115300"))).rejects.toThrow(/positive|stop/iu);
  const altered = Buffer.from(template);
  altered[altered.length - 1] ^= 1;
  await expect(fillForm88152026OrdinaryCandidate(annualInput(), altered, magiWorkpaper())).rejects.toThrow(/revision/iu);
});

it("holds fractions that disagree with the printed amounts before and after worksheet rounding", async () => {
  const { fillForm88152026OrdinaryCandidate } = await readCandidate();
  const template = await readFile(blank);
  await expect(fillForm88152026OrdinaryCandidate(annualInput("103301"), template, magiWorkpaper("103301"))).rejects.toThrow(/three/iu);
  await expect(fillForm88152026OrdinaryCandidate(annualInput("103300", "6501"), template, magiWorkpaper())).rejects.toThrow(/three/iu);

  const input = annualInput("103300", "3000000000501");
  Object.assign(input.savingsBondRedemptions[0], { proceeds: "4000000000000", faceValue: "3999999998500" });
  const canonical = calculateForm8815(input.savingsBondRedemptions, d("104800"), "single", { taxYear: 2026, facts: input.form8815 });
  expect(canonical?.qualifiedExpenses.toFixed()).toBe("3000000000001");
  expect(canonical?.totalProceeds.toFixed()).toBe("4000000000000");
  // The true ratio is .75000000000025, but the existing worksheet stores .750 after rounding.
  expect(canonical?.expenseRatio.toFixed()).toBe("0.75");
  await expect.soft(fillForm88152026OrdinaryCandidate(input, template, magiWorkpaper()).then(() => true)).rejects.toThrow(/three/iu);

  input.form8815.educationExpenses[0].amountPaid = "3000000000500";
  const exact = await fillForm88152026OrdinaryCandidate(input, template, magiWorkpaper());
  const fields = inspect(await exact.document.save()).fields;
  expect(fields[fieldNames[10]][1]).toBe("3000000000000");
  expect(fields[fieldNames[11]][1]).toBe("4000000000000");
  expect(fields[fieldNames[14]][1]).toBe("750");
});

it("holds multiline components and copied private identifiers before writing widgets", async () => {
  const { fillForm88152026OrdinaryCandidate } = await readCandidate();
  const template = await readFile(blank);
  const multiline: Array<(input: ReturnType<typeof annualInput>) => void> = [
    input => {
      input.taxpayer.primary.firstName = "Jane\nMiddle";
      input.form8815.educationExpenses[0].beneficiaryName = "Jane\nMiddle Doe";
    },
    input => {
      input.taxpayer.primary.lastName = "Middle\tDoe";
      input.form8815.educationExpenses[0].beneficiaryName = "Jane Middle Doe";
    },
    input => { input.form8815.educationExpenses[0].beneficiaryName = "Jane\u2028Doe"; },
    input => { input.form8815.educationExpenses[0].institutionName = "Fictional\u2029College"; },
  ];
  const privateText: Array<(input: ReturnType<typeof annualInput>) => void> = [
    input => { input.form8815.educationExpenses[0].institutionAddress += ` ${input.taxpayer.primary.ssn}`; },
    input => { input.form8815.educationExpenses[0].institutionAddress += " 123.45 6789"; },
    input => { input.form8815.educationExpenses[0].institutionAddress += " 123\u00ad45\u00ad6789"; },
    input => { input.form8815.educationExpenses[0].institutionName += " 120000017"; },
    input => { input.form8815.educationExpenses[0].institutionName += " private-treasury-account"; },
    input => { input.form8815.educationExpenses[0].institutionName += " PRIVATE-SERIES-I-IDENTIFIER"; },
    input => { input.form8815.educationExpenses[0].institutionName += " PRIVATE-TREASURY-REDEMPTION"; },
    input => { input.form8815.educationExpenses[0].institutionName += " PRIVATE-TUITION-RECEIPT"; },
    input => {
      input.taxpayer.primary.lastName += ` ${input.taxpayer.primary.ssn}`;
      input.form8815.educationExpenses[0].beneficiaryName = `Jane ${input.taxpayer.primary.lastName}`;
    },
  ];
  for (const { change, error } of [...multiline.map(change => ({ change, error: /single line/iu })),
    ...privateText.map(change => ({ change, error: /private identifier/iu }))]) {
    const input = annualInput();
    change(input);
    await expect.soft(fillForm88152026OrdinaryCandidate(input, template, magiWorkpaper()).then(() => true)).rejects.toThrow(error);
  }
  const input = annualInput();
  const expense = input.form8815.educationExpenses[0];
  expense.institutionAddress = "123 College Rd, Seattle, WA 98101-6789";
  const result = await fillForm88152026OrdinaryCandidate(input, template, magiWorkpaper());
  const saved = inspect(await result.document.save());
  expect(saved.widgets[3]).toEqual([fieldNames[3], rects[3],
    `Fictional College\n${expense.institutionAddress}`, ["Fictional College", expense.institutionAddress]]);
});

it("holds copied private identifiers from the companion inventory", async () => {
  const { fillForm88152026OrdinaryCandidate } = await readCandidate();
  const template = await readFile(blank);
  const input = annualInput();
  const expense = input.form8815.educationExpenses[0];
  const address = expense.institutionAddress;
  const references = ["PRIVATE-SCHEDULE-B-ORIGINAL", "12-3111411"] as const;
  for (const privateValue of ["private-schedule-b-original", "123111411", input.taxpayer.primary.ssn]) {
    expense.institutionAddress = `${address} ${privateValue}`;
    await expect.soft(fillForm88152026OrdinaryCandidate(input, template, magiWorkpaper(), references).then(() => true)).rejects.toThrow(/private identifier/iu);
  }
  expense.institutionAddress = address;
  const result = await fillForm88152026OrdinaryCandidate(input, template, magiWorkpaper(), references);
  expect(result.scheduleBLine3.toFixed()).toBe("900");
});

it("keeps final candidate bytes outside review and filing registration", async () => {
  const { FORM_8815_2026_CANDIDATE } = await readCandidate();
  const template = await readFile(blank);
  expect(FORM_8815_2026_CANDIDATE).toMatchObject({
    sourceUrl: "https://www.irs.gov/pub/irs-pdf/f8815.pdf", annualSourceUrl: "https://www.irs.gov/pub/irs-prior/f8815--2026.pdf",
    sourceRevision: "Created 5/7/26", postedDate: "2026-11-30", sha256, byteLength: 62835,
    exportsEnabled: false, filingQualified: false, reviewStatus: "independent-review-pending",
  });
  expect(Object.hasOwn(REVIEW_TEMPLATE_PACKS, 2026)).toBe(false);
  expect(PDF_MAPPING_PACKS[2026]).toMatchObject({ reviewAvailable: false, filingQualified: false });
  expect(() => assertReviewTemplateBytes("f8815.pdf", template, 2026)).toThrow(/No qualified review/iu);
  expect(() => assertReviewTemplateBytes("f8815.pdf", template, 2025)).toThrow(/No registered review template|Unreviewed template revision/iu);
  expect(() => assertPdfExportAllowed(2026, 2026, "review")).toThrow(/No qualified review/iu);
  expect(() => assertPdfExportAllowed(2026, 2026, "filing")).toThrow(/unavailable/iu);
});
