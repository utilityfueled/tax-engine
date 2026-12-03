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

- LTEA (Act 511 of 1965), https://www.legis.state.pa.us/WU01/LI/LI/US/HTM/1965/0/0511..HTM: section 501 "net profits" and "earned income" ("Offsets for business losses" excluded), 301.1(b) low-income exemption "per annum", 502(b) partial domicile ("more than half the calendar month"; the day of change counts in the new domicile), 502(c)(2)(i) quarterly estimates.
- CLGS-32-1 page 4: "The calculations reported in the first column MUST pertain to the name printed in the column ... Combining income is NOT permitted." Lines 5 and 6: "A taxpayer may NOT offset a business loss against wages".

Verified environment (the "Verified in" column names which applies to each row): macOS worktree `tax-engine-claude-lanes/local`, Node 26.13.1 (`tax-engine-claude-state/.local/toolchain`), Vitest, the pypdf venv in `tax-engine-claude-state/.local/pdf-test-venv`, and Playwright (chromium, `next start` on the production build) for the PA local journey and the Ohio school-district journeys.

## Taxpayers

| Fictional taxpayer | Year | Jurisdiction and residency | Forms produced | Printed or calculated amounts | Verified in | Commit | Remaining filing dependency |
|---|---|---|---|---|---|---|---|
| Riley Township, Cheltenham (460301, 1.5%) resident, Abington work site, Box 16 60,000, Box 19 950 | 2025 | PA local, full year | Engine Act 32 return; review PDF page (CLGS-32-1 line layout) | L1 60000; L9 900; L10 950; L13 950; L14 refund 50 | Unit; review PDF text read back (pypdf) | 5e74e48d | File the collector's own form (Berkheimer, Montgomery TCD); no submission path |
| Same | 2026 | PA local, full year | Engine only (review PDF rejects 2026) | L9 900 (January 2026 register) | Unit | 5e74e48d | 2026 collector forms unpublished; July 2026 register not yet published (June 15, 2026 report checked, rates unchanged) |
| Lower Merion (0%) resident working in Harrisburg, Box 19 600 | 2025 | PA local | Engine (calculated CLGS-32-1 lines; no PDF) | L9 0; worksheet disallows 600; L10 0; no refund | Unit | 5e74e48d | As above; reclaim of nonresident tax from the work collector is not modeled |
| Abington Jan-Jun then Cheltenham Jul-Dec, Box 19 750 | 2025 | PA local, part year | Engine; two review pages | Abington L1 30000, L9 300, L10 375, refund 75; Cheltenham L1 30000, L9 450, L10 375, due 75 | Unit; review PDF text read back (pypdf) | 5e74e48d | Collector format for movers (see reviewer A2) |
| Cheltenham resident working in Philadelphia, wage tax 2,061 | 2025 | PA local plus Philadelphia wage tax | Engine; review page | L9 900; L12 900; L14 0 | Unit; review PDF text read back (pypdf) | 5e74e48d | As above |
| Cheltenham resident, Philadelphia job 30,000 / 1,122 plus Cheltenham job 30,000 (finding D2) | 2025 | PA local plus Philadelphia wage tax | Engine | L9 900; L12 450 (30,000 x 1.5%, same items); L16 450 (was L12 900, due 0) | Unit | 1dc8370a | As above |
| Harrisburg (2%) resident, two employers, Box 16 60,000, Box 18 40,000 + 19,500, LST row | 2025 | PA local | Engine (calculated CLGS-32-1 lines; no PDF) | L1 60000; L9 1200; L10 1190; L16 10 | Unit | 5e74e48d | As above |
| Upper Darby (1% from 2026-01-01) resident, Box 19 600 | 2026 | PA local, provisional | Engine (calculated lines; 2026 PDF refused) | L9 600; L10 600; L16 0 | Unit | 5e74e48d | 2026 forms |
| PA ordinary fixture re-pointed to Cheltenham (PA-40 plus Act 32 in one packet) | 2025 | PA resident and PA local | PA-40 review packet plus local review page via `fillReturn` | PA-40 compensation 50000, PA withholding 1539; local L9 750, L10 500, L19 250 | Unit; review PDF text read back (pypdf) | 5e74e48d | As above |
| Reviewer A1 Norristown (461002, 2.1%), Upper Merion work site | 2025, 2026 | PA local | Engine (calculated CLGS-32-1 lines; no PDF) | L1 64383; L9 1352; L10 1352; L14 0; L16 0 | Unit | 71315a51 | As above |
| Reviewer A2 Cheltenham then Abington, Box 19 759.50 | 2025 | PA local, part year | Engine (calculated CLGS-32-1 lines; no PDF) | Cheltenham L9 441, L10 380, due 61; Abington L9 294, L10 380, refund 86 | Unit | 71315a51 | Berkheimer single-F-1 versus per-municipality format |
| Reviewer A3 Upper Moreland (1%) Philadelphia worker, Box 20 "PHILA" | 2025, 2026 | PA local | Engine (calculated CLGS-32-1 lines; no PDF) | L9 768; L12 768; L14 0 | Unit | 71315a51 | As above |
| Reviewer A4 Whitemarsh (1.25%), Allentown (NR 1.28%) plus Box 16 ≠ Box 18 | 2025, 2026 | PA local | Engine (calculated CLGS-32-1 lines; no PDF) | L1 69890; L9 874; L10 799 (8.59 disallowed); L16 75 | Unit | 71315a51 | As above |
| Avery School, Talawanda CSD 0909 (traditional 1%), Box 19 800 | 2025 | OH full year | SD 100 review pages 1-3, SD withholding schedule | L5 77850; L22/23 77850; L6 779; L11 800; L21 refund 21 | Unit; review PDF text read back (pypdf); guided save/reopen (unit) | 810ddaae | Ohio filing gates; IT 1040 header school number |
| Same, Crestline EVSD 1704 (earned 0.25%), Box 19 250 | 2025 | OH full year | SD 100 review, SD WH | L7 200; L11 250; refund 50 | Unit; review PDF text read back (pypdf); guided save/reopen (unit) | 810ddaae | Same |
| Same, Wooster CSD 8510 (non-taxing), Hillsdale 0302 withholding 1100 | 2025 | OH full year | SD 100 review (no page-3 column), SD WH with 0302 | L6-L10 0; L11 1100; refund 1100 | Unit; review PDF text read back (pypdf); guided save/reopen (unit); guided review page (jsdom) | 810ddaae | Same |
| Same, Hillsdale 0302 Jan 1-Jul 31 then Wooster 8510 (proration) | 2025 | OH full year, in-Ohio move | SD 100 review with two residency rows | 0302 212 days .5808; L29/33 46464; L7 581; L11 1000; refund 419 | Unit; review PDF text read back (pypdf); guided save/reopen (unit) | 1807a072 | Ohio filing gates (dated pay records are now offered as specific identification, 685aea6b) |
| Same, Wooster 8510 Jan 1-Mar 31 then Talawanda 0909 | 2025 | OH full year, in-Ohio move | SD 100 review | 0909 275 days .7534; L22 58652; L6 587; L11 600; refund 13 | Unit; review PDF text read back (pypdf); guided save/reopen (unit) | 1807a072 | Same |
| Reviewer B1 Wyoming CSD 3122 (traditional 1.25%), Box 19 822.18 | 2025 | OH full year | Engine (calculated SD 100 lines; no PDF in this row's test) | L5 66300; L6 829; L11 822; L16 7 | Unit | 71315a51 | Ohio filing gates (cents wages now admitted; IT 1040 line 3 and SD 100 line 1 print 68450, d93fa436) |
| Reviewer B3 Worthington 2516 (non-taxing), Big Walnut 2101 withholding 445.67 | 2025 | OH full year | Engine (calculated SD 100 lines; no PDF in this row's test) | L5 59680; L11 446; refund 446 | Unit | 71315a51 | Same |
| Reviewer B4a Wyoming 3122 then Cincinnati 3101, proration alternative | 2025 | OH full year, in-Ohio move | Engine (calculated SD 100 lines; no PDF in this row's test) | Factor .5808; L22 37951; L6 474; L11 466; L16 8 | Unit | 685aea6b | None in this lane (proration only when pay records are unavailable) |
| Reviewer B4a with dated pay records (specific identification) | 2025 | OH full year, in-Ohio move | Engine; SD 100 review PDF | L1 67493; L3 67493; L4 2150; L5 65343; L6 477; L7 0; L10 477; L11 466; L16 11; 3122 detail .5808 / 38122 / 477 | Unit; review PDF text read back (pypdf); guided save/reopen and review page (jsdom); new move controls (jsdom) | 685aea6b | Ohio filing gates |
| Reviewer B4b Athens 0502 then Yellow Springs 2907, pay records | 2025 | OH full year, move between two taxing districts | Engine; SD 100 review PDF | L1 74498; L4 2150; L5 72348; L6 482; L7 497; L10 979; L11 977; L16 2 | Unit; review PDF text read back (pypdf) | 685aea6b | Ohio filing gates |
| Reviewer B4b, proration (no pay records) | 2025 | Same | Engine (calculated SD 100 lines) | Factors .6657 / .3342 (truncated); bases 49593 / 24179; L6 484; L7 496; L10 980; L11 977; L16 3 | Unit | 685aea6b | The rounding rule for the factor is inferred from the Department's own calculator and form scripts (see Uncertainties) |
| Hillsdale 0302 Jan-Jul then Talawanda 0909, proration | 2025 | OH full year, earned then traditional | Engine; SD 100 review PDF | 0302 earned 46464 / 581; 0909 .4191 / 32627 / 326; L6 326; L7 581; L10 907; L11 1000; refund 93 | Unit; review PDF text read back (pypdf) | 685aea6b | Ohio filing gates |
| Talawanda 0909 with bank interest (1099-INT) | 2025 | OH full year, traditional | Engine; SD 100 review PDF | L1 81284; L4 1900; L5 79384; L6 794; L11 800; refund 6 | Unit; review PDF text read back (pypdf); guided save/reopen and review page (jsdom); interest control (jsdom) | 685aea6b | Same |
| Reviewer B2 Amanda-Clearcreek 2301 with 1099-INT | 2025 | OH full year, earned | Engine; SD 100 review PDF | L1 53594; L4 2150; L5 51444; earned base 52310; L7 1046; L11 1046; 0 due | Unit; review PDF text read back (pypdf) | 685aea6b | Same |
| Retiree in Talawanda 0909, 1099-R code 7 | 2025 | OH full year, traditional | Engine; SD 100 review PDF (no withholding schedule) | L1 42130; L4 2150; L5 39980; L6 400; L16 400 | Unit; review PDF text read back (pypdf); guided save/reopen and review page (jsdom); pension control (jsdom) | 685aea6b | Same |
| Retiree in Crestline 1704, 1099-R code 7 | 2025 | OH full year, earned | Engine (calculated SD 100 lines) | Earned base 0; L7 0 | Unit | 685aea6b | Same |
| Lancaster City (361001, 1.6%) resident | 2025, 2026 | PA local | Engine (register lookup) | Rate 1.6% from LCTCB; collector Lancaster County Tax Collection Bureau | Unit | f0bf5a8f | Collector forms |
| Cheltenham full-year resident entered in the guided interview, Box 19 475 | 2025 | PA local (guided section) | Guided preview, review page, review packet page via `fillReturn` | L1 30000; L9 450; L10 475; L14 refund 25 | Unit; jsdom; Playwright on the local production build (1280 and 390 px) | d554c892 | Collector forms (estimated payments and prior credits now collected, 79a80de1) |
| Talawanda 0909 full-year, Box 19 820.40 | 2026 | OH, provisional DRAFT SD 100 | Engine only | L4 80000; L5 2150; L6 77850; L26-L29 779; L12 820; L20/L22 refund 41 (Box 19 700: L17/L19 79 due) | Unit | ab2a2152 | Final 2026 SD 100; filing gates |
| Wooster 8510 (non-taxing) full-year, Box 19 625.25 withheld for Hillsdale 0302 | 2026 | OH, provisional DRAFT SD 100 | Engine only | L7-L11 0; L12 625; L22 refund 625 | Unit | ab2a2152 | Same |
| Cheltenham resident with a Cheltenham sole proprietorship, Schedule C net 10,000 | 2025 | PA local, net profits | Engine (calculated CLGS-32-1 lines; no PDF) | L4 60000; L5 10000; L7 10000; L8 70000; L9 1050; L10 950; L16 100 (150 of estimates: refund 50) | Unit | adbc513f | Collector forms |
| Same with a 3,000 Schedule C loss | 2025 | PA local | Engine (calculated CLGS-32-1 lines; no PDF) | L5 0; L6 3000; L7 0; L8 60000; L9 900; refund 50 (loss does not offset wages) | Unit | adbc513f | Same |
| Abington to Cheltenham, move June 15 or June 16 | 2025 | PA local, part year (LTEA 502(b)) | Engine (calculated CLGS-32-1 lines; no PDF) | Abington 5 months: L1 25000, L9 250, L10 313, refund 63; Cheltenham 7: L1 35000, L9 525, L10 438, due 87 | Unit | f66751f0 | Same |
| Same, move June 17 | 2025 | PA local, part year | Engine (calculated CLGS-32-1 lines; no PDF) | 6 and 6 months, as a July 1 move | Unit | f66751f0 | Same |
| Cheltenham married couple: taxpayer Box 16 60,000 / Box 19 950, spouse Box 16 40,000 / Box 19 500 | 2025 | PA local, two columns on one return | Engine; review page with both columns | Taxpayer L9 900, L10 950, refund 50; spouse L9 600, L10 500, due 100 (no offset). A 100 spouse estimate: spouse L11 100, 0 due | Unit; review PDF text read back (pypdf) | 5dfad1b5 | Same |
| Cheltenham guided resident with a 50 estimated payment | 2025 | PA local (guided section) | Guided preview, review page, browser journey | L9 450; L10 475; L11 50; L13 525; refund 75 (unit test: 100 estimate plus 25 prior credit, L11 125, refund 150) | Unit; jsdom; Playwright on the local production build (1280 and 390 px) | 79a80de1, 7a275c85 | Same |
| Adversarial F6: Abington 11 months then Cheltenham, annual earned 20,000 | 2025 | PA local, part year | Engine (calculated CLGS-32-1 lines; no PDF) | Abington L1 18333, L9 183, L10 183; Cheltenham L1 1667, L9 25, L10 17, due 8 (low-income test on annual income) | Unit | caae2e0a | Same |
| Adversarial F7: Cheltenham then Abington (same collector), Box 16 58,800.36, Box 19 759.50 | 2025 | PA local, part year | Engine (calculated CLGS-32-1 lines; no PDF) | Cheltenham L9 441, L10 380, due 61; Abington L9 294, L10 380, refund 86 (one return per municipality) | Unit | caae2e0a | Same |
| Adversarial F8: Box 20 printed as "CHELTENHAM TOWNSHIP", "CHELTENHAM TWP.", LST rows "EMST", "LOCAL SVC TAX" | 2025 | PA local | Engine (calculated CLGS-32-1 lines; no PDF) | L9 900; L10 950; refund 50 | Unit | caae2e0a | Same |
| Avery and Jordan School, married filing jointly, Talawanda 0909, W-2s 50,000 / 30,000 | 2025 | OH full year, joint | Engine; SD 100 review (box 2, spouse name, both residency boxes, P/S withholding rows) | L1 80000; L4 4300; L5 75700; L6 757; L11 800; refund 43 | Unit; review PDF text read back (pypdf); guided save/reopen and review page (jsdom); spouse control (jsdom) | 116a1ce0 | Same as other Ohio cohorts |
| Same couple, Crestline 1704 (earned 0.25%), withholding 150 / 100 | 2025 | OH full year, joint | Engine (calculated SD 100 lines) | Earned base 80000; L7 200; L11 250; refund 50 | Unit | 116a1ce0 | Same |
| Adversarial F2 variant A: Talawanda resident with a second employer | 2025 | OH full year | Engine; SD 100 review with both W-2s in the withholding schedule | MAGI 83000; L4 1900; L5 81100; L6 811; L11 800; due 11 | Unit; review PDF text read back (pypdf) | c13c1c75 | Same |
| Adversarial F2 variant B: Crestline resident, W-2 with no school row | 2025 | OH full year | Engine; SD 100 review PDF | L7 200; L11 0; due 200 | Unit; review PDF text read back (pypdf) | c13c1c75 | Same |
| County box: Talawanda with confirmed Butler county; Wyoming (one-county Hamilton) | 2025 | OH | SD 100 review | COUNTY prints BUTL / HAMI; a multi-county district without the fact stays blank | Unit; review PDF text read back (pypdf); county control (jsdom) | c13c1c75, 745fa091 | Ohio filing gates (guided county question added in 745fa091) |

Changed behavior (round three):

- PA local admits one sole proprietorship operated only in the resident municipality (lines 5-7 from PA Schedule C line 39; a loss is line 6 and never offsets wages). Home office, standard mileage, depreciation-family expenses, other owners, other municipalities and part-year net profits hold with the collector to contact.
- PA local admits mid-month moves by LTEA 502(b) (more than half the month; ties and the move day go to the new municipality). Two moves in one month, or a residence with no assigned month, hold.
- PA local admits a married couple on one return with separate taxpayer and spouse columns; nothing is combined or offset. A spouse business, a spouse without W-2s or a spouse identity that differs holds.
- The guided PA section collects quarterly estimated payments and prior-year credits per municipality. The "any payments" question has no default: unanswered holds ("unknown is not none") and a blank amount holds (never zero). A draft saved before the question is treated as none only if it had confirmed no payments.
- PA local: a W-2 without a PA Box 15-16 row now holds (F3); the low-income exemption test uses annual earned income (F6); printed Box 20 spellings TOWNSHIP/TWP./BOROUGH and LST spellings EMST/LOCAL SVC are accepted (F8); the workspace review packet now includes the PA local pages (F1).
- Ohio SD 100: married filing jointly for one full-year district (one return, two exemptions, both residency boxes). The official SD 100 review prints or holds with a reason; it never silently drops (F2). Multiple W-2s are printed in the withholding schedule. COUNTY prints from the part-year header, a confirmed county fact or a one-county district (F4). A municipal row whose declared code is the printed city name is accepted (F5); Box 20 "SD0909" is read as 0909 (F8).
- SD 100 line 1 equals the IT 1040 line 3 amount, whole dollars (booklet p.5 "Round all figures to the nearest dollar"); `tests/engine/forms/form-1099-da-market-discount.test.ts` now expects the line 3 difference 200 (85,200 − 85,000) instead of 200.02 (7a275c85).

Changed behavior (round two):

- Ohio residency factors are now truncated to four places (days/365), matching the 2025 SD 100 field script, the Department's SD calculator and the 2024 booklet 0.5846 example. This changed Wooster factors to .4191 and .2465.
- In-Ohio moves admit specific identification from dated pay records (each check is assigned to the period containing its pay date; checks per W-2 must equal Box 1). Proration is kept as the alternative when pay records are unavailable.
- Moves between two taxing districts are admitted; the balance payment uses the first traditional district (traditional schedule prints first).
- Ohio 1099-INT ordinary interest and 1099-R code 7 pensions are admitted for full-year residents: included in the traditional base, excluded from the earned-income base.
- Ohio W-2 wages with cents are admitted; SD 100 line 1 and the Ohio checks compare at the dollar.
- PA local and Ohio SD returns hold when a current Schedule C, Schedule F, 1099-NEC, 1099-K, Schedule K-1 or business crypto activity contradicts the confirmed W-2-only scope (PR #14 finding); PA also holds Form 4137, Form 8919 and 1099-MISC against the confirmed no-other-earned-income fact.

Changed behavior (round one): full-year Ohio school withholding with cents is now rounded half-up per W-2 row (booklet p.5) instead of rejected. Two earlier rejection cases were turned into positive tests: `oh-sd-100-sources.test.ts` (1100.49 → line 11 1100) and `oh-sd-100-independent.test.ts` (1100.50 → line 11 1101). The part-year specific-payroll method still requires whole dollars.

Save and reopen: each Ohio cohort above (plus existing Hillsdale) round-trips through the saved guided-interview state (`tests/apps/web/oh-sd-100-district-register-saved-round-trip.test.ts`), and the reopened guided preview shows the district, base type, tax, withholding and refund. The PA Act 32 return now has a guided-interview section (d554c892): register-only municipality choice, residency dates, Boxes 18-20 per printed W-2 row (blank is unknown, never zero, and must equal the W-2 in Wages), confirmation, preview per municipality, review page and save/reopen through `parseGuidedFlowState`. A held local return shows its message without hiding the PA-40 preview. Covered by `tests/apps/web/guided-pa-local-eit.test.ts`, `tests/apps/web/guided-pa-local-eit-payments.test.ts`, the DOM test `tests/apps/web/guided-pa-local-eit-panel.test.tsx`, and the Playwright journey `apps/web/tests/pa-local-eit-native.spec.ts` (1280 px and 390 px; keyboard confirmation; unknown payment answer and blank amount hold; reopen; review page). The Ohio browser journeys `oh-school-district-native`, `-native-geometry`, `-part-year-native`, `-remaining-balance` and `oh-2026-school-native` pass on the merged build (14 of 14 with the PA journey).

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

## Verification (final, at 399c17f4 plus this handoff, after merging 9dde64c5)

- `npx vitest run` on all `tests/engine/state/oh-*` and `pa-*`, `tests/pdf/oh-*` and `pa-*`, `tests/apps/web/oh-*`, `*school*`, `*pa-local*`, `guided-pa-local*`, `tests/guided-interview/oh-*`, the 1099-DA test and the 35 SD 100 consumers outside those folders: 374 files, 7559 passed, 0 failed (`--testTimeout=60000`; load average about 40-50).
- Each of the lane's 34 test files run alone with the default 5-second timeout: 34 files, 538 tests passed; no test took more than 3 seconds, so none needed splitting.
- `npx tsc --noEmit -p .`, `pnpm typecheck:web`, scoped eslint, `pnpm spec:validate:pa`, `pnpm spec:validate:oh`, `pnpm spec:inventory` then `pnpm spec:inventory:check`: all exit 0.
- `pnpm build:web` exit 0 at 745fa091; Playwright (chromium, `next start` on port 3197, `PLAYWRIGHT_DISABLE_WEBSERVER=true`): `pa-local-eit-native`, `oh-school-district-native`, `-native-geometry`, `-part-year-native`, `-remaining-balance`, `oh-2026-school-native`: 14 passed.

## Shared-file edits (round three)

| File | Commit | Change |
|---|---|---|
| `apps/web/src/lib/workspace-filled-return.ts` | caae2e0a | Prepares the PA local review for the workspace packet (F1) |
| `src/engine/state/oh-sd-100.ts` | b99b180e | Line 1 audit formula text only for whole-dollar AGI (keeps old digests) |
| `src/engine/state/oh-sd-100-sources.ts` | ade6448c, c13c1c75, 116a1ce0 | Accepts the rounded IT 1040 AGI; municipal city-name rows; married filing jointly |
| `src/models/ohio-school-district.ts` | c13c1c75, 116a1ce0 | Optional `residence.county`; optional `spouse` |
| `src/pdf/mappings/2025/fill-oh-school-district-official-review.ts` | c13c1c75, 116a1ce0 | Print-or-hold, multiple W-2s, county; joint filing status, spouse name and S rows |
| `tests/engine/state/oh-school-district-part-year-official-review.test.ts`, `tests/engine/state/oh-school-district-part-year-sources.test.ts` and their spec YAMLs (Codex) | c13c1c75 | Expect the hold message instead of an empty page list |
| `tests/engine/forms/form-1099-da-market-discount.test.ts` (Codex) | 7a275c85 | SD 100 line 3 difference 200 instead of 200.02 (booklet p.5) |
| `apps/web/tests/oh-school-district-native-geometry.spec.ts` | 7a275c85 | Blank-draft error list no longer names `w2Sources` (no-W-2 retiree cohort) |
| `apps/web/src/components/guided-interview/ohio-school-district-details.tsx`, `apps/web/src/lib/guided-ohio-school-district-facts.ts` | 745fa091 | Controls for interest and pension confirmations, earlier Ohio home with pay records, county and joint spouse |
| `tests/fixtures/guided-oh-sd-100-district-register.ts` | 745fa091 | Builds guided 1099-INT, 1099-R, no-W-2 and joint cohorts |

## Adversarial review triage

| Item | Reproduced | Fixed SHA or evidence |
|---|---|---|
| F1 web filled-return export failed for every saved return with PA local sources | Yes (owner-identity throw) | caae2e0a (`workspace-filled-return.ts` prepares the PA local review from the resolved input; `tests/apps/web/pa-local-eit-workspace-export.test.ts`) |
| F2 Ohio official SD 100 review and withholding schedule silently dropped | Yes | c13c1c75: prints or holds with a reason for every admitted cohort (`tests/pdf/oh-sd-100-adversarial.test.ts`, 16 cohorts) |
| F3 W-2 without a PA Box 15-16 row dropped from line 1 | Yes | caae2e0a: holds |
| F4 Ohio COUNTY box blank | Yes | c13c1c75: prints from the part-year header, a confirmed county fact or a one-county district; a multi-county district without the fact stays blank |
| F5 Ohio municipal row printed as a city name rejected | Yes | c13c1c75 |
| F6 PA low-income exemption tested on the prorated part-year share | Yes | caae2e0a: annual earned income (LTEA 301.1(b) "per annum") |
| F7 same-collector move should be one return | Reviewer numbers reproduce | Not changed. LTEA 502(b) apportions per political subdivision; Keystone: "File one local earned income tax return for each municipality"; the Berkheimer e-file instructions state no part-year rule. Pinned by `pa-local-eit-adversarial.test.ts` (due 61 / refund 86). |
| F8 printed spellings (PA TOWNSHIP, EMST, LOCAL SVC; Ohio "SD0909") | Yes | caae2e0a (PA), c13c1c75 (Ohio); a postal place name such as ELKINS PARK still holds |
| Inspector: PA local review dropped W-2 worksheet rows after about the 12th (drawn under the footer and off the page) | Yes (30 employers: one page, rows 13-30 at negative y) | 958280a1: continuation pages with a "continued" heading and the footer; rows stay above a 40-point margin; printed allowed amounts sum to line 10 for 30 W-2s, 12 W-2s and a married 14 + 10 case (`tests/pdf/pa-local-eit-review-overflow.test.ts`). Ohio SD 100 review fills fixed form fields: five schedule rows print, six and thirty hold (`tests/pdf/oh-sd-100-withholding-rows.test.ts`) |
| D2 Philadelphia credit limited only by line 9 | Yes (L12 900, due 0) | 1dc8370a: line 12 = least of Philadelphia tax paid, Philadelphia Box 18 wages x resident rate (CLGS-32-1 line 12 rule 3) and line 9, prorated by months and per spouse column; part-year credits admitted; holds by W-2 for Philadelphia plus Act 32 withholding on one W-2, Box 18 above Box 16, tax without Box 18 wages (`tests/engine/state/pa-local-eit-philadelphia-same-items.test.ts`). Out-of-state credit not admitted |
| D1 guided money compared with Number() | Already fixed in the base (9d3bed97) | 1dc8370a adds Box 19 90071992547409.93 versus .94; no other Number()/parseFloat on money in lane files (only tax years and dates) |
| P-1 long names ran past the page edge | Yes (spouse line) | 1dc8370a: wrap to the 36-point margin, right-aligned amounts; register names already fit |
| Ohio county blank for a multi-county district | Note requested | 1dc8370a: guided school page note (Talawanda 0909, Butler and Preble) |

## Blocked cases

Each case holds with an explicit message and a test; the last column names who must publish or decide something, or which lane owns the code.

| Case | Year | Exact dependency (issuer or owner) |
|---|---|---|
| Ohio residency-factor precision (truncate or round days/365 to four places) | 2025 | Inferred, not stated in writing. Truncation is implemented from three sources: (1) the pinned 2025 SD 100 bundle (`forms/blank/2025/oh-sd100-bundle.pdf`, SHA-256 `4b065c66…`), whose residency-factor field script truncates days/365 to four places; (2) the Ohio Department of Taxation's online school district residency calculator, checked in round two; (3) the 2024 IT 1040/SD 100 booklet example factor 0.5846, which truncation reproduces. Issuer: Ohio Department of Taxation (a written instruction would settle it). Reviewer B4a printed .4192 (rounded); the product prints .4191. |
| Ohio IT 1040 internal cents AGI without residency sources | 2025 | Ohio IT 1040 lane: `src/engine/state/oh-input-adapter.ts` rounds `federalAgi` only inside `if(residency)` (around line 1173), so the 1099-DA fixture keeps 85,200.02 on IT 1040 lines 1 and 3. The printed IT 1040 lines and SD 100 line 1 all read 85200 (`oh-sd-100-it1040-agi-agreement.test.ts`, 399c17f4). Not changed here. |
| Ohio official IT 1040 review pages when the school district is present | 2025 | Ohio IT 1040 lane: `src/pdf/mappings/2025/fill-oh-reference-forms.ts:365` now holds with "the school district packet does not print IT 1040 review pages yet" (no longer silent). The SD 100 pages print. |
| Ohio non-W-2 income other than 1099-INT ordinary interest and 1099-R code 7, or any non-wage income with a move or part-year residence | 2025 | Each needs its separate SD method (booklet SD 100 line instructions); holds with "needs its separate method". Owner: this lane, method not yet written. |
| Ohio married filing jointly with different residence dates, dependents, a spouse 65 or older, a move or part-year calendar, non-W-2 income, or joint estimated/prior/balance payments | 2025 | Booklet p.59: joint filers with different dates of residency go to tax.ohio.gov/schooldistrict (Ohio Department of Taxation guidance not in the booklet). The other cases need their separate joint methods in this lane. |
| Ohio COUNTY for a multi-county district without a confirmed county | 2025 | The taxpayer's county fact (`residence.county`, guided question added in 745fa091); the box stays blank without it. |
| Ohio 2026 earned-income districts with withholding, moves, part-year, seniors, estimates | 2026 | Ohio Department of Taxation: final 2026 SD 100 not published (DRAFT of 05 Nov 2026 only). Codex's earned draft is separate. |
| PA local low-income exemption claims, out-of-state or Act 172 credits | 2025, 2026 | The resident collector's exemption certificate and credit worksheets (Berkheimer, Keystone, LCTCB); the DCED CLGS-32-1 references them but does not give the computation. |
| PA local partnership or S corporation net profits, a business outside the resident municipality, part-year net profits, a spouse business | 2025, 2026 | The collector's nonresident net-profit and allocation method (holds name the collector and TCD to contact). |
| PA local two moves in one calendar month, or a residence with no assigned month | 2025, 2026 | LTEA 502(b) gives no rule for a month split three ways; the collector's allocation method. |
| PA local spouse without W-2 compensation; line 15 "credit to spouse" | 2025, 2026 | CLGS-32-1 line 15 option and a one-earner column are not modeled; this lane. |
| PA local late or amended returns | 2025, 2026 | The collector's penalty and interest schedule; not modeled. |
| PA local return filing | 2025, 2026 | Each collector's own form or e-file portal (Berkheimer, Keystone, LCTCB); the product is review-only (`filingEligible: false`). 2026 collector forms are unpublished and `assertPdfExportAllowed` refuses 2026 PDFs. |
