// Specs: spec/federal/schedule-1-a-return.yaml, spec/federal/schedule-1-a.yaml and spec/federal/schedule-1-a-sources.yaml.
import { assert, expect, it, vi } from "vitest";
import { TaxYearInputSchema } from "@/models/inputs.js";
import { calculateFederalTax } from "@/engine/federal.js";
import { calculateFederalTax as calculatePublicFederalTax, parseInput } from "@/index.js";
import { tipFacts } from "../fixtures/form4137.js";
import { scheduleCSourceFixture } from "../fixtures/schedule-c-source-facts.js";
import { simpleW2Fixture } from "../fixtures/simple-w2.js";
import { assignedVehicleLoanEvidence } from "../fixtures/schedule-1-a-vli-assignment.js";
import { necTipOriginalCommitment, w2TipOriginalCommitment } from "@/utils/compensation-tip-allocation.js";

// Draft constants are injected only for current-law integration tests. The
// production2026 rule pack remains incomplete and unavailable.
vi.mock("@/models/constants.js", async importOriginal => {
  const original = await importOriginal<typeof import("@/models/constants.js")>();
  const { FEDERAL_2026_CONSTANTS } = await import("@/models/federal-2026-indexed.js");
  return { ...original, getConstants: (year: number) => year === 2026 ? FEDERAL_2026_CONSTANTS : original.getConstants(year) };
});

function reportedTipInput(source: "w2" | "nec", year: 2025 | 2026, codes: string[], claim: string) {
  const [w2] = simpleW2Fixture.w2s;
  assert(w2);
  const qualified = { owner: "primary", occupationCode: "102", eligibleOccupation: true, voluntaryCashTips: true,
    lawfulActivity: true, meetsSstbRuleOrTransition: true };
  return {
    ...simpleW2Fixture,
    taxpayer: { ...simpleW2Fixture.taxpayer, taxYear: year, primary: {
      ...simpleW2Fixture.taxpayer.primary, employmentValidSsnIssuedByDueDate: true,
    } },
    w2s: [{ ...w2, taxYear: year, accountHolder: "primary", socialSecurityWages: "84500",
      socialSecurityTips: "500", allocatedTips: "0", box12CodeTP: "500", treasuryTippedOccupationCodes: codes }],
    ...(source === "nec" ? {
      form1099Nec: [{ taxYear: year, accountHolder: "primary", payer: "Fictional platform",
        nonemployeeCompensation: "10000", cashTips: "500", treasuryTippedOccupationCodes: codes }],
      scheduleC: { accountHolder: "primary", businessName: "Fictional service", grossReceipts: "10000", qbiMateriallyParticipated: true },
    } : {}),
    schedule1A: {
      sourceTaxYear: year, sourceReference: "Fictional original tip reports", sourceFactsConfirmed: true,
      allSourcesIncluded: true, primarySsnEligible: true, excludedPuertoRicoIncome: "0", form4563Exclusion: "0",
      vehicleLoans: [], seniorOwners: [], overtime: [],
      employeeTips: source === "w2" ? [{ ...qualified, employer: "Tech Corp", w2SourceIds: ["formW2:0"],
        reportingMethod: "w2", reportingSourceReference: "Fictional Box 12 TP", qualifiedW2Tips: claim, qualifiedForm4137Tips: "0" }] : [],
      businessTips: source === "nec" ? [{ ...qualified, businessName: "Fictional service", businessSourceId: "scheduleC",
        qualifiedReportedTips: claim, reportedTipSources: [{ sourceId: "form1099Nec:0", qualifiedTips: claim }] }] : [],
    },
  };
}

const replayReportedTips = (original: ReturnType<typeof reportedTipInput>) =>
  calculatePublicFederalTax(parseInput(JSON.parse(JSON.stringify(original))));

function mixedW2Commitment(original: ReturnType<typeof reportedTipInput>) {
  const [w2] = TaxYearInputSchema.parse(original).w2s;
  assert(w2);
  return w2TipOriginalCommitment(w2);
}

it("excludes 2026 W-2 tips when Box 14b reports only code 000 in public replay", () => {
  const supported = reportedTipInput("w2", 2026, ["000", "102"], "250");
  const mixedClaim = supported.schedule1A.employeeTips[0];
  assert(mixedClaim);
  Object.assign(mixedClaim, { mixedW2TipAllocations: [{
    sourceId: "formW2:0", originalCommitment: mixedW2Commitment(supported), sourceReference: "2026 employer tip ledger", qualifiedTips: "250", nonqualifyingTips: "250",
  }] });
  const mixed = replayReportedTips(supported);
  const unclaimed = replayReportedTips(reportedTipInput("w2", 2026, ["000"], "0"));
  expect(mixed.schedule1A?.tipsDeduction.toFixed()).toBe("250");
  expect(unclaimed.schedule1A?.tipsDeduction.toFixed()).toBe("0");
  expect(unclaimed.agi.toFixed()).toBe("85000");
  expect(replayReportedTips(reportedTipInput("w2", 2025, ["000"], "500")).schedule1A?.tipsDeduction.toFixed()).toBe("500");
  expect(() => replayReportedTips(reportedTipInput("w2", 2026, ["000"], "500"))).toThrow(/qualified employee tips.*reported source/i);

  const independentForm4137 = reportedTipInput("w2", 2026, ["000"], "0");
  const ledger = tipFacts("primary", "518", "18", "0", 0);
  const [employer] = ledger.sourceFacts.employers;
  const [form4137Claim] = independentForm4137.schedule1A.employeeTips;
  assert(employer && form4137Claim);
  ledger.sourceFacts.sourceTaxYear = 2026;
  Object.assign(employer, { employerName: "Tech Corp", tipsReportedToEmployer: "500" });
  Object.assign(form4137Claim, { form4137EmployerSourceId: employer.sourceId, qualifiedForm4137Tips: "18" });
  const withLedger = { ...independentForm4137, form4137ByOwner: { primary: ledger } };
  expect(replayReportedTips(withLedger).schedule1A?.tipsDeduction.toFixed()).toBe("18");

  const split = reportedTipInput("w2", 2026, ["000"], "400");
  const [firstW2] = split.w2s;
  const [employeeClaim] = split.schedule1A.employeeTips;
  assert(firstW2 && employeeClaim);
  split.w2s.push({ ...firstW2, wages: "20000", socialSecurityWages: "19600", socialSecurityTips: "400",
    socialSecurityWithheld: "1240", medicareWages: "20000", medicareWithheld: "290", federalWithheld: "2000",
    box12CodeTP: "400", treasuryTippedOccupationCodes: ["102"] });
  employeeClaim.w2SourceIds.push("formW2:1");
  expect(replayReportedTips(split).schedule1A?.tipsDeduction.toFixed()).toBe("400");
  employeeClaim.qualifiedW2Tips = "400.01";
  expect(() => replayReportedTips(split)).toThrow(/qualified employee tips.*reported source/i);
});

