import { PDFName, PDFDict, type PDFDocument } from "pdf-lib";

// ─── PDF Field Names ──────────────────────────────────────────────────────
// Exact field names from the 2025 PA-40 fillable PDF.
// Note: some fields have deliberate typos/spacing per the official PDF.

export const PA_40_FIELDS = {
  // ── Taxpayer Identity / Address ──
  primarySSN: "Enter SSN shown first without dashes or spaces",
  spouseSSN: "Enter SSN of spouse without dashes or spaces",
  primaryFirstName: "Use all caps to enter taxpayer's first name",
  primaryLastName: "Use all caps to enter taxpayer's last name",
  primarySuffix: "Use all caps to enter suffixes such as JR, SR, III",
  primaryMiddleInitial: "Use Cap For Your Middle Initial",
  spouseFirstName: "Use all caps to enter spouse's first name",
  spouseLastName: "Use all caps to enter spouse's last name if different from above",
  spouseSuffix: "Use all caps to enter spouse's suffixes such as JR, SR, III",
  spouseMiddleInitial: "Use Cap For Your Spouse's Middle Initial",
  addressLine1: "Use all caps to enter First Line of Address",
  addressLine2: "Use all caps to enter Second Line of Address",
  city: "Use all caps to enter City or Post Office",
  state: "Use all caps to enter two character State abbreviation",
  zip: "Enter five digit Zip Code",
  countryCode: "Use all caps to enter two character Country Code",
  phone: "Enter Daytime Telephone Number without parenthesis, dashes or spaces",
  page2Names: "Name(s)",

  // ── Filing Info ──
  schoolCode: "Enter five digit School Code from list on pags 42 & 43",
  schoolDistrictName: "Name of School District",
  partYearFrom: "Part Year Resident from",
  partYearTo: "Part year resident to",
  finalReturn: "Final Return",
  yourOccupation: "Your Occupation",
  spouseOccupation: "Spouse's occupation",
  dependents: "Dependents",

  // ── Checkboxes ──
  extension: "Extension",
  amendedReturn: "Amended Return",
  residencyStatus: "Residency Status",
  filingStatus: "Filing Status",
  farmers: "Farmers",
  line4Loss: "4. Loss",
  line5Loss: "5. Loss",
  line6Loss: "6. Loss",
  taxForgiveness: "Tax Forgiveness",
  rev1630: "27. REV-1630",
  eFileOptOut: "E-File Opt Out",
  rev459B: "Form REV-459B",
  deceasedTaxpayer: "Taxpayer",
  deceasedSpouse: "Spouse",
  deceased: "Deceased",

  // ── Income Lines ──
  line1a: "1a. Gross Compensation",
  line1b: "1b. Unreimbursed Employee Business Expenses",
  line1c: "1c. Net Compensation",
  line2: "2. Interest Income",
  // Note: double space in official field name
  line3: "3. Dividend  and Capital Gains Distributions Income",
  line4: "4. Net Income or Loss from the Operation of a Business, etc",
  line5: "5. Net Gain or Loss from Sale, etc. of Property",
  line6: "6. Net Income or Loss from Rents, etc",
  line7: "7. Estate or Trust income",
  line8: "8. Gambling and Lottery Winnings",
  line9: "9. Total PA Taxable Income",
  // Note: double space in official field name
  line10Code: "Code",
  line10: "10.  Other Deductions",
  line11: "11. Adjusted PA Taxable Income",

  // ── Tax / Payments / Credits ──
  line12: "12. PA Tax Liability. Multiply Line 11 by 3.07%",
  line13: "13. Total PA Tax Withheld",
  line14: "14. Credit from your PA Income Tax Return",
  line15: "15. Estimated Installment Payments",
  line16: "16. Extension Payment",
  // Note: typo "Nonredsident" in official field name
  line17: "17. Nonredsident Tax Withheld",
  // Note: no space after period in official field name
  line18: "18.Total Estimated Payments and Credits",
  line20: "20. Total Eligibility Income",
  line21: "21. Tax Forgiveness Credit",
  line22: "22. Resident Credit",
  // Note: no space after period in official field name
  line23: "23.Total Other Credits",
  line24: "24. Total Payments and Credits",
  line25: "25. USE TAX",
  line26: "26. TAX DUE",
  // Note: no space after period in official field name
  line27: "27.Penalties and Interest",
  line27Code: "27. Code",
  line28: "28. TOTAL PAYMENT",
  line29: "29. OVERPAYMENT",
  line30: "30. Refund",
  line31: "31. Credit",

  // ── Donations (lines 32–36) ──
  line32Code: "32. Refund",
  line32: "32. Refund donation line",
  line33Code: "33. Refund",
  line33: "33. Refund donation line",
  line34Code: "34. Refund",
  line34: "34. Refund donation line",
  line35Code: "35. Refund",
  line35: "35. Refund donation line",
  line36Code: "36. Refund",
  line36: "36. Refund donation line",

  // ── Signature / Preparer ──
  date: "Date",
  preparerSSNPTIN: "Preparerês SSN / PTIN",
  preparerName: "Preparer's Name",
  preparerPhone: "Preparer's Telephone Number",
  firmFEIN: "Firm FEIN",
  taxpayerDateOfDeath: "Taxpayer Date of Death",
  spouseDateOfDeath: "Spouse Date of Death",
} as const;

export function preparePA40OfficialWidget(form: ReturnType<PDFDocument["getForm"]>, name: string) {
  const field = form.getField(name);
  const widgets = field.acroField.getWidgets();
  for (const widget of widgets) {
    const normal = widget.dict.lookup(PDFName.of("AP"), PDFDict).lookup(PDFName.of("N"), PDFDict);
    // Keep official on-state streams even when the actual selection is unknown.
    // A blank Off stream prevents default save from regenerating the whole group.
    if (!normal.has(PDFName.of("Off"))) {
      const box = widget.getRectangle();
      normal.set(PDFName.of("Off"), form.doc.context.register(form.doc.context.flateStream("", {
        Type: "XObject", Subtype: "Form", BBox: [0, 0, box.width, box.height],
      })));
    }
  }
  form.markFieldAsClean(field.ref);
  return { field, widgets };
}

export function selectPA40OfficialWidget(form: ReturnType<PDFDocument["getForm"]>, name: string, value: string): void {
  const { field, widgets } = preparePA40OfficialWidget(form, name);
  if (!widgets.some(widget => widget.getOnValue()?.toString() === `/${value}`)) throw new Error(`PA40 official field has no selected appearance: ${name}`);
  // The official group is FT=Btn without the radio flag. check() selects only
  // its first widget. Set the canonical value and exclusive actual appearance.
  field.acroField.dict.set(PDFName.of("V"), PDFName.of(value));
  for (const widget of widgets) widget.setAppearanceState(PDFName.of(widget.getOnValue()?.toString() === `/${value}` ? value : "Off"));
}
