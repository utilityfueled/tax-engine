import { completeMortgageSource, completeMortgageWorksheet } from "../../guided-interview/complete-facts";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";

export function homeowner(year: 2025 | 2026) {
  const state = ordinaryW2Interview(year);
  const w2 = state.sectionData["income-w2"]?.entries[0];
  const deductions = state.sectionData.deductions;
  if (!w2 || !deductions) throw new Error("Missing synthetic wage and deduction records");
  Object.assign(w2, { wages:"35000", federalWithheld:"1000", socialSecurityWages:"35000",socialSecurityWithheld:"2170",
    medicareWages:"35000",medicareWithheld:"507.50",stateTaxReporting:"single",state:"OH",stateWages:"35000",stateWithheld:"1074.50" });
  Object.assign(deductions, { method:"itemized", mortgageInterest:"15000", mortgageWorksheet:{...completeMortgageWorksheet,sourceTaxYear:String(year)},
    mortgageEntries:[{...completeMortgageSource,sourceTaxYear:String(year), mortgageInterest:"15000", interestPaidByReturnAmount:"15000",
      mortgageAcquisitionDate:null,propertyTaxPaid:"6100", propertyTaxDisbursementConfirmed:true}] });
  const draft={...ordinaryW2PaperFacts(year),ordinaryReturnConfirmed:null,homeowner:{
    borrowerName:"Jordan A Example",borrowerTinLast4:"3333",propertyAddress:completeMortgageSource.propertyAddress,
    propertyTaxRecordReference:"County current tax receipt",taxingAuthority:"Franklin County",paidDate:year+"-09-10",paidAmount:"6100",
    eligiblePropertyTaxConfirmed:true,onlyHomeownerItemsConfirmed:true,soleOwnerAndAssessmentConfirmed:true,
    paidFromOwnFundsConfirmed:true,allPayrollWithholdingReconciled:true,
  }};
  return {state,draft};
}
export const homeownerOriginalDocument = {
  id: "actual-homeowner-original", name: "mortgage-2026.pdf", kind: "unknown", taxYear: 2026,
  uploadedAt: "2026-12-01T10:00:00.000Z", size: 700, coverage: "needs-review", label: "Unclassified",
  notes: "Fictional local mortgage statement", matchedFixtureId: null, seededFactIds: [],
} satisfies import("@tax-engine/contracts").WorkspaceDocumentRecord;
