import assert from "node:assert/strict";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../guided-interview/ordinary-w2-paper";

export function jointWageInterview(year: 2025 | 2026) {
  const state = ordinaryW2Interview(year);
  state.segmentation.filingStatus = "mfj";
  const personal = state.sectionData["personal-info"];
  const wages = state.sectionData["income-w2"];
  assert.ok(personal?.standardDeductionFacts && wages);
  personal.spouse = { firstName: "Casey", lastName: "River", ssn: "234-56-7888", dateOfBirth: "1983-01-01",
    usResidencyMonths: "12", employmentValidSsnIssuedByDueDate: true };
  personal.livedWithSpouseAtAnyTimeDuringYear = true;
  Object.assign(personal.standardDeductionFacts, { spouseBlind: false, spouseCanBeClaimedAsDependent: false, spouseDeceased: false });
  const first = wages.entries[0];
  Object.assign(first, { wages: "35000", federalWithheld: "2000", accountHolder: "primary" });
  wages.entries.push({ ...first, accountHolder: "spouse", employerName: "River Storage", employerEin: "23-4567800" });
  const base = ordinaryW2PaperFacts(year);
  const draft = { ...base, secondW2: { paperStatutoryEmployee: false, copyBDelivery: "separate-paper" as const, copyBDocumentId: "", sourceReference: "Casey W2",
      employeeFirstName: "Casey", employeeMiddleInitial: "J", employeeLastName: "River", employeeSsn: "234-56-7888", copyBConfirmed: true },
    jointWages: { spouseMiddleInitial: "J", spouseOccupation: "Teacher", bothAgreeToFile: true, onlyWagesConfirmed: true,
      spouseCampaignFund: false, spouseMainHome: true, spouseIpPin: false, spouseDigitalAssets: false, spouseWorkAuthorized: year === 2026 ? true : null } };
  return { state, draft };
}
