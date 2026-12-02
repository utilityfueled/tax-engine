# Local-tax lane handoff (PA Act 32 local EIT, Ohio school district income tax)

All taxpayers are fictional. Nothing here enables filing: `exportsEnabled`, readiness, privacy and coverage gates are unchanged. PA local results are `filingEligible: false` review-only, and every 2026 path is provisional or a draft.

Sources (retrieved 2026-12-02):

- PA DCED Official EIT Register, historic CSV exports for "2025 - January" (SHA-256 `be26dbeec35e79faa2862a1193f924f1847a4d93d95ae791e401de01df5eccf9`), "2025 - July" (`db9bcbb0b50b661ab671c47bcc273dc4454f22869af3e47eb8f8978f06ace4e8`) and "2026 - January" (`a72a1a57d418df64f25b87d6f0e0055be14657d76023f6adceba57ce2dd339c2`), from https://apps.dced.pa.gov/munstats-public/ReportInformation2.aspx?report=EitWithCollector_Dyn_Excel_Historic&type=O
- DCED Taxpayer Annual Local Earned Income Tax Return, CLGS-32-1 (04/2024), https://dced.pa.gov/download/gclgs-32-1-2014f-pdf/?wpdmdl=57777 (SHA-256 `92aaa92cf0b0df342b67d86c2fe5ed44e48d72f96c66851615e7be58b12f346f`).
- Keystone Collections Group, Individual Tax Return Instructions and Professional Tax Preparers Guide (part-year rule: "File one local earned income tax return for each municipality ... Base calculations on full months").
- Ohio 2025 IT 1040/SD 100 booklet (rev 01/26, SHA-256 `931b21e7484ba96e561cf2346d8a7d2a8005bd990724b5903c9a90acede5f50e`), https://dam.assets.ohio.gov/image/upload/v1767095693/tax.ohio.gov/forms/ohio_individual/individual/2025/it1040-booklet.pdf
- Ohio 2025 taxing school districts by number (Rev. 10/2025, SHA-256 `9977e1cb298c50d0cd4477e5c024d57c55b8bdbd03464a1e2a2c2a6b16e8158c`).
- 2025 SD 100 bundle, pinned blank `forms/blank/2025/oh-sd100-bundle.pdf` (SHA-256 `4b065c66f85d9f732e52bc45c78f5ba2d9439c10a9ee1da5dbb95a35bea38a5e`). Its residency-factor field script truncates days/365 to four places.

Verified environment: macOS worktree `tax-engine-claude-lanes/local`, Node 26.13.1 (`tax-engine-claude-state/.local/toolchain`), Vitest, and the pypdf venv in `tax-engine-claude-state/.local/pdf-test-venv`. Browser journeys are not covered.

## Taxpayers

