"use client";

import { useVerifiedMarketplaceOriginal } from "@/lib/use-verified-marketplace-original";
import { hasGuidedEducationPaper } from "@/lib/guided-llc-paper";
import { prepareGuidedEducationReturn, prepareGuidedMarketplaceReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { calculateOrdinaryEducationReturn, calculateOrdinaryMarketplaceReturn } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import {PAJointFamilyPaperCopy} from "./pa-joint-family-paper-copy";
import type { PaperInstrument, WageVoucherIdentity } from "@/pdf/ordinary-w2-payment-voucher";
import { hasGuidedEmployerHsa, prepareGuidedEmployerHsaReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { calculateOrdinaryW2WithEmployerHsa } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { hasGuidedEmployerPension } from "@/lib/guided-employer-pension";
import { prepareGuidedEmployerPensionReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { calculateOrdinaryW2WithEmployerPension } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { hasGuidedHomeowner } from "@/lib/guided-homeowner-paper";
import { prepareGuidedFederalHomeownerReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { calculateOrdinaryW2WithHomeowner } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { hasGuidedOrdinaryCashGift } from "@/lib/guided-ordinary-cash-gift";
import { calculateOrdinaryW2WithCashGift } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { prepareGuidedFederalCashGiftReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import {hasGuidedRetirementBenefits} from "@/lib/guided-retirement-benefits";
import {prepareGuidedFederalSocialSecurityReturn} from "@/lib/guided-federal-ordinary-paper-sources";
import {calculateOrdinaryW2WithRetirementBenefits} from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { calculateOrdinaryW2WithSideBusiness } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { hasGuidedSideBusinessPaperFacts, prepareGuidedFederalSideBusinessReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { federalPaperAttachments } from "@/lib/federal-paper-attachments";
import { useEffect, useId, useRef, useState } from "react";
import { calculateGuidedJointReturn, hasHouseholdWagePaperFacts, prepareGuidedJointWageReturn } from "@/lib/guided-joint-wage-paper";
import { hasTwoEmployerPaperFacts, prepareGuidedTwoEmployerPaperReturn, workspaceMatchesTwoW2Originals } from "@/lib/guided-two-employer-paper";
import { hasGuidedSeniorPaperFacts } from "@/lib/guided-senior-paper";
import { hasGuidedOvertimePaperFacts } from "@/lib/guided-overtime-paper";
import { hasGuidedChildlessEicPaperFacts } from "@/lib/guided-childless-eic-paper";
import { hasGuidedSaverCreditPaperFacts } from "@/lib/guided-single-w2-saver-credit";
import { hasGuidedCoveredStockSale } from "@/lib/guided-covered-stock-sale";
import { prepareGuidedCoveredStockSaleReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { calculateOrdinaryW2WithStockSale } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { hasGuidedQualifiedDividendPaperFacts } from "@/lib/guided-qualified-dividend-paper";
import { hasGuidedBankInterestPaperFacts } from "@/lib/guided-bank-interest-paper";
import { hasGuidedUnemploymentPaperFacts } from "@/lib/guided-unemployment-paper";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import type { GuidedFlowState } from "@/lib/guided-interview-flow";
import { prepareGuidedFederalSeniorReturn, prepareGuidedFederalOvertimeReturn, prepareGuidedFederalChildlessEicReturn, prepareGuidedFederalSaverCreditReturn, prepareGuidedFederalUnemploymentReturn, hasGuidedStudentLoanPaperFacts, prepareGuidedFederalStudentLoanReturn, hasGuidedEducatorPaperFacts, prepareGuidedFederalEducatorPaperReturn, prepareGuidedFederalQualifiedDividendReturn, prepareGuidedFederalBankInterestReturn, prepareGuidedFederalOrdinaryPaperReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { calculateOrdinaryW2WithStudentLoan } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { calculateOrdinaryW2Form1040WithEducatorExpense, calculateOrdinaryW2WithSeniorDeduction, calculateOrdinaryW2WithOvertime, calculateOrdinaryW2WithChildlessEic, calculateOrdinaryW2Form1040WithSaverCredit, calculateOrdinaryW2WithUnemployment, calculateTwoOrdinaryW2Form1040, calculateOrdinaryW2WithQualifiedDividends, calculateOrdinaryW2WithBankInterest, calculateOrdinaryW2Form1040 } from "@/engine/forms/form-1040-ordinary-w2-candidate.js";
import type { OrdinaryW2CreditElection, OrdinaryW2RefundElection, RefundWithoutBank } from "@/pdf/ordinary-w2-refund-election.js";
import { hasCombinedInvestmentUploads, workspaceMatchesOrdinaryW2Original } from "@/lib/ordinary-w2-workspace-original";
import { PrivateW2RefundElection } from "./private-w2-refund-election";
import { currentLocalCivilDate } from "@/utils/civil-date.js";

interface Props {
  state: GuidedFlowState;
  workspace: ReturnWorkspaceRecord;
  cacheWorkspaceId: string | null;
}

export async function loadAnnualBlank(year: number, form: "f1040sd" | "f1040sd-draft" | "f2441" | "f2441-draft" | "f1040v" | "f1040sa" | "f1040sa-draft" | "f1040sc" | "f1040sse" | "f1040s2" | "f8995" | "f8995-draft" | "f1040s1a" | "f1040s3a-draft" | "f1040" | "f1040s1" | "f1040sb" | "f1040s3" | "f1040s8" | "f1040sei" | "f8962" | "f8863" | "f8880" | "f8889") {
  const response = await fetch(`/api/workspace/paper-rehearsal-blank?year=${year}&form=${form}`, { cache: "no-store" });
  if (!response.ok) throw new Error("The private rehearsal blank is unavailable.");
  return new Uint8Array(await response.arrayBuffer());
}

export function Download({ bytes, name, label }: { bytes: Uint8Array; name: string; label: string }) {
  const [href, setHref] = useState("");
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([Uint8Array.from(bytes)], { type: "application/pdf" }));
    setHref(url);
    return () => URL.revokeObjectURL(url);
  }, [bytes]);
  return href ? <a href={href} download={name}>{label}</a> : null;
}

function WagePaymentVoucher({ identity, amountOwed }: { identity: WageVoucherIdentity; amountOwed: string }) {
  const methodId = useId();
  const [method, setMethod] = useState<PaperInstrument["method"] | "">("");
  const [amount, setAmount] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [bytes, setBytes] = useState<Uint8Array | null>(null);

  async function prepareVoucher() {
    if (!method) return;
    setPending(true);
    setBytes(null);
    setError("");
    try {
      const { renderWagePaymentVoucher } = await import("@/pdf/ordinary-w2-payment-voucher");
      const template = await loadAnnualBlank(identity.taxYear, "f1040v");
      setBytes(await renderWagePaymentVoucher(template, identity, amountOwed, { method, amount }));
    } catch {
      setError("Check the payment amount against Form 1040 line 37 and confirm the annual voucher is available.");
    } finally {
      setPending(false);
    }
  }

  return <details>
    <summary>Mail a check or money order with Form 1040-V</summary>
    <p>Line 37 shows ${amountOwed} due. Enter the amount of the single payment you plan to enclose.</p>
    <fieldset disabled={pending}>
      <label htmlFor={methodId}>Payment method</label>
      <select id={methodId} value={method} onChange={event => {
        setMethod(event.target.value as typeof method); setBytes(null); setError("");
      }}>
        <option value="">Select a method</option>
        <option value="check">Check</option>
        <option value="money-order">Money order</option>
      </select>
      <label>Amount on the check or money order <input inputMode="decimal" value={amount} onChange={event => {
        setAmount(event.target.value); setBytes(null); setError("");
      }} /></label>
      <button type="button" disabled={!method || !amount} onClick={() => void prepareVoucher()}>Prepare payment voucher</button>
    </fieldset>
    {error && <p role="alert">{error}</p>}
    {bytes && <p><Download bytes={bytes} name={`form-1040-v-${identity.taxYear}.pdf`} label="Download Form 1040-V" />
      {" · "}Enclose the voucher loose with your payment. The mailing addresses are on page 2.</p>}
  </details>;
}

export function PrivateFederalPaperCopy(props: Props) {
  const { state, workspace, cacheWorkspaceId } = props;
  const identity = JSON.stringify([workspace.id, cacheWorkspaceId, state.taxYear, state.federalOrdinaryPaperDraft?.confirmation]);
  return <PrivateFederalPaperSession key={identity} {...props} />;
}

function PrivateFederalPaperSession({ state, workspace, cacheWorkspaceId }: Props) {
  const marketplaceProof = state.taxYear === 2026 && state.federalOrdinaryPaperDraft?.confirmation
    ? state.federalOrdinaryPaperDraft.marketplaceAttachment : undefined;
  const marketplaceVerified = useVerifiedMarketplaceOriginal(cacheWorkspaceId, marketplaceProof);
  const pinInput = useRef<HTMLInputElement>(null);
  const filingYearConfirmation = useRef<HTMLInputElement>(null);
  const pinRevision = useRef(0);
  function invalidatePinCopy() {
    pinRevision.current++;
    setCopy(null);
    setError("");
  }

  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [copy, setCopy] = useState<(Props & { refundElection?: OrdinaryW2RefundElection; form1040: Uint8Array; irsMayBillPenalty?: true; lines?: { "37"?: string }; benefitsWorksheet?:Uint8Array; ssaOriginal?:Uint8Array; governmentCopy?: Uint8Array; dividendCopy?:Uint8Array; dividendCopyBDelivery?: "separate-paper"; dividendRecordCopy?: Uint8Array; bankRecordCopy?: Uint8Array; dividendWorksheet?: Uint8Array; schedule1A?: Uint8Array; schedule3A?: Uint8Array; schedule1?: Uint8Array; scheduleA?: Uint8Array; scheduleD?: Uint8Array; scheduleC?:Uint8Array; scheduleSE?:Uint8Array; schedule2?:Uint8Array; form8995?:Uint8Array; scheduleB?: Uint8Array; schedule3?: Uint8Array; form8962?: Uint8Array; form8863?: Uint8Array; form8880?: Uint8Array; form8889?: Uint8Array; form2441?: Uint8Array; creditLimitWorksheet?: Uint8Array; schedule8812?: Uint8Array; scheduleEic?: Uint8Array; pensionCopyB?: Uint8Array; pensionCopyBDelivery?: string; employeeCopyB?: Uint8Array; employeeCopyBs?: readonly (Uint8Array | undefined)[] }) | null>(null);
  const hsa = hasGuidedEmployerHsa(state);
  const pension = hasGuidedEmployerPension(state);
  const homeowner = hasGuidedHomeowner(state);
  const cashGift = hasGuidedOrdinaryCashGift(state);
  const retirement = hasGuidedRetirementBenefits(state);
  const senior = hasGuidedSeniorPaperFacts(state);
  const overtime = hasGuidedOvertimePaperFacts(state);
  const childlessEic = hasGuidedChildlessEicPaperFacts(state);
  const saver = hasGuidedSaverCreditPaperFacts(state);
  const marketplace = Boolean(state.sectionData.credits?.premiumTaxCredit);
  const tuition = hasGuidedEducationPaper(state);
  const business = hasGuidedSideBusinessPaperFacts(state);
  const loan = hasGuidedStudentLoanPaperFacts(state);
  const teacher = hasGuidedEducatorPaperFacts(state);
  const stockSale = hasGuidedCoveredStockSale(state);
  const dividend = hasGuidedQualifiedDividendPaperFacts(state);
  const bank = hasGuidedBankInterestPaperFacts(state);
  const government = hasGuidedUnemploymentPaperFacts(state);
  const joint = hasHouseholdWagePaperFacts(state);
  const two = joint ? prepareGuidedJointWageReturn(state) : hasTwoEmployerPaperFacts(state) ? prepareGuidedTwoEmployerPaperReturn(state) : null;
  const one = hsa ? prepareGuidedEmployerHsaReturn(state) : pension ? prepareGuidedEmployerPensionReturn(state) : homeowner ? prepareGuidedFederalHomeownerReturn(state) : cashGift ? prepareGuidedFederalCashGiftReturn(state) : retirement ? prepareGuidedFederalSocialSecurityReturn(state) : senior ? prepareGuidedFederalSeniorReturn(state) : overtime ? prepareGuidedFederalOvertimeReturn(state) : childlessEic ? prepareGuidedFederalChildlessEicReturn(state) : marketplace ? prepareGuidedMarketplaceReturn(state) : tuition ? prepareGuidedEducationReturn(state) : saver ? prepareGuidedFederalSaverCreditReturn(state) : government ? prepareGuidedFederalUnemploymentReturn(state) : stockSale ? prepareGuidedCoveredStockSaleReturn(state) : dividend ? prepareGuidedFederalQualifiedDividendReturn(state) : bank ? prepareGuidedFederalBankInterestReturn(state) : business ? prepareGuidedFederalSideBusinessReturn(state) : loan ? prepareGuidedFederalStudentLoanReturn(state) : teacher ? prepareGuidedFederalEducatorPaperReturn(state) : prepareGuidedFederalOrdinaryPaperReturn(state);
  const confirmed = two ?? one;
  if (marketplace && !marketplaceVerified) return null;
  if (!confirmed || (two ? !workspaceMatchesTwoW2Originals(workspace, two.paper) : !one || !workspaceMatchesOrdinaryW2Original(workspace, one.paper, dividend || government))) return null;
  if (one && hasCombinedInvestmentUploads(one.paper)) return null;
  const year = confirmed.paper.taxYear;
  const separate = one?.paper.originalW2.copyBDelivery === "separate-paper";
  const current = copy?.state === state && copy.workspace === workspace && copy.cacheWorkspaceId === cacheWorkspaceId ? copy : null;
  const attachments = current ? federalPaperAttachments(current, year) : [];

  let refundAmount: string | undefined;
  try {
    const result = hsa ? calculateOrdinaryW2WithEmployerHsa(confirmed.sources, confirmed.workpaper, currentLocalCivilDate()).form1040 : pension ? calculateOrdinaryW2WithEmployerPension(confirmed.sources, confirmed.workpaper, currentLocalCivilDate()) : homeowner ? calculateOrdinaryW2WithHomeowner(confirmed.sources, confirmed.workpaper, currentLocalCivilDate()).form1040 : cashGift ? calculateOrdinaryW2WithCashGift(confirmed.sources, confirmed.workpaper, currentLocalCivilDate()) : retirement ? calculateOrdinaryW2WithRetirementBenefits(confirmed.sources, confirmed.workpaper, currentLocalCivilDate()).form1040 : senior ? calculateOrdinaryW2WithSeniorDeduction(confirmed.sources, confirmed.workpaper, currentLocalCivilDate()).form1040
      : overtime ? calculateOrdinaryW2WithOvertime(confirmed.sources, confirmed.workpaper, currentLocalCivilDate()).form1040
      : childlessEic ? calculateOrdinaryW2WithChildlessEic(confirmed.sources, confirmed.workpaper, currentLocalCivilDate()).form1040
      : marketplace ? calculateOrdinaryMarketplaceReturn(confirmed.sources,confirmed.workpaper,currentLocalCivilDate()).form1040
      : tuition ? calculateOrdinaryEducationReturn(confirmed.sources, confirmed.workpaper, currentLocalCivilDate()).form1040
      : saver ? calculateOrdinaryW2Form1040WithSaverCredit(confirmed.sources, confirmed.workpaper, currentLocalCivilDate()).form1040
      : business ? calculateOrdinaryW2WithSideBusiness(confirmed.sources,confirmed.workpaper,currentLocalCivilDate()).form1040
      : loan ? calculateOrdinaryW2WithStudentLoan(confirmed.sources, confirmed.workpaper, currentLocalCivilDate()).form1040
      : teacher ? calculateOrdinaryW2Form1040WithEducatorExpense(confirmed.sources, confirmed.workpaper, currentLocalCivilDate()).form1040
      : government ? calculateOrdinaryW2WithUnemployment(confirmed.sources, confirmed.workpaper, currentLocalCivilDate()).form1040
      : stockSale ? calculateOrdinaryW2WithStockSale(confirmed.sources, confirmed.workpaper, currentLocalCivilDate()).form1040
      : (joint ? calculateGuidedJointReturn : two ? calculateTwoOrdinaryW2Form1040 : dividend ? calculateOrdinaryW2WithQualifiedDividends : bank ? calculateOrdinaryW2WithBankInterest : calculateOrdinaryW2Form1040)(confirmed.sources, confirmed.workpaper, currentLocalCivilDate());
    refundAmount = result.lines["34"];
  } catch {
    return null;
  }

  const needsIpPin = one?.paper.ipPinAssigned === true;
  const singleWageSettlement = !!refundAmount && !two && state.segmentation.filingStatus === "single" && !!prepareGuidedFederalOrdinaryPaperReturn(state);
  async function prepare(refundElection?: OrdinaryW2RefundElection, creditElection?: OrdinaryW2CreditElection, refundWithoutBank?: RefundWithoutBank) {
    const revision = ++pinRevision.current;
    const privateIpPin = needsIpPin ? { digits: pinInput.current?.value ?? "", filingCalendarYearConfirmed: filingYearConfirmation.current?.checked === true } : undefined;
    if (privateIpPin && (!/^[0-9]{6}$/u.test(privateIpPin.digits) || !privateIpPin.filingCalendarYearConfirmed)) {
      setError("Enter your six-digit IRS IP PIN and confirm it was issued for the calendar year you will file.");
      return;
    }
    setPending(true);
    setCopy(null);
    setError("");
    try {
      const template = await loadAnnualBlank(year, "f1040");
      const input = { state, workspace, template, observedThrough: currentLocalCivilDate() };
      if (joint) {
        const { prepareSavedJointWagePacket } = await import("@/lib/saved-joint-wage-paper");
        const scheduleBTemplate = two && "scheduleBPartThree" in two.sources && two.sources.scheduleBPartThree
          ? await loadAnnualBlank(year, "f1040sb") : undefined;
        const schedule8812Template = two && "childRecord" in two.workpaper ? await loadAnnualBlank(year, "f1040s8") : undefined;
        const daycare = two && "dependentCare" in two.sources;
        const school=two && "tuition" in two.sources && Boolean(two.sources.tuition);
        const form8863Template=school ? await loadAnnualBlank(year,"f8863"):undefined;
        const form2441Template = daycare ? await loadAnnualBlank(year, year === 2025 ? "f2441" : "f2441-draft") : undefined;
        const schedule3Template = (daycare || school) ? await loadAnnualBlank(year, "f1040s3") : undefined;
        const refundable = two && "refundableChild" in two.sources;
        const scheduleEicTemplate = refundable ? await loadAnnualBlank(year, "f1040sei") : undefined;
        const schedule3ATemplate = (refundable || school) && year === 2026 ? await loadAnnualBlank(year, "f1040s3a-draft") : undefined;
        const packet = await prepareSavedJointWagePacket({ ...input, form8863Template, scheduleBTemplate, schedule8812Template, scheduleEicTemplate, schedule3ATemplate, form2441Template, schedule3Template, refundElection, cacheWorkspaceId });
        setCopy({ state, workspace, cacheWorkspaceId, refundElection, ...packet });
      } else if (two) {
        const { prepareSavedTwoEmployerPaperPacket } = await import("@/lib/saved-two-employer-paper-packet");
        const scheduleBTemplate = "scheduleBPartThree" in two.sources && two.sources.scheduleBPartThree ? await loadAnnualBlank(year, "f1040sb") : undefined;
        const packet = await prepareSavedTwoEmployerPaperPacket({ ...input, scheduleBTemplate, refundElection, cacheWorkspaceId });
        setCopy({ state, workspace, cacheWorkspaceId, ...packet });
      } else if (hsa) {
        const { prepareSavedEmployerHsaPacket } = await import("@/lib/saved-employer-hsa-paper");
        const hsaTemplate = await loadAnnualBlank(year,"f8889");
        const schedule1Template = state.federalOrdinaryPaperDraft?.personalHsaDeposit ? await loadAnnualBlank(year,"f1040s1") : undefined;
        const packet = await prepareSavedEmployerHsaPacket({...input,hsaTemplate,schedule1Template,refundElection,cacheWorkspaceId});
        setCopy({state, workspace, cacheWorkspaceId, ...packet});
      } else if (pension) {
        const { prepareSavedEmployerPensionPacket } = await import("@/lib/saved-employer-pension-paper");
        const packet = await prepareSavedEmployerPensionPacket({ ...input, refundElection, cacheWorkspaceId });
        setCopy({ state, workspace, cacheWorkspaceId, ...packet });
      } else if (homeowner) {
        const { prepareSavedHomeownerPacket } = await import("@/lib/saved-homeowner-paper");
        const scheduleATemplate = await loadAnnualBlank(year, year === 2025 ? "f1040sa" : "f1040sa-draft");
        const packet = await prepareSavedHomeownerPacket({ ...input, scheduleATemplate, refundElection, cacheWorkspaceId });
        setCopy({ state, workspace, cacheWorkspaceId, ...packet });
      } else if (cashGift) {
        const { prepareSavedCashGiftPacket } = await import("@/lib/saved-cash-gift-paper");
        const packet = await prepareSavedCashGiftPacket({ ...input, refundElection, cacheWorkspaceId });
        setCopy({ state, workspace, cacheWorkspaceId, ...packet });
      } else if (retirement) {
        const {prepareSavedSocialSecurityPacket} = await import("@/lib/saved-social-security-paper");
        const schedule1ATemplate = senior ? await loadAnnualBlank(year,"f1040s1a") : undefined;
        const packet = await prepareSavedSocialSecurityPacket({...input,schedule1ATemplate,refundElection,cacheWorkspaceId});
        setCopy({state,workspace,cacheWorkspaceId,...packet});
      } else if (overtime || senior) {
        const { prepareSavedOvertimePaperPacket, prepareSavedSeniorPaperPacket } = await import("@/lib/saved-overtime-paper-packet");
        const schedule1ATemplate = await loadAnnualBlank(year, "f1040s1a");
        const packet = await (senior ? prepareSavedSeniorPaperPacket : prepareSavedOvertimePaperPacket)({ ...input, schedule1ATemplate, refundElection, cacheWorkspaceId });
        setCopy({ state, workspace, cacheWorkspaceId, ...packet });
      } else if (childlessEic) {
        const { prepareSavedChildlessEicPaperPacket } = await import("@/lib/saved-childless-eic-paper-packet");
        const schedule3ATemplate = year === 2026 ? await loadAnnualBlank(year, "f1040s3a-draft") : undefined;
        const packet = await prepareSavedChildlessEicPaperPacket({ ...input, schedule3ATemplate, refundElection, cacheWorkspaceId });
        setCopy({ state, workspace, cacheWorkspaceId, ...packet });
      } else if (marketplace) {
        const { prepareSavedMarketplacePacket } = await import("@/lib/saved-marketplace-paper-packet");
        const candidate = prepareGuidedMarketplaceReturn(state);
        if (!candidate || year !== 2025) throw new Error("Confirm the 2025 Marketplace records.");
        const {credit} = calculateOrdinaryMarketplaceReturn(candidate.sources,candidate.workpaper,input.observedThrough);
        const [form8962Template,scheduleTemplate] = await Promise.all([loadAnnualBlank(year,"f8962"),
          credit.netPTC.gt(0) ? loadAnnualBlank(year,"f1040s3") : credit.excessAPTCRepayment.gt(0) ? loadAnnualBlank(year,"f1040s2") : undefined]);
        const packet = await prepareSavedMarketplacePacket({...input,form8962Template,scheduleTemplate,refundElection,cacheWorkspaceId});
        setCopy({ state,workspace,cacheWorkspaceId,...packet });
      } else if (tuition) {
        const { prepareSavedEducationPacket } = await import("@/lib/saved-llc-paper-packet");
        const [schedule3Template, form8863Template] = await Promise.all([loadAnnualBlank(year, "f1040s3"), loadAnnualBlank(year, "f8863")]);
        const education=prepareGuidedEducationReturn(state);
        const needsSchedule3A=year===2026 && education && calculateOrdinaryEducationReturn(education.sources,education.workpaper,input.observedThrough).schedule3A;
        const schedule3ATemplate=needsSchedule3A ? await loadAnnualBlank(year,"f1040s3a-draft") : undefined;
        const packet = await prepareSavedEducationPacket({ ...input, schedule3ATemplate, schedule3Template, form8863Template, refundElection, cacheWorkspaceId });
        setCopy({ state, workspace, cacheWorkspaceId, ...packet });
      } else if (saver) {
        const { prepareSavedSaverCreditPaperPacket } = await import("@/lib/saved-saver-credit-paper-packet");
        const [schedule3Template, form8880Template] = await Promise.all([loadAnnualBlank(year, "f1040s3"), loadAnnualBlank(year, "f8880")]);
        const packet = await prepareSavedSaverCreditPaperPacket({ ...input, schedule3Template, form8880Template, refundElection, cacheWorkspaceId });
        setCopy({ state, workspace, cacheWorkspaceId, ...packet });
      } else if (government) {
        const { prepareSavedUnemploymentPaperPacket } = await import("@/lib/saved-unemployment-paper-packet");
        const schedule1Template = await loadAnnualBlank(year, "f1040s1");
        const packet = await prepareSavedUnemploymentPaperPacket({ ...input, schedule1Template, refundElection, cacheWorkspaceId });
        setCopy({ state, workspace, cacheWorkspaceId, ...packet });
      } else if (stockSale) {
        const { prepareSavedCoveredStockSalePacket } = await import("@/lib/saved-covered-stock-sale-packet");
        const scheduleDTemplate = await loadAnnualBlank(year, year === 2025 ? "f1040sd" : "f1040sd-draft");
        const packet = await prepareSavedCoveredStockSalePacket({ ...input, scheduleDTemplate, refundElection, cacheWorkspaceId });
        setCopy({ state, workspace, cacheWorkspaceId, ...packet });
      } else if (dividend) {
        const { prepareSavedQualifiedDividendPaperPacket } = await import("@/lib/saved-qualified-dividend-paper-packet");
        const dividendInputs = prepareGuidedFederalQualifiedDividendReturn(state);
        const scheduleBTemplate = dividendInputs?.sources.scheduleBPartThree ? await loadAnnualBlank(year, "f1040sb") : undefined;
        const packet = await prepareSavedQualifiedDividendPaperPacket({...input, scheduleBTemplate, refundElection, cacheWorkspaceId});
        setCopy({state, workspace, cacheWorkspaceId, ...packet});
      } else if (bank) {
        const { prepareSavedBankInterestPaperPacket } = await import("@/lib/saved-bank-interest-paper-packet");
        const bankSources = prepareGuidedFederalBankInterestReturn(state);
        const scheduleBTemplate = bankSources?.sources.scheduleBPartThree ? await loadAnnualBlank(year, "f1040sb") : undefined;
        const schedule1Template = bankSources?.workpaper.cdPenalty ? await loadAnnualBlank(year, "f1040s1") : undefined;
        const packet = await prepareSavedBankInterestPaperPacket({ ...input, scheduleBTemplate, schedule1Template, refundElection, cacheWorkspaceId });
        setCopy({ state, workspace, cacheWorkspaceId, ...packet });
      } else if (business) {
        const {prepareSavedOrdinarySideBusinessPacket}=await import("@/lib/saved-ordinary-side-business-paper");
        const [scheduleC,scheduleSE,schedule1,schedule2,form8995] = await Promise.all([
          loadAnnualBlank(year,"f1040sc"),loadAnnualBlank(year,"f1040sse"),loadAnnualBlank(year,"f1040s1"),loadAnnualBlank(year,"f1040s2"),
          loadAnnualBlank(year,year===2025?"f8995":"f8995-draft")]);
        const packet=await prepareSavedOrdinarySideBusinessPacket({...input,businessTemplates:{scheduleC,scheduleSE,schedule1,schedule2,form8995},cacheWorkspaceId,refundElection});
        setCopy({state,workspace,cacheWorkspaceId,...packet});
      } else if (loan) {
        const {prepareSavedOrdinaryStudentLoanPaperPacket} = await import("@/lib/saved-ordinary-student-loan-paper-packet");
        const schedule1Template = await loadAnnualBlank(year, "f1040s1");
        const packet = await prepareSavedOrdinaryStudentLoanPaperPacket({...input, schedule1Template, refundElection, cacheWorkspaceId});
        setCopy({state, workspace, cacheWorkspaceId, ...packet});
      } else if (teacher) {
        const { prepareSavedOrdinaryEducatorPaperPacket } = await import("@/lib/saved-ordinary-educator-paper-packet");
        const schedule1Template = await loadAnnualBlank(year, "f1040s1");
        const packet = await prepareSavedOrdinaryEducatorPaperPacket({ ...input, schedule1Template, refundElection, cacheWorkspaceId });
        setCopy({ state, workspace, cacheWorkspaceId, ...packet });
      } else {
        const { prepareSavedOrdinaryW2PaperPacket, prepareSavedOrdinaryW2PaperSpecimen } = await import("@/lib/saved-ordinary-w2-paper-packet");
        const packet = separate ? await prepareSavedOrdinaryW2PaperSpecimen({ ...input, refundElection, creditElection, refundWithoutBank, privateIpPin })
          : await prepareSavedOrdinaryW2PaperPacket({ ...input, refundElection, creditElection, refundWithoutBank, privateIpPin, cacheWorkspaceId: cacheWorkspaceId ?? "" });
        if (revision !== pinRevision.current) return;
        setCopy({ state, workspace, cacheWorkspaceId, ...packet });
        if (pinInput.current) pinInput.current.value = "";
        if (filingYearConfirmation.current) filingYearConfirmation.current.checked = false;
      }
    } catch (error) {
      if (revision !== pinRevision.current) return;
      const cause = error instanceof Error ? error.cause : undefined;
      if (cause === "ordinary-w2-withholding-review") {
        setError("Complete the W-2 withholding review and confirm your federal paper sources again before preparing this balance due.");
      } else if (cause === "unsupported-wage-penalty-treatment") {
        setError("Preparing a paper copy for a balance of $1,000 or more with these additional tax facts is unavailable.");
      } else {
        setError("Could not prepare these forms. Check the confirmed facts, original W-2 and available annual templates.");
      }
    } finally {
      setPending(false);
    }
  }

  if (year === 2026 && marketplace) return <p>The final 2026 Form 8962 and its instructions are pending. You can save and reopen the Marketplace reconciliation.</p>;
  return <section aria-label="Private federal paper rehearsal">
    <h3>Private paper rehearsal</h3>
    <p>{year === 2026 ? "The 2026 IRS tax table is final. Final Form 1040 instructions are pending. Use these copies only to check this test return."
      : "Use these copies to verify the printed 2025 test return. Independent filing review is pending."}</p>
    {needsIpPin && <fieldset>
      <legend>Identity Protection PIN for your paper Form 1040</legend>
      <label>Six-digit IRS IP PIN
        <input type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="off"
          ref={pinInput} onChange={() => { if (filingYearConfirmation.current) filingYearConfirmation.current.checked = false; invalidatePinCopy(); }} />
      </label>
      <label><input type="checkbox" ref={filingYearConfirmation} onChange={invalidatePinCopy} />
        I checked that this PIN was issued for the calendar year I will file this return.</label>
      <p>Use the PIN issued for that filing year even when filing a prior-year return. Enter it again each time you prepare a copy.</p>
    </fieldset>}
    {refundAmount
      ? <PrivateW2RefundElection key={JSON.stringify([workspace.id, state.federalOrdinaryPaperDraft?.confirmation, refundAmount])}
          year={year} refundAmount={refundAmount} pending={pending} onPrepare={prepare}
          onWithoutBank={singleWageSettlement ? election => { void prepare(undefined, undefined, election); } : undefined}
          onCredit={singleWageSettlement
            ? election => { void prepare(undefined, election); } : undefined}
          onEdit={invalidatePinCopy} />
      : <button type="button" disabled={pending} onClick={() => void prepare()}>{pending ? "Preparing forms…" : "Prepare federal paper copies"}</button>}
    {error && <p role="alert">{error}</p>}
    {current && <ul>
      <li><Download bytes={current.form1040} name={`form-1040-${year}.pdf`} label="Download Form 1040" /></li>
      {current.governmentCopy && <li><Download bytes={current.governmentCopy} name={`form-1099-g-copy-b-${year}.pdf`} label="Download original Form 1099-G Copy B for your records" /></li>}
      {current.dividendCopy && <li><Download bytes={current.dividendCopy} name={`form-1099-div-copy-b-${year}.pdf`} label="Download original Form 1099-DIV Copy B" /></li>}
      {current.dividendCopyBDelivery === "separate-paper" && <li>Attach the original Form 1099-DIV Copy B you confirmed separately.</li>}
      {current.pensionCopyB ? <li><Download bytes={current.pensionCopyB} name={`form-1099-r-copy-b-${year}.pdf`} label="Download original Form 1099-R Copy B" /></li>
      : current.pensionCopyBDelivery === "separate-paper" && <li>Attach the payer’s original Form 1099-R Copy B showing federal tax withheld.</li>}
      {current.employeeCopyBs && two ? two.paper.originalW2s.map((original, index) => {
        const bytes = current.employeeCopyBs?.[index];
        return <li key={original.sourceReference}>{bytes
          ? <Download bytes={bytes} name={`w2-copy-b-${index + 1}-${year}.pdf`} label={`Download original W-2 Copy B · ${original.employerName}`} />
          : <>Attach the separate W-2 Copy B from {original.employerName}.</>}</li>;
      }) : current.employeeCopyB ? <li><Download bytes={current.employeeCopyB} name={`w2-copy-b-${year}.pdf`} label="Download original W-2 Copy B" /></li>
        : <li>Attach your separately confirmed paper W-2 Copy B.</li>}
    </ul>}
    {attachments.length > 0 && <>
      <p>{year === 2025 ? "Attach these forms behind the signed Form 1040 in this order." : "Supporting forms for this 2026 rehearsal"}</p>
      <ol aria-label="Federal schedules and forms">
        {attachments.map(({ bytes, name, label, draft }) => <li key={name}><Download bytes={bytes} name={name} label={label} />
          {draft && " · IRS draft. Do not file."}</li>)}
      </ol>
    </>}
    {current && (current.benefitsWorksheet || current.dividendWorksheet || current.creditLimitWorksheet || current.dividendRecordCopy || current.bankRecordCopy) && <ul aria-label={current.dividendRecordCopy || current.bankRecordCopy ? "Documents for your records" : "Worksheets for your records"}>
      {current.bankRecordCopy && <li><Download bytes={current.bankRecordCopy} name={`form-1099-int-copy-b-${year}.pdf`} label="Download original Form 1099-INT for your records" /></li>}
      {current.dividendRecordCopy && <li><Download bytes={current.dividendRecordCopy} name={`form-1099-div-copy-b-${year}.pdf`} label="Download original Form 1099-DIV for your records" /></li>}
      {current.ssaOriginal && <li><Download bytes={current.ssaOriginal} name={`ssa-1099-${year}.pdf`} label="Download original SSA-1099 for your records" /></li>}
      {current.benefitsWorksheet && <li><Download bytes={current.benefitsWorksheet} name={`benefits-worksheet-${year}.pdf`} label="Download Social Security Benefits Worksheet for your records" /></li>}
      {current.dividendWorksheet && <li><Download bytes={current.dividendWorksheet} name={`qualified-dividends-worksheet-${year}.pdf`} label="Download Qualified Dividends and Capital Gain Tax Worksheet for your records" /></li>}
      {current.creditLimitWorksheet && <li><Download bytes={current.creditLimitWorksheet} name={`credit-limit-worksheet-${year}.pdf`} label="Download credit limit worksheet for your records" /></li>}
    </ul>}
    {current?.refundElection && year===2025 && state.segmentation.stateCode==="PA" && two && "refundableChild" in two.sources &&
      <PAJointFamilyPaperCopy state={state} workspace={workspace} cacheWorkspaceId={cacheWorkspaceId} refundElection={current.refundElection} />}
    {current?.irsMayBillPenalty && <p>Line 38 is blank. The IRS may send you a separate bill for an estimated tax penalty.</p>}
    {current?.lines?.["37"] && (state.segmentation.filingStatus === "single" ||
      (state.segmentation.filingStatus === "mfj" && "spouse" in confirmed.paper && confirmed.paper.spouse)) &&
      <WagePaymentVoucher identity={confirmed.paper} amountOwed={current.lines["37"]} />}
  </section>;
}
