import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { hasJointQualifiedDividendPaperFacts } from "./guided-qualified-dividend-paper";
import { hasGuidedAotc } from "./guided-llc-paper";
import { calculateJointWageWithQualifiedDividend, calculateOrdinaryEducationReturn, digestJointDividendSources, digestJointEducationSources } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { combineGivenNameWithMiddleInitial, normalizeMiddleInitial } from "./guided-taxpayer-identity";
import { DaycareReceipt, JointDaycareFacts } from "@/engine/forms/ordinary-daycare";
import { buildTaxInputFromGuidedData } from "./guided-interview-bridge";
import { DomesticScheduleBAnswersSchema, exceedsScheduleBIncomeThreshold } from "@/models/ordinary-bank-interest";
import { hasJointBankInterestPaperFacts, readJointBankInterestPaperSource } from "./guided-bank-interest-paper";
import { buildInterestInputs, enteredInterestSources } from "./guided-interest-originals";
import { readRefundableChildEvidence, type RefundableChildDraft, headHouseholdPaperInputs, type HeadHouseholdDraft } from "./guided-head-household-child";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { digestRefundableJointFamilySources, digestJointFamilyBankSources, digestJointDaycareSources, calculateJointWagesWithBankInterest, digestJointBankInterestSources, digestJointTwoChildSources, calculateJointTwoChildForm1040, calculateHeadOfHouseholdChildForm1040, calculateJointFamilyForm1040, digestJointFamilySources, calculateJointOrdinaryWageForm1040, digestJointWageSources } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { currentLocalCivilDate } from "@/utils/civil-date";
import { collectJointWageOriginal, type GuidedFederalOrdinaryPaperDraft } from "./guided-federal-ordinary-paper-sources";
import type { GuidedTraditional401kDraft } from "./guided-traditional-401k-paper";
import type { GuidedFlowState } from "./guided-interview-flow";
import { guidedSourceValuesSnapshot } from "./guided-source-confirmation";
import { isStartedW2 } from "./guided-w2-facts";
import { bankPaperDocuments, readVerifiedBankCopy, workspaceMatchesTwoW2Originals } from "./guided-two-employer-paper";
import { canSelectJointTuitionOriginal, readJointTuitionAttachment } from "./guided-joint-aotc-original";

export interface JointChildDraft {
  ohioMiddleInitial?: string;
  sourceReference?: string; relationship?: "" | "Son" | "Daughter";
  sharedUsHomeConfirmed?: boolean | null; dependencyTestsConfirmed?: boolean | null;
  noForm8862Required?: boolean | null; fullTimeStudent?: boolean | null; permanentlyDisabled?: boolean | null;
  ordinaryWagesAndChildCreditOnly?: boolean | null;
}
export interface JointWageDraft {
  onlyWagesAndAotcConfirmed?: boolean | null;
  retirementPlans?: Partial<Record<"primary" | "spouse", GuidedTraditional401kDraft>>;
  noIncomeSpouse?: "primary" | "spouse";
  spouseWithoutWages?: "primary" | "spouse";
  spouseWithoutWagesIncome?: "none" | "savings-interest";
  refundableChild?: RefundableChildDraft;
  daycare?: HeadHouseholdDraft["daycare"];
  child?: JointChildDraft;
  secondChild?: JointChildDraft;
  bankStatementReference?: string; bankRecipientName?: string; bankRecipientLastFour?: string;
  jointWagesInterestAndChildCreditConfirmed?: boolean | null;
  jointWagesAndInterestOnlyConfirmed?: boolean | null; noOtherScheduleBTriggersConfirmed?: boolean | null;
  noOtherDividendScheduleBTriggersConfirmed?: boolean | null;
  spouseMiddleInitial: string; spouseOccupation: string;
  spouseMainHome?: boolean | null; spouseCampaignFund?: boolean | null; spouseWorkAuthorized?: boolean | null;
  spouseDigitalAssets?: boolean | null; spouseIpPin?: boolean | null; bothAgreeToFile?: boolean | null; onlyWagesConfirmed?: boolean | null;
}

