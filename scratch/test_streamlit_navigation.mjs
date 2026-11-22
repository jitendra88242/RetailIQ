import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9245;
const OUT_DIR = "C:\\Users\\jbc87\\.gemini\\antigravity\\brain\\c86f7d09-d6e7-41ea-a2c2-7d14797fb245";

async function main() {
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--window-size=1440,1050',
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
  await send("DOM.enable");

  async function evalCode(expression) {
    const res = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    return res.result?.value;
  }

  await send("Page.navigate", { url: "http://localhost:8501" });
  await new Promise(r => setTimeout(r, 4000));

  console.log("Current URL:", await evalCode("window.location.href"));

  // Find bounding rect of Replenishment link
  const rect = await evalCode(`
    (() => {
      const link = document.querySelector('a[href*="/Replenishment"]');
      if (!link) return null;
      const r = link.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()
  `);
  console.log("Replenishment link center:", rect);

  if (rect) {
    // Dispatch mouse click at the exact coordinates
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: rect.x, y: rect.y, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: rect.x, y: rect.y, button: "left", clickCount: 1 });
    console.log("Dispatched mouse click to Replenishment link...");
    await new Promise(r => setTimeout(r, 4000));
    console.log("URL after click:", await evalCode("window.location.href"));
    console.log("Title after click:", await evalCode("document.title"));
    let shot = await send("Page.captureScreenshot", { format: 'png' });
    fs.writeFileSync(path.join(OUT_DIR, "test_replenishment_after_click.png"), Buffer.from(shot.data, 'base64'));
  }

  ws.close();
  chrome.kill();
}

main().catch(console.error);

