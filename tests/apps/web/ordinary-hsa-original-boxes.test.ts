/** Spec: spec/federal/ordinary-w2-employer-hsa.yaml */
import { PDFDocument, rgb } from "pdf-lib";
import { ordinaryW2CopyB } from "../../fixtures/ordinary-w2-copy-b";
import { inspectFederalW2PaperOriginal } from "@/lib/uploaded-document-detection";
import { expect, it } from "vitest";
import { reconcileHsaPayrollOriginal } from "@/lib/guided-employer-hsa-original";

it("reconciles reported HSA codes separately from the personal deposit", () => {
  const reported = [{code:"W",amount:"900.35"}];
  expect(()=>reconcileHsaPayrollOriginal(reported,"900.35","900.35")).not.toThrow();
  expect(()=>reconcileHsaPayrollOriginal([],"0","0")).not.toThrow();
  expect(()=>reconcileHsaPayrollOriginal(reported,"0","0")).toThrow();
  expect(()=>reconcileHsaPayrollOriginal(reported,"900.35","1000.25")).toThrow();
  expect(()=>reconcileHsaPayrollOriginal(null,"0","0")).toThrow();
});

it("holds incomplete and duplicate payroll codes and excludes unrelated payroll items", () => {
  expect(()=>reconcileHsaPayrollOriginal([{code:"W",amount:"400.00"},{code:"W",amount:"500.35"}],"900.35","900.35")).toThrow();
  expect(()=>reconcileHsaPayrollOriginal([{code:"D",amount:"900.35"}],"0","0")).toThrow();
  expect(()=>reconcileHsaPayrollOriginal([{code:"DD",amount:"900.35"},{code:"W",amount:"25.00"}],"25","25")).not.toThrow();
  expect(()=>reconcileHsaPayrollOriginal([],"","0")).toThrow();
});

it.each([2025,2026] as const)("reads every actual employee Box 12 slot and holds unrecognized visible ink in %i", async year => {
  const scan = (bytes: Uint8Array<ArrayBuffer>) => inspectFederalW2PaperOriginal(new File([bytes],"employee-copy-b.pdf",{type:"application/pdf"}));
  const rows: [string,string][] = [["DD","4200.00"],["",""],["",""],["W","900.35"]];
  const original = await scan(await ordinaryW2CopyB(year,{box12:rows}));
  expect(original?.box12Entries).toEqual([{code:"DD",amount:"4200.00"},{code:"W",amount:"900.35"}]);
  expect(()=>reconcileHsaPayrollOriginal(original!.box12Entries,"0","0")).toThrow();
  expect(()=>reconcileHsaPayrollOriginal(original!.box12Entries,"900.35","900.35")).not.toThrow();
  const partial = await scan(await ordinaryW2CopyB(year,{box12:[["W",""]]}));
  expect(partial?.box12Entries).toBeNull();
  const doc = await PDFDocument.load(await ordinaryW2CopyB(year));
  doc.getPage(0).drawRectangle({x:465,y:592,width:6,height:3,color:rgb(0,0,0)});
  const unknown = await scan(Uint8Array.from(await doc.save()));
  expect(unknown?.box12Entries).toBeNull();
});
