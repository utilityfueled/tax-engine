# Local-tax lane handoff (PA Act 32 local EIT, Ohio school district income tax)

All taxpayers are fictional. Nothing here enables filing: `exportsEnabled`, readiness, privacy and coverage gates are unchanged. PA local results are `filingEligible: false` review-only, and every 2026 path is provisional or a draft.

Sources (retrieved 2026-12-02):

- PA DCED Official EIT Register, historic CSV exports for "2025 - January" (SHA-256 `be26dbeec35e79faa2862a1193f924f1847a4d93d95ae791e401de01df5eccf9`), "2025 - July" (`db9bcbb0b50b661ab671c47bcc273dc4454f22869af3e47eb8f8978f06ace4e8`) and "2026 - January" (`a72a1a57d418df64f25b87d6f0e0055be14657d76023f6adceba57ce2dd339c2`), from https://apps.dced.pa.gov/munstats-public/ReportInformation2.aspx?report=EitWithCollector_Dyn_Excel_Historic&type=O
- DCED Taxpayer Annual Local Earned Income Tax Return, CLGS-32-1 (04/2024), https://dced.pa.gov/download/gclgs-32-1-2014f-pdf/?wpdmdl=57777 (SHA-256 `92aaa92cf0b0df342b67d86c2fe5ed44e48d72f96c66851615e7be58b12f346f`).
- Keystone Collections Group, Individual Tax Return Instructions and Professional Tax Preparers Guide (part-year rule: "File one local earned income tax return for each municipality ... Base calculations on full months").
- Ohio 2025 IT 1040/SD 100 booklet (rev 01/26, SHA-256 `931b21e7484ba96e561cf2346d8a7d2a8005bd990724b5903c9a90acede5f50e`), https://dam.assets.ohio.gov/image/upload/v1767095693/tax.ohio.gov/forms/ohio_individual/individual/2025/it1040-booklet.pdf
- Ohio 2025 taxing school districts by number (Rev. 10/2025, SHA-256 `9977e1cb298c50d0cd4477e5c024d57c55b8bdbd03464a1e2a2c2a6b16e8158c`).
- 2025 SD 100 bundle, pinned blank `forms/blank/2025/oh-sd100-bundle.pdf` (SHA-256 `4b065c66f85d9f732e52bc45c78f5ba2d9439c10a9ee1da5dbb95a35bea38a5e`). Its residency-factor field script truncates days/365 to four places.

- PA DCED Official EIT Register, current official report of June 15, 2026 (SHA-256 `b9ca4a95980ccaecff65dd5b5c77d1b473802ed1b18ad8a81a383b844a17d7f1`); a July 2026 export is not yet on the historic page. Rates for the register rows are unchanged from January 2026.
- Lancaster County Tax Collection Bureau 2025 rate table: Lancaster City 1.1% municipal + 0.5% Lancaster SD = 1.6% from 01/01/2025.
- Ohio DRAFT 2026 SD 100 bundle, https://dam.assets.ohio.gov/image/upload/tax.ohio.gov/forms/DRAFTS/2026/sd100bundle-draft.pdf (SHA-256 `52e08566b85c964497caf46f74b25176c4447c7a7dd25a48cdeb93d8938e2f98`, Last-Modified 05 Nov 2026), and the 2026 rate list Rev. 3/26 (SHA-256 `3b13e9c6fd9ee63392401035322082b89ce9764a777c9637a0ef15a50a3d80e2`), still the latest on 2026-12-02.

Verified environment: macOS worktree `tax-engine-claude-lanes/local`, Node 26.13.1 (`tax-engine-claude-state/.local/toolchain`), Vitest, and the pypdf venv in `tax-engine-claude-state/.local/pdf-test-venv`. Browser journeys are not covered.

## Taxpayers

