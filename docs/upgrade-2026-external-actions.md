# External actions needed to finish the 2026 upgrade

## December 4 experimental release gates

The owner deferred official filing and the IRS software source code. The
current review covers experimental estimates, saved drafts, review downloads
and recovery. The final 2026 tax and earned income credit tables support the
verified estimates. The IRS’s general Form 1040 and Form 8962 instruction PDFs
still display 2025, Pennsylvania lists its 2025 PA-40 instructions, and Ohio
lists its 2026 individual instructions as a draft. The December 4 readback
checked 25 official URLs and inspected eight PDF covers. Independently review
the applicable rules and expected amounts before qualifying annual review exports.
[Source ledger](upgrade-2026-form-source-refresh.json) ·
[IRS tables](https://www.irs.gov/publications/p1040) ·
[Form 1040 instructions](https://www.irs.gov/pub/irs-pdf/i1040gi.pdf) ·
[Form 8962 instructions](https://www.irs.gov/pub/irs-pdf/i8962.pdf) ·
[Pennsylvania PA-40 instructions](https://www.pa.gov/content/dam/copapwp-pagov/en/revenue/documents/formsandpublications/formsforindividuals/pit/documents/2025/2025_pa-40in.pdf) ·
[Ohio draft status](https://tax.ohio.gov/individual/resources/individualincome)

The current application’s native AMD64 and ARM64 release rehearsals are queued.
The optional PostgreSQL package rollback ran on native AMD64 and established
the database candidate’s same-volume rollback. The final runtime scan still
needs dispositions, and independent tax and AI reviews and the remaining
hosted checks are open. [Current application run](https://github.com/utilityfueled/tax-engine/actions/runs/47445091952) ·
[Database rollback run](https://github.com/utilityfueled/tax-engine/actions/runs/47252177005)

## December 1 independent reviews

A qualified tax reviewer is needed for the open interpretations and expected
amounts in the [tax review packet](upgrade-2026-human-tax-review-packet.md).
The IRS published the final 1040 and Schedules 1, 1-A, 2 and 3 on December 1.
The annual 1040 instructions and tax tables still identify 2025. The Pennsylvania
and Ohio annual returns, remaining instructions, scenario mappings and independent
expected amounts still need qualification.

The blinded AI case packet contains 160 development cases and 80 held-out
cases. The December 1 response packets include the earlier 12 answers and two new
blinded batches of 24 and 18 actual development answers. No decisions have been recorded. Both
OpenAI and Google model catalog reads now work with the protected Preview
configuration. Known usage through the two-profile development comparison
is $0.27641950 for 197 requests.
[Development comparison and accounting](upgrade-2026-workspace-development-comparison.md)

## November 27 Disability pension payment periods

A qualified reviewer needs to determine the treatment of a payment made
on the employer's documented minimum retirement date and confirm
expected outputs for an original that covers payments on both sides.
The current engine accepts documented periods wholly before the date
or beginning the following day. It holds attainment-day and mixed
periods. An example for review is one original with $6,000 gross,
$4,200 taxable and $125 withheld. The mixed case needs an actual
gross and taxable allocation from the plan's dated payment records,
with the combined withholding credited once. A post-retirement
worksheet or an eligible premium election needs its own source facts
when applicable.
[Form 1040 instructions](https://www.irs.gov/instructions/i1040gi) ·
[IRS Publication 575](https://www.irs.gov/publications/p575).

## November 26 Pennsylvania part-year ordinary cash dividends

Independently reconcile a $120 Box 1a ordinary cash-dividend original
for one individual who moves to Pennsylvania from New York. The
account credits $80 before the move and $40 during residency. The
taxpayer has $75,000 in worldwide wages, $39,000 in Pennsylvania
wages and $1,199 in actual Pennsylvania withholding. Check the
Pennsylvania Schedule B residency adjustment, Schedule SP worldwide
eligibility and whether withholding covers the tax. Verify the final
annual form and attachment rule before qualifying a filing export.
[Pennsylvania dividend guidance](https://www.pa.gov/agencies/revenue/forms-and-publications/pa-personal-income-tax-guide/dividends) ·
[Pennsylvania tax forgiveness guidance](https://www.pa.gov/agencies/revenue/forms-and-publications/pa-personal-income-tax-guide/tax-forgiveness).

## November 26 personal EV charger

For a 2026 single filer with $125,000 in wages and no other credits,
independently determine the Form 8911 and Schedule 3 treatment of one
new $2,000 charging port at the taxpayer’s main home in an eligible
2020 census tract. Compare an operational date of June 30 with July 1.
Verify Form 6251 tentative minimum tax even when no AMT is due. In a
second worksheet with $75 of regular tax above tentative minimum tax,
verify the allowed credit and remaining basis against the $600
tentative property credit. Reconcile the final forms before enabling
filing output. [IRS Form 8911 instructions](https://www.irs.gov/instructions/i8911) ·
[2026 draft Schedule 3](https://www.irs.gov/pub/irs-dft/f1040s3--dft.pdf).

## November 26 card tips and Pennsylvania part-year interest

For a 2026 single taxpayer, identify the correct Schedule 1-A,
Schedule C and Section 199A treatment of $24,000 of rideshare receipts
shown in Form 1099-K Box 1a. The business ledger matches that gross; it
documents $1,000 in qualified tips out of $1,200 in Box 1c. The taxpayer
also earned $85,000 of wages. Independently derive taxable income with
and without the deduction, including the self-employment tax and QBI
interaction. Verify the business net-income limit and that Box 1c is
already included in Box 1a.
[IRS Form 1099-K instructions](https://www.irs.gov/instructions/i1099k) ·
[Qualified-tips regulations](https://www.irs.gov/irb/2026-18_IRB).

For the Pennsylvania part-year case, independently allocate an actual
$120 Box 1 total from an $80 credit while domiciled in New York and a
$40 credit after the move to Pennsylvania. The taxpayer has $39,000
of Pennsylvania wages and $1,199 of actual Pennsylvania withholding.
Confirm the worldwide Schedule SP basis and whether the original
withholding covers the Pennsylvania tax. Reconcile to the final
annual form before enabling any filing export.
[Pennsylvania interest guidance](https://www.pa.gov/agencies/revenue/forms-and-publications/pa-personal-income-tax-guide/interest) ·
[2026 Pennsylvania estimated tax instructions](https://www.pa.gov/content/dam/copapwp-pagov/en/revenue/documents/formsandpublications/formsforindividuals/pit/documents/2026/2026_rev-413i.pdf).

## November 26 direct REIT dividend review

Independently determine which part of a $1,000 2026 Form 1099-DIV Box 5
payment enters Section 199A and what stays in Box 1a. The purchased lot
was acquired April 30 and sold on the June 15 ex-dividend date. The
direct cash payment arrived June 30. The records are current through
July 30. First assume no diminished-risk days and no obligation to
make related payments. Then evaluate the same facts with one
diminished-risk day, with a full related-payment obligation and with
the shares still held but only 45 qualifying days evidenced before
the end of the statutory window. Document the day-count method and
amount on the applicable Form 8995 or 8995-A lines.
[IRS Box 5 instructions](https://www.irs.gov/instructions/i1099div) ·
[26 CFR §1.199A-3](https://www.ecfr.gov/current/title-26/section-1.199A-3) ·
[26 U.S.C. §246](https://uscode.house.gov/us/usc/t26/s246/).

## November 26 federal REIT and PTP loss review

Independently derive the 2026 deduction for a single filer with $300,000
of wages, $6,000 of qualified REIT dividends, $4,000 from a confirmed
non-SSTB PTP, and a $7,500 loss on the same filer's 2025 Form 8995-A
line 40. The draft implementation expects a $2,500 net component base
and a $500 deduction. Confirm the line 28–31 transfer and the closing
balance. Separately check the fixture with a $500 passive loss allowed
this year, of which $200 originally qualified, and a $300 filed loss.
Confirm the treatment on Form 8995 line 7 and the vintage and owner
evidence required for that transfer. Mixed and prior basis histories
still need their own review.
[Synthetic cases](../tests/engine/federal-reit-ptp-carryforward.test.ts) ·
[Form 8995 instructions](https://www.irs.gov/instructions/i8995) ·
[Form 8995-A instructions](https://www.irs.gov/instructions/i8995a) ·
[Treas. Reg. §1.199A-3](https://www.govinfo.gov/content/pkg/CFR-2025-title26-vol4/xhtml/CFR-2025-title26-vol4-sec1-199A-3.html).

## November 26 Ohio venture investment review

Independently derive the $20,000 Schedule A line 34 deduction in the
standalone $1 million investment case, using the original management
rights, effective dates, equity fraction and period payroll. Verify
the exclusion for relatives and the cap at qualifying net gain.
For the full-year resident fixture, also check the separate
material-participation finding and derive the $120,000 line 34
deduction, $250,000 business-income deduction and $1,838 income tax.
Use the final state materials when available and reconcile the state
workbook and final form before signing off on export.
[Standalone case](../tests/engine/state/oh-2026-qualifying-capital-gain-draft.test.ts) ·
[Resident case](../tests/engine/state/oh-2026-resident-capital-gain-draft.test.ts) ·
[Ohio Revised Code §5747.79](https://codes.ohio.gov/ohio-revised-code/section-5747.79) ·
[Ohio's 2026 draft instructions](https://dam.assets.ohio.gov/image/upload/tax.ohio.gov/forms/DRAFTS/2026/it1040-booklet-draft.pdf#page=24).

## November 25 529-to-Roth contribution timing review

Check one 2026 direct $7,500 transfer for the same eligible beneficiary,
with $1,500 earnings and an actual $1,000 regular Roth contribution in
2026. Verify the $6,500 excluded transfer and $200 taxable earnings.
Then consider a separate $400.10 traditional IRA contribution designated
for 2026 and paid in January 2027. Determine how the amount under
§408A(c)(2)(B) and the payment-year reduction in §529(c)(3)(E)(ii)(I)
interact, including the limited purpose of the deemed payment rule in
§219(f)(3). Provide an independently calculated amount and primary
authority before using a lower amount from conflicting source records.
[26 U.S.C. §529](https://uscode.house.gov/us/usc/119-142/t26/s529/) ·
[26 U.S.C. §408A](https://uscode.house.gov/us/usc/119-142/t26/s408A/) ·
[26 U.S.C. §219](https://uscode.house.gov/us/usc/119-142/t26/s219/).

## November 25 qualified charitable distribution review

Independently check one eligible 2026 traditional IRA owner with a
$6,500 qualified direct transfer, $4,000 of unused deducted contributions,
and zero current deducted contributions. Verify the $2,500 exclusion
and preserve the printed statement and owner worksheet. A documented
amendment to zero unused contributions should receive fresh review before
the $6,500 exclusion is used. Check the same facts after replacing the
named owner, editing the birth date, and retaining a negative answer to
the direct-transfer question. Larger and other special cases remain in
their current qualification scopes. [2026 Form 1099-R instructions](https://www.irs.gov/instructions/i1099r) ·
[Internal Revenue Code §408(d)(8)](https://uscode.house.gov/us/usc/119-142/t26/s408/).

## November 25 Social Security excess repayment review

Independently check one 2026 single resident with one SSA-1099. Use
$1,000 in Box 3, $4,000 in Box 4, −$3,000 in Box 5, and $37.25 in
Box 6. The taxpayer confirms no earlier-year lump-sum payment and no
separate repayment of earlier-year income. Verify zero taxable benefits,
skipping Worksheet 1, retaining $37.25 withholding, and no repayment
deduction or credit. Repeat with −$0.01 and −$3,000.01, an additional
statement, and a nonzero prior-year government-payment repayment. The
larger and multi-source cases still need their own reviewed methods.
Final annual form output and independent tax approval remain open.
[Final Publication 915, page 16](https://www.irs.gov/pub/irs-prior/p915--2026.pdf#page=16) ·
[26 U.S.C. §1341](https://uscode.house.gov/us/usc/119-136/t26/s1341/).

## November 25 California household payroll review

Independently calculate Schedule H Worksheet 2 for one 2026 California
household employee paid $10,000 in cash. Original records show $7,000
subject to both FUTA and California unemployment tax, $378 in total
allowable credit before the reduction, and no late contributions. Check
the $105 California reduction, $273 allowable credit and $147 net FUTA.
Check explicit zero overlap, a missing or excess overlap, and two
California rate periods whose eligible totals are summed before rounding.
For payroll across states or with additional FUTA-eligible employees,
review the employee-level allocation before implementing those cases.
The final Schedule H and qualified review are still needed for filing.
[Final 2026 Form 940 Schedule A](https://www.irs.gov/pub/irs-pdf/f940sa.pdf#page=2) ·
[Draft Schedule H Worksheet 2](https://www.irs.gov/pub/irs-dft/i1040sh--dft.pdf#page=11).

## November 25 Pennsylvania dependent care for Head of Household

Independently review a full-year Pennsylvania resident with $74,000 of
wages, $2,500 of Pennsylvania withholding and $1,800 of qualifying care
expenses. Verify that the same child under 13 shared the taxpayer's
Pennsylvania main home for the entire year, and that the taxpayer paid
more than half the eligible upkeep from their own funds. Use documented
household costs of $12,000 and separate original payments of $5,999.99,
$6,000.00 and $6,000.01 to check the strict boundary. For the last case,
check the basic $24,150 standard deduction, the $2,966 conservative
federal liability floor after reserving the full one-child credit, the
$630 projected federal care credit, $360 Pennsylvania care credit and
$588 state draft refund. Confirm the actual federal claim and final
Pennsylvania instructions before approving a filing transfer.
[IRS household costs worksheet](https://www.irs.gov/publications/p501#en_US_2025_publink1000220787) ·
[Federal 2026 adjustments](https://www.irs.gov/irb/2025-45_IRB) ·
[Pennsylvania conformity guidance](https://www.pa.gov/agencies/revenue/resources/tax-law-policies-bulletins-notices/tax-cuts-and-jobs-one-big-beautiful-bill-acts).

## November 25 Pennsylvania dependent-care draft review

Independently confirm the 2026 Pennsylvania Schedule DC amount for a
full-year Pennsylvania resident with $74,000 of sole W-2 wages, $2,500 of
Pennsylvania withholding and $1,800 paid by the taxpayer to an unrelated
provider for care of one qualifying child under 13. The taxpayer is single,
ineligible for Head of Household, uses the base standard deduction, had
no employer assistance or reimbursement, and claims the same expense on
the federal return. Review the documented dependency and provider
exclusions, the current federal 35% projection, the conservative $3,600
liability floor after the one-child reserve, and the resulting frozen-rate
Pennsylvania credit of $360 and draft refund of $588. Also review the
$75,001 wages and $4,000 paid case, which caps expenses at $3,000 and
produces a $1,020 federal projection and $600 Pennsylvania credit.
[Federal provider exclusions](https://www.ecfr.gov/current/title-26/section-1.21-4) ·
[2022 Form 2441](https://www.irs.gov/pub/irs-prior/f2441--2022.pdf) ·
[Pennsylvania conformity guidance](https://www.pa.gov/agencies/revenue/resources/tax-law-policies-bulletins-notices/tax-cuts-and-jobs-one-big-beautiful-bill-acts).

Review the final 2026 publications and confirm the actual federal claim,
required attachments and Pennsylvania form transfers before admitting a
filing case. Record the reviewer, review date, authority and approved
expected outputs in the launch evidence.

## November 25 Form 1099-DA identified-lot review

Review a 2026 broker-reported covered sale for $10,000 on June 1.
The statement reports a short-term January 15, 2026 acquisition and
$9,000 basis. Before the sale date, the taxpayer's records identified
the actual January 15, 2025 lot in the same custody account, with
$6,000 basis and the exact units sold. Verify that Notice 2026-20 makes
that timely identification control with no conflicting broker order
or transitional basis dependency. Independently confirm draft Form 8949
Part II Box J, columns (b), (e), (f) and (g), and the $4,000 long-term
gain. The candidate evidence expects the actual date, reported $9,000
basis, code BT and +$3,000 adjustment. Confirm final federal and state
transfers when the annual forms and instructions are available.
[IRS Notice 2026-20](https://www.irs.gov/irb/2026-15_IRB#NOT-2026-20) ·
[2026 issuer instructions](https://www.irs.gov/instructions/i1099da) ·
[Current final Form 8949 instructions](https://www.irs.gov/instructions/i8949) ·
[2026 draft Form 8949](https://www.irs.gov/pub/irs-dft/f8949--dft.pdf).

## November 25 Form 1098-VLI review

Use a fictional ordinary vehicle purchase with Box 1 of $900.25, of
which someone else paid $300 directly to the lender. Confirm the
borrower's $600.25 unreimbursed interest and a $50 C/E/F deduction from
that same amount, leaving $550.25 before Schedule 1-A rounding, caps
and phaseout. Verify the effect of a separately documented current-year
reimbursement, and confirm that Box 5 instead requires prior-year
deduction and recovery evidence. Compare a $100 prior-year refund paid
in cash with the same amount actually applied to accrued 2026 interest
on the same loan. For the credit case, the borrower made $800 in other
eligible 2026 payments and the lender reported $900 in Box 1 and $100
in Box 5. The candidate expects $900 before ordinary limits and no
separate recovery income when every prior deduction and carryforward
is confirmed zero. Verify the treatment under the taxpayer's accounting
method. Hold a bookkeeping-only, prepaid, principal, mixed or
third-party credit. Establish that the borrower made and bore the
recovered payment. Verify prior Schedule 1-A, business
and other deduction or carryforward history for the same recovered
interest, including any filed amendments. Review
whether §111 excludes recovery when there was no prior deduction and how
to establish the taxable portion when a deduction reduced prior tax.
The November 24 draft reaches Schedule 1 line 8z for taxable recoveries.
The final Schedule 1, Schedule 1-A and Form 1040 transfers still require
qualification.
[Final recipient instructions](https://www.irs.gov/pub/irs-pdf/f1098vli.pdf#page=4) ·
[Final issuer instructions](https://www.irs.gov/instructions/i1098vli) ·
[26 CFR §1.163-16(c)(2)](https://www.ecfr.gov/current/title-26/section-1.163-16#p-1.163-16(c)(2)) ·
[26 U.S.C. §111](https://uscode.house.gov/us/usc/t26/s111/) ·
[2025 lender reporting transition](https://www.irs.gov/irb/2025-45_IRB#:~:text=SECTION%203.%20TRANSITIONAL%20GUIDANCE) ·
[November 24 draft instructions](https://www.irs.gov/pub/irs-dft/i1040gi--dft.pdf#page=97).

## November 25 Schedule 3-A first-claim review

Use a fictional amended return with an earlier nonrefundable child
credit, newly refundable ACTC, and a different covered credit first
claimed on the amendment after the filer becomes eligible. Confirm which
claim date governs each credit and how to compute the adjustment when
line 6 includes both outcomes. Also verify whether a prior-year
nonrefundable adoption carryforward alone starts the current year's
first-claim clock. The isolated draft worksheet holds these positive
benefits pending final authoritative instructions and independent review.
[November 24 draft instructions](https://www.irs.gov/pub/irs-dft/i1040gi--dft.pdf#page=124).

## November 25 federal source facts for independent tax review

Compare two $500.01 federal extension payments recorded on the same day
for 2026. Check one repeated processed payment against two distinct
processed payments, and verify the date, tax year and annual form line
once final IRS instructions are published. A confirmation number from
Direct Pay identifies the submission. Check processed status in the
taxpayer's records. For a single borrower's qualifying 2020 acquisition
loan with $40,000 in Box 1 and $900,000 in Box 2, independently derive
Schedule A line 8a using a verified $900,000 maximum, then a lender's
separately documented $750,000 annual average. Confirm the hold when
the $750,000 is entered as a maximum. [Source and fixtures](upgrade-2026-progress.md#november-25-federal-taxpayer-source-reconciliation).

## November 25 Ohio traditional school levy review

Use a fictional single adult with no dependents or claimability, one actual
full-year Ohio residence in Talawanda CSD, verified W-2 wages as the only
income and a whole-dollar election. Derive the exemption, taxable school
income and exact and rounded pre-credit levy separately for wages of
$2,399, $2,449, $2,450, $40,000, $40,001, $80,000, $80,001,
$499,999 and $500,000. Record the statutory basis and the published
district rate before comparing with the draft. Review the final SD 100
form and payment or credit transfers when published.
[Traditional tax base](https://codes.ohio.gov/ohio-revised-code/section-5748.01/1-1-2026) ·
[Exemption statute](https://codes.ohio.gov/ohio-revised-code/section-5747.025/9-30-2025) ·
[Enacted H.B. 96](https://publicfiles.ohiosos.gov/free/publications/SessionLaws/136/136-HB-096-part-33.pdf) ·
[2026 district schedule](https://dam.assets.ohio.gov/image/upload/tax.ohio.gov/employer_withholding/2025-2026%20NYP%20Updates/School_Districts_2026.pdf).

## November 25 Ohio refundable jobs credit review

Use a fictional direct individual on a calendar-year Ohio 2026 return.
Review an original, unrevoked development department certificate for
$7,250.49, issued February 15, 2027. In separate cases, vary the underlying
agreement among a job-creation award under section 122.17(B), a former
section 122.171(B)(3) agreement granted December 31, 2013 for tax years
2013–2027, and a current nonrefundable retention award. Derive which amounts
are refundable and the deemed payment date. In separate controls, change
the stated amount to certified zero, mismatch the certificate holder, or
date the 2026 annual certificate December 31, 2026. Verify the scope and
document each decision before comparing with the draft. Use the final
2026 Ohio form and instructions for any line transfer when available.
[Ohio refundable credit statute](https://codes.ohio.gov/ohio-revised-code/section-5747.058) ·
[Ohio job creation statute](https://codes.ohio.gov/ohio-revised-code/section-122.17) ·
[Former Ohio retention statute](https://codes.ohio.gov/ohio-revised-code/section-122.171/9-17-2014) ·
[Ohio forms](https://tax.ohio.gov/individual/get-a-form).

### Elected job creation award for one direct owner

Independently derive the credit for a fictional single Ohio filer who
directly owns part of a calendar-year partnership. Reconcile the entity's
original certificate, its submitted annual report electing pass-through
treatment for the same award, and the owner's documented share. Each
record must cover January 1 through December 31, 2026. Check the Ohio
IT K-1 if the entity issued one and verify that the same portion was
unclaimed by the entity and on any other return. The candidate covers
ordinary on-time submissions.

Give the owner 40% capital ownership and 25% of the documented income
or profit distributions. Independently calculate the apportioned credit
from certified totals of $5,801.96 and $5,802.00, the deemed payment date,
and the reporting amounts if whole-dollar rounding applies. Repeat with
a fractional-cent share, a different owner or period on the statement,
a missing election, conflicting share documentation, and duplicate
use. Record expected amounts and reasons before inspecting the draft
worksheet. The final 2026 form, its instructions, and qualified human
review are required before any line transfer is approved.
[Ohio job creation statute](https://codes.ohio.gov/ohio-revised-code/section-122.17) ·
[Ohio annual reporting rule](https://codes.ohio.gov/ohio-administrative-code/rule-122:7-1-07) ·
[Ohio refundable credit statute](https://codes.ohio.gov/ohio-revised-code/section-5747.058) ·
[Ohio rounding statute](https://codes.ohio.gov/ohio-revised-code/section-5703.055) ·
[Ohio CAT rule](https://codes.ohio.gov/ohio-administrative-code/rule-5703-29-22) ·
[2026 Ohio draft guidance](https://tax.ohio.gov/individual/who-must-file/whats-new).

## November 24 Form 4137 review

For one 2026 primary taxpayer, the first employer has $183,000 in
W-2 Box 3, $1,000 in Box 7, $0 in Box 8, and $2,018 in received cash
and charge tips. Its verified diary has $18 in one month that was
unreported and below the reporting threshold. The second employer
has $0 in Box 3, $200 in Box 7, $0 in Box 8, and $1,200 in received
tips. The diaries confirm $1,000 and $200 reported to the respective
employers with no reporting adjustments. Confirm the employer
columns and lines 2 through 13, then
increase the first employer's Box 3 to $183,500 and repeat. Compare
a second copy of a wage-only W-2 and a linked W-2 with a conflicting
Box 12 code TP. Confirm the facts needed before either source can be
used and identify any calendar-year reporting adjustment.

Use the final published form to check the printed Form 1040 line 1c
and Schedule 2 line 16a destinations. Final annual companions and
independent human expected amounts are required for qualification.
[Final 2026 Form 4137](https://www.irs.gov/pub/irs-prior/f4137--2026.pdf) ·
[2026 W-2 instructions](https://www.irs.gov/instructions/iw2w3) ·
[Worksheet and cases](upgrade-2026-form-4137-final-source.md).

## November 24 pension and Schedule B review

For the 2025 pension case, review a dated original non-IRA distribution
with $6,000 in Box 1, $125 of federal withholding, and Code 1 or 7.
Compare unchecked and checked Box 2b when Box 2a is blank. Repeat with
an explicit zero in Box 2a and then with a $1,200 Box 5 amount while
Box 2a stays blank. Identify the evidence needed to distinguish actual
nontaxable cost recovery from other amounts reported in Box 5. Derive
Form 1040 lines 5a, 5b and 25b, and the applicable Form 5329 result.
The engine holds the blank-amount gross fallback for the confirmed
ordinary case. The separately documented 2025 Box 5 treatment still
needs qualified review.
[2025 payer instructions](https://www.irs.gov/pub/irs-prior/i1099r--2025.pdf#page=11) ·
[2025 Form 1040 instructions](https://www.irs.gov/pub/irs-prior/i1040gi--2025.pdf#page=28) ·
[Pension fixtures](../tests/engine/federal-pension-box2a-2025.test.ts).

For the standalone 2026 Schedule B worksheet, use two ordinary interest
originals of $1,125.25 and $475.24 and two ordinary dividend originals of
$820.80 and $780.80. The taxpayer has confirmed No to both applicable
foreign account and trust questions. Derive exact and printed lines 2,
4 and 6. Compare an exact $1,500.00 category with an exact $1,500.01
category and confirm the treatment of the conditional follow-up fields.
Identify the supported way to present any case where the individually
rounded rows disagree with the independently rounded exact total. The
internal candidate holds that display conflict. Final annual Form 1040
materials are still needed for the transfer review.
[Final 2026 Schedule B](https://www.irs.gov/pub/irs-prior/f1040sb--2026.pdf) ·
[Final Schedule B instructions](https://www.irs.gov/pub/irs-pdf/i1040sb.pdf) ·
[Standalone worksheet and fixtures](upgrade-2026-schedule-b-final-source.md#standalone-ordinary-review-candidate).

## November 24 payment and dependent TIN review

Derive the federal cash-year Schedule A line 5a amounts and the separate
state or district return-year amounts at exact cents before comparing
rounded form lines. These synthetic originals await qualified review.
[2025 Schedule A instructions](https://www.irs.gov/pub/irs-prior/i1040sca--2025.pdf#page=3).

- Paired Pennsylvania separate PA-40s on one joint federal return
  (`f84a7000`). Primary and spouse have $50,000 and $30,000 of wages and
  $1,535 and $921 of PA withholding. The primary has separate $100.25 and
  $99.25 estimates on April 15 and June 16, 2025, a $50.50 refund elected
  on the filed 2024 return and still applied to the 2025 account, and a
  $75.50 extension payment on April 15, 2026. The spouse has an $80.49
  estimate on April 15, 2025, and no carry or extension. Derive each
  owner's PA payment lines and the joint federal deduction. Unreconciled
  transfers and competing generic payment entries stay held.
  [Paired fixture](../tests/fixtures/pa-married-payments.ts) ·
  [2025 PA-40 instructions](https://www.pa.gov/content/dam/copapwp-pagov/en/revenue/documents/formsandpublications/formsforindividuals/pit/documents/2025/2025_pa-40in.pdf).
- Individual Pennsylvania (`8dbe349d`). Use $50,000 wages, $120 interest
  and $1,539 PA withholding. The filed 2024 PA-40 election and complete
  2025 account both document $25.25 applied with no reversal. Repeat with
  estimates of $100 on April 15, 2025 and $50 on January 15, 2026. Compare
  a matching $25.250 mirror with a $25.24 conflict. Payments on a prior
  return balance still require their separate dated records.
  [Individual fixture](../tests/guided-interview/guided-pa-estimates-schedule-a.test.ts).
- Ohio IT 1040 (`f1abf676`). Use $60,000 wages and $2,000 Ohio withholding,
  a $250.25 election on the filed 2024 return, and $200.25 proved applied to
  2025. In a separate case with $1,200 withholding, the $31.25 receipt
  documents $17 applied to income-tax principal. Compare December 31, 2025
  with January 2, 2026. A gross-only in-year extension and a balance
  without verified principal remain held for Schedule A.
  [Ohio fixtures](../tests/guided-interview/guided-ohio-prior-credit-schedule-a.test.ts) ·
  [2025 Ohio IT 1040 instructions](https://dam.assets.ohio.gov/image/upload/v1767095693/tax.ohio.gov/forms/ohio_individual/individual/2025/it1040-booklet.pdf).
- Ohio SD 100 (`18a8517c`). Use $80,000 wages and $3,000 Ohio withholding.
  Hillsdale LSD 0302 has $600 of separate school withholding and four
  independently confirmed $100 estimates dated April 15, June 16,
  September 15, 2025 and January 15, 2026. In the prior-refund case use
  $1,100 school withholding, zero estimates, $125 elected from 2024 and
  $100 verified applied. In the estimates case, add a separate IT 1040
  receipt for $100 on April 15, 2025, then reuse its confirmation across
  accounts as the conflict control. Unverified and unsupported methods
  stay held.
  [SD 100 fixtures](../tests/guided-interview/oh-sd-100-federal-schedule-a.test.ts) ·
  [2025 SD 100 instructions](https://dam.assets.ohio.gov/image/upload/v1767095693/tax.ohio.gov/forms/ohio_individual/individual/2025/it1040-booklet.pdf#page=58).
- Dependent timely TIN (`b437f058`). Use a 2025 single filer with $50,000
  wages, one verified dependent student on both claims and $4,000 of
  otherwise qualifying AOTC expenses with zero prior claims. Compare
  confirmed issuance by the return due date, including extensions, for
  the Form 8863 claim with an explicit negative timely-TIN answer for the
  active ODC claim. For the reverse case, assume a qualifying ITIN or ATIN
  application by the due date with actual issuance after it. Derive both credit
  treatments independently. LLC, 2026 and cases lacking an explicit
  same-dependent conflict remain outside this reconciliation.
  [2025 Form 8863 instructions](https://www.irs.gov/pub/irs-prior/i8863--2025.pdf#page=1) ·
  [2025 Schedule 8812 instructions](https://www.irs.gov/pub/irs-prior/i1040s8--2025.pdf#page=2).

## November 24 charitable cash and tangible property

Independently derive Schedule A treatment for a $70 cash payment with
a $40 fundraising dinner benefit and a separately documented long-term
painting with $500 fair market value and $100 adjusted basis donated to
a university. Compare an immediate sale to fund education with the
university's documented use of the painting in its teaching collection.
Verify the contribution values, percentage categories, support for the
donee-use evidence and 2026 form transfers against the final instructions.
[IRS Schedule A instructions](https://www.irs.gov/instructions/i1040sca) ·
[IRC §170](https://uscode.house.gov/us/usc/t26/s170/) ·
[Publication 526](https://www.irs.gov/publications/p526).

## November 24 Pennsylvania and Ohio unemployment originals

Independently derive each expected result from the documented synthetic
originals and check the final 2026 form destinations once published.

- Pennsylvania. Start with $75,000 in annual W-2 wages. Use $75,000,
  $39,000 and $9,000 of Pennsylvania wages for the full-year resident,
  part-year resident and nonresident cases. Add one qualifying government
  Form 1099-G with $2,600.25 in Box 1 and $260.02 in federal withholding.
  Derive Pennsylvania taxable compensation, Schedule SP eligibility
  income and tax for each case. Compare each result with the same wages
  alone. [61 Pa. Code §101.6(c)(4)](https://www.pacodeandbulletin.gov/secure/pacode/data/061/chapter101/s101.6.html) ·
  [Pennsylvania Schedule SP guidance](https://www.pa.gov/agencies/revenue/resources/tax-types-and-information/personal-income-tax/tax-forgiveness).
- Ohio. Start with $50,000 in annual W-2 wages and $1,000 of gross Box 1
  from an Ohio agency. Assign the $600 June 30 receipt and $400 July 1
  receipt for a taxpayer moving into Ohio July 1, with $30,000 of Ohio
  wages. Repeat for a full-year nonresident with $10,000 of Ohio wages.
  Derive adjusted gross income, the IT NRC amounts and credit, and the
  resulting tax and refund with $1,000 in actual W-2 Ohio withholding.
  [Ohio R.C. 5747.20](https://codes.ohio.gov/ohio-revised-code/section-5747.20) ·
  [Ohio unemployment guidance](https://tax.ohio.gov/help-center/faqs/income-allocation-of-compensation-wages-stock-options-etc).

## November 23 short accounting-period review

The guided draft now retains the actual dates for a living single filer
changing between regular month-end accounting periods. The calculator
still withholds whole-return amounts. A qualified reviewer should derive
independent expected regular tax and Form 6251 results from the same
short-period dates and source records. Start with a calendar-year filer
who has approval to switch to a June 30 year end. The short period is
January 1 through June 30, 2026, with $30,000 in ordinary wages and no
other income, deductions or credits. Confirm the wage-only result,
the separate minimum-tax calculation, and how the twelve-month relief
procedure differs from the ordinary method. Record the applicable rounding
and form instructions before qualifying any output.
[26 USC §3](https://uscode.house.gov/us/usc/t26/s3/) ·
[26 USC §63(c)(6)](https://uscode.house.gov/us/usc/t26/s63/) ·
[26 USC §443](https://uscode.house.gov/us/usc/t26/s443/) ·
[26 CFR §1.443-1](https://www.ecfr.gov/current/title-26/section-1.443-1).

The retrospective payroll worksheet can exercise the wage-only case
using January 1 and June 30 pay records that total $30,000 and July 1
and December 31 records that total $40,000. Calendar W-2 Boxes 1 and 2
are $70,000 and $7,000. Confirm the two exact reconciliations, the
June 30 unrestricted availability case when collection occurs July 1,
and the application of §31(a)(2) to withholding. For a short return due
before the annual W-2 arrives, review the alternative private candidate
that reconciles a complete dated payroll ledger against a separate original
employer cutoff summary for the exact short period. Evaluate whether the
records and cutoff would support the candidate's tax bases and current
filing instructions.
[26 USC §31](https://uscode.house.gov/us/usc/t26/s31/) ·
[26 CFR §1.451-2](https://www.ecfr.gov/current/title-26/section-1.451-2).

### Minimum-tax and later relief cases for the reviewer

Use the same dates and living single filer. For each minimum-tax case,
substitute $100,000 in wages and add a synthetic Form 1099-INT with the
same amount in Boxes 8 and 9. The entire tax-exempt amount is specified
private activity bond interest. There is no premium amortization,
foreign tax credit, other adjustment or other income. Ordinary wage
income is unchanged across each pair.

| Boundary to exercise | Cents retained below | Cents retained above | Whole-dollar input below | Whole-dollar input above |
| --- | ---: | ---: | ---: | ---: |
| 26% to 28% AMT rate | $67,299.99 | $67,300.01 | $67,299 | $67,301 |
| AMT exemption phaseout starts | $149,999.99 | $150,000.01 | $149,999 | $150,001 |
| AMT exemption is exhausted | $240,099.99 | $240,100.01 | $240,099 | $240,101 |

Independently record regular tax, short-period AMTI, annualized AMTI,
the exemption, tentative minimum tax before and after the short-period
fraction, the regular tax subtraction and the final Schedule 2 transfer.
Record where cent precision ends and which final Form 6251 line or
attachment carries each value. These pairs are proposed source inputs
with expected amounts still pending qualified review. The engineering
worksheet's 2026 wage-only result is $7,912 annual regular tax and $3,956
after proration. The worksheet reports zero tentative minimum tax for
that case. Qualified review of the source facts and form treatment is
still pending.
[26 USC §55](https://uscode.house.gov/us/usc/t26/s55/) ·
[26 USC §443(d)](https://uscode.house.gov/us/usc/t26/s443/) ·
[Rev. Proc. 2025-32, §4.10](https://www.irs.gov/irb/2025-45_IRB) ·
[Form 1099-INT Boxes 8 and 9](https://www.irs.gov/instructions/i1099int) ·
[2026 draft Form 6251 instructions](https://www.irs.gov/pub/irs-dft/i6251--dft.pdf).

For twelve-month relief, return to the $30,000 wage-only short period.
Compare a taxpayer with no income from July through December and one
with $120,000 of wages in those months. Both remain in existence through
December 31, 2026, and the later wages belong to the next tax period.
Repeat both cases with $230,000 of specified private activity bond
interest in the short period, reported in Boxes 8 and 9, and no other
preference or adjustment. The second pair exercises an AMT liability.
For each case, independently derive the initial short-period tax, both
statutory comparison amounts and any reduction. Record the supporting
records and claim procedure. Confirm how the separate §443(d) tentative
minimum tax enters the comparison before qualifying a relief calculation.
[26 USC §443(b)(2) and (d)](https://uscode.house.gov/us/usc/t26/s443/) ·
[26 CFR §1.443-1(b)(2)](https://www.ecfr.gov/current/title-26/section-1.443-1).

## November 23 Form 8960 and Section 68

Resolve whether the 2026 Section 68 reduction allocated to NIIT follows
the existing regulation's lesser-of method or the proportional worksheet
in the IRS draft. The regulation cites former §68(c). Independently derive
the line 9 and 10 deductions and NIIT for a single filer with $1.6 million
of wages, $400,000 of interest, $75,000 of allowed investment interest,
$70,000 of allowed charity and $10,000 in capped SALT. Of the SALT, $2,000
is properly allocable to investment income. Resolve the draft's 0.054
worksheet factor against the statutory 2/37 and document the controlling
authority and final form revision.
[26 USC §68](https://uscode.house.gov/us/usc/t26/s68/) ·
[26 CFR §1.1411-4(f)(7)](https://www.ecfr.gov/current/title-26/section-1.1411-4) ·
[IRS draft example and worksheet](https://www.irs.gov/pub/irs-dft/i8960--dft.pdf#page=20).

## November 23 Social Security and Marketplace review

Independently derive the current-year Social Security results for the
married-separate example in final 2026 Publication 915. Also check how the
earlier year's cohabitation answer changes Worksheet 2 for a lump-sum
payment and when that earlier year's answer is immaterial.
[2026 Publication 915](https://www.irs.gov/pub/irs-prior/p915--2026.pdf).

Independently derive monthly Form 8962 columns for an ordinary one-policy
return when original Form 1095-A column A is zero and the taxpayer has
proof of payment by the unextended filing deadline. The fictional case has
$600 paid, a $600 confirmed benchmark, zero advance credit, $31,300
household MAGI and a tax family of one. Check the treatment of any
original advance credit and verify the calculation against the final 2026
instructions when available.
[2025 instructions](https://www.irs.gov/instructions/i8962) ·
[2026 draft](https://www.irs.gov/pub/irs-dft/i8962--dft.pdf) ·
[26 CFR §1.36B-3](https://www.ecfr.gov/current/title-26/section-1.36B-3).

## November 23 disability pension review

Independently derive the federal classification and Form 1040 transfer for
one single taxpayer's sole 2026 employer disability pension payment on
July 31, one day before the plan’s documented minimum retirement date.
The fictional Code 3 statement has $12,000.45 in Box 1, $9,000.25 in
determined Box 2a and $900.15 in Box 4. Check the one-day boundary, the
taxable amount, early-distribution additional tax and the withholding
transfer. For a retired public safety officer who elects the §402(l)
premium exclusion, verify the qualifying public safety role and retirement
reason, the same employer's eligible governmental plan and the election
after separation. Tie the insurer, policy and covered person to dated
payment records and the distribution. Record the payer route and check
the statutory attestation for premiums paid by the officer. Reconcile
the year's applicable plans, cap and medical deductions. Verify the annual
reporting fields once final instructions are available.
[2026 Form 1099-R](https://www.irs.gov/pub/irs-prior/f1099r--2026.pdf) ·
[Publication 525](https://www.irs.gov/publications/p525) ·
[Publication 575](https://www.irs.gov/publications/p575).

For the joint control, independently derive the transfers for two
eligible officers with $10,000 of otherwise taxable retirement income
and $2,500 of qualified premiums each. One receives a below-minimum-age
disability pension and the other an ordinary pension. Also verify the
owner's shared cap across the two reporting lines and the evidence
required for same-employer plan pooling under §402(l)(3)(B). The current
matched-statement calculation requires actual spouse and owner data.
[26 USC §402(l)](https://uscode.house.gov/us/usc/119-124/t26/s402/) ·
[IRS Internal Revenue Manual 21.6.6.2.29](https://www.irs.gov/irm/part21/irm_21-006-006r).

For the nonjoint control, independently derive line 5b for $2,500 in
verified premiums tied to a $10,000 city pension with zero taxable
income and a separate $10,000 fully taxable private pension. Check the
same facts when $1 of verified premiums applies to an otherwise taxable
eligible statement. Resolve contract and administrator identity before
accepting a positive claim whose Simplified Method group contains
conflicting payer TINs. Review any claim that depends on the statutory
same-employer aggregation with the full eligible-plan records.
[26 USC §402(l)](https://uscode.house.gov/us/usc/119-124/t26/s402/) ·
[IRS Publication 575](https://www.irs.gov/publications/p575).

## November 22 handoffs for independent qualification

OpenAI schedules the existing GPT-5 mini baseline for December 11,
2026 shutdown. Record the original comparator's actual availability at
rehearsal time. Google lists both selected Gemini model entries publicly.
Account access and independently reviewed generation evidence remain
required. [Provider catalog and lifecycle evidence](upgrade-2026-progress.md#november-22-provider-catalog-and-retirement-check).

For Form 8606, independently derive the printable ratio and amounts
on lines 10 and 12–15c for $9,999 of prior ordinary IRA basis, a
$10,000 Code 7 distribution and zero year-end IRA value. Compare with
an otherwise equivalent $999,999 basis and $1,000,000 distribution.
Record how any rounding affects basis conservation and the Form 1040
line 4b transfer. [Form 8606 specimen and official source](upgrade-2026-progress.md#november-22-form-8606-native-ratio-precision).

For Form 8880, independently derive line 4, the credit and Schedule 3
transfer for a 2026 single filer with a $2,000 Roth contribution, a
fully taxable $500 Code 7 traditional IRA distribution in 2025, and an
otherwise applicable 10% rate. Verify the exclusion and completeness
questions across the full testing period. The internal specimen accepts
this one cohort with matched issuer records. The guided worksheet
accepts the same optional source evidence, and manual aggregate answers
remain available. Other positive review PDF cases remain held.
[Final 2026 Form 8880, line 4](https://www.irs.gov/pub/irs-prior/f8880--2026.pdf) ·
[Source-backed specimen evidence](upgrade-2026-progress.md#november-22-form-8880-prior-year-ira-receipt).

For Form 8889, independently derive the exact and printable line 16
amounts for an ordinary Code 1 distribution of $500.49, including
$499.50 of actual qualified expenses and no contributions. Record how
the chosen presentation reconciles lines 14c, 15 and 16 and the
Schedule 1 transfer. The current candidate holds the conflicting
whole-dollar display.
[Form 8889 regression and official form](upgrade-2026-progress.md#november-22-form-8889-displayed-line-reconciliation).

For student-loan interest, independently derive Schedule 1 line 21 for
a single filer with $50,000 MAGI and an actual $1,275.80 current-year
interest payment. Check the current-year zero case and the rule when
someone actually claims the borrower as a dependent. Confirm the
joint-return dependency treatment and what happens when current
Adjustments and Credits answers disagree.
[Student-loan regression and authority](upgrade-2026-progress.md#november-22-student-loan-annual-payment-and-dependency).

For Pennsylvania, independently reconcile a fictional original account
receipt for a $100 estimated payment dated April 15, 2025 against
saved drafts of $100 and $100.01. Confirm the estimated-payment line
and duplicate handling in each implemented single-filer residency
method. Record any discrepancy separately from the app's same-date,
same-amount evidence check.
[Pennsylvania regression and official instructions](upgrade-2026-progress.md#november-22-pennsylvania-saved-estimate-navigation).

AMD64 timing and ARM64 recovery are now bound to application `c6ea35ac`.
The earlier strict AMD64 browser qualification is still failed.
[AMD64 timing](https://github.com/utilityfueled/tax-engine/actions/runs/45074918225) ·
[ARM64 recovery](https://github.com/utilityfueled/tax-engine/actions/runs/45075193188).

## Current external inputs — November 21

Reviewed commits are pushed directly to `main` after verifying the
installed Preview-only build guard. Production deployment still
requires authorization.

For the duplicate-name Form 8995-A fixtures, a qualified reviewer should
independently derive each Line 15 amount, sum the components on Line 16,
verify the Line 39 transfer to Form 1040 and identify the source evidence
that resolves an ambiguous Part IV election. Record the worksheets,
citations, applicable year and review date before annual qualification.
[Form 8995-A fixtures and authorities](upgrade-2026-progress.md#november-23-form-8995-a-business-source-matching).

The Form 8863 worksheet review also needs the 2026 matched-spouse identity
fixtures. Review evidence for the return claimant, the student’s TIN and
each independent yes/no answer before accepting a credit in the annual gate.
[Form 8863 fixtures and authorities](upgrade-2026-progress.md#november-23-education-student-identity-and-ohio-render-verification).

Add the Form 2441 living-apart worksheet and Form 8839 child identity cases to
the independent review. For adoption, review how applicants substantiate
multiple domestic attempts to adopt one child, including different child
identifiers, missing identifiers, prior-year coordination and the IRS
examples involving twins. Reviewed support needs a worksheet associating
expenses with each intended adoption before applying the per-child limits.
[Form 2441 and 8839 source fixtures](upgrade-2026-progress.md#november-23-dependent-care-and-adoption-source-facts) ·
[IRS Form 8839 instructions, Attempted Adoptions of U.S. Children](https://www.irs.gov/instructions/i8839).

Pennsylvania's REV-276 permits an extension payment by the original due
date. The ordinary and separate-owner married 2025 paths can report earlier
extension receipts on PA-40 Line 16 when the taxpayer has independently
established no estimated-tax interest. The 2026 state-only draft requires
withholding to cover the full tax independently and a reconciled refund
disposition. For any early extension receipt that could affect an existing
underpayment, independently derive when Department application of that
receipt changes REV-1630 interest and distinguish that treatment from late
estimated payments. That dated method and the final 2026 form review remain
open. [Pennsylvania filing instructions](https://www.pa.gov/content/dam/copapwp-pagov/en/revenue/documents/formsandpublications/formsforindividuals/pit/documents/2025/2025_pa-40in.pdf) ·
[REV-276](https://www.pa.gov/content/dam/copapwp-pagov/en/revenue/documents/formsandpublications/formsforindividuals/pit/documents/2025/2025_rev-276.pdf) ·
[REV-1630](https://www.pa.gov/content/dam/copapwp-pagov/en/revenue/documents/formsandpublications/formsforindividuals/pit/documents/2025/2025_rev-1630.pdf).

| Input still needed | Specific review material and deliverable |
| --- | --- |
| Qualified independent tax reviewers | Derive and record independent worksheets, authority, findings and dated decisions for the [original nine-case assignment](upgrade-2026-nov14-human-tax-review.md), [five-method supplement](upgrade-2026-human-tax-five-method-supplement-46a95320.md), [AI/partial-interest source supplement](upgrade-2026-human-ai-partial-supplement-8a31d8ae.md), [state/guide supplement](upgrade-2026-human-state-guide-supplement-e014f390.md), [goodwill/PA supplement](upgrade-2026-human-goodwill-pa-supplement-1360b9cb.md) and [November 19 territory, Ohio, mortgage and pension supplement](upgrade-2026-human-territory-ohio-resident-20261119.md), including their linked earlier packets. All human assignments remain unfilled. |
| Independent AI case and output reviewers | Follow the [case review instructions](ai-evaluation-executor.md#independent-case-review) for all 240 draft cases, preserving the 160/80 partition and provenance. The offline validator checked the untouched pack and reports zero completed reviews. Repeated live qualification and independent response assessments remain open. |
| Independent security/privacy review and advisory disposition | Deferred at owner direction. Completion still requires documented review of the exact artifacts and staging evidence, with accountable owners, remediation or evidence-backed acceptance and expiry. [Advisory ledger](upgrade-2026-advisory-refresh-20261114.md). |
| Google project/model access | Establish authorized project access for the selected Gemini profile and available baseline through a secure configuration path. [Current public catalog observations](upgrade-2026-provider-catalog-20261117.md) do not establish Google entitlement or generation qualification. |
| Applicable final 2026 annual material | Obtain each required published revision, then pin and qualify the maps, transfers and enabled scenarios. The [bounded official recheck](upgrade-2026-official-source-refresh-20261117-continuation.md) does not establish global absence or qualify drafts. |
| Runtime verification | Qualify the strict browser suite on the exact release image at the existing deadlines. On `9df3b108`, all 11 local checks, full GitHub CI, Docker and managed Chromium passed. Strict AMD64 passed 635 with 15 failures, and native ARM64 passed 641 with nine failures. Each retained five existing skips. Image smoke, isolated recovery and independent archive verification passed. AMD64 produced both candidate-bound SBOM formats. Strict browser qualification remains open. [AMD64](https://github.com/utilityfueled/tax-engine/actions/runs/45248565507/job/137951759372) · [Native ARM64](https://github.com/utilityfueled/tax-engine/actions/runs/45249178673/job/137962428976). |
| Stripe Sandbox checkout and credits | The bound `522cf4b1` test-mode Preview created one real Sandbox Session for the $19 monthly Starter line. Stripe confirmed an attached test customer and the configured return URLs. The landing page displayed Starter and $19, and its Back link reached the exact cancel URL. Stripe later confirmed that the Session expired unpaid at its original scheduled time with no PaymentIntent or subscription. Complete the remaining conditional postal, success-return and signed-delivery checks on an exact protected test build. Verify the resulting entitlement and receipts in scoped synthetic records. Positive credit effects still require the isolated test path. [Checkout evidence](upgrade-2026-progress.md#november-22-stripe-sandbox-checkout-and-source-recheck). |

The current final Form 2210 instructions still cover 2025. Revenue Ruling
2026-25 established the 8% individual underpayment rate for the first quarter
of 2027. The draft calculations already use the published rate through
April 15 for federal estimated-tax underpayments under section 6621(b)(2)(B).
Review the final 2026 forms and instructions and independently derive the
expected worksheets before qualifying their filing outputs.
[Current Form 2210 instructions](https://www.irs.gov/pub/irs-pdf/i2210.pdf) ·
[Revenue Ruling 2026-25](https://www.irs.gov/pub/irs-drop/rr-26-25.pdf) ·
[November 26 implementation evidence](upgrade-2026-progress.md#november-26-published-2027-underpayment-rate).

For 2026 farmland elections, the existing Publication 505 worksheet
uses 75% of the full-year Form 1062 line 14 when it calculates the
estimated-tax reduction. Connecting that relief to a return requires
the actual sale and election, the land-use covenant and reconciled
full-year tax with and without that gain. Each Schedule AI column
also needs explicit confirmation of gain inclusion in its cumulative
income. The sale date alone cannot establish inclusion. Review the
final 2026 instructions before qualifying the annual return transfer.
[IRS Notice 2026-3 §4.02](https://www.irs.gov/pub/irs-drop/n-26-03.pdf#page=8) ·
[2026 Publication 505 correction](https://www.irs.gov/forms-pubs/clarification-for-calculation-of-estimated-tax-payments-when-making-an-election-under-section-1062a).

The [retirement supplement](upgrade-2026-human-retirement-20261121.md)
adds independent assignments for the IRA first-home timing and lifetime
limit, a fully excepted Code 1 distribution, and the actual date when the
owner reaches age 59½. Give the reviewer the original facts and blank
worksheet before sharing engineering outputs.

The next completed Linux comparison, on `46eb0559`, passed GitHub
unit and coverage checks. Managed Chromium passed 648 cases and
strict AMD64 passed 637. Both reached the railroad PDF inspector's
four-second deadline twice. Strict AMD64 also reached the 30-second
limit in 11 Ohio cases. Each run retained five existing skips. The
strict image smoke, recovery, archive import and cleanup passed.
[Exact comparison](upgrade-2026-progress.md#november-21-pennsylvania-template-registry-reconciliation).

The Ohio preview optimization at `41796dfb` passed managed Linux
with 650 browser cases and five existing skips. Its strict AMD64
run passed 642, with eight Ohio deadlines and five existing skips.
The same-source ARM64 job passed smoke, recovery and cleanup. It
passed 641 browser cases, reached nine Ohio deadlines and retained
five existing skips.
[Current comparison and ARM64 run](upgrade-2026-progress.md#november-21-pending-ohio-header-preview-timing).

For Pennsylvania Schedule NRH, independently derive page-one lines from a
fictional single New York resident with one full-calendar-year 2025 employer.
The signed calendar records 113 nonworking weekends and holidays, six sick
days, 11 leave days, 82 days physically working in Pennsylvania, five days
working remotely for personal convenience, and 148 employer-required days
outside Pennsylvania. The employer reports $30,000 of Pennsylvania wages
that the taxpayer explains is incorrect. Actual gross compensation is
$80,032. There are no employee expenses or reimbursements. Repeat with
$80,031 to assess the difference between six-decimal and full-precision
rounding, and identify the required W-2, explanation and signed employer
letter. [Official Schedule NRH and instructions](https://www.pa.gov/content/dam/copapwp-pagov/en/revenue/documents/formsandpublications/formsforindividuals/pit/documents/pa-40nrh.pdf).

For Ohio extension and balance payments on federal Schedule A, obtain
redacted original records that identify the cash-payment date, liability
year and amount applied to income tax. A direct official payment allocation
would establish the tax portion. A complete settlement record can also
support it when an itemized assessment, a single posted payment, the
absence of earlier payments or adjustments, and the resulting zero balance
all reconcile. The earlier $1,151 synthetic receipt supplies only its total.
[IRS Schedule A instructions](https://www.irs.gov/instructions/i1040sca) ·
[Ohio source findings](upgrade-2026-progress.md#november-21-ohio-balance-and-extension-source-boundary).

The Form 8863 review also needs an independent worksheet for the joint-return
case where the student spouse has a timely TIN and the other spouse has a
timely employment-valid SSN. Record each spouse's eligibility and the credit
lines, then review the conflicting claimant and student facts and the
claimant age controls. The IRS product index currently lists a final 2026
blank and draft 2026 instructions. [Education source and implementation evidence](upgrade-2026-progress.md#november-20-form-8863-claimant-and-student-ssn-reconciliation) ·
[Official revision status](upgrade-2026-official-source-refresh-20261117-continuation.md#november-20-education-form-recheck).

For the 2025 Form 8863 controls, independently derive AOTC and LLC for a
matched primary or joint-spouse student whose timely TIN status is known
ineligible. Review the direct calculation when the student answer is
omitted and the guided hold when two answers conflict. Record how Table 1
applies the student and claimant conditions differently. [Final 2025 Form 8863 instructions](https://www.irs.gov/pub/irs-prior/i8863--2025.pdf#page=2) ·
[Regression evidence](upgrade-2026-progress.md#november-21-ohio-navigation-and-2025-education-corrections).

For retained mortgage points, independently derive the $800 duplicate
payoff control and the $100 old-loan plus $23.33 successor calculation.
Record the original balance, actual loan linkage, refinance date and
payment periods. For older direct worksheets, obtain the actual original
lender, loan account and points payment date before treating separate
claims as reconciled. [IRS Publication 936](https://www.irs.gov/publications/p936#en_US_2025_publink1000229883) ·
[Regression evidence](upgrade-2026-progress.md#november-21-retained-mortgage-points-on-multiple-statements).

For the timely HSA correction, independently derive the final 2026 Form 8889
lines 2, 3, 14a, 14b and 16, the earnings transfer, and any Form 5329 Part VII
effect. The fictional owner is under 55, has eligible self-only coverage all
year, and has no prior excess or other contributions. The original trustee
record shows a $5,000 personal contribution dated February 1 and a December 15
Code 2 distribution of $625, comprising $600 returned principal and $25
earnings. Use the dated actual-record scenario and evaluate whether a separate
spouse account changes any of the primary owner's amounts.
[Source and intake evidence](upgrade-2026-progress.md#november-21-guided-originals-for-timely-hsa-contribution-returns).

For the final 2026 Form 7206 fixture, independently derive the allocation
between the same owner's Schedule C and Schedule F profits, the excluded
employer-eligible month, and the Schedule 1 line 17 amount. Review line 11
when there is no applicable pension adjustment and confirm which W-2 wage
and tip facts are needed to allocate the self-employment tax deduction.
[Case and official source evidence](upgrade-2026-progress.md#november-21-final-form-7206-from-original-records).

For the final 2026 Form 8880 fixture, independently verify the single
filer’s original Code D deferral, the distribution testing period,
eligibility, the table rate and the Schedule 3 transfer. Reconcile Form
1040 line 18 using the final annual Tax Table before signing the credit
limit worksheet. [Case and official source evidence](upgrade-2026-progress.md#november-21-final-form-8880-from-employer-deferrals).

On November 21, OpenAI still listed December 11, 2026 as the retirement
date for the GPT-5 Mini alias and snapshot. Google still documented
structured output for the registered Gemini candidates. These public
references establish model lifecycle and capability. Project access and
live evaluation still need evidence. [OpenAI deprecations](https://developers.openai.com/api/docs/deprecations) ·
[Gemini 3.8 Flash](https://ai.google.dev/gemini-api/docs/models/gemini-3.8-flash) ·
[Gemini 3 Flash Preview](https://ai.google.dev/gemini-api/docs/models/gemini-3-flash-preview).

For the final 2026 Form 2106 fixture, verify the reservist's overnight
duty, distance and reimbursement facts, the January Abilene federal
lodging cap, completed lines 3, 6A, 8A, 9A and 10, and the Schedule 1
line 12 transfer. Recheck the annual instructions and Schedule 1 once
the IRS publishes final 2026 revisions.
[Case and official source evidence](upgrade-2026-progress.md#november-21-final-form-2106-reservist-lodging-records).

For the Pennsylvania one-move case, independently reconcile the exact
183-day threshold with §301(p) and the Department's guidance and provide
the worksheet for the documented Florida-to-PA statutory resident
case with the full-year Pennsylvania W-2 payroll. The ordinary one-move
path holds exactly 183 days and other fact patterns that need a separate
source method. [Pennsylvania scenarios and official sources](upgrade-2026-progress.md#november-21-pennsylvania-resident-draft-after-a-documented-florida-move).
The latest source check found the same disagreement between the
regulation and the Department’s one-move guidance. [November 21 authority refresh](upgrade-2026-pa-residency-sources-work.md#november-21-exact-183-day-authority-refresh).

The latest annual cases also need independent expected outputs. For the
2026 Publication 915 example, review the taxable amounts on Worksheets
1, 2 and 4, the election, and the year of the publication used for the
delayed payment. For final Form 8919, review each reason and source row,
the continuation and single summary rules, and the owner-specific
payroll on lines 8 through 13. Confirm the same-firm statement match for
reason H and the treatment of a conflicting line 8 summary.
[November 21 evidence](upgrade-2026-progress.md#november-21-employer-and-return-year-source-contracts).

For the final 2026 Form 8829 renter fixture, independently derive
lines 7, 8, 24, 27, 36, 43 and 44 and the Schedule C line 30 transfer.
Review the required home-income attribution, full-year qualifying use,
whole-dollar amounts and floor-area allocation. Confirm the year and
character of the unallowed expense before qualification.
[Form 8829 evidence](upgrade-2026-progress.md#november-21-final-form-8829-renter-review-candidate).

For Form
8615, derive lines 1 through 17, including the proportional division of
qualified dividends and capital gain, for the $10,800 dividend example
and the two federal $10,000 investment-income examples. Check both the
valid Line 3 stop and the separate Schedule 1 entries that sum to zero.
For Worksheet 2, independently derive the line 5 amounts and Form 1040
transfer for the child with $5,000 interest, $3,000 qualified dividends,
$2,000 net capital gain and $2,000 allowed investment interest. The
connected portion used for Worksheet 2 is $500. Check the Line 3 stop
with an early withdrawal penalty and the rejection of incomplete or
contradictory worksheet facts. Derive canonical line 1 and verify the
corrected $6,200 return and $1,161 transfer. Review the remaining stop
limitation for compositions outside that source path.
For Worksheet 3, derive both allowed deduction allocations and Form 1040
line 16 for the $10,000 itemizer and the $22,500 standard-deduction child.
Confirm the role of the actual federal AGI and selected deduction and the
transition from Worksheet 2 to Worksheet 3 when line 5 falls below line 3.
For the Worksheet 1 itemizer, verify assignment when line 2 stays at
$2,700 and line 5 equals line 3, including the line 5 preferences and the
$2,030 transfer.
For the 2025 single-life Simplified Method expansion, independently
derive the expected payment count by age, the eligible payment months,
the net plan cost and cumulative recoverable basis, and the effect on
Form 1040 line 5. Review Code 1 with no exception and Code 7, together
with the December first-payment month control and blank original Box 2a.
For the final 2026 Schedule EIC candidate, verify lines 1 through 6
against IRS acceptance-test scenario 4 and independently check the
seven-month line 6 convention, the death-year residence exception,
and the distinction between no SSN and an untimely SSN.
[Guided pension evidence](upgrade-2026-progress.md#2025-guided-simplified-method-pension-originals) ·
[Schedule EIC candidate evidence](upgrade-2026-progress.md#final-2026-schedule-eic-original-child-projection).
For Form 2441, derive Line A, Part II and the Schedule 3 transfer for the
2025 separate filer with $3,000 of qualified expenses at $85,000 AGI and
the guided filer with $40,000 of wages and $3,900 of qualified expenses.
Check that all three living-apart requirements, explicit zero benefits
and the distinction between the two Parts are reflected in the review.
[Form 8615 evidence](upgrade-2026-progress.md#november-20-form-8615-preferential-worksheet-1) ·
[Early withdrawal evidence](upgrade-2026-progress.md#2025-form-8615-early-withdrawal-penalty-reconciliation) ·
[Worksheet 2 evidence](upgrade-2026-progress.md#2025-form-8615-preferential-worksheet-2) ·
[Worksheet 3 evidence](upgrade-2026-progress.md#2025-form-8615-preferential-worksheet-3) ·
[Worksheet 1 itemizer evidence](upgrade-2026-progress.md#2025-form-8615-worksheet-1-for-itemizers-at-the-threshold) ·
[Form 2441 evidence](upgrade-2026-progress.md#november-20-form-2441-credit-only-separate-return).

For the 2026 Form 8919 boundary, derive the payroll taxes and displayed
destinations for $183,500 of Social Security wages and tips, $198,000 of
Medicare wages and $4,000 of Form 8919 wages. Qualify the actual Schedule 2
placement after the final 2026 schedule is published.
[Form 8919 evidence](upgrade-2026-progress.md#november-20-final-2026-form-8919-transfer-destinations).

These inputs do not replace unfinished engineering. Final-source managed,
hosted/native and scenario checks, remaining source-settled methods and later
qualified AI execution continue under their existing boundaries. Routine bounded
isolated rehearsals are authorized; no repeated setup approval follows from this
table. Filing, model promotion and production release remain closed.

The latest read-only local ARM64 preflight measured 415.80 GiB free against
the isolated controller's 512 GiB floor. The sandbox also prevented checking
the test VM and default-store custody. The available source-bound ARM64
rehearsal uses GitHub's native runner.

OpenAI access and aggregate cost reconciliation are already evidenced. Keep the
unknown $0.022384 reservation in the $0.29423670 known-plus-held exposure; a
final invoice is not required for the [current aggregate reconciliation](upgrade-2026-provider-cost-reconciliation-20261114.md).
The hold does not itself exhaust the authorized budget. The main push hold was
resolved as recorded below. Dated entries retain their historical source and
authority boundaries; they do not reimpose resolved access, invoice or push gates.

## November 15 exact 19a consolidated results

All twelve local checks, four actual protected Preview journeys plus 48 canonical
probes, and the ARM64 archive/recovery/browser rehearsal pass with verified
cleanup. Remote CI and Docker pass. AMD64 native fresh-store archive import now
passes; its browser lane retains 29 failures, including two four-second saved-PDF
scanner deadlines. The separate source fixes and performance investigation
continue. [Exact evidence and limits](upgrade-2026-combined-19a6134b-20261115.md).
The latest application rescan retains 56 unaccepted High findings. None of this
supplies qualified tax, independent AI-label or human security approval.

## November 15 state and guided-original human handoff

A [35-file/five-decision supplement](upgrade-2026-human-state-guide-supplement-e014f390.md)
indexes the current PA attachment/physical review, Ohio original balance/guide
and federal investment-election intake. All human decisions remain unassigned;
independent engineering custody review supplies no approval. Earlier federal,
AI-label and security-review requirements remain open.

## November 15 official annual recheck

All seven PDF controls/drafts remain byte-identical; the same ten checked final
2026 paths returned non-PDF 404 responses. Final forms and qualification remain
required. [Bounded observations](upgrade-2026-official-annual-20261115.md).

## November 15 actual Preview and remote runtime results

The exact a32 isolated Preview passed four browser journeys and all 48 canonical
admission checks; cleanup was verified. Remote CI passed all six jobs. AMD64
native qualification failed eleven browser cases and fresh-store archive
verification; both failures remain open. [Evidence and precise limits](upgrade-2026-preview-remote-a32a3b10-20261115.md).

## November 15 main push resolved

The owner authorized disabling automatic production builds, then pushing main.
Vercel's saved/reloaded behavior is Only build pre-production; the actual push
and independent remote read verify `a32a3b10` on main and the backup branch.
All 398 commits are saved remotely. Production was not deployed. Later dated
entries below retain their original authority and evidence boundaries.

## Historical November 15 execution before the main push

At this historical checkpoint, all 396 local commits through `8a31d8ae` were
saved on the public [backup branch](https://github.com/utilityfueled/tax-engine/tree/codex/2026-upgrade-backup-20261114).
Remote main was still at the PR13 merge, with automatic production builds
configured and the owner's push hold active. The proposal to disable those builds
was then pending. The later main-push entry above supersedes that authority
status; no production action is inferred from either backup or main pushes.

Exact `e719e3fe` passes all twelve local checks: 28,538 unit/coverage tests,
88.10% branches and 632 browser passes/five unchanged hosted skips. Its remote
CI/Web workflows are running on the backup branch. The actual AMD64 container
build, smoke and six recovery phases have passed; the full workflow and image
artifact/scan are not yet complete. Subsequent known direct-original-year and
partial-current-interest packages are separately committed and reviewed;
their combined metadata/checks and final hosted/native artifacts follow.
The prepared e719 Preview/ARM64 packets remain unused, rather than being
attributed to these later fixes. [Baseline evidence](upgrade-2026-combined-e719e3fe-checks-20261115.md).

The [new 21-blob/four-decision packet](upgrade-2026-human-ai-partial-supplement-8a31d8ae.md)
adds review material for confirmed-explanation admission and partial investment
interest. All human fields remain unassigned. Qualified independent tax,
AI-case and security/privacy reviews are still required; agent reviews are
engineering evidence. The remaining interpretation questions below retain
their exact source-method boundaries. PA and Ohio are selected for all three
residency categories; none has final 2026 filing qualification.

At that checkpoint, actual provider usage was 179 known calls/$0.27185270 plus the unchanged
$0.022384 unknown-usage reserve, totaling $0.29423670 accounted exposure under
the authorized $140 ceiling. No new paid calls accompany these source packages.
Official documentation remains consistent with existing candidate pricing;
published capabilities/catalog visibility do not supply independently reviewed
quality labels or Google project access. The prior physical-form endpoint,
application-image and PostgreSQL scans retain their stated source/time scope:
final annual-form qualification, accountable advisory dispositions with expiry
and final artifact reviews remain open. No filing or model promotion occurred.

## November 15 current source and human handoff

Local `d9026aea`, `8ecac234` and `46a95320` separately deliver actual
Schedule AI election sources, HOH own-care mileage originals and rejection of
known child-credit household contradictions. Their immutable package full-unit
checks and independent engineering reviews pass. The AI source-admission
candidate remains under separate implementation/review. Consolidated inventory,
all twelve checks and hosted/native successor artifacts still need the final
combined revision; no earlier runtime result is attributed to later source.

The latest complete combined managed source remains `6f6f82a2`: all twelve
checks pass, 28,493 unit/coverage tests, 88.08% branches and 630 actual browser
passes/five original hosted skips. [Exact checks](upgrade-2026-combined-6f6f82a2-checks-20261114.md).
The earlier `aea453ec` actual protected Preview and ARM64 runs retain their
source boundaries and verified cleanup; its fresh scan retains zero Critical
and 56 unaccepted High findings.

The [new unassigned five-method human supplement](upgrade-2026-human-tax-five-method-supplement-46a95320.md)
indexes 42 selected committed blobs and eight blank year-specific decisions for
loss, EIC petition, Schedule AI election, HOH mileage and known child-credit
contradictions. The [earlier four-method supplement](upgrade-2026-human-tax-four-method-supplement-73713a4f.md)
retains its separate 44-blob/seven-decision scope. Neither supplies human approval.
Independent qualified tax, AI-case and security reviewers remain unassigned.
The production push hold, annual forms, remote CI and native AMD64 gates remain.

## November 14 current boundaries

The earlier completed exact `26f5bd5b` native ARM64 artifact passes all24
stages, four workloads, six recovery phases and633 browser cases:628 pass
and five original hosted cases remain skipped. Normal VM/socket/default cleanup
and original two-CPU/8,192-MiB resource restoration pass, with separate actual
artifact review. Its November14 same-image scan retains zero Critical and56
unaccepted High findings. Native AMD64 and accountable security acceptance
remain open. This artifact does not cover the later PTC, guided Coverdell,
mixed-capital foreign service or farming-waiver source packages.
[Completed ARM64 evidence](upgrade-2026-arm64-26f5bd5b-20261114.md).

The current guided K-3 source package passes all twelve mapped local checks
(28,322 tests, 88.02% branches, 620 browser passes/five original hosted skips)
and both actual protected desktop/mobile journeys, with independent artifact
review and verified scoped cleanup. The latest provider and image-advisory
refreshes retain the model and security gates. These are bounded engineering
results, not human approval or whole-service qualification.
[Hosted K-3 evidence](upgrade-2026-hosted-k3-20261114.md) ·
[Current advisory findings](upgrade-2026-advisory-refresh-20261114.md).

The owner authorizes ordinary bounded isolated rehearsal reruns and cleanup;
source changes and historical boot/build/operation counters do not require new
permission by themselves. Historical source-specific allowances below describe
those earlier executions. They do not block the current authorized work.
Spending limits, privacy protections and the production push hold still apply.

`9b6202e7` repairs a confirmed compression-related hosted save failure while
preserving strict owner-scoped revisions. All twelve local commands pass,
including 28,197 unit and coverage tests, 88.02% branch coverage and 618 browser
passes with five original hosted skips. Its ARM64 runtime, desktop/mobile hosted
backup/recovery journeys and actual Preview account recovery pass their bounded
checks. Later builder source `a370431d` also passes all twelve local commands
with 28,244 tests and the same browser and coverage gates. The isolated
automatic Stripe retry now passes: actual503, independent database restoration,
same-event automatic200, one receipt and complete cleanup, without a manual
resend. [Actual retry ledger](upgrade-2026-stripe-scheduled-retry-20261114.md).
A November14 22:35UTC settings-page refresh still shows Ignored Build Step
set to Automatic and no deployment checks; no setting was changed. The
connector does not expose enough fields to prove automatic production builds
disabled. The local-main push hold remains active.
[Current recovery evidence](upgrade-2026-preview-recovery-20261114.md).

The original isolated Neon branch has expired and is confirmed deleted. A fresh
free schema-only branch was created November 14 for the consolidated rehearsal,
with a November 15 16:19:29 UTC expiry. Its credentials and synthetic actors stay
private. No production database or deployment is part of that rehearsal.

The ARM64 PostgreSQL libxml2 backport completed 99 compatibility/recovery stages
and verified cleanup. Its original scan retains 9 Critical and 138 High findings.
The later gosu rebuild with complete SDK notices passes 80 native stages and
reduces its candidate scan to 6 Critical and 106 High matches. Public-record ABI
growth, native AMD64 evidence and accountable security acceptance remain
unresolved. Default Compose is unchanged and retains its separate nine Critical
matches. If an experimental candidate is selected, its full application image
admission must be qualified separately. [libxml2 evidence](upgrade-2026-postgres-libxml2-native-20261114.md) · [gosu evidence](upgrade-2026-postgres-gosu-native-20261114.md).

The [18:31 UTC official endpoint refresh](upgrade-2026-official-annual-afternoon-20261114.md)
retrieved twenty responses: current annual controls still print 2025, actual IRS
2026 drafts remain drafts, and the ten paired final 2026 paths returned non-PDF
404s. This bounded check does not prove absence from every possible source.

Independent qualified human tax, AI-case and security/privacy reviewers remain
unassigned. Final 2026 federal/state forms and artifact qualification remain
required. The prior aggregate export reconciles all174 then-known results exactly.
Separately evidenced local-ledger calls bring the current known count to179
and known cost to$0.27185270. The unchanged historical timeout hold is$0.022384,
for$0.29423670 accounted exposure. The later calls are local development
evidence; they do not expand the earlier aggregate export scope.
[Actual local-ledger evidence](upgrade-2026-ai-local-ledger-20261114.md) and
[the later Sol High calls](upgrade-2026-ai-sol-high-ledger-20261114.md) preserve
the separate one-cent retail effects and local-only qualification boundary. Current `main` commits remain local while the
owner disables automatic production deployments. Remote CI and native AMD64
execution therefore remain open. [Current work and evidence](upgrade-2026-current-status.md).

## November 13 update

The owner merged PR #13, directed subsequent commits to `main`, and asked
to hold pushes while they disable automatic Vercel production deployments.
The merged source is `59248889`. The isolated `ab47d87f` Preview passed
tenant isolation, a real Stripe retry after a database outage and a Redis
credential failure that blocked access with 503. The Stripe test resources,
temporary Vercel builds/settings and isolated Redis cache were cleaned up.
The temporary Neon branch has a November 14 automatic expiry. The native
ARM64 image from `dc7546f9` passed all six recovery phases and 616 of 621
Chromium cases with five hosted-only skips. A release artifact still needs
its own exact-source evidence on both target architectures and in hosted
staging. The prior isolated hosted rehearsal consumed 1,782 of its 1,793
authorized operations. The remaining eleven cannot cover setup, a complete
replay and cleanup. AMD64 GitHub CI awaits a runner for the current source.
[Rehearsal evidence](upgrade-2026-nov13-release-rehearsals.md).
The separate human reviews, final form qualification and provider settlement
described below remain pending. See [the current continuation](upgrade-2026-current-status.md)
and [the November 12 official source refresh](upgrade-2026-refresh-20261112.md).

## Prior evidence and open external gates

Prepared October 26, 2026, after `e3dcc3f`, and rechecked October 31 after
`a3e43a9f`, with public sources refreshed November 1 and current Form1040/Tax Table endpoints rechecked November 2. The owner selected PA and Ohio for all three residency categories on November 2; the remaining external inputs and current internal work are distinguished below. Form 2555 corrections (`5293f451`), two-state source work
(`8d74350d`), the PDF annotation correction (`e3da672b`) and the new-marriage
NOL method (`af85b959`) and signed-foreign/domestic-farm health method
(`80ee9cc2`) are delivered. The November2 ScheduleR correction (`13a5d28e`) and actualScheduleC expense/address package (`75f78914`) are also delivered; their finite source/artifact reviews do not replace the human, staging or full2026 qualifications below. Current verification is recorded in the
[execution checklist](upgrade-2026-checklist.md).
The [November4 continuation](upgrade-2026-current-status.md) separates the latest delivered work, active software tasks and external gates.
This handoff records missing external inputs; it does not declare the remaining
software finished. The [execution brief](upgrade-2026-execution-brief.md) retains
all completion criteria.

The project owner does not need to decide tax formulas. A qualified tax reviewer
must resolve the interpretation questions below and review the implemented
rules and independently derived expected results. Approval to proceed with
engineering cannot substitute for that review.

| Needed action | Concrete input or evidence | Completion criteria affected |
| --- | --- | --- |
| Assign independent human tax reviewers | Reviewer identity and relevant qualifications; reviewed commit, rules/scenarios, official authority, independently checked expected outputs, findings and disposition. The current specs and package ledgers are the review material; the [9b source delta](upgrade-2026-human-tax-review-delta-9b6202e7.md) separately indexes later estimate/interest and AOTC methods. The [guided K-3 source delta](upgrade-2026-human-tax-review-delta-33f8f784.md) separately binds all thirteen later files and blank year-specific decisions. The [four-method supplement](upgrade-2026-human-tax-four-method-supplement-73713a4f.md) adds 44 selected blobs and seven unassigned decisions, with no implied approval. Passing tests and agent reviews are not human approval. | Complete federal rules, actual facts, historical corrections and qualified scenarios. |
| Launch selection received; state work continues internally | The owner selected Pennsylvania and Ohio, each for full-year resident, part-year resident and nonresident returns. The [state gap analysis](upgrade-2026-state-gaps.md) records the decision and existing implementation gaps. | Selection is resolved. Actual facts, law, local-tax/source methods, forms and six state/residency qualifications still require implementation and evidence; no support or filing activation is inferred. |
| Rehearse the final protected Preview artifact | Earlier exact Preview runs verified recovery email, session revocation, token replay denial, Stripe Sandbox checkout and duplicate delivery, and isolated workspace persistence/deletion. The November 13 rehearsal verified two-tenant isolation, the same Stripe event's automatic retry after database access was restored, one receipt, zero scoped AI effects, and fail-closed behavior during an actual Upstash credential rejection. See the [November 13 rehearsal](upgrade-2026-nov13-release-rehearsals.md) and [earlier checkout](upgrade-2026-staging-sandbox-billing-work.md). The legacy exposed bypass was revoked. Its authorized replacement remains private. | Exact final-source hosted auth and recovery, tenant/workspace lifecycle, telemetry and limits, outages, credit-pack/provider reconciliation, migration, restore and rollback. |
| Provider access received; qualification continues | The supplied testing credential worked in actual November5 synthetic runs. The later authorization permits testing strictly below140USD. The November 17 receipts bring the total to 183 metered calls and $0.27285490 in known cost. Conservative exposure was $0.47348230 including the original unresolved timeout and later reservations. See the [signed-credit ledger](upgrade-2026-signed-credit-provider-20261117.md). The November14 local-ledger additions are separately evidenced above; the [latest SSA development smoke](upgrade-2026-ssa-v3-live-smoke-work.md) preserves metadata and human-qualification limits. The [actual local ledger rehearsal](upgrade-2026-ai-live-local-ledger-work.md) verifies three provider attempts and two one-cent logical charges, including an engineered rejection and explicit escalation. No key is needed from the owner for these continuing OpenAI tests. The owner sign-in and [minute activity export](upgrade-2026-ai-minute-usage-reconciliation-work.md) are complete. The November 6 [closed-day cost reconciliation](upgrade-2026-ai-closed-day-cost-work.md) exactly matches 174 known calls at 0.26282160 USD, with zero as-of residual, matching API-key identity and the same organization scope; raw project, user and line-item fields are blank. The November 14 [itemized provider reconciliation](upgrade-2026-provider-cost-reconciliation-20261114.md) matches every known quantity and charge across 13 categories in the observed all-projects/key/model/source scope. Current unexplained reported cost is zero. The 0.022384 USD timeout hold stays in current0.29423670 USD accounted exposure because its usage remains unknown. A final invoice is unnecessary for current aggregate reconciliation. See [the live classification ledger](upgrade-2026-classification-live-smoke-work.md). | Representative independently human-reviewed cases, repeated held-out evaluation, natural failure/escalation quality, hosted retail-ledger reconciliation, Google access and final qualification remain open. The development smoke is not model promotion. |
| Assign independent human AI-case reviewers | Review the 240 draft cases, original synthetic inputs, expected monetary/date fields, answerability and safety labels; preserve the held-out partition and record reviewer provenance. Revise or remove unsuitable cases without counting generated variants as independent review. | Representative 200–300-case corpus and qualification metrics. The [executor guide](ai-evaluation-executor.md) describes the evidence and approval boundaries. |
| Assign an independent security/privacy reviewer and an advisory owner | Review the exact runtime artifacts and staging evidence. Record findings, accountable owners and fixes or evidence-backed acceptance with expiry. The exact `26f5bd5b` November14 ARM64 application scan reports192matches, zero Critical and56unaccepted High. Both pinned PostgreSQL Bookworm architecture scans independently reported 138 High and nine Critical matches each. [Current image analysis](upgrade-2026-debian-advisory-refresh-20261113.md) · [Historical AMD64 register](upgrade-2026-image-advisories-20261106.json). | Independent security/privacy review, disposition of application and PostgreSQL advisories, and exact final-source ARM64 and AMD64 scan and rehearsal evidence. |
| Qualify final official forms as they become available | Verify each enabled scenario against the final year/revision PDF, its pinned hash and a reviewed line and field map. The November14 18:31UTC bounded official endpoint refresh still retrieves2025 annual controls and ten non-PDF404 final2026 paths; this is not proof of global absence, and available final2026Form2555instructions remain recorded separately. Available final 2026 schedules have disabled physical candidates while the parent packet and scenario approvals are incomplete. See the [source refresh](upgrade-2026-refresh-20261112.md). | Final physical maps, independent signoff and complete-data filing exports for enabled scenarios. |

## Tax interpretation handoff

These are precise source-method questions, separate from broad human review.
They remain unavailable until a controlling treatment is established and then
implemented and tested. The original records and competing calculations are in
the linked ledgers; the owner is not being asked to choose a preferred answer.

| Question for the tax reviewer | Existing evidence and next deliverable |
| --- | --- |
| Small-business stock exclusion combined with a current net operating loss | [Form 172/section 1202 source ledger](upgrade-2026-form172-qsbs-origin-work.md) retains the specific example where the printed worksheet and statutory recomputation differ by $200. Supply the controlling calculation and authority, including the affected capital-loss adjustment. |
| Reduced deduction containing both employee and business tips | [Tip attribution decision](upgrade-2026-mixed-tips-method-decision.md) records the shared cap/MAGI question and the downstream QBI effect. Supply the allocation and rounding method for the final reduced deduction; no employee-first, business-first or proportional convention has been invented. |
| Reduced joint education-bond exclusion attributable to two educators | [Education decisions](upgrade-2026-education-method-decisions.md) distinguish actual interest ownership from attribution of a reduced joint exclusion. Supply the owner-specific reduction method and rounding authority. |
| Equal partition of an actual community savings bond into separate successor bonds | [Community bond investigation](upgrade-2026-community-bond-method-decision.md) records the actual ownership/payment contract, current official sources and unresolved section 454 treatment. Establish recognition, successor basis and operative state-law conditions; do not infer zero recognition from unchanged wealth or invent two purchase payments. |
| Broader Coverdell account disqualification events | The [education decisions](upgrade-2026-education-method-decisions.md) retain partial pledge, positive expenses and broader activity questions. The finite January 1 whole-account conversion to a domestic primary-beneficiary bank account with separately sourced interest is delivered [canonically](upgrade-2026-coverdell-bank-interest-20261114.md) and in [guided intake](upgrade-2026-guided-coverdell-bank-interest-20261114.md). Other event/basis/expense interactions still need their specific source treatment and implementation; the finite delivery does not resolve them. |
| Two-owner health deduction when a joint 2025 advance-credit repayment cap binds | [Owner-income source ledger](upgrade-2026-marketplace-owner-income-work.md) retains the two different owner-limit results from the same joint repayment. Supply the rule assigning capped repayment to the owners before their separate earned-income limits. |

The narrower rows also require a distinction between an unfinished method and
implemented behavior awaiting tax review. The current source audit confirms:

| Current status | Exact treatment needing qualification or implementation |
| --- | --- |
| Delivered route with residual source-proof question | The Form 8962 living-apart HOH route is implemented. Its policy/counterparty identity is bound, but a separate taxpayer spouse object is checked only when present. The stronger HOH spouse-proof requirement remains a qualification question. |
| Guarded source methods and finite deliveries | Situation 2 months covering only one family; K-1 foreign tax with a basis shortfall and later release/payment-year treatment; joint/community insolvency and attribute allocation; and compared joint or equal-AGI EIC filers and a nonclaiming parent at or above the filer's AGI retain their specific source-method boundaries. Schedule AI ordinary preferential income, finite [28%/section 1250 sources](upgrade-2026-schedule-ai-special-gains-20261114.md), [four-original Form 4952 elections](upgrade-2026-schedule-ai-investment-election-20261114.md) [current-paid partial interest](upgrade-2026-schedule-ai-partial-interest-20261115.md), and the finite [primary-owned joint household](upgrade-2026-mfj-investment-household-20261115.md) with [actual guided originals](upgrade-2026-guided-mfj-household-20261115.md) are delivered within their stated cohorts and await qualified human review. Broader carry, refund/reclassification, other-expense and household methods, §1202 and other special methods remain separately gated. A software rejection is engineering backlog unless its specific controlling source treatment is genuinely unresolved; it is not automatically a ruling or credential blocker. |
| Qualified-statement condition already implemented | A partnership route without Form 1116 requires an actual Schedule K-3 qualified statement. A bare Form 1065 K-1 does not qualify; the old question must not imply it is accepted. |
| Implemented foreign-income conventions requiring review | The 30-percent Form 2555 calculation remains after allocated half-SE and includes guaranteed payments. The separate expense/FEIE attribution and signed line 45 defects were corrected in `5293f451`. Foreign-plan health/retirement deductions passed to QBI still need the stated full-versus-foreign-share interpretation review. The domestic-F-only health method in `80ee9cc2` conserves signed C income and proves F-specific foreign zero. The interview now originates a narrow ordinary federal-only Box 7 cash farm in `b8247aaa`. The full Form 7206 and other farm scenarios still require their matching actual records. |
| Other implemented conventions requiring review | A higher-AGI nonparent claiming no child benefit does not displace the filer. Earlier Schedule AI periods use actual cumulative Schedule 1-A deduction amounts without annualizing that adjustment. The section 1341 claim-of-right comparison uses refund minus amount owed after credits/payments. Schedule AI's $400 test uses net earnings. These are existing calculations, not missing credentials or absent collectors. |

The [method register](upgrade-2026-unsupported-method-register.md) and linked
package ledgers retain exact inputs and source questions. The read-only audit is
retained under `.local/upgrade-evidence/nov01-external-question-audit/`, with report
SHA `3029d9ee198b9335b77fd059d16b2be3b22bbbe574044f7b68baabbbbe4be1c8`.
It supplies no new controlling interpretation or human approval.

The [five refreshed source derivations](upgrade-2026-source-questions-20261101.md)
retain the remaining COD/charitable allocation questions and competing originals.
The charity source-method investigation is recorded in the
[finite charity queue](upgrade-2026-charity-method-queue.md) and
[original-source NOL ledger](upgrade-2026-charity-original-nol-work.md).
Unresolved within-category floor, mixed-vintage NOL and partial cash/property
attribution are not silently treated as completed implementations or as
credential problems. Determined source-complete cohorts continue independently.

## Review records and subsequent authorization

A usable review record identifies the actual reviewer, qualifications/role,
review date, exact commit and artifact hashes, scenarios and sources examined,
independently checked outputs, findings, limitations and disposition. Record an
actual result or a review reference; leave missing reviews explicitly pending.
Do not populate approval fields merely to make a readiness check pass.

The owner authorizes bounded isolated Preview and native rehearsals and their
ordinary reruns and cleanup. The earlier main-push hold was resolved by the
owner-authorized production-build setting change and subsequent push recorded
above; historical entries below retain their original scope. Versioned artifact
publication, filing enablement and model promotion still require qualification
and applicable explicit authorization. The approved live provider testing limit
and the isolated Redis limits continue to apply.

November3 current local source/advisory/PostgreSQL receipts and limits are in the
[refresh record](upgrade-2026-refresh-20261103.md). All45existing DB-file cases pass
on a new disposable local PostgreSQL16.14 cluster, including33previously skipped
cases. This does not complete the authorized remote staging rehearsal.


### November3: bounded377fe Preview tenant/workspace successor

The earlier remaining-Preview row now has additional exact-source evidence: READY377fe passes fresh2actor sign-ins, private/no-store preflight, two-owner workspace save/revision/fresh reload/cross-owner/same-ID namespace checks,3tuple deletion/readback and preserved unrelated baselines, plus a68-byte metadata-only transient upload without shell retention. See [the tenant ledger](upgrade-2026-staging-tenant-workspace-work.md). This narrows that row's finite API-workspace/isolation/cleanup work only for377fe. DB/event/credit row reconciliation, provider durability,25MB/forensic/session-UI, outages/migrations/restore/rollback and final-artifact/integrated staging/release work remain pending; old80bc failures and all human/final2026 gates remain unchanged.


### November 6: current execution and remaining runtime authority

The [current continuation](upgrade-2026-current-status.md) distinguishes the
latest reviewed packages from the previous exact-cecb all-twelve-check baseline
and retained 14 strict container failures. No agent/source-only review supplies
independent human tax, AI-case or security/privacy approval.

The current-cecb hosted supplement and native V13 proposal are now explicitly
approved. The hosted two-operation diagnostic was executed once and closed
naturally without TERM/KILL. Its original validator still fails only the exact
statement/lock timeout predicates. The total is 1,205/1,793; old inspection and
diagnostic allowances are consumed. No raw values were retained and no durable
original-ID success, outage or automatic retry follows. The fixed-options
candidate passes independent source review and 13 offline control replays; it
needs a separately reviewed and authorized two-operation recheck. Its deployed
cause/correction remains unproved. The approved third protected Preview build
and fourth native boot remain unconsumed. Both exact-cecb bindings require a
reviewed successor for the later application code before execution; existing
credentials, safeguards, limits and failed evidence stay intact.

No test-VM resize/boot has occurred. The native scope still requires fresh
stopped-state custody and host/guest capacity before its persistent 80→384 GiB
growth and single fourth boot/normal-stop pair, sharing 270 minutes including
cleanup. Permission to stop the default VM does not supply a repeated test boot.

This historical November 6 checkpoint recorded independent human tax, AI-case
and security/privacy reviews as unassigned, together with a provider-settlement
condition for the 0.022384 USD reserve, final 2026 forms, advisory ownership and
artifact-specific qualification. The later [itemized aggregate reconciliation](upgrade-2026-provider-cost-reconciliation-20261114.md)
supersedes that invoice/settlement condition: current aggregate reconciliation
passes, while the unknown attempt remains reserved until exact attribution is
available. Human reviews, final forms and artifact/advisory qualification retain
their separate requirements. No owner tax-math choice or new OpenAI key is needed.

### November 13 on local `main`

The owner directed work onto `main` after merging PR #13 and asked that commits
stay local while they disable automatic Vercel production deployments. Pushing
and the resulting remote CI remain on hold.
The November 14 03:29 UTC readback found Production tracking `main`, automatic
production-domain assignment enabled, and no ignore command or deployment policy.
[Production environment](https://vercel.com/utility-fueled-llc/tax-engine/settings/environments/production) ·
[Build and Deployment](https://vercel.com/utility-fueled-llc/tax-engine/settings/build-and-deployment#ignored-build-step).

The [current human tax assignment](upgrade-2026-nov14-human-tax-review.md)
provides separate original-bound synthetic worksheets for all six selected
state/residency pairs and three unresolved federal decisions. It records
scope and authority without exposing expected engine results to the first
independent calculation. No qualified reviewer has accepted a worksheet.

The November 13 Debian refresh checks all 81 historical AMD64 tracker rows.
Three zlib rows now have the exact trixie security fix pinned in the current
Dockerfile. The remaining 78 historical tracker rows stay open. The actual
ARM64 scan confirms the three zlib IDs are absent and identifies 86 current
IDs for disposition. [Debian refresh](upgrade-2026-debian-advisory-refresh-20261113.md) ·
[ARM64 register](upgrade-2026-image-advisories-20261113-arm64.json).

The `db974a65` unit precondition failed before external changes. The corrected
`ab47d87f` source passed all 12 local checks. Its protected Preview completed
the two-owner, Stripe automatic-retry and Redis credential-failure checks.
The test subscriptions, Preview builds/settings and Redis cache were cleaned
up. The isolated Neon branch has a November 14 automatic expiry. The local
TLS rehearsal separately passed 13 HTTP checks. [Actual isolated rehearsal](upgrade-2026-nov13-release-rehearsals.md) ·
[Local HTTP rehearsal](upgrade-2026-hosted-http-fault-rehearsal-work.md).

The `c94971cd` native attempt stopped normally at the guest capacity floor.
A fresh isolated VM with 401.8 GB available allowed the exact `3b5b2ca6`
ARM64 runtime to pass the separate image import, smoke, six recovery phases
and 621 Chromium cases with five hosted-only skips. Later source changes
and the final AMD64 runtime require their own evidence. See the
[current continuation](upgrade-2026-current-status.md) for the latest results.
