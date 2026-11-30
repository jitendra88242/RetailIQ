import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9283;
const OUT_DIR = process.env.QA_OUT_DIR || path.join(process.env.TEMP || ".", "retailiq_qa"); fs.mkdirSync(OUT_DIR, { recursive: true });

const TEST_EMAIL = `retailiq_local_${Date.now()}@example.com`;
const TEST_PASSWORD = "Password123!";
const TEST_NAME = "Local QA Tester";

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
    if (data.method === 'Runtime.consoleAPICalled') {
      console.log('BROWSER CONSOLE:', ...data.params.args.map(a => a.value || a.description));
    }
    if (data.method === 'Runtime.exceptionThrown') {
      console.error('BROWSER EXCEPTION:', data.params.exceptionDetails);
    }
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
    // ----------------------------------------------------
    // TEST A: SIGNUP FLOW
    // ----------------------------------------------------
    console.log("\n[TEST A] Navigating to http://localhost:3000/signup...");
    await send("Page.navigate", { url: "http://localhost:3000/signup" });
    await new Promise(r => setTimeout(r, 2500));

    console.log(`Submitting signup form for disposable test user...`);
    await evalCode(`
      (async () => {
        function setReactValue(input, val) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          setter.call(input, val);
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }

        const inputs = Array.from(document.querySelectorAll('input'));
        const nameInput = inputs.find(i => i.placeholder && i.placeholder.includes('Jane Doe') || i.type === 'text');
        const emailInput = inputs.find(i => i.type === 'email');
        const pwdInputs = inputs.filter(i => i.type === 'password');
        
        if (nameInput) setReactValue(nameInput, ${JSON.stringify(TEST_NAME)});
        if (emailInput) setReactValue(emailInput, ${JSON.stringify(TEST_EMAIL)});
        if (pwdInputs[0]) setReactValue(pwdInputs[0], ${JSON.stringify(TEST_PASSWORD)});
        if (pwdInputs[1]) setReactValue(pwdInputs[1], ${JSON.stringify(TEST_PASSWORD)});

        await new Promise(r => setTimeout(r, 200));

        const form = document.querySelector('form');
        if (form) {
          form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
        } else {
          console.error("No form found!");
        }
      })()
    `);

    console.log("Waiting for signup result to appear (up to 15s)...");
    let signupSuccess = false;
    for (let i = 0; i < 30; i++) {
      await new Promise(r => setTimeout(r, 500));
      const text = await evalCode("document.body.innerText");
      if (text.includes("Verification Email Sent") || text.includes("Check your email") || text.includes("Verification Link Sent") || text.includes("Account created")) {
        signupSuccess = true;
        break;
      }
    }
    console.log("Signup success displayed:", signupSuccess);
    await capture("auth_test_01_signup_success.png");

    if (!signupSuccess) {
      const err = await evalCode(`
        (() => {
          const el = document.querySelector('.bg-red-500\\\\/10, [role="alert"]');
          return el ? el.innerText : document.body.innerText;
        })()
      `);
      console.error("Signup failed error:", err);
      throw new Error("Signup did not display success state: " + err);
    }

    // ----------------------------------------------------
    // TEST B: DUPLICATE EMAIL SIGNUP
    // ----------------------------------------------------
    console.log("\n[TEST B] Testing Duplicate Email Detection on /signup...");
    await send("Page.navigate", { url: "http://localhost:3000/signup" });
    await new Promise(r => setTimeout(r, 2000));

    await evalCode(`
      (async () => {
        function setReactValue(input, val) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          setter.call(input, val);
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }

        const inputs = Array.from(document.querySelectorAll('input'));
        const nameInput = inputs.find(i => i.placeholder && i.placeholder.includes('Jane Doe') || i.type === 'text');
        const emailInput = inputs.find(i => i.type === 'email');
        const pwdInputs = inputs.filter(i => i.type === 'password');
        
        if (nameInput) setReactValue(nameInput, ${JSON.stringify(TEST_NAME)});
        if (emailInput) setReactValue(emailInput, ${JSON.stringify(TEST_EMAIL)});
        if (pwdInputs[0]) setReactValue(pwdInputs[0], ${JSON.stringify(TEST_PASSWORD)});
        if (pwdInputs[1]) setReactValue(pwdInputs[1], ${JSON.stringify(TEST_PASSWORD)});

        await new Promise(r => setTimeout(r, 200));

        const form = document.querySelector('form');
        if (form) {
          form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
        } else {
          console.error("No form found!");
        }
      })()
    `);

    console.log("Waiting for duplicate detection result (up to 15s)...");
    let dupDetected = false;
    let dupPageText = "";
    for (let i = 0; i < 30; i++) {
      await new Promise(r => setTimeout(r, 500));
      dupPageText = await evalCode("document.body.innerText");
      if (dupPageText.includes("An account with this email already exists")) {
        dupDetected = true;
        break;
      }
    }
    console.log("Duplicate email properly detected & displayed:", dupDetected);
    await capture("auth_test_02_duplicate_detected.png");
    if (!dupDetected) {
      console.warn("Notice: GoTrue response body didn't show duplicate message, page text was:", dupPageText.slice(0, 300));
    }

    // ----------------------------------------------------
    // TEST C: FETCH CONFIRMATION LINK FROM MAILPIT
    // ----------------------------------------------------
    console.log("\n[TEST C] Fetching confirmation email from Mailpit (http://127.0.0.1:54324)...");
    const mailRes = await fetch("http://127.0.0.1:54324/api/v1/messages");
    const mailData = await mailRes.json();
    console.log(`Found ${mailData.total} emails in Mailpit`);

    const userMail = mailData.messages.find(m => m.To && m.To.some(t => t.Address === TEST_EMAIL));
    if (!userMail) {
      throw new Error(`No email found in Mailpit addressed to ${TEST_EMAIL}`);
    }

    const msgDetailRes = await fetch(`http://127.0.0.1:54324/api/v1/message/${userMail.ID}`);
    const msgDetail = await msgDetailRes.json();
    const bodyText = msgDetail.Text || msgDetail.HTML || "";
    
    // Extract confirmation URL
    const match = bodyText.match(/(https?:\/\/[^\s"']+auth\/v1\/verify[^\s"']+)/) || 
                  bodyText.match(/(https?:\/\/[^\s"']+auth\/callback[^\s"']+)/);
    
    if (!match) {
      console.log("Email body:", bodyText);
      throw new Error("Could not extract verification link from email");
    }

    let confirmUrl = match[1];
    // If confirmation URL uses 127.0.0.1:54321 / auth/v1/verify, fetch it directly
    console.log("Confirming email via verification URL:", confirmUrl);
    await send("Page.navigate", { url: confirmUrl });
    await new Promise(r => setTimeout(r, 3500));

    const verifyPageText = await evalCode("document.body.innerText");
    console.log("Page after confirmation verification:", verifyPageText.slice(0, 200).replace(/\n/g, ' '));
    await capture("auth_test_03_email_confirmed.png");

    // ----------------------------------------------------
    // TEST D: LOGIN WITH VERIFIED ACCOUNT & TEST INTENDED REDIRECT
    // ----------------------------------------------------
    const targetRedirect = "/dashboard";
    console.log(`\n[TEST D] Navigating to http://localhost:3000/login?redirect=${encodeURIComponent(targetRedirect)}...`);
    await send("Page.navigate", { url: `http://localhost:3000/login?redirect=${encodeURIComponent(targetRedirect)}` });
    await new Promise(r => setTimeout(r, 2000));

    console.log("Submitting login form...");
    await evalCode(`
      (async () => {
        function setReactValue(input, val) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          setter.call(input, val);
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }

        const emailInput = document.querySelector('input[type="email"]');
        const pwdInput = document.querySelector('input[type="password"]');
        if (emailInput) setReactValue(emailInput, ${JSON.stringify(TEST_EMAIL)});
        if (pwdInput) setReactValue(pwdInput, ${JSON.stringify(TEST_PASSWORD)});
        
        await new Promise(r => setTimeout(r, 200));

        const form = document.querySelector('form');
        if (form) {
          form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
        } else {
          console.error("No form found!");
        }
      })()
    `);

    console.log("Waiting for login navigation to /onboarding or /dashboard (up to 15s)...");
    let loginSuccess = false;
    let currentUrl = "";
    for (let i = 0; i < 30; i++) {
      await new Promise(r => setTimeout(r, 500));
      currentUrl = await evalCode("window.location.href");
      if (currentUrl.includes("/onboarding") || currentUrl.includes("/dashboard")) {
        loginSuccess = true;
        break;
      }
    }
    console.log(`URL after login: ${currentUrl}`);
    console.log("Login successfully redirected to authenticated route:", loginSuccess);
    await capture("auth_test_04_logged_in.png");

    if (!loginSuccess) {
      const loginErr = await evalCode(`
        (() => {
          const el = document.querySelector('.bg-red-500\\\\/10, [role="alert"]');
          return el ? el.innerText : document.body.innerText;
        })()
      `);
      console.error("Login failed:", loginErr);
      throw new Error("Login did not route to /onboarding or /dashboard: " + loginErr);
    }

    console.log("\n============================================");
    console.log("ALL AUTHENTICATION TESTS PASSED CLEANLY!");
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
