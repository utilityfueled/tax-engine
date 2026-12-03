import { expect, it } from "vitest";
import { calculateFederalTax, federalRetirementCalculationDate, reportedFederalRetirementResult } from "@/engine/federal";
import { fillForm1040 } from "@/pdf/mappings/2025/fill-form-1040";
import { ohioMoverFixture } from "../fixtures/oh-mover-official-review";
import { retireeShape } from "../fixtures/oh-retiree-official-review";
import { printed1040Amount, printedRows } from "./printed-page-text";

it("carries the printed taxable IRA and pension lines into total income and AGI", async () => {
  // Spec: spec/federal/form-1040.yaml#9-retirement-line-rounding
  for (const [amount, secondIsIra, line4b, line5b, total] of [
    ["4000.40", true, "4000", "4000", "8000"],
    ["4000.40", false, "", "8001", "8001"],
    ["4000.60", true, "4001", "4001", "8002"],
  ] as const) {
    const example = ohioMoverFixture({ ...retireeShape, balanceDue: undefined,
      pension: { gross: amount, ohioWithheld: "0", federalWithheld: "0" } });
    const pension = example.form1099R[0]!;
    const input = { ...example, form1099R: [pension, { ...pension, payerTin: "90-7000710", iraSepSimple: secondIsIra, iraBasisConfirmedZero: true }] };
    const exact = calculateFederalTax(input);
    expect(exact.agi.toFixed()).toBe(amount === "4000.40" ? "8000.8" : "8001.2");
    const result = reportedFederalRetirementResult(input, exact);
    expect(reportedFederalRetirementResult(input, result)).toBe(result);
    const document = await fillForm1040(input, result, "forms/blank/2025/f1040.pdf");
    document.getForm().flatten();
    const [front, back] = await printedRows(await document.save(), [1,2]);
    for (const [line, expected] of [["4b",line4b],["5b",line5b],["9",total],["11a",total]] as const) {
      expect(printed1040Amount(front, line), line).toBe(expected);
    }
    expect(printed1040Amount(back, "11b")).toBe(total);
    expect(result.agi.toFixed()).toBe(total);
  }
});


it("uses the reported IRA and pension lines on Form 8582 before allocating the passive loss", async () => {
  // Spec: spec/federal/form-1040.yaml#9-retirement-line-rounding
  const { simpleW2Fixture } = await import("../fixtures/simple-w2");
  const { fillForm8582, FORM_8582_FIELDS } = await import("@/pdf/fill-form-8582");
  const { buildOhioResidentReturnInput } = await import("@/engine/state/oh-input-adapter");
  const { TaxYearInputSchema } = await import("@/models/inputs");
  for (const [secondIsIra, expectedMagi, allowedLoss, expectedAgi] of [
    [true, "149999", "1", "149998"], [false, "150000", "0", "150000"],
  ] as const) {
    const wages = "141999";
    const retiree = ohioMoverFixture({ ...retireeShape, balanceDue: undefined,
      pension: { gross: "4000.49", ohioWithheld: "0", federalWithheld: "0" } });
    const pension = retiree.form1099R[0]!;
    const input = TaxYearInputSchema.parse({ ...simpleW2Fixture,
      taxpayer: { ...simpleW2Fixture.taxpayer, primary: { ...simpleW2Fixture.taxpayer.primary, dateOfBirth: "1961-05-16" } },
      w2s: [{ ...simpleW2Fixture.w2s[0], wages, socialSecurityWages: wages, medicareWages: wages }],
      form1099R: [pension, { ...pension, payerTin: "90-7000710", iraSepSimple: secondIsIra, iraBasisConfirmedZero: true }],
      rentalProperties: [{ description: "Fictional rental", rents: "0", otherExpenses: "1000", propertyType: "single_family", rentalDays: 365, personalUseDays: 0, isActiveParticipant: true }],
    });
    const exact = calculateFederalTax(input);
    const reported = calculateFederalTax(input, { retirementIncomeReporting: "whole-dollars" });
    expect(reported.form8582?.modifiedAgi.toFixed()).toBe(expectedMagi);
    expect(reported.form8582?.allowedLoss.toFixed()).toBe(allowedLoss);
    expect(reported.agi.toFixed()).toBe(expectedAgi);
    expect(exact.agi.toFixed()).toBe("149999.98");
    const doc = await fillForm8582(input, exact, "forms/blank/2025/f8582.pdf");
    expect(doc.getForm().getTextField(FORM_8582_FIELDS.line6).getText()?.replaceAll(",", "")).toBe(expectedMagi);
    expect(buildOhioResidentReturnInput(input, exact).federalAgi.toString()).toBe(expectedAgi);
  }
});