| Fictional taxpayer | Year | Jurisdiction and residency | Forms produced | Printed or calculated amounts | Commit | Remaining filing dependency |
|---|---|---|---|---|---|---|
| Riley Township, Cheltenham (460301, 1.5%) resident, Abington work site, Box 16 60,000, Box 19 950 | 2025 | PA local, full year | Engine Act 32 return; review PDF page (CLGS-32-1 line layout) | L1 60000; L9 900; L10 950; L13 950; L14 refund 50 | 5e74e48d | File the collector's own form (Berkheimer, Montgomery TCD); no submission path |
| Same | 2026 | PA local, full year | Engine only (review PDF rejects 2026) | L9 900 (January 2026 register) | 5e74e48d | 2026 collector forms unpublished; July 2026 register not loaded |
| Lower Merion (0%) resident working in Harrisburg, Box 19 600 | 2025 | PA local | Engine | L9 0; worksheet disallows 600; L10 0; no refund | 5e74e48d | As above; reclaim of nonresident tax from the work collector is not modeled |
| Abington Jan-Jun then Cheltenham Jul-Dec, Box 19 750 | 2025 | PA local, part year | Engine; two review pages | Abington L1 30000, L9 300, L10 375, refund 75; Cheltenham L1 30000, L9 450, L10 375, due 75 | 5e74e48d | Collector format for movers (see reviewer A2) |
| Cheltenham resident working in Philadelphia, wage tax 2,061 | 2025 | PA local plus Philadelphia wage tax | Engine; review page | L9 900; L12 900; L14 0 | 5e74e48d | As above |
| Harrisburg (2%) resident, two employers, Box 16 60,000, Box 18 40,000 + 19,500, LST row | 2025 | PA local | Engine | L1 60000; L9 1200; L10 1190; L16 10 | 5e74e48d | As above |
| Upper Darby (1% from 2026-01-01) resident, Box 19 600 | 2026 | PA local, provisional | Engine | L9 600; L10 600; L16 0 | 5e74e48d | 2026 forms |
| PA ordinary fixture re-pointed to Cheltenham (PA-40 plus Act 32 in one packet) | 2025 | PA resident and PA local | PA-40 review packet plus local review page via `fillReturn` | PA-40 compensation 50000, PA withholding 1539; local L9 750, L10 500, L19 250 | 5e74e48d | As above |
| Reviewer A1 Norristown (461002, 2.1%), Upper Merion work site | 2025, 2026 | PA local | Engine | L1 64383; L9 1352; L10 1352; L14 0; L16 0 | this package | As above |
| Reviewer A2 Cheltenham then Abington, Box 19 759.50 | 2025 | PA local, part year | Engine | Cheltenham L9 441, L10 380, due 61; Abington L9 294, L10 380, refund 86 | this package | Berkheimer single-F-1 versus per-municipality format |
| Reviewer A3 Upper Moreland (1%) Philadelphia worker, Box 20 "PHILA" | 2025, 2026 | PA local | Engine | L9 768; L12 768; L14 0 | this package | As above |
| Reviewer A4 Whitemarsh (1.25%), Allentown (NR 1.28%) plus Box 16 ≠ Box 18 | 2025, 2026 | PA local | Engine | L1 69890; L9 874; L10 799 (8.59 disallowed); L16 75 | this package | As above |
| Avery School, Talawanda CSD 0909 (traditional 1%), Box 19 800 | 2025 | OH full year | SD 100 review pages 1-3, SD withholding schedule | L5 77850; L22/23 77850; L6 779; L11 800; L21 refund 21 | 810ddaae | Ohio filing gates; IT 1040 header school number |
| Same, Crestline EVSD 1704 (earned 0.25%), Box 19 250 | 2025 | OH full year | SD 100 review, SD WH | L7 200; L11 250; refund 50 | 810ddaae | Same |
| Same, Wooster CSD 8510 (non-taxing), Hillsdale 0302 withholding 1100 | 2025 | OH full year | SD 100 review (no page-3 column), SD WH with 0302 | L6-L10 0; L11 1100; refund 1100 | 810ddaae | Same |
| Same, Hillsdale 0302 Jan 1-Jul 31 then Wooster 8510 (proration) | 2025 | OH full year, in-Ohio move | SD 100 review with two residency rows | 0302 212 days .5808; L29/33 46464; L7 581; L11 1000; refund 419 | 1807a072 | Specific identification for in-Ohio moves not offered |
| Same, Wooster 8510 Jan 1-Mar 31 then Talawanda 0909 | 2025 | OH full year, in-Ohio move | SD 100 review | 0909 275 days .7534; L22 58652; L6 587; L11 600; refund 13 | 1807a072 | Same |
| Reviewer B1 Wyoming CSD 3122 (traditional 1.25%), Box 19 822.18 | 2025 | OH full year | Engine | L5 66300; L6 829; L11 822; L16 7 | this package | W-2 wages with cents are not admitted by the Ohio IT 1040 source path (test uses whole-dollar Box 1) |
| Reviewer B3 Worthington 2516 (non-taxing), Big Walnut 2101 withholding 445.67 | 2025 | OH full year | Engine | L5 59680; L11 446; refund 446 | this package | Same |
| Reviewer B4a Wyoming 3122 then Cincinnati 3101 | 2025 | OH full year, in-Ohio move | Engine | Proration L22 37951; L6 474; L11 466; L16 8 | this package | Specific identification (reviewer: 477 / 11 due) |

Changed behavior: full-year Ohio school withholding with cents is now rounded half-up per W-2 row (booklet p.5) instead of rejected. Two earlier rejection cases were turned into positive tests: `oh-sd-100-sources.test.ts` (1100.49 → line 11 1100) and `oh-sd-100-independent.test.ts` (1100.50 → line 11 1101). The part-year specific-payroll method still requires whole dollars.

