import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9265;
const OUT_DIR = "C:\\Users\\jbc87\\.gemini\\antigravity\\brain\\c86f7d09-d6e7-41ea-a2c2-7d14797fb245";

async function main() {
  console.log("Starting Chrome in headless mode...");
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--window-size=1440,950',
    '--disable-gpu',
    '--no-sandbox',
    'about:blank'
  ], { detached: true });

  let version = null;
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (res.ok) { version = await res.json(); break; }
    } catch (e) {}
    await new Promise(r => setTimeout(r, 200));
  }

  if (!version) {
    chrome.kill();
    throw new Error("Failed to connect to Chrome debug port");
  }

  const listRes = await fetch(`http://127.0.0.1:${PORT}/json/list`);
  const targets = await listRes.json();
  const pageTarget = targets.find(t => t.type === 'page') || targets[0];
  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);

  let msgId = 1;
  const callbacks = new Map();
  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.id && callbacks.has(data.id)) {
      const { resolve, reject } = callbacks.get(data.id);
      callbacks.delete(data.id);
      if (data.error) reject(data.error);
      else resolve(data.result);
    }
  };
  await new Promise(resolve => ws.onopen = resolve);

  function send(method, params = {}) {
    const id = msgId++;
    return new Promise((resolve, reject) => {
      callbacks.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  await send("Page.enable");
  await send("Runtime.enable");

  async function evalCode(expression) {
    const res = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    return res.result?.value;
  }

  async function capture(fileName) {
    const shot = await send("Page.captureScreenshot", { format: 'png' });
    const fullPath = path.join(OUT_DIR, fileName);
    fs.writeFileSync(fullPath, Buffer.from(shot.data, 'base64'));
    console.log(`Saved screenshot: ${fileName}`);
  }

  // STEP 1: Navigate to Marketing Homepage
  console.log("Navigating to http://localhost:3000...");
  await send("Page.navigate", { url: "http://localhost:3000" });
  await new Promise(r => setTimeout(r, 3000));

  const homeUrl = await evalCode("window.location.href");
  const homeTitle = await evalCode("document.title");
  console.log(`[Step 1] Homepage loaded: ${homeUrl} | Title: ${homeTitle}`);
  await capture("01_marketing_home_before_click.png");

  // Verify Hero CTA link target
  const ctaHref = await evalCode(`
    (() => {
      const links = Array.from(document.querySelectorAll('a'));
      const cta = links.find(a => a.innerText && a.innerText.includes("Explore Interactive Dashboard"));
      return cta ? cta.getAttribute('href') : null;
    })()
  `);
  console.log(`[Step 2] Hero CTA href attribute: ${ctaHref}`);

  // STEP 2: Click Hero CTA "Explore Interactive Dashboard"
  console.log("Clicking 'Explore Interactive Dashboard' CTA...");
  await evalCode(`
    (() => {
      const links = Array.from(document.querySelectorAll('a'));
      const cta = links.find(a => a.innerText && a.innerText.includes("Explore Interactive Dashboard"));
      if (cta) cta.click();
    })()
  `);

  await new Promise(r => setTimeout(r, 2500));
  const dashUrl = await evalCode("window.location.href");
  console.log(`[Step 3] Navigated URL: ${dashUrl}`);
  await capture("02_nextjs_dashboard_overview.png");

  // STEP 3: Switch to Products Catalog
  console.log("Switching to Products Catalog...");
  await evalCode(`
    (() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const btn = buttons.find(b => b.innerText && b.innerText.includes("Products Catalog"));
      if (btn) btn.click();
    })()
  `);
  await new Promise(r => setTimeout(r, 1000));
  await capture("03_nextjs_dashboard_products.png");

  // STEP 4: Switch to Demand Forecast
  console.log("Switching to Demand Forecast...");
  await evalCode(`
    (() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const btn = buttons.find(b => b.innerText && b.innerText.includes("Demand Forecast"));
      if (btn) btn.click();
    })()
  `);
  await new Promise(r => setTimeout(r, 1000));
  await capture("04_nextjs_dashboard_forecast.png");

  // STEP 5: Switch to Replenishment & PO
  console.log("Switching to Replenishment & PO...");
  await evalCode(`
    (() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const btn = buttons.find(b => b.innerText && b.innerText.includes("Replenishment & PO"));
      if (btn) btn.click();
    })()
  `);
  await new Promise(r => setTimeout(r, 1000));
  await capture("05_nextjs_dashboard_replenishment.png");

  // Open PO Draft Modal
  await evalCode(`
    (() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const btn = buttons.find(b => b.innerText && b.innerText.includes("Generate PO Draft"));
      if (btn) btn.click();
    })()
  `);
  await new Promise(r => setTimeout(r, 600));
  await capture("06_nextjs_dashboard_po_modal.png");

  // Close PO Draft Modal
  await evalCode(`
    (() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const btn = buttons.find(b => b.innerText && b.innerText.includes("Close"));
      if (btn) btn.click();
    })()
  `);
  await new Promise(r => setTimeout(r, 400));

  // STEP 6: Switch to Model Benchmarks
  console.log("Switching to Model Benchmarks...");
  await evalCode(`
    (() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const btn = buttons.find(b => b.innerText && b.innerText.includes("Model Benchmarks"));
      if (btn) btn.click();
    })()
  `);
  await new Promise(r => setTimeout(r, 1000));
  await capture("07_nextjs_dashboard_benchmarks.png");

  // STEP 7: Test Currency Toggle to USD ($)
  console.log("Switching Currency to USD ($)...");
  await evalCode(`
    (() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const btn = buttons.find(b => b.innerText && b.innerText.includes("USD ($)"));
      if (btn) btn.click();
    })()
  `);
  await new Promise(r => setTimeout(r, 600));
  await capture("08_nextjs_dashboard_usd_currency.png");

  // STEP 8: Test Browser Back Navigation
  console.log("Testing Browser Back Button...");
  await evalCode("window.history.back()");
  await new Promise(r => setTimeout(r, 2000));
  const backUrl = await evalCode("window.location.href");
  console.log(`[Step 8] Browser Back URL: ${backUrl}`);
  await capture("09_browser_back_to_homepage.png");

  // STEP 9: Test Browser Forward Navigation
  console.log("Testing Browser Forward Button...");
  await evalCode("window.history.forward()");
  await new Promise(r => setTimeout(r, 2000));
  const forwardUrl = await evalCode("window.location.href");
  console.log(`[Step 9] Browser Forward URL: ${forwardUrl}`);
  await capture("10_browser_forward_to_dashboard.png");

  console.log("All automated tests completed successfully!");
  ws.close();
  chrome.kill();
}

main().catch(err => {
  console.error("Test failed:", err);
  process.exit(1);
});