export function hasJointWagePaperFacts(state: GuidedFlowState) {
  return hasJointQualifiedDividendPaperFacts(state) || hasJointBankInterestPaperFacts(state) || (state.segmentation.filingStatus === "mfj" && state.segmentation.incomeTypes.length === 1 &&
    state.segmentation.incomeTypes[0] === "w2-wages" && state.segmentation.lifeEvents.length === 0);
}

export function canSelectJointBankOriginal(state: GuidedFlowState) {
  return state.taxYear === 2026 && hasJointBankInterestPaperFacts(state) &&
    !state.sectionData["personal-info"]?.dependents?.length &&
    enteredInterestSources(state.sectionData["income-investments"]?.interestEntries).length === 1;
}

function inputs(state: GuidedFlowState, draft: GuidedFederalOrdinaryPaperDraft) {
  const joint = draft.jointWages;
  const bankMode = hasJointBankInterestPaperFacts(state);
  const dividendMode = hasJointQualifiedDividendPaperFacts(state);
  const education = hasGuidedAotc(state);
  const bankDraftStarted = Boolean(joint?.bankStatementReference || joint?.bankRecipientName || joint?.bankRecipientLastFour ||
    joint?.jointWagesInterestAndChildCreditConfirmed === true || joint?.jointWagesAndInterestOnlyConfirmed != null || joint?.noOtherScheduleBTriggersConfirmed != null ||
    joint?.spouseWithoutWages || joint?.spouseWithoutWagesIncome);
  if (!bankMode && bankDraftStarted) throw new Error("Review the saved bank evidence against the selected income sources.");
  const personal = state.sectionData["personal-info"];
  const children = personal?.dependents ?? [];
  const [child, secondChild] = children;
  if (children.length > 2 || Boolean(secondChild) !== Boolean(joint?.secondChild)) throw new Error("Confirm each dependent against their current records.");
  const facts = joint?.child;
  const receipt = joint?.daycare && DaycareReceipt.parse(joint.daycare);
  if (receipt && (bankMode || draft.household || children.length !== 1 || joint?.onlyWagesConfirmed === true || facts?.ordinaryWagesAndChildCreditOnly === true)) {
    throw new Error("Confirm the joint return with one child, both W-2s and the paid daycare receipt.");
  }
  const care = receipt && JointDaycareFacts.parse(buildTaxInputFromGuidedData(state)?.dependentCare);
  if (child && (!facts || joint?.spouseMainHome !== true || personal?.livedWithSpouseAtAnyTimeDuringYear !== true ||
      personal.childTaxCredit?.bonaFidePuertoRicoResident !== false ||
      ![personal.childTaxCredit.puertoRicoExcludedIncome, personal.childTaxCredit.form4563ExcludedIncome].every(amount => typeof amount === "string" && /^0+(?:\.0+)?$/.test(amount.trim())) ||
      personal.tinIssuedByDueDate === false || personal.spouse?.tinIssuedByDueDate === false)) {
    throw new Error("Confirm the child, parental identification and the shared U.S. home.");
  }
  const standard = personal?.standardDeductionFacts;
  const spouse = personal?.spouse;
  const wages = state.sectionData["income-w2"]?.entries.filter(isStartedW2) ?? [];
  const claimant = personal?.eicClaimantEligibility;
  const spouseHome = claimant?.sourceFactsConfirmed && claimant.sourceTaxYear?.trim() === String(state.taxYear)
    ? claimant.spouseChildless?.mainHomeInUnitedStatesMoreThanHalfYear : undefined;
  const middle = normalizeMiddleInitial(joint?.spouseMiddleInitial ?? "");
  const familyScope = receipt?.onlyDaycareAndChildCreditConfirmed ?? facts?.ordinaryWagesAndChildCreditOnly;
  const refundable = joint?.refundableChild;
  if (refundable && (bankMode || receipt || children.length !== 1 || !facts ||
      facts.ordinaryWagesAndChildCreditOnly === true || joint.onlyWagesConfirmed === true)) {
    throw new Error("Review both spouses, the qualifying child and the original W-2 records for the refundable credits.");
  }
  const bankFamily = bankMode && Boolean(child);
  if ((bankFamily && (children.length !== 1 || wages.length !== 2 || !facts || facts.ordinaryWagesAndChildCreditOnly === true ||
        joint?.jointWagesAndInterestOnlyConfirmed === true || joint?.spouseWithoutWages || joint?.spouseWithoutWagesIncome)) ||
      (!bankFamily && joint?.jointWagesInterestAndChildCreditConfirmed === true)) {
    throw new Error("Confirm both wage statements, one savings statement and the qualifying child together.");
  }
  const eligibleEducationWages = wages.length === 1 || (state.taxYear === 2026 && wages.length === 2);
  if (education ? bankMode || children.length || !eligibleEducationWages || joint?.onlyWagesConfirmed === true || joint?.retirementPlans || receipt || refundable || joint?.child : joint?.onlyWagesAndAotcConfirmed) {
    throw new Error("Match each wage earner's original W-2 and one student on the joint education credit return.");
  }
  if (dividendMode && joint?.noOtherDividendScheduleBTriggersConfirmed !== true) {
    throw new Error("Confirm both spouses had no nominee dividends, foreign accounts or trust activity for Schedule B.");
  }
  if (dividendMode && (children.length || wages.length !== 1 || education || draft.household || draft.blindnessEvidence ||
      joint?.onlyWagesConfirmed === true || joint?.retirementPlans || receipt || refundable || joint?.child ||
      draft.copyBDelivery !== "uploaded-original")) {
    throw new Error("Confirm the joint 2025 return with one original W-2 and one original domestic Form 1099-DIV.");
  }
  const returnScope = dividendMode ? draft.dividendReturnConfirmed : education ? joint?.onlyWagesAndAotcConfirmed : refundable ? refundable.onlyWagesAndRefundableFamilyCreditsConfirmed : bankFamily ? joint?.jointWagesInterestAndChildCreditConfirmed : bankMode ? joint?.jointWagesAndInterestOnlyConfirmed : child ? familyScope : joint?.onlyWagesConfirmed;
  if (!hasJointWagePaperFacts(state) || !spouse?.firstName.trim() || !spouse.lastName.trim() || !spouse.ssn.trim() ||
    !joint?.spouseOccupation.trim() || !/^(?:\p{L})?$/u.test(middle) || joint.bothAgreeToFile !== true || returnScope !== true ||
    joint.spouseIpPin !== false || joint.spouseDigitalAssets !== false || typeof joint.spouseCampaignFund !== "boolean" ||
    typeof joint.spouseMainHome !== "boolean" || (typeof spouseHome === "boolean" && spouseHome !== joint.spouseMainHome) || (state.taxYear === 2026 && joint.spouseWorkAuthorized !== true) ||
    standard?.spouseBlind !== false || standard.spouseCanBeClaimedAsDependent !== false || standard.spouseDeceased !== false ||
    (bankMode && ((!child && joint.child) || joint.onlyWagesConfirmed === true)) ||
    standard.spouseDeathDate?.trim() || standard.residentJointElection || wages.length < 1 || wages.length > 2 ||
    Boolean(draft.secondW2) !== (wages.length === 2) || wages.some(w => !["primary","spouse"].includes(w.accountHolder ?? ""))) {
    throw new Error("Complete both spouses’ identities, standard deduction facts, filing choices and original W-2 statements.");
  }
  const soleWageOnly = !dividendMode && !bankMode && (!child || Boolean(refundable)) && wages.length === 1;
  const noIncomeSpouse = soleWageOnly ? (wages[0].accountHolder === "primary" ? "spouse" : "primary") : undefined;
  if (joint.noIncomeSpouse !== noIncomeSpouse) {
    throw new Error("Confirm which spouse had no income and match the W-2 to the person who earned the wages.");
  }
  if (noIncomeSpouse && joint.retirementPlans?.[noIncomeSpouse]) {
    throw new Error("Check the retirement records for the spouse with no wages.");
  }
  const first = collectJointWageOriginal(state, draft, 0, middle);
  const packets = [first];
  if (draft.secondW2) packets.push(collectJointWageOriginal(state,
    { ...draft, ...draft.secondW2, paperStatutoryEmployee: draft.secondW2.paperStatutoryEmployee,
      attachment: draft.secondW2.attachment }, 1, middle));
  const originalW2s = packets.map(packet => packet.paper.originalW2);
  const uploaded = originalW2s.filter(original => original.copyBDelivery === "uploaded-original");
  if (new Set(uploaded.map(w2 => w2.copyBDocumentId)).size !== uploaded.length ||
      new Set(uploaded.map(w2 => w2.copyBDocumentSha256)).size !== uploaded.length) throw new Error("Select a distinct original for each wage earner.");
  const tuitionAttachment = readJointTuitionAttachment(state, draft);
  if (tuitionAttachment && uploaded.some(w2 =>
    w2.copyBDocumentId === tuitionAttachment.documentId || w2.copyBDocumentSha256 === tuitionAttachment.sha256)) {
    throw new Error("Select the original Form 1098-T separately from both W-2s.");
  }
  const { originalW2: _first, jointDividend: dividend, ...identity } = first.paper;
  if (dividend && (!first.paper.originalDividendCopy ||
      first.paper.originalDividendCopy.documentId === uploaded[0]?.copyBDocumentId ||
      first.paper.originalDividendCopy.sha256 === uploaded[0]?.copyBDocumentSha256)) {
    throw new Error("Select and verify a separate original Form 1099-DIV.");
  }
  const { w2: _w2, ...base } = first.sources;
  const year=first.paper.taxYear;
  if (refundable && !first.paper.usMainHomeMoreThanHalfYear) throw new Error("Confirm both parents' shared U.S. home.");
  const creditEvidence = refundable && readRefundableChildEvidence(state, refundable);
  if (creditEvidence) {
    // About You records the spouse's first name separately from the optional paper middle initial.
    const history = creditEvidence.disallowanceSources.filers?.find(filer => filer.owner === "spouse");
    if (!history?.originalTaxpayer || history.originalTaxpayer.firstName?.trim() !== spouse.firstName.trim() || !base.taxpayer.spouse) {
      throw new Error("Match the spouse's IRS history to the first name in About You.");
    }
    history.originalTaxpayer.firstName = base.taxpayer.spouse.firstName;
  }
  const bankInterest = bankMode ? readJointBankInterestPaperSource(state,draft,buildInterestInputs(state.sectionData["income-investments"]?.interestEntries,year),year) : undefined;
  const bankAttachment = draft.bankAttachment;
  if ((draft.bankCopyDocumentId || bankAttachment) && (!bankInterest || !canSelectJointBankOriginal(state) ||
      !bankAttachment || draft.bankCopyDocumentId !== bankAttachment.documentId || !bankAttachment.documentId ||
      !/^[a-f0-9]{64}$/u.test(bankAttachment.sha256) || uploaded.some(w2 =>
        w2.copyBDocumentId === bankAttachment.documentId || w2.copyBDocumentSha256 === bankAttachment.sha256))) {
    throw new Error("Select and verify a separate original Form 1099-INT for the current joint return.");
  }
  const scheduleBPartThree = (bankInterest && exceedsScheduleBIncomeThreshold(bankInterest.interestIncome)) ||
    (dividend && exceedsScheduleBIncomeThreshold(dividend.ordinaryDividends))
    ? DomesticScheduleBAnswersSchema.parse(state.sectionData.review?.scheduleBPartThreeByYear?.[year]) : undefined;
  const sources = { ...base, ...(education ? {tuition:first.paper.tuition}:{}), ...(creditEvidence ? {refundableChild:creditEvidence} : {}), ...(care ? {dependentCare:care} : {}), ...(bankInterest ? {bankInterest} : {}), ...(dividend ? { dividend } : {}), ...(scheduleBPartThree ? {scheduleBPartThree} : {}), w2s: packets.map(packet => packet.sources.w2), standardDeductionFacts: {
    ...base.standardDeductionFacts, spouseBlind: false, spouseCanBeClaimedAsDependent: false, spouseDeathDate: null,
  } };
  const { originalW2: _single, onlyOrdinaryWagesAndWithholdingConfirmed: _singleAttestation, ...common } = first.workpaper;
  const { traditional401k: _firstPlan, noQualifyingEicChildConfirmed, noOtherTaxDeductionsCreditsOrPaymentsConfirmed, ...proof } = common;
  const primaryPlan = packets.find(packet => packet.sources.w2.accountHolder === "primary")?.paper.traditional401k;
  const spousePlan = packets.find(packet => packet.sources.w2.accountHolder === "spouse")?.paper.traditional401k;
  const originals = { ...proof, originalW2s: packets.map(packet => packet.workpaper.originalW2), bothSpousesAgreeToFile: true };
  const childRecord = (entry: typeof children[number], checked: JointChildDraft) => ({
    sourceTaxYear: state.taxYear, sourceReference: checked.sourceReference, relationship: checked.relationship,
    firstName: entry.firstName, lastName: entry.lastName, dateOfBirth: entry.dateOfBirth, ssn: entry.ssn,
    sharedUsHomeConfirmed: checked.sharedUsHomeConfirmed, dependencyTestsConfirmed: checked.dependencyTestsConfirmed,
    fullTimeStudent: checked.fullTimeStudent, permanentlyDisabled: checked.permanentlyDisabled, noForm8862Required: checked.noForm8862Required,
  });
  const bankProof = bankInterest ? {
    noOtherScheduleBTriggersConfirmed: joint.noOtherScheduleBTriggersConfirmed,
    originalInterest: { sourceReference: joint.bankStatementReference, recipientName: joint.bankRecipientName,
      recipientLastFour: joint.bankRecipientLastFour, record: bankInterest },
  } : undefined;
  const { coveredCredits: _zeroCoveredCredits, ...refundableOriginals } = originals;
  const {americanOpportunity:_educationCredit,...otherCredits}=originals.coveredCredits;
  const dividendOriginal = dividend && jointDividendOriginalFacts(state, draft, dividend);
  const workpaper = dividend && dividendOriginal ? {
    ...originals, onlyDomesticDividendsAndWagesConfirmed: true, holdingPeriodAndNoRelatedPaymentsConfirmed: true,
    noOtherScheduleBTriggersConfirmed: true,
    originalDividend: { sourceReference: dividend.originalStatementReference, taxpayerSsn: dividendOriginal.recipientSsn, record: dividend },
    ...(draft.dividendWithholdingRecipientLastFour ? { dividendWithholdingRecipientLastFour: draft.dividendWithholdingRecipientLastFour } : {}),
    noQualifyingEicChildConfirmed, noOtherTaxDeductionsCreditsOrPaymentsConfirmed,
    canonicalInputSha256: digestJointDividendSources(sources),
  } : education ? {...refundableOriginals, noIncomeSpouse, onlyWagesAndAotcConfirmed:true, coveredCredits:otherCredits,
    noQualifyingEicChildConfirmed,canonicalInputSha256:digestJointEducationSources(sources)} : refundable && child && facts ? { ...refundableOriginals, noIncomeSpouse,
    childRecord: childRecord(child,facts), onlyWagesAndRefundableFamilyCreditsConfirmed:refundable.onlyWagesAndRefundableFamilyCreditsConfirmed,
    canonicalInputSha256:digestRefundableJointFamilySources(sources),
  } : child && facts ? {
    ...originals, ...(bankProof ? { ...bankProof, jointWagesInterestAndChildCreditConfirmed: true, canonicalInputSha256: digestJointFamilyBankSources(sources) } :
      receipt ? {daycareReceipt:receipt, canonicalInputSha256:digestJointDaycareSources(sources)} :
      {ordinaryWagesAndChildCreditOnly:facts.ordinaryWagesAndChildCreditOnly, canonicalInputSha256:secondChild ? digestJointTwoChildSources(sources) : digestJointFamilySources(sources)}),
    childRecord: childRecord(child, facts),
    ...(secondChild && joint.secondChild ? { secondChildRecord: childRecord(secondChild, joint.secondChild) } : {}),
  } : bankInterest ? {
    ...originals, ...(joint.spouseWithoutWages ? {spouseWithoutWages: joint.spouseWithoutWages} : {}),
    ...(joint.spouseWithoutWagesIncome ? {spouseWithoutWagesIncome: joint.spouseWithoutWagesIncome} : {}),
    jointWagesAndInterestOnlyConfirmed:true, ...bankProof,
    noQualifyingEicChildConfirmed, noOtherTaxDeductionsCreditsOrPaymentsConfirmed, canonicalInputSha256:digestJointBankInterestSources(sources),
  } : { ...originals, ...(primaryPlan || spousePlan ? {retirementPlans: {primary: primaryPlan, spouse: spousePlan}} : {}), ...(noIncomeSpouse ? { noIncomeSpouse } : {}), jointWagesOnlyConfirmed: true, canonicalInputSha256: digestJointWageSources(sources), noQualifyingEicChildConfirmed,
    noOtherTaxDeductionsCreditsOrPaymentsConfirmed };
  return { sources, workpaper, paper: { ...identity, originalW2s, dividendOriginal, ...(bankAttachment && { originalBank: bankAttachment }),
    ...(tuitionAttachment && { originalTuition: tuitionAttachment }), spouse: {
    firstName: spouse.firstName.trim(), middleInitial: middle, lastName: spouse.lastName.trim(), ssn: spouse.ssn.trim().replaceAll("-", ""),
    occupation: joint.spouseOccupation.trim(), presidentialElectionFund: joint.spouseCampaignFund, usMainHomeMoreThanHalfYear: joint.spouseMainHome,
    workAuthorizedAtFiling: joint.spouseWorkAuthorized, digitalAssetAnswer: false, ipPinAssigned: false,
  } } };
}

