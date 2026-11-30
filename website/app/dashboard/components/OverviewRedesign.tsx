"use client";

import React, { useState, useMemo, useRef, useEffect } from "react";
import { ActiveCurrency, CURRENCY_SYMBOLS } from "@/lib/currency";
import { ANIMATION_TIMINGS } from "@/lib/animation-constants";
import { BusinessKPIs, DbSale } from "../actions";
import { MemberRole } from "@/lib/auth";
import { localDateKey, localDaysAgo } from "@/lib/dates";

export interface SKUItemProp {
  id: string;
  sku: string;
  name: string;
  category: string;
  basePriceINR: number;
  costINR: number;
  currentStock: number;
  reorderLevel: number;
  leadTimeDays?: number;
  safetyStock?: number;
  isUserAdded?: boolean;
}

export interface StoreCohort {
  storeId: number;
  format: string;
  assortment: string;
  avgDailySalesINR: number;
  totalCustomers: number;
  daysOpen: number;
}

export interface HistoricalSalesItem {
  day: string;
  date: string;
  salesINR: number;
  ma7dINR: number;
}

export interface OverviewRedesignProps {
  displayName: string;
  businessName: string;
  role: MemberRole;
  isViewerFinancialRedacted?: boolean;
  selectedCohortStore: number;
  currency: ActiveCurrency;
  setCurrency: (c: ActiveCurrency) => void;
  formatMoney: (valINR: number, decimals?: number) => string;
  onExportSummary: () => void;
  kpis: BusinessKPIs | null;
  products: SKUItemProp[];
  sales: DbSale[];
  benchmarkSalesTrend: HistoricalSalesItem[];
  cohortStores: StoreCohort[];
  onNavigateToTab: (tab: "sales" | "products" | "forecast" | "replenishment" | "inventory") => void;
}

