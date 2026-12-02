These JSON rows are transcribed from the official final IRS PDFs listed in
`spec/federal/tax-table.yaml`, refreshed October25,2026. Each row is:

`[atLeast, lessThan, single, marriedJointly, marriedSeparately, headOfHousehold]`

Each year has2,062 contiguous rows through100,000. The published QSS instruction
uses the married-jointly column. SourcePDF SHA-256 hashes are in the spec.
Extraction used pypdf layout text, accepted contiguous numeric groups of six,
and checked interval continuity and the official printed example. No calculation
implementation generated these expected tax values. Tests compare every cell
against both integer endpoints and compare QSS with the published joint column.

2025 source is Publication1040(2025), whose first12pages are the table;
2022–2024 source is the respective Tax and EIC Tables, table pages3–14.
The source archive is local `.local/upgrade-evidence/<year>-tax-tables.pdf`.
`2026-draft.json` is independently extracted from printed pages 2–13 of the
August 28 draft Publication 1040. Its SHA-256 is
`afb147e72e8d437ed967025e6fc1071f70c3349ae48ab4f90ebe3e60014c4169`.
The pypdf layout and PDF.js coordinate extractions agreed on every cell.
See `docs/upgrade-2026-draft-federal-tables-work.md` for the source PDF hash
and extraction evidence. The final 2026 Publication 1040 (PDF SHA-256
`c2d2ddd8a3f7a6b4cf7d77b468ff69931e3ef134d855335580e61095b78fe0e9`)
was retrieved December 2. Printed pages 2–13 were independently extracted
from the final PDF into `2026.json`. All 2,062 bands and 8,248 amounts match
the retained draft. The final Form 1040 instructions are still needed for
the paired-source reconciliation before filing review.

The computation worksheet fixture records the income bounds, multiplication rate
and subtraction amount printed in sections A through D. The first row includes
$100,000. Later rows begin above their lower bound, and each finite upper bound
is inclusive. Section B also applies to qualifying surviving spouses.

| Year and status | Form 1040 instructions, PDF page | Publication 1040, PDF pages |
| --- | --- | --- |
| 2025 final | [80](https://www.irs.gov/pub/irs-prior/i1040gi--2025.pdf#page=80) | [14–15](https://www.irs.gov/pub/irs-prior/p1040--2025.pdf#page=14) |
| 2026 draft, retrieved December 2 | [85](https://www.irs.gov/pub/irs-dft/i1040gi--dft.pdf#page=85) | [15–16](https://www.irs.gov/pub/irs-dft/p1040--dft.pdf#page=15) |

The two PDFs agreed on all 20 bands in 2025 and all 21 in the 2026 draft.
Final 2026 Publication 1040, printed pages 14–15, also matches all 21 bands,
including the exact cents to subtract. The final annual Form 1040 instructions
remain outstanding.