function jointBankCopySource(paper: ReturnType<typeof inputs>["paper"],
  bankInterest: ReturnType<typeof readJointBankInterestPaperSource>) {
  const recipient = bankInterest.accountHolder === "spouse" ? paper.spouse : paper;
  return { paper: { ...recipient, taxYear: paper.taxYear }, sources: { bankInterest } };
}

export async function inspectJointBankOriginal(state: GuidedFlowState, workspace: ReturnWorkspaceRecord,
  cache: string | null, draft: GuidedFederalOrdinaryPaperDraft) {
  const id = draft.bankCopyDocumentId;
  if (!id) return undefined;
  if (!canSelectJointBankOriginal(state) || !bankPaperDocuments(workspace, state.taxYear).some(doc => doc.id === id)) {
    throw new Error("Select the bank Form 1099-INT for this year and joint return.");
  }
  const current = inputs(state, { ...draft, bankCopyDocumentId: undefined, bankAttachment: undefined });
  if (!current.sources.bankInterest) throw new Error("Confirm the domestic savings interest before checking its original.");
  return (await readVerifiedBankCopy(cache, id, jointBankCopySource(current.paper, current.sources.bankInterest))).attachment;
}

export async function readSavedJointBankOriginal(current: NonNullable<ReturnType<typeof prepareGuidedJointWageReturn>>,
  cache: string | null) {
  const { paper, sources } = current;
  if (!("spouse" in paper) || !paper.originalBank || !("bankInterest" in sources) || !sources.bankInterest) {
    throw new Error("Reconfirm the original bank Form 1099-INT on this return.");
  }
  const { documentId, sha256: digest } = paper.originalBank;
  return (await readVerifiedBankCopy(cache, documentId, jointBankCopySource(paper, sources.bankInterest), digest)).bytes;
}

