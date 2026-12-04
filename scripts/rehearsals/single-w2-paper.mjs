/** Exercise the ordinary self-host entry for the estimate or private filing-copy rehearsal. */
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createHash, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { URL } from "node:url";
import { PDFDocument } from "pdf-lib";
import { ordinaryW2CopyB } from "../../tests/fixtures/ordinary-w2-copy-b.ts";
import { printedRows } from "../../tests/pdf/printed-page-text.ts";

const web = createRequire(new URL("../../apps/web/package.json", import.meta.url));
const { chromium, expect } = web("@playwright/test");
const origin = process.argv[2];
assert.match(origin ?? "", /^http:\/\/127\.0\.0\.1:\d{1,5}$/u, "Provide the disposable loopback self-host origin");
const mode = process.argv[3] ?? "private";
assert.ok(mode === "stock" || mode === "private", "Choose stock or private mode");
const person = { firstName: "Jordan", middle: "A", lastName: "Example", ssn: "111-22-3333", ein: "12-3456789",
  employer: "Example Payroll", street: "100 Example Ave", city: "Seattle", state: "WA", zip: "98101", occupation: "Clerk" };
const filename = "example-employee-w2-2026.pdf";
const hash = bytes => createHash("sha256").update(bytes).digest("hex");

async function employeeCopy(withholding) {
  const doc = await PDFDocument.load(await ordinaryW2CopyB(2026, { wages: "35000.00", federalWithheld: withholding + ".00" }));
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

async function enterReturn(page, source, withholding, separatePaper) {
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
  const more = page.getByText("More W-2 boxes", { exact: true });
  if (separatePaper) {
    for (const [field, amount] of [[text(/^Box 1 — Wages, tips, other comp/), "35000.00"], [text(/^Box 2 — Federal income tax withheld/), withholding + ".00"]]) {
      await expect(field).toHaveValue("");
      await field.fill(amount);
      await field.press("Tab");
    }
  } else {
    await page.locator('input[type="file"]').setInputFiles({ name: filename, mimeType: "application/pdf", buffer: source });
    await button(/insert detected values/i).click();
    if (await more.locator("..").getAttribute("open") === null) await more.click();
    await button(/confirm all \d+ highlighted document-detected values/i).click();
  }
  await expect(text(/^Box 1 — Wages, tips, other comp/)).toHaveValue(/^35,?000\.00$/);
  assert.equal((await text(/^Box 2 — Federal income tax withheld/).inputValue()).replaceAll(",", ""), withholding + ".00");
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
  const add = button(mode === "stock" ? "Add federal estimate details" : "Add federal paper return details");
  for (let section=0; section<11 && !(await add.isVisible()); section++) {
    await next.click();
    const skip = button(/skip this section/i);
    if (await skip.isVisible()) await skip.click();
  }
  await add.scrollIntoViewIfNeeded();
  await add.click();
  await choice(mode === "stock" ? "Original W-2 Copy B format" : "W-2 Copy B delivery")
    .selectOption(separatePaper ? "separate-paper" : "uploaded-original");
  if (separatePaper) {
    await label("Reference for this W-2 original").fill("Example Payroll, 2026 paper Copy B");
    const statutory = choice("Is the statutory employee box marked in Box 13 of this W-2?");
    await expect(statutory).toHaveValue("");
    await statutory.selectOption("false");
  } else {
    await choice("Original W-2 Copy B PDF").selectOption({ label: filename });
  }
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
    ["Do you have a qualifying child for the earned income credit, including a child the other parent claims as a dependent?", "false"],
    ["I reviewed my federal records and confirm I have no dependents, other income, adjustments, credits, additional taxes or other federal payments.", "true"],
  ]) await choice(question).selectOption(value);
  const confirm = button(mode === "stock" ? "Confirm federal estimate details" : "Confirm federal paper sources");
  await confirm.scrollIntoViewIfNeeded();
  await confirm.click();
  if (mode === "stock") {
    const estimateDetails = page.getByRole("region", { name: "Federal estimate details", exact: true });
    await expect(estimateDetails.getByText("Federal estimate details confirmed.", { exact: true })).toBeVisible();
    await expect(estimateDetails).toContainText("Keep your W-2 Copy B with your records.");
    await expect(estimateDetails).not.toContainText(/sign and date the printed return|attach to the signed form/i);
  } else {
    await expect(page.getByText(/Federal paper sources confirmed/)).toBeVisible();
  }
  const finish = button(/open full return/i);
  for (let section=0; section<4 && !(await finish.isVisible()); section++) await next.click();
  await finish.click();
  return returnPath;
}