it("keeps already reported nonqualifying W-2 tips out of Form 4137 claims", () => {
  for (const reportingMethod of ["w2", "form4137"] as const) {
    const input = reportedTipInput("w2", 2026, ["000", "102"], reportingMethod === "w2" ? "250" : "0");
    const ledger = tipFacts("primary", "518", "18", "0", 0);
    const [employer] = ledger.sourceFacts.employers;
    const [claim] = input.schedule1A.employeeTips;
    assert(employer && claim);
    ledger.sourceFacts.sourceTaxYear = 2026;
    Object.assign(employer, { employerName: "Tech Corp", tipsReportedToEmployer: "500" });
    const allocation = { sourceId: "formW2:0", originalCommitment: mixedW2Commitment(input), sourceReference: "Actual dated tip record", qualifiedTips: "250", nonqualifyingTips: "250" };
    Object.assign(claim, { reportingMethod, form4137EmployerSourceId: employer.sourceId, qualifiedForm4137Tips: "518", mixedW2TipAllocations: [allocation] });
    const withLedger = { ...input, form4137ByOwner: { primary: ledger } };
    expect(() => replayReportedTips(withLedger)).toThrow(/Form 4137.*nonqualifying/i);
    claim.qualifiedForm4137Tips = "268";
    expect(replayReportedTips(withLedger).schedule1A?.tipsDeduction.toFixed()).toBe("268");
    claim.qualifiedForm4137Tips = "0";
    expect(replayReportedTips(withLedger).schedule1A?.tipsDeduction.toFixed()).toBe(reportingMethod === "w2" ? "250" : "0");

    const [w2] = input.w2s;
    assert(w2);
    w2.treasuryTippedOccupationCodes = ["000"];
    Object.assign(claim, { qualifiedW2Tips: "0", qualifiedForm4137Tips: "518", mixedW2TipAllocations: undefined });
    expect(() => replayReportedTips(withLedger)).toThrow(/Form 4137.*nonqualifying/i);
    claim.qualifiedForm4137Tips = "18";
    expect(replayReportedTips(withLedger).schedule1A?.tipsDeduction.toFixed()).toBe("18");
    w2.box12CodeTP = "501";
    expect(() => replayReportedTips(withLedger)).toThrow(/Form 4137.*reconcile/i);
    claim.qualifiedForm4137Tips = "17";
    expect(replayReportedTips(withLedger).schedule1A?.tipsDeduction.toFixed()).toBe("17");
    w2.box12CodeTP = "500";
    input.w2s.push({ ...w2, wages: "1", socialSecurityWages: "1", socialSecurityWithheld: "0", medicareWages: "1", medicareWithheld: "0", federalWithheld: "0",
      box12CodeTP: "0", socialSecurityTips: "0", treasuryTippedOccupationCodes: [] });
    claim.w2SourceIds.push("formW2:1");
    employer.w2SourceIds.push("formW2:1");
    claim.qualifiedForm4137Tips = "18";
    expect(replayReportedTips(withLedger).schedule1A?.tipsDeduction.toFixed()).toBe("18");
  }
});

it("holds the reported portion of Form 4137 when its linked W-2 tip facts are unknown", () => {
  const input = reportedTipInput("w2", 2026, ["102"], "0");
  const ledger = tipFacts("primary", "518", "18", "0", 0);
  const [employer] = ledger.sourceFacts.employers;
  const [claim] = input.schedule1A.employeeTips;
  const [original] = input.w2s;
  assert(employer && claim && original);
  ledger.sourceFacts.sourceTaxYear = 2026;
  Object.assign(employer, { employerName: "Tech Corp", tipsReportedToEmployer: "500" });
  Object.assign(claim, { reportingMethod: "form4137", form4137EmployerSourceId: employer.sourceId, qualifiedForm4137Tips: "518" });
  const calculate = (w2: unknown) => calculatePublicFederalTax(parseInput({ ...input, w2s: [w2], form4137ByOwner: { primary: ledger } }));
  expect(calculate(original).schedule1A?.tipsDeduction.toFixed()).toBe("518");
  for (const w2 of [{ ...original, treasuryTippedOccupationCodes: undefined }, { ...original, box12CodeTP: undefined }]) {
    claim.qualifiedForm4137Tips = "518";
    expect(() => calculate(w2)).toThrow(/Form 4137.*(reconcile|uncertain)/i);
    claim.qualifiedForm4137Tips = "18";
    expect(calculate(w2).schedule1A?.tipsDeduction.toFixed()).toBe("18");
  }
});

it("requires actual allocations for positive claims from mixed 2026 W-2 originals", () => {
  const input = reportedTipInput("w2", 2026, ["000", "102"], "500");
  const claim = input.schedule1A.employeeTips[0];
  assert(claim);
  expect(() => replayReportedTips(input)).toThrow(/mixed W-2.*separately documented/i);
  expect(replayReportedTips(reportedTipInput("w2", 2026, ["102"], "500")).schedule1A?.tipsDeduction.toFixed()).toBe("500");
  expect(replayReportedTips(reportedTipInput("w2", 2025, ["000", "102"], "500")).schedule1A?.tipsDeduction.toFixed()).toBe("500");
  expect(replayReportedTips(reportedTipInput("w2", 2026, ["000", "102"], "0")).schedule1A?.tipsDeduction.toFixed()).toBe("0");

  const allocation = { sourceId: "formW2:0", originalCommitment: mixedW2Commitment(input), sourceReference: "Actual dated pay and tip ledger", qualifiedTips: "299.25", nonqualifyingTips: "200.75" };
  Object.assign(claim, { mixedW2TipAllocations: [allocation] });
  expect(() => replayReportedTips(input)).toThrow(/mixed W-2.*separately documented/i);
  claim.qualifiedW2Tips = "299.25";
  const verified = replayReportedTips(input);
  expect(verified.allLines.find(line => line.form === "Schedule1-A Source Worksheet" && line.line.startsWith("employee:"))?.value.toFixed()).toBe("299.25");
  expect(verified.schedule1A?.tipsDeduction.toFixed()).toBe("299");
  expect(verified.agi.toFixed()).toBe("85000");
  expect(verified.allLines.find(line => line.form === "1040" && line.line === "13a")?.value.toFixed()).toBe("299");
  expect(() => replayReportedTips({ ...input, w2s: input.w2s.map(w2 => ({ ...w2, wages: "85001" })) })).toThrow(/mixed W-2.*original changed/i);

  const knownZero = { ...claim, qualifiedW2Tips: "0", mixedW2TipAllocations: [{ ...allocation, qualifiedTips: "0", nonqualifyingTips: "500" }] };
  expect(replayReportedTips({ ...input, schedule1A: { ...input.schedule1A, employeeTips: [knownZero] } }).schedule1A?.tipsDeduction.toFixed()).toBe("0");

  for (const invalid of [
    [allocation, allocation],
    [{ ...allocation, sourceId: "formW2:1" }],
    [{ ...allocation, sourceReference: "" }],
    [{ ...allocation, nonqualifyingTips: "200.74" }],
    [{ ...allocation, qualifiedTips: "500", nonqualifyingTips: "0" }],
    [{ ...allocation, qualifiedTips: "299.251", nonqualifyingTips: "200.749" }],
  ]) {
    expect(() => replayReportedTips({ ...input, schedule1A: { ...input.schedule1A, employeeTips: [{ ...claim, mixedW2TipAllocations: invalid }] } })).toThrow();
  }
});

it("excludes 2026 NEC tips when Box 1c reports only code 000 in public replay", () => {
  const mixed = replayReportedTips(reportedTipInput("nec", 2026, ["102"], "250"));
  const unclaimed = replayReportedTips(reportedTipInput("nec", 2026, ["000"], "0"));
  expect(mixed.schedule1A?.tipsDeduction.toFixed()).toBe("250");
  expect(unclaimed.schedule1A?.tipsDeduction.toFixed()).toBe("0");
  expect(unclaimed.agi.eq(mixed.agi)).toBe(true);
  assert(unclaimed.form8995 && mixed.form8995);
  expect(unclaimed.form8995.qbiDeduction.minus(mixed.form8995.qbiDeduction).toFixed()).toBe("50");
  expect(replayReportedTips(reportedTipInput("nec", 2025, ["000"], "500")).schedule1A?.tipsDeduction.toFixed()).toBe("500");
  expect(() => replayReportedTips(reportedTipInput("nec", 2026, ["000"], "500"))).toThrow(/business tips.*reported cash tips/i);
});