function jointDividendOriginalFacts(state: GuidedFlowState, draft: GuidedFederalOrdinaryPaperDraft,
  dividend: NonNullable<ReturnType<typeof collectJointWageOriginal>["paper"]["jointDividend"]>) {
  const personal = state.sectionData["personal-info"];
  const isSpouse = dividend.accountHolder === "spouse";
  const recipient = isSpouse ? personal?.spouse : personal;
  if (!recipient) throw new Error("Match the named Form 1099-DIV recipient to a spouse on the joint return.");
  return {
    taxYear: dividend.taxYear, recipientName: [recipient.firstName, recipient.lastName].join(" "),
    recipientNameWithMiddle: [combineGivenNameWithMiddleInitial(recipient.firstName,
      isSpouse ? draft.jointWages?.spouseMiddleInitial : personal?.middleName), recipient.lastName].join(" "),
    recipientSsn: recipient.ssn.trim().replaceAll("-", ""), dividend,
  };
}

export async function inspectJointDividendOriginal(state: GuidedFlowState, workspace: ReturnWorkspaceRecord,
  cache: string | null, draft: GuidedFederalOrdinaryPaperDraft) {
  const id = draft.dividendCopyDocumentId;
  const { dividendPaperDocuments, readDividendOriginal } = await import("./federal-dividend-paper-original");
  if (!id || !dividendPaperDocuments(workspace, state.taxYear).some(doc => doc.id === id)) {
    throw new Error("Select the original 2025 Form 1099-DIV.");
  }
  const first = collectJointWageOriginal(state, { ...draft, dividendCopyDocumentId: undefined, dividendAttachment: undefined },
    0, normalizeMiddleInitial(draft.jointWages?.spouseMiddleInitial ?? ""));
  if (!first.paper.jointDividend) throw new Error("Confirm the original domestic Form 1099-DIV.");
  return (await readDividendOriginal(cache, id, jointDividendOriginalFacts(state, draft, first.paper.jointDividend))).attachment;
}

