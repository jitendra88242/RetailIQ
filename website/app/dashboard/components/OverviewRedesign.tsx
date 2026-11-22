"use client";

import React, { useState } from "react";
import { ActiveCurrency, CURRENCY_SYMBOLS } from "@/lib/currency";
import { ANIMATION_TIMINGS } from "@/lib/animation-constants";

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

interface OverviewRedesignProps {
  displayName: string;
  selectedCohortStore: number;
  currency: ActiveCurrency;
  setCurrency: (c: ActiveCurrency) => void;
  formatMoney: (valINR: number, decimals?: number) => string;
  onExportSummary: () => void;
  historicalSalesTrend: HistoricalSalesItem[];
  cohortStores: StoreCohort[];
}

export default function OverviewRedesign({
  displayName,
  selectedCohortStore,
  currency,
  setCurrency,
  formatMoney,
  onExportSummary,
  historicalSalesTrend,
  cohortStores,
}: OverviewRedesignProps) {
  // Optional 7-day moving average overlay toggle (default clean for clarity)
  const [showMovingAverage, setShowMovingAverage] = useState(false);
  // Hovered bar state for interactive chart tooltip
  const [hoveredDay, setHoveredDay] = useState<HistoricalSalesItem | null>(null);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);

  // Top selling products (preserved exact audited values)
  const topProducts = [
    { rank: 1, name: "Ultra-Wide 4K Monitor", revINR: 13294456.75, units: 402, pct: 100 },
    { rank: 2, name: "Waterproof Trench Coat", revINR: 7277760, units: 473, pct: 55 },
    { rank: 3, name: "Active ANC Wireless Headphones", revINR: 5728528.5, units: 442, pct: 43 },
    { rank: 4, name: "Mechanical Keyboard (RGB)", revINR: 3961433.5, units: 394, pct: 30 },
    { rank: 5, name: "Classic Denim Jacket", revINR: 3919828.25, units: 408, pct: 29 },
  ];

  // Chart scaling calculations
  const maxSales = Math.max(...historicalSalesTrend.map((d) => d.salesINR), 1200000);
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
        className="soft-rise-card glass-card p-5 sm:p-6 rounded-2xl border border-[#1E294B] flex flex-col md:flex-row md:items-center justify-between gap-4"
        style={{ animationDelay: "0ms" }}
      >
        <div>
          <div className="flex items-center gap-2 flex-wrap mb-1.5">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#4F7CFF]/10 text-[#4F7CFF] border border-[#4F7CFF]/30 tracking-wide uppercase">
              Enterprise Suite
            </span>
            <span className="text-[#64748B]">•</span>
            <span className="text-xs font-medium text-[#94A3B8] font-mono">
              Store Cohort {selectedCohortStore}
            </span>
            <span className="text-[#64748B]">•</span>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold text-[#A78BFA] bg-[#8B5CF6]/10 border border-[#8B5CF6]/30">
              Welcome, {displayName}!
            </span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            Executive Command Center
          </h1>
          <p className="text-xs sm:text-sm text-[#94A3B8] mt-1 max-w-2xl leading-relaxed">
            Multi-store demand projections, inventory turnover velocity, and forecast validation metrics.
          </p>
        </div>

        {/* Quick Actions Strip */}
        <div className="flex items-center gap-3 self-start md:self-auto flex-wrap">
          <button
            onClick={onExportSummary}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#141D33] text-white hover:bg-[#1E294B] border border-[#1E294B] hover:border-[#4F7CFF]/50 transition-all shadow-sm active:scale-[0.98] cursor-pointer"
            title="Download executive KPI report as CSV"
          >
            <svg className="w-4 h-4 fill-none stroke-current stroke-2 text-[#94A3B8]" viewBox="0 0 24 24">
              <path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            <span>Export Summary (CSV)</span>
          </button>

          {/* INR/USD Segmented Control */}
          <div className="flex items-center gap-1 p-1 bg-[#0B1021] rounded-xl border border-[#1E294B]">
            {(["INR", "USD"] as ActiveCurrency[]).map((c) => (
              <button
                key={c}
                onClick={() => setCurrency(c)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  currency === c
                    ? "bg-[#4F7CFF] text-white shadow-sm"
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
      {/* B. KPI CARDS (4 EQUAL HEIGHT CARDS)                               */}
      {/* ----------------------------------------------------------------- */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        {/* KPI 1: Total Evaluated Revenue */}
        <div
          className="soft-rise-card glass-card p-5 rounded-2xl border border-[#1E294B] relative overflow-hidden flex flex-col justify-between"
          style={{ animationDelay: `${0 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-[#94A3B8] uppercase tracking-wider">
                1. Total Evaluated Revenue
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#4F7CFF]/10 text-[#4F7CFF] border border-[#4F7CFF]/30">
                [DEMO]
              </span>
            </div>
            <div className="text-2xl lg:text-3xl font-extrabold text-white tracking-tight">
              {formatMoney(64026058.4)}
            </div>
          </div>
          <div className="flex items-center gap-1.5 mt-3 text-xs text-[#5EEAD4] font-semibold pt-3 border-t border-[#1E294B]">
            <span className="inline-flex items-center gap-0.5">
              <span>▲</span> +7.6%
            </span>
            <span className="text-[#64748B] font-normal">vs prior period</span>
          </div>
        </div>

        {/* KPI 2: Total Units Sold */}
        <div
          className="soft-rise-card glass-card p-5 rounded-2xl border border-[#1E294B] relative overflow-hidden flex flex-col justify-between"
          style={{ animationDelay: `${1 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-[#94A3B8] uppercase tracking-wider">
                2. Total Units Sold
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#4F7CFF]/10 text-[#4F7CFF] border border-[#4F7CFF]/30">
                [DEMO]
              </span>
            </div>
            <div className="text-2xl lg:text-3xl font-extrabold text-white tracking-tight">
              10,486 <span className="text-sm font-medium text-[#94A3B8]">Units</span>
            </div>
          </div>
          <div className="flex items-center gap-1.5 mt-3 text-xs text-[#5EEAD4] font-semibold pt-3 border-t border-[#1E294B]">
            <span className="inline-flex items-center gap-0.5">
              <span>▲</span> +6.9%
            </span>
            <span className="text-[#64748B] font-normal">vs prior period</span>
          </div>
        </div>

        {/* KPI 3: Expected Demand (14D) */}
        <div
          className="soft-rise-card glass-card p-5 rounded-2xl border border-[#1E294B] relative overflow-hidden flex flex-col justify-between"
          style={{ animationDelay: `${2 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-[#94A3B8] uppercase tracking-wider">
                3. Expected Demand (14D)
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#5EEAD4]/10 text-[#5EEAD4] border border-[#5EEAD4]/30">
                [PROJECTED]
              </span>
            </div>
            <div className="text-2xl lg:text-3xl font-extrabold text-white tracking-tight">
              1,800 <span className="text-sm font-medium text-[#94A3B8]">Units</span>
            </div>
          </div>
          <div className="text-xs text-[#94A3B8] mt-3 pt-3 border-t border-[#1E294B]">
            Est. Revenue: <span className="text-white font-semibold">{formatMoney(11145784.75)}</span>
          </div>
        </div>

        {/* KPI 4: Replenishment Alert */}
        <div
          className="soft-rise-card glass-card p-5 rounded-2xl border border-[#1E294B] relative overflow-hidden flex flex-col justify-between"
          style={{ animationDelay: `${3 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-[#94A3B8] uppercase tracking-wider">
                4. Replenishment Alert
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#FBBF24]/10 text-[#FBBF24] border border-[#FBBF24]/30">
                [INVENTORY]
              </span>
            </div>
            <div className="text-2xl lg:text-3xl font-extrabold text-white tracking-tight">
              0 <span className="text-sm font-medium text-[#94A3B8]">SKUs</span>
            </div>
          </div>
          <div className="flex items-center gap-2 mt-3 pt-3 border-t border-[#1E294B] text-xs">
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#5EEAD4]/10 text-[#5EEAD4] border border-[#5EEAD4]/30">
              Healthy
            </span>
            <span className="text-[#94A3B8]">All buffers optimal</span>
          </div>
        </div>
      </div>

      {/* ----------------------------------------------------------------- */}
      {/* C. HISTORICAL SALES CHART — VERTICAL BAR CHART (FULL-WIDTH)       */}
      {/* ----------------------------------------------------------------- */}
      <div
        className="soft-rise-card glass-card p-5 sm:p-6 rounded-2xl border border-[#1E294B]"
        style={{ animationDelay: `${4 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-white">
                Historical Sales & Velocity Trend
              </h2>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#141D33] text-[#94A3B8] border border-[#1E294B]">
                30 Days Actuals
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#94A3B8] mt-0.5">
              Daily net revenue represented as clean daily bars with optional 7-day moving average.
            </p>
          </div>

          {/* Controls: Legend & Moving Average Toggle */}
          <div className="flex items-center gap-4 flex-wrap text-xs">
            <label className="flex items-center gap-2 cursor-pointer font-medium text-[#94A3B8] hover:text-white select-none">
              <input
                type="checkbox"
                checked={showMovingAverage}
                onChange={(e) => setShowMovingAverage(e.target.checked)}
                className="w-4 h-4 rounded border-[#1E294B] bg-[#0B1021] text-[#4F7CFF] focus:ring-[#4F7CFF] cursor-pointer"
              />
              <span>Show 7D Moving Avg</span>
            </label>

            <div className="flex items-center gap-3 text-xs text-[#94A3B8]">
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-gradient-to-r from-[#4F7CFF] to-[#8B5CF6]" /> Daily Sales
              </span>
              {showMovingAverage && (
                <span className="flex items-center gap-1.5 text-[#5EEAD4] font-medium">
                  <span className="w-3 h-0.5 border-t-2 border-dashed border-[#5EEAD4]" /> 7D Moving Avg
                </span>
              )}
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-1 bg-[#64748B] rounded-full" /> Sunday Closed
              </span>
            </div>
          </div>
        </div>

        {/* Bar Chart Canvas */}
        <div className="relative w-full pt-2">
          {/* Chart SVG */}
          <div className="h-64 sm:h-72 w-full relative">
            <svg
              className="w-full h-full overflow-visible"
              viewBox="0 0 1000 240"
              preserveAspectRatio="none"
            >
              {/* Horizontal Gridlines & Y-Axis Labels */}
              {yAxisTicks.map((tickVal) => {
                const yPos = 210 - (tickVal / maxSales) * 190;
                return (
                  <g key={tickVal}>
                    <line
                      x1="60"
                      y1={yPos}
                      x2="990"
                      y2={yPos}
                      stroke="#1E294B"
                      strokeWidth="1.2"
                    />
                    <text
                      x="50"
                      y={yPos + 3.5}
                      textAnchor="end"
                      fontSize="10"
                      fill="#64748B"
                      fontFamily="sans-serif"
                    >
                      {formatMoney(tickVal, 0)}
                    </text>
                  </g>
                );
              })}

              {/* Baseline zero line */}
              <line x1="60" y1="210" x2="990" y2="210" stroke="#1E294B" strokeWidth="1.5" />

              {/* Vertical Bars (One per day across 30 days) */}
              {historicalSalesTrend.map((item, idx) => {
                const totalBars = historicalSalesTrend.length; // 30
                const availableWidth = 930;
                const slotWidth = availableWidth / totalBars;
                const barWidth = Math.max(slotWidth * 0.58, 8);
                const xCenter = 60 + idx * slotWidth + slotWidth / 2;
                const barX = xCenter - barWidth / 2;

                const isClosed = item.salesINR === 0;
                const barHeight = isClosed ? 0 : Math.max((item.salesINR / maxSales) * 190, 4);
                const barY = 210 - barHeight;

                return (
                  <g
                    key={item.day}
                    className="cursor-pointer group"
                    onMouseEnter={(e) => {
                      const rect = (e.currentTarget as SVGElement).getBoundingClientRect();
                      setHoveredDay(item);
                      setHoverPos({ x: rect.left + rect.width / 2, y: rect.top });
                    }}
                    onMouseLeave={() => setHoveredDay(null)}
                  >
                    {/* Hover hotspot container */}
                    <rect
                      x={barX - 4}
                      y="15"
                      width={barWidth + 8}
                      height="200"
                      fill="transparent"
                    />

                    {isClosed ? (
                      /* Sunday Closure Indicator: Clean subtle baseline marker instead of V-shaped drop */
                      <g>
                        <line
                          x1={barX}
                          y1="210"
                          x2={barX + barWidth}
                          y2="210"
                          stroke="#64748B"
                          strokeWidth="3"
                          strokeLinecap="round"
                        />
                        <circle cx={xCenter} cy="210" r="2" fill="#64748B" />
                      </g>
                    ) : (
                      /* Open Day Sales Bar: Slim, rounded bar with Soft Rise animation */
                      <rect
                        x={barX}
                        y={barY}
                        width={barWidth}
                        height={barHeight}
                        rx="3.5"
                        ry="3.5"
                        fill="url(#indigoBarGradient)"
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
                  stroke="#5EEAD4"
                  strokeWidth="2.5"
                  strokeDasharray="4 3"
                  points={historicalSalesTrend
                    .map((item, idx) => {
                      const slotWidth = 930 / historicalSalesTrend.length;
                      const xCenter = 60 + idx * slotWidth + slotWidth / 2;
                      const yPos = 210 - (item.ma7dINR / maxSales) * 190;
                      return `${xCenter},${yPos}`;
                    })
                    .join(" ")}
                />
              )}

              {/* Gradients */}
              <defs>
                <linearGradient id="indigoBarGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#4F7CFF" />
                  <stop offset="100%" stopColor="#8B5CF6" />
                </linearGradient>
              </defs>
            </svg>
          </div>

          {/* X-Axis Date Labels */}
          <div className="flex justify-between pl-14 pr-2 text-[10px] sm:text-xs text-[#64748B] font-medium pt-2 border-t border-[#1E294B]">
            {historicalSalesTrend
              .filter((_, idx) => idx % 6 === 0 || idx === historicalSalesTrend.length - 1)
              .map((item) => (
                <span key={item.day} className="text-center">
                  {item.date}
                </span>
              ))}
          </div>

          {/* Interactive Hover Tooltip */}
          {hoveredDay && (
            <div className="absolute top-2 right-4 bg-[#0B1021]/95 border border-[#1E294B] shadow-2xl rounded-xl p-3 text-xs z-20 pointer-events-none transition-all backdrop-blur-md">
              <div className="flex items-center justify-between gap-4 mb-1">
                <span className="font-bold text-white">{hoveredDay.date}</span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                    hoveredDay.salesINR === 0
                      ? "bg-[#141D33] text-[#94A3B8]"
                      : "bg-[#4F7CFF]/20 text-[#4F7CFF]"
                  }`}
                >
                  {hoveredDay.salesINR === 0 ? "Closed (Sunday)" : "Open Day"}
                </span>
              </div>
              <div className="font-extrabold text-[#5EEAD4] text-sm">
                Sales: {formatMoney(hoveredDay.salesINR)}
              </div>
              <div className="text-[11px] text-[#94A3B8] mt-0.5">
                7D Moving Avg: <span className="font-medium text-white">{formatMoney(hoveredDay.ma7dINR)}</span>
              </div>
            </div>
          )}
        </div>

        {/* Explanatory Footnote for Closed Days */}
        <div className="flex flex-col sm:flex-row items-center justify-between text-xs text-[#64748B] mt-4 pt-3 border-t border-[#1E294B] gap-2">
          <div className="flex items-center gap-1.5 text-[11px]">
            <span className="inline-block w-2 h-2 rounded-full bg-[#64748B]" />
            <span>Stores closed on Sundays; subtle baseline markers indicate scheduled non-trading days.</span>
          </div>
          <span className="text-[11px] text-[#64748B]">
            Evaluated on historical 30-day continuous window.
          </span>
        </div>
      </div>

      {/* ----------------------------------------------------------------- */}
      {/* D. TOP SELLING PRODUCTS — POSITIONED FULL-WIDTH BELOW THE CHART   */}
      {/* ----------------------------------------------------------------- */}
      <div
        className="soft-rise-card glass-card p-5 sm:p-6 rounded-2xl border border-[#1E294B]"
        style={{ animationDelay: `${5 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-white">
                Top Selling Products by Revenue
              </h2>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#4F7CFF]/10 text-[#4F7CFF] border border-[#4F7CFF]/30">
                Catalog Scope
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#94A3B8] mt-0.5">
              Ranked by gross sales volume and physical unit turnover across the catalog.
            </p>
          </div>
          <span className="text-xs text-[#94A3B8] font-medium self-start sm:self-auto">
            Top 5 SKUs
          </span>
        </div>

        {/* Ranked Products List (Full Width Rows) */}
        <div className="space-y-3">
          {topProducts.map((p, idx) => {
            const isHighest = p.rank === 1;
            // Primary gradient for highest rank, smooth accents for remaining rows
            const barFillColor = isHighest
              ? "bg-gradient-to-r from-[#4F7CFF] to-[#8B5CF6]"
              : idx === 1
              ? "bg-[#4F7CFF]"
              : idx === 2
              ? "bg-[#6366F1]"
              : idx === 3
              ? "bg-[#818CF8]"
              : "bg-[#94A3B8]";

            return (
              <div
                key={p.name}
                className="p-3 sm:p-4 rounded-xl border border-[#1E294B] bg-[#0B1021]/60 hover:bg-[#141D33]/60 hover:border-[#4F7CFF]/40 hover:shadow-xs transition-all space-y-2"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4 text-xs sm:text-sm">
                  <div className="flex items-center gap-3">
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                        isHighest
                          ? "bg-gradient-to-r from-[#4F7CFF] to-[#8B5CF6] text-white shadow-md shadow-[#4F7CFF]/20"
                          : "bg-[#141D33] text-[#94A3B8] border border-[#1E294B]"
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
                      {formatMoney(p.revINR)}
                    </span>
                  </div>
                </div>

                {/* Horizontal Progress Bar with Soft Rise animation */}
                <div className="w-full h-2 rounded-full bg-[#141D33] overflow-hidden ml-0 sm:ml-9 sm:w-[calc(100%-2.25rem)]">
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
      </div>

      {/* ----------------------------------------------------------------- */}
      {/* E. AUTHENTICATED ROSSMANN STORE PERFORMANCE TABLE (CLEAN COHORT)  */}
      {/* ----------------------------------------------------------------- */}
      <div
        className="soft-rise-card glass-card p-5 sm:p-6 rounded-2xl border border-[#1E294B]"
        style={{ animationDelay: `${6 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-white">
                Authenticated Rossmann Store Performance
              </h2>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#5EEAD4]/10 text-[#5EEAD4] border border-[#5EEAD4]/30">
                Evaluation Cohort
              </span>
            </div>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Evaluated cohort of 10 stores (370 open-day observations) under strict fixed-origin holdout benchmark.
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <div className="px-3 py-1.5 rounded-lg bg-[#0B1021] border border-[#1E294B]">
              <span className="text-[#94A3B8]">Cohort Daily Mean: </span>
              <strong className="text-[#5EEAD4] font-bold">{formatMoney(617490.5)}</strong>
            </div>
          </div>
        </div>

        {/* Cohort Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-[#94A3B8]">
            <thead className="bg-[#0B1021] uppercase text-[10px] text-[#94A3B8] font-bold border-b border-[#1E294B]">
              <tr>
                <th className="px-4 py-3">Store ID</th>
                <th className="px-4 py-3">Store Format</th>
                <th className="px-4 py-3">Assortment Tier</th>
                <th className="px-4 py-3">Avg Daily Sales ({currency})</th>
                <th className="px-4 py-3">Total Customers</th>
                <th className="px-4 py-3">Days Evaluated</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E294B]">
              {cohortStores.map((s) => (
                <tr key={s.storeId} className="hover:bg-[#141D33]/40 transition-colors">
                  <td className="px-4 py-3 font-mono font-bold text-[#4F7CFF]">Store {s.storeId}</td>
                  <td className="px-4 py-3 font-semibold text-white">{s.format}</td>
                  <td className="px-4 py-3 text-[#94A3B8]">{s.assortment}</td>
                  <td className="px-4 py-3 font-bold text-white">{formatMoney(s.avgDailySalesINR)}</td>
                  <td className="px-4 py-3 text-[#94A3B8]">{s.totalCustomers.toLocaleString()}</td>
                  <td className="px-4 py-3 text-[#94A3B8]">{s.daysOpen} Open Days</td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#5EEAD4]/10 text-[#5EEAD4] border border-[#5EEAD4]/30">
                      Validated
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}