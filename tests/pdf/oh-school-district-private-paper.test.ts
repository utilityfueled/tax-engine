import { readFile } from "node:fs/promises";
import { ohioSchoolWagesAndBank } from "../fixtures/oh-private-school-w2-bank";
import { prepareSavedOhioW2PaperPacket } from "@/lib/saved-ohio-w2-paper-packet";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { d } from "@/utils/decimal";
import { drawOriginalW2, needed } from "../apps/web/pa-private-paper-sources";
import { confirmTwoEmployerPaperDraft, inspectTwoEmployerOriginal } from "@/lib/guided-two-employer-paper";
import { prepareUploadableFiles } from "@/lib/uploaded-document-detection";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { createWorkspaceRecord, ingestFilesIntoWorkspace } from "@/lib/workspace-storage";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { readPrintedPages } from "./printed-page-text";
import { describe, it, expect } from "vitest";
import { fillOhioSchoolPaymentCoupon } from "@/pdf/mappings/2025/oh-school-payment-coupon";
import { openOhioSchoolPaperTemplate } from "@/pdf/mappings/2025/oh-school-paper-template";
import { officialPaperTextWriter } from "@/pdf/official-paper-text";
import { rehearsalBlankFile } from "@/lib/private-paper-rehearsal";

describe("2025 full-year identified Ohio school papers", () => {
  // Spec: state/oh-w2-paper-extensions.yaml#resident-school-district-return.
  it("supplies only the pinned 2025 SD 100", () => {
    expect(rehearsalBlankFile("2025", "oh-sd100-bundle")).toEqual(["2025", "oh-sd100-bundle.pdf"]);
    expect(rehearsalBlankFile("2026", "oh-sd100-bundle")).toBeNull();
  });
});

const paper = { firstName: "Jordan", middleInitial: "A", lastName: "Example", ssn: "111-22-3333", employerEin: "90-7000621",
    ohioEmployerID: "07100421", wages: "20000", federalWithheld: "1200", stateWages: "20000", stateWithheld: "350",
    street: "PO Box 761", apartment: "", city: "Columbus", state: "OH", zip: "43216", telephone: "6145550174", schoolWithholdingConfirmed: true, confirmed: true,
    additionalCopies: [{ employerEin: "90-7000622", ohioEmployerID: "07100422", wages: "15000", federalWithheld: "800", stateWages: "15000", stateWithheld: "250" }] };

it.each([["0909","341","459"],["2301","700","100"]] as const)("prints the identified state and school refunds after reopening in %s", async (code, tax, refund) => {
  const state = ohioSchoolWagesAndBank(code);
  const workspace = createWorkspaceRecord("local-school-original");
  workspace.returnSummary.targetTaxYear = 2025;
  const template = await readFile("forms/blank/2025/oh-it1040-bundle.pdf");
  const schoolTemplate = await readFile("forms/blank/2025/oh-sd100-bundle.pdf");
  for (const current of [state, parseGuidedFlowState(JSON.stringify(state))]) {
    if (!current) throw new Error("Could not reopen the interview");
    const args = { state: current, workspace, cacheWorkspaceId: null, paper, template, schoolTemplate, observedThrough: "2026-12-03" };
    const result = await prepareSavedOhioW2PaperPacket(args);
    if (!("schoolReturn" in result) || !result.schoolReturn) throw new Error("Both state and district copies are required");
    expect([result.refund,result.schoolReturn.refund]).toEqual(["37",refund]);
    const { rows: [first, second, base, schedule] } = await readPrintedPages(result.schoolReturn.packet, [1, 2, 3, 4]);
    const text = (page: typeof first) => page.map(row=>row.str.trim()).filter(Boolean);
    expect(text(first)).toEqual(expect.arrayContaining(["JORDAN","EXAMPLE",code,"365"]));
    expect(text(second)).toEqual(expect.arrayContaining(["36500",tax,"800",refund]));
    expect(text(base)).toEqual(expect.arrayContaining([code, code === "0909" ? "34100" : "35000",tax]));
    expect(text(schedule)).toEqual(expect.arrayContaining(["800","400","07100421","07100422"]));
    await expect(prepareSavedOhioW2PaperPacket({ ...args, schoolTemplate: undefined })).rejects.toThrow(/SD 100/);
    await expect(prepareSavedOhioW2PaperPacket({ ...args, paper: { ...paper, schoolWithholdingConfirmed: false } })).rejects.toThrow(/school withholding/);
    await expect(prepareSavedOhioW2PaperPacket({ ...args, observedThrough: "2026-12-04" })).rejects.toThrow(/account through today/);
  }
});

it("holds changing the district date, withholding, refund election or bank original after reopening", async () => {
  const saved = ohioSchoolWagesAndBank("0909");
  const workspace = createWorkspaceRecord("local-school-stale-record");
  workspace.returnSummary.targetTaxYear = 2025;
  const template = await readFile("forms/blank/2025/oh-it1040-bundle.pdf");
  const schoolTemplate = await readFile("forms/blank/2025/oh-sd100-bundle.pdf");
  const changes: Array<(state: typeof saved) => void> = [
    state => { state.sectionData["state-return"]!.ohioSchoolDistrict!.residence.lookup.lookupDate = "2026-12-04"; },
    state => { state.sectionData["income-w2"]!.entries[1]!.stateLocalSources!.localRows[0]!.withheld = "600"; },
    state => { state.sectionData["state-return"]!.ohioSchoolDistrict!.payments.refundDisposition.outgoingCarryforward = "30"; },
    state => { state.sectionData["income-investments"]!.interestEntries[0]!.interestIncome = "1600"; },
  ];
  for (const change of changes) {
    const state = parseGuidedFlowState(JSON.stringify(saved));
    if (!state) throw new Error("Could not reopen the interview");
    change(state);
    await expect(prepareSavedOhioW2PaperPacket({ state,workspace,template,schoolTemplate,cacheWorkspaceId:null,paper,observedThrough:"2026-12-03" })).rejects.toThrow();
  }
});

it("prints the 2025 full-year single-employer bank return with separately identified school withholding", async () => {
  const state = ohioSchoolWagesAndBank("2301", true);
  const workspace = createWorkspaceRecord("one-employer-ohio-school");
  workspace.returnSummary.targetTaxYear = 2025;
  const result = await prepareSavedOhioW2PaperPacket({state,workspace,cacheWorkspaceId:null,observedThrough:"2026-12-03",
    paper:{...paper,wages:"35000",federalWithheld:"2000",stateWages:"35000",stateWithheld:"600",additionalCopies:[]},template:await readFile("forms/blank/2025/oh-it1040-bundle.pdf"),schoolTemplate:await readFile("forms/blank/2025/oh-sd100-bundle.pdf")});
  expect(result.refund).toBe("37");
  expect("schoolReturn" in result && result.schoolReturn?.refund).toBe("100");
});

it("holds the second uploaded Copy B when its printed school tax disagrees with the entered Box 19", async () => {
  const state = ohioSchoolWagesAndBank("2301");
  const draft = needed(state.federalOrdinaryPaperDraft);
  const taxpayer = needed(state.sectionData["personal-info"]);
  const entries = needed(state.sectionData["income-w2"]).entries;
  const files = await Promise.all(entries.map(async (w, index) => {
    const name = "Fictional W-2 " + (index + 1) + " 2025.pdf";
    const {contents} = await drawOriginalW2({employer:w.employerName,ein:w.employerEin,employerAddress:"100 Fictional Street, Columbus OH 43215",
      street:taxpayer.addressLine1,cityLine:taxpayer.city+" OH "+taxpayer.zip,box1:d(w.wages).toFixed(2),box2:d(w.federalWithheld).toFixed(2),
      box4:d(w.socialSecurityWithheld).toFixed(2),box6:d(w.medicareWithheld).toFixed(2),state:"OH",stateId:paper.ohioEmployerID.slice(0,-1)+(index+1),
      box16:d(w.stateWages).toFixed(2),box17:d(w.stateWithheld).toFixed(2)},name);
    const doc = await PDFDocument.load(contents);
    const page = doc.getPages()[0]!, font = await doc.embedFont(StandardFonts.Helvetica);
    for (const [value,x] of [[d(w.wages).toFixed(2),364],[index===0 ? "400.00":"395.00",451],["2301",540]] as const)
      page.drawText(value,{x,y:484,size:7,font});
    return new File([Uint8Array.from(await doc.save())],name,{type:"application/pdf"});
  }));
  const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord("printed-school-original"), await prepareUploadableFiles(files));
  workspace.returnSummary.targetTaxYear = 2025;
  await cacheWorkspaceDocumentFiles(workspace.id, files.map((file,i)=>({documentId:needed(workspace.documents[i]).id,file})));
  try {
    async function original(index: 0|1) {
      const doc = needed(workspace.documents[index]), copy = index === 0 ? draft : needed(draft.secondW2);
      return inspectTwoEmployerOriginal(state,workspace,workspace.id,{...copy, copyBDelivery:"uploaded-original",copyBDocumentId:doc.id},index);
    }
    state.federalOrdinaryPaperDraft = confirmTwoEmployerPaperDraft(state,{...draft,...await original(0),secondW2:await original(1)});
    for (const current of [state,needed(parseGuidedFlowState(JSON.stringify(state)))]) {
      await expect(prepareSavedOhioW2PaperPacket({state:current,workspace,cacheWorkspaceId:workspace.id,paper,observedThrough:"2026-12-03",
        template:await readFile("forms/blank/2025/oh-it1040-bundle.pdf"),schoolTemplate:await readFile("forms/blank/2025/oh-sd100-bundle.pdf")}))
        .rejects.toThrow(/boxes 15 through 20/);
    }
  } finally { await deleteCachedWorkspaceDocumentFiles(workspace.id); }
});

async function verifyTimelySchoolPayment(method: "paper-check" | "electronic", phase: "original" | "reopened") {
  const original = ohioSchoolWagesAndBank("2301", false, "timely-balance");
  const state = phase === "reopened" ? needed(parseGuidedFlowState(JSON.stringify(original))) : original;
  const workspace = createWorkspaceRecord("local-timely-school-payment");
  workspace.returnSummary.targetTaxYear = 2025;
  const template = await readFile("forms/blank/2025/oh-it1040-bundle.pdf");
  const schoolTemplate = await readFile("forms/blank/2025/oh-sd100-bundle.pdf");
  const args = { state, workspace, cacheWorkspaceId: null, template, schoolTemplate, paper, observedThrough: "2026-04-15" };
  await expect(prepareSavedOhioW2PaperPacket(args)).rejects.toThrow(/payment method/);
  const chosen = { ...args, paper: { ...paper, schoolPaymentMethod: method } };
  const packet = await prepareSavedOhioW2PaperPacket(chosen);
  if (!("schoolReturn" in packet) || !packet.schoolReturn) throw new Error("School return required");
  expect([packet.refund, packet.schoolReturn.refund, packet.schoolReturn.amountDue]).toEqual(["37", "0", "100"]);
  const { pageCount, rows: [second, coupon] } = await readPrintedPages(packet.schoolReturn.packet, method === "paper-check" ? [2, 5] : [2]);
  expect(pageCount).toBe(method === "paper-check" ? 5 : 4);
  expect(second.filter(x => x.str.trim() === "100")).toHaveLength(2);
  if (method === "paper-check") {
    expect(coupon.some(x => x.str.includes("Return Payment"))).toBe(true);
    // Spec: state/oh-w2-paper-extensions.yaml#identified-school-payment-coupon.
    for (const value of ["2025", "JORDAN", "A", "EXAMPLE", "EXA", "PO BOX 761", "COLUMBUS, OH 43216",
      "2301", "100.00", "111223333"]) expect(coupon.map(x => x.str.trim())).toContain(value);
    // The official form's calculation actions produce this literal scanline for this payer,
    // the April 15 2026 preparation date, district 2301 and the 2025 original-return payment.
    const scan = coupon.filter(x => x.transform[5] > 36 && x.transform[5] < 50)
      .sort((a, b) => a.transform[4] - b.transform[4]).map(x => x.str).join("").replace(/\s/gu, "");
    expect(scan).toBe("4417018000001112233331225354723010222");
    expect(coupon.some(x => x.str.includes("182389"))).toBe(true);
  }
  await expect(prepareSavedOhioW2PaperPacket({ ...chosen, observedThrough: "2026-04-16" })).rejects.toThrow(/account through today/);
}

it("prints the timely district balance and its elected payment instructions", () => verifyTimelySchoolPayment("paper-check", "original"));

it("reopens the timely district balance and its elected payment instructions", () => verifyTimelySchoolPayment("paper-check", "reopened"));

it("prints the timely balance for separate electronic payment", () => verifyTimelySchoolPayment("electronic", "original"));

it("reopens the timely balance for separate electronic payment", () => verifyTimelySchoolPayment("electronic", "reopened"));

it("retains the leading district zero, apartment and two-letter surname on a school payment coupon", async () => {
  const doc = await openOhioSchoolPaperTemplate(await readFile("forms/blank/2025/oh-sd100-bundle.pdf"), true);
  const write = await officialPaperTextWriter(doc);
  const payer = { ...paper, lastName: "Li", ssn: "991-88-0099", apartment: "APT 2" };
  fillOhioSchoolPaymentCoupon(doc, payer, "0909", "341.00", "2026-04-15", write);
  const value = (name: string) => doc.getForm().getTextField(name).getText();
  // Independent outputs of the pinned OUPC calculation actions for this second set of originals.
  expect(["UPC_SDN", "UPC_1st3LName", "UPC_address1", "checkdigit1", "checkdigit2", "checkdigitSD"].map(value))
    .toEqual(["0909", "LI", "PO BOX 761 APT 2", "9", "7", "2"]);
  expect(() => fillOhioSchoolPaymentCoupon(doc, { ...payer, apartment: "X".repeat(35) }, "0909", "341.00", "2026-04-15", write))
    .toThrow(/complete value will not fit/);
});

it.each(["0909", "2301"] as const)("prints exact school withholding on the balance side without a refund or payment coupon", async code => {
  const state = ohioSchoolWagesAndBank(code, false, "exact");
  const workspace = createWorkspaceRecord("actual-exact-school-account");
  workspace.returnSummary.targetTaxYear = 2025;
  const template = await readFile("forms/blank/2025/oh-it1040-bundle.pdf");
  const schoolTemplate = await readFile("forms/blank/2025/oh-sd100-bundle.pdf");
  for (const current of [state, needed(parseGuidedFlowState(JSON.stringify(state)))]) {
    const args = {state:current, workspace, cacheWorkspaceId:null, template, schoolTemplate, paper, observedThrough:"2026-12-03"};
    const result = await prepareSavedOhioW2PaperPacket(args);
    if (!("schoolReturn" in result) || !result.schoolReturn) throw new Error("School return required");
    expect([result.refund, result.schoolReturn.refund, result.schoolReturn.amountDue, result.schoolReturn.paymentMethod])
      .toEqual(["37", "0", "0", undefined]);
    const { pageCount, rows: [second] } = await readPrintedPages(result.schoolReturn.packet, [2]);
    expect(pageCount).toBe(4);
    const amounts = second.filter(x => x.transform[4] > 455 && /^\d+$/u.test(x.str.trim())).map(x => x.str.trim());
    expect(amounts.filter(x => x === "0")).toHaveLength(2);
    expect(amounts).toContain(code === "0909" ? "341" : "700");
  }
});

it("holds missing original-payment credit for an otherwise exact school settlement", async () => {
  const state = ohioSchoolWagesAndBank("0909", false, "exact-missing-credit");
  const workspace = createWorkspaceRecord("missing-school-account-credit");
  workspace.returnSummary.targetTaxYear = 2025;
  await expect(prepareSavedOhioW2PaperPacket({state,workspace,cacheWorkspaceId:null,paper,observedThrough:"2026-12-03",
    template:await readFile("forms/blank/2025/oh-it1040-bundle.pdf"), schoolTemplate:await readFile("forms/blank/2025/oh-sd100-bundle.pdf")}))
    .rejects.toThrow(/original.payment credit/);
});
