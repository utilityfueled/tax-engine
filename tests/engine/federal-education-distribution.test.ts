// Spec: spec/federal/education-distribution-return.yaml
import { describe, expect, it, vi } from "vitest";
// Inject draft constants only for these isolated law tests; production gates stay closed.
vi.mock("@/models/constants.js",async(importOriginal)=>{
  const original=await importOriginal<typeof import("@/models/constants.js")>();
  const {FEDERAL_2026_CONSTANTS}=await import("@/models/federal-2026-indexed.js");
  return {...original,getConstants:(year:number)=>year===2026?FEDERAL_2026_CONSTANTS:original.getConstants(year)};
});
import { calculateFederalTax } from "@/engine/federal.js";
import { calculateForm1099Q } from "@/engine/forms/form-1099-q.js";
import { TaxYearInputSchema } from "@/models/inputs.js";
import { calculateFederalTax as calculatePublicFederalTax, parseInput } from "@/index.js";
import { simpleW2Fixture } from "../fixtures/simple-w2.js";
import { disqualifiedEducationSource, disqualifiedEducationSummary } from "../fixtures/education-disqualification-source.js";
import { roomBoardPeriodFixture } from "../fixtures/education-room-board-periods.js";
import { ordinaryEducationRefundFixture, required } from "../fixtures/education-ordinary-expense-composition.js";
const statement=(year=2026,overrides:Record<string,unknown>={})=>({sourceId:"q1",accountId:"account1",beneficiaryId:"student1",recipientOwner:"primary",taxYear:year,payerName:"Synthetic plan",accountType:"529",grossDistribution:"5300",earnings:"950",basis:"4350",isTrusteeToTrustee:false,isQtpToRoth:false,recipientNotBeneficiary:false,sourceFactsConfirmed:true,transfer:{kind:"none"},...overrides});
const expense=(year=2026,overrides:Record<string,unknown>={})=>({id:"e1",beneficiaryId:"student1",category:"postsecondary_tuition",paidDate:`${year}-08-15`,amount:"8300",refundedAmount:"0",taxFreeAssistance:"3100",educationCreditAmount:"4000",otherTaxBenefitAmount:"0",qualificationConfirmed:true,...overrides});
const facts=(year=2026,overrides:Record<string,unknown>={})=>({taxYear:year,sourceFactsConfirmed:true,allDistributionsReconciled:true,beneficiaries:[{id:"student1",name:"Jane Doe",studentTaxId:"123456789",outsideK12QualifiedDistributions:"0"}],expenses:[expense(year)],allocations:[{expenseId:"e1",sourceId:"q1",amount:"1200",creditAmount:"4000"}],loanBorrowers:[],coverdellAccounts:[],penaltyExceptions:[],...overrides});
const student={name:"Jane Doe",studentTaxId:"123456789",studentRole:"primary",qualifiedExpenses:"4000",studentSsnEligible:true,studentTinEligible:true,institutionEligible:true,expensesEligibilityConfirmed:true,form1098TRequirementMet:true,institutionEin:"123456789",priorYearsClaimed:0,completedFirstFourYearsBeforeYear:false,enrolledAtLeastHalfTime:true,pursuingDegreeOrCredential:true,felonyDrugConviction:false};
const education={primarySsnEligible:true,primaryTinEligible:true,claimedAsDependent:false,nonresidentAlien:false,aocBanInEffect:false,form8862Required:false,possessionIncomeExclusion:"0",aocStudents:[student],llcExpenses:"0"};
const raw=(year=2026)=>({...simpleW2Fixture,taxpayer:{...simpleW2Fixture.taxpayer,taxYear:year},w2s:[{...simpleW2Fixture.w2s[0],wages:"50000",socialSecurityWages:"50000",socialSecurityWithheld:"3100",socialSecurityTips:"0",medicareWages:"50000",medicareWithheld:"725",box12:[]}],form1099Q:[statement(year)],qualifiedEducationExpenses:{sourceFacts:facts(year)},educationExpenses:education});
const calculate=(value:unknown)=>calculateFederalTax(TaxYearInputSchema.parse(value));
describe("Federal education distribution source integration",()=>{
  it("holds a 2026 rollover until its documented destination receipt", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2027, 0, 5, 12));
    try {
      const rollover = (year: 2025 | 2026, amount = "4000") => parseInput({
        ...raw(year),
        educationExpenses: undefined,
        form1099Q: [statement(year, {
          grossDistribution: "4000", earnings: "800", basis: "3200",
          distributionDate: `${year}-12-20`,
          transfer: {
            kind: "qtp", amount, receivedDate: `${year + 1}-01-05`,
            sameBeneficiary: true, eligibleFamilyMember: false, priorRolloverWithin12Months: false,
          },
        })],
        qualifiedEducationExpenses: { sourceFacts: facts(year, { expenses: [], allocations: [] }) },
      });
      const source = rollover(2026);
      const amounts = (input: ReturnType<typeof rollover>, asOfDate?: string) => {
        const result = calculatePublicFederalTax(input, { asOfDate }).form1099Q;
        return [result?.trusteeToTrusteeTransfers.toFixed(), result?.taxableEarnings.toFixed(), result?.netPenalty.toFixed()];
      };
      expect(amounts(source, "2027-01-05")).toEqual(["4000", "0", "0"]);
      const noTransferredAmount = rollover(2026, "0");
      expect(amounts(noTransferredAmount, "2026-12-20")).toEqual(["0", "800", "80"]);
      expect(() => amounts(noTransferredAmount, "2026-12-19")).toThrow(/actual education-program transfer distribution date.*as-of date/i);
      expect(amounts(rollover(2025), "2025-12-31")).toEqual(["4000", "0", "0"]);
      expect(() => amounts(source, "2026-12-31")).toThrow(/actual education-program transfer receipt date.*as-of date/i);
      vi.setSystemTime(new Date(2027, 0, 4, 12));
      expect(() => amounts(source)).toThrow(/actual education-program transfer receipt date.*as-of date/i);
    } finally {
      vi.useRealTimers();
    }
  });

  it("binds dated actual 2026 ordinary cash 529 distributions on public replay", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 28, 12));
    try {
      const original = (year: 2025 | 2026, distributionDate?: string, overrides: Record<string, unknown> = {}) =>
        parseInput(JSON.parse(JSON.stringify({
          ...raw(year), educationExpenses: undefined,
          form1099Q: [statement(year, { distributionMedium: "cash", distributionDate, grossDistribution: "4000", earnings: "800", basis: "3200", ...overrides })],
          qualifiedEducationExpenses: { sourceFacts: facts(year, { expenses: [], allocations: [] }) },
        })));
      const amounts = (source: ReturnType<typeof original>, asOfDate?: string) => {
        const result = calculatePublicFederalTax(source, { asOfDate });
        return [result.form1099Q?.taxableEarnings.toFixed(), result.form1099Q?.netPenalty.toFixed()];
      };
      const sameDay = original(2026, "2026-11-28", { distributionCode: "1" });
      expect(amounts(sameDay, "2026-11-28")).toEqual(["800", "80"]);
      expect(amounts(original(2026), "2026-11-28")).toEqual(["800", "80"]);
      expect(amounts(original(2025, "2025-12-15"), "2025-11-28")).toEqual(["800", "80"]);
      expect(amounts(original(2026, "2026-12-15", { grossDistribution: "0", earnings: "0", basis: "0" }))).toEqual(["0", "0"]);

      const future = original(2026, "2026-12-15");
      const contextFree = calculateForm1099Q(future.form1099Q ?? [], future.qualifiedEducationExpenses, { taxYear: 2026 });
      expect([contextFree.taxableEarnings.toFixed(), contextFree.netPenalty.toFixed()]).toEqual(["800", "80"]);
      expect(() => amounts(sameDay, "2026-11-27")).toThrow(/actual cash 529 distribution date.*as-of date/i);
      expect(() => amounts(future)).toThrow(/actual cash 529 distribution date.*as-of date/i);
    } finally {
      vi.useRealTimers();
    }
  });

  it("binds actual 2026 cash 529 expense payments to the federal observation date", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 28, 12));
    try {
      const withReceipt = (year: 2025 | 2026, paidDate?: string, amount = "4000") => TaxYearInputSchema.parse({
        ...raw(year), educationExpenses: undefined,
        form1099Q: [statement(year, { distributionDate: `${year}-08-15`, grossDistribution: "4000", earnings: "800", basis: "3200" })],
        qualifiedEducationExpenses: { sourceFacts: facts(year, {
          expenses: paidDate ? [expense(year, { paidDate, amount, taxFreeAssistance: "0", educationCreditAmount: "0" })] : [],
          allocations: paidDate ? [{ expenseId: "e1", sourceId: "q1", amount, creditAmount: "0" }] : [],
        }) },
      });
      const amounts = (source: ReturnType<typeof withReceipt>, asOfDate?: string) => {
        const result = calculateFederalTax(source, { asOfDate });
        return [result.form1099Q?.taxableEarnings.toFixed(), result.form1099Q?.netPenalty.toFixed()];
      };
      const sameDay = withReceipt(2026, "2026-11-28");
      expect(amounts(sameDay, "2026-11-28")).toEqual(["0", "0"]);
      expect(amounts(withReceipt(2026))).toEqual(["800", "80"]);
      expect(amounts(withReceipt(2026, "2026-12-31", "0.00"))).toEqual(["800", "80"]);
      expect(amounts(withReceipt(2025, "2025-12-31"), "2025-11-28")).toEqual(["0", "0"]);
      expect(() => amounts(withReceipt(2026, "2026-12-31"))).toThrow(/actual cash 529 expense payment.*as-of date/i);
      expect(() => amounts(sameDay, "2026-11-27")).toThrow(/actual cash 529 expense payment.*as-of date/i);
      expect(() => amounts(sameDay, "2026-11-29")).toThrow(/valid calculation as-of date/i);
      expect(() => amounts(sameDay, "2026-11-31")).toThrow(/valid calculation as-of date/i);
    } finally {
      vi.useRealTimers();
    }
  });

  it("holds a future annual cash 529 receipt without an elected source allocation", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 28, 12));
    try {
      const withReceipt = (paidDate: string) => ({
        ...raw(), educationExpenses: undefined,
        form1099Q: [statement(2026, { distributionMedium: "cash", distributionDate: "2026-08-15", grossDistribution: "2000", earnings: "400", basis: "1600" }),
          statement(2026, { sourceId: "q2", accountId: "account2", distributionMedium: "cash", distributionDate: "2026-08-16", grossDistribution: "2000", earnings: "400", basis: "1600" })],
        qualifiedEducationExpenses: { sourceFacts: facts(2026, {
          expenses: [expense(2026, { category: "k12_tuition", paidDate, amount: "4000", taxFreeAssistance: "0", educationCreditAmount: "0" })],
          allocations: [],
        }) },
      });
      const observed = calculate(withReceipt("2026-11-28"));
      expect(observed.form1099Q?.adjustedQEE.toFixed()).toBe("4000");
      expect(observed.form1099Q?.taxableEarnings.toFixed()).toBe("0");
      expect(() => calculate(withReceipt("2026-12-31"))).toThrow(/actual cash 529 expense payment.*as-of date/i);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps prepaid-only and fully refunded receipts outside the cash 529 observation rule", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 28, 12));
    try {
      const receipt = expense(2026, { paidDate: "2026-12-31", amount: "4000", taxFreeAssistance: "0", educationCreditAmount: "0" });
      const cash = statement(2026, { sourceId: "cash", accountId: "cash-account", distributionMedium: "cash",
        grossDistribution: "4000", earnings: "800", basis: "3200", distributionDate: "2026-08-15" });
      const original = { ...raw(), educationExpenses: undefined };
      const mixed = calculate({ ...original, form1099Q: [cash,
        statement(2026, { distributionMedium: "in_kind_prepaid_tuition", grossDistribution: "4000", earnings: "800", basis: "3200" })],
      qualifiedEducationExpenses: { sourceFacts: facts(2026, {
        expenses: [receipt], allocations: [{ sourceId: "q1", expenseId: "e1", amount: "4000", creditAmount: "0" }],
        inKindBenefits: [{ id: "provided1", sourceId: "q1", expenseId: "e1", amount: "4000", providedDate: "2026-08-15",
          qualificationConfirmed: true, sourceReference: "original prepaid benefit" }],
      }) } });
      expect(mixed.form1099Q?.taxableEarnings.toFixed()).toBe("800");
      expect(mixed.form1099Q?.netPenalty.toFixed()).toBe("80");

      const refunded = calculate({ ...original, form1099Q: [cash], qualifiedEducationExpenses: { sourceFacts: facts(2026, {
        expenses: [{ ...receipt, paidDate: "2026-11-27", refundedAmount: "4000", refundHistoryCompleteConfirmed: true }], allocations: [],
        expenseRefunds: [{ id: "refund1", expenseId: "e1", amount: "4000", receivedDate: "2026-11-28", receivedByBeneficiary: true,
          disposition: "cash_retained", sourceReference: "original refund", sourceFactsConfirmed: true }],
      }) } });
      expect(refunded.form1099Q?.taxableEarnings.toFixed()).toBe("800");
      expect(refunded.form1099Q?.netPenalty.toFixed()).toBe("80");
    } finally {
      vi.useRealTimers();
    }
  });

  it("binds actual 2026 cash 529 expense refunds to the federal observation date", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 28, 12));
    try {
      const withRefund = (year: 2025 | 2026, refund: "0" | "1000" | "4000", qualified = true) => {
        const amount = refund === "0" ? "4000" : refund === "1000" ? "3000" : "0";
        return TaxYearInputSchema.parse({ ...raw(year), educationExpenses: undefined,
          form1099Q: [statement(year, { distributionDate: `${year}-08-15`, grossDistribution: "4000", earnings: "800", basis: "3200" })],
          qualifiedEducationExpenses: { sourceFacts: facts(year, {
            expenses: [expense(year, { amount: "4000", refundedAmount: refund, taxFreeAssistance: "0", educationCreditAmount: "0",
              qualificationConfirmed: qualified, ...(refund === "0" ? {} : { refundHistoryCompleteConfirmed: true }) })],
            allocations: amount === "0" ? [] : [{ expenseId: "e1", sourceId: "q1", amount, creditAmount: "0" }],
            expenseRefunds: refund === "0" ? [] : [{ id: "refund", expenseId: "e1", amount: refund, receivedDate: `${year}-11-28`,
              receivedByBeneficiary: true, disposition: "cash_retained", sourceReference: "Fictional institution refund", sourceFactsConfirmed: true }],
          }) },
        });
      };
      const amounts = (source: ReturnType<typeof withRefund>, asOfDate: string) => {
        const result = calculateFederalTax(source, { asOfDate }).form1099Q;
        return [result?.adjustedQEE.toFixed(), result?.taxableEarnings.toFixed(), result?.netPenalty.toFixed()];
      };
      const partial = withRefund(2026, "1000");
      expect(amounts(withRefund(2026, "0"), "2026-11-27")).toEqual(["4000", "0", "0"]);
      expect(amounts(partial, "2026-11-28")).toEqual(["3000", "200", "20"]);
      expect(amounts(withRefund(2025, "1000"), "2025-11-27")).toEqual(["3000", "200", "20"]);
      const projected = calculateForm1099Q(required(partial.form1099Q), partial.qualifiedEducationExpenses, { taxYear: 2026 });
      expect(projected.taxableEarnings.toFixed()).toBe("200");
      const prepaid = ordinaryEducationRefundFixture(2026);
      required(prepaid.qualifiedEducationExpenses?.sourceFacts?.expenseRefunds?.[0]).receivedDate = "2026-12-31";
      expect(calculateFederalTax(TaxYearInputSchema.parse(prepaid), { asOfDate: "2026-11-27" }).form1099Q?.taxableEarnings.toFixed()).toBe("300");

      expect(() => amounts(partial, "2026-11-27")).toThrow(/actual cash 529 expense refund.*as-of date/i);
      for (const qualified of [true, false]) {
        const full = withRefund(2026, "4000", qualified);
        expect(amounts(full, "2026-11-28")).toEqual(["0", "800", "80"]);
        expect(() => amounts(full, "2026-11-27")).toThrow(/actual cash 529 expense refund.*as-of date/i);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("binds annual cash 529 expense refunds without a source allocation", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 28, 12));
    try {
      const distribution = statement(2026, { distributionMedium: "cash", distributionDate: "2026-08-15", grossDistribution: "2000", earnings: "400", basis: "1600" });
      const input = TaxYearInputSchema.parse({ ...raw(), educationExpenses: undefined,
        form1099Q: [distribution, { ...distribution, sourceId: "q2", accountId: "account2" }],
        qualifiedEducationExpenses: { sourceFacts: facts(2026, {
          expenses: [expense(2026, { category: "k12_tuition", amount: "4000", refundedAmount: "1000", taxFreeAssistance: "0",
            educationCreditAmount: "0", refundHistoryCompleteConfirmed: true })], allocations: [],
          expenseRefunds: [{ id: "refund", expenseId: "e1", amount: "1000", receivedDate: "2026-11-28", receivedByBeneficiary: true,
            disposition: "cash_retained", sourceReference: "Fictional institution refund", sourceFactsConfirmed: true }],
        }) },
      });
      expect(calculateFederalTax(input).form1099Q?.taxableEarnings.toFixed()).toBe("200");
      expect(() => calculateFederalTax(input, { asOfDate: "2026-11-27" })).toThrow(/actual cash 529 expense refund.*as-of date/i);
    } finally {
      vi.useRealTimers();
    }
  });

  it("checks actual room and board payments when the cash calculation uses period capacity", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 28, 12));
    try {
      for (const annual of [false, true]) {
        const { input, form, facts } = roomBoardPeriodFixture(2026);
        const receipt = facts.expenses?.[0];
        if (!receipt) throw new Error("Missing original synthetic room and board receipt");
        form.distributionMedium = "cash";
        facts.inKindBenefits = [];
        if (annual) {
          Object.assign(form, { grossDistribution: "5000", basis: "4000", earnings: "1000" });
          input.form1099Q?.push({ ...form, sourceId: "cash2", accountId: "cash-account2" });
          facts.allocations = [];
        }
        receipt.paidDate = "2026-11-28";
        const observed = calculate(input);
        expect(observed.form1099Q?.adjustedQEE.toFixed()).toBe("6000");
        expect(observed.form1099Q?.netPenalty.toFixed()).toBe("80");
        receipt.paidDate = "2026-12-31";
        expect(() => calculate(input)).toThrow(/actual cash 529 expense payment.*as-of date/i);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("reconciles omitted 2026 student TIN with the actual household", () => {
    const base = raw();
    const input = {
      ...base, form1099Q: [], qualifiedEducationExpenses: undefined,
      educationExpenses: { ...education, aocStudents: [{ ...student, studentTinEligible: undefined }] },
    };
    const withHouseholdTin = (tinIssuedByDueDate: boolean) => ({
      ...input, taxpayer: { ...base.taxpayer, primary: { ...base.taxpayer.primary, tinIssuedByDueDate } },
    });
    expect(calculate(withHouseholdTin(true)).form8863?.aocAfterPhaseOut.toFixed()).toBe("2500");
    expect(() => calculate(withHouseholdTin(false))).toThrow(/SSN.*timely TIN/i);
  });

  it("holds contradictory 2026 claimant TIN even when the other spouse is the student", () => {
    const base = raw();
    const input = {
      ...base, form1099Q: [], qualifiedEducationExpenses: undefined,
      w2s: base.w2s.map(source => ({ ...source, accountHolder: "primary" })),
      standardDeductionFacts: { ...base.standardDeductionFacts, spouseCanBeClaimedAsDependent: false, spouseDeathDate: null },
      educationExpenses: { ...education, primarySsnEligible: false, spouseSsnEligible: true,
        aocStudents: [{ ...student, studentSsnEligible: false }] },
    };
    const withSpouseTin = (tinIssuedByDueDate: boolean) => ({
      ...input, taxpayer: { ...base.taxpayer, filingStatus: "married_filing_jointly",
        primary: { ...base.taxpayer.primary, employmentValidSsnIssuedByDueDate: false, tinIssuedByDueDate: true },
        spouse: { firstName: "Chris", lastName: "Doe", ssn: "555-66-7777", dateOfBirth: "1985-05-06",
          employmentValidSsnIssuedByDueDate: true, tinIssuedByDueDate },
      },
    });
    expect(calculate(withSpouseTin(true)).form8863?.aocAfterPhaseOut.toFixed()).toBe("2500");
    expect(() => calculate(withSpouseTin(false))).toThrow(/spouse.*SSN.*timely TIN/i);
  });

  it("routes actual in-kind benefits and remaining cash expenses without duplicating income",()=>{
    for (const year of [2025,2026]) {
      const sourceFacts=facts(year,{expenses:[expense(year,{amount:"10000",taxFreeAssistance:"0",educationCreditAmount:"0"})],allocations:[{sourceId:"q1",expenseId:"e1",amount:"4000",creditAmount:"0"},{sourceId:"cash",expenseId:"e1",amount:"6000",creditAmount:"0"}],inKindBenefits:[{id:"provided1",sourceId:"q1",expenseId:"e1",amount:"4000",providedDate:`${year}-08-15`,qualificationConfirmed:true,sourceReference:"actual-plan-benefit"}]});
      const input={...raw(year),educationExpenses:undefined,form1099Q:[statement(year,{distributionMedium:"in_kind_prepaid_tuition",grossDistribution:"4000",earnings:"800",basis:"3200"}),statement(year,{sourceId:"cash",accountId:"cash-account",distributionMedium:"cash",grossDistribution:"8000",earnings:"1600",basis:"6400"})],qualifiedEducationExpenses:{sourceFacts}};
      const result=calculate(input);
      expect(result.form1099Q?.taxableEarnings.toFixed()).toBe("400");
      expect(result.form1099Q?.netPenalty.toFixed()).toBe("40");
      expect(result.agi.toFixed()).toBe("50400");
      expect(result.allLines.filter(line=>line.form==="Sched 1"&&line.line==="8z")).toHaveLength(1);
      expect(result.allLines.find(line=>line.form==="Sched 1"&&line.line==="8z")?.value.toFixed()).toBe("400");
      expect(()=>calculate({...input,qualifiedEducationExpenses:{sourceFacts:{...sourceFacts,inKindBenefits:undefined}}})).toThrow(/actual in-kind benefit source/i);
    }
  });
  it("routes bounded whole-account disqualification once for actual recipients",()=>{
    for (const year of [2025,2026]) {
      const input={...raw(year),educationExpenses:undefined,form1099Q:[disqualifiedEducationSource({taxYear:year,prohibitedTransactionDate:`${year}-06-01`})],qualifiedEducationExpenses:disqualifiedEducationSummary({taxYear:year})};
      const result=calculate(input);
      expect(result.form1099Q?.taxableEarnings.toFixed()).toBe("300");
      expect(result.form1099Q?.netPenalty.toFixed()).toBe("30");
      expect(result.agi.toFixed()).toBe("50300");
      expect(result.allLines.filter(line=>line.form==="Sched 1"&&line.line==="8z")).toHaveLength(1);
      expect(result.allLines.find(line=>line.form==="Sched 1"&&line.line==="8z")?.value.toFixed()).toBe("300");
      expect(result.allLines.find(line=>line.form==="Form5329 education"&&line.line==="primary:primary:8")?.value.toFixed()).toBe("30");
      const other=calculate({...input,form1099Q:[{...input.form1099Q[0],recipientOwner:"other",recipientId:"actual-beneficiary"}]});
      expect(other.agi.toFixed()).toBe("50000");
      expect(other.form1099Q?.netPenalty.isZero()).toBe(true);
    }
  });
  it("uses actual return year for the2026 K12 cap and preserves unknown sources",()=>{
    const input={...raw(),educationExpenses:undefined,form1099Q:[statement(2026,{grossDistribution:"20000",earnings:"4000",basis:"16000"})],qualifiedEducationExpenses:{sourceFacts:facts(2026,{expenses:[expense(2026,{category:"k12_tuition",amount:"20000",taxFreeAssistance:"0",educationCreditAmount:"0"})],allocations:[{expenseId:"e1",sourceId:"q1",amount:"20000",creditAmount:"0"}]})}};
    const result=calculate(input);
    expect(result.form1099Q?.taxYear).toBe(2026);expect(result.form1099Q?.adjustedQEE.toString()).toBe("20000");expect(result.form1099Q?.taxableEarnings.toString()).toBe("0");
    expect(()=>calculate({...input,qualifiedEducationExpenses:undefined})).toThrow(/source|actual/i);
  });
  it("routes the published credit-coordination example once for actual return recipients",()=>{
    const result=calculate({...raw(),form1099Q:[statement(),statement(2026,{sourceId:"q2",accountId:"account2",recipientOwner:"other",recipientId:"external-student",grossDistribution:"1000",earnings:"200",basis:"800"})]});
    expect(result.form1099Q?.taxableEarnings.toString()).toBe("735");expect(result.otherIncome.toString()).toBe("735");expect(result.agi.toString()).toBe("50735");
    expect(result.form1099Q?.netPenalty.toString()).toBe("2");expect(result.form1099Q?.perRecipient.find(item=>item.owner==="other")?.taxableEarnings.toString()).toBe("200");
    expect(result.form8863?.aocAfterPhaseOut.toString()).toBe("2500");expect(result.form8863?.totalRefundable.toString()).toBe("1000");
    expect(result.allLines.filter(line=>line.form==="Sched 1"&&line.line==="8z").at(-1)?.value.toString()).toBe("735");
    expect(()=>calculate({...raw(),form1099Q:[statement(2026,{recipientOwner:"spouse"})]})).toThrow(/spouse|joint/i);
  });
  it("rejects a source credit allocation without an actual claimed student",()=>{
    expect(()=>calculate({...raw(2025),educationExpenses:undefined})).toThrow(/credit.*student|student.*credit/i);
  });
  it("rejects a taxed allocation when the actual linked credit is zero",()=>{
    const input=raw(2025);
    expect(()=>calculate({...input,w2s:[{...input.w2s[0],wages:"100000",federalWithheld:"25000"}]})).toThrow(/allocation.*credit|credit.*allocation/i);
    expect(()=>calculate({...input,w2s:[{...input.w2s[0],wages:"1000"}],educationExpenses:{...education,aocStudents:[],llcExpenses:"4000",llcStudents:[{...student,courseEligibilityConfirmed:true}]}})).toThrow(/allocation.*credit|credit.*allocation/i);
  });
  it("validates an outside recipient's credit allocation without moving their income onto this return",()=>{
    const input={...raw(2025),form1099Q:[statement(2025,{recipientOwner:"other",recipientId:"external-account-owner",recipientNotBeneficiary:true})]};
    expect(()=>calculate({...input,w2s:[{...input.w2s[0],wages:"100000",federalWithheld:"25000"}]})).toThrow(/allocation.*credit|credit.*allocation/i);
    const result=calculate(input);
    expect(result.form1099Q?.creditAllocations[0]?.taxableEarningsCausedByCredit.toString()).toBe("717");
    expect(result.form1099Q?.perRecipient.find(item=>item.owner==="other")?.taxableEarnings.toString()).toBe("735");
    expect(result.form1099Q?.taxableEarnings.toString()).toBe("0");
    expect(result.form1099Q?.netPenalty.toString()).toBe("0");
    expect(result.otherIncome.toString()).toBe("0");
    expect(result.agi.toString()).toBe("50000");
    expect(result.form8863?.aocAfterPhaseOut.toString()).toBe("2500");
  });
  it("does not use another LLC student to validate an ineligible allocation",()=>{
    expect(()=>calculate({...raw(2025),educationExpenses:{...education,aocStudents:[],llcExpenses:"6000",llcStudents:[{...student,courseEligibilityConfirmed:false},{...student,name:"Other student",studentTaxId:"111223333",studentRole:"dependent",qualifiedExpenses:"2000",courseEligibilityConfirmed:true}]}})).toThrow(/allocation.*credit|credit.*allocation/i);
  });
  it("refuses ambiguous legacy PartII totals alongside actual education sources",()=>{
    expect(()=>calculate({...raw(2025),form5329:{educationAccountDistributionsIncludedInIncome:"735",educationAccountDistributionsExcepted:"717"}})).toThrow(/education.*source|source.*education/i);
    const knownZero=calculate({...raw(2025),form5329:{educationAccountDistributionsIncludedInIncome:"0",educationAccountDistributionsExcepted:"0"}});
    expect(knownZero.form1099Q?.netPenalty.toString()).toBe("2");
  });
  it("requires actual loan sources when529 excluded earnings overlap a loan-interest claim",()=>{
    const source=facts(2025,{expenses:[expense(2025,{category:"student_loan",amount:"10000",taxFreeAssistance:"0",educationCreditAmount:"0",borrowerId:"borrower1",beneficiaryOrSibling:true,studentLoanInterestAmount:"1000",studentLoanInterestDeducted:"800"})],allocations:[{expenseId:"e1",sourceId:"q1",amount:"10000",creditAmount:"0",loanInterestAmount:"1000"}],loanBorrowers:[{id:"borrower1",owner:"primary",priorQualifiedDistributions:"0",otherCurrentQualifiedDistributions:"0"}]});
    expect(()=>calculate({...raw(2025),educationExpenses:undefined,adjustments:{studentLoanInterest:"1000"},form1099Q:[statement(2025,{grossDistribution:"10000",earnings:"2000",basis:"8000"})],qualifiedEducationExpenses:{sourceFacts:source}})).toThrow(/loan.*source|source.*loan/i);
  });
});
