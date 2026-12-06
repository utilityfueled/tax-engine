const draftCapabilities2026 = "Save facts and encrypted local backups; full return calculation and PDFs unavailable";
export const ordinaryW2Estimate2026Description = "Eligible single filers with one W-2 and the standard deduction can review a 2026 federal estimate.";
export const commonW2Estimate2026Description =
  "Selected single filers with one W-2 can also estimate federal tax with domestic bank interest, unemployment, Social Security, a cash side business, mortgage interest and property tax, HSA contributions, or qualified overtime. " +
  "For the mortgage estimate, you can upload the original Form 1098 and match it to your entries. Confirm the property tax you paid and the highest mortgage balance during the year from your records. " +
  "Some single filers with one W-2 and the standard deduction can include one qualifying cash gift. Keep the payment record and a written acknowledgment from the charity for a gift of $250 or more. " +
  "Eligible single filers with no dependents whose only income is from two different employers can confirm both W-2s and estimate federal tax using the standard deduction. " +
  "Some single filers can include a fully taxable employer pension with one W-2, the standard deduction and no other income. " +
  "Some couples with two W-2s can include the American Opportunity Tax Credit. " +
  "If the student is the spouse listed second on the return and each spouse has one W-2, you can verify the school’s Form 1098-T in the guided return. Use your own records to confirm tuition payments. " +
  "Eligible heads of household with one W-2 and one qualifying child can estimate the earned income credit when regular tax uses the full child tax credit. " +
  "Eligible joint filers with one qualifying child and one or two W-2s, with at most one per spouse, can estimate the earned income credit and child tax credit, including any additional child tax credit. " +
  "Some joint filers with two W-2s and one qualifying child can include the child and dependent care credit for daycare they paid for so both spouses could work, when they received no employer care benefits. " +
  "Some heads of household with one W-2 and one qualifying child can include employer-reimbursed daycare using matching W-2 and reimbursement records.";
export const studentLoanEstimate2026Description = "The estimate can include interest from one qualified student loan. Use your Form 1098-E and payment records to confirm the interest and any assistance that paid it. You can upload the original or keep it with your records.";

export const qualifiedDividendEstimate2026Description =
  "Eligible single and joint filers with income from only one W-2 and one domestic Form 1099-DIV with qualified dividends can review a 2026 estimate. " +
  "Choose the standard deduction and confirm the original records and the date they cover. Joint filers must confirm both spouses’ records.";
export const coveredStockSaleEstimate2026Description =
  "Eligible single filers with one W-2 and one long-term sale of domestic stock with cost basis reported to the IRS can review a 2026 estimate using the standard deduction. " +
  "Enter and review the Form 1099-B amounts. You can upload one supported original Form 1099-B Copy B PDF or retain the statement with your own records.";

const guidedSourceDescriptions2026 = [
  [
    "Federal",
    `${ordinaryW2Estimate2026Description} ${commonW2Estimate2026Description} ${studentLoanEstimate2026Description} ` +
      "Eligible single and joint filers whose only income is Social Security can see a provisional estimate. Eligible single seniors with only pension and Social Security income can also see an estimate. Choose the standard deduction and confirm the income and the period covered by the records. " +
      `${qualifiedDividendEstimate2026Description} ${coveredStockSaleEstimate2026Description} ` +
      "Eligible single workers with one W-2 and one original Form 1095-A covering only them for the full year can review a Marketplace estimate. Upload both statements and confirm the amounts for all 12 months.",
    "Experimental federal estimates cover selected single W-2 filers, including some with student loan interest or one long-term covered stock sale. They also cover selected retirement cases, single and joint wage and dividend returns, and a single-worker Marketplace case. Final Form 1040 instructions are pending.",
  ],
  [
    "Pennsylvania",
    "In the guided return, record and confirm an inventory showing no qualifying children for the earned income credit (EIC). Eligible single full-year residents, part-year residents and nonresidents with confirmed records can preview Pennsylvania taxable income and state tax after year end. " +
      "Eligible married couples who lived in Pennsylvania all year can review a joint wage estimate after year end with one W-2 per earner. With one W-2, confirm which spouse had no wages or payroll all year. Confirm the payroll and both spouses’ residency records. Confirm fully taxable federal Box 1 wages at or above the highest joint earned income credit phaseout to rule out the Working Pennsylvanians Tax Credit. Otherwise the credit remains pending. " +
      "Eligible single full-year residents with an excluded employer pension and Social Security can review a separate completed-year estimate if their records show no state or local withholding.",
    "PA-40 draft methods under review for full-year resident, part-year resident and nonresident returns, including selected ordinary wage, bank-interest and ordinary dividend scenarios.",
  ],
  [
    "Ohio",
    "Eligible full-year residents, part-year residents and nonresidents can enter and confirm actual employer and payroll records in the guided return. This covers ordinary wage-only single or joint returns for adults under 65 outside Ohio taxing school districts. Save the records in your private draft. " +
      "Eligible single full-year residents can review an Ohio income tax estimate after year end if they had one W-2 or changed jobs. They must confirm each employer’s payroll records, their residency and their Ohio tax account records. " +
      "Eligible couples can review a joint estimate after year end if both spouses lived in Ohio all year and each has one W-2. This covers couples without dependents and couples with two confirmed children claimed for the federal child tax credit and rounded federal adjusted gross income of at least $70,244. Confirm the Ohio tax account records and that no school district income tax applies. " +
      "Eligible single part-year residents and nonresidents can also review a completed-year estimate with confirmed original wage, payroll allocation and Ohio tax account records. " +
      "An eligible single full-year Pennsylvania resident with one Ohio W-2 can estimate an Ohio refund for tax withheld in error after confirming the employer and Ohio tax account records. " +
      "Eligible single full-year residents age 65 or older can also review a completed-year estimate for one employer pension and Social Security if Ohio withholding covers the tax and they did not live in a taxing school district. " +
      "For supported full-year employee cases, confirm earned-income school district sources in the guided return and preview the district rate, resident compensation and school withholding. Eligible single filers can review separate state and school balances after separately confirming actual IT 1040 payment records and an actual SD 100 account observation from January 1 through April 15, 2027. For a single filer in a traditional district, the guided return previews the traditional school district levy before credits.",
    "IT 1040 draft methods under review for full-year resident, part-year resident and nonresident returns, including selected ordinary wage, bank-interest and ordinary dividend scenarios. IT NRC draft credit work covers selected part-year and nonresident cases.",
  ],
  ["New York"],
  ["New Jersey"],
  ["Illinois"],
  ["California"],
  ["Other states and DC"],
] as const;