it("requires actual allocations for positive claims from mixed 2026 NEC originals", () => {
  const input = reportedTipInput("nec", 2026, ["000", "102"], "500");
  expect(() => replayReportedTips(input)).toThrow(/mixed.*separately documented/i);
  const [original] = TaxYearInputSchema.parse(input).form1099Nec;
  const [business] = input.schedule1A.businessTips;
  const [report] = business?.reportedTipSources ?? [];
  assert(original && business && report);
  const proof = { originalCommitment: necTipOriginalCommitment(original), sourceReference: "Actual customer tip ledger",
    qualifiedTips: "299.25", nonqualifyingTips: "200.75" };
  const withClaim = (qualifiedTips: string, mixedNecTipAllocation?: typeof proof) => ({ ...input, schedule1A: { ...input.schedule1A,
    businessTips: [{ ...business, qualifiedReportedTips: qualifiedTips, reportedTipSources: [{ ...report, qualifiedTips, mixedNecTipAllocation }] }],
  } });
  const zero = replayReportedTips(withClaim("0"));
  expect(zero.schedule1A?.tipsDeduction.toFixed()).toBe("0");
  expect(replayReportedTips(withClaim("0", { ...proof, qualifiedTips: "0", nonqualifyingTips: "500" })).schedule1A?.tipsDeduction.toFixed()).toBe("0");
  expect(replayReportedTips(reportedTipInput("nec", 2025, ["000", "102"], "500")).schedule1A?.tipsDeduction.toFixed()).toBe("500");
  expect(() => replayReportedTips(withClaim("299.26", proof))).toThrow(/mixed.*separately documented/i);
  const documented = withClaim("299.25", proof);
  const verified = replayReportedTips(documented);
  expect(verified.allLines.find(line => line.form === "Schedule1-A Source Worksheet" && line.line === "business:scheduleC")?.value.toFixed()).toBe("299.25");
  expect(verified.allLines.find(line => line.form === "1040" && line.line === "13a")?.value.toFixed()).toBe("299");
  expect(verified.agi.eq(zero.agi)).toBe(true);
  expect(verified.allLines.find(line => line.form === "Sched SE" && line.line === "12")?.value.toFixed())
    .toBe(zero.allLines.find(line => line.form === "Sched SE" && line.line === "12")?.value.toFixed());
  expect(verified.form8995?.qbiDeduction.lt(zero.form8995!.qbiDeduction)).toBe(true);
  expect(() => replayReportedTips({ ...documented, form1099Nec: [{ ...original, payer: "Different original payer" }] })).toThrow(/original changed/i);
  expect(() => replayReportedTips({ ...documented, form1099Nec: [{ ...original, treasuryTippedOccupationCodes: ["102"] }] })).toThrow(/only for its original mixed report/i);
  expect(() => replayReportedTips({ ...documented, form1099Nec: [{ ...original, qualifiedOvertimeCompensation: "9500.01" }] })).toThrow(/same gross compensation source/i);
  const [documentedBusiness] = documented.schedule1A.businessTips;
  assert(documentedBusiness);
  expect(() => replayReportedTips({ ...documented, schedule1A: { ...documented.schedule1A,
    businessTips: [{ ...documentedBusiness, reportedTipSources: [...documentedBusiness.reportedTipSources, ...documentedBusiness.reportedTipSources] }],
  } })).toThrow(/duplicate business tip information-return source/i);
  for (const change of [{ sourceReference: "" }, { nonqualifyingTips: "200.74" }, { qualifiedTips: "500", nonqualifyingTips: "0" },
    { qualifiedTips: "299.251", nonqualifyingTips: "200.749" }]) {
    expect(() => replayReportedTips(withClaim("299.25", { ...proof, ...change }))).toThrow();
  }
  expect(replayReportedTips({ ...documented, scheduleC: { ...input.scheduleC, expenses: { advertising: "9900" } } })
    .allLines.find(line => line.form === "Schedule1-A Source Worksheet" && line.line === "business:scheduleC")?.value.toFixed()).toBe("100");
});

function miscOvertimeInput(year = 2026, business = false) {
  return TaxYearInputSchema.parse({
    ...simpleW2Fixture,
    taxpayer: { ...simpleW2Fixture.taxpayer, taxYear: year, primary: {
      ...simpleW2Fixture.taxpayer.primary, employmentValidSsnIssuedByDueDate: true,
    } },
    w2s: [{ ...simpleW2Fixture.w2s[0], taxYear: year, accountHolder: "primary" }],
    form1099Misc: [{
      payer: "Fictional payer", payerTin: "90-2911640", accountReference: "Statement account 1214",
      sourceId: "Fictional original MISC", taxYear: year, accountHolder: "primary", otherIncome: "1000",
      ...(year === 2026 ? { sourceFormRevision: "2026-12", qualifiedOvertimeCompensation: "200", cashTips: "0" } : {}),
    }],
    ...(business ? { scheduleC: {
      businessName: "Fictional solo business", ein: "90-2911641", accountHolder: "primary",
      grossReceipts: "1000", allInvestmentAtRisk: true,
    } } : {}),
    schedule1A: {
      sourceTaxYear: year, sourceReference: "Fictional payer records", sourceFactsConfirmed: true,
      allSourcesIncluded: true, primarySsnEligible: true, excludedPuertoRicoIncome: "0", form4563Exclusion: "0",
      employeeTips: [], businessTips: [], vehicleLoans: [], seniorOwners: [],
      overtime: [{ owner: "primary", qualifiedPremium: "200", reportedCompensation: "1000", requiredByFlsa: true,
        compensationSourceId: "form1099Misc:0", reportingSourceReference: "Fictional overtime premium record" }],
    },
  });
}

it("holds positive 2026 MISC overtime without verified Box 3 income classification", () => {
  for (const withBusiness of [false, true]) {
    const input = miscOvertimeInput(2026, withBusiness);
    expect(() => calculateFederalTax(input)).toThrow(/1099-MISC overtime.*Box 3 income classification/u);
  }
  const direct = miscOvertimeInput();
  direct.schedule1A!.overtime[0]!.compensationSourceId = " form1099Misc:0 ";
  expect(() => calculateFederalTax(direct)).toThrow(/1099-MISC overtime.*Box 3 income classification/u);
});

it("preserves unclaimed 2026 MISC Box 14 and the 2025 MISC overtime transition", () => {
  const input = miscOvertimeInput();
  const facts = input.schedule1A!;
  const original = facts.overtime[0]!;
  const baseline = calculateFederalTax({ ...input, form1099Misc: [], schedule1A: undefined });
  const bareBox14 = calculateFederalTax({ ...input, schedule1A: undefined });
  expect(bareBox14.agi.minus(baseline.agi).toFixed()).toBe("1000");
  for (const overtime of [[], [{ ...original, requiredByFlsa: false }], [{ ...original, qualifiedPremium: "0" }]]) {
    const unclaimed = calculateFederalTax({ ...input, schedule1A: { ...facts, overtime } });
    expect(unclaimed.agi.eq(bareBox14.agi)).toBe(true);
    expect(unclaimed.schedule1A?.overtimeDeduction.toFixed()).toBe("0");
  }
  expect(calculateFederalTax(miscOvertimeInput(2025)).schedule1A?.overtimeDeduction.toFixed()).toBe("200");
});

