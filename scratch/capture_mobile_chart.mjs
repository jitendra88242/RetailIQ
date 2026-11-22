import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9230;
const OUT_DIR = "C:\\Users\\jbc87\\.gemini\\antigravity\\brain\\c86f7d09-d6e7-41ea-a2c2-7d14797fb245";

async function main() {
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--window-size=375,1000',
    '--disable-gpu',
    '--no-sandbox',
    'about:blank'
  ], { detached: true });

  let version = null;
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (res.ok) {
        version = await res.json();
        break;
      }
    } catch (e) {}
    await new Promise(r => setTimeout(r, 200));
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
  await send("Page.navigate", { url: "http://localhost:3000" });
  await new Promise(r => setTimeout(r, 3000));

  async function evalCode(expression) {
    const res = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    return res.result?.value;
  }

  // Helper to scroll preview into view
  async function scrollPreview() {
    await evalCode(`
      const svg = document.querySelector('#story svg');
      if (svg) svg.scrollIntoView({ behavior: 'instant', block: 'center' });
    `);
    await new Promise(r => setTimeout(r, 600));
  }

  // 1. Mobile State 1
  await evalCode(`
    const step1 = document.querySelectorAll('#story [class*="rounded-2xl"]')[0];
    if (step1) step1.click();
  `);
  await scrollPreview();
  let shot = await send("Page.captureScreenshot", { format: 'png' });
  fs.writeFileSync(path.join(OUT_DIR, "mobile_chart_state1.png"), Buffer.from(shot.data, 'base64'));

  // 2. Mobile State 2
  await evalCode(`
    const step2 = document.querySelectorAll('#story [class*="rounded-2xl"]')[1];
    if (step2) step2.click();
  `);
  await scrollPreview();
  shot = await send("Page.captureScreenshot", { format: 'png' });
  fs.writeFileSync(path.join(OUT_DIR, "mobile_chart_state2.png"), Buffer.from(shot.data, 'base64'));

  // 3. Mobile State 3
  await evalCode(`
    const step3 = document.querySelectorAll('#story [class*="rounded-2xl"]')[2];
    if (step3) step3.click();
  `);
  await scrollPreview();
  shot = await send("Page.captureScreenshot", { format: 'png' });
  fs.writeFileSync(path.join(OUT_DIR, "mobile_chart_state3.png"), Buffer.from(shot.data, 'base64'));

  ws.close();
  chrome.kill();
  console.log("Captured focused mobile charts successfully!");
}

main().catch(err => {
  console.error("Error:", err);
  process.exit(1);
});