// Sample the interior of each checkbox on the rendered paper against the official blank.
const boxes = [
  [1,568,637.3,true], [1,482.4,589.5,false], [1,525.6,589.5,false],
  [1,95.6,578,true], [1,138.8,578,false], [1,518.4,512,false], [1,554.4,512,true],
  [1,165.6,488.5,true], [2,432,176.25,false], [2,540,176.25,true],
  [2,377.4,236,"checking"], [2,435,236,"savings"],
];
async function checkboxInk(bytes) {
  const { getDocument } = await import("../../apps/web/node_modules/pdfjs-dist/legacy/build/pdf.mjs");
  const fonts = new URL("../../apps/web/node_modules/pdfjs-dist/standard_fonts/", import.meta.url);
  const task = getDocument({ data: Uint8Array.from(bytes), standardFontDataUrl: fonts.pathname, useWorkerFetch: false });
  const doc = await task.promise;
  const counts = [];
  try {
    for (const pageNumber of [1, 2]) {
      const pdfPage = await doc.getPage(pageNumber);
      const viewport = pdfPage.getViewport({ scale: 3 });
      const canvas = doc.canvasFactory.create(viewport.width, viewport.height);
      try {
        await pdfPage.render({ canvasContext: canvas.context, viewport }).promise;
        for (const [number,x,y] of boxes) {
          if (number !== pageNumber) continue;
          const left = Math.ceil(3 * (x + 1.5));
          const top = Math.ceil(viewport.height - 3 * (y + 6.5));
          const width = Math.floor(3 * (x + 6.5)) - left;
          const height = Math.floor(viewport.height - 3 * (y + 1.5)) - top;
          const { data } = canvas.context.getImageData(left, top, width, height);
          let count = 0;
          for (let i = 0; i < data.length; i += 4) {
            if (data[i] + data[i + 1] + data[i + 2] < 330) count++;
          }
          counts.push(count);
        }
      } finally {
        doc.canvasFactory.destroy(canvas);
      }
    }
    return counts;
  } finally {
    await task.destroy();
  }
}
const official = await readFile(new URL("../../forms/blank/2026/f1040.pdf", import.meta.url));
const blankInk = mode === "private" ? await checkboxInk(official) : undefined;

