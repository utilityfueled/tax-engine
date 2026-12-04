"use client";

import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import type { GuidedW2OriginalDraft } from "@/lib/guided-federal-ordinary-paper-sources";
import type { W2EntryData } from "@/lib/guided-interview-flow";
import { BooleanFact, TextFact } from "./fact-fields";

export const blankW2Original: GuidedW2OriginalDraft = {
  copyBDelivery: "", copyBDocumentId: "", sourceReference: "", employeeFirstName: "", employeeMiddleInitial: "",
  employeeLastName: "", employeeSsn: "", copyBConfirmed: null,
};

export function PaperW2OriginalFields({ draft, edit, documents, entry, number, experimentalEstimate = false }: {
  draft: GuidedW2OriginalDraft; edit: (patch: Partial<GuidedW2OriginalDraft>) => void;
  documents: ReturnWorkspaceRecord["documents"]; entry?: W2EntryData; number: 1 | 2;
  experimentalEstimate?: boolean;
}) {
  return <fieldset className="guided-fieldset">
    <legend>W-2 original {number}{entry?.employerName ? " · " + entry.employerName : ""}</legend>
    {entry ? <dl>
      <dt>Recorded W-2 year</dt><dd>{entry.sourceTaxYear || "Needs original year"}</dd>
      <dt>Recorded employer</dt><dd>{entry.employerName || "Needs employer"}</dd>
      <dt>Recorded Box 1 wages</dt><dd>{entry.wages || "Needs amount"}</dd>
      <dt>Recorded Box 2 federal withholding</dt><dd>{entry.federalWithheld || "Needs amount"}</dd>
    </dl> : <p>Review your original in W-2 Income before confirming here.</p>}
    <div className="guided-form-grid">
      <label className="guided-field">
        <span className="guided-field-label">{experimentalEstimate ? "Original W-2 Copy B format" : "W-2 Copy B delivery"}</span>
        <select className="guided-input" value={draft.copyBDelivery} onChange={(event) => {
          const value = event.target.value;
          edit({ copyBDelivery: value === "uploaded-original" || value === "separate-paper" ? value : "", copyBDocumentId: "", sourceReference: "", copyBConfirmed: null, paperStatutoryEmployee: null });
        }}>
          <option value="">{experimentalEstimate ? "Choose the original format" : "Choose how you will attach Copy B"}</option>
          <option value="uploaded-original">{experimentalEstimate ? "Original PDF saved in this browser" : "Attach the original PDF saved in this browser"}</option>
          <option value="separate-paper">{experimentalEstimate ? "Separate paper Copy B" : "I will attach the separate paper Copy B"}</option>
        </select>
      </label>
      {draft.copyBDelivery === "uploaded-original" && <label className="guided-field">
        <span className="guided-field-label">Original W-2 Copy B PDF</span>
        <select className="guided-input" value={draft.copyBDocumentId} onChange={(event) => edit({ copyBDocumentId: event.target.value, copyBConfirmed: null })}>
          <option value="">Select the completed Copy B</option>
          {documents.map(document => <option key={document.id} value={document.id}>{document.name}</option>)}
        </select>
        {documents.length === 0 && <small>Upload the completed same-year PDF in W-2 Income first, or keep your separate paper copy.</small>}
      </label>}
      {draft.copyBDelivery === "separate-paper" && <TextFact label="Reference for this W-2 original" value={draft.sourceReference}
        onChange={sourceReference => edit({ sourceReference, paperStatutoryEmployee: null, copyBConfirmed: null })} />}
      <TextFact label="Employee first name on W-2 (Box e)" value={draft.employeeFirstName} onChange={employeeFirstName => edit({ employeeFirstName })} />
      <TextFact label="Employee middle initial on W-2 (Box e)" value={draft.employeeMiddleInitial} onChange={employeeMiddleInitial => edit({ employeeMiddleInitial })} />
      <TextFact label="Employee last name on W-2 (Box e)" value={draft.employeeLastName} onChange={employeeLastName => edit({ employeeLastName })} />
      <label className="guided-field">
        <span className="guided-field-label">Employee SSN on W-2 (Box a)</span>
        <input className="guided-input" autoComplete="off" inputMode="numeric" value={draft.employeeSsn}
          onChange={event => edit({ employeeSsn: event.target.value })} />
      </label>
      {draft.copyBDelivery === "separate-paper" && <>
        <BooleanFact label="Is the statutory employee box marked in Box 13 of this W-2?"
          value={draft.paperStatutoryEmployee ?? null} onChange={paperStatutoryEmployee => edit({ paperStatutoryEmployee, copyBConfirmed: null })} />
        {draft.paperStatutoryEmployee && <p>Report the statutory employee wages on Schedule C.</p>}
      </>}
      <BooleanFact label="I checked the original Copy B against the W-2 information entered above." value={draft.copyBConfirmed}
        onChange={copyBConfirmed => edit({ copyBConfirmed })} />
    </div>
  </fieldset>;
}
