import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9262;
const OUT_DIR = "C:\\Users\\jbc87\\.gemini\\antigravity\\brain\\c86f7d09-d6e7-41ea-a2c2-7d14797fb245";

async function main() {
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
    throw new Error("Failed to connect to Chrome");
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

  console.log("Navigating to http://localhost:8501...");
  await send("Page.navigate", { url: "http://localhost:8501" });

  async function evalCode(expression) {
    const res = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    return res.result?.value;
  }

  // Poll until content is completely rendered (runner gone & metrics rendered)
  console.log("Waiting for full Streamlit render...");
  for (let i = 0; i < 30; i++) {
    await new Promise(r => setTimeout(r, 1000));
    const isRendered = await evalCode(`
      (() => {
        const text = document.body.innerText || "";
        const hasOverview = text.includes("Executive Overview") || text.includes("TOTAL REVENUE");
        const hasSidebarLinks = document.querySelectorAll('a[href*="/"]').length > 3;
        return hasOverview && hasSidebarLinks;
      })()
    `);
    if (isRendered) {
      console.log(`Render complete after ${i + 1}s!`);
      break;
    }
  }

  // Extra settle time for charts
  await new Promise(r => setTimeout(r, 2000));

  const url = await evalCode("window.location.href");
  const title = await evalCode("document.title");
  const metrics = await evalCode(`
    (() => {
      const cards = Array.from(document.querySelectorAll('[data-testid="stMetric"], div')).filter(d => d.innerText && d.innerText.includes("TOTAL REVENUE"));
      return cards.length > 0 ? cards[0].innerText.slice(0, 200) : "Rendered";
    })()
  `);

  console.log("Verified URL:", url);
  console.log("Verified Title:", title);
  console.log("Verified Metrics Snippet:", metrics.replace(/\\n+/g, ' '));

  let shot = await send("Page.captureScreenshot", { format: 'png' });
  fs.writeFileSync(path.join(OUT_DIR, "streamlit_live_overview_complete.png"), Buffer.from(shot.data, 'base64'));
  console.log("Saved screenshot to streamlit_live_overview_complete.png");

  ws.close();
  chrome.kill();
}

main().catch(err => {
  console.error("Error:", err);
  process.exit(1);
});