async function experimentalEstimate(page, withholding) {
  const estimate = page.getByRole("region", { name: "Federal Form 1040 estimate", exact: true });
  await expect(estimate).toContainText("Estimated amounts using the final 2026 IRS tax table.");
  await expect(estimate).toContainText("Viva La Tax does not provide a filing copy for this 2026 estimate.");
  for (const [label, value] of [
    ["Wages · line 1a", "35000"], ["Tax · line 16", "2023"],
    ["W-2 withholding · line 25a", withholding], ["Amount due · line 37", "23"],
  ]) {
    const row = estimate.locator("dl > div").filter({ has: page.getByText(label, { exact: true }) });
    await expect(row.locator("dd")).toHaveText("$" + value);
  }
  await expect(estimate.locator("details")).toHaveCount(0);
  await expect(estimate.getByRole("link", { name: /IRS mailing address/i })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Private federal paper rehearsal", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^Download (Form 1040|original W-2 Copy B)/i })).toHaveCount(0);
  for (const form of ["f1040", "f1040v"]) {
    const blank = await page.request.get(`${origin}/api/workspace/paper-rehearsal-blank?year=2026&form=${form}`);
    assert.equal(blank.status(), 404);
  }
  return { withholding, due: "23", filingCopyAvailable: false, blankRoutes: 404 };
}

async function filingCopy(page, source, withholding, bank, separatePaper) {
  const exactWithholding = withholding === "2023";
  const privatePaper = page.getByRole("region", { name: "Private federal paper rehearsal", exact: true });
  await expect(privatePaper).toContainText(/2026 IRS tax table is final/i);
  if (bank) {
    const routing = privatePaper.getByRole("textbox", { name: /^Routing number/ });
    const account = privatePaper.getByRole("textbox", { name: /^Account number/ });
    await expect(routing).toHaveValue("");
    await expect(account).toHaveValue("");
    await routing.fill(bank.routing);
    await account.fill(bank.account);
    await privatePaper.getByRole("combobox", { name: /^Account type/ }).selectOption(bank.type);
    await privatePaper.getByRole("checkbox", { name: /I checked both bank numbers/ }).check();
  }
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
  if (separatePaper) {
    await expect(privatePaper.getByText("Attach your separately confirmed paper W-2 Copy B.", { exact: true })).toBeVisible();
    await expect(privatePaper.getByRole("link", { name: "Download original W-2 Copy B", exact: true })).toHaveCount(0);
  } else {
    const copy = await download("Download original W-2 Copy B", "w2-copy-b-2026.pdf");
    assert(source.equals(copy), "The downloaded employee W-2 must match every source byte");
  }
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
    [back, "2023",505,492.5,576,504], [back, withholding,411.4,468.5,481.4,480],
    [back, withholding,505,270.5,576,282],
  ];
  if (exactWithholding) cells.push([back, withholding,505,432.5,576,444]); // total withholding on line 25d
  if (bank) cells.push([back, "477",505,258.5,576,270], [back, "477",505,246.5,576,258]);
  else if (!exactWithholding) cells.push([back, "23",505,198.5,576,210]);
  for (const [rows, value, left, bottom, right, top] of cells) {
    assert.equal(rows.filter(({ str, transform: [,,,,x,y] }) =>
      str === value && x >= left && x < right && y >= bottom && y < top).length, 1, "Unexpected printed cell at "+left+", "+bottom);
  }
  const contents = (rows, left, bottom, right, top) => rows.filter(({ transform: [,,,,x,y] }) =>
    x >= left && x < right && y >= bottom && y < top).map(({ str }) => str).join("").replaceAll(/\s/gu, "");
  assert.equal(contents(front, 469,684.5,576,698), person.ssn.replaceAll("-", ""), "Incorrect printed taxpayer SSN");
  const [blankBack] = await printedRows(official, [2]);
  const empty = [[36,114.5,310,128]];
  if (bank || exactWithholding) empty.push([505,198.5,576,210]); // line 37
  if (!bank) empty.push([505,258.5,576,269.5], [505,246.5,576,257.5]); // lines 34 and 35a
  if (exactWithholding) empty.push([181,234,308.6,246], [181,223,423.8,235]); // bank numbers
  for (const region of empty) {
    assert.equal(contents(back, ...region), contents(blankBack, ...region));
  }
  const ink = await checkboxInk(form);
  for (const [i, [pageNumber,x,y,expected]] of boxes.entries()) {
    const checked = expected === true || expected === bank?.type;
    const difference = ink[i] - blankInk[i];
    assert.ok(checked ? difference > 10 : Math.abs(difference) < 5, "Incorrect printed checkbox on page "+pageNumber+" at "+x+", "+y);
  }
  const result = { renderedCheckboxes: boxes.length, printedCells: cells.length + 1, emptyRegions: empty.length, formSha256: hash(form), originalSha256: hash(source) };
  if (bank) {
    for (const [number, slots, span, low] of [[bank.routing, 9, 127.6, 234], [bank.account, 17, 242.8, 223]]) {
      for (let index = 0; index < slots; index++) {
        const left = 181 + index * span / slots;
        assert.equal(contents(back, left, low, left + span / slots, low + 12), number[index] ?? "", "Incorrect direct-deposit cell");
      }
    }
    await expect(privatePaper.getByText("Mail a check or money order with Form 1040-V", { exact: true })).toHaveCount(0);
    return { ...result, directDepositCells: 26, accountType: bank.type };
  }
  if (exactWithholding) {
    const summary = page.getByRole("region", { name: "Federal Form 1040 estimate", exact: true });
    const due = summary.locator("dl > div").filter({ has: page.getByText("Amount due · line 37", { exact: true }) });
    await expect(due.locator("dd")).toHaveText("$0");
    await expect(privatePaper.getByRole("textbox", { name: /^Routing number|^Account number/ })).toHaveCount(0);
    await expect(privatePaper.getByRole("combobox", { name: /^Account type/ })).toHaveCount(0);
    await expect(privatePaper.getByText("Mail a check or money order with Form 1040-V", { exact: true })).toHaveCount(0);
    await expect(privatePaper.getByRole("link", { name: "Download Form 1040-V", exact: true })).toHaveCount(0);
    return { ...result, separateCopyBAttachment: separatePaper, blankSettlementLines: ["34", "35a", "37"] };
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
  return { ...result, voucherCells: paymentFields.length, voucherSha256: hash(voucher) };
}

async function restoreUploadedReturn(browser, page, id, source, withholding) {
  const password = randomBytes(24).toString("base64url");
  await page.goto(origin);
  const card = page.getByRole("listitem").filter({ hasText: "Tax Return " + id });
  await card.getByText("Back up this return", { exact: true }).click();
  await card.getByLabel(/Backup password/).fill(password);
  const [download] = await Promise.all([
    page.waitForEvent("download"), card.getByRole("button", { name: "Download encrypted backup" }).click(),
  ]);
  const archive = await readFile(await download.path());
  await download.delete();
  const envelope = JSON.parse(archive.toString("utf8"));
  assert.equal(envelope.format, "tax-engine-encrypted-recovery");
  assert.equal(envelope.cipher, "AES-256-GCM");
  assert.ok(typeof envelope.ciphertext === "string" && envelope.ciphertext.length > 0);

  const context = await browser.newContext({ acceptDownloads: true, serviceWorkers: "block" });
  try {
    let foreignRequests = 0, pageErrors = 0;
    await context.route(url => ["https:", "http:"].includes(url.protocol) && url.origin !== origin, async route => {
      foreignRequests++;
      await route.abort();
    });
    const restored = await context.newPage();
    restored.on("pageerror", () => pageErrors++);
    await restored.goto(origin);
    await restored.getByText("Restore an encrypted backup", { exact: true }).click();
    await expect(restored.getByRole("link", { name: /^Continue tax return / })).toHaveCount(0);
    const controls = restored.locator("details").filter({ has: restored.getByText("Restore an encrypted backup", { exact: true }) });
    await controls.locator('input[type="file"]').setInputFiles({ name: "return.recovery.json", mimeType: "application/json", buffer: archive });
    await controls.getByLabel(/Backup password/).fill(password);
    await controls.getByRole("button", { name: "Restore as new local return" }).click();
    await expect(controls.getByRole("status")).toContainText("Restored 1 original document");
    await controls.getByRole("link", { name: "Open restored return" }).click();
    await expect(restored).toHaveURL(url => url.origin === origin && url.search === "?local=1" &&
      /^\/returns\/[\w-]+$/u.test(url.pathname) && url.pathname !== "/returns/" + id);
    const filing = await filingCopy(restored, source, withholding, undefined, false);
    assert.equal(foreignRequests, 0);
    assert.equal(pageErrors, 0);
    return { originalDocuments: 1, newLocalReturn: true, filing };
  } finally {
    await context.close();
  }
}

async function rehearse(browser, withholding, { banks, separatePaper = false, checkBackup = false } = {}) {
  const source = await employeeCopy(withholding);
  if (separatePaper) {
    const original = (await PDFDocument.load(source)).getForm();
    const prefix = "topmostSubform[0].CopyB[0].CopyB_Top[0].Col_Right[0].";
    assert.equal(original.getTextField(prefix + "Box1_ReadOrder[0].f2_09[0]").getText(), "35000.00");
    assert.equal(original.getTextField(prefix + "f2_10[0]").getText(), withholding + ".00");
    assert.equal(original.getCheckBox(prefix + "Statutory_ReadOrder[0].c2_2[0]").isChecked(), false);
  }
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", acceptDownloads: true });
  let foreignRequests = 0, pageErrors = 0;
  await context.route(url => ["https:", "http:"].includes(url.protocol) && url.origin !== origin, async route => {
    foreignRequests++; await route.abort();
  });
  const page = await context.newPage();
  page.on("pageerror", () => pageErrors++);
  page.setDefaultTimeout(30000);
  const returnPath = await enterReturn(page, source, withholding, separatePaper);
  const first = mode === "stock" ? await experimentalEstimate(page, withholding)
    : await filingCopy(page, source, withholding, banks?.[0], separatePaper);
  await page.goto(origin);
  const id = returnPath.split("/").at(-1);
  const card = page.getByRole("listitem").filter({ hasText: "Tax Return " + id });
  await card.getByRole("link", { name: "Continue tax return " + id, exact: true }).click();
  await expect(page).toHaveURL(url => url.origin === origin && url.pathname === returnPath && (url.search === "" || url.search === "?local=1"));
  const reopened = mode === "stock" ? await experimentalEstimate(page, withholding)
    : await filingCopy(page, source, withholding, banks?.[1], separatePaper);
  if (separatePaper) {
    const verified = await page.evaluate(workspaceId => {
      const saved = JSON.parse(globalThis.localStorage.getItem("tax-engine.guided-flow-state.v1:" + workspaceId));
      const original = saved?.federalOrdinaryPaperDraft;
      return original?.copyBDelivery === "separate-paper" && original.paperStatutoryEmployee === false
        && original.copyBConfirmed === true && !original.copyBDocumentId && !original.attachment;
    }, id);
    assert.equal(verified, true, "The reopened return must retain the separately checked paper W-2");
  }
  const recovered = checkBackup ? await restoreUploadedReturn(browser, page, id, source, withholding) : undefined;
  assert.equal(foreignRequests, 0);
  assert.equal(pageErrors, 0);
  await context.close();
  return { year: 2026, filingStatus: "single", wages: "35000", tax: "2023", withholding, first, reopened, recovered };
}

const browser = await chromium.launch();
try {
  if (mode === "stock") {
    const due = await rehearse(browser, "2000");
    console.log(JSON.stringify(due));
  } else {
    const due = await rehearse(browser, "2000", { checkBackup: true });
    const refund = await rehearse(browser, "2500", { banks: [
      { routing: "021000021", account: "000TEST-ONE", type: "checking" },
      { routing: "021000021", account: "000TEST-TWO", type: "savings" },
    ] });
    const exact = await rehearse(browser, "2023", { separatePaper: true });
    console.log(JSON.stringify({ ...due, due: "23", refundCase: { ...refund, refund: "477" }, manualExactCase: { ...exact, due: "0", refund: "0" } }));
  }
} finally {
  await browser.close();
}
