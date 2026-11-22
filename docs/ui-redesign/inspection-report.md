# RetailIQ UI Redesign & Soft Rise Animation — Phase 1 Inspection Report

**Date:** November 22, 2026  
**Auditor / Engineer:** Senior SaaS Product Designer & Senior Next.js Frontend Engineer  
**Scope:** Overview & Executive Dashboard + Demand Forecasting Dashboard Redesign  

---

## 1. Project Structure & Architecture Overview

RetailIQ is an enterprise retail forecasting and inventory SaaS application with a Next.js (App Router) frontend and Supabase PostgreSQL backend.

- **Frontend Directory:** [`website/`](file:///c:/Users/jbc87/OneDrive/Desktop/RetailIQ/website)
  - Next.js 16.4.6 (`app` directory architecture), React 19.3.0, React DOM 19.3.0.
  - Styling: Tailwind CSS v4 (`@tailwindcss/postcss`, `tailwindcss: 4.3.3`, `@tailwindcss/turbopack: 4.3.3`).
  - No bloated external charting libraries (Recharts, Chart.js, etc.) are installed; charts are implemented natively using mathematical SVG projections with React interactivity.
  - No external animation libraries (Framer Motion, GSAP) are installed; animations rely on modern CSS keyframes, cubic-bezier transition curves, and React lifecycle coordination.

---

## 2. Relevant Next.js Routes and Components

| Path / Component | Role / Description |
| :--- | :--- |
| [`website/app/dashboard/page.tsx`](file:///c:/Users/jbc87/OneDrive/Desktop/RetailIQ/website/app/dashboard/page.tsx) | Server Component (`DashboardPage`). Authenticates user (`getAuthenticatedUser`), resolves verified multi-tenant business context (`getUserBusinessContext`), fetches database products (`getBusinessProducts`) and KPIs (`getBusinessKPIs`), and streams data into `DashboardClient`. |
| [`website/app/dashboard/DashboardClient.tsx`](file:///c:/Users/jbc87/OneDrive/Desktop/RetailIQ/website/app/dashboard/DashboardClient.tsx) | Primary Client Component (2,919 lines). Manages active tab state, currency selection, product catalog CRUD, demand forecast state, replenishment calculations, and renders all 8 platform modules. |
| [`website/app/dashboard/actions.ts`](file:///c:/Users/jbc87/OneDrive/Desktop/RetailIQ/website/app/dashboard/actions.ts) | Server Actions for product querying, product CRUD, business KPI retrieval, and member preferred currency updates. |
| [`website/app/dashboard/cohort_forecast_data.json`](file:///c:/Users/jbc87/OneDrive/Desktop/RetailIQ/website/app/dashboard/cohort_forecast_data.json) | Genuine pre-computed historical actuals and recursive multi-step forecasting trajectories for 10 Rossmann evaluation stores (Stores 2, 3, 11, 14, 15, 17, 18, 20, 21, 24). |
| [`website/lib/currency.ts`](file:///c:/Users/jbc87/OneDrive/Desktop/RetailIQ/website/lib/currency.ts) | Canonical INR currency architecture. Handles conversions between INR and USD using the RBI benchmark (1 USD = ₹83.25 INR), currency formatting, and legacy EUR conversion. |
| [`website/app/globals.css`](file:///c:/Users/jbc87/OneDrive/Desktop/RetailIQ/website/app/globals.css) | Global theme tokens, typography, custom scrollbars, and keyframe entrance animations. |

---

## 3. Dashboard Module Switching Behavior

In [`DashboardClient.tsx`](file:///c:/Users/jbc87/OneDrive/Desktop/RetailIQ/website/app/dashboard/DashboardClient.tsx#L331):
- State `activeTab: DashboardTab` defaults to `"overview"`.
- Module navigation is driven by tab buttons in the sticky sidebar (`overview`, `products`, `forecast`, `replenishment`, `inventory`, `analytics`, `models`, `settings`).
- When switching tabs, the active tab's subtree is mounted/rendered conditionally (`{activeTab === "overview" && (...)}` and `{activeTab === "forecast" && (...)}`).
- **Critical Requirement for Animation:**
  - Tab switching mounts the respective section. The soft-rise entrance animation must trigger once upon module entry.
  - State changes within the active module (e.g. toggling currency INR/USD, selecting a different store cohort, changing forecast horizon 7D/14D/28D/42D, or lookback 14D/28D/42D) must **NOT** trigger a re-entrance animation. Instead, they should execute smooth value transitions.

---

## 4. Chart Library & Existing Chart Components

- **Current Overview Chart** ([`DashboardClient.tsx` L1224-L1287](file:///c:/Users/jbc87/OneDrive/Desktop/RetailIQ/website/app/dashboard/DashboardClient.tsx#L1224-L1287)):
  - Rendered via SVG with `viewBox="0 0 500 200" preserveAspectRatio="none"`.
  - Displays a 30-day continuous line graph (`<polyline>`) and area fill (`<polygon>`) for Daily Sales alongside a dashed polyline for the 7-day moving average.
  - Defect: Sunday closures (`salesINR: 0`) create sharp, confusing V-shaped downward spikes to the baseline because lines connect directly across closed days.
- **Current Forecast Chart** ([`DashboardClient.tsx` L2056-L2377](file:///c:/Users/jbc87/OneDrive/Desktop/RetailIQ/website/app/dashboard/DashboardClient.tsx#L2056-L2377)):
  - Rendered via SVG with `viewBox="0 0 900 280"`.
  - Displays historical series (`histPathD`), recursive forecast (`forecastPathD`), and optional holdout ground truth (`valActualPathD`) connected with circles.
  - Defect: Dense technical appearance, cluttered legend, lack of visual distinction between historical actuals and future predictions beyond line color/dashing.

---

## 5. CSS & Theme Tokens (Current Dark Theme vs. Redesign Scope)

- **Existing Global Tokens (`globals.css`):**
  - `--background`: `#080D1B` (deep dark navy)
  - `--card-bg`: `#141D33`
  - `--card-border`: `#1E294B`
  - Brand accents: `--accent-blue: #4F7CFF`, `--accent-violet: #8B5CF6`, `--accent-teal: #5EEAD4`, `--accent-amber: #FBBF24`
- **Redesign Direction for Overview & Forecasting (Scoped Light Theme):**
  - The sidebar remains dark (`#0B1021`, `#080D1B`) as a deliberate navigation rail.
  - The content workspace for Overview and Demand Forecast adopts the clean, premium SnowUI aesthetic:
    - Workspace background: `#F8FAFC` / `#F1F5F9`
    - Cards: `#FFFFFF` with crisp, subtle borders (`#E2E8F0`) and soft elevation shadows (`shadow-sm`, `shadow-md`)
    - Primary text: `#0F172A` (slate-900)
    - Secondary text: `#475569` (slate-600)
    - Muted/caption text: `#64748B` (slate-500)
    - Primary Brand Accent: Derived from RetailIQ violet/indigo tokens (`#6366F1`, `#4F46E5`, `#8B5CF6`)
  - **Scoped Isolation:** Redesign tokens must be scoped to the Overview and Demand Forecasting containers to ensure other tabs (e.g. Products Catalog, Replenishment, Settings) remain visually stable.

---

## 6. Existing Animation Utilities & Soft Rise Requirements

- Existing animations in `globals.css` include basic keyframes: `entranceFadeIn` (translates 14px, 0.8s) and `entranceScaleIn`.
- **Soft Rise Entrance Specification (Layers.to benchmark):**
  - **Cards:** Opacity 0 → 1, translateY 12px → 0, duration 600ms, easing `cubic-bezier(0.22, 1, 0.36, 1)`, staggered by ~80ms.
  - **Vertical Chart Bars:** Grow from baseline (scaleY 0 → 1 or height 0 → target), duration 1.0–1.3s, easing `cubic-bezier(0.4, 0, 0.2, 1)`, staggered left-to-right by ~30–40ms.
  - **Horizontal Product Bars:** Animate width 0 → target, duration 800ms, easing `cubic-bezier(0.22, 1, 0.36, 1)`, staggered row-by-row.
  - **Labels & Text:** Gentle progressive fade-in (`opacity 0 → 1`, duration 400ms).
  - **Single Play Guarantee:** Executed once when the module mounts; no replay on React re-render, currency toggle, store change, or window resize.
  - **Accessibility:** Full bypass if `prefers-reduced-motion: reduce` is active.

---

## 7. Currency Formatter & Canonical Storage Architecture

- Handled authoritatively by [`website/lib/currency.ts`](file:///c:/Users/jbc87/OneDrive/Desktop/RetailIQ/website/lib/currency.ts).
- Canonical base: **INR (₹)**.
- Display currencies: **INR (₹)** and **USD ($)**.
- Benchmark: 1 USD = ₹83.25 INR (Reserve Bank of India reference rate).
- Global formatter: `formatMoney(valINR, decimals)` dynamically computes values for display without altering canonical database numbers.
- Both redesigned pages must strictly continue using `formatMoney()` or `convertFromCanonicalINR()` to guarantee 100% financial consistency.

---

## 8. Data Flow: Demo vs. Authenticated Business Data

- **Overview Page:**
  - KPI 1 (Total Evaluated Revenue: ₹64,026,058.40) & KPI 2 (Total Units Sold: 10,486 Units) display `[DEMO]` badges reflecting audited cohort baseline data.
  - KPI 3 (Expected Demand 14D: 1,800 Units, Est. Revenue ₹11,145,784.75) displays `[PROJECTED]` badge.
  - KPI 4 (Replenishment Alert: 0 SKUs) displays `[INVENTORY]` status from physical/demo stock buffers.
  - Top 5 Selling Products: Computed from top catalog revenue benchmarks (`Ultra-Wide 4K Monitor`, `Waterproof Trench Coat`, `Active ANC Wireless Headphones`, `Mechanical Keyboard (RGB)`, `Classic Denim Jacket`).
- **Forecasting Page:**
  - Operates on genuine time-series dataset from `cohort_forecast_data.json`.
  - Historical sales and recursive multi-step forecasts are evaluated strictly on the Rossmann drugstore benchmark.

---

## 9. Store Data & Store Label Source Investigation

Investigation of `data/raw/store.csv` and `COHORT_STORES` confirmed the origin of store labels:
- Stores 2, 3, 11, 14, 15, 17, 18, 20, 21, 24 belong to the public Rossmann dataset (German drugstores).
- Labels are human-readable expansions of Rossmann dataset fields:
  - **`StoreType`:**
    - `'a'` → `Urban Standard`
    - `'c'` → `Suburban Extended`
    - `'d'` → `High Density Extra`
  - **`Assortment`:**
    - `'a'` → `Basic Tier`
    - `'c'` → `Extended Line`
- The redesigned interface will clearly communicate that Rossmann stores are part of a public benchmark dataset and not the user's private business locations.

---

## 10. Sunday Closure Data Representation

Investigation of `HISTORICAL_SALES_TREND` and `cohort_forecast_data.json`:
- In `HISTORICAL_SALES_TREND`:
  - Day 7 (Oct 21): `salesINR: 0`
  - Day 14 (Oct 28): `salesINR: 0`
  - Day 21 (Nov 04): `salesINR: 0`
  - Day 28 (Nov 11): `salesINR: 0`
- In `cohort_forecast_data.json`:
  - `open: 0`, `isSunday: true`, `actualSalesEUR: 0`.
- **Root Cause of Visual Defect:**
  The legacy overview chart connected points using `<polyline>` directly to y=0, creating artificial, violent V-shaped drops.
- **Redesign Solution:**
  Represent closed days in the vertical bar chart as an empty slot with a subtle baseline indicator (e.g. small dash/dot) and clear tooltip explanation: *"Store Closed (Sunday)"*. This eliminates misleading V-shaped drops while preserving 100% data fidelity.

---

## 11. "1 Issue" Next.js Development Overlay Investigation

Inspection of Next.js compiler output revealed why the Next.js development overlay displays "1 Issue":
1. **Next.js 16 Deprecation Warning:**
   `⚠ The "middleware" file convention is deprecated. Please use "proxy" instead.`
   Next.js 16 surfaces this build/runtime deprecation directly to the dev tools overlay badge.
2. **React 19 / ESLint useEffect warning in `reset-password/page.tsx`:**
   `Calling setState synchronously within an effect can trigger cascading renders` (line 55).
3. The TypeScript compiler (`tsc --noEmit`) passes with **0 errors**.
4. The issue is purely an informational development warning and not a runtime crash or layout breakdown.

---

## 12. Next Steps (Phase 2 Implementation Plan)

1. Create a centralized animation constants and utility file ([`website/lib/animation-constants.ts`](file:///c:/Users/jbc87/OneDrive/Desktop/RetailIQ/website/lib/animation-constants.ts)) defining the exact cubic-bezier easing and timing curves for the Soft Rise entrance.
2. Implement modern, modular, scoped UI subcomponents for:
   - **Overview:** Redesigned header, 4 equal-height KPI cards, full-width vertical bar chart (with Sunday closure handling and optional 7D moving average toggle), and full-width ranked Top Selling Products with animated progress bars.
   - **Demand Forecasting:** Redesigned header with methodology popover, searchable Rossmann store selector with clear dataset disclosures, segmented controls for Horizon (7D, 14D, 28D, 42D) and Lookback (14D, 28D, 42D), improved KPI cards with tooltips (explaining WAPE as an error metric), and clean multi-series chart distinguishing actuals from recursive predictions.
3. Integrate seamlessly into [`DashboardClient.tsx`](file:///c:/Users/jbc87/OneDrive/Desktop/RetailIQ/website/app/dashboard/DashboardClient.tsx) without breaking existing tabs or backend contracts.
4. Execute full verification (TypeScript, responsive checks, reduced motion).