Save and reopen: each Ohio cohort above (plus existing Hillsdale) round-trips through the saved guided-interview state (`tests/apps/web/oh-sd-100-district-register-saved-round-trip.test.ts`), and the reopened guided preview shows the district, base type, tax, withholding and refund. The PA Act 32 return has no guided-interview section; only the persisted `TaxYearInput` JSON round trip is tested.

## Independent reviewer comparison (expected.md, Part A and B)

| Reviewer taxpayer | Product admits? | Reviewer result | Product result | Verdict |
|---|---|---|---|---|
| A1 Norristown / Upper Merion | Yes (rows added from the same DCED exports) | L9 1352, L10 1352, 0 due, 2025 and 2026 | Same | Agree |
| A2 Cheltenham → Abington, Box 19 759.50 | Yes | One Berkheimer F-1: L9 735, L10 760, refund 25 | Two returns: due 61 and refund 86 (same totals) | Both prorate by months/12 per CLGS-32-1 p.5. Keystone's instructions say "File one local earned income tax return for each municipality"; the Berkheimer F-1 back page could not be read by either side. Unsettled for Berkheimer; product follows Keystone/DCED. |
| A3 Upper Moreland / Philadelphia | Yes (Box 20 "PHILA" now accepted) | L12 768, no refund | Same | Agree |
| A4 Whitemarsh, Allentown NR 1.28%, Box 16 ≠ Box 18 | Yes (Box 20 may print the resident PSD; now accepted) | L1 69890, L10 799, 75 due | Same, worksheet 8.59 / 358.01 | Agree |
| B1 Wyoming 3122 | Yes, after per-row rounding of cents withholding | L6 829, L11 822, 7 due | Same | Agree |
| B2 Amanda-Clearcreek 2301 with 1099-INT | No (SD source method is W-2 only) | L33 52310, L7 1046 | Calculator rule gives the same | Agree on the rule |
| B3 Worthington 2516 / Big Walnut 2101 | Yes | Refund 446 | Same | Agree |
| B4a Wyoming → Cincinnati | Yes (proration only) | Specific identification 477 / 11 due; proration alternative 474 / 8 due | 474 / 8 due | Booklet p.57/59 says you "should" specifically identify when known; the reviewer is right that specific identification is preferred. The product only admits proration with a confirmation that specific identification is unavailable. Printed factor for 3101: reviewer .4192 (rounded), product .4191 (the official form's own field script truncates). |
| B4b Athens 0502 → Yellow Springs 2907 | No (two taxing districts) | 979 / 2 due | Rejected: residency factor rounding unresolved | The form script truncates; the worksheet rounds; for two districts they always disagree for one factor. |

## Blocked cases

| Case | Year | Exact dependency |
|---|---|---|
| In-Ohio move between two taxing districts (reviewer B4b) | 2025 | Ohio Department of Taxation rule for residency-factor precision: the SD 100 field script truncates days/365, the worked examples are ambiguous, and tax.ohio.gov/SDresidency returned HTTP 404 on 2026-12-02. |
| In-Ohio move with specific identification of wages | 2025 | Not implemented (method choice); needs dated payroll originals like the existing OH/VA method. |
| Ohio W-2 wages with cents | 2025 | Ohio IT 1040 lane: `src/engine/state/oh-it-nrc.ts:111-112` "source categories do not reconcile federal AGI". |
| Ohio SD with other income (interest, reviewer B2) | 2025 | SD source method is W-2 only (`oh-sd-100-sources.ts` other-income guard); federal fixture path also asks for Form 6251 recipient facts. |
| Ohio 2026 non-taxing district, moves, traditional with withholding/refund | 2026 | 2026 SD 100 is a draft; the 2026 source reader admits only one full-year taxing district (`oh-2026-school-source.ts:114-118`); the traditional draft computes the levy only. Not implemented in this lane. |
| PA local mid-month moves, low-income exemption claims, out-of-state or Act 172 credits, net profits, spouse returns, late returns | 2025, 2026 | Each rejects explicitly; needs the collector's allocation method or the exemption/credit worksheets. |
| PA local review PDF for 2026 | 2026 | 2026 collector forms unpublished; `assertPdfExportAllowed` rejects 2026. |
| PA local in the guided interview | 2025, 2026 | No guided section exists for `paLocalEITSources`; only the persisted input shape. |
| Lancaster City (361001) | 2025 | The January and July 2025 DCED exports disagree (0.6 vs 1.1); excluded from the register. |