| Fictional taxpayer | Year | Jurisdiction and residency | Forms produced | Printed or calculated amounts | Commit | Remaining filing dependency |
|---|---|---|---|---|---|---|
| Riley Township, Cheltenham (460301, 1.5%) resident, Abington work site, Box 16 60,000, Box 19 950 | 2025 | PA local, full year | Engine Act 32 return; review PDF page (CLGS-32-1 line layout) | L1 60000; L9 900; L10 950; L13 950; L14 refund 50 | 5e74e48d | File the collector's own form (Berkheimer, Montgomery TCD); no submission path |
| Same | 2026 | PA local, full year | Engine only (review PDF rejects 2026) | L9 900 (January 2026 register) | 5e74e48d | 2026 collector forms unpublished; July 2026 register not yet published (June 15, 2026 report checked, rates unchanged) |
| Lower Merion (0%) resident working in Harrisburg, Box 19 600 | 2025 | PA local | Engine | L9 0; worksheet disallows 600; L10 0; no refund | 5e74e48d | As above; reclaim of nonresident tax from the work collector is not modeled |
| Abington Jan-Jun then Cheltenham Jul-Dec, Box 19 750 | 2025 | PA local, part year | Engine; two review pages | Abington L1 30000, L9 300, L10 375, refund 75; Cheltenham L1 30000, L9 450, L10 375, due 75 | 5e74e48d | Collector format for movers (see reviewer A2) |
| Cheltenham resident working in Philadelphia, wage tax 2,061 | 2025 | PA local plus Philadelphia wage tax | Engine; review page | L9 900; L12 900; L14 0 | 5e74e48d | As above |
| Harrisburg (2%) resident, two employers, Box 16 60,000, Box 18 40,000 + 19,500, LST row | 2025 | PA local | Engine | L1 60000; L9 1200; L10 1190; L16 10 | 5e74e48d | As above |
| Upper Darby (1% from 2026-01-01) resident, Box 19 600 | 2026 | PA local, provisional | Engine | L9 600; L10 600; L16 0 | 5e74e48d | 2026 forms |
| PA ordinary fixture re-pointed to Cheltenham (PA-40 plus Act 32 in one packet) | 2025 | PA resident and PA local | PA-40 review packet plus local review page via `fillReturn` | PA-40 compensation 50000, PA withholding 1539; local L9 750, L10 500, L19 250 | 5e74e48d | As above |
| Reviewer A1 Norristown (461002, 2.1%), Upper Merion work site | 2025, 2026 | PA local | Engine | L1 64383; L9 1352; L10 1352; L14 0; L16 0 | 71315a51 | As above |
| Reviewer A2 Cheltenham then Abington, Box 19 759.50 | 2025 | PA local, part year | Engine | Cheltenham L9 441, L10 380, due 61; Abington L9 294, L10 380, refund 86 | 71315a51 | Berkheimer single-F-1 versus per-municipality format |
| Reviewer A3 Upper Moreland (1%) Philadelphia worker, Box 20 "PHILA" | 2025, 2026 | PA local | Engine | L9 768; L12 768; L14 0 | 71315a51 | As above |
| Reviewer A4 Whitemarsh (1.25%), Allentown (NR 1.28%) plus Box 16 ≠ Box 18 | 2025, 2026 | PA local | Engine | L1 69890; L9 874; L10 799 (8.59 disallowed); L16 75 | 71315a51 | As above |
| Avery School, Talawanda CSD 0909 (traditional 1%), Box 19 800 | 2025 | OH full year | SD 100 review pages 1-3, SD withholding schedule | L5 77850; L22/23 77850; L6 779; L11 800; L21 refund 21 | 810ddaae | Ohio filing gates; IT 1040 header school number |
| Same, Crestline EVSD 1704 (earned 0.25%), Box 19 250 | 2025 | OH full year | SD 100 review, SD WH | L7 200; L11 250; refund 50 | 810ddaae | Same |
| Same, Wooster CSD 8510 (non-taxing), Hillsdale 0302 withholding 1100 | 2025 | OH full year | SD 100 review (no page-3 column), SD WH with 0302 | L6-L10 0; L11 1100; refund 1100 | 810ddaae | Same |
| Same, Hillsdale 0302 Jan 1-Jul 31 then Wooster 8510 (proration) | 2025 | OH full year, in-Ohio move | SD 100 review with two residency rows | 0302 212 days .5808; L29/33 46464; L7 581; L11 1000; refund 419 | 1807a072 | Specific identification for in-Ohio moves not offered |
| Same, Wooster 8510 Jan 1-Mar 31 then Talawanda 0909 | 2025 | OH full year, in-Ohio move | SD 100 review | 0909 275 days .7534; L22 58652; L6 587; L11 600; refund 13 | 1807a072 | Same |
| Reviewer B1 Wyoming CSD 3122 (traditional 1.25%), Box 19 822.18 | 2025 | OH full year | Engine | L5 66300; L6 829; L11 822; L16 7 | 71315a51 | W-2 wages with cents are not admitted by the Ohio IT 1040 source path (test uses whole-dollar Box 1) |
| Reviewer B3 Worthington 2516 (non-taxing), Big Walnut 2101 withholding 445.67 | 2025 | OH full year | Engine | L5 59680; L11 446; refund 446 | 71315a51 | Same |
| Reviewer B4a Wyoming 3122 then Cincinnati 3101, proration alternative | 2025 | OH full year, in-Ohio move | Engine | Factor .5808; L22 37951; L6 474; L11 466; L16 8 | 685aea6b | None in this lane (proration only when pay records are unavailable) |
| Reviewer B4a with dated pay records (specific identification) | 2025 | OH full year, in-Ohio move | Engine; SD 100 review PDF | L1 67493; L3 67493; L4 2150; L5 65343; L6 477; L7 0; L10 477; L11 466; L16 11; 3122 detail .5808 / 38122 / 477 | 685aea6b | Ohio filing gates |
| Reviewer B4b Athens 0502 then Yellow Springs 2907, pay records | 2025 | OH full year, move between two taxing districts | Engine; SD 100 review PDF | L1 74498; L4 2150; L5 72348; L6 482; L7 497; L10 979; L11 977; L16 2 | 685aea6b | Ohio filing gates |
| Reviewer B4b, proration (no pay records) | 2025 | Same | Engine | Factors .6657 / .3342 (truncated); bases 49593 / 24179; L6 484; L7 496; L10 980; L11 977; L16 3 | 685aea6b | The rounding rule for the factor is inferred from the Department's own calculator and form scripts (see Uncertainties) |
| Hillsdale 0302 Jan-Jul then Talawanda 0909, proration | 2025 | OH full year, earned then traditional | Engine; SD 100 review PDF | 0302 earned 46464 / 581; 0909 .4191 / 32627 / 326; L6 326; L7 581; L10 907; L11 1000; refund 93 | 685aea6b | Ohio filing gates |
| Talawanda 0909 with bank interest (1099-INT) | 2025 | OH full year, traditional | Engine; SD 100 review PDF | L1 81284; L4 1900; L5 79384; L6 794; L11 800; refund 6 | 685aea6b | Same |
| Reviewer B2 Amanda-Clearcreek 2301 with 1099-INT | 2025 | OH full year, earned | Engine; SD 100 review PDF | L1 53594; L4 2150; L5 51444; earned base 52310; L7 1046; L11 1046; 0 due | 685aea6b | Same |
| Retiree in Talawanda 0909, 1099-R code 7 | 2025 | OH full year, traditional | Engine; SD 100 review PDF (no withholding schedule) | L1 42130; L4 2150; L5 39980; L6 400; L16 400 | 685aea6b | Same |
| Retiree in Crestline 1704, 1099-R code 7 | 2025 | OH full year, earned | Engine | Earned base 0; L7 0 | 685aea6b | Same |
| Lancaster City (361001, 1.6%) resident | 2025, 2026 | PA local | Engine | Rate 1.6% from LCTCB; collector Lancaster County Tax Collection Bureau | f0bf5a8f | Collector forms |
| Cheltenham full-year resident entered in the guided interview, Box 19 475 | 2025 | PA local (guided section) | Guided preview, review page, review packet page via `fillReturn` | L1 30000; L9 450; L10 475; L14 refund 25 | d554c892 | Collector forms; no estimated payments or prior credits in the section |
| Talawanda 0909 full-year, Box 19 820.40 | 2026 | OH, provisional DRAFT SD 100 | Engine only | L4 80000; L5 2150; L6 77850; L26-L29 779; L12 820; L20/L22 refund 41 (Box 19 700: L17/L19 79 due) | ab2a2152 | Final 2026 SD 100; filing gates |
| Wooster 8510 (non-taxing) full-year, Box 19 625.25 withheld for Hillsdale 0302 | 2026 | OH, provisional DRAFT SD 100 | Engine only | L7-L11 0; L12 625; L22 refund 625 | ab2a2152 | Same |