function originalVehicleLoanInput(acquiredDate: string, loanOriginationDate: string, box3a?: string, interestPaid = "900", year = 2026) {
  return TaxYearInputSchema.parse({
    ...simpleW2Fixture,
    taxpayer: { ...simpleW2Fixture.taxpayer, taxYear: year },
    schedule1A: {
      sourceTaxYear: year, sourceReference: "Complete original lender and purchase records",
      sourceFactsConfirmed: true, allSourcesIncluded: true, primarySsnEligible: true,
      excludedPuertoRicoIncome: "0", form4563Exclusion: "0", employeeTips: [], businessTips: [], overtime: [], seniorOwners: [],
      vehicleLoans: [{
        owner: "primary", sourceTaxYear: year, sourceReference: "Original purchase and payment ledger",
        lenderName: "Fictional lender", loanAccountReference: "loan-1", borrowerQualificationConfirmed: true,
        vin: "1HGCM82633A004352", acquiredDate, loanOriginationDate,
        interestPaid, businessInterestDeducted: "0", nonqualifyingInterest: "0", firstLien: true,
        originalUse: true, finalAssemblyUnitedStates: true, personalUse: true, vehicleType: "car",
        grossVehicleWeightRating: 4000, relatedParty: false, lease: false, fleet: false, salvageOrScrap: false, refinanced: false,
        form1098Vli: box3a === undefined ? undefined : {
          taxYear: year, sourceReference: "Fictional Copy B", factsConfirmed: true, corrected: false, payer: "primary",
          lenderName: "Fictional lender", loanAccountReference: "loan-1", vin: "1HGCM82633A004352",
          originationDate: box3a, lenderAcquisitionDate: null, reportedInterest: interestPaid, directThirdPartyInterest: "0",
          reimbursedBorrowerInterest: "0", priorYearInterestRefund: "0", originalUseChecked: true, usAssemblyChecked: true,
        },
      }],
    },
  });
}

function scheduleCVehicleInterestInput(year: 2025 | 2026) {
  const input = scheduleCSourceFixture(year);
  const [w2] = simpleW2Fixture.w2s;
  assert(w2);
  input.w2s = [{
    ...w2, taxYear: year, accountHolder: "primary", wages: "20000",
    socialSecurityWages: "20000", socialSecurityTips: "0", socialSecurityWithheld: "1240",
    medicareWages: "20000", medicareWithheld: "290",
  }];
  const loanDate = "2025-12-29";
  const { schedule1A } = originalVehicleLoanInput(loanDate, loanDate, year === 2026 ? loanDate : undefined, "900", year);
  assert(schedule1A);
  return { ...input, schedule1A };
}

it("holds same-owner 2026 Schedule C and Schedule 1-A vehicle interest without a linked loan allocation", () => {
  const combined = scheduleCVehicleInterestInput(2026);
  const scheduleCInterest = combined.scheduleC?.sourceFacts?.interest;
  const [loan] = combined.schedule1A.vehicleLoans;
  assert(scheduleCInterest?.vehicleLoanInterest && loan);
  const businessOnly = calculatePublicFederalTax({ ...combined, schedule1A: undefined });
  expect(businessOnly.allLines.find(row => row.form === "Sched C" && row.line === "16b")?.value.toFixed(2)).toBe("200.20");
  expect.soft(() => calculatePublicFederalTax(combined)).toThrow(/vehicle interest.*loan-level reconciliation/u);

  loan.businessInterestDeducted = scheduleCInterest.vehicleLoanInterest;
  expect.soft(() => calculatePublicFederalTax(combined)).toThrow(/vehicle interest.*loan-level reconciliation/u);

  loan.personalUse = false;
  expect(calculatePublicFederalTax(combined).schedule1A?.vehicleInterestDeduction.toFixed()).toBe("0");

  loan.personalUse = true;
  loan.businessInterestDeducted = "0";
  scheduleCInterest.vehicleLoanInterest = "0";
  scheduleCInterest.otherInterest = "699.90";
  expect(calculatePublicFederalTax(combined).schedule1A?.vehicleInterestDeduction.toFixed()).toBe("900");
});

it("preserves separately owned 2026 vehicle interest claims and the prior-year treatment", () => {
  const joint = scheduleCVehicleInterestInput(2026);
  joint.taxpayer.filingStatus = "married_filing_jointly";
  joint.taxpayer.spouse = { firstName: "Taylor", lastName: "Source", ssn: "000-00-0014", dateOfBirth: "1991-04-21" };
  const [loan] = joint.schedule1A.vehicleLoans;
  assert(loan?.form1098Vli);
  loan.owner = "spouse";
  loan.form1098Vli.payer = "spouse";
  expect(calculatePublicFederalTax(joint).schedule1A?.vehicleInterestDeduction.toFixed()).toBe("900");

  const vin = "1HGCM82633A004353";
  const loanAccountReference = "loan-2";
  const businessOwnerLoan = {
    ...loan, owner: "primary" as const, vin, loanAccountReference, personalUse: false,
    form1098Vli: { ...loan.form1098Vli, payer: "primary" as const, vin, loanAccountReference },
  };
  joint.schedule1A.vehicleLoans.push(businessOwnerLoan);
  expect(calculatePublicFederalTax(joint).schedule1A?.vehicleInterestDeduction.toFixed()).toBe("900");

  businessOwnerLoan.personalUse = true;
  businessOwnerLoan.interestPaid = "200.20";
  businessOwnerLoan.form1098Vli.reportedInterest = "200.20";
  businessOwnerLoan.businessInterestDeducted = "200.20";
  expect(calculatePublicFederalTax(joint).schedule1A?.vehicleInterestDeduction.toFixed()).toBe("900");

  const prior = scheduleCVehicleInterestInput(2025);
  const [priorLoan] = prior.schedule1A.vehicleLoans;
  assert(priorLoan);
  priorLoan.businessInterestDeducted = "200.20";
  expect(calculatePublicFederalTax(prior).schedule1A?.vehicleInterestDeduction.toFixed()).toBe("700");
});

function documentedMixedUseVehicleInterest() {
  const combined = scheduleCVehicleInterestInput(2026);
  const interest = combined.scheduleC?.sourceFacts?.interest;
  const expenses = combined.scheduleC?.expenses;
  const [originalLoan] = combined.schedule1A.vehicleLoans;
  assert(interest && expenses && originalLoan?.form1098Vli);
  interest.vehicleLoanInterest = "400";
  delete interest.reclassification;
  expenses.businessInterest = "1199.80";

  const loan = {
    ...originalLoan, interestPaid: "1000", businessInterestDeducted: "400",
    form1098Vli: { ...originalLoan.form1098Vli, reportedInterest: "1000" },
    scheduleCVehicleInterestAllocation: {
      borrower: "primary", lenderName: "Fictional lender", loanAccountReference: "loan-1",
      vin: originalLoan.vin, loanOriginationDate: originalLoan.loanOriginationDate,
      scheduleCInterestReference: interest.sourceReference, mileageLogReference: "Private reconciled mileage record", mileageTaxYear: 2026,
      businessMiles: "4000", personalMiles: "6000", totalMiles: "10000",
      expectedPersonalUseOverHalfAtOriginationConfirmed: true,
      completeUseAndSoleScheduleCVehicleConfirmed: true,
      sourceFactsConfirmed: true,
    },
  };
  return { ...combined, schedule1A: { ...combined.schedule1A, vehicleLoans: [loan] } };
}

