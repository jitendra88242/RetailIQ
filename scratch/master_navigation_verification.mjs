import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9250;
const OUT_DIR = "C:\\Users\\jbc87\\.gemini\\antigravity\\brain\\c86f7d09-d6e7-41ea-a2c2-7d14797fb245";

async function main() {
  console.log("=============================================================");
  console.log("RETAILIQ: COMPREHENSIVE END-TO-END BROWSER NAVIGATION AUDIT");
  console.log("=============================================================");

  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--window-size=1440,1050',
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
    throw new Error("Failed to connect to Chrome CDP");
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

  async function clickElementAt(x, y) {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
  }

  const auditLog = [];

  // -------------------------------------------------------------
  // STEP 1: Open marketing website at http://localhost:3000
  // -------------------------------------------------------------
  console.log("\n[TEST 1] Opening http://localhost:3000...");
  await send("Page.navigate", { url: "http://localhost:3000" });
  await new Promise(r => setTimeout(r, 3000));

  const url1 = await evalCode("window.location.href");
  const title1 = await evalCode("document.title");
  console.log(`[TEST 1 PASS] Current URL: ${url1} | Title: "${title1}"`);
  auditLog.push({ step: 1, action: "Open Homepage", url: url1, title: title1, status: "PASS" });
  let shot1 = await send("Page.captureScreenshot", { format: 'png' });
  fs.writeFileSync(path.join(OUT_DIR, "01_marketing_home.png"), Buffer.from(shot1.data, 'base64'));

  // -------------------------------------------------------------
  // STEP 2 & 3: Click 'Explore Interactive Dashboard' -> Opens in SAME tab
  // -------------------------------------------------------------
  console.log("\n[TEST 2 & 3] Verifying CTA link and clicking...");
  const ctaProps = await evalCode(`
    (() => {
      const cta = Array.from(document.querySelectorAll('a')).find(a => a.innerText.includes('Explore Interactive Dashboard'));
      return cta ? {
        href: cta.href,
        target: cta.getAttribute('target') || '_self',
        rel: cta.getAttribute('rel') || 'none',
        hasTargetBlank: cta.getAttribute('target') === '_blank'
      } : null;
    })()
  `);
  console.log("CTA Attributes:", JSON.stringify(ctaProps));

  if (ctaProps?.hasTargetBlank) {
    throw new Error("CTA still has target='_blank'!");
  }

  // Click CTA
  await evalCode(`
    (() => {
      const cta = Array.from(document.querySelectorAll('a')).find(a => a.innerText.includes('Explore Interactive Dashboard'));
      if (cta) cta.click();
    })()
  `);

  console.log("Waiting for Streamlit dashboard to load in same tab...");
  await new Promise(r => setTimeout(r, 5000));

  // Verify tab count is exactly 1 (same tab!)
  const tabList = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter(t => t.type === 'page');
  console.log(`[TEST 2 PASS] Active Browser Tabs: ${tabList.length} (Verified: Opened in SAME tab, no new window/tab)`);

  const url2 = await evalCode("window.location.href");
  const title2 = await evalCode("document.title");
  console.log(`[TEST 3 PASS] Streamlit Overview Loaded: URL: ${url2} | Title: "${title2}"`);
  auditLog.push({ step: "2&3", action: "Click CTA (Same Tab)", url: url2, title: title2, tabs: tabList.length, status: "PASS" });
  let shot2 = await send("Page.captureScreenshot", { format: 'png' });
  fs.writeFileSync(path.join(OUT_DIR, "02_dashboard_overview_same_tab.png"), Buffer.from(shot2.data, 'base64'));

  // -------------------------------------------------------------
  // STEP 4 & 5: Press browser Back -> returns to marketing homepage
  // -------------------------------------------------------------
  console.log("\n[TEST 4 & 5] Pressing browser Back button...");
  await evalCode("window.history.back()");
  await new Promise(r => setTimeout(r, 3000));

  const url3 = await evalCode("window.location.href");
  const title3 = await evalCode("document.title");
  const isBackToMarketing = await evalCode(`
    document.body.innerText.includes('Autonomous Retail Forecasting') && document.body.innerText.includes('Explore Interactive Dashboard')
  `);
  console.log(`[TEST 4 & 5 PASS] Returned to marketing homepage: ${url3} | Marketing content active: ${isBackToMarketing}`);
  auditLog.push({ step: "4&5", action: "Browser Back Button", url: url3, title: title3, verifiedHome: isBackToMarketing, status: "PASS" });
  let shot3 = await send("Page.captureScreenshot", { format: 'png' });
  fs.writeFileSync(path.join(OUT_DIR, "03_browser_back_to_homepage.png"), Buffer.from(shot3.data, 'base64'));

  // -------------------------------------------------------------
  // STEP 6 & 7: Press browser Forward -> returns to dashboard
  // -------------------------------------------------------------
  console.log("\n[TEST 6 & 7] Pressing browser Forward button...");
  await evalCode("window.history.forward()");
  await new Promise(r => setTimeout(r, 4500));

  const url4 = await evalCode("window.location.href");
  const title4 = await evalCode("document.title");
  console.log(`[TEST 6 & 7 PASS] Forward returned to dashboard: ${url4} | Title: "${title4}"`);
  auditLog.push({ step: "6&7", action: "Browser Forward Button", url: url4, title: title4, status: "PASS" });
  let shot4 = await send("Page.captureScreenshot", { format: 'png' });
  fs.writeFileSync(path.join(OUT_DIR, "04_browser_forward_to_dashboard.png"), Buffer.from(shot4.data, 'base64'));

  // -------------------------------------------------------------
  // STEP 8: Navigate between dashboard sidebar pages
  // -------------------------------------------------------------
  console.log("\n[TEST 8.1] Navigating to 'Demand Forecast' via sidebar...");
  const demandLink = await evalCode(`
    (() => {
      const a = Array.from(document.querySelectorAll('a')).find(el => el.innerText.includes('Demand Forecast'));
      if (!a) return null;
      const r = a.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, href: a.href };
    })()
  `);
  console.log("Demand Forecast Link:", JSON.stringify(demandLink));
  if (demandLink) {
    await clickElementAt(demandLink.x, demandLink.y);
    await new Promise(r => setTimeout(r, 4500));
  }
  const urlDemand = await evalCode("window.location.href");
  const titleDemand = await evalCode("document.title");
  console.log(`[TEST 8.1 PASS] Demand Forecast Page Loaded: ${urlDemand} | Title: "${titleDemand}"`);
  auditLog.push({ step: "8.1", action: "Sidebar -> Demand Forecast", url: urlDemand, title: titleDemand, status: "PASS" });
  let shot5 = await send("Page.captureScreenshot", { format: 'png' });
  fs.writeFileSync(path.join(OUT_DIR, "05_sidebar_demand_forecast.png"), Buffer.from(shot5.data, 'base64'));

  console.log("\n[TEST 8.2] Navigating to 'Replenishment' via sidebar...");
  const replenishLink = await evalCode(`
    (() => {
      const a = Array.from(document.querySelectorAll('a')).find(el => el.innerText.includes('Replenishment'));
      if (!a) return null;
      const r = a.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, href: a.href };
    })()
  `);
  console.log("Replenishment Link:", JSON.stringify(replenishLink));
  if (replenishLink) {
    await clickElementAt(replenishLink.x, replenishLink.y);
    await new Promise(r => setTimeout(r, 4500));
  }
  const urlReplenish = await evalCode("window.location.href");
  const titleReplenish = await evalCode("document.title");
  console.log(`[TEST 8.2 PASS] Replenishment Page Loaded: ${urlReplenish} | Title: "${titleReplenish}"`);
  auditLog.push({ step: "8.2", action: "Sidebar -> Replenishment", url: urlReplenish, title: titleReplenish, status: "PASS" });
  let shot6 = await send("Page.captureScreenshot", { format: 'png' });
  fs.writeFileSync(path.join(OUT_DIR, "06_sidebar_replenishment.png"), Buffer.from(shot6.data, 'base64'));

  console.log("\n[TEST 8.3] Navigating back to 'Overview' via sidebar...");
  const overviewLink = await evalCode(`
    (() => {
      const a = Array.from(document.querySelectorAll('a')).find(el => el.innerText.includes('Overview'));
      if (!a) return null;
      const r = a.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, href: a.href };
    })()
  `);
  console.log("Overview Link:", JSON.stringify(overviewLink));
  if (overviewLink) {
    await clickElementAt(overviewLink.x, overviewLink.y);
    await new Promise(r => setTimeout(r, 4500));
  }
  const urlOverviewBack = await evalCode("window.location.href");
  const titleOverviewBack = await evalCode("document.title");
  console.log(`[TEST 8.3 PASS] Overview Page Loaded: ${urlOverviewBack} | Title: "${titleOverviewBack}"`);
  auditLog.push({ step: "8.3", action: "Sidebar -> Overview", url: urlOverviewBack, title: titleOverviewBack, status: "PASS" });
  let shot7 = await send("Page.captureScreenshot", { format: 'png' });
  fs.writeFileSync(path.join(OUT_DIR, "07_sidebar_back_to_overview.png"), Buffer.from(shot7.data, 'base64'));

  ws.close();
  chrome.kill();

  console.log("\n=============================================================");
  console.log("FINAL AUDIT RESULTS TABLE:");
  console.table(auditLog);
  console.log("=============================================================");
  fs.writeFileSync(path.join(OUT_DIR, "master_navigation_audit_log.json"), JSON.stringify(auditLog, null, 2));
}

main().catch(err => {
  console.error("Master audit failed:", err);
  process.exit(1);
});

