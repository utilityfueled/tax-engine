import { TaxYearInputSchema } from "@/models/inputs";
import { OhioSchoolDistrictFactsSchema } from "@/models/ohio-school-district";
import { buildGuidedW2SourceContext, buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { confirmGuidedW2StateLocalSources } from "@/lib/guided-w2-state-local-facts";
import { confirmGuidedOhioPaymentFacts } from "@/lib/guided-ohio-payment-facts";
import { confirmGuidedOhioResidencyFacts } from "@/lib/guided-ohio-residency-facts";
import { confirmGuidedOhioReturnHeaderSources } from "@/lib/guided-ohio-return-header-sources";
import { confirmGuidedOhioSchoolDistrictFacts } from "@/lib/guided-ohio-school-district-facts";
import { confirmGuidedFederalOrdinaryPaperDraft } from "@/lib/guided-federal-ordinary-paper-sources";
import { confirmTwoEmployerPaperDraft } from "@/lib/guided-two-employer-paper";
import { ohioPrivateTwoW2Guided } from "./oh-private-two-w2-guided";
import { required, enteredSchoolDraft } from "./guided-oh-school-district-complete";
import { talawandaWithInterest, reviewerB2 } from "./oh-sd-100-non-wage-income";
import { enteredOhioHeaderDraft } from "./oh-return-header-sources";

export function ohioSchoolWagesAndBank(code: "0909" | "2301", singleEmployer = false, settlement: "refund" | "timely-balance" | "exact" | "exact-missing-credit" = "refund") {
  const timelyBalance = settlement === "timely-balance";
  const exact = settlement === "exact" || settlement === "exact-missing-credit";
  const through = timelyBalance ? "2026-04-15" : "2026-12-03";
  const state = ohioPrivateTwoW2Guided({ interest: "1500.01" });
  const input = code === "0909" ? talawandaWithInterest() : reviewerB2();
  const county = code === "0909" ? "Butler" : "Fairfield";
  const school = OhioSchoolDistrictFactsSchema.parse(input.ohioSchoolDistrict);
  const data = required(state.sectionData["state-return"]);
  const address = input.taxpayer.address, district = school.residence.lookup.districtName;
  Object.assign(required(state.sectionData["personal-info"]), { addressLine1: address.street, city: address.city, zip: address.zip });
  const wages = required(state.sectionData["income-w2"]).entries;
  if (singleEmployer) {
    wages.splice(1);
    const first = required(wages[0]);
    Object.assign(first, { wages:"35000",federalWithheld:"2000",socialSecurityWages:"35000",socialSecurityWithheld:"2170",medicareWages:"35000",medicareWithheld:"507.50",stateWages:"35000",stateWithheld:"600" });
    Object.assign(required(required(first.stateLocalSources).stateRows[0]),{wages:"35000",withheld:"600"});
  }
  for (const [index, item] of wages.entries()) {
    const exactWithholding = code === "0909" ? (index === 0 ? "170" : "171") : "350";
    const schoolWithholding = exact ? exactWithholding : timelyBalance ? "300" : singleEmployer ? "800" : "400";
    item.localWages = item.wages;
    item.localTaxWithheld = schoolWithholding;
    item.localityName = code;
    const own = required(item.stateLocalSources);
    const local = required(input.w2s[0]?.stateLocalSources?.localRows[0]);
    const packet = { ...own, localReporting: "single" as const,
      localRows: [{ ...local, sourceReference: "Separate employer school row " + index, localityName: code, wages: item.wages, withheld: schoolWithholding }] };
    item.stateLocalSources = confirmGuidedW2StateLocalSources(required(buildGuidedW2SourceContext(state)), index, packet);
  }
  const federal = TaxYearInputSchema.parse(required(buildTaxInputFromGuidedData(state)));
  const person = federal.taxpayer.primary;
  const owner = { firstName: person.firstName, lastName: person.lastName, ssn: person.ssn, dateOfBirth: required(person.dateOfBirth) };
  const residence = required(data.ohioResidency);
  const wagesAndInterest = required(residence.owners[0]);
  const amounts = required(wagesAndInterest.amounts);
  Object.assign(required(amounts.wages), { federalAmount: "35000", residentAmount: "35000" });
  Object.assign(required(amounts.interestDividends), { federalAmount: "1500.01", residentAmount: "1500.01" });
  data.ohioResidency = confirmGuidedOhioResidencyFacts(federal, { ...residence, schoolDistrictStatus: "actual_district_sources_required" });
  data.ohioPayments = confirmGuidedOhioPaymentFacts(federal, { ...required(data.ohioPayments), currentTiming: { kind: "expected", expectedDate: through, asOfDate: through } });
  school.owner.originalTaxpayer = owner;
  const coverage = required(school.w2Sources[0]);
  if (!singleEmployer) school.w2Sources.push({ ...structuredClone(coverage), w2Index: 1, sourceReference: "Second employer school original" });
  Object.assign(school.payments.account, { accountName: person.firstName + " " + person.lastName, accountSsn: person.ssn, asOfDate: through });
  school.payments.currentTiming = { kind: "expected", expectedDate: through, asOfDate: through };
  if (timelyBalance || settlement === "exact") school.payments.account.currentOriginalReturnPaymentCredited = "0";
  if (timelyBalance) {
    school.payments.remainingTaxPayment = {status:"expected_payment",sourceReference:"Planned district return payment",sourceFactsConfirmed:true,date:through,amountAppliedToTax:"100"};
  }
  data.ohioSchoolDistrict = confirmGuidedOhioSchoolDistrictFacts(federal, enteredSchoolDraft(school), data.ohioResidency, data.ohioPayments);
  const header = enteredOhioHeaderDraft();
  Object.assign(header, { asOfDate: through });
  header.owner.originalTaxpayer = owner;
  header.residence.originalAddress = structuredClone(address);
  Object.assign(header.finderOriginal, { originalAddress: structuredClone(address), districtCode: code, districtName: district,
    countyName: county, lookupDate: school.residence.lookup.lookupDate, schoolIncomeTax: "reported" });
  Object.assign(header.countyOriginal, { originalAddress: structuredClone(address), countyName: county });
  Object.assign(header.officialInventoryOriginal, { districtCode: code, districtName: district, printedPage: code === "0909" ? "55" : "49",
    rateDisplay: code === "0909" ? ".0100" : ".0200", taxBaseDisplay: code === "0909" ? "T" : "E" });
  data.ohioReturnHeaderSources = confirmGuidedOhioReturnHeaderSources(federal, header, data.ohioResidency, data.ohioPayments, data.ohioSchoolDistrict);
  const federalPaper = required(state.federalOrdinaryPaperDraft);
  state.federalOrdinaryPaperDraft = singleEmployer
    ? confirmGuidedFederalOrdinaryPaperDraft(state, { ...federalPaper, secondW2: undefined, twoEmployersConfirmed: null })
    : confirmTwoEmployerPaperDraft(state, federalPaper);
  return state;
}
