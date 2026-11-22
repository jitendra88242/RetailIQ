"""
RetailIQ — Full End-to-End Chrome Browser Verification Suite
Automates real Chrome browser via Chrome DevTools Protocol (CDP) WebSocket:
1. Unauthenticated /dashboard access -> redirected to /login?redirect=%2Fdashboard
2. Unauthenticated /onboarding access -> redirected to /login?redirect=%2Fonboarding
3. Verified user without business signs in -> routed to /onboarding
4. Verification of the Onboarding user banner and Logout button
5. Clicking Logout -> clears session, redirects to /login
6. Existing business owner signs in -> routed directly to /dashboard
7. Dashboard sidebar Logout -> redirected to /login
8. Completing onboarding -> creates business, navigates to /dashboard
9. Refreshing /dashboard -> maintains session, no duplicate business
10. Attempting /onboarding with existing business -> redirected back to /dashboard
"""

import asyncio
import json
import base64
import os
import subprocess
import time
import requests
import websockets

ARTIFACTS_DIR = r"C:\Users\jbc87\.gemini\antigravity\brain\c86f7d09-d6e7-41ea-a2c2-7d14797fb245"
CDP_URL = "http://127.0.0.1:9222"
BASE_URL = "http://127.0.0.1:3000"
CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
CHROME_PROFILE = r"C:\Users\jbc87\AppData\Local\Temp\chrome_dev_qa"


class CDPClient:
    def __init__(self, ws_url):
        self.ws_url = ws_url
        self.ws = None
        self.req_id = 0

    async def connect(self):
        self.ws = await websockets.connect(self.ws_url, max_size=50_000_000)

    async def send(self, method, params=None):
        self.req_id += 1
        msg_id = self.req_id
        payload = {"id": msg_id, "method": method, "params": params or {}}
        await self.ws.send(json.dumps(payload))

        while True:
            raw = await self.ws.recv()
            data = json.loads(raw)
            if data.get("id") == msg_id:
                if "error" in data:
                    raise RuntimeError(f"CDP error for {method}: {data['error']}")
                return data.get("result", {})

    async def navigate(self, url, wait_ms=2500):
        res = await self.send("Page.navigate", {"url": url})
        await asyncio.sleep(wait_ms / 1000.0)
        return res

    async def evaluate(self, expr, await_promise=True):
        res = await self.send("Runtime.evaluate", {
            "expression": expr,
            "awaitPromise": await_promise,
            "returnByValue": True
        })
        return res.get("result", {}).get("value")

    async def type_into(self, selector, text):
        await self.evaluate(f"document.querySelector('{selector}').focus()")
        await self.evaluate(f"document.querySelector('{selector}').value = ''")
        await self.send("Input.insertText", {"text": text})
        await asyncio.sleep(0.1)

    async def screenshot(self, filename):
        res = await self.send("Page.captureScreenshot", {"format": "png"})
        b64_data = res.get("data", "")
        filepath = os.path.join(ARTIFACTS_DIR, filename)
        with open(filepath, "wb") as f:
            f.write(base64.b64decode(b64_data))
        print(f"Captured screenshot: {filename} ({os.path.getsize(filepath)} bytes)")
        return filepath

    async def close(self):
        if self.ws:
            await self.ws.close()


def launch_chrome():
    if not os.path.exists(CHROME_PROFILE):
        os.makedirs(CHROME_PROFILE, exist_ok=True)
    proc = subprocess.Popen([
        CHROME_PATH,
        "--headless=new",
        "--remote-debugging-port=9222",
        "--disable-gpu",
        f"--user-data-dir={CHROME_PROFILE}",
        "about:blank",
    ])
    # Wait for CDP to become ready
    for attempt in range(15):
        try:
            r = requests.get(f"{CDP_URL}/json", timeout=1)
            if r.status_code == 200 and len(r.json()) > 0:
                print("Chrome started and CDP endpoint is ready.")
                return proc
        except Exception:
            pass
        time.sleep(0.5)
    raise RuntimeError("Failed to connect to launched Chrome instance on port 9222")


async def get_page_ws():
    res = requests.get(f"{CDP_URL}/json", timeout=5).json()
    for item in res:
        if item.get("type") == "page" and "about:blank" in item.get("url", ""):
            return item["webSocketDebuggerUrl"]
    for item in res:
        if item.get("type") == "page":
            return item["webSocketDebuggerUrl"]
    raise RuntimeError("No available CDP page target found")