it("reconciles the final Treasury same-loan vehicle interest example from 2026 sources", () => {
  const original = documentedMixedUseVehicleInterest();
  const result = calculatePublicFederalTax(TaxYearInputSchema.parse(original));
  const businessOnly = calculatePublicFederalTax(TaxYearInputSchema.parse({ ...original, schedule1A: undefined }));
  const line = (form: string, id: string) => result.allLines.find(row => row.form === form && row.line === id)?.value.toFixed();
  expect(line("Sched C", "16b")).toBe("400");
  expect(line("Schedule 1-A", "28(ii)")).toBe("400");
  expect(line("Schedule 1-A", "28(iii)")).toBe("600");
  expect(result.schedule1A?.vehicleInterestDeduction.toFixed()).toBe("600");
  expect(result.agi.eq(businessOnly.agi)).toBe(true);
  expect(JSON.stringify(result.allLines)).not.toMatch(/Private reconciled mileage record|1HGCM82633A004352|loan-1/u);
  original.schedule1A.vehicleLoans[0].scheduleCVehicleInterestAllocation.mileageTaxYear = 2025;
  expect(() => calculatePublicFederalTax(TaxYearInputSchema.parse(original))).toThrow(/mileageTaxYear/u);
});

function mixedUseMileageInterest(businessInterest: string) {
  const original = documentedMixedUseVehicleInterest();
  const interest = original.scheduleC?.sourceFacts?.interest;
  const [loan] = original.schedule1A.vehicleLoans;
  assert(original.scheduleC && interest && loan);
  Object.assign(interest, { mortgageInterest: "0", otherInterest: "0", vehicleLoanInterest: businessInterest });
  Object.assign(loan, { interestPaid: "12000", businessInterestDeducted: businessInterest });
  loan.form1098Vli.reportedInterest = "12000";
  Object.assign(loan.scheduleCVehicleInterestAllocation, { businessMiles: "3000", personalMiles: "7000" });
  const mileage = {
    taxYear: 2026, logReference: loan.scheduleCVehicleInterestAllocation.mileageLogReference, placedInService: "2026-01-01",
    ownedVehicleFirstBusinessYearAndElectionConfirmed: true, writtenCompleteMileageLogConfirmed: true,
    eligibleBusinessParkingAndTollsConfirmed: true, noOtherActivityAllocationReimbursementsOrVehicleDeductionsConfirmed: true,
    noDispositionInServiceYearConfirmed: true, commutingMiles: "1000", otherPersonalMiles: "6000", totalMiles: "10000",
    parkingAndTolls: "17.25", entries: [{ date: "2026-06-30", miles: "1000" }, { date: "2026-07-01", miles: "2000" }],
  };
  const scheduleC = { ...original.scheduleC, expenses: { ...original.scheduleC.expenses, businessInterest } };
  return { ...original, scheduleC, mileage };
}

it("uses standard mileage and either Treasury interest allocation on the same 2026 vehicle", () => {
  for (const [businessInterest, personalInterest] of [["2000", "10000"], ["3600", "8400"]] as const) {
    const { mileage, ...original } = mixedUseMileageInterest(businessInterest);
    for (const standardMileage of [undefined, mileage]) {
      const result = calculatePublicFederalTax(TaxYearInputSchema.parse({ ...original, scheduleC: { ...original.scheduleC, standardMileage } }));
      const line = (form: string, id: string) => result.allLines.find(row => row.form === form && row.line === id)?.value.toFixed();
      expect(line("Sched C", "9")).toBe(standardMileage ? "2262.25" : "0");
      expect(line("Sched C", "16b")).toBe(businessInterest);
      expect(line("Schedule 1-A", "28(ii)")).toBe(businessInterest);
      expect(line("Schedule 1-A", "28(iii)")).toBe(personalInterest);
      expect(result.schedule1A?.vehicleInterestDeduction.toFixed()).toBe(personalInterest);
      expect(JSON.stringify(result.allLines)).not.toContain(mileage.logReference);
    }
  }
});

it("holds separate vehicle interest when the standard-mileage log or original loan differs", () => {
  const { mileage, ...original } = mixedUseMileageInterest("3600");
  const [loan] = original.schedule1A.vehicleLoans;
  const makeInput = (standardMileage = mileage, vehicleLoan = loan) => TaxYearInputSchema.parse({
    ...original, scheduleC: { ...original.scheduleC, standardMileage },
    schedule1A: { ...original.schedule1A, vehicleLoans: [vehicleLoan] },
  });
  expect(() => calculatePublicFederalTax(makeInput({ ...mileage, logReference: "Different original log" }))).toThrow(/same original log/u);
  expect(() => calculatePublicFederalTax(makeInput({ ...mileage, commutingMiles: "2000", totalMiles: "11000" }))).toThrow(/same original log/u);
  expect(() => calculatePublicFederalTax(makeInput(mileage, { ...loan, acquiredDate: "2026-02-01" }))).toThrow(/same original log/u);
  expect(() => calculatePublicFederalTax({ ...makeInput(), schedule1A: undefined })).toThrow(/verified same-loan allocation/u);
});

it("holds wrong mixed-use vehicle identity, mileage and business allocations", () => {
  const reject = (edit: (input: ReturnType<typeof documentedMixedUseVehicleInterest>) => void) => {
    const input = documentedMixedUseVehicleInterest();
    edit(input);
    expect.soft(() => calculatePublicFederalTax(TaxYearInputSchema.parse(input))).toThrow(/mixed-use vehicle interest/u);
  };
  reject(input => { input.schedule1A.vehicleLoans[0].scheduleCVehicleInterestAllocation.loanAccountReference = "loan-2"; });
  reject(input => { input.schedule1A.vehicleLoans[0].scheduleCVehicleInterestAllocation.scheduleCInterestReference = "Different Schedule C source"; });
  reject(input => { input.schedule1A.vehicleLoans[0].scheduleCVehicleInterestAllocation.totalMiles = "10001"; });
  reject(input => {
    const proof = input.schedule1A.vehicleLoans[0].scheduleCVehicleInterestAllocation;
    proof.businessMiles = "3999.999";
    proof.personalMiles = "6000.001";
  });
  reject(input => { input.schedule1A.vehicleLoans[0].businessInterestDeducted = "399.99"; });
  reject(input => {
    const expenses = input.scheduleC?.expenses;
    assert(expenses);
    expenses.carAndTruck = "5";
  });
});