export default function OverviewRedesign({
  displayName,
  businessName,
  role,
  isViewerFinancialRedacted = false,
  currency,
  setCurrency,
  formatMoney,
  onExportSummary,
  kpis,
  products = [],
  sales = [],
  benchmarkSalesTrend = [],
  cohortStores = [],
  onNavigateToTab,
}: OverviewRedesignProps) {
  // Chart view toggle: "actuals" (tenant sales) vs "benchmark" (Rossmann reference)
  const [chartMode, setChartMode] = useState<"actuals" | "benchmark">("actuals");
  // Moving average toggle
  const [showMovingAverage, setShowMovingAverage] = useState(false);
  // Benchmark cohort section toggle (default collapsed for clarity)
  const [showBenchmarkCohort, setShowBenchmarkCohort] = useState(false);
  // Hovered bar state for interactive chart tooltip
  const [hoveredDay, setHoveredDay] = useState<HistoricalSalesItem | null>(null);

  // Scroll-triggered section visibility tracking (IntersectionObserver)
  // Hero header, top KPIs, and primary chart start automatically on page load
  const [revealedSections, setRevealedSections] = useState<Record<string, boolean>>({
    header: true,
    kpis: true,
    chart: true,
    products: false,
    cohort: false,
  });

  const chartRef = useRef<HTMLDivElement>(null);
  const productsRef = useRef<HTMLDivElement>(null);
  const cohortRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !("IntersectionObserver" in window)) {
      setRevealedSections({ header: true, kpis: true, chart: true, products: true, cohort: true });
      return;
    }

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setRevealedSections({ header: true, kpis: true, chart: true, products: true, cohort: true });
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const section = entry.target.getAttribute("data-section");
            if (section) {
              setRevealedSections((prev) => (prev[section] ? prev : { ...prev, [section]: true }));
              observer.unobserve(entry.target);
            }
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -30px 0px" }
    );

    if (chartRef.current) observer.observe(chartRef.current);
    if (productsRef.current) observer.observe(productsRef.current);
    if (cohortRef.current) observer.observe(cohortRef.current);

    return () => observer.disconnect();
  }, []);

  // ---------------------------------------------------------------------------
  // 1. DYNAMIC TENANT METRICS COMPUTATION (LIVE FROM SUPABASE)
  // ---------------------------------------------------------------------------

  // Realized Sales Revenue
  const realizedRevenueINR = useMemo(() => {
    return sales.reduce((acc, s) => acc + (Number(s.total_price_inr) || 0), 0);
  }, [sales]);

  // Realized Units Sold
  const realizedUnitsSold = useMemo(() => {
    return sales.reduce((acc, s) => acc + (Number(s.quantity) || 0), 0);
  }, [sales]);

  // Total Stock Units
  const totalStockUnits = useMemo(() => {
    if (kpis?.total_stock_units !== undefined) return kpis.total_stock_units;
    return products.reduce((acc, p) => acc + (Number(p.currentStock) || 0), 0);
  }, [kpis, products]);

  // Inventory Potential Value
  const inventoryValueINR = useMemo(() => {
    if (kpis?.total_inventory_revenue_potential_inr !== undefined) {
      return kpis.total_inventory_revenue_potential_inr;
    }
    return products.reduce((acc, p) => acc + (Number(p.basePriceINR) || 0) * (Number(p.currentStock) || 0), 0);
  }, [kpis, products]);

  // Replenishment Alerts Count (SKUs where current stock <= reorder level)
  const reorderAlertsCount = useMemo(() => {
    return products.filter((p) => Number(p.currentStock) <= Number(p.reorderLevel)).length;
  }, [products]);

  // ---------------------------------------------------------------------------
  // 2. TOP SELLING PRODUCTS BY REALIZED REVENUE
  // ---------------------------------------------------------------------------
  const topProducts = useMemo(() => {
    if (sales.length === 0) return [];

    const agg = new Map<string, { name: string; revINR: number; units: number }>();
    for (const s of sales) {
      const key = s.product_id || s.product_name;
      const existing = agg.get(key) || { name: s.product_name, revINR: 0, units: 0 };
      existing.revINR += Number(s.total_price_inr) || 0;
      existing.units += Number(s.quantity) || 0;
      agg.set(key, existing);
    }

    const sorted = Array.from(agg.values()).sort((a, b) => b.revINR - a.revINR);
    const maxRev = sorted[0]?.revINR || 1;

    return sorted.slice(0, 5).map((p, idx) => ({
      rank: idx + 1,
      name: p.name,
      revINR: p.revINR,
      units: p.units,
      pct: Math.max(12, Math.round((p.revINR / maxRev) * 100)),
    }));
  }, [sales]);

  // ---------------------------------------------------------------------------
  // 3. 30-DAY HISTORICAL SALES TREND COMPUTATION (LIVE TENANT TRANSACTIONS)
  // ---------------------------------------------------------------------------
  const actualsSalesTrend = useMemo(() => {
    const days: HistoricalSalesItem[] = [];
    const now = new Date();

    // Group sales by YYYY-MM-DD
    const salesByDate = new Map<string, number>();
    for (const s of sales) {
      const dStr = s.sale_date ? s.sale_date.split("T")[0] : "";
      if (dStr) {
        salesByDate.set(dStr, (salesByDate.get(dStr) || 0) + (Number(s.total_price_inr) || 0));
      }
    }

    for (let i = 29; i >= 0; i--) {
      const d = localDaysAgo(i, now);
      const dStr = localDateKey(d);
      const daySales = salesByDate.get(dStr) || 0;
      days.push({
        day: `D-${i}`,
        date: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
        salesINR: daySales,
        ma7dINR: daySales,
      });
    }

    // Compute 7-day moving average
    for (let i = 0; i < days.length; i++) {
      const window = days.slice(Math.max(0, i - 6), i + 1);
      const avg = window.reduce((acc, curr) => acc + curr.salesINR, 0) / window.length;
      days[i].ma7dINR = Math.round(avg);
    }

    return days;
  }, [sales]);

  // Selected chart trend: store actuals or benchmark reference
  const displayedTrend = chartMode === "actuals" ? actualsSalesTrend : benchmarkSalesTrend;

  // Chart scaling calculations
  const maxSales = Math.max(
    ...displayedTrend.map((d) => d.salesINR),
    chartMode === "actuals" ? (sales.length > 0 ? 10000 : 50000) : 1200000
  );

  const yAxisTicks = [
    maxSales,
    Math.round(maxSales * 0.75),
    Math.round(maxSales * 0.5),
    Math.round(maxSales * 0.25),
    0,
  ];

  return (
    <div className="space-y-6 text-[#E8ECF6]">
      {/* ----------------------------------------------------------------- */}
      {/* A. PAGE HEADER                                                    */}
      {/* ----------------------------------------------------------------- */}
      <header
        className="soft-rise-card glass-card p-5 sm:p-6 rounded-2xl border border-[#222933] flex flex-col md:flex-row md:items-center justify-between gap-4"
        style={{ animationDelay: "0ms" }}
      >
        <div>
          <div className="flex items-center gap-2 flex-wrap mb-1.5">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#10B981]/10 text-[#34D399] border border-[#10B981]/30 tracking-wide uppercase">
              Live Business
            </span>
            <span className="text-[#64748B]">•</span>
            <span className="text-xs font-semibold text-white">
              {businessName || "RetailIQ Store"}
            </span>
            <span className="text-[#64748B]">•</span>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold text-[#34D399] bg-[#10B981]/10 border border-[#10B981]/30">
              Welcome, {displayName}!
            </span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            Executive Command Center
          </h1>
          <p className="text-xs sm:text-sm text-[#94A3B8] mt-1 max-w-2xl leading-relaxed">
            Real-time business performance, catalog inventory turnover, and sales velocity metrics.
          </p>
        </div>

        {/* Quick Actions Strip */}
        <div className="flex items-center gap-2.5 self-start md:self-auto flex-wrap">
          {role !== "viewer" && (
            <button
              onClick={() => onNavigateToTab("sales")}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-[#10B981] to-[#059669] hover:from-[#059669] hover:to-[#14B8A6] shadow-sm shadow-[#10B981]/20 transition-all cursor-pointer"
            >
              <svg className="w-3.5 h-3.5 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
                <path d="M12 4v16m8-8H4" />
              </svg>
              <span>Record Sale</span>
            </button>
          )}

          <button
            onClick={onExportSummary}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-[#14181D] text-white hover:bg-[#222933] border border-[#222933] hover:border-[#10B981]/50 transition-all shadow-sm active:scale-[0.98] cursor-pointer"
            title="Download executive KPI report as CSV"
          >
            <svg className="w-4 h-4 fill-none stroke-current stroke-2 text-[#94A3B8]" viewBox="0 0 24 24">
              <path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            <span>Export Summary</span>
          </button>

          {/* INR/USD Segmented Control */}
          <div className="flex items-center gap-1 p-1 bg-[#101418] rounded-xl border border-[#222933]">
            {(["INR", "USD"] as ActiveCurrency[]).map((c) => (
              <button
                key={c}
                onClick={() => setCurrency(c)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${currency === c
                  ? "bg-gradient-to-r from-[#10B981] to-[#059669] text-white shadow-sm"
                  : "text-[#94A3B8] hover:text-white"
                  }`}
              >
                {c} ({CURRENCY_SYMBOLS[c]})
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* ----------------------------------------------------------------- */}
      {/* B. KPI CARDS (4 EQUAL HEIGHT CARDS BOUND TO TENANT DATA)          */}
      {/* ----------------------------------------------------------------- */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        {/* KPI 1: Realized Sales Revenue */}
        <div
          className="soft-rise-card glass-card p-5 rounded-2xl border border-[#222933] relative overflow-hidden flex flex-col justify-between"
          style={{ animationDelay: `${0 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-[#94A3B8] uppercase tracking-wider">
                1. Sales Revenue
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#10B981]/10 text-[#34D399] border border-[#10B981]/30">
                [LIVE LEDGER]
              </span>
            </div>
            <div className="text-2xl lg:text-3xl font-extrabold text-white tracking-tight">
              {isViewerFinancialRedacted ? (
                <span className="text-xl font-bold text-slate-500 italic">🔒 Restricted (Viewer)</span>
              ) : (
                formatMoney(realizedRevenueINR)
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5 mt-3 text-xs text-[#94A3B8] pt-3 border-t border-[#222933]">
            <span className="text-white font-semibold">{sales.length}</span>
            <span>transactions recorded</span>
          </div>
        </div>

        {/* KPI 2: Total Units Sold */}
        <div
          className="soft-rise-card glass-card p-5 rounded-2xl border border-[#222933] relative overflow-hidden flex flex-col justify-between"
          style={{ animationDelay: `${1 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-[#94A3B8] uppercase tracking-wider">
                2. Total Units Sold
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#10B981]/10 text-[#34D399] border border-[#10B981]/30">
                [LIVE LEDGER]
              </span>
            </div>
            <div className="text-2xl lg:text-3xl font-extrabold text-white tracking-tight">
              {realizedUnitsSold.toLocaleString()} <span className="text-sm font-medium text-[#94A3B8]">Units</span>
            </div>
          </div>
          <div className="flex items-center gap-1.5 mt-3 text-xs text-[#94A3B8] pt-3 border-t border-[#222933]">
            <span>Across</span>
            <span className="text-white font-semibold">{products.length}</span>
            <span>catalog SKUs</span>
          </div>
        </div>

        {/* KPI 3: Inventory Potential Value */}
        <div
          className="soft-rise-card glass-card p-5 rounded-2xl border border-[#222933] relative overflow-hidden flex flex-col justify-between"
          style={{ animationDelay: `${2 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-[#94A3B8] uppercase tracking-wider">
                3. Inventory Valuation
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#10B981]/10 text-[#34D399] border border-[#10B981]/30">
                [ON-HAND]
              </span>
            </div>
            <div className="text-2xl lg:text-3xl font-extrabold text-white tracking-tight">
              {isViewerFinancialRedacted ? (
                <span className="text-xl font-bold text-slate-500 italic">🔒 Restricted (Viewer)</span>
              ) : (
                formatMoney(inventoryValueINR)
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5 mt-3 text-xs text-[#94A3B8] pt-3 border-t border-[#222933]">
            <span>Stock on hand:</span>
            <span className="text-white font-semibold">{totalStockUnits.toLocaleString()}</span>
            <span>units</span>
          </div>
        </div>

        {/* KPI 4: Replenishment Alert */}
        <div
          className="soft-rise-card glass-card p-5 rounded-2xl border border-[#222933] relative overflow-hidden flex flex-col justify-between"
          style={{ animationDelay: `${3 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-[#94A3B8] uppercase tracking-wider">
                4. Replenishment Alert
              </span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${reorderAlertsCount > 0
                  ? "bg-[#FBBF24]/10 text-[#FBBF24] border border-[#FBBF24]/30"
                  : "bg-[#10B981]/10 text-[#34D399] border border-[#10B981]/30"
                  }`}
              >
                {reorderAlertsCount > 0 ? "[ACTION NEEDED]" : "[OPTIMAL]"}
              </span>
            </div>
            <div className="text-2xl lg:text-3xl font-extrabold text-white tracking-tight">
              {reorderAlertsCount} <span className="text-sm font-medium text-[#94A3B8]">SKUs</span>
            </div>
          </div>
          <div className="flex items-center gap-2 mt-3 pt-3 border-t border-[#222933] text-xs">
            {reorderAlertsCount > 0 ? (
              <>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#FBBF24]/10 text-[#FBBF24] border border-[#FBBF24]/30">
                  Low Stock
                </span>
                <span className="text-[#94A3B8]">Stock at or below reorder level</span>
              </>
            ) : (
              <>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#10B981]/10 text-[#34D399] border border-[#10B981]/30">
                  Healthy
                </span>
                <span className="text-[#94A3B8]">All stock buffers optimal</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ----------------------------------------------------------------- */}
      {/* C. HISTORICAL SALES CHART — VERTICAL BAR CHART (FULL-WIDTH)       */}
      {/* Hero Graph: Starts automatically on load, observed for viewport    */}
      {/* ----------------------------------------------------------------- */}
      <div
        ref={chartRef}
        data-section="chart"
        className={`glass-card p-5 sm:p-6 rounded-2xl border border-[#222933] transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${revealedSections.chart ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
          }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-bold text-white">
                30-Day Sales & Velocity Trend
              </h2>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${chartMode === "actuals"
                  ? "bg-[#10B981]/10 text-[#34D399] border border-[#10B981]/30"
                  : "bg-[#059669]/15 text-[#34D399] border border-[#059669]/30"
                  }`}
              >
                {chartMode === "actuals" ? "Store Actuals" : "Rossmann Holdout Benchmark"}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#94A3B8] mt-0.5">
              {chartMode === "actuals"
                ? "Daily realized revenue from your verified sales ledger with 7-day moving average."
                : "External fixed-origin holdout benchmark (30-day window) for model evaluation."}
            </p>
          </div>

          {/* Controls: Mode Switch, Moving Avg, Legend */}
          <div className="flex items-center gap-3 flex-wrap text-xs">
            {/* Actuals vs Benchmark Segmented Control */}
            <div className="flex items-center p-0.5 bg-[#101418] rounded-xl border border-[#222933]">
              <button
                onClick={() => setChartMode("actuals")}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${chartMode === "actuals"
                  ? "bg-[#10B981] text-white shadow-xs"
                  : "text-[#94A3B8] hover:text-white"
                  }`}
              >
                Store Actuals
              </button>
              <button
                onClick={() => setChartMode("benchmark")}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${chartMode === "benchmark"
                  ? "bg-[#059669] text-white shadow-xs"
                  : "text-[#94A3B8] hover:text-white"
                  }`}
              >
                Benchmark Reference
              </button>
            </div>

            <label className="flex items-center gap-2 cursor-pointer font-medium text-[#94A3B8] hover:text-white select-none">
              <input
                type="checkbox"
                checked={showMovingAverage}
                onChange={(e) => setShowMovingAverage(e.target.checked)}
                className="w-4 h-4 rounded border-[#222933] bg-[#101418] text-[#10B981] focus:ring-[#10B981] cursor-pointer"
              />
              <span>7D Moving Avg</span>
            </label>

            <div className="flex items-center gap-3 text-xs text-[#94A3B8]">
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-gradient-to-r from-[#34D399] to-[#059669]" />
                Daily Sales
              </span>
              {showMovingAverage && (
                <span className="flex items-center gap-1.5 text-[#34D399] font-medium">
                  <span className="w-3 h-0.5 border-t-2 border-dashed border-[#34D399]" /> 7D Moving Avg
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Empty State when in Actuals mode and 0 sales */}
        {chartMode === "actuals" && sales.length === 0 ? (
          <div className="h-64 flex flex-col items-center justify-center p-6 text-center rounded-xl border border-[#222933]/60 bg-[#101418]/40">
            <div className="w-12 h-12 rounded-xl bg-[#10B981]/10 border border-[#10B981]/20 flex items-center justify-center mb-3 text-[#10B981]">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
              </svg>
            </div>
            <p className="text-sm font-bold text-white">No Sales Transactions Recorded Yet</p>
            <p className="text-xs text-[#94A3B8] mt-1 max-w-md">
              Start recording POS sales or import a CSV batch to automatically populate your 30-day revenue velocity curve.
            </p>
            <div className="flex items-center gap-3 mt-4">
              <button
                onClick={() => onNavigateToTab("sales")}
                className="px-3.5 py-1.5 rounded-xl text-xs font-bold text-white bg-[#10B981] hover:bg-[#059669] transition-all cursor-pointer shadow-sm"
              >
                Go to Sales Tab
              </button>
              <button
                onClick={() => setChartMode("benchmark")}
                className="px-3.5 py-1.5 rounded-xl text-xs font-medium text-[#34D399] bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/30 transition-all cursor-pointer"
              >
                Preview Benchmark Curve
              </button>
            </div>
          </div>
        ) : (
          /* Bar Chart Canvas */
          <div className="relative w-full pt-2">
            <div className="h-64 sm:h-72 w-full relative">
              <svg className="w-full h-full overflow-visible" viewBox="0 0 1000 240" preserveAspectRatio="none">
                {/* Horizontal Gridlines & Y-Axis Labels */}
                {yAxisTicks.map((tickVal) => {
                  const yPos = 210 - (tickVal / maxSales) * 190;
                  return (
                    <g key={tickVal}>
                      <line x1="60" y1={yPos} x2="990" y2={yPos} stroke="#222933" strokeWidth="1.2" />
                      <text x="50" y={yPos + 3.5} textAnchor="end" fontSize="10" fill="#64748B" fontFamily="sans-serif">
                        {isViewerFinancialRedacted ? "🔒" : formatMoney(tickVal, 0)}
                      </text>
                    </g>
                  );
                })}

                {/* Baseline zero line */}
                <line x1="60" y1="210" x2="990" y2="210" stroke="#222933" strokeWidth="1.5" />

                {/* Vertical Bars */}
                {displayedTrend.map((item, idx) => {
                  const totalBars = displayedTrend.length || 30;
                  const availableWidth = 930;
                  const slotWidth = availableWidth / totalBars;
                  const barWidth = Math.max(slotWidth * 0.58, 8);
                  const xCenter = 60 + idx * slotWidth + slotWidth / 2;
                  const barX = xCenter - barWidth / 2;

                  const isZero = item.salesINR === 0;
                  const barHeight = isZero ? 0 : Math.max((item.salesINR / maxSales) * 190, 4);
                  const barY = 210 - barHeight;

                  return (
                    <g
                      key={item.day}
                      className="cursor-pointer group"
                      onMouseEnter={() => setHoveredDay(item)}
                      onMouseLeave={() => setHoveredDay(null)}
                    >
                      <rect x={barX - 4} y="15" width={barWidth + 8} height="200" fill="transparent" />

                      {isZero ? (
                        <g>
                          <line x1={barX} y1="210" x2={barX + barWidth} y2="210" stroke="#64748B" strokeWidth="3" strokeLinecap="round" />
                          <circle cx={xCenter} cy="210" r="2" fill="#64748B" />
                        </g>
                      ) : (
                        <rect
                          x={barX}
                          y={barY}
                          width={barWidth}
                          height={barHeight}
                          rx="3.5"
                          ry="3.5"
                          fill="url(#verdantBarGradient)"
                          className="soft-rise-bar transition-opacity duration-150 group-hover:opacity-85"
                          style={{
                            animationDelay: `${idx * ANIMATION_TIMINGS.barStaggerMs}ms`,
                            transformOrigin: `${xCenter}px 210px`,
                          }}
                        />
                      )}
                    </g>
                  );
                })}

                {/* Optional 7-Day Moving Average Polyline */}
                {showMovingAverage && (
                  <polyline
                    fill="none"
                    stroke="#34D399"
                    strokeWidth="2.5"
                    strokeDasharray="4 3"
                    points={displayedTrend
                      .map((item, idx) => {
                        const slotWidth = 930 / displayedTrend.length;
                        const xCenter = 60 + idx * slotWidth + slotWidth / 2;
                        const yPos = 210 - (item.ma7dINR / maxSales) * 190;
                        return `${xCenter},${yPos}`;
                      })
                      .join(" ")}
                  />
                )}

                {/* Gradients */}
                <defs>
                  <linearGradient id="verdantBarGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#34D399" />
                    <stop offset="100%" stopColor="#059669" />
                  </linearGradient>
                </defs>
              </svg>
            </div>

            {/* X-Axis Date Labels */}
            <div className="flex justify-between pl-14 pr-2 text-[10px] sm:text-xs text-[#64748B] font-medium pt-2 border-t border-[#222933]">
              {displayedTrend
                .filter((_, idx) => idx % 6 === 0 || idx === displayedTrend.length - 1)
                .map((item) => (
                  <span key={item.day} className="text-center">
                    {item.date}
                  </span>
                ))}
            </div>

            {/* Interactive Hover Tooltip */}
            {hoveredDay && (
              <div className="absolute top-2 right-4 bg-[#101418]/95 border border-[#222933] shadow-2xl rounded-xl p-3 text-xs z-20 pointer-events-none transition-all backdrop-blur-md">
                <div className="flex items-center justify-between gap-4 mb-1">
                  <span className="font-bold text-white">{hoveredDay.date}</span>
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${hoveredDay.salesINR === 0
                      ? "bg-[#14181D] text-[#94A3B8]"
                      : "bg-[#10B981]/20 text-[#34D399]"
                      }`}
                  >
                    {hoveredDay.salesINR === 0 ? "No Sales" : "Sales Recorded"}
                  </span>
                </div>
                <div className="font-extrabold text-[#34D399] text-sm">
                  {isViewerFinancialRedacted ? "🔒 Restricted" : `Sales: ${formatMoney(hoveredDay.salesINR)}`}
                </div>
                <div className="text-[11px] text-[#94A3B8] mt-0.5">
                  7D Moving Avg:{" "}
                  <span className="font-medium text-white">
                    {isViewerFinancialRedacted ? "🔒" : formatMoney(hoveredDay.ma7dINR)}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ----------------------------------------------------------------- */}
      {/* D. TOP SELLING PRODUCTS BY REVENUE (BOUND TO LIVE TENANT SALES)   */}
      {/* Scroll-triggered reveal                                           */}
      {/* ----------------------------------------------------------------- */}
      <div
        ref={productsRef}
        data-section="products"
        className={`glass-card p-5 sm:p-6 rounded-2xl border border-[#222933] transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${revealedSections.products ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
          }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-white">
                Top Selling Products by Revenue
              </h2>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#10B981]/10 text-[#34D399] border border-[#10B981]/30">
                [LIVE CATALOG]
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#94A3B8] mt-0.5">
              Ranked by gross sales volume and physical unit turnover across your store.
            </p>
          </div>
          <span className="text-xs text-[#94A3B8] font-medium self-start sm:self-auto">
            {topProducts.length > 0 ? `Top ${topProducts.length} SKUs` : "0 SKUs Recorded"}
          </span>
        </div>

        {topProducts.length === 0 ? (
          <div className="p-8 rounded-xl border border-[#222933] bg-[#101418]/60 text-center">
            <div className="w-10 h-10 rounded-full bg-[#10B981]/10 border border-[#10B981]/30 flex items-center justify-center mx-auto mb-3 text-[#10B981]">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
              </svg>
            </div>
            <p className="text-sm font-semibold text-white">No Sales Recorded Yet</p>
            <p className="text-xs text-[#94A3B8] mt-1 max-w-md mx-auto">
              Your store does not have any sales transactions logged yet. Top-performing products ranked by gross revenue will appear here once orders are recorded.
            </p>
            {role !== "viewer" && (
              <button
                onClick={() => onNavigateToTab("sales")}
                className="mt-4 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[#10B981] text-white hover:bg-[#059669] transition-all cursor-pointer shadow-sm"
              >
                Go to Sales Tab
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {topProducts.map((p, idx) => {
              const isHighest = p.rank === 1;
              const barFillColor = isHighest
                ? "bg-gradient-to-r from-[#10B981] to-[#34D399]"
                : idx === 1
                  ? "bg-[#10B981]"
                  : idx === 2
                    ? "bg-[#059669]"
                    : idx === 3
                      ? "bg-[#047857]"
                      : "bg-[#64748B]";

              return (
                <div
                  key={p.name}
                  className="p-3 sm:p-4 rounded-xl border border-[#222933] bg-[#14181D]/60 hover:bg-[#14181D] hover:border-[#10B981]/40 hover:shadow-xs transition-all space-y-2"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4 text-xs sm:text-sm">
                    <div className="flex items-center gap-3">
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${isHighest
                          ? "bg-gradient-to-r from-[#10B981] to-[#059669] text-white shadow-md shadow-[#10B981]/20"
                          : "bg-[#14181D] text-[#94A3B8] border border-[#222933]"
                          }`}
                      >
                        {p.rank}
                      </span>
                      <span className="font-bold text-white truncate max-w-xs sm:max-w-md">
                        {p.name}
                      </span>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 pl-9 sm:pl-0">
                      <span className="text-xs text-[#94A3B8] font-medium">
                        {p.units.toLocaleString()} units
                      </span>
                      <span className="font-extrabold text-white">
                        {isViewerFinancialRedacted ? "🔒 Restricted" : formatMoney(p.revINR)}
                      </span>
                    </div>
                  </div>

                  <div className="w-full h-2 rounded-full bg-[#101418] overflow-hidden ml-0 sm:ml-9 sm:w-[calc(100%-2.25rem)]">
                    <div
                      className={`h-full rounded-full soft-rise-progress ${barFillColor}`}
                      style={
                        {
                          "--target-width": `${p.pct}%`,
                          animationDelay: `${idx * ANIMATION_TIMINGS.productBarStaggerMs}ms`,
                        } as React.CSSProperties
                      }
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ----------------------------------------------------------------- */}
      {/* E. INDUSTRY BENCHMARK REFERENCE SECTION (ROSSMANN HOLDOUT DATA)   */}
      {/* Scroll-triggered reveal                                           */}
      {/* ----------------------------------------------------------------- */}
      <div
        ref={cohortRef}
        data-section="cohort"
        className={`glass-card p-5 sm:p-6 rounded-2xl border border-[#222933] transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${revealedSections.cohort ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
          }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-bold text-white">
                Industry Benchmark Evaluation Reference
              </h2>
              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/30 uppercase tracking-wider">
                [BENCHMARK DATA — NOT LIVE STORE]
              </span>
            </div>
            <p className="text-xs text-[#94A3B8] mt-1 max-w-2xl leading-relaxed">
              External holdout evaluation cohort of 10 retail reference stores (Rossmann dataset) used to evaluate demand forecasting baselines. This reference data is strictly separated from your store transactions.
            </p>
          </div>

          <button
            onClick={() => setShowBenchmarkCohort(!showBenchmarkCohort)}
            className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[#14181D] hover:bg-[#222933] text-white border border-[#222933] hover:border-[#10B981]/50 transition-all cursor-pointer self-start sm:self-auto shrink-0"
          >
            {showBenchmarkCohort ? "Hide Benchmark Cohort" : "View Benchmark Cohort (10 Stores)"}
          </button>
        </div>

        {showBenchmarkCohort && (
          <div className="mt-4 pt-4 border-t border-[#222933] space-y-4">
            <div className="flex items-center justify-between text-xs text-[#94A3B8]">
              <span>Reference Store Cohort: 370 open-day holdout observations</span>
              <span className="text-[#34D399] font-semibold">Cohort Mean: {formatMoney(617490.5)}</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-[#94A3B8]">
                <thead className="bg-[#101418] uppercase text-[10px] text-[#94A3B8] font-bold border-b border-[#222933]">
                  <tr>
                    <th className="px-4 py-3">Store ID</th>
                    <th className="px-4 py-3">Format</th>
                    <th className="px-4 py-3">Assortment Tier</th>
                    <th className="px-4 py-3">Avg Daily Sales ({currency})</th>
                    <th className="px-4 py-3">Total Customers</th>
                    <th className="px-4 py-3">Days Evaluated</th>
                    <th className="px-4 py-3">Category</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222933]">
                  {cohortStores.map((s) => (
                    <tr key={s.storeId} className="hover:bg-[#14181D]/60 transition-colors">
                      <td className="px-4 py-3 font-mono font-bold text-[#34D399]">Store {s.storeId}</td>
                      <td className="px-4 py-3 font-semibold text-white">{s.format}</td>
                      <td className="px-4 py-3 text-[#94A3B8]">{s.assortment}</td>
                      <td className="px-4 py-3 font-bold text-white">{formatMoney(s.avgDailySalesINR)}</td>
                      <td className="px-4 py-3 text-[#94A3B8]">{s.totalCustomers.toLocaleString()}</td>
                      <td className="px-4 py-3 text-[#94A3B8]">{s.daysOpen} Open Days</td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#10B981]/10 text-[#34D399] border border-[#10B981]/30">
                          External Benchmark
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
