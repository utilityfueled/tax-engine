# Ohio lane handoff

All taxpayers are fictional. Nothing here enables filing: `exportsEnabled`, readiness, privacy and coverage gates are unchanged. Every 2025 page below is a redacted official review page stamped "FOR REVIEW ONLY - NOT FOR FILING". Every 2026 result is an internal draft with `calculationStatus: 'incomplete'` and `filingQualified: false`.

Sources:

- **2025 IT 1040 booklet.** [Booklet](https://dam.assets.ohio.gov/image/upload/v1767095693/tax.ohio.gov/forms/ohio_individual/individual/2025/it1040-booklet.pdf), SHA-256 `931b21e7484ba96e561cf2346d8a7d2a8005bd990724b5903c9a90acede5f50e`.
  - Exemptions are on printed page 17.
  - The rate table is on printed page 18: $342 plus 2.75% over $26,050.
  - Retirement income credit Table 2 is on printed page 44.
  - The IT NRC instructions say to carry line 19 to four digits without rounding.
- **2025 physical templates.** The exact-hash 2025 IT 1040 bundle (`4e6432e2…`) and IT NRC (`7e2f8355…`).
- **2026 law.** R.C. 5747.02(A)(3)(c) as amended by HB 96: $332 plus 2.75% over $26,050. The exemption amounts are unchanged, and no exemption is allowed at MAGI of $500,000 or more.
- **2026 booklet.** A draft exists at `https://dam.assets.ohio.gov/image/upload/tax.ohio.gov/forms/DRAFTS/2026/it1040-booklet-draft.pdf` (HTTP 200 on 2026-12-02). No final 2026 Ohio form is pinned.

Verified environment:

- macOS worktree `tax-engine-claude-lanes/oh`.
- Node 26.13.1 (`tax-engine-claude-state/.local/toolchain`), from commit 9dca6130 on. Earlier commits were verified with Homebrew Node 25.9.0.
- Vitest, and pypdf from `tax-engine-claude-state/.local/pdf-test-venv`.

## Taxpayers

| Fictional taxpayer | Year | State and residency | Forms produced | Printed or calculated amounts | Commit | Remaining filing dependency |
|---|---|---|---|---|---|---|
| Virginia-to-Columbus mover, Jul 1 (one W-2 with VA and OH rows) | 2025 | OH part-year (box 2), VA, district 2503, county FRAN | Review: IT 1040, IT NRC, Schedule of Credits, Schedule of Withholding. Guided interview save and reopen | AGI 61000; exemption 2150; taxable 58850; tax 1244; NRC 07 01 25 to 12 31 25, .4000, 498; after credits 746; withheld 800; refund 54 | 598f85a6 | Filing gates; identified paper path (see blocked) |
| Columbus-to-North Carolina mover, Aug 1 | 2025 | OH part-year, NC, 2503/FRAN | Same four review forms. Guided save and reopen | taxable 60000; tax 1276; .4000; 510; after credits 766; withheld 700; due 66 (expected April 15 payment) | 598f85a6 | Same |
| New York resident with first-quarter Ohio service | 2025 | OH nonresident (box 3), NY, 9999 | Same four review forms. Guided save and reopen | AGI 70200; taxable 68050; tax 1497; .8000; 1198; after credits 299; withheld 350; refund 51 | 598f85a6 | Same |
| Columbus resident with two employers | 2025 | OH full-year, 2503/FRAN | Review IT 1040 and Schedule of Withholding (two Part B rows). Guided save and reopen | AGI 50200; exemption 2150; taxable 48050; tax 947; withheld 1000 (600 + 400); refund 53 | 0ad32a69 | Same |
| Mover with separate VA and Columbus employers | 2025 | OH part-year | Four review forms; Schedule W lists only the Ohio W-2. Guided save and reopen | Same as the one-W-2 mover (1244 / 498 / 746 / 54) | 0ad32a69 | Same |
| New York resident with two employers | 2025 | OH nonresident | Four review forms | tax 1497; 1198; 299; refund 51 | 0ad32a69 | Same |
| Resident with seven W-2s | 2025 | OH full-year | IT 1040 and Schedule W (seven rows) | AGI 35000; exemption 2400; tax 522; withheld 350; due 172 | 0ad32a69 | Same; an eighth W-2 is rejected |
| Resident with bank interest $5,000 / $5,001 | 2025 | OH full-year | IT 1040 and Schedule W | MAGI 40000: exemption 2400, tax 660, due 60. MAGI 40001: exemption 2150, tax 667, due 67 | 9dca6130 | Same |
| VA-to-Columbus mover with $400 interest ($200 while in Ohio) | 2025 | OH part-year | Four review forms; NRC 10a 400, 10b 200. Guided save and reopen | AGI 61400; tax 1255; .4006; 503; after credits 752; refund 48 | 9dca6130, 6a06cbbe | Same |
| New York nonresident with $500 NY interest | 2025 | OH nonresident | Four review forms (NRC Part B not completed, per instructions) | AGI 70700; tax 1511; .8014; 1211; after credits 300; refund 50 | 9dca6130 | Same |
| Retiree aged 67: W-2 $35,000 plus code 7 pension $12,000 ($300 OH withheld) | 2025 | OH full-year | IT 1040, Schedule of Credits, Schedule W (Part B and Part C). Guided save and reopen | AGI 47000; tax 859; retirement credit 200; senior credit 50; after credits 609; withheld 900; refund 291 | 9dca6130, 6a06cbbe | Same |
| Retiree, pension $8,000 / $8,001 | 2025 | OH full-year | Same | 8000: tax 749, credits 130 + 50, refund 331. 8001: tax 749, credits 200 + 50, refund 401 | 9dca6130 | Same |
| Resident, mover and NY nonresident with box 12 D/E/G/AA/BB/W $3,000 | 2025 | All three | Same review forms as the base cases | Unchanged refunds 78 / 54 / 51 | b8e2fc43 | Same |
| VA-to-Ohio mover, Jul 1 2026 (W-2 VA $24,400/$900, OH $36,600/$800) | 2026 | OH part-year | Internal draft only. Guided 2026 employment panel save and reopen | AGI 61000; exemption 2150; tax 1234; .4000; 494; Ohio tax 740; withheld 800; refund 60 | d5cad306 | Final 2026 Ohio forms; no 2026 Ohio PDF in the product |
| Ohio-to-NC mover, Aug 1 2026 | 2026 | OH part-year | Internal draft | taxable 60000; tax 1266; .4000; 506; Ohio tax 760; withheld 700; due 60 paid Apr 15 2027 | d5cad306 | Same |
| New York nonresident, Q1 Ohio service | 2026 | OH nonresident | Internal draft. Guided save and reopen | taxable 68050; tax 1487; .8000; 1190; Ohio tax 297; withheld 350; refund 53 | d5cad306 | Same |
| Resident with two Ohio employers ($30,000 + $20,200) | 2026 | OH full-year | Internal draft | taxable 48050; tax 937; withheld 950; refund 13 | fbc622ff | Same |
| Mover with separate VA and Ohio employers | 2026 | OH part-year | Internal draft | 740 tax; refund 60 | fbc622ff | Same |
| Mover, NY nonresident and resident with box 12 D/E/G/S/AA/BB | 2026 | All three | Internal draft | Unchanged: 740/60, 297/53, 937/13 | b8e2fc43 | Same |

## Blocked cases

| Case | Year | What happens | Exact dependency |
|---|---|---|---|
| Part-year Ohio residence for a minority of the year (182 days or fewer) | 2025 | Header rejects: "an Ohio residence for a minority of the year needs separate review of the IT 1040 school district and county instructions" | Booklet printed page 15 asks for the district and county of the majority-year residence, which is outside Ohio. ODT guidance or a separate method is needed |
| Move to or from PA, IN, KY, MI or WV | 2025, 2026 | Rejected and routed to the reciprocal method | Cross-state lane |
| Married filing jointly (with or without dependents), Social Security, full-year resident Schedule C | 2025 | Engine amounts match the independent reviewer. Only reference summaries print; the header method and official renderer are single-primary only | Spouse header fields, Schedule J dependents, the joint filing credit qualifying-income statement, the Schedule of Adjustments and resident IT BUS pages in the official renderer and the header method |
| Pension for a part-year or nonresident filer | 2025 | Residency source: "actual pensions needs a separately qualified original classification" | Pension allocation method |
| Box 8 tax-exempt interest | 2025 | "Ohio tax-exempt interest requires an actual issuer allocation" | Issuer allocation facts |
| Early (code 1) or IRA distributions | 2025 | Reference summaries only | Early-distribution and IRA classification on the review path |
| Cents on wages or interest | 2025 | Residency source: "actual wages needs a separately qualified original classification". The preparer must enter whole dollars. Rounding each W-2 can cross a tier (reviewer TP5-B80001: 46,812 + 33,188 gives exemption 8,600; rounding the total gives the correct 7,600) | A cents-admitting allocation that rounds only the total |
| Any 2026 paper | 2026 | No 2026 Ohio PDF output | Final 2026 IT 1040, IT NRC and schedules (only a draft booklet exists) |
| 2026 dependents | 2026 | "actual no-dependent and no EITC-child cohort required" | 2026 dependent and joint-credit method |
| 2026 bank interest with a balance due | 2026 | "actual small balance payment needs the ordinary employee method" | Payment composition for the interest method |
| 2026 retiree (pension or Social Security) | 2026 | "complete confirmed current source packets required" | 2026 pension and Social Security sources |
| 2026 full-year resident Schedule C | 2026 | "retained other originals require their separate actual method" | The 2026 business draft covers nonresident and part-year owners only |
| 2026 box 12 code W | 2026 | "box 12 code W employer HSA contributions need the separate Form 8889 method" | Form 8889 source |
| Identified (unredacted) paper for these cohorts | 2025 | Codex's `src/pdf/ordinary-w2-paper-oh1040.ts` accepts one W-2 Copy 2, a single full-year resident and a refund only | A per-W-2 Copy 2 list in `OhioW2PaperDetails`, `apps/web/src/components/ohio-w2-paper-copy.tsx` and `apps/web/src/lib/saved-ohio-w2-paper-packet.ts`, plus NRC, Credits and Part C pages |
| Browser journey | 2025, 2026 | Not covered for these cohorts | A Playwright spec |
| Original W-2 attachment in the review packet | 2025 | Not attached | The identified paper path's Copy 2 disclosure |

## Independent reviewer comparison

The reviewer's worksheet is `scratchpad/reviewers/oh/expected.md`, prepared from official sources without reading the code. Its facts were entered where the product admits them; the probe tests (run from the worktree, since removed) are kept outside Git in `scratchpad/oh/review-probes/`. No calculation disagreements were found.

| Taxpayer | 2025 | 2026 |
|---|---|---|
| TP1 NY-to-OH mover | Match: L8a 1563, NRC .5291/827, L10 736, due 124. Whole dollars only | Match: tax 1553, 822, 731, due 119. Zero-wage payroll rows were needed to cover the year |
| TP2 OH-to-VA mover with interest | Match: 1813, .4918/892, 921, due 185 | Not admitted (interest method with a balance) |
| TP3 VA nonresident | Match: 1323, .0064/8, 1315, refund 87 | Match: 1313, 8, 1305, refund 97 |
| TP4 two W-2s | Match: 363, exemption credit 20, 343, due 46 | Match: 353, 20, 333, due 36 |
| TP5 MFJ, two dependents | Match: exemption 7600, 2155, joint credit 108, 2047, due 307 | Not admitted (dependents) |
| TP5 at MAGI 80,000 | Match: 8600, 1589, 159, 1430, due 105 | Not admitted |
| TP5 at MAGI 80,001 | Match only when the total is rounded. Rounding each W-2 gives 8600/1430/105. **The reviewer is right** (IRS rule: round only the total); the product gap is on the input side | Not admitted |
| TP5 at MAGI 600,011 | Match: 17782, joint credit 650 cap, 17132, refund 268 | Not admitted. A no-dependents probe matches 16116 / refund 1284 |
| TP6 interest | Match: 890, due 25 | Not admitted (interest with a balance) |
| TP7 pension plus Social Security | Match: L2b 24480, L3 52138, 1000, credits 250, 750, due 210. Needs an owner other-income allocation | Not admitted |
| TP8 W-2 plus Schedule C | Match: L2b 68412 (BID), 47585, 882, refund 23. The reviewer also exposed the unenforced no-business confirmation, fixed in 8de40d00 | Not admitted |
| TP8 above the $250,000 BID cap | Match: L8b 661 (3%), refund 39 | Not run; inferred not admitted |

The reviewer said ODT had published no 2026 forms, including a draft. The draft booklet URL above does exist, so the reviewer is wrong on that point. Neither side used the draft's figures.

## Final verification (2026-12-02, Node 26.13.1)

- `pnpm typecheck` and `pnpm typecheck:web`: exit 0.
- `pnpm spec:validate:oh`: 100% coverage, 0 missing and 0 broken refs.
- `pnpm spec:inventory:check`: exit 0.
- Focused Ohio Vitest run: 162 files and 3,834 tests; 3,833 passed and 1 failed.
  - The failure is `tests/apps/web/ohio-residency-interactions.test.tsx` > "keeps the 2025 full-year Ohio prompts and submission unchanged".
  - It also fails with every lane-changed `src/` file reset to the merged `claude/2026-state-returns` tip (5eb96d1c^2), so this lane did not cause it.