it("replays one fully documented 2026 assigned-loan Copy B", () => {
  const input = originalVehicleLoanInput("2025-01-01", "2025-01-01", "2025-01-01", "900.51");
  const facts = input.schedule1A;
  const loan = facts?.vehicleLoans[0];
  const statement = loan?.form1098Vli;
  assert(facts && loan && statement);
  const proof = assignedVehicleLoanEvidence();
  const box3b = "2026-02-01";
  function replay(
    evidence: typeof proof | undefined = assignedVehicleLoanEvidence(),
    overrides: Record<string, unknown> = {},
    asOfDate = "2026-11-29",
    loanOverrides: Partial<typeof loan> = {},
  ) {
    const recorded = { ...loan, ...loanOverrides, form1098Vli: { ...statement, lenderAcquisitionDate: box3b, assignmentProof: evidence, ...overrides } };
    const parsed = parseInput(JSON.parse(JSON.stringify({ ...input, schedule1A: { ...facts, vehicleLoans: [recorded] } })));
    return { parsed, result: calculatePublicFederalTax(parsed, { asOfDate }) };
  }
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 29, 12));
  try {
    const { parsed, result } = replay();
    expect(parsed.schedule1A?.vehicleLoans[0]?.interestPaid).toBe("900.51");
    expect(result.schedule1A?.vehicleInterestDeduction.toFixed()).toBe("901");
    expect(JSON.stringify(result.schedule1A?.lines)).not.toMatch(/Synthetic payment|Synthetic executed|prior-123|loan-1/i);
    expect(calculatePublicFederalTax(input).schedule1A?.vehicleInterestDeduction.toFixed()).toBe("901");
    expect(calculatePublicFederalTax(parsed).schedule1A?.vehicleInterestDeduction.toFixed()).toBe("901");
    const earlierTransfer = assignedVehicleLoanEvidence();
    earlierTransfer.assignment.assignedOn = statement.originationDate;
    expect(replay(earlierTransfer, { lenderAcquisitionDate: statement.originationDate }).result.schedule1A?.vehicleInterestDeduction.toFixed()).toBe("901");
    const aboveDefaultPrecision = assignedVehicleLoanEvidence();
    const largePayment = aboveDefaultPrecision.paymentLedger.payments[0];
    assert(largePayment);
    largePayment.interestPaid = "100000000000000000000.23";
    const exact = "100000000000000000500.51";
    expect(replay(aboveDefaultPrecision, { reportedInterest: exact }, "2026-11-29", { interestPaid: exact })
      .result.schedule1A?.vehicleInterestDeduction.toFixed()).toBe("10000");

    const originalAccountDuplicate = { ...loan, lenderName: " PRIOR lender ", loanAccountReference: "PRIOR- 123",
      vin: "1HGCM82653A004353", form1098Vli: undefined };
    expect(() => parseInput({ ...parsed, schedule1A: { ...parsed.schedule1A,
      vehicleLoans: [...(parsed.schedule1A?.vehicleLoans ?? []), originalAccountDuplicate],
    } })).toThrow(/same lender and loan account/i);

    const reject = (mutate: (evidence: typeof proof) => void, message: RegExp) => {
      const changed = assignedVehicleLoanEvidence();
      mutate(changed);
      expect.soft(() => replay(changed)).toThrow(message);
    };
    const editFirstPayment = (patch: Partial<(typeof proof.paymentLedger.payments)[number]>) => (evidence: typeof proof) => {
      const [payment] = evidence.paymentLedger.payments;
      assert(payment);
      Object.assign(payment, patch);
    };
    reject(value => { value.originalNote.vin = "1HGCM82653A004353"; }, /original note.*assignment/i);
    reject(value => { value.assignment.successorAccountReference = "other account"; }, /assignment.*successor/i);
    reject(value => { value.paymentLedger.accountReference = "other account"; }, /payment ledger/i);
    reject(value => { value.paymentLedger.noPriorHolderPaymentsOrDuplicateStatementsConfirmed = false; }, /noPriorHolderPaymentsOrDuplicateStatementsConfirmed/i);
    reject(editFirstPayment({ paidOn: "2026-01-31" }), /on or after.*assignment/i);
    reject(editFirstPayment({ paidOn: "2025-12-31" }), /only 2026 interest payments/i);
    reject(editFirstPayment({ interestPaid: "400.22" }), /reconcile.*Box 1/i);
    reject(editFirstPayment({ reference: "synthetic  payment B" }), /duplicate.*payment/i);
    expect.soft(() => replay(proof, {}, "2026-11-28")).toThrow(/payment date.*as-of/i);
    expect.soft(() => replay(proof, {}, "2026-01-31")).toThrow(/Box 3b.*as-of/i);
    expect.soft(() => replay(proof, { lenderAcquisitionDate: "2024-12-31" })).toThrow(/Box 3a.*on or before.*Box 3b/i);
    expect.soft(() => replay(proof, { assignmentProof: undefined })).toThrow(/Box 3b.*original note/i);
    expect.soft(() => replay(proof, { lenderAcquisitionDate: null })).toThrow(/Box 3b.*original note/i);
    expect.soft(() => replay(proof, { priorYearInterestRefund: "0.01" })).toThrow(/assigned.*Box 5/i);
    expect.soft(() => replay(proof, { directThirdPartyInterest: "0.01" })).toThrow(/assigned.*payments by others/i);
    expect.soft(() => replay(proof, {}, "2026-11-29", { refinanced: true })).toThrow(/refinanced loan/i);
    expect.soft(() => replay(proof, {}, "2026-11-29", { businessInterestDeducted: "0.01" })).toThrow(/business allocations/i);
    expect.soft(() => replay(proof, { corrected: true })).toThrow(/corrected/i);
  } finally {
    vi.useRealTimers();
  }
});

it("requires observed 2026 vehicle acquisition and loan origination in the public federal return", () => {
  const makeInput = (acquiredDate: string, loanOriginationDate: string, box3a = loanOriginationDate) =>
    originalVehicleLoanInput(acquiredDate, loanOriginationDate, box3a);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 29, 12));
  try {
    const sameDay = makeInput("2026-11-29", "2026-11-29");
    const loanBeforeDelivery = makeInput("2026-11-29", "2026-11-28");
    expect(calculatePublicFederalTax(sameDay).schedule1A?.vehicleInterestDeduction.toFixed()).toBe("900");
    expect(calculatePublicFederalTax(loanBeforeDelivery, { asOfDate: "2026-11-29" }).schedule1A?.vehicleInterestDeduction.toFixed()).toBe("900");
    expect(calculatePublicFederalTax(makeInput("2025-12-30", "2025-12-30"), { asOfDate: "2026-11-28" })
      .schedule1A?.vehicleInterestDeduction.toFixed()).toBe("900");
    expect.soft(() => calculatePublicFederalTax(makeInput("2026-11-30", "2026-11-28"))).toThrow(/actual vehicle acquisition date.*as-of/i);
    expect.soft(() => calculatePublicFederalTax(makeInput("2026-11-29", "2026-11-30"))).toThrow(/actual original loan origination date.*as-of/i);
    expect.soft(() => calculatePublicFederalTax(makeInput("2026-11-29", "2026-11-28", "2026-11-30"))).toThrow(/actual original loan origination date.*as-of/i);
    expect.soft(() => calculatePublicFederalTax(loanBeforeDelivery, { asOfDate: "2026-11-28" })).toThrow(/actual vehicle acquisition date.*as-of/i);
    expect.soft(() => calculatePublicFederalTax(sameDay, { asOfDate: "2026-11-30" })).toThrow(/valid calculation as-of date/i);
  } finally {
    vi.useRealTimers();
  }
});

it("requires observed dates for documented 2026 original vehicle loans without Copy B", () => {
  const makeInput = (acquiredDate: string, loanOriginationDate: string) => originalVehicleLoanInput(acquiredDate, loanOriginationDate, undefined, "500.50");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 29, 12));
  try {
    const observed = makeInput("2026-11-29", "2026-11-28");
    const recorded = observed.schedule1A?.vehicleLoans[0];
    expect(recorded?.interestPaid).toBe("500.50");
    expect(recorded?.form1098Vli).toBeUndefined();
    expect(recorded?.refinancingSources).toBeUndefined();
    expect(calculatePublicFederalTax(observed).schedule1A?.vehicleInterestDeduction.toFixed()).toBe("501");
    expect(calculatePublicFederalTax(makeInput("2025-12-31", "2025-12-31"), { asOfDate: "2026-01-01" })
      .schedule1A?.vehicleInterestDeduction.toFixed()).toBe("501");
    expect(calculatePublicFederalTax(originalVehicleLoanInput("2026-11-29", "2026-11-29", undefined, "0"))
      .schedule1A?.vehicleInterestDeduction.toFixed()).toBe("0");
    expect(calculatePublicFederalTax(originalVehicleLoanInput("2025-11-29", "2025-11-29", undefined, "500.50", 2025), { asOfDate: "2025-11-28" })
      .schedule1A?.vehicleInterestDeduction.toFixed()).toBe("501");
    expect.soft(() => calculatePublicFederalTax(makeInput("2026-11-30", "2026-11-28")))
      .toThrow(/actual vehicle acquisition date.*as-of/i);
    expect.soft(() => calculatePublicFederalTax(makeInput("2026-11-28", "2026-11-30")))
      .toThrow(/actual original loan origination date.*as-of/i);
    expect.soft(() => calculatePublicFederalTax(observed, { asOfDate: "2026-11-28" })).toThrow(/actual vehicle acquisition date.*as-of/i);
    expect.soft(() => calculatePublicFederalTax(observed, { asOfDate: "2026-11-30" })).toThrow(/valid calculation as-of date/i);
  } finally {
    vi.useRealTimers();
  }
});