it("checks the original Ohio retirement amount before transferring the reported federal AGI", async () => {
  // Spec: spec/federal/form-1040.yaml#9-retirement-line-rounding
  const { prepareOhioResidencyReview, resolveOhioResidencyReview } = await import("@/engine/state/oh-residency-source");
  const { buildOhioResidentReturnInput } = await import("@/engine/state/oh-input-adapter");
  const { redactReviewIdentifiers } = await import("@/pdf/redact-review-identifiers");
  const input = ohioMoverFixture(retireeShape);
  const exact = calculateFederalTax(input, {asOfDate: "2026-04-09"});
  expect(exact.agi.toFixed()).toBe("52137.84");
  const reported = reportedFederalRetirementResult(input, exact);
  expect(reported.agi.toFixed()).toBe("52138");
  expect(federalRetirementCalculationDate(input, reported)).toBe("2026-04-09");
  expect(() => reportedFederalRetirementResult(input, reported, {asOfDate: "2026-04-10"})).toThrow(/current/);
  const redacted = redactReviewIdentifiers(reported);
  expect(reportedFederalRetirementResult(redactReviewIdentifiers(input), redacted)).toBe(redacted);
  const otherSsn = {...input, taxpayer: {...input.taxpayer, primary: {...input.taxpayer.primary, ssn: "900-00-1234"}}};
  expect(redactReviewIdentifiers(otherSsn)).toEqual(redactReviewIdentifiers(input));
  expect(() => reportedFederalRetirementResult(redactReviewIdentifiers(otherSsn), redacted)).toThrow(/current/);
  const changedIdentity = {...input, taxpayer: {...input.taxpayer, primary: {...input.taxpayer.primary, lastName: "Changed"}}};
  expect(() => reportedFederalRetirementResult(changedIdentity, reported)).toThrow(/current|stale/);
  expect(() => reportedFederalRetirementResult(input, {...reported, totalTax: reported.totalTax.plus(1)})).toThrow(/current|stale/);
  const { fillForm8582 } = await import("@/pdf/fill-form-8582");
  await expect(fillForm8582(changedIdentity, reported, "forms/blank/2025/f8582.pdf")).rejects.toThrow(/current|stale/);
  await expect(fillForm8582(input, {...exact, retirementIncomeReporting: "whole-dollars"}, "forms/blank/2025/f8582.pdf")).rejects.toThrow(/current|stale/);
  const token = prepareOhioResidencyReview(input);
  expect(resolveOhioResidencyReview(redactReviewIdentifiers(input), redactReviewIdentifiers(reported), token)).toEqual(input);
  expect(buildOhioResidentReturnInput(input, reported).federalAgi.toString()).toBe("52138");
  expect(() => resolveOhioResidencyReview(input, {...reported, agi: reported.agi.plus(1)}, token)).toThrow(/current|stale/);
  expect(() => reportedFederalRetirementResult(input, {...exact, totalTax: exact.totalTax.plus(1)})).toThrow(/differs/);
});


it("replays a fractional pension and district tax estimates once through the federal Schedule A source path", async () => {
  // Spec: spec/federal/form-1040.yaml#9-retirement-line-rounding
  const { retireeFixture, crestline } = await import("../fixtures/oh-sd-100-non-wage-income");
  const { schoolDistrictEstimatedFixture, bindSchoolDistrictFixture } = await import("../fixtures/oh-school-district-sources");
  const input = retireeFixture(crestline, "42130.49");
  const payments = schoolDistrictEstimatedFixture().ohioSchoolDistrict.payments;
  input.ohioSchoolDistrict.payments.paymentRows = payments.paymentRows;
  input.ohioSchoolDistrict.payments.account.estimatedPaymentsCredited = "400";
  bindSchoolDistrictFixture(input);
  const exact = calculateFederalTax(input);
  expect(exact.agi.toFixed()).toBe("42130.49");
  const reported = reportedFederalRetirementResult(input, exact);
  expect(reported.agi.toFixed()).toBe("42130");
  expect(reported.itemizedDeductions.toFixed()).toBe(exact.itemizedDeductions.toFixed());
  // Three $100 estimates were paid in 2025. The last was paid in January 2026.
  expect(reported.allLines.find(row => row.form === "SALT Income Tax WS" && row.line === "OH-SD-100")?.value.toFixed()).toBe("300");
});
