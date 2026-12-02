# Ohio lane handoff

All taxpayers are fictional. Nothing here enables filing: `exportsEnabled`, readiness, privacy and coverage gates are unchanged. Every 2025 page below is a redacted official review page stamped "FOR REVIEW ONLY - NOT FOR FILING", except the rows marked "Identified paper": those are the unredacted paper copy built in the browser on Codex's paper path (`src/pdf/ordinary-w2-paper-oh1040.ts`, and the additive `ordinary-w2-paper-oh1040-mover.ts`), which the filer prints and mails; the product itself files nothing. Every 2026 result is an internal draft with `calculationStatus: 'incomplete'` and `filingQualified: false`.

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
| Virginia-to-Columbus mover, Jul 1 (one W-2 with VA and OH rows) | 2025 | OH part-year (box 2), VA, district 2503, county FRAN | Review: IT 1040, IT NRC, Schedule of Credits, Schedule of Withholding. Guided interview save and reopen | AGI 61000; exemption 2150; taxable 58850; tax 1244; NRC 07 01 25 to 12 31 25, .4000, 498; after credits 746; withheld 800; refund 54 | 598f85a6 | Filing gates |
| Columbus-to-North Carolina mover, Aug 1 | 2025 | OH part-year, NC, 2503/FRAN | Same four review forms. Guided save and reopen | taxable 60000; tax 1276; .4000; 510; after credits 766; withheld 700; due 66 (expected April 15 payment) | 598f85a6 | Filing gates |
| New York resident with first-quarter Ohio service | 2025 | OH nonresident (box 3), NY, 9999 | Same four review forms. Guided save and reopen | AGI 70200; taxable 68050; tax 1497; .8000; 1198; after credits 299; withheld 350; refund 51 | 598f85a6 | Filing gates |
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
| TP5 married filing jointly, two dependents, both spouses' W-2s (and boundary variants B80000, B80001, HIGH) | 2025 | OH full-year | Review IT 1040 with spouse header, Schedule of Dependents, Schedule of Credits (joint filing credit), Schedule W rows for both spouses; saved interview round trip | TP5: exemption 7600, tax 2155, joint credit 108, 2047, due 307. B80000: 8600, 1589, 159, 1430, due 105. B80001: 7600, 1617, 162, 1455, due 130. HIGH: 17782, 650 cap, 17132, refund 268 | 44e20f3d | Filing gates |
| TP7 retiree with pension and Social Security | 2025 | OH full-year | Review IT 1040, Schedule of Adjustments (line 16 Social Security), Schedule of Credits, Schedule W; saved interview round trip | Reviewer TP7: L2b 24480, L3 52138, tax 1000, credits 250, 750, due 210 | fcb6a7a1 | Filing gates |
| TP8: W-2 plus Schedule C, full-year resident (and TP8 above the $250,000 BID cap) | 2025 | OH full-year | Review IT 1040, Schedule of Adjustments, IT BUS, Schedule of Withholding, printed line by line; three held neighbors | Reviewer amounts (L2b 68412 BID, 47585, 882, refund 23; high case L8b 661, refund 39) | 653c3d0c | Filing gates |
| TP4: two W-2s, exemption credit | 2025 | OH full-year | Review IT 1040, Schedule of Credits, Schedule W (were silently dropped before) | Tax 363; exemption credit 20; after credits 343; withheld 297; due 46; 2a, 2b and 25a-g blank | 8cc0d503 | Same |
| Seven W-2s at the exemption-credit threshold | 2025 | OH full-year | Same | Tax 451; credit 20; 431; withheld 350; due 81 | 8cc0d503 | Same |
| Resident W-2 with a Texas row, and one with an Ohio row below box 1 | 2025 | OH full-year | Same; Schedule W lists only Ohio-withholding W-2s | Prints (held before) | 8cc0d503 | Same |
| NJ-to-Ohio mover whose NJ box 16 includes a 403(b) deferral | 2025 | OH part-year | Four review forms | AGI 61000; exemption 2150; taxable 58850; tax 1244; NRC .4426, 551; 693; withheld 800; refund 107 | 8cc0d503 | Same |
| Same mover | 2026 | OH part-year | Internal draft | 61000; 2150; tax 1234; .4426; 546; 688; withheld 800; refund 112 | 8cc0d503 | Final 2026 forms |
| Resident whose box 1 has cents (68,450.37) | 2025 | OH full-year | Review IT 1040 | L1 68450; L3 68450; L5 66300 | 8cc0d503 | Filing gates |
| Resident employee of an LLC, an S corporation (10% owner), a government and a nonprofit (two employers, $30,000 + $20,200) | 2026 | OH full-year | Internal draft | AGI 50200; tax 937; withheld 950; refund 13 each; a 20% pass-through owner holds | 32a02638 | Final 2026 forms |
| PA resident with Ohio wages from an S corporation; PA box 16 = box 1 50,000 + 401(k) 3,000 | 2026 | OH nonresident (reciprocal) | Internal draft | Ohio AGI 0; refund of the 1,000 withheld; PA box 16 54,000 holds | 32a02638 | Same |
| Texas-to-Columbus mover, Jul 1, last Texas paycheck paid Jul 3 | 2026 | OH part-year | Internal draft | AGI 61000; tax 1234; .3606; 445; Ohio tax 789; withheld 800; refund 11 (the Jul 3 check is Ohio-resident pay by payment date) | 32a02638 | Same |
| Identified paper: resident with two W-2s (20,000/350 and 15,000/250) | 2025 | OH full-year | IT 1040 and Schedule W rows 1-2 (Codex's packet, extended); cells read back | AGI 35000; tax 522; withheld 600; refund 78; 2a and 2b blank | 38ae12c4 | Filing is the filer's mail-in; product gates unchanged |
| Identified paper: same two W-2s from a saved and reopened interview | 2025 | OH full-year | IT 1040 and Schedule W from the two-employer federal paper draft; each uploaded original's hash checked; printed text read back | Refund 78; 4 pages; Schedule W 907000621/907000622, 350/250, total 600 | 71b7b1b6 | Same |
| Identified paper: balance due | 2025 | OH full-year | IT 1040 and Schedule W | Tax 522; withheld 300; lines 20/21/22 = 222/0/222; 23, 24, 26 blank | 38ae12c4 | Same |
| Identified paper: exemption credit | 2025 | OH full-year | IT 1040, Schedule of Credits (2 pages), Schedule W | Box 1 29000; taxable 26600; tax 357; credit 20; 337; withheld 400; refund 63 | 38ae12c4 | Same |
| Identified paper: VA-to-Columbus mover, Jul 1 (W-2 box 1 61,000; VA row 24,400/900; OH row 36,600/800) | 2025 | OH part-year (status 2), VA, 2503/FRAN | From a saved and reopened interview: IT 1040, Schedule of Credits (2 pages), Schedule W (Ohio row only), IT NRC page 1; 7 pages; every listed cell read back inside its official widget | L1 61000; L4 2150; L5 58850; L8a 1244; L9 498; L10 746; L14 800; L26 54; Credits 37 1244, 38 498, 40 498; NRC 07 01 25-12 31 25, 1a 61000, 1b 36600, 18b 24400, .4000, 498 | fd15b882 | Same |
| Identified paper: Columbus-to-NC mover, Aug 1 (OH row 37,290/700; NC row 24,860/1,000), balance due | 2025 | OH part-year, NC, 2503/FRAN | Same 7 pages | L5 60000; L8a 1276; L9 510; L10 766; L14 700; L20 66; L21 0; L22 66; L23, L26 blank; NRC 01 01 25-07 31 25, 37290, 24860, .4000, 510 | fd15b882 | Same; paid with the return (OUPC text) |
| Identified paper: New York nonresident (NY row 70,200/2,600; OH row 14,040/350) | 2025 | OH nonresident (status 3), NY, district 9999, no county | Same 7 pages; NRC dates and Part B blank | L1 70200; L5 68050; L8a 1497; L9 1198; L10 299; L14 350; L26 51; NRC 1b 14040, 18b 56160, .8000, 1198 | fd15b882 | Same |
| Ohio-to-PA mover, Aug 1, job stays in Ohio (OH row 62,150/1,200; PA row 24,860/763.20) | 2025 | OH part-year, PA, 2503/FRAN | Review IT 1040, Schedule of Adjustments (line 14), IT NRC, Schedule of Credits, Schedule W; cross lane's pair test now calculates | L1 62150; Sch. Adj. 14 and 47 24860; L3 37290; L4 2400; L5 34890; tax 585; NRC 1b 37290, 18 0, .0000, credit 0; withheld 1200; refund 615 | 245b0c31 | Filing gates; identified paper holds reciprocity-state moves |
| Ohio-to-PA mover, Aug 1, job moves to PA (OH row 37,290/700) | 2025 | OH part-year, PA | Review IT 1040, IT NRC, Schedule of Credits, Schedule W (no line 14) | L5 60000; tax 1276; NRC 18 24860, .4000, 510; 766; withheld 700; due 66 | 245b0c31 | Same |
| Reviewer (cross lane) taxpayer 5: Ohio home to Jul 11, PA from Jul 12, Youngstown job all year, with and without box 12 D | 2025 | OH part-year, PA | Engine calculation (pair test) | L1 75234; line 14 36675.38 -> 36675; L3 38559; 2400; L5 36159; tax 620; NRC 17 38333, 18 226, .0058, credit 4; 616; withheld 1688; refund 1072 (reviewer: 36675 / 616 / 1072) | 245b0c31 | Review pages not separately tested for this taxpayer |

## Blocked cases

| Case | Year | What happens | Exact dependency |
|---|---|---|---|
| Part-year Ohio residence for a minority of the year (182 days or fewer) | 2025 | Header rejects: "an Ohio residence for a minority of the year needs separate review of the IT 1040 school district and county instructions" | Booklet printed page 15 asks for the district and county of the majority-year residence, which is outside Ohio. ODT guidance or a separate method is needed |
| Move to or from PA, IN, KY, MI or WV | 2026 (2025 review path now admitted, 245b0c31) | 2026 rejected and routed to the reciprocal method. 2025: admitted on the review path with line 14 for Ohio pay earned in the reciprocity-state period; refused on the identified paper path ("not a reciprocity state") | 2026: reciprocal timing method. 2025 paper: a Schedule of Adjustments page on the mover paper path |
| Pension for a part-year or nonresident filer | 2025 | Residency source: "actual pensions needs a separately qualified original classification" | Pension allocation method |
| Box 8 tax-exempt interest | 2025 | "Ohio tax-exempt interest requires an actual issuer allocation" | Issuer allocation facts |
| Early (code 1) or IRA distributions | 2025 | Reference summaries only | Early-distribution and IRA classification on the review path |
| Cents on wages or interest | 2025 | Residency source: "actual wages needs a separately qualified original classification". The preparer must enter whole dollars. Rounding each W-2 can cross a tier (reviewer TP5-B80001: 46,812 + 33,188 gives exemption 8,600; rounding the total gives the correct 7,600) | A cents-admitting allocation that rounds only the total |
| Any 2026 paper | 2026 | No 2026 Ohio PDF output | Final 2026 IT 1040, IT NRC and schedules (only a draft booklet exists) |
| 2026 dependents | 2026 | "actual no-dependent and no EITC-child cohort required" | 2026 dependent and joint-credit method |
| 2026 bank interest with a balance due | 2026 | "actual small balance payment needs the ordinary employee method" | Payment composition for the interest method |
| 2026 retiree (pension or Social Security) | 2026 | "complete confirmed current source packets required". Not built in round three: the delegated agent stopped at a usage limit before any engine change | 2026 pension and Social Security sources |
| 2026 full-year resident Schedule C | 2026 | "retained other originals require their separate actual method". Not built in round three (same agent; an unfinished spec, model and test draft is kept outside Git in `scratchpad/oh/salvage-item4/`) | A 2026 resident business draft method |
| 2026 household guided save and reopen | 2026 | Not built in round three | A guided-interview test for the 2026 household panel |
| 20% or more owner of a pass-through employer | 2025, 2026 | "compensation of a 20 percent or more owner of a pass-through employer is business income under R.C. 5747.01(B)" (or, on the reciprocal methods, "not reciprocity compensation on Schedule of Adjustments line 14") | Pass-through owner method |
| 2026 balance above $500 | 2026 | "an Ohio 2026 balance above $500 needs the IT/SD 2210 interest penalty method ... (the 2026 IT/SD 2210 is not published)" | Final 2026 IT/SD 2210 |
| Paycheck straddling a move from or to IN, KY, MI, PA or WV, or on any reciprocal method | 2026 | "compensation whose service or payment crosses a move from or to a reciprocity state ... needs its separate reciprocal timing method" | Guidance on splitting a straddling reciprocal paycheck |
| Second W-2 on the 2026 PA reciprocal method | 2026 | "a second W-2 ... needs the IT NRC allocation of non-Ohio income, which this 2026 reciprocal method does not carry" | Combining the reciprocal method with the nonresident IT NRC allocation |
| Bank interest beside the PA reciprocal or PA withholding refund methods | 2025, 2026 | "bank interest (1099-INT) beside the ... needs the combined bank-interest method". Not built in round three (the delegated agent stopped at a usage limit; an unfinished spec and test draft is outside Git in `scratchpad/oh/salvage-item3/`) | A combined reciprocal plus bank-interest method |
| 2026 box 12 code W | 2026 | "box 12 code W employer HSA contributions need the separate Form 8889 method" | Form 8889 source |
| Identified (unredacted) paper beyond fd15b882 | 2025 | Built: W-2s 2-7 on the engine path, two W-2s from a saved interview, balance of $500 or less, exemption credit, part-year and nonresident wages with the IT NRC. Still held by name: other credits (retirement, senior, joint filing, resident credit), pensions (Schedule W Part C), interest, Social Security, Schedule C, joint returns, dependents, reciprocity-state movers, a balance above $500. A saved mover interview with two employers was not tested | Each needs its paper page set added to the additive paper path; the IT NRC pages 2-3 (business sections) are not printed |
| Browser journey | 2025, 2026 | Not covered for these cohorts | A Playwright spec |
| Original W-2 attachment in the review packet | 2025 | The redacted review packet attaches nothing. The identified paper copy tells the filer to place each employer-issued Copy 2 after the last page, matches every Copy 2 box to the saved W-2 and checks an uploaded original's SHA-256 | No product change needed; the physical attachment is the filer's |

## Adversarial triage (2026-12-02)

Each lead was run as a regression first, with the reviewer's inputs, before any change.

| Item | Reproduced | Fixed (SHA) or evidence |
|---|---|---|
| F1 exemption credit dropped the official pages | Yes: TP4 printed no review pages | Fixed 8cc0d503 (Schedule of Credits line 9 admitted) |
| F2 other-state box 16 above box 1 (NJ 403(b)), 2025 | Yes: header threw "overlap" | Fixed 8cc0d503 |
| F2 same, 2026 | Yes (reverted the fix and saw the "overlap" failure) | Fixed 8cc0d503 |
| F3a resident W-2 with no Ohio row | Yes | Fixed 8cc0d503 |
| F3b resident Ohio row below box 1 | Yes (the existing test asserted no pages) | Fixed 8cc0d503 |
| F4 zeros printed on 2a, 2b and 25a-g | Yes | Fixed 8cc0d503 (review pages) and 38ae12c4 (Codex's paper path, 2a/2b) |
| F5 business originals beside a no-business confirmation | Yes (inferred from the new tests' messages; no separate pre-fix run) | Fixed 8cc0d503 (specific hold) |
| F8 nominal 20 printed while the engine said 0 | Yes | The page follows the form; the engine now agrees (item 7) |
| Local lane: line 3 with cents | No on the merged tree (whole dollars since abaf2034) | Regression test added 8cc0d503 |
| Structural: no silent page loss | n/a | 8cc0d503: held outcome type, `officialReviewHold` in the web packet, a 13-case sweep and a source scan with no `return []` |
| 1 C-corporation-only employers on every 2026 employee method and the 2025 resident credit method | Yes: LLC, S corporation, government and nonprofit employees all failed with schema messages | Fixed 32a02638; a 20% pass-through owner holds by name. 2025 ordinary, mover and nonresident review paths had no restriction |
| 2 2026 PA row equal to box 1 plus deferrals | Yes ("at most one full-wage PA row") | Fixed 32a02638 (full-year method; the part-year PA row stays equal to PA-period payroll) |
| 3 2026 balance over $500 | Yes ("statutory500 threshold") | Hold with a specific message, 32a02638; the 2026 IT/SD 2210 is unpublished |
| 4 pay crossing the move date | Yes | Admitted by payment date for moves between Ohio and non-reciprocity states (IT NRC line 1), 32a02638; reciprocity-state moves hold by name |
| 5 second W-2 message on the 2026 reciprocal method | Yes (residency-cohort message) | Specific hold, 32a02638; admitting it through the IT NRC is not built |
| 6 bank interest on the reciprocal and PA refund methods | Yes (generic "retained originals" messages, cross lane's F6 test) | Specific hold, 32a02638; combined method not built |
| 7 Schedule of Credits line 40 capped in the engine | Yes (engine 0, page 20) | Fixed 32a02638: engine line 40 = lines 10 + 36 + 38 + 39 as printed; IT 1040 line 10 unchanged in every case; renderer holds on any disagreement |
| 14 school-district tests failing with the cents change | Fixed by the local lane (ade6448c) | Verified after merge: Ohio focused run 3,917 of 3,917 passed |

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
| TP8 above the $250,000 BID cap | Match: L8b 661 (3%), refund 39; official pages print line by line (653c3d0c, `tests/pdf/oh-schedule-c-resident-official-review.test.ts`, TP8-HIGH) | Not admitted (2026 resident Schedule C; see round three) |

The reviewer said ODT had published no 2026 forms, including a draft. The draft booklet URL above does exist, so the reviewer is wrong on that point. Neither side used the draft's figures.

## Output-hash baselines regenerated for the line 40 change (32a02638), for review

The single responsible field is the Schedule of Credits line 40 audit record (`OH-SCHEDULE-CREDITS` line "40"): its
formula text changed from "min(Line 1, Line 10 + Line 36 + Line 38 + Line 39)" to "Line 10 + Line 36 + Line 38 + Line
39 (IT 1040 line 10 floors line 8c minus this at zero)" and its "Line 1 (cap)" input was removed. In two cohorts
(`reciprocal-refund`, `reciprocal-known-zero`) the line 40 value itself also changed, 0 to 20 (the exemption credit at
zero tax), and with it IT 1040 line 9 (0 to 20); IT 1040 line 10 is 0 either way. Check performed before regenerating:
with the old audit text restored and the new value, every listed digest matched its old baseline except those two
cohorts.

- `tests/engine/state/oh-source-material-equality.test.ts`: july100k, july400k, nr100k, nr400k,
  ordinary-full_year_resident, ordinary-nonresident, ordinary-part_year_resident, py100k, py400k, reciprocal-known-zero
  (value), reciprocal-refund (value), resident-credit, school-full-year, school-part-year.
- `tests/engine/state/oh-school-source-material-equality.test.ts`: base, estimates, outgoing, prior, zero-withholding,
  municipal-first, part-year-header-refund100, part-year-header-covered.
- `tests/engine/state/oh-school-source-same-invocation.test.ts`: full-base, full-estimates, full-outgoing, full-prior,
  full-zero-withholding, full-municipal-first, part-year-600, part-year-500, balance-unpaid, balance-expected_payment,
  balance-actual_payment, full-nonzero-IT-elections, full-independent-IT-estimates, and the predecessor-bytes digest in
  "preserves complete predecessor bytes for full-independent-IT-estimates".
- `tests/engine/state/oh-resident-credit-validation-cost.test.ts`: the three resident-credit projection rows
  (`ohioResidentCreditFixture()`, `ohioResidentCreditFixture('60000.50', '1000.50')`,
  `ohioResidentCreditTransactionsFixture()`).

## Round three (2026-12-02)

- Round-two item b (2025 married filing jointly with dependents on the official review pages, reviewer TP5 and its boundary variants): done, 44e20f3d.
- Round-two item c (Social Security and the Schedule of Adjustments page for the retiree, reviewer TP7): done, fcb6a7a1.
- Ohio-to-PA mover whose work stays in Ohio: built, 245b0c31. The 2025 booklet directs Schedule of Adjustments line 14 for "compensation amounts earned in Ohio during the portion of the year that you were a resident of Indiana, Kentucky, Michigan, Pennsylvania, and/or West Virginia" (printed page 20), and IT NRC line 1 says "Do not enter in Column B any compensation deducted on lines 14, 21, 32, 33, or 38" (printed page 35). So line 14, not an IT NRC credit; the cross lane's derivation (585 tax, 615 refund) matches. Shared-file edits: `oh-residency-source.ts` (the reciprocal-period hold replaced by the line 14 allocation, kept behind the no-business confirmation that excludes a 20% pass-through owner), `oh-return.ts` (line 14 and the IT NRC facts), `oh-return-header-source.ts` (a reciprocity state is accepted as the other domicile), `fill-oh-reference-forms.ts` (prints line 14 for these movers), and the cross lane's `pa-oh-reciprocal-pairs.test.ts`, `pa-oh-reviewer-comparison.test.ts` and `pa-oh-reciprocal-pairs.yaml` (throw expectations replaced by computed amounts).
- Identified paper for movers and nonresidents (Codex's remaining Ohio item): built, fd15b882. Additive: Codex's `ordinary-w2-paper-oh1040.ts` and its tests are unchanged; `saved-ohio-w2-paper-packet.ts` dispatches to the new module only for a part-year or nonresident saved residency. `exportsEnabled` unchanged.
- Saved interview with two W-2s on the identified paper path: done, 71b7b1b6. Handoff corrections (TP8 note, payment wording) and the line 40 digest list: 71b7b1b6.
- Not built (delegated agents stopped at a usage limit; nothing of theirs is in Git): bank interest beside the reciprocal and PA-refund methods, a second W-2 through the IT NRC allocation on the 2026 reciprocal method, 2026 resident Schedule C, 2026 pension and Social Security, and the 2026 household guided save/reopen test. See the blocked table.
- Output-hash baselines: none changed in round three. The only regeneration remains the line 40 list above (32a02638).

## Final verification (2026-12-02, Node 26.13.1, tree fd15b882 after merging claude/2026-state-returns 9dde64c5 at 30bc30d5)

- `pnpm typecheck` and `pnpm typecheck:web`: exit 0. `pnpm build:web`: exit 0 (before 245b0c31 and fd15b882).
- `pnpm spec:validate:oh`: 100% coverage, 0 broken refs. `pnpm spec:inventory:check`: exit 0.
- Focused run (`tests/engine/state/oh-`, `ohio`, `pa-oh`, `pa-reciprocal`, `pa-2026`; `tests/pdf/oh-`, `ohio`, `fill-oh`, `ordinary-w2`; `tests/apps/web/oh-`, `ohio`, `guided-ohio`, `saved-ohio`, `guided-oh-`, `workspace-filled-return.test.ts`, `private-paper-rehearsal`; `tests/guided-interview/guided-ohio`, `oh-`; every `tests/engine/forms` and `tests/engine/schedules` file matching `ohio|oh-`; every test importing the Ohio paper, residency or header modules): 222 files, 4,784 tests, all passed. Two git-excluded scratch probes from earlier rounds were also picked up and failed on purpose-built old expectations; they were moved out of the worktree to the scratchpad.
- The 1099-DA SD-100 failure noted in round two no longer occurs after the merge.

## Earlier verification (2026-12-02, Node 26.13.1, tree 38ae12c4)


- `pnpm typecheck` and `pnpm typecheck:web`: exit 0.
- `pnpm spec:validate:oh`: 100% coverage, 0 broken refs.
- `pnpm spec:inventory:check`: exit 0.
- Focused Ohio Vitest run (`tests/engine/state/oh-`, `ohio`, `pa-oh`; `tests/pdf/oh-`, `ohio`, `fill-oh`; `tests/apps/web/oh-`, `ohio`, `guided-ohio`, `saved-ohio`, `guided-oh-`, `workspace-filled-return.test.ts`; `tests/guided-interview/guided-ohio`, `oh-`): 189 files, 4,106 tests, all passed. The `ohio-residency-interactions` failure noted earlier no longer occurs.
- Wider consumers of the Ohio engine (38 files, 913 tests: guided-interview state tests, `pa-2026`, `pa-reciprocal`, digital-asset and 1099-DA tests): 912 passed, 1 failed. The failure is `tests/engine/forms/form-1099-da-market-discount.test.ts` > "carries actual corporate interest and capital once into Ohio federal AGI without a government exemption" (expects an SD-100 line 3 difference of 200.02, gets 200). It fails the same way on cf3680bc, before this round's changes; the cause is the local lane's whole-dollar SD-100 line 3 (685aea6b, b99b180e). Not edited here.
- Output-hash baselines in four Ohio test files were re-baselined for the line 40 change after checking that, with the old audit text and the new value, only the two reciprocal cases changed.
