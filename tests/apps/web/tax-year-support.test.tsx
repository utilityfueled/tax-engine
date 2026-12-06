import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import HelpPage from "@/app/help/page";
import SupportPage from "@/app/support/page";
import { TAX_ENGINE_REPO_URL } from "@/lib/project-links";
import { taxYearSupportRows } from "@/lib/tax-year-support";
import { FEDERAL_RULE_PACKS } from "@/models/rule-pack-metadata";
import { PDF_MAPPING_PACKS } from "@/pdf/export-policy";

describe("public scenario and output capability disclosure", () => {
  it("separates all dedicated states and discloses limitations by year", () => {
    const html = renderToStaticMarkup(<SupportPage />);
    for (const jurisdiction of ["Pennsylvania", "Ohio", "New York", "New Jersey", "Illinois", "California"]) {
      expect(taxYearSupportRows.filter(row => row[1] === jurisdiction).map(row => row[0])).toEqual(["2025", "2026"]);
    }
    expect(html).toContain("IT-203 state nonresident/part-year return unavailable");
    expect(html).toContain("no filled official Ohio forms");
    expect(html).toContain("NJ-1040NR unavailable");
    expect(html).toContain("no official California return PDF packet");
    expect(html).toContain("review downloads do not replace a backup");
  });

  it("lists the source requirements for Pennsylvania Schedule NRH and Schedule G-L review copies", () => {
    const html = renderToStaticMarkup(<SupportPage />);
    expect(html).toContain("Schedule NRH for certain nonresidents with one full-year employer and signed working-day records");
    expect(html).toContain("Schedule G-L for certain resident and part-year resident credits backed by original records of income tax paid to another state");
    expect(html).toContain("No PA forms are qualified for filing");
  });

  it("agrees with incomplete year and filing gates rather than module coverage labels", () => {
    expect(FEDERAL_RULE_PACKS[2026]?.calculationStatus).toBe("incomplete");
    expect(PDF_MAPPING_PACKS[2026].reviewAvailable).toBe(false);
    for (const row of taxYearSupportRows) {
      expect(row[5]).toBe("Unavailable");
      if (row[0] === "2026") expect(row[4]).toContain("full return calculation and PDFs unavailable");
    }
  });

  it("publishes the selected 2026 state forms and draft residency methods without offering return outputs", () => {
    const html = renderToStaticMarkup(<SupportPage />);
    for (const [jurisdiction, form] of [["Pennsylvania", "PA-40"], ["Ohio", "IT 1040"]]) {
      const row = taxYearSupportRows.find(row => row[0] === "2026" && row[1] === jurisdiction);
      if (!row) throw new Error(`Missing 2026 support for ${jurisdiction}`);
      expect(row[2]).toBe("No qualified residency scenarios");
      expect(row[3]).toContain(`${form} draft methods`);
      expect(row[3]).toContain("full-year resident, part-year resident and nonresident");
      expect(row[3]).toContain("selected ordinary wage, bank-interest and ordinary dividend scenarios");
      expect(row[4]).toContain("full return calculation and PDFs unavailable");
      expect(row[5]).toBe("Unavailable");
      expect(html).toContain(row[3]);
    }
    expect(html).toContain("IT NRC draft credit work covers selected part-year and nonresident cases.");
    expect(html).toContain("Eligible single part-year residents and nonresidents can also review a completed-year estimate with confirmed original wage, payroll allocation and Ohio tax account records.");
    expect(html).toContain("Eligible single full-year residents with an excluded employer pension and Social Security can review a separate completed-year estimate if their records show no state or local withholding.");
    expect(html).toContain("Eligible married couples who lived in Pennsylvania all year can review a joint wage estimate after year end with one W-2 per earner.");
    expect(html).toContain("With one W-2, confirm which spouse had no wages or payroll all year.");
    expect(html).toContain("Confirm fully taxable federal Box 1 wages at or above the highest joint earned income credit phaseout to rule out the Working Pennsylvanians Tax Credit.");
    expect(html).toContain("traditional school district levy before credits");
    expect(html).toContain("separately confirming actual IT 1040 payment records and an actual SD 100 account observation from January 1 through April 15, 2027");
  });

  it("describes the single-worker Marketplace estimate without offering a filing export", () => {
    const federal = taxYearSupportRows.find(row => row[0] === "2026" && row[1] === "Federal");
    expect(federal?.[4]).toContain("one original Form 1095-A covering only them for the full year");
    expect(federal?.[4]).toContain("confirm the amounts for all 12 months");
    expect(federal?.[4]).toContain("full return calculation and PDFs unavailable");
    expect(federal?.[5]).toBe("Unavailable");
    const help = renderToStaticMarkup(<HelpPage />);
    expect(help).toContain("an original Form 1095-A for their own full-year Marketplace coverage");
    expect(help).toContain("Filing exports are unavailable for all years.");
  });

  it("discloses the ordinary one-W-2 estimate without promising a filing release", () => {
    const estimate = "Eligible single filers with one W-2 and the standard deduction can review a 2026 federal estimate.";
    const support = renderToStaticMarkup(<SupportPage />);
    const help = renderToStaticMarkup(<HelpPage />);
    const federal = taxYearSupportRows.find(row => row[0] === "2026" && row[1] === "Federal");

    expect(support).toContain(estimate);
    expect(help).toContain(estimate);
    expect(federal?.[5]).toBe("Unavailable");
    expect(support).toContain("Pennsylvania and Ohio are the focus of 2026 state estimates for full-year residents, part-year residents and nonresidents.");
    expect(support).not.toContain("first filing release");
  });

  it("describes the provisional 2026 retirement estimates and their record requirements", () => {
    const federal = taxYearSupportRows.find(row => row[0] === "2026" && row[1] === "Federal");
    expect(federal?.[4]).toContain("Eligible single and joint filers whose only income is Social Security");
    expect(federal?.[4]).toContain("Eligible single seniors with only pension and Social Security income");
    expect(federal?.[4]).toContain("confirm the income and the period covered by the records");
    expect(federal?.[5]).toBe("Unavailable");
    const help = renderToStaticMarkup(<HelpPage />);
    expect(help).toContain("Eligible retirees can also see a provisional 2026 federal estimate");
    expect(help).toContain("Filing exports are unavailable for all years.");
  });

  it("describes single and joint wage and dividend estimates on public help and support pages", () => {
    const federal = taxYearSupportRows.find(row => row[0] === "2026" && row[1] === "Federal");
    const help = renderToStaticMarkup(<HelpPage />);
    const support = renderToStaticMarkup(<SupportPage />);
    for (const page of [help, support]) {
      expect(page).toContain("Eligible single and joint filers with income from only one W-2");
      expect(page).toContain("one W-2 and one domestic Form 1099-DIV with qualified dividends");
      expect(page).toContain("standard deduction");
      expect(page).toContain("confirm the original records and the date they cover");
    }
    expect(federal?.[4]).toContain("Joint filers must confirm both spouses’ records");
    expect(federal?.[4]).toContain("full return calculation and PDFs unavailable");
    expect(federal?.[5]).toBe("Unavailable");
    expect(help).toContain("Filing exports are unavailable for all years.");
  });

  it("describes how to use the original statement for the covered stock-sale estimate", () => {
    const help = renderToStaticMarkup(<HelpPage />);
    const support = renderToStaticMarkup(<SupportPage />);
    for (const page of [help, support]) {
      expect(page).toContain("one long-term sale of domestic stock with cost basis reported to the IRS");
      expect(page).toContain("Enter and review the Form 1099-B amounts.");
      expect(page).toContain("You can upload one supported original Form 1099-B Copy B PDF or retain the statement with your own records.");
    }
  });

  it("lists private Ohio employment intake for all three 2026 residency statuses", () => {
    const ohio = taxYearSupportRows.find(row => row[0] === "2026" && row[1] === "Ohio");
    if (!ohio) throw new Error("Missing 2026 support for Ohio");
    const html = renderToStaticMarkup(<SupportPage />);

    expect(ohio[4]).toContain("Eligible full-year residents, part-year residents and nonresidents can enter and confirm actual employer and payroll records in the guided return.");
    expect(ohio[4]).toContain("ordinary wage-only single or joint returns for adults under 65 outside Ohio taxing school districts");
    expect(ohio[4]).toContain("Save the records in your private draft.");
    expect(ohio[4]).toContain("Eligible single full-year residents can review an Ohio income tax estimate after year end if they had one W-2 or changed jobs. They must confirm each employer’s payroll records, their residency and their Ohio tax account records.");
    expect(ohio[4]).toContain("Eligible couples can review a joint estimate after year end if both spouses lived in Ohio all year and each has one W-2.");
    expect(ohio[4]).toContain("couples with two confirmed children claimed for the federal child tax credit and rounded federal adjusted gross income of at least $70,244");
    expect(ohio[4]).toContain("Eligible single full-year residents age 65 or older can also review a completed-year estimate for one employer pension and Social Security if Ohio withholding covers the tax and they did not live in a taxing school district.");
    expect(ohio[4]).toContain("full return calculation and PDFs unavailable");
    expect(html).toContain(`<td>${ohio[4]}</td><td>Unavailable</td>`);
  });

  it("describes rehearsed common 2026 estimates while keeping the filing controls closed", () => {
    for (const page of [<HelpPage key="help" />, <SupportPage key="support" />]) {
      const html = renderToStaticMarkup(page);
      expect(html).toContain("Selected single filers with one W-2 can also estimate federal tax");
      expect(html).toContain("domestic bank interest, unemployment, Social Security, a cash side business");
      expect(html).toContain("mortgage interest and property tax, HSA contributions, or qualified overtime");
      expect(html).toContain("For the mortgage estimate, you can upload the original Form 1098 and match it to your entries.");
      expect(html).toContain("Confirm the property tax you paid and the highest mortgage balance during the year from your records.");
      expect(html).toContain("Some single filers with one W-2 and the standard deduction can include one qualifying cash gift. Keep the payment record and a written acknowledgment from the charity for a gift of $250 or more.");
      expect(html).toContain("Eligible single filers with no dependents whose only income is from two different employers can confirm both W-2s and estimate federal tax using the standard deduction.");
      expect(html).toContain("Some single filers can include a fully taxable employer pension with one W-2, the standard deduction and no other income.");
      expect(html).toContain("Eligible heads of household with one W-2 and one qualifying child can estimate the earned income credit when regular tax uses the full child tax credit.");
      expect(html).toContain("Eligible joint filers with one qualifying child and one or two W-2s, with at most one per spouse, can estimate the earned income credit and child tax credit, including any additional child tax credit.");
      expect(html).toContain("Some couples with two W-2s can include the American Opportunity Tax Credit.");
      expect(html).toContain("If the student is the spouse listed second on the return and each spouse has one W-2, you can verify the school’s Form 1098-T in the guided return. Use your own records to confirm tuition payments.");
      expect(html).toContain("Some joint filers with two W-2s and one qualifying child can include the child and dependent care credit");
      expect(html).toContain("when they received no employer care benefits.");
      expect(html).toContain("employer-reimbursed daycare using matching W-2 and reimbursement records.");
    }
    expect(renderToStaticMarkup(<SupportPage />))
      .toContain("An eligible single full-year Pennsylvania resident with one Ohio W-2 can estimate an Ohio refund for tax withheld in error");
    expect(PDF_MAPPING_PACKS[2026]).toMatchObject({ reviewAvailable: false, filingQualified: false });
  });

  it("describes supported 2025 review downloads and 2026 draft intake in Help", () => {
    const html = renderToStaticMarkup(<HelpPage />);
    expect(html).toContain("In supported 2025 cases, your estimate updates");
    expect(html).toContain("For 2026, you can enter and save facts");
    expect(html).toContain("For supported 2025 drafts, review the line-by-line calculations and download available review-only PDFs");
    expect(html).toContain("Filing exports are unavailable for all years.");
    const firstRunUrl = `${TAX_ENGINE_REPO_URL.replace(/\/+$/, "")}/blob/main/docs/self-hosting.md#first-run`;
    expect(html).toContain(`<a href="${firstRunUrl}">Compose first-run instructions</a>`);
    expect(html).toContain(`<a href="${firstRunUrl}">self-hosting setup</a>`);
    expect(html).not.toContain("verify them before filing");
  });
});