function binding(state: GuidedFlowState, draft: GuidedFederalOrdinaryPaperDraft, current: ReturnType<typeof inputs> | ReturnType<typeof headHouseholdPaperInputs>) {
  const { confirmation: _previous, ...facts } = draft;
  const { "state-return": _state, ...federalSections } = state.sectionData;
  return bytesToHex(sha256(new TextEncoder().encode(guidedSourceValuesSnapshot({ current, facts, federalSections }))));
}

export function confirmJointWagePaperDraft(
  state: GuidedFlowState, draft: GuidedFederalOrdinaryPaperDraft, workspace?: ReturnWorkspaceRecord,
  reviewMode: "paper" | "estimate" = "paper",
) {
  if (draft.tuitionCopyDocumentId || draft.tuitionAttachment) {
    if (reviewMode !== "estimate" || !canSelectJointTuitionOriginal(state)) {
      throw new Error("The uploaded Form 1098-T is available only for the 2026 estimate.");
    }
    if (!workspace) throw new Error("Match the original Form 1098-T to this workspace.");
  }
  const current = state.segmentation.filingStatus === "hoh" ? headHouseholdPaperInputs(state, draft) : inputs(state, draft);
  if (workspace && reviewMode === "estimate" && canSelectJointTuitionOriginal(state) &&
      !workspaceMatchesTwoW2Originals(workspace, current.paper, true)) {
    throw new Error("Match each uploaded document to its original W-2 or Form 1098-T before confirming this estimate.");
  }
  if (workspace && canSelectJointBankOriginal(state) &&
      (draft.bankCopyDocumentId || bankPaperDocuments(workspace, state.taxYear).length) &&
      !workspaceMatchesTwoW2Originals(workspace, current.paper)) {
    throw new Error("Match each uploaded document to its original W-2 or bank Form 1099-INT before confirming this return.");
  }
  calculateGuidedJointReturn(current.sources, current.workpaper, currentLocalCivilDate(), reviewMode);
  return { ...draft, confirmation: binding(state, draft, current) };
}

