import { readFile } from "node:fs/promises";
import { printedBank } from "../../fixtures/ordinary-bank-copy-b";
import { expect, it } from "vitest";
import { inspectGuidedFederalOrdinaryW2Attachment, confirmGuidedFederalOrdinaryPaperDraft, inspectSingleEmployerBankOriginal } from "@/lib/guided-federal-ordinary-paper-sources";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { prepareSavedBankInterestPaperPacket } from "@/lib/saved-bank-interest-paper-packet";
import { ordinaryW2CopyB } from "../../fixtures/ordinary-w2-copy-b";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { completeInterestSource } from "../../guided-interview/complete-facts";
import { printedRows } from "../../pdf/printed-page-text";

async function bankCase(id: string, withholding = "0", printedWithholding = "") {
  const state = ordinaryW2Interview(2025);
  state.segmentation.incomeTypes.push("investments");
  const entry = { ...completeInterestSource, sourceTaxYear:"2025", payer:"Fictional Domestic Bank", payerTin:"12-3814267",
    accountReference:"2187", interestIncome:"250.49", federalWithheld: withholding };
  state.sectionData["income-investments"] = { interestEntries:[entry], brokerageEntries:[], dividendEntries:[] };
  const workspace = createWorkspaceRecord(id);
  workspace.returnSummary.targetTaxYear = 2025;
  const record = { taxYear:2025, size:1000, coverage:"supported" as const, uploadedAt:"2026-01-31", notes:"", matchedFixtureId:null, seededFactIds:[] };
  workspace.documents = [{ ...record,id:"payroll",kind:"w2",name:"payroll.pdf",label:"Payroll" },
    { ...record,id:"bank",kind:"unknown",name:"annual-statement.pdf",label:"Annual statement" }];
  const pdf = new File([await ordinaryW2CopyB(2025)],"payroll.pdf",{type:"application/pdf"});
  const bankFile = await printedBank("250.49", entry.payer, entry.payerTin, entry.accountReference, printedWithholding);
  await cacheWorkspaceDocumentFiles(workspace.id,[{documentId:"payroll",file:pdf},{documentId:"bank",file:bankFile}]);
  const draft = { ...ordinaryW2PaperFacts(2025), copyBDelivery:"uploaded-original" as const, copyBDocumentId:"payroll",
    sourceReference:"workspace-copy-b:payroll", bankCopyDocumentId:"bank", bankInterestReturnConfirmed:true,
    bankStatementReference:"Domestic savings statement", noScheduleBTriggersConfirmed:true,
    ...(withholding !== "0" && {bankWithholdingRecipientLastFour: "3333"}) };
  state.federalOrdinaryPaperDraft=draft;
  const attachment = await inspectGuidedFederalOrdinaryW2Attachment(state,workspace,workspace.id,"payroll");
  const bankAttachment = await inspectSingleEmployerBankOriginal(state,workspace,workspace.id,{...draft,attachment});
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state,{...draft,bankAttachment},attachment,workspace);
  const reopened = parseGuidedFlowState(JSON.stringify(state));
  if (!reopened) throw new Error("Missing reopened interview");
  return { state:reopened, workspace, cacheWorkspaceId:workspace.id,
    template: await readFile("forms/blank/2025/f1040.pdf"), observedThrough:"2026-12-03" };
}

// Spec: spec/federal/ordinary-bank-paper-original.yaml
it("prints the reopened return with both verified source documents",async () => {
  const input=await bankCase("single-bank-physical-positive");
  try {
    const packet=await prepareSavedBankInterestPaperPacket(input);
    const [front,back]=await printedRows(packet.form1040,[1,2]);
    const at=(rows:typeof front,y:number) => rows.filter(({transform:[,,,,left,bottom]})=>left>=504 && left<576 && bottom>=y && bottom<y+11.5).map(row=>row.str.trim()).join("");
    expect([at(front,330),at(front,210),at(back,624),at(back,312),at(back,228)]).toEqual(["35000","250","2105","2000","105"]);
  } finally { await deleteCachedWorkspaceDocumentFiles(input.workspace.id); }
});
it("matches uploaded withholding to the cent before printing a saved bank return", async () => {
  const id = "single-bank-physical-withholding";
  try {
    await expect(bankCase(id, "60.12", "60.13")).rejects.toThrow(/Box 4/);
    await expect(bankCase(id, "60.12", "")).rejects.toThrow(/Box 4/);
    await expect(bankCase(id, "0", "60.12")).rejects.toThrow(/Box 4/);
    const input = await bankCase(id, "60.12", "60.12");
    const packet = await prepareSavedBankInterestPaperPacket(input);
    expect(packet.lines).toMatchObject({"2b":"250", "16":"2105", "25a":"2000", "25b":"60", "33":"2060", "37":"45"});
  } finally { await deleteCachedWorkspaceDocumentFiles(id); }
});
it("holds a third source, missing bank bytes, or a replaced bank copy after reopening",async () => {
  const input=await bankCase("single-bank-physical-holds");
  try {
    const extra={...input.workspace.documents[1],id:"other"};
    await expect(prepareSavedBankInterestPaperPacket({...input,workspace:{...input.workspace,documents:[...input.workspace.documents,extra]}})).rejects.toThrow(/Confirm/);
    await cacheWorkspaceDocumentFiles(input.workspace.id,[{documentId:"bank",file:await printedBank("250.48")}]);
    await expect(prepareSavedBankInterestPaperPacket(input)).rejects.toThrow(/has changed/);
    await deleteCachedWorkspaceDocumentFiles(input.workspace.id);
    await expect(prepareSavedBankInterestPaperPacket(input)).rejects.toThrow(/Restore.*bank/);
  } finally { await deleteCachedWorkspaceDocumentFiles(input.workspace.id); }
});