/** Public capability descriptions. A calculation module is not filing qualification. */
export const taxYearSupportRows = [
  ["2025", "Federal", "Complete taxpayer, spouse and dependent facts", "Form 1040 and implemented schedules; remaining scenario review required", "Experimental calculations and redacted review PDFs", "Unavailable"],
  [
    "2025", "Pennsylvania", "Source-complete ordinary resident, nonresident and part-year methods; broader cases unqualified",
    "PA-40; income-class schedules, forgiveness, care/working-family credits and local EIT modules",
    "Experimental PA-40 review PDF with limited original-bound official companions: Schedule A for single-primary ordinary resident/part-year interest adjustments and admitted Treasury OID; Schedule B for single-primary resident/part-year ordinary dividends; Schedule D for admitted digital-asset originals; " +
      "Schedule NRH for certain nonresidents with one full-year employer and signed working-day records; and Schedule G-L for certain resident and part-year resident credits backed by original records of income tax paid to another state. " +
      "With complete validated originals, ordinary nonresident dividends do not require Schedule B. Some other methods provide reference summaries. No PA forms are qualified for filing.",
    "Unavailable",
  ],
  ["2025", "Ohio", "Source-complete full-year resident and limited nonresident/part-year methods; broader scenarios unqualified", "IT 1040, adjustments, business income, credits, withholding and school district modules; municipal returns unavailable", "Experimental reference summaries and limited official-form review companions: ordinary Virginia nonresident W-2; Pennsylvania reciprocal employee; Virginia-linked ordinary Schedule C nonresident and part-year cases; full-year Ohio resident credit for Virginia wages; and full-year Hillsdale (0302) school district cases. The separately sourced 212-day Ohio / 153-day Virginia business case includes IT 1040 with actual county/district records. The older 181-day business part-year case still omits IT 1040. The separately qualified 212-day Ohio / 153-day Virginia payroll method includes experimental SD 100 and school withholding review PDFs with actual Ashland County / Hillsdale (0302) header originals. Part-year school sources without that header and other school methods have no qualified paper packet; no filled official Ohio forms are qualified for filing.", "Unavailable"],
  ["2025", "New York", "Full-year state resident; NYC/Yonkers facts required where relevant", "IT-201; partial-year city changes require actual IT-360.1 values; IT-203 state nonresident/part-year return unavailable", "Experimental IT-201 review PDF; city attachments are not a complete filing packet", "Unavailable"],
  ["2025", "New Jersey", "Resident or actual months of part-year residency", "NJ-1040 and implemented resident schedules; NJ-1040NR unavailable", "Experimental NJ-1040 review PDF; supporting forms remain incomplete", "Unavailable"],
  ["2025", "Illinois", "Resident; Schedule NR allocation inputs for nonresident/part-year cases", "IL-1040, Schedule NR and implemented credit/withholding modules", "Experimental IL-1040 review PDF; supporting attachments remain incomplete", "Unavailable"],
  ["2025", "California", "Resident and nonresident/part-year calculation components", "Form 540 and 540NR tax, deduction, credit and AMT components; complete scenario review pending", "Experimental calculation components; no official California return PDF packet", "Unavailable"],
  ["2025", "Other states and DC", "No qualified residency scenarios", "Generic draft calculations or no general income-tax path; special and local taxes may be missing", "Experimental previews where implemented", "Unavailable"],
  ...guidedSourceDescriptions2026.map(([jurisdiction, guidedSources, draftMethods]) => [
    "2026", jurisdiction, "No qualified residency scenarios",
    draftMethods ?? "Year-specific rules, conformity, facts and final forms remain under review",
    guidedSources ? `${guidedSources} ${draftCapabilities2026}` : draftCapabilities2026,
    "Unavailable",
  ]),
  ["Other years", "All jurisdictions", "Unsupported full returns", "Historical worksheets do not enable a full return for another year", "No implicit fallback to another year's calculation or forms", "Unavailable"],
] as const;
