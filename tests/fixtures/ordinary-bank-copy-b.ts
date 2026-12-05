import { readFile } from "node:fs/promises";
import { PDFDocument, PDFName, StandardFonts } from "pdf-lib";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import type { GuidedFlowState } from "@/lib/guided-interview-flow";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { confirmGuidedFederalOrdinaryPaperDraft, inspectSingleEmployerBankOriginal } from "@/lib/guided-federal-ordinary-paper-sources";
import { cacheWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";

export async function printedBank(amount: string, issuer = "Fictional Domestic Bank", ein = "12-3814267", account = "2187", withholding = "",
  recipient = { year: "2025", name: "Jordan A Example", ssn: "111-22-3333" }) {
  const blanks = await PDFDocument.load(await readFile(new URL("../../sample-documents/downloads/irs-1099-int-2024.pdf", import.meta.url)));
  const out = await PDFDocument.create();
  const [page] = await out.copyPages(blanks,[3]);
  page.node.delete(PDFName.of("Annots"));
  out.addPage(page);
  const font = await out.embedFont(StandardFonts.Helvetica);
  for (const [text,x,y] of [[recipient.year,433,689],[issuer,54,705],[ein,54,627],
    [recipient.ssn,176,627],[recipient.name,54,590],[account,54,444],[amount,305,688],[withholding,305,592]] as const) {
    if (text) page.drawText(text, {x,y,size:8,font});
  }
  return new File([Uint8Array.from(await out.save())], "annual-statement.pdf", {type:"application/pdf"});
}

/** Add a physical Copy B matching this already entered synthetic domestic statement. */
export async function selectPrintedBank(state: GuidedFlowState, workspace: ReturnWorkspaceRecord) {
  const bank = state.sectionData["income-investments"]?.interestEntries[0];
  const paper = state.federalOrdinaryPaperDraft;
  if (!bank || !paper || !bank.payerTin) throw new Error("The test needs a confirmed bank and W-2");
  const file = await printedBank(bank.interestIncome, bank.payer, bank.payerTin, bank.accountReference ?? "");
  const documentId = "verified-bank-copy";
  workspace.documents.push({ id:documentId, taxYear:2025, kind:"unknown", name:file.name, size:file.size,
    label:"Annual tax statement", coverage:"partially-supported", uploadedAt:"2026-01-31", notes:"", matchedFixtureId:null, seededFactIds:[] });
  await cacheWorkspaceDocumentFiles(workspace.id, [{documentId, file}]);
  const draft = {...paper,bankCopyDocumentId:documentId};
  const bankAttachment = await inspectSingleEmployerBankOriginal(state, workspace, workspace.id, draft);
  const confirmed = confirmGuidedFederalOrdinaryPaperDraft(state, {...draft,bankAttachment}, draft.attachment, workspace);
  const reopened = parseGuidedFlowState(JSON.stringify({...state,federalOrdinaryPaperDraft:confirmed}));
  if (!reopened) throw new Error("The saved synthetic interview could not reopen");
  return reopened;
}