export function prepareGuidedJointWageReturn(state: GuidedFlowState) {
  const draft = state.federalOrdinaryPaperDraft;
  if (!draft?.confirmation || !hasHouseholdWagePaperFacts(state)) return null;
  try {
    const current = state.segmentation.filingStatus === "hoh" ? headHouseholdPaperInputs(state, draft) : inputs(state, draft);
    return binding(state, draft, current) === draft.confirmation ? current : null;
  } catch { return null; }
}

export function confirmedJointFamilyW2EstimateOriginals(state: GuidedFlowState) {
  const { filingStatus, incomeTypes } = state.segmentation;
  if (state.taxYear !== 2026 || filingStatus !== "mfj" || incomeTypes.length !== 1 || incomeTypes[0] !== "w2-wages") return [];
  const current = prepareGuidedJointWageReturn(state);
  if (!current) return [];
  const { workpaper } = current;
  if (!("childRecord" in workpaper) || "secondChildRecord" in workpaper) return [];
  const refundable = "onlyWagesAndRefundableFamilyCreditsConfirmed" in workpaper &&
    workpaper.onlyWagesAndRefundableFamilyCreditsConfirmed === true;
  const nonrefundable = "ordinaryWagesAndChildCreditOnly" in workpaper && workpaper.ordinaryWagesAndChildCreditOnly === true;
  if (!refundable && !nonrefundable) return [];
  return current.paper.originalW2s.flatMap(original => original.copyBDelivery === "uploaded-original"
    ? [{ documentId: original.copyBDocumentId, sha256: original.copyBDocumentSha256 }] : []);
}