Changed behavior (round two):

- Ohio residency factors are now truncated to four places (days/365), matching the 2025 SD 100 field script, the Department's SD calculator and the 2024 booklet 0.5846 example. This changed Wooster factors to .4191 and .2465.
- In-Ohio moves admit specific identification from dated pay records (each check is assigned to the period containing its pay date; checks per W-2 must equal Box 1). Proration is kept as the alternative when pay records are unavailable.
- Moves between two taxing districts are admitted; the balance payment uses the first traditional district (traditional schedule prints first).
- Ohio 1099-INT ordinary interest and 1099-R code 7 pensions are admitted for full-year residents: included in the traditional base, excluded from the earned-income base.
- Ohio W-2 wages with cents are admitted; SD 100 line 1 and the Ohio checks compare at the dollar.
- PA local and Ohio SD returns hold when a current Schedule C, Schedule F, 1099-NEC, 1099-K, Schedule K-1 or business crypto activity contradicts the confirmed W-2-only scope (PR #14 finding); PA also holds Form 4137, Form 8919 and 1099-MISC against the confirmed no-other-earned-income fact.

Changed behavior (round one): full-year Ohio school withholding with cents is now rounded half-up per W-2 row (booklet p.5) instead of rejected. Two earlier rejection cases were turned into positive tests: `oh-sd-100-sources.test.ts` (1100.49 → line 11 1100) and `oh-sd-100-independent.test.ts` (1100.50 → line 11 1101). The part-year specific-payroll method still requires whole dollars.

Save and reopen: each Ohio cohort above (plus existing Hillsdale) round-trips through the saved guided-interview state (`tests/apps/web/oh-sd-100-district-register-saved-round-trip.test.ts`), and the reopened guided preview shows the district, base type, tax, withholding and refund. The PA Act 32 return now has a guided-interview section (d554c892): register-only municipality choice, residency dates, Boxes 18-20 per printed W-2 row (blank is unknown, never zero, and must equal the W-2 in Wages), confirmation, preview per municipality, review page and save/reopen through `parseGuidedFlowState`. A held local return shows its message without hiding the PA-40 preview. Covered by `tests/apps/web/guided-pa-local-eit.test.ts` and the DOM test `tests/apps/web/guided-pa-local-eit-panel.test.tsx`. No Playwright spec: the web build fails at the merged base (see Blocked cases).

## Independent reviewer comparison (expected.md, Part A and B)

| Reviewer taxpayer | Product admits? | Reviewer result | Product result | Verdict |
|---|---|---|---|---|
| A1 Norristown / Upper Merion | Yes (rows added from the same DCED exports) | L9 1352, L10 1352, 0 due, 2025 and 2026 | Same | Agree |
| A2 Cheltenham → Abington, Box 19 759.50 | Yes | One Berkheimer F-1: L9 735, L10 760, refund 25 | Two returns: due 61 and refund 86 (same totals) | Both prorate by months/12 per CLGS-32-1 p.5. Keystone's instructions say "File one local earned income tax return for each municipality"; the Berkheimer F-1 back page could not be read by either side. Unsettled for Berkheimer; product follows Keystone/DCED. |
| A3 Upper Moreland / Philadelphia | Yes (Box 20 "PHILA" now accepted) | L12 768, no refund | Same | Agree |
| A4 Whitemarsh, Allentown NR 1.28%, Box 16 ≠ Box 18 | Yes (Box 20 may print the resident PSD; now accepted) | L1 69890, L10 799, 75 due | Same, worksheet 8.59 / 358.01 | Agree |
| B1 Wyoming 3122 | Yes, after per-row rounding of cents withholding | L6 829, L11 822, 7 due | Same | Agree |
| B2 Amanda-Clearcreek 2301 with 1099-INT | Yes (685aea6b) | L33 52310, L7 1046 | Same | Agree |
| B3 Worthington 2516 / Big Walnut 2101 | Yes | Refund 446 | Same | Agree |
| B4a Wyoming → Cincinnati | Yes | Specific identification 477 / 11 due; proration alternative 474 / 8 due | With pay records 477 / 11 due; without them 474 / 8 due | Agree. Printed factor for 3101: reviewer .4192 (rounded), product .4191 (truncated, like the Department's calculator and form script). |
| B4b Athens 0502 → Yellow Springs 2907 | Yes | 979 / 2 due | With pay records 979 / 2 due; proration 980 / 3 due | Agree on specific identification. |

## Blocked cases

| Case | Year | Exact dependency |
|---|---|---|
| Ohio residency-factor precision stated in writing | 2025 | No written sentence; truncation is implemented from the Department's calculator, the SD 100 field script and the 2024 booklet example. A written statement from the Ohio Department of Taxation would settle it. |
| Ohio IT 1040 line 3 printed with cents | 2025 | Ohio IT 1040 lane: `line3_ohioAgi` is unrounded (68450.37) for cents wages; the SD 100 now rounds its own line 1. |
| Ohio non-W-2 income other than 1099-INT ordinary interest and 1099-R code 7, or any non-wage income with a move or part-year residence | 2025 | Each needs its separate SD method; rejects with "needs its separate method". |
| Ohio 2026 earned-income districts with withholding, moves, part-year, seniors, estimates | 2026 | DRAFT 2026 SD 100 only covers the full-year traditional and non-taxing drafts here; Codex's earned draft is separate. Final 2026 SD 100 not published. |
| PA local estimated payments and prior-year credits in the guided section | 2025, 2026 | Not collected in the section; the taxpayer must confirm none. The engine accepts them through the persisted input. |
| PA local Playwright browser spec | 2025 | `pnpm build` in `apps/web` fails at the merged base: `src/pdf/pa-schedule-a-paper.ts` imports `node:crypto`/`node:path` into the client bundle through `apps/web/src/lib/saved-pennsylvania-w2-paper-packet.ts` (commit 5d140e40 on claude/2026-state-returns). |
| PA local mid-month moves, low-income exemption claims, out-of-state or Act 172 credits, net profits, spouse returns, late returns | 2025, 2026 | Each rejects explicitly; needs the collector's allocation method or the exemption/credit worksheets. |
| PA local review PDF for 2026 | 2026 | 2026 collector forms unpublished; `assertPdfExportAllowed` rejects 2026. |

