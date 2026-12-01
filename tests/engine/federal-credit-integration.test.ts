// Spec: spec/federal/form-1040.yaml, credit-return-integration.
import {describe,it,expect,vi} from "vitest";
vi.mock("@/models/constants.js",async(importOriginal)=>{
  const original=await importOriginal<typeof import("@/models/constants.js")>();
  const {FEDERAL_2026_CONSTANTS}=await import("@/models/federal-2026-indexed.js");
  return {...original,getConstants:(year:number)=>year===2026?FEDERAL_2026_CONSTANTS:original.getConstants(year)};
});
import {calculateFederalTax} from "@/engine/federal.js";
import {calculateFederalTax as calculatePublicFederalTax, parseInput} from "@/index.js";
import {TaxYearInputSchema} from "@/models/inputs.js";
import {simpleW2Fixture} from "../fixtures/simple-w2.js";
import {singleDomesticAttempt2026} from "../fixtures/form-8839-single-domestic-attempt.js";
const fixture=(year:number,overrides:Record<string,unknown>={})=>TaxYearInputSchema.parse({...simpleW2Fixture,form2210: { // Explicit synthetic prior-year exception; unrelated credit/deduction assertions stay intact.
      calendarYearTaxpayer:true,residentReturn:true,farmerOrFisher:false,disasterReliefClaimed:false,waiverRequested:false,
      calculationMethod:"regular",withholdingMethod:"equal-installments",priorYearTaxStatus:"no-tax-liability",priorYearFullYear:true,
      priorYearResidentAllYear:true,priorYearTaxForForm2210:"0",priorYearTaxComputationConfirmed:true,
    },taxpayer:{...simpleW2Fixture.taxpayer,taxYear:year,dependents:[]},w2s:[],...overrides});