export function calculateGuidedJointReturn(
  sources: unknown, workpaper: unknown, observedThrough: string, reviewMode: "paper" | "estimate" = "paper",
) {
  if (workpaper && typeof workpaper === "object" && "onlyWagesAndAotcConfirmed" in workpaper) return calculateOrdinaryEducationReturn(sources,workpaper,observedThrough,reviewMode).form1040;
  if (workpaper && typeof workpaper === "object" && "originalDividend" in workpaper) return calculateJointWageWithQualifiedDividend(sources, workpaper, observedThrough);
  if (workpaper && typeof workpaper === "object" && "originalInterest" in workpaper && !("childRecord" in workpaper)) return calculateJointWagesWithBankInterest(sources,workpaper,observedThrough);
  if (workpaper && typeof workpaper === "object" && "homeRecord" in workpaper) return calculateHeadOfHouseholdChildForm1040(sources, workpaper, observedThrough, reviewMode).form1040;
  if (workpaper && typeof workpaper === "object" && "secondChildRecord" in workpaper) return calculateJointTwoChildForm1040(sources, workpaper, observedThrough).form1040;
  return workpaper && typeof workpaper === "object" && "childRecord" in workpaper
    ? calculateJointFamilyForm1040(sources, workpaper, observedThrough, reviewMode).form1040
    : calculateJointOrdinaryWageForm1040(sources, workpaper, observedThrough);
}

export function hasHouseholdWagePaperFacts(state: GuidedFlowState) {
  return hasJointWagePaperFacts(state) || (state.segmentation.filingStatus === "hoh" && state.segmentation.incomeTypes.length === 1 &&
    state.segmentation.incomeTypes[0] === "w2-wages" && state.segmentation.lifeEvents.length === 0);
}
