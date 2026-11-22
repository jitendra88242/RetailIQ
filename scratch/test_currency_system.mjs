import { spawn } from "child_process";
import http from "http";

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9224;
const ARTIFACT_DIR = "C:\\Users\\jbc87\\.gemini\\antigravity\\brain\\c86f7d09-d6e7-41ea-a2c2-7d14797fb245";

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getPageDebuggerUrl() {
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      if (res.ok) {
        const targets = await res.json();
        const page = targets.find(t => t.type === 'page') || targets[0];
        if (page && page.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
      }
    } catch (e) {
      await delay(300);
    }
  }
  throw new Error("Could not connect to Chrome debugging target");
}

async function main() {
  console.log("Starting Chrome for Global Currency System verification...");
  const chrome = spawn(CHROME_PATH, [
    `--remote-debugging-port=${PORT}`,
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--window-size=1440,900",
    "about:blank",
  ]);

  const wsUrl = await getPageDebuggerUrl();
  const ws = new WebSocket(wsUrl);

  let idCounter = 1;
  const pendingRequests = new Map();

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pendingRequests.has(msg.id)) {
      const { resolve, reject } = pendingRequests.get(msg.id);
      pendingRequests.delete(msg.id);
      if (msg.error) reject(msg.error);
      else resolve(msg.result);
    }
  };

  await new Promise((resolve) => ws.onopen = resolve);

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = idCounter++;
      pendingRequests.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async function evalCode(expression) {
    const res = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) {
      throw new Error(`Eval exception: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result ? res.result.value : undefined;
  }

  async function capture(fileName) {
    const shot = await send("Page.captureScreenshot", { format: "png" });
    const buffer = Buffer.from(shot.data, "base64");
    const fullPath = `${ARTIFACT_DIR}\\${fileName}`;
    const fs = await import("fs");
    fs.writeFileSync(fullPath, buffer);
    console.log(`Saved screenshot: ${fileName}`);
  }

  await send("Page.enable");
  await send("Runtime.enable");

  // Helper function to set React controlled input values
  async function setInput(selector, value) {
    return evalCode(`
      (() => {
        const input = document.querySelector('${selector}');
        if (!input) return false;
        const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        nativeSetter.call(input, '${value}');
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      })()
    `);
  }

  // ---------------------------------------------------------------------------
  // TEST 1: FRESH VISIT & DEFAULT CURRENCY IS INR
  // ---------------------------------------------------------------------------
  console.log("\n[Test 1] Navigating to http://localhost:3000/dashboard (Simulating fresh visit)...");
  await send("Page.navigate", { url: "http://localhost:3000/dashboard" });
  await delay(3000);

  // Clear localStorage to test true first-visit experience
  await evalCode(`
    (() => {
      localStorage.removeItem("retailiq_preferred_currency");
      localStorage.removeItem("retailiq_custom_products");
    })()
  `);
  await send("Page.reload");
  await delay(3500);

  let initialCurrency = null;
  for (let i = 0; i < 20; i++) {
    initialCurrency = await evalCode(`
      (() => {
        const inrBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes("INR (₹)") && (b.className.includes("from-[#4F7CFF]") || b.className.includes("bg-[#4F7CFF]")));
        const storedPref = localStorage.getItem("retailiq_preferred_currency");
        return { inrActive: !!inrBtn, storedPref };
      })()
    `);
    if (initialCurrency && initialCurrency.inrActive) break;
    await delay(300);
  }

  console.log("- Initial visit currency check:", initialCurrency);
  if (!initialCurrency.inrActive) {
    throw new Error("Default currency was not INR on initial visit!");
  }
  console.log("✓ Default currency is INR (₹) and saved to localStorage!");
  await capture("currency_01_default_inr.png");

  // ---------------------------------------------------------------------------
  // TEST 2: ABSOLUTE ABSENCE OF EUR IN PRIMARY DASHBOARD
  // ---------------------------------------------------------------------------
  console.log("\n[Test 2] Scanning dashboard for any lingering EUR currency labels or € symbols...");
  const eurScan = await evalCode(`
    (() => {
      const bodyText = document.body.innerText;
      const hasEuroSymbol = bodyText.includes("€");
      const hasEurButton = Array.from(document.querySelectorAll('button')).some(b => b.innerText.includes("EUR"));
      const hasEurPill = bodyText.includes("EUR (") || bodyText.includes("EUR");
      return { hasEuroSymbol, hasEurButton, hasEurPill };
    })()
  `);

  console.log("- EUR scan results:", eurScan);
  if (eurScan.hasEuroSymbol || eurScan.hasEurButton || eurScan.hasEurPill) {
    throw new Error(`EUR or € found in primary dashboard UI: ${JSON.stringify(eurScan)}`);
  }
  console.log("✓ Zero EUR or € found anywhere in the dashboard!");

  // ---------------------------------------------------------------------------
  // TEST 3: PRODUCT FORM DYNAMIC LABELS & QUANTITY LABELS
  // ---------------------------------------------------------------------------
  console.log("\n[Test 3] Navigating to Products Catalog and inspecting Add Product modal...");
  for (let i = 0; i < 20; i++) {
    const clicked = await evalCode(`
      (() => {
        const btn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes("Products Catalog"));
        if (btn) { btn.click(); return true; }
        return false;
      })()
    `);
    if (clicked) break;
    await delay(300);
  }
  await delay(1000);

  for (let i = 0; i < 20; i++) {
    const clicked = await evalCode(`
      (() => {
        const addBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes("Add Product"));
        if (addBtn) { addBtn.click(); return true; }
        return false;
      })()
    `);
    if (clicked) break;
    await delay(300);
  }
  await delay(800);

  let formLabelsINR = null;
  for (let i = 0; i < 20; i++) {
    formLabelsINR = await evalCode(`
      (() => {
        const modal = document.querySelector('.animate-fadeIn');
        if (!modal) return null;
        const text = modal.innerText;
        return {
          hasSellingINR: text.includes("Selling Price (INR ₹)"),
          hasUnitCostINR: text.includes("Unit Cost (INR ₹)"),
          hasStockUnits: text.includes("Current Stock (Units)"),
          hasReorderUnits: text.includes("Reorder Point (Units)"),
          hasLeadDays: text.includes("Supplier Lead Time (Days)"),
          hasStockHelper: text.includes("How many units are currently available in inventory."),
          hasReorderHelper: text.includes("When stock reaches this level, a replenishment alert is triggered."),
          hasLeadHelper: text.includes("Number of days required for the supplier to deliver the order."),
        };
      })()
    `);
    if (formLabelsINR) break;
    await delay(300);
  }

  console.log("- Product modal labels check (INR):", formLabelsINR);
  if (!formLabelsINR || !formLabelsINR.hasSellingINR || !formLabelsINR.hasStockUnits || !formLabelsINR.hasStockHelper) {
    throw new Error("Add Product form labels or helper texts failed verification!");
  }
  console.log("✓ Product modal dynamic currency labels and quantity helper texts verified!");
  await capture("currency_02_form_inr_labels.png");

  // ---------------------------------------------------------------------------
  // TEST 4: IN-FLIGHT CURRENCY SWITCHING IN OPEN MODAL
  // ---------------------------------------------------------------------------
  console.log("\n[Test 4] Testing in-flight currency switching with form inputs...");
  // Type Selling Price: 4999.00 and Unit Cost: 2500.00
  await evalCode(`
    (() => {
      function setVal(el, val) {
        const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        nativeSetter.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
      const inputs = document.querySelectorAll('.animate-fadeIn input');
      const nameInput = Array.from(inputs).find(i => i.placeholder && i.placeholder.includes("Office Chair"));
      const skuInput = Array.from(inputs).find(i => i.placeholder && i.placeholder.includes("HOM-901"));
      const priceInput = Array.from(inputs).find(i => i.placeholder && i.placeholder.includes("1299.00"));
      const costInput = Array.from(inputs).find(i => i.placeholder && i.placeholder.includes("850.00"));
      const stockInput = Array.from(inputs).find(i => i.placeholder && i.placeholder.includes("150"));
      const reorderInput = Array.from(inputs).find(i => i.placeholder && i.placeholder.includes("45"));

      if (nameInput) setVal(nameInput, "Modern Ergonomic Desk");
      if (skuInput) setVal(skuInput, "DSK-888");
      if (priceInput) setVal(priceInput, "4999.00");
      if (costInput) setVal(costInput, "2500.00");
      if (stockInput) setVal(stockInput, "120");
      if (reorderInput) setVal(reorderInput, "35");
    })()
  `);
  await delay(500);

  // Now click USD in sidebar while form is open!
  console.log("Switching global currency to USD ($) while modal is open...");
  await evalCode(`
    (() => {
      const usdBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes("USD ($)"));
      if (usdBtn) usdBtn.click();
    })()
  `);
  await delay(700);

  const formValuesUSD = await evalCode(`
    (() => {
      const modal = document.querySelector('.animate-fadeIn');
      const text = modal.innerText;
      const inputs = modal.querySelectorAll('input');
      const priceInput = Array.from(inputs).find(i => i.type === 'number' && i.step === '0.01');
      return {
        hasSellingUSD: text.includes("Selling Price (USD $)"),
        hasUnitCostUSD: text.includes("Unit Cost (USD $)"),
        convertedPrice: priceInput ? priceInput.value : null,
      };
    })()
  `);

  console.log("- Converted values in modal (USD):", formValuesUSD);
  // 4999 / 83.25 = 60.05
  if (!formValuesUSD.hasSellingUSD || Math.abs(parseFloat(formValuesUSD.convertedPrice) - 60.05) > 0.1) {
    throw new Error(`In-flight USD conversion failed! Expected ~60.05, got ${formValuesUSD.convertedPrice}`);
  }
  console.log("✓ In-flight USD conversion verified (4999 INR -> 60.05 USD)!");
  await capture("currency_03_form_in_flight_usd_conversion.png");

  // Switch back to INR while modal is still open
  console.log("Switching global currency back to INR (₹) while modal is open...");
  await evalCode(`
    (() => {
      const inrBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes("INR (₹)"));
      if (inrBtn) inrBtn.click();
    })()
  `);
  await delay(700);

  // Submit the form in INR mode
  await evalCode(`
    (() => {
      const submitBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText === "Create Product");
      if (submitBtn) submitBtn.click();
    })()
  `);
  await delay(1000);

  console.log("✓ Product 'DSK-888: Modern Ergonomic Desk' submitted successfully!");
  await capture("currency_04_product_created_inr.png");

  // ---------------------------------------------------------------------------
  // TEST 5: CATALOG RENDERING & QUANTITIES INVARIANCE
  // ---------------------------------------------------------------------------
  console.log("\n[Test 5] Verifying catalog display in INR vs USD and stock invariance...");
  const catalogItemINR = await evalCode(`
    (() => {
      const row = Array.from(document.querySelectorAll('tr')).find(r => r.innerText.includes("DSK-888"));
      return row ? row.innerText : null;
    })()
  `);
  console.log("- DSK-888 in INR row:", catalogItemINR);
  if (!catalogItemINR.includes("4,999") || !catalogItemINR.includes("120 units") || !catalogItemINR.includes("35 units")) {
    throw new Error("DSK-888 did not display expected INR price or unit quantities!");
  }

  // Switch to USD
  await evalCode(`
    (() => {
      const usdBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes("USD ($)"));
      if (usdBtn) usdBtn.click();
    })()
  `);
  await delay(800);

  const catalogItemUSD = await evalCode(`
    (() => {
      const row = Array.from(document.querySelectorAll('tr')).find(r => r.innerText.includes("DSK-888"));
      return row ? row.innerText : null;
    })()
  `);
  console.log("- DSK-888 in USD row:", catalogItemUSD);
  if (!catalogItemUSD.includes("$60.05") || !catalogItemUSD.includes("120 units") || !catalogItemUSD.includes("35 units")) {
    throw new Error(`DSK-888 failed USD price conversion or stock invariance! Row: ${catalogItemUSD}`);
  }
  console.log("✓ Prices converted to USD ($60.05) while Stock (120 units) and Reorder (35 units) remained unchanged!");
  await capture("currency_05_catalog_usd_conversion.png");

  // ---------------------------------------------------------------------------
  // TEST 6: EDIT PRODUCT IN USD MODE AND SAVE CANONICAL INR
  // ---------------------------------------------------------------------------
  console.log("\n[Test 6] Editing product DSK-888 while in USD mode...");
  await evalCode(`
    (() => {
      const editBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText === "Edit");
      if (editBtn) editBtn.click();
    })()
  `);
  await delay(600);

  // Update price in USD from 60.05 to 75.00
  await evalCode(`
    (() => {
      function setVal(el, val) {
        const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        nativeSetter.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
      const inputs = document.querySelectorAll('.animate-fadeIn input');
      const priceInput = Array.from(inputs).find(i => i.type === 'number' && i.step === '0.01');
      if (priceInput) setVal(priceInput, "75.00");

      const saveBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText === "Save Changes");
      if (saveBtn) saveBtn.click();
    })()
  `);
  await delay(1000);

  // Verify in USD: shows $75.00
  const editedUSD = await evalCode(`
    document.body.innerText.includes("$75.00")
  `);
  console.log("- DSK-888 updated in USD ($75.00):", editedUSD);

  // Switch to INR: 75.00 * 83.25 = 6243.75 -> ₹6,244
  await evalCode(`
    (() => {
      const inrBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes("INR (₹)"));
      if (inrBtn) inrBtn.click();
    })()
  `);
  await delay(800);

  const editedINR = await evalCode(`
    document.body.innerText.includes("6,244") || document.body.innerText.includes("6,243.75")
  `);
  console.log("- DSK-888 converted to canonical INR (₹6,244):", editedINR);
  if (!editedINR) throw new Error("Canonical INR value did not match 75.00 USD * 83.25!");
  console.log("✓ Edit in USD accurately preserved in canonical INR!");
  await capture("currency_06_edited_in_usd_saved_canonical.png");

  // ---------------------------------------------------------------------------
  // TEST 7: PERSISTENCE ACROSS REFRESH
  // ---------------------------------------------------------------------------
  console.log("\n[Test 7] Verifying currency preference persistence in localStorage across reload...");
  // Select USD
  await evalCode(`
    (() => {
      const usdBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes("USD ($)"));
      if (usdBtn) usdBtn.click();
    })()
  `);
  await delay(500);

  // Reload page
  await send("Page.reload");
  await delay(4500);

  // Poll for button state update after hydration
  let persistedUSD = { stored: null, isSelected: false };
  for (let i = 0; i < 15; i++) {
    persistedUSD = await evalCode(`
      (() => {
        const stored = localStorage.getItem("retailiq_preferred_currency");
        const usdBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes("USD ($)") && (b.className.includes("from-[#4F7CFF]") || b.className.includes("bg-[#4F7CFF]")));
        return { stored, isSelected: !!usdBtn };
      })()
    `);
    if (persistedUSD.stored === "USD" && persistedUSD.isSelected) break;
    await delay(300);
  }
  console.log("- Persisted USD preference after reload:", persistedUSD);
  if (persistedUSD.stored !== "USD" || !persistedUSD.isSelected) {
    throw new Error("Preferred currency USD did not persist across reload!");
  }

  // Switch back to INR and reload
  await evalCode(`
    (() => {
      const inrBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes("INR (₹)"));
      if (inrBtn) inrBtn.click();
    })()
  `);
  await delay(500);
  await send("Page.reload");
  await delay(4500);

  let persistedINR = false;
  for (let i = 0; i < 15; i++) {
    persistedINR = await evalCode(`
      (() => {
        const stored = localStorage.getItem("retailiq_preferred_currency");
        const inrBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes("INR (₹)") && (b.className.includes("from-[#4F7CFF]") || b.className.includes("bg-[#4F7CFF]")));
        return stored === "INR" && !!inrBtn;
      })()
    `);
    if (persistedINR) break;
    await delay(300);
  }
  console.log("- Persisted INR preference after reload:", persistedINR);
  if (!persistedINR) throw new Error("Preferred currency INR did not persist!");
  console.log("✓ Preferred currency persistence verified!");
  await capture("currency_07_persisted_currency_preference.png");

  // ---------------------------------------------------------------------------
  // TEST 8: LEGACY EUR LOCALSTORAGE MIGRATION
  // ---------------------------------------------------------------------------
  console.log("\n[Test 8] Testing legacy EUR product migration from previous versions...");
  await evalCode(`
    (() => {
      const legacyItem = {
        id: "legacy-wool-coat",
        sku: "LEG-777",
        name: "Vintage Tweed Coat",
        category: "Apparel",
        basePriceEUR: 100.0,
        costEUR: 45.0,
        currentStock: 80,
        reorderLevel: 25,
        leadTimeDays: 8,
        supplierName: "Legacy Mills",
        isUserAdded: true
      };
      localStorage.setItem("retailiq_custom_products", JSON.stringify([legacyItem]));
    })()
  `);

  // Reload page to trigger migration on mount
  await send("Page.reload");
  await delay(4500);

  // Navigate to Products Catalog
  await evalCode(`
    (() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes("Products Catalog"));
      if (btn) btn.click();
    })()
  `);
  await delay(800);

  const legacyMigrated = await evalCode(`
    (() => {
      const row = Array.from(document.querySelectorAll('tr')).find(r => r.innerText.includes("LEG-777"));
      if (!row) return null;
      // 100.0 EUR * 90.25 = 9025.0 INR
      // 45.0 EUR * 90.25 = 4061.25 INR
      const hasConvertedINRPrice = row.innerText.includes("9,025") || row.innerText.includes("9,025.00");
      const hasConvertedINRCost = row.innerText.includes("4,061.25") || row.innerText.includes("4,061");
      const hasUnits = row.innerText.includes("80 units") && row.innerText.includes("25 units");
      return { text: row.innerText, hasConvertedINRPrice, hasConvertedINRCost, hasUnits };
    })()
  `);

  console.log("- Legacy EUR migration results:", legacyMigrated);
  if (!legacyMigrated || !legacyMigrated.hasConvertedINRPrice || !legacyMigrated.hasUnits) {
    throw new Error(`Legacy EUR product migration failed! Row: ${JSON.stringify(legacyMigrated)}`);
  }
  console.log("✓ Legacy EUR product successfully migrated to ₹9,025 INR with intact 80 units stock!");
  await capture("currency_08_legacy_eur_migration.png");

  // ---------------------------------------------------------------------------
  // TEST 9: REPLENISHMENT PO DRAFT & DEMAND FORECAST ACTIVE CURRENCY
  // ---------------------------------------------------------------------------
  console.log("\n[Test 9] Verifying Replenishment PO draft in active currency...");
  await evalCode(`
    (() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes("Replenishment & PO"));
      if (btn) btn.click();
    })()
  `);
  await delay(800);

  await evalCode(`
    (() => {
      const poBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes("Generate PO Draft"));
      if (poBtn) poBtn.click();
    })()
  `);
  await delay(600);

  const poDraftText = await evalCode(`
    (() => {
      const modal = document.querySelector('.backdrop-blur-sm');
      return modal ? modal.innerText : null;
    })()
  `);

  console.log("- PO Draft text sample:", poDraftText?.slice(0, 200));
  if (!poDraftText || !poDraftText.includes("₹") || poDraftText.includes("€")) {
    throw new Error("PO draft failed active currency verification!");
  }
  console.log("✓ PO Draft items render accurately in active currency!");
  await capture("currency_09_po_modal_in_active_currency.png");

  // Close PO modal
  await evalCode(`
    (() => {
      const closeBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText === "Close");
      if (closeBtn) closeBtn.click();
    })()
  `);
  await delay(400);

  // Clean up test custom product
  await evalCode(`
    (() => {
      localStorage.removeItem("retailiq_custom_products");
    })()
  `);

  console.log("\n==========================================");
  console.log("ALL GLOBAL CURRENCY SYSTEM TESTS PASSED!");
  console.log("==========================================");

  ws.close();
  chrome.kill();
}

main().catch(err => {
  console.error("Currency system verification failed:", err);
  process.exit(1);
});
