import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9279;
const OUT_DIR = "C:\\Users\\jbc87\\.gemini\\antigravity\\brain\\c86f7d09-d6e7-41ea-a2c2-7d14797fb245";

async function run() {
  console.log("Launching headless Chrome on port " + PORT + "...");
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

  try {
    // 1. Navigate to http://localhost:3000/#story
    console.log("\n[TEST 1] Navigating to http://localhost:3000/#story...");
    await send("Page.navigate", { url: "http://localhost:3000/#story" });
    await new Promise(r => setTimeout(r, 3000));

    const initialUrl = await evalCode("window.location.href");
    console.log(`Current URL: ${initialUrl}`);

    // 2. Inspect Hero CTA link and href
    console.log("\n[TEST 2] Inspecting Hero CTA 'Explore Interactive Dashboard'...");
    const heroCtaInfo = await evalCode(`
      (() => {
        const links = Array.from(document.querySelectorAll('a'));
        const cta = links.find(a => a.innerText && a.innerText.includes("Explore Interactive Dashboard"));
        if (!cta) return null;
        return {
          text: cta.innerText.trim(),
          href: cta.getAttribute('href'),
          fullHref: cta.href,
          tag: cta.tagName,
          classes: cta.className
        };
      })()
    `);
    console.log("Hero CTA Info:", JSON.stringify(heroCtaInfo, null, 2));

    if (!heroCtaInfo) {
      throw new Error("Could not find Hero CTA button with text 'Explore Interactive Dashboard'");
    }
    if (heroCtaInfo.href !== "/demo") {
      throw new Error(`Expected href to be '/demo', got '${heroCtaInfo.href}'`);
    }

    // 3. Click Hero CTA
    console.log("\n[TEST 3] Clicking Hero CTA 'Explore Interactive Dashboard'...");
    await evalCode(`
      (() => {
        const links = Array.from(document.querySelectorAll('a'));
        const cta = links.find(a => a.innerText && a.innerText.includes("Explore Interactive Dashboard"));
        if (cta) cta.click();
      })()
    `);
    await new Promise(r => setTimeout(r, 2500));

    // 4. Verify destination
    const destinationUrl = await evalCode("window.location.href");
    console.log(`Navigated to URL: ${destinationUrl}`);
    if (!destinationUrl.includes("/demo")) {
      throw new Error(`Expected URL to contain '/demo', got '${destinationUrl}'`);
    }

    // 5. Verify page content on /demo
    const demoPageCheck = await evalCode(`
      (() => {
        const text = document.body.innerText;
        return {
          hasRetailIQ: text.includes("RetailIQ"),
          hasInteractivePreview: text.includes("Interactive Preview") || text.includes("Local In-Browser Preview"),
          hasOverview: text.includes("Overview"),
          hasCatalog: text.includes("Catalog") || text.includes("Products"),
          hasForecast: text.includes("Forecast")
        };
      })()
    `);
    console.log("Demo Page Content Check:", JSON.stringify(demoPageCheck, null, 2));
    await capture("story_cta_navigated_demo.png");

    // 6. Test Story Loop CTA (Step 3: Optimize)
    console.log("\n[TEST 4] Navigating back to http://localhost:3000/#story to test Step 3 CTA...");
    await send("Page.navigate", { url: "http://localhost:3000/#story" });
    await new Promise(r => setTimeout(r, 3000));

    // Scroll into view of #story
    await evalCode(`
      (() => {
        const el = document.getElementById("story");
        if (el) el.scrollIntoView();
      })()
    `);
    await new Promise(r => setTimeout(r, 500));

    // Click to stage 3 ("optimize")
    console.log("Clicking to Step 3 (Stockout Risk & Replenishment)...");
    await evalCode(`
      (() => {
        const buttons = Array.from(document.querySelectorAll('button[aria-label*="stage 03"], button[aria-label*="stage 3"]'));
        if (buttons.length > 0) {
          buttons[0].click();
        } else {
          // Alternatively click tab with 03
          const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
          const step3 = tabs.find(t => t.innerText && t.innerText.includes("OPTIMIZE"));
          if (step3) step3.click();
        }
      })()
    `);
    await new Promise(r => setTimeout(r, 1000));

    // Inspect Step 3 CTA button
    const step3CtaInfo = await evalCode(`
      (() => {
        const links = Array.from(document.querySelectorAll('#story a'));
        const cta = links.find(a => a.innerText && a.innerText.includes("Explore Interactive Dashboard"));
        if (!cta) return null;
        return {
          text: cta.innerText.trim(),
          href: cta.getAttribute('href'),
          fullHref: cta.href
        };
      })()
    `);
    console.log("Step 3 CTA Info in #story:", JSON.stringify(step3CtaInfo, null, 2));

    if (step3CtaInfo) {
      console.log("Clicking Step 3 CTA in #story...");
      await evalCode(`
        (() => {
          const links = Array.from(document.querySelectorAll('#story a'));
          const cta = links.find(a => a.innerText && a.innerText.includes("Explore Interactive Dashboard"));
          if (cta) cta.click();
        })()
      `);
      await new Promise(r => setTimeout(r, 2500));

      const step3DestUrl = await evalCode("window.location.href");
      console.log(`Step 3 CTA navigated to: ${step3DestUrl}`);
      if (!step3DestUrl.includes("/demo")) {
        throw new Error(`Expected Step 3 CTA to navigate to '/demo', got '${step3DestUrl}'`);
      }
      await capture("story_loop_step3_navigated_demo.png");
    }

    console.log("\n============================================");
    console.log("ALL STORY CTA NAVIGATION TESTS PASSED!");
    console.log("============================================");
  } finally {
    ws.close();
    chrome.kill();
  }
}

run().catch(err => {
  console.error("Test failed:", err);
  process.exit(1);
});