function cardTipInput() {
  const year = 2026;
  const businessName = "Independent rideshare";
  return {
    ...simpleW2Fixture,
    taxpayer: { ...simpleW2Fixture.taxpayer, taxYear: year, primary: { ...simpleW2Fixture.taxpayer.primary, employmentValidSsnIssuedByDueDate: true } },
    w2s: [{ ...simpleW2Fixture.w2s[0], accountHolder: "primary", socialSecurityTips: "0", federalWithheld: "18000" }],
    form1099K: [{ taxYear: year, accountHolder: "primary", pse: "Rideshare platform", grossAmount: "24000", cashTips: "1200",
      treasuryTippedOccupationCodes: ["802"], incomeType: "business", cardNotPresent: "24000", federalWithheld: "0", stateWithheld: "0",
      cardTipStatementEvidence: { statementReference: "2026 rideshare Form 1099-K", cardNotPresent: "24000",
        federalWithheld: "0", noStateReportingConfirmed: true },
    }],
    scheduleC: { accountHolder: "primary", businessName, principalBusinessActivity: "Independent rideshare", grossReceipts: "24000", qbiMateriallyParticipated: true },
    schedule1A: { sourceTaxYear: year, sourceReference: "Complete original tip worksheet", sourceFactsConfirmed: true, allSourcesIncluded: true,
      primarySsnEligible: true, excludedPuertoRicoIncome: "0", form4563Exclusion: "0", seniorOwners: [], employeeTips: [], overtime: [], vehicleLoans: [],
      businessTips: [{ owner: "primary", occupationCode: "802", eligibleOccupation: true, voluntaryCashTips: true, lawfulActivity: true, meetsSstbRuleOrTransition: true,
        businessName, businessSourceId: "scheduleC", qualifiedReportedTips: "1000", reportedTipSources: [{ sourceId: "form1099K:0", qualifiedTips: "1000" }],
        form1099KProof: { statementReference: "2026 rideshare Form 1099-K", receiptLedgerReference: "2026 rideshare receipt ledger",
          solePaymentCohortConfirmed: true, scheduleCBusinessReceiptsConfirmed: true, qualifiedTipsReconciledConfirmed: true },
      }],
    },
  };
}

it("reports the 2026 draft Form 1040 deduction transfers without changing their amounts", () => {
  const input = TaxYearInputSchema.parse({ ...cardTipInput(), donations: [{
    organization: "Fictional public charity", type: "cash", amount: "250", dateOfDonation: "2026-05-15",
    qualifiedOrganization: true, isPrivateFoundation: false, recipientCategory: "fifty-percent" as const, supportingOrganization: false, donorAdvisedFund: false,
  }] });
  const result = calculateFederalTax(input);
  const returnLines = result.allLines.filter(row => row.form === "1040");
  const deductionLines = returnLines.filter(row => ["12e", "12f", "13a", "13b"].includes(row.line));
  expect(Object.fromEntries(deductionLines.map(row => [row.line, row.value.toFixed()]))).toEqual({
    "12e": "16100", "12f": "250", "13a": "1000", "13b": "4261",
  });
  expect(deductionLines).toHaveLength(4);
  expect(returnLines.some(row => ["12", "13", "nonitemizer-charity"].includes(row.line))).toBe(false);
  expect(returnLines.find(row => row.line === "13a")?.formula).toContain("Schedule 1-A line 44");
  const total = returnLines.find(row => row.line === "14");
  expect(total?.value.toFixed()).toBe("21611");
  expect(total?.formula).toBe("Line 12e + Line 12f + Line 13a + Line 13b");
  expect(result.schedule1A?.totalDeduction.toFixed()).toBe("1000");
  expect(result.form8995?.qbiDeduction.toFixed()).toBe("4261");
  expect(result.taxableIncome.toFixed()).toBe("85693");
});

it("deducts qualified card tips from one reconciled 2026 Form 1099-K without adding income", () => {
  const input = cardTipInput();
  const baseline = calculateFederalTax(TaxYearInputSchema.parse({ ...input, schedule1A: undefined }));
  const result = calculateFederalTax(TaxYearInputSchema.parse(JSON.parse(JSON.stringify(input))));
  // $24,000 × .9235 yields $22,164; rounded SE tax $2,748 + $643 = $3,391.
  // Half rounds to $1,696, so AGI is $85,000 + $24,000 - $1,696 = $107,304.
  // The $1,000 ledger amount is the qualified subset of $1,200 in Box 1c.
  // QBI falls from $22,304 to $21,304 and its 20% deduction falls by $200.
  expect(result.agi.toFixed()).toBe("107304");
  expect(result.agi.eq(baseline.agi)).toBe(true);
  expect(result.scheduleC?.grossReceipts.toFixed()).toBe("24000");
  expect(result.allLines.find(line => line.form === "Sched SE" && line.line === "12")?.value.toFixed()).toBe("3391");
  expect(result.allLines.find(line => line.form === "1040" && line.line === "13a")?.value.toFixed()).toBe("1000");
  expect(result.schedule1A?.tipsDeduction.toFixed()).toBe("1000");
  expect(result.allLines.find(line => line.line === "business-report:form1099K:0")?.value.toFixed()).toBe("1000");
  expect(result.form8995?.qbiDeduction.toFixed()).toBe("4261");
  expect(baseline.form8995?.qbiDeduction.toFixed()).toBe("4461");
  expect(baseline.taxableIncome.minus(result.taxableIncome).toFixed()).toBe("800");
});

it("binds Form 1099-K to the actual principal activity when the Schedule C trade name is blank", () => {
  const input = cardTipInput();
  input.scheduleC.businessName = "";
  const parsed = TaxYearInputSchema.parse(input);
  const result = calculateFederalTax(parsed);
  expect(parsed.scheduleC?.businessName).toBe("");
  expect(result.schedule1A?.tipsDeduction.toFixed()).toBe("1000");
  input.schedule1A.businessTips[0].businessName = "Other activity";
  expect(() => calculateFederalTax(TaxYearInputSchema.parse(input))).toThrow(/actual business identity/i);
});

it("retains actual Form 1099-K Box 4 withholding when claiming qualified tips", () => {
  const input = cardTipInput();
  const statement = input.form1099K[0];
  statement.federalWithheld = "123.00";
  statement.cardTipStatementEvidence.federalWithheld = "123.00";
  const result = calculateFederalTax(TaxYearInputSchema.parse(input));
  expect(result.allLines.find(line => line.form === "1040" && line.line === "25b")?.value.toFixed()).toBe("123");
  expect(result.schedule1A?.tipsDeduction.toFixed()).toBe("1000");
});

