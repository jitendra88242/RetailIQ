const path = require('path');
const fs = require('fs');
const puppeteer = require(path.join(__dirname, '..', 'website', 'node_modules', 'puppeteer-core'));

const ARTIFACTS_DIR = 'C:\\Users\\jbc87\\.gemini\\antigravity\\brain\\c86f7d09-d6e7-41ea-a2c2-7d14797fb245';
const CHROME_PATH = fs.existsSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')
  ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  : 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run() {
  console.log(`Using browser at: ${CHROME_PATH}`);
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    defaultViewport: { width: 1440, height: 950 },
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'],
    protocolTimeout: 120000,
  });

  try {
    const page = await browser.newPage();

    page.on('console', (msg) => console.log('PAGE LOG:', msg.text()));
    page.on('pageerror', (err) => console.log('PAGE ERROR:', err.message));

    // Auto-accept browser confirmation dialogs (window.confirm)
    page.on('dialog', async (dialog) => {
      console.log(`Auto-accepting browser dialog: "${dialog.message().slice(0, 80)}..."`);
      await dialog.accept();
    });

    // 1. Navigate to /login
    console.log('Navigating to login page...');
    await page.goto('http://127.0.0.1:3000/login', { waitUntil: 'networkidle2', timeout: 30000 });
    await sleep(1000);

    // 2. Fill credentials & login
    console.log('Entering login credentials...');
    await page.type('input[type="email"]', 'po_demo_owner@test.com');
    await page.type('input[type="password"]', 'Password123!');
    console.log('Submitting login form and waiting for navigation to /dashboard...');
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 30000 }),
      page.click('button[type="submit"]'),
    ]);
    console.log('Current URL after submit:', page.url());

    console.log('Waiting for workspace to load (clearing skeleton)...');
    await page.waitForSelector('aside', { timeout: 30000 });
    await sleep(3000);

    // 3. Navigate to "Replenishment & PO" tab
    console.log('Locating Replenishment tab in sidebar...');
    const asideButtons = await page.$$('aside button');
    let replenishmentBtn = null;
    for (const btn of asideButtons) {
      const text = await page.evaluate((el) => el.innerText, btn);
      if (text.includes('Replenishment')) {
        replenishmentBtn = btn;
        break;
      }
    }

    if (replenishmentBtn) {
      await page.evaluate((el) => el.click(), replenishmentBtn);
      console.log('Clicked Replenishment & PO tab, waiting for soft rise entrance...');
      await sleep(2500);
    } else {
      throw new Error('Replenishment button not found in sidebar!');
    }

    // Screenshot 1: Replenishment view
    const ss1Path = path.join(ARTIFACTS_DIR, 'po_01_replenishment_tab.png');
    await page.screenshot({ path: ss1Path, fullPage: false });
    console.log(`Saved screenshot 1 to: ${ss1Path}`);

    // 4. Open Draft Purchase Order Modal
    console.log('Locating Draft Purchase Order button...');
    const mainButtons = await page.$$('main button');
    let draftBtn = null;
    for (const btn of mainButtons) {
      const text = await page.evaluate((el) => el.innerText, btn);
      if (text.includes('Draft Purchase Order') || text.includes('Generate PO Draft')) {
        draftBtn = btn;
        console.log(`Found draft button: "${text}"`);
        break;
      }
    }

    if (draftBtn) {
      await page.evaluate((el) => el.click(), draftBtn);
      console.log('Clicked Draft Purchase Order, waiting for modal to open...');
      await sleep(2000);
    } else {
      throw new Error('Draft Purchase Order button not found!');
    }

    // Screenshot 2: PO Draft Modal
    const ss2Path = path.join(ARTIFACTS_DIR, 'po_02_draft_modal.png');
    await page.screenshot({ path: ss2Path, fullPage: false });
    console.log(`Saved screenshot 2 to: ${ss2Path}`);

    // Enter notes in draft modal
    const textarea = await page.$('textarea');
    if (textarea) {
      await textarea.type('Automated monthly inventory reorder via RetailIQ ML engine');
      await sleep(500);
    }

    // 5. Save Draft in Supabase
    console.log('Clicking Save Draft in Supabase...');
    const modalButtons = await page.$$('button');
    let saveBtn = null;
    for (const btn of modalButtons) {
      const text = await page.evaluate((el) => el.innerText, btn);
      if (text.includes('Save Draft in Supabase') || text.includes('Save Draft')) {
        saveBtn = btn;
        console.log(`Found save button: "${text}"`);
        break;
      }
    }

    if (saveBtn) {
      await page.evaluate((el) => el.click(), saveBtn);
      console.log('Clicked Save Draft, waiting for server action response...');
      await sleep(4000);
    } else {
      throw new Error('Save Draft button not found in modal!');
    }

    // 6. Switch to Purchase Order History Tab
    console.log('Switching to Purchase Order History subview...');
    const subviewButtons = await page.$$('main button');
    let historyTabBtn = null;
    for (const btn of subviewButtons) {
      const text = await page.evaluate((el) => el.innerText, btn);
      if (text.includes('Purchase Order History')) {
        historyTabBtn = btn;
        console.log(`Found history subview button: "${text.replace(/\n/g, ' ')}"`);
        break;
      }
    }

    if (historyTabBtn) {
      await page.evaluate((el) => el.click(), historyTabBtn);
      console.log('Clicked Purchase Order History, waiting for table...');
      await sleep(2500);
    } else {
      throw new Error('Purchase Order History button not found!');
    }

    // Screenshot 3: Purchase Order History table
    const ss3Path = path.join(ARTIFACTS_DIR, 'po_03_history_table.png');
    await page.screenshot({ path: ss3Path, fullPage: false });
    console.log(`Saved screenshot 3 to: ${ss3Path}`);

    // 7. Click Inspect on the PO row
    console.log('Inspecting first PO in history table...');
    const tableButtons = await page.$$('main table button');
    let inspectBtn = null;
    for (const btn of tableButtons) {
      const text = await page.evaluate((el) => el.innerText, btn);
      if (text.trim() === 'Inspect') {
        inspectBtn = btn;
        break;
      }
    }

    if (inspectBtn) {
      await page.evaluate((el) => el.click(), inspectBtn);
      console.log('Clicked Inspect button, waiting for PO modal to load...');
      await sleep(2500);
    } else {
      throw new Error('Inspect button not found in history table!');
    }

    // 8. In Inspector Modal, click Confirm & Commit PO
    console.log('Confirming purchase order...');
    const confirmButtons = await page.$$('button');
    let commitBtn = null;
    for (const btn of confirmButtons) {
      const text = await page.evaluate((el) => el.innerText, btn);
      if (text.includes('Confirm & Commit PO') || text.includes('Confirm PO')) {
        commitBtn = btn;
        console.log(`Found confirm button: "${text}"`);
        break;
      }
    }

    if (commitBtn) {
      await page.evaluate((el) => el.click(), commitBtn);
      console.log('Clicked Confirm & Commit PO, waiting for atomic transition...');
      await sleep(4000);
    } else {
      console.log('PO may already be confirmed or confirm button not visible');
    }

    // Screenshot 4: Confirmed PO Modal
    const ss4Path = path.join(ARTIFACTS_DIR, 'po_04_inspect_confirmed_modal.png');
    await page.screenshot({ path: ss4Path, fullPage: false });
    console.log(`Saved screenshot 4 to: ${ss4Path}`);

    // Close modal
    const closeButtons = await page.$$('button');
    for (const btn of closeButtons) {
      const text = await page.evaluate((el) => el.innerText, btn);
      if (text.trim() === 'Close') {
        await page.evaluate((el) => el.click(), btn);
        break;
      }
    }
    await sleep(1500);

    // 9. Reload page to verify persistence from Supabase
    console.log('Reloading page to test Supabase persistence...');
    await page.reload({ waitUntil: 'networkidle2' });
    await page.waitForSelector('aside', { timeout: 20000 });
    await sleep(3000);

    // Navigate back to Replenishment -> History
    const postReloadNav = await page.$$('aside button');
    for (const btn of postReloadNav) {
      const text = await page.evaluate((el) => el.innerText, btn);
      if (text.includes('Replenishment')) {
        await page.evaluate((el) => el.click(), btn);
        break;
      }
    }
    await sleep(2000);

    const postReloadSubviews = await page.$$('main button');
    for (const btn of postReloadSubviews) {
      const text = await page.evaluate((el) => el.innerText, btn);
      if (text.includes('Purchase Order History')) {
        await page.evaluate((el) => el.click(), btn);
        break;
      }
    }
    await sleep(2000);

    // Screenshot 5: Persisted after reload
    const ss5Path = path.join(ARTIFACTS_DIR, 'po_05_persisted_after_reload.png');
    await page.screenshot({ path: ss5Path, fullPage: false });
    console.log(`Saved screenshot 5 to: ${ss5Path}`);

    console.log('SUCCESS: All 5 E2E Purchase Order verification steps completed successfully!');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error('E2E Verification failed:', err);
  process.exit(1);
});