const adoptionChild={childName:"Synthetic",childBirthYear:2018,isSpecialNeeds:false,isForeignAdoption:false,adoptionBecameFinal:true,qualifiedExpenses:"10000",employerBenefits:"0",priorYearCreditsClaimed:"0",priorYearExclusionsClaimed:"0"};
const line=(result:ReturnType<typeof calculateFederalTax>,id:string)=>result.allLines.filter(l=>l.form==="1040"&&l.line===id).at(-1)?.value.toString();
describe("Personal credit return integration",()=>{
  it("routes 2025 refundable adoption to line30 while carrying unused nonrefundable credit",()=>{
    const r=calculateFederalTax(fixture(2025,{form8839:{children:[adoptionChild]}}));
    expect(line(r,"30")).toBe("5000");
    expect(r.form8839?.nonrefundableAdoptionCredit.toString()).toBe("0");
    expect(r.form8839?.carryforwardRemaining.toString()).toBe("5000");
    expect(r.totalPayments.toString()).toBe("5000");
  });
  it("uses indexed 2026 refundable adoption and actual expense years",()=>{
    const r=calculateFederalTax(fixture(2026,{form8839:{eligibilityConfirmed:true,possessionIncomeExclusion:"0",children:[{...adoptionChild,adoptionFinalizedYear:2026,expensesByYear:[{year:2026,amount:"10000"}]}]}}));
    expect(line(r,"30")).toBe("5120");
    expect(r.form8839?.carryforwardRemaining.toString()).toBe("4880");
  });
  it("holds contradictory 2026 adoption years on public serialized replay", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 30, 12));
    try {
      function replay(birthYear: number | undefined, finalityYear: number | null, asOfDate?: string, taxYear = 2026) {
        const form8839 = { eligibilityConfirmed: true, possessionIncomeExclusion: "0", children: [{
          ...adoptionChild, childBirthYear: birthYear, adoptionFinalizedYear: finalityYear,
          adoptionBecameFinal: finalityYear !== null, isSpecialNeeds: true, qualifiedExpenses: "0", expensesByYear: [],
        }] };
        const input = parseInput(JSON.parse(JSON.stringify(fixture(taxYear, { w2s: simpleW2Fixture.w2s, form8839 }))));
        return calculatePublicFederalTax(input, asOfDate === undefined ? undefined : { asOfDate });
      }
      for (const birthYear of [undefined, 2018, 2026]) {
        const result = replay(birthYear, 2026, "2026-11-30");
        expect(result.form8839?.adoptionCredit.toFixed()).toBe("17670");
        expect(line(result, "30")).toBe("5120");
      }
      expect(line(replay(2026, 2026), "30")).toBe("5120");
      expect(line(replay(2026, 2025, "2024-12-31", 2025), "30")).toBe("5000");
      expect.soft(() => replay(2027, 2026, "2026-11-30")).toThrow(/birth year.*return year/i);
      expect.soft(() => replay(2020, 2019, "2026-11-30")).toThrow(/finality year.*birth year/i);
      expect.soft(() => replay(2026, null, "2025-12-31")).toThrow(/birth year.*observation year/i);
      expect.soft(() => replay(2018, 2026, "2025-12-31")).toThrow(/finality year.*observation year/i);
      for (const cutoff of ["2026-11-31", "2026-12-01"]) {
        expect.soft(() => replay(2018, 2026, cutoff)).toThrow(/valid.*observation date/i);
      }
    } finally {
      vi.useRealTimers();
    }
  });
  it("calculates one substantiated 2026 domestic attempt without creating a child identity", () => {
    const form8839 = {
      eligibilityConfirmed: true, possessionIncomeExclusion: "0", children: [],
      singleDomesticAttempt2026: { ...singleDomesticAttempt2026, packetReference: `  ${singleDomesticAttempt2026.packetReference}  `, paid2025QualifiedExpenses: "10000.25" },
    };
    const input = fixture(2026, { form8839 });
    expect(input.form8839?.children).toEqual([]);
    expect(input.form8839?.singleDomesticAttempt2026?.packetReference).toBe(singleDomesticAttempt2026.packetReference);
    const result = calculateFederalTax(input);
    expect(result.form8839?.adoptionCredit.toFixed()).toBe("10000");
    expect(result.form8839?.childResults).toHaveLength(1);
    expect(line(result, "30")).toBe("5120");
    expect(result.form8839?.carryforwardRemaining.toFixed()).toBe("4880");
    expect(JSON.stringify(result.form8839)).not.toContain(singleDomesticAttempt2026.packetReference);
    expect(JSON.stringify(result.allLines)).not.toContain(singleDomesticAttempt2026.packetReference);
    expect(() => calculateFederalTax(input, { asOfDate: "2025-11-14" })).toThrow(/domestic attempt.*as-of date/i);
    const w2 = [{ ...simpleW2Fixture.w2s[0], box12CodeT: "1000" }];
    expect(() => calculateFederalTax(fixture(2026, { form8839, w2s: w2 }))).toThrow(/domestic attempt.*Code T/i);
  });
  it("includes excess employer adoption benefits in wages using the actual exclusion worksheet",()=>{
    const r=calculateFederalTax(fixture(2026,{w2s:[{...simpleW2Fixture.w2s[0],wages:"100000"}],form8839:{eligibilityConfirmed:true,possessionIncomeExclusion:"0",exclusionMagi:"120000",children:[{...adoptionChild,qualifiedExpenses:"0",employerBenefits:"20000",employerPlanQualified:true,adoptionFinalizedYear:2026,expensesByYear:[]}]}}));
    expect(line(r,"1f")).toBe("2330");
    expect(r.totalWages.toString()).toBe("102330");
    expect(r.agi.toString()).toBe("102330");
  });
  it("preserves a signed special-needs employer-plan exclusion",()=>{
    const r=calculateFederalTax(fixture(2026,{w2s:[{...simpleW2Fixture.w2s[0],wages:"100000"}],form8839:{eligibilityConfirmed:true,possessionIncomeExclusion:"0",exclusionMagi:"100000",children:[{...adoptionChild,isSpecialNeeds:true,qualifiedExpenses:"0",employerPlanQualified:true,adoptionFinalizedYear:2026,expensesByYear:[]}]}}));
    expect(line(r,"1f")).toBe("-17670");
    expect(r.totalWages.toString()).toBe("82330");
  });
  it("does not fabricate an adoption exclusion worksheet from final AGI",()=>{
    expect(()=>calculateFederalTax(fixture(2025,{form8839:{children:[{...adoptionChild,employerBenefits:"1000"}]}}))).toThrow(/exclusion MAGI.*unknown/i);
  });
  it("passes both actual 2025 energy-credit limits and preserves unused clean-energy credit",()=>{
    const r=calculateFederalTax(fixture(2025,{energyCredits:{residenceEligibilityConfirmed:true,cleanEnergyProperties:[{category:"solar_electric",qualifiedCost:"10000",installationCompletedDate:"2025-08-01",qualificationConfirmed:true}]}}));
    expect(r.form5695?.residentialCleanEnergyCredit.toString()).toBe("0");
    expect(r.form5695?.residentialCleanEnergyCarryforward.toString()).toBe("3000");
  });
  it("permits only the confirmed prior-year energy carryforward in 2026",()=>{
    const r=calculateFederalTax(fixture(2026,{energyCredits:{priorYearCarryforward:"3000",carryforwardSourceTaxYear:2025,carryforwardConfirmed:true,solarElectricCost:"10000"}}));
    expect(r.form5695?.residentialCleanEnergyCarryforward.toString()).toBe("3000");
    expect(r.form5695?.disallowedNewEnergyCosts.toString()).toBe("10000");
  });
  it("repays actual vehicle transfers in Schedule2 PartI",()=>{
    const evidence={dateAcquired:"2025-09-30",owner:"primary",datePlacedInService:"2026-01-02",bindingContractDate:"2025-09-30",paymentDate:"2025-09-30",bindingContractConfirmed:true,sellerReportReceived:true,eligibilityConfirmed:true,resoldWithin30Days:true,returnedToSellerWithin30Days:false,personalUsePercentage:"100",creditTransferredToDealer:true};
    const r=calculateFederalTax(fixture(2026,{form8936:{agiAdjustmentsConfirmed:true,newCleanVehicles:[{...evidence,vin:"1ABCDEFGH23456789",powertrain:"battery",criticalMineralsRequirementMet:true,batteryComponentsRequirementMet:true,msrp:"45000",vehicleType:"other",sellerReportCreditAmount:"7500",creditTransferredAmount:"7500"}],previouslyOwnedCleanVehicles:[{...evidence,vin:"2ABCDEFGH23456789",salePrice:"15000",sellerReportCreditAmount:"4000",creditTransferredAmount:"4000"}]}}));
    expect(r.schedule2?.partITotal.toString()).toBe("11500");
    expect(r.schedule2?.partIITotal.toString()).toBe("0");
    expect(line(r,"17")).toBe("11500");
    expect(r.totalTax.toString()).toBe("11500");
    expect(r.schedule2?.lines.find(l=>l.line==="1b")?.value.toString()).toBe("7500");
    expect(r.schedule2?.lines.find(l=>l.line==="1c")?.value.toString()).toBe("4000");
  });
  it("rejects verified vehicles whose original price or transfer fields were omitted",()=>{
    expect(()=>calculateFederalTax(fixture(2026,{form8936:{agiAdjustmentsConfirmed:true,newCleanVehicles:[{dateAcquired:"2025-09-30",criticalMineralsRequirementMet:true,batteryComponentsRequirementMet:true}]}}))).toThrow(/original.*facts.*unknown/i);
  });

  it("does not infer prior adoption lifetime usage from missing history",()=>{
    expect(()=>calculateFederalTax(fixture(2026,{form8839:{eligibilityConfirmed:true,possessionIncomeExclusion:"0",children:[{childName:"Synthetic",adoptionFinalizedYear:2026,expensesByYear:[{year:2026,amount:"10000"}]}]}}))).toThrow(/adoption.*history.*unknown/i);
  });
  it("reserves the nonrefundable child amount before adoption and preserves ACTC",()=>{
    const input=fixture(2026,{w2s:[{...simpleW2Fixture.w2s[0],wages:"30000"}],childTaxCredit:{bonaFidePuertoRicoResident:false,possessionIncomeExclusion:"0"},form8839:{eligibilityConfirmed:true,possessionIncomeExclusion:"0",children:[{...adoptionChild,adoptionFinalizedYear:2026,expensesByYear:[{year:2026,amount:"10000"}]}]}});
    input.taxpayer.primary.employmentValidSsnIssuedByDueDate=true;
    input.taxpayer.dependents=[{firstName:"Synthetic",lastName:"Child",ssn:"999-88-7777",dateOfBirth:"2018-02-01",relationship:"child",monthsLivedWithYou:12,qualifiesForCTC:true,ctcSsnEligible:true,qualifiesForODC:false,qualifiesForEIC:false}];
    const r=calculateFederalTax(input);
    expect(r.childTaxCredit.toString()).toBe("500");
    expect(r.form8812?.actc.toString()).toBe("1700");
    expect(r.form8839?.nonrefundableAdoptionCredit.eq(r.totalTaxBeforeCredits.minus("500"))).toBe(true);
    expect(r.form8839?.carryforwardRemaining.plus(r.form8839.nonrefundableAdoptionCredit).toString()).toBe("4880");
  });

  it("forwards education claim history, actual MAGI addbacks and final tax limit",()=>{
    const makeEducation=(history:number)=>fixture(2025,{w2s:[{...simpleW2Fixture.w2s[0],wages:"80000"}],educationExpenses:{possessionIncomeExclusion:"5000",aocStudents:[{name:"Student",qualifiedExpenses:"4000",priorYearsClaimed:history}],llcExpenses:"0"}});
    const exhausted=calculateFederalTax(makeEducation(4));
    expect(exhausted.form8863?.aocTotalTentative.toString()).toBe("0");
    const allowed=calculateFederalTax(makeEducation(0));
    expect(allowed.form8863?.lines.find(l=>l.line==="3")?.value.toString()).toBe("85000");
    expect(allowed.form8863?.aocRefundable.toString()).toBe("500");
    expect(allowed.form8863?.totalNonrefundable.toString()).toBe("750");
    const low=calculateFederalTax(fixture(2025,{educationExpenses:{aocStudents:[{name:"Student",priorYearsClaimed:0,qualifiedExpenses:"4000"}]}}));
    expect(low.form8863?.totalNonrefundable.toString()).toBe("0");
    expect(low.form8863?.lines.find(l=>l.line==="19")?.value.toString()).toBe("0");
  });

  const amtMarketplaceCases = [
    { year: 2025, regularTax: "6855", tentativeMinimumTax: "21294", ordinaryAmt: "14439", line10WithRepayment: "10455", amtWithRepayment: "10839" },
    { year: 2026, regularTax: "6576", tentativeMinimumTax: "20774", ordinaryAmt: "14198", line10WithRepayment: "10176", amtWithRepayment: "10598" },
  ] as const;
  it.each(amtMarketplaceCases.flatMap(testCase => ["0", "300"].map(advance => ({ ...testCase, advance }))))(
    "reconciles Form 6251 line 10 with $advance monthly advance in $year",
    ({ year, advance, regularTax, tentativeMinimumTax, ordinaryAmt, line10WithRepayment, amtWithRepayment }) => {
      // The $100,000 PAB preference raises AMTI and marketplace MAGI without
      // raising regular AGI. The observed $3,600 repayment reduces AMT by
      // $3,600 while total tax remains the independently derived TMT.
      const months = Array.from({ length: 12 }, (_, i) => ({
        month: i + 1, enrolleePremium: "500", slcsp: "700", advancePremiumTaxCredit: advance,
        coverageEligible: true, incomeBasedSepEnrollment: false,
      }));
      const input = fixture(year, {
        w2s: [{
          ...simpleW2Fixture.w2s[0], taxYear: year, accountHolder: "primary", wages: "70000",
          federalWithheld: "0", socialSecurityWages: "70000", socialSecurityWithheld: "4340",
          medicareWages: "70000", medicareWithheld: "1015",
        }],
        form1095A: [{ taxYear: year, marketplace: "Synthetic", policyNumber: "Test policy", monthlyPremiums: months }],
        form8962: {
          taxFamilySize: 1, fplRegion: "contiguous", taxpayerModifiedAGI: "170000", requiredFilingDependentsModifiedAGI: "0",
          householdFactsConfirmed: true, canBeClaimedAsDependent: false, belowPovertyException: "none", coverageFactsConfirmed: true,
          allocationRequired: false, alternativeMarriageCalculationElected: false, selfEmployedHealthInsuranceCoordinationRequired: false,
          lawfulPresenceReconciliationRequired: false, qsehraAffected: false, monthlyReconciliation: months,
        },
        form1099Int: [{
          payer: "Fictional bond dealer", accountHolder: "primary", taxExemptInterest: "100000",
          interestIncome: "0", privateActivityBondInterest: "100000",
          privateActivityBondFacts: { taxYear: year, sourceId: "Test PAB", recipientAmountsConfirmed: true, otherwiseAllowableDeduction: "0" },
        }],
      });
      const result = calculatePublicFederalTax(parseInput(JSON.parse(JSON.stringify(input))));
      const hasRepayment = advance === "300";
      const amtLine = (number: string) => result.form6251.lines.find(entry => entry.line === number)?.value.toFixed();
      const schedule2Line = (number: string) => result.schedule2?.lines.find(entry => entry.line === number)?.value.toFixed();

      expect(result.form8962?.sourceFactsVerified).toBe(true);
      expect(line(result, "16")).toBe(regularTax);
      expect(schedule2Line("1z")).toBe(hasRepayment ? "3600" : "0");
      expect(amtLine("9")).toBe(tentativeMinimumTax);
      expect(amtLine("10")).toBe(hasRepayment ? line10WithRepayment : regularTax);
      expect(amtLine("11")).toBe(hasRepayment ? amtWithRepayment : ordinaryAmt);
      expect(line(result, "18")).toBe(tentativeMinimumTax);
      expect(line(result, "24")).toBe(tentativeMinimumTax);
    },
  );

  it("uses actual 2026 PTC facts and routes full excess advances to Schedule2",()=>{
    const months=Array.from({length:12},(_,index)=>({month:index+1,enrolleePremium:"500",slcsp:"700",advancePremiumTaxCredit:"300",coverageEligible:true,incomeBasedSepEnrollment:false}));
    const facts={taxFamilySize:1,fplRegion:"contiguous",taxpayerModifiedAGI:"70000",requiredFilingDependentsModifiedAGI:"0",householdFactsConfirmed:true,canBeClaimedAsDependent:false,belowPovertyException:"none",coverageFactsConfirmed:true,allocationRequired:false,alternativeMarriageCalculationElected:false,selfEmployedHealthInsuranceCoordinationRequired:false,lawfulPresenceReconciliationRequired:false,qsehraAffected:false,monthlyReconciliation:months};
    const source=[{taxYear:2026,marketplace:"Synthetic",policyNumber:"TEST1",monthlyPremiums:months}];
    const input=fixture(2026,{form1095A:source,form8962:facts,w2s:[{...simpleW2Fixture.w2s[0],wages:"70000"}]});
    const r=calculateFederalTax(input);
    expect(r.form8962?.taxYear).toBe(2026);
    expect(r.form8962?.sourceFactsVerified).toBe(true);
    expect(r.form8962?.ptcAllowed.toString()).toBe("0");
    expect(r.form8962?.excessAPTCRepayment.toString()).toBe("3600");
    expect(r.schedule2?.lines.find(l=>l.line==="1a")?.value.toString()).toBe("3600");
    const refund=calculateFederalTax(fixture(2026,{form1095A:source,form8962:{...facts,taxpayerModifiedAGI:"20000"},w2s:[{...simpleW2Fixture.w2s[0],wages:"20000"}]}));
    expect(refund.form8962?.netPTC.toString()).toBe("2400");
    expect(refund.schedule3?.lines.find(l=>l.line==="9")?.value.toString()).toBe("2400");
    expect(()=>calculateFederalTax(fixture(2026,{form1095A:source}))).toThrow(/facts|required/i);
    expect(()=>calculateFederalTax(fixture(2026,{form1095A:source,form8962:{taxFamilySize:1}}))).toThrow(/facts|required|confirmed/i);
  });

});