it("uses the applicable net income limit and accepts an explicitly reported zero", () => {
  const input = cardTipInput();
  const netLimited = calculateFederalTax(TaxYearInputSchema.parse({ ...input, scheduleC: { ...input.scheduleC, expenses: { supplies: "23500" } } }));
  // $500 Schedule C profit minus $35 (half of $57 + $13 SE tax) gives $465.
  expect(netLimited.schedule1A?.tipsDeduction.toFixed()).toBe("465");
  expect(netLimited.form8995?.qbiDeduction.toFixed() ?? "0").toBe("0");
  input.form1099K[0].cashTips = "0";
  input.schedule1A.businessTips[0].qualifiedReportedTips = "0";
  input.schedule1A.businessTips[0].reportedTipSources[0].qualifiedTips = "0";
  const result = calculateFederalTax(TaxYearInputSchema.parse(input));
  expect(result.schedule1A?.tipsDeduction.toFixed()).toBe("0");
  expect(result.form8995?.qbiDeduction.toFixed()).toBe("4461");
});

it("applies the overall tips cap before excluding the allowable card tips from QBI", () => {
  const input = cardTipInput();
  input.w2s[0].federalWithheld = "30000";
  input.form1099K[0].grossAmount = "50000";
  input.form1099K[0].cashTips = "30000";
  input.scheduleC.grossReceipts = "50000";
  input.schedule1A.businessTips[0].qualifiedReportedTips = "30000";
  input.schedule1A.businessTips[0].reportedTipSources[0].qualifiedTips = "30000";

  const result = calculateFederalTax(TaxYearInputSchema.parse(input));
  // $50,000 profit minus $3,533 deduction for half of SE tax and $25,000
  // allowable tips gives $21,467 in QBI, for a $4,293 QBI deduction.
  expect(result.agi.toFixed()).toBe("131467");
  expect(result.schedule1A?.tipsDeduction.toFixed()).toBe("25000");
  expect(result.form8995?.qbiDeduction.toFixed()).toBe("4293");
});

it("holds unverified or conflicting 2026 Form 1099-K tip sources", () => {
  const input = cardTipInput();
  const statement = input.form1099K[0];
  const row = input.schedule1A.businessTips[0];
  const withStatement = (patch: Partial<typeof statement>) => ({ ...input, form1099K: [{ ...statement, ...patch }] });
  const withBusinessTip = (patch: Partial<typeof row>) => ({ ...input, schedule1A: { ...input.schedule1A, businessTips: [{ ...row, ...patch }] } });
  const cases = [
    [withStatement({ taxYear: undefined }), /year|owner/i],
    [withStatement({ taxYear: 2025 }), /year/i],
    [withStatement({ accountHolder: "spouse" }), /owner/i],
    [withStatement({ pse: "  " }), /filer/i],
    [withStatement({ incomeType: "other" }), /business/i],
    [withStatement({ grossAmount: "23999.99" }), /gross receipts/i],
    [withStatement({ cashTips: undefined }), /Box 1c/i],
    [withStatement({ cashTips: "24000.01" }), /Box 1c/i],
    [withStatement({ cashTips: "999.99" }), /qualified.*Box 1c/i],
    [withStatement({ treasuryTippedOccupationCodes: undefined }), /Box 1d/i],
    [withStatement({ treasuryTippedOccupationCodes: ["804"] }), /Box 1d/i],
    [withStatement({ treasuryTippedOccupationCodes: ["802", "000"] }), /Box 1d/i],
    [withStatement({ cardTipStatementEvidence: undefined }), /statement evidence/i],
    [withStatement({ cardNotPresent: "23999.99" }), /actual Box 1b/i],
    [withStatement({ federalWithheld: "0.01" }), /actual Box 4/i],
    [withStatement({ stateWithheld: "0.01" }), /non-W2 income taxes.*unknown/i],
    [{ ...input, form1099K: [{ ...statement, state: "PA" }] }, /state reporting/i],
    [withBusinessTip({ form1099KProof: { ...row.form1099KProof, statementReference: "Different original statement" } }), /statement reference/i],
    [withBusinessTip({ form1099KProof: undefined }), /proof|confirmation/i],
    [withBusinessTip({ form1099KProof: { ...row.form1099KProof, qualifiedTipsReconciledConfirmed: false } }), /true/i],
    [withBusinessTip({ qualifiedReportedTips: "999.99" }), /allocations do not reconcile/i],
    [withBusinessTip({ reportedTipSources: [{ ...row.reportedTipSources[0], sourceId: "form1099K:00" }] }), /source index/i],
    [withBusinessTip({ reportedTipSources: [{ ...row.reportedTipSources[0], sourceId: "form1099K:1" }] }), /year|owner/i],
    [withBusinessTip({ reportedTipSources: [...row.reportedTipSources, ...row.reportedTipSources] }), /one|sole/i],
    [{ ...input, form1099K: [statement, statement] }, /one|sole/i],
    [{ ...input, form1099Nec: [{ taxYear: 2026, accountHolder: "primary", payer: "Rideshare platform", nonemployeeCompensation: "1000" }] }, /NEC.*MISC/i],
    [{ ...input, form1099Misc: [{ taxYear: 2026, accountHolder: "primary", payer: "Rideshare platform", otherIncome: "1000" }] }, /NEC.*MISC/i],
  ] as const;
  for (const [raw, expectedError] of cases) {
    expect(() => calculateFederalTax(TaxYearInputSchema.parse(raw))).toThrow(expectedError);
  }
});

it("deducts actual business tips once from taxable income and QBI without changing AGI or SE tax", () => {
  for (const year of [2025, 2026]) {
  const input = TaxYearInputSchema.parse({ ...simpleW2Fixture,
    taxpayer: { ...simpleW2Fixture.taxpayer, taxYear: year, primary: { ...simpleW2Fixture.taxpayer.primary, employmentValidSsnIssuedByDueDate: true } },
    w2s: [{ ...simpleW2Fixture.w2s[0], accountHolder: "primary", socialSecurityTips: "0" }],
    form1099Nec: [{ taxYear: year, accountHolder: "primary", payer: "Actual service platform", nonemployeeCompensation: "10000", cashTips: "1000", treasuryTippedOccupationCodes: ["102"] }],
    scheduleC: { accountHolder: "primary", businessName: "Actual service", grossReceipts: "10000", qbiMateriallyParticipated: true },
  });
  const baseline = calculateFederalTax(input);
  const actual = TaxYearInputSchema.parse({ ...input, schedule1A: {
    sourceTaxYear: year, sourceReference: "Actual platform tip ledger", sourceFactsConfirmed: true, allSourcesIncluded: true,
    primarySsnEligible: true, excludedPuertoRicoIncome: "0", form4563Exclusion: "0", seniorOwners: [], employeeTips: [], overtime: [], vehicleLoans: [],
    businessTips: [{ owner: "primary", occupationCode: "102", eligibleOccupation: true, voluntaryCashTips: true, lawfulActivity: true, meetsSstbRuleOrTransition: true,
      businessName: "Actual service", businessSourceId: "scheduleC", qualifiedReportedTips: "1000", reportedTipSources: [{ sourceId: "form1099Nec:0", qualifiedTips: "1000" }] }],
  } });
  const result = calculateFederalTax(actual);
  // SE: round(10,000*.9235)=9,235; round(*.124)=1,145, round(*.029)=268;
  // half of1,413 rounds707. NetQBI9,293 minus allowabletips1,000 =8,293.
  expect(result.agi.eq(baseline.agi)).toBe(true);
  expect(result.allLines.find(line => line.form === "Sched SE" && line.line === "12")?.value.toFixed()).toBe("1413");
  expect(result.totalWithholding.eq(baseline.totalWithholding)).toBe(true);
  expect(result.schedule1A?.tipsDeduction.toFixed()).toBe("1000");
  expect(result.form8995?.qbiDeduction.toFixed()).toBe("1659");
  expect(baseline.form8995?.qbiDeduction.toFixed()).toBe("1859");
  expect(baseline.taxableIncome.minus(result.taxableIncome).toFixed()).toBe("800");
  }
});
