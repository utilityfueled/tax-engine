/** Exercise the ordinary self-host entry and inspect the actual 2026 filing copy. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";
import { ordinaryW2CopyB } from "../../tests/fixtures/ordinary-w2-copy-b.ts";
import { printedRows } from "../../tests/pdf/printed-page-text.ts";

const web = createRequire(new URL("../../apps/web/package.json", import.meta.url));
const { chromium, expect } = web("@playwright/test");
const origin = process.argv[2];
assert.match(origin ?? "", /^http:\/\/127\.0\.0\.1:\d{1,5}$/u, "Provide the disposable loopback self-host origin");
const person = { firstName: "Jordan", middle: "A", lastName: "Example", ssn: "111-22-3333", ein: "12-3456789",
  employer: "Example Payroll", street: "100 Example Ave", city: "Seattle", state: "WA", zip: "98101", occupation: "Clerk" };
const filename = "example-employee-w2-2026.pdf";
const hash = bytes => createHash("sha256").update(bytes).digest("hex");

async function employeeCopy() {
  const doc = await PDFDocument.load(await ordinaryW2CopyB(2026, { wages: "35000.00", federalWithheld: "2000.00" }));
  const form = doc.getForm();
  // Use the official upper employee panel, leaving the second employer panel empty.
  const fields = form.getFields().filter(field => field.getName().includes(".CopyB_Top[0]."));
  for (const [slot, value] of [
    ["03", "Example Payroll\n200 Example Street\nSeattle, WA 98101"], ["08", person.street+"\nSeattle, WA 98101"],
    ["11", "35000.00"], ["12", "2170.00"], ["13", "35000.00"], ["14", "507.50"],
  ]) {
    const matches = fields.filter(field => field.getName().endsWith(".f2_"+slot+"[0]"));
    assert.equal(matches.length, 1);
    form.getTextField(matches[0].getName()).setText(value);
  }
  return Buffer.from(await doc.save());
}

async function enterReturn(page, source) {
  const button = name => page.getByRole("button", { name, exact: typeof name === "string" });
  const text = name => page.getByRole("textbox", { name, exact: typeof name === "string" });
  const label = name => page.getByLabel(name, { exact: true });
  const combo = name => page.getByRole("combobox", { name, exact: typeof name === "string" });
  const choice = name => page.locator("label").filter({ has: page.getByText(name, { exact: true }) }).locator("select");
  const next = button("Continue");
  await page.goto(origin);
  await button(/start your tax return/i).click();
  await expect(page).toHaveURL(/\/returns\/(?!new)[a-z0-9-]+(?:\?.*)?$/u);
  const returnPath = new URL(page.url()).pathname;
  await expect(page.getByRole("heading", { name: /let's tailor your return/i })).toBeVisible();
  if (await page.getByRole("heading", { name: /^upload documents$/i }).isVisible()) {
    await page.locator(".guided-segmentation .guided-nav").getByRole("button", { name: "Continue", exact: true }).click();
  }
  await page.getByRole("radio", { name: /^single/i }).check();
  await next.click();
  await page.getByRole("checkbox", { name: /w-2 wages/i }).check();
  await next.click();
  await expect(page.getByText(/did any of these happen/i)).toBeVisible();
  await next.click();
  await expect(combo("State return")).toHaveValue("");
  await button(/start my return/i).click();
  await combo("Tax year for this interview").selectOption("2026");
  for (const [name, value] of [
    ["First name", person.firstName], ["Middle name or initial", person.middle], ["Last name", person.lastName],
    ["Your date of birth", "1980-01-01"], ["Months of U.S. residency", "12"], ["Address line 1", person.street],
    ["City", person.city], ["State", person.state], ["ZIP", person.zip],
  ]) await label(name).fill(value);
  await text(/^Social Security number/).fill(person.ssn);
  await combo("State residency").selectOption("full-year");
  await page.getByRole("spinbutton", { name: /number of dependents/i }).fill("0");
  if (await button("Confirm no dependents for 2026").isVisible()) await button("Confirm no dependents for 2026").click();
  for (const name of ["Were you blind under the IRS standard-deduction definition?", "Could another taxpayer claim you as a dependent for the standard deduction?",
    "Did the primary taxpayer die during this tax year?", "Were you a dual-status alien during this tax year?",
    "Were you a nonresident alien for the standard-deduction rules?", "Is this a short tax year because of an accounting-period change?"]) {
    if (await combo(name).isVisible()) await combo(name).selectOption("false");
  }
  await choice("Did you dispose of a Qualified Opportunity Fund investment in 2026 or hold deferred gain on December 31, 2026?").selectOption("false");
  await next.click();
  await page.locator('input[type="file"]').setInputFiles({ name: filename, mimeType: "application/pdf", buffer: source });
  await button(/insert detected values/i).click();
  const more = page.getByText("More W-2 boxes", { exact: true });
  if (await more.locator("..").getAttribute("open") === null) await more.click();
  await button(/confirm all \d+ highlighted document-detected values/i).click();
  await expect(text(/^Box 1 — Wages, tips, other comp/)).toHaveValue(/^35,?000\.00$/);
  await expect(text(/^Box 2 — Federal income tax withheld/)).toHaveValue(/^2,?000\.00$/);
  await label("Original W-2 tax year").fill("2026");
  await text(/^Employer name\b/).fill(person.employer);
  await text(/^Employer EIN \(Box b\)/).fill(person.ein);
  await combo("W-2 recipient").selectOption("primary");
  if (await more.locator("..").getAttribute("open") === null) await more.click();
  for (const [name, value] of [
    [/^Box 3 — Social Security wages/, "35000.00"], [/^Box 4 — SS tax withheld/, "2170.00"],
    [/^Box 5 — Medicare wages/, "35000.00"], [/^Box 6 — Medicare tax withheld/, "507.50"],
    [/^Box 7 — Social Security tips/, "0.00"], [/^Box 8 — Allocated tips/, "0.00"],
    [/^Box 10 — Dependent-care benefits/, "0.00"], [/^Box 12 code W — Employer HSA contributions/, "0.00"],
  ]) { await text(name).fill(value); await text(name).press("Tab"); }
  await combo(/^State reporting on this W-2/).selectOption("none");
  const add = button("Add federal paper return details");
  for (let section=0; section<11 && !(await add.isVisible()); section++) {
    await next.click();
    const skip = button(/skip this section/i);
    if (await skip.isVisible()) await skip.click();
  }
  await add.scrollIntoViewIfNeeded();
  await add.click();
  await choice("W-2 Copy B delivery").selectOption("uploaded-original");
  await choice("Original W-2 Copy B PDF").selectOption({ label: filename });
  for (const [name, value] of [
    ["Employee first name on W-2 (Box e)", person.firstName], ["Employee middle initial on W-2 (Box e)", person.middle],
    ["Employee last name on W-2 (Box e)", person.lastName], ["Employee SSN on W-2 (Box a)", person.ssn], ["Your occupation", person.occupation],
  ]) await label(name).fill(value);
  await choice("Was your main home in the United States for more than half of 2026?").selectOption("true");
  await choice("At filing, are you a U.S. citizen, U.S. national, or an alien lawfully authorized to work in the United States?").selectOption("true");
  for (const [question, value] of [
    ["Do you need to answer Yes to the Form 1040 digital asset question?", "false"],
    ["Do you want $3 to go to the Presidential Election Campaign Fund?", "false"], ["Do you want to name a third-party designee?", "false"],
    ["Did the IRS assign you an IP PIN to use for this return?", "false"], ["Are you preparing this return yourself?", "true"],
    ["I checked the original Copy B against the W-2 information entered above.", "true"],
    ["I reviewed my federal records and confirm I have no dependents, other income, adjustments, credits, additional taxes or other federal payments.", "true"],
  ]) await choice(question).selectOption(value);
  const confirm = button("Confirm federal paper sources");
  await confirm.scrollIntoViewIfNeeded();
  await confirm.click();
  await expect(page.getByText(/Federal paper sources confirmed/)).toBeVisible();
  const finish = button(/open full return/i);
  for (let section=0; section<4 && !(await finish.isVisible()); section++) await next.click();
  await finish.click();
  return returnPath;
}

async function filingCopy(page, source) {
  const privatePaper = page.getByRole("region", { name: "Private federal paper rehearsal", exact: true });
  await expect(privatePaper).toContainText(/2026 IRS tax table is final/i);
  await privatePaper.getByRole("button", { name: "Prepare federal paper copies", exact: true }).click();
  async function download(name, suggested) {
    const link = privatePaper.getByRole("link", { name, exact: true });
    const [file] = await Promise.all([page.waitForEvent("download"), link.click()]);
    assert.equal(file.suggestedFilename(), suggested);
    const bytes = await readFile(await file.path());
    await file.delete();
    return bytes;
  }
  const form = await download("Download Form 1040", "form-1040-2026.pdf");
  const copy = await download("Download original W-2 Copy B", "w2-copy-b-2026.pdf");
  assert(source.equals(copy), "The downloaded employee W-2 must match every source byte");
  assert.equal((await PDFDocument.load(form)).getPageCount(), 2);
  const [front, back] = await printedRows(form, [1, 2]);
  // Locate the drawn text in the official 2026 rectangles, including both
  // wages and withholding. The same values also appear elsewhere on the form.
  const cells = [
    [front, "Jordan A", 36,684,252,696], [front, "Example",253,684,467,696],
    [front, person.street,36,636.5,416,650], [front, person.city,36,612.5,330,626],
    [front, person.state,332,612.5,395,626], [front, person.zip,397,612.5,467,626],
    [front, "35000",504,330,576,342], [back, "16100",505,684.5,576,696],
    [back, "18900",505,624.5,576,636], [back, "2023",505,612.5,576,624],
    [back, "2023",505,492.5,576,504], [back, "2000",411.4,468.5,481.4,480],
    [back, "2000",505,270.5,576,282], [back, "23",505,198.5,576,210],
  ];
  for (const [rows, value, left, bottom, right, top] of cells) {
    assert.equal(rows.filter(({ str, transform: [,,,,x,y] }) =>
      str === value && x >= left && x < right && y >= bottom && y < top).length, 1, "Unexpected printed cell at "+left+", "+bottom);
  }
  const contents = (rows, left, bottom, right, top) => rows.filter(({ transform: [,,,,x,y] }) =>
    x >= left && x < right && y >= bottom && y < top).map(({ str }) => str).join("").replaceAll(/\s/gu, "");
  assert.equal(contents(front, 469,684.5,576,698), person.ssn.replaceAll("-", ""), "Incorrect printed taxpayer SSN");
  const official = await readFile(new URL("../../forms/blank/2026/f1040.pdf", import.meta.url));
  const [blankBack] = await printedRows(official, [2]);
  // A balance-due return leaves refund, bank, signature and date fields for their proper use.
  for (const region of [[505,258.5,576,269.5],[505,246.5,576,257.5],[36,114.5,310,128]]) {
    assert.equal(contents(back, ...region), contents(blankBack, ...region));
  }
  await privatePaper.getByText("Mail a check or money order with Form 1040-V", { exact: true }).click();
  await privatePaper.getByLabel("Payment method", { exact: true }).selectOption("check");
  await privatePaper.getByLabel("Amount on the check or money order", { exact: true }).fill("23.00");
  await privatePaper.getByRole("button", { name: "Prepare payment voucher", exact: true }).click();
  const voucher = await download("Download Form 1040-V", "form-1040-v-2026.pdf");
  assert.equal((await PDFDocument.load(voucher)).getPageCount(), 2);
  const [payment, mailing] = await printedRows(voucher, [1, 2]);
  const paymentFields = [
    [person.ssn.replaceAll("-", ""), 36,131,194,144], ["23.00",460,131,574,156],
    ["Jordan A",37,107,295,122], [person.lastName,296,107,576,122],
    [person.street,37,60,251,74], [person.city,296,60,489,74],
    [person.state,490,60,518,74], [person.zip,518,60,576,74],
  ];
  for (const [value, left, bottom, right, top] of paymentFields) {
    assert.equal(contents(payment, left, bottom, right, top), value.replaceAll(" ", ""), "Incorrect voucher cell at "+left+", "+bottom);
  }
  assert.match(mailing.map(row => row.str).join(" "), /Washington/u);
  return { printedCells: cells.length + 1, emptyRegions: 3, voucherCells: paymentFields.length,
    formSha256: hash(form), originalSha256: hash(copy), voucherSha256: hash(voucher) };
}

const source = await employeeCopy();
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", acceptDownloads: true });
  let foreignRequests = 0, pageErrors = 0;
  await context.route(url => ["https:", "http:"].includes(url.protocol) && url.origin !== origin, async route => {
    foreignRequests++; await route.abort();
  });
  const page = await context.newPage();
  page.on("pageerror", () => pageErrors++);
  page.setDefaultTimeout(30000);
  const returnPath = await enterReturn(page, source);
  const first = await filingCopy(page, source);
  await page.goto(origin);
  const id = returnPath.split("/").at(-1);
  const card = page.getByRole("listitem").filter({ hasText: "Tax Return " + id });
  await card.getByRole("link", { name: "Continue tax return " + id, exact: true }).click();
  await expect(page).toHaveURL(url => url.origin === origin && url.pathname === returnPath && (url.search === "" || url.search === "?local=1"));
  const reopened = await filingCopy(page, source);
  assert.equal(foreignRequests, 0);
  assert.equal(pageErrors, 0);
  console.log(JSON.stringify({ year: 2026, filingStatus: "single", tax: "2023", withholding: "2000", due: "23", first, reopened }));
} finally {
  await browser.close();
}