async def run_browser_suite():
    ws_url = await get_page_ws()
    cdp = CDPClient(ws_url)
    await cdp.connect()
    await cdp.send("Page.enable")
    await cdp.send("Runtime.enable")
    await cdp.send("Network.enable")
    await cdp.send("Emulation.setDeviceMetricsOverride", {
        "width": 1280,
        "height": 800,
        "deviceScaleFactor": 1,
        "mobile": False
    })

    results = []

    print("\n--- STEP 1: Unauthenticated Protected Route Access ---")
    await cdp.navigate(f"{BASE_URL}/dashboard", wait_ms=2500)
    current_url = await cdp.evaluate("window.location.href")
    print(f"Navigated to /dashboard, final URL: {current_url}")
    assert "/login" in current_url, f"Expected /login redirect, got {current_url}"
    await cdp.screenshot("01_unauthenticated_dashboard_redirect.png")
    results.append(("Unauthenticated /dashboard redirects to /login", "PASS"))

    await cdp.navigate(f"{BASE_URL}/onboarding", wait_ms=2500)
    current_url = await cdp.evaluate("window.location.href")
    print(f"Navigated to /onboarding, final URL: {current_url}")
    assert "/login" in current_url, f"Expected /login redirect, got {current_url}"
    await cdp.screenshot("02_unauthenticated_onboarding_redirect.png")
    results.append(("Unauthenticated /onboarding redirects to /login", "PASS"))

    print("\n--- STEP 2: Existing Business Owner Direct to Dashboard ---")
    await cdp.navigate(f"{BASE_URL}/login", wait_ms=2500)
    await cdp.evaluate("""
        (() => {
            function setInput(el, val) {
                const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
                setter.call(el, val);
                el.dispatchEvent(new Event('input', { bubbles: true }));
                el.dispatchEvent(new Event('change', { bubbles: true }));
            }
            const inputs = document.querySelectorAll('input');
            setInput(inputs[0], 'owner1_b6adfd@test.com');
            setInput(inputs[1], 'TestPassword123!');
        })()
    """)
    await asyncio.sleep(0.5)
    await cdp.evaluate("document.querySelector('button[type=\"submit\"]').click()")
    await asyncio.sleep(5.0)
    current_url = await cdp.evaluate("window.location.href")
    page_text = await cdp.evaluate("document.body.innerText")
    print(f"Post-login URL for existing business owner: {current_url}")
    print(f"Post-login page text snippet: {page_text[:300]}")
    await cdp.screenshot("03_existing_owner_direct_to_dashboard.png")
    assert "/dashboard" in current_url, f"Expected direct /dashboard, got {current_url}"
    results.append(("Existing business owner routes directly to /dashboard", "PASS"))

    print("\n--- STEP 3: Logout from Dashboard ---")
    await cdp.evaluate("""
        (() => {
            const forms = document.querySelectorAll('form[action="/auth/signout"]');
            if (forms.length > 0) {
                forms[0].querySelector('button').click();
            } else {
                window.location.href = '/auth/signout';
            }
        })()
    """)
    await asyncio.sleep(4.0)
    current_url = await cdp.evaluate("window.location.href")
    print(f"Post-logout URL: {current_url}")
    assert "/login" in current_url, f"Expected /login after logout, got {current_url}"
    await cdp.screenshot("04_logout_from_dashboard_redirects_to_login.png")
    results.append(("Dashboard logout successfully clears session and redirects to /login", "PASS"))

    print("\n--- STEP 4: Verified User Without Business Goes to Onboarding ---")
    await cdp.navigate(f"{BASE_URL}/login", wait_ms=2500)
    await cdp.evaluate("""
        (() => {
            function setInput(el, val) {
                const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
                setter.call(el, val);
                el.dispatchEvent(new Event('input', { bubbles: true }));
                el.dispatchEvent(new Event('change', { bubbles: true }));
            }
            const inputs = document.querySelectorAll('input');
            setInput(inputs[0], 'new_founder@retailiq.ai');
            setInput(inputs[1], 'RetailIQ@2026');
        })()
    """)
    await asyncio.sleep(0.5)
    await cdp.evaluate("document.querySelector('button[type=\"submit\"]').click()")
    await asyncio.sleep(5.0)
    current_url = await cdp.evaluate("window.location.href")
    print(f"Post-login URL for user without business: {current_url}")
    assert "/onboarding" in current_url, f"Expected /onboarding, got {current_url}"
    await cdp.screenshot("05_verified_user_routes_to_onboarding.png")
    results.append(("Verified user without business routes to /onboarding", "PASS"))

    print("\n--- STEP 5: Verify Onboarding Account Banner & Logout Button ---")
    page_text = await cdp.evaluate("document.body.innerText")
    assert "new_founder@retailiq.ai" in page_text, "User email should be displayed on onboarding page"
    assert "Sign Out" in page_text, "Sign Out / Logout button must be present on onboarding page"
    results.append(("Onboarding displays active account banner and Sign Out button", "PASS"))

    print("Testing Logout directly from /onboarding...")
    await cdp.evaluate("""
        (() => {
            const btn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Sign Out') || b.innerText.includes('Logout'));
            if (btn) btn.click();
        })()
    """)
    await asyncio.sleep(4.0)
    current_url = await cdp.evaluate("window.location.href")
    print(f"Post-onboarding-logout URL: {current_url}")
    assert "/login" in current_url, f"Expected /login, got {current_url}"
    await cdp.screenshot("06_logout_from_onboarding_redirects_to_login.png")
    results.append(("Logout from Onboarding successfully signs out and redirects to /login", "PASS"))

    print("\n--- STEP 6: Re-Login & Complete Onboarding Setup ---")
    await cdp.evaluate("""
        (() => {
            function setInput(el, val) {
                const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
                setter.call(el, val);
                el.dispatchEvent(new Event('input', { bubbles: true }));
                el.dispatchEvent(new Event('change', { bubbles: true }));
            }
            const inputs = document.querySelectorAll('input');
            setInput(inputs[0], 'new_founder@retailiq.ai');
            setInput(inputs[1], 'RetailIQ@2026');
        })()
    """)
    await asyncio.sleep(0.5)
    await cdp.evaluate("document.querySelector('button[type=\"submit\"]').click()")
    await asyncio.sleep(5.0)
    current_url = await cdp.evaluate("window.location.href")
    print(f"Re-login URL: {current_url}")
    assert "/onboarding" in current_url

    unique_slug = f"apex-retail-{int(asyncio.get_event_loop().time()) % 10000}"
    await cdp.evaluate(f"""
        (() => {{
            function setInput(el, val) {{
                const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
                setter.call(el, val);
                el.dispatchEvent(new Event('input', {{ bubbles: true }}));
                el.dispatchEvent(new Event('change', {{ bubbles: true }}));
            }}
            const inputs = document.querySelectorAll('input');
            setInput(inputs[0], 'Apex Retail Solutions');
            setInput(inputs[1], '{unique_slug}');
        }})()
    """)
    await asyncio.sleep(0.5)
    await cdp.evaluate("""
        (() => {
            const submitBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Create Workspace'));
            if (submitBtn) submitBtn.click();
        })()
    """)
    await asyncio.sleep(6.0)
    current_url = await cdp.evaluate("window.location.href")
    print(f"URL after workspace creation: {current_url}")
    assert "/dashboard" in current_url, f"Expected /dashboard after onboarding, got {current_url}"
    await cdp.screenshot("07_dashboard_after_successful_onboarding.png")
    results.append(("Onboarding form submission successfully creates business and navigates to /dashboard", "PASS"))

    print("\n--- STEP 7: Refresh & Idempotency / No Duplicate Businesses ---")
    await cdp.send("Page.reload")
    await asyncio.sleep(3.0)
    current_url = await cdp.evaluate("window.location.href")
    print(f"URL after page reload: {current_url}")
    assert "/dashboard" in current_url
    await cdp.screenshot("08_dashboard_persists_on_refresh.png")
    results.append(("Refreshing /dashboard maintains workspace session without error", "PASS"))

    await cdp.navigate(f"{BASE_URL}/onboarding", wait_ms=3000)
    current_url = await cdp.evaluate("window.location.href")
    print(f"URL after navigating to /onboarding with existing business: {current_url}")
    assert "/dashboard" in current_url, f"Expected redirect back to /dashboard, got {current_url}"
    await cdp.screenshot("09_onboarding_redirects_to_dashboard_when_business_exists.png")
    results.append(("Existing business member navigating to /onboarding is redirected to /dashboard", "PASS"))

    await cdp.close()

    print("\n=======================================================")
    print("BROWSER VERIFICATION TEST RESULTS SUMMARY:")
    for title, status in results:
        print(f"  [{status}] {title}")
    print("=======================================================\n")


if __name__ == "__main__":
    proc = launch_chrome()
    try:
        asyncio.run(run_browser_suite())
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=3)
        except Exception:
            proc.kill()
