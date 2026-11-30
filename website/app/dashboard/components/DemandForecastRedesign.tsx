"use client";

import React, { useState } from "react";
import { ActiveCurrency, CURRENCY_SYMBOLS } from "@/lib/currency";
import { ANIMATION_TIMINGS } from "@/lib/animation-constants";
import { StoreCohort } from "./OverviewRedesign";

export type ForecastHorizon = 7 | 14 | 28 | 42;
export type HistoryWindow = 14 | 28 | 42;

interface DemandForecastRedesignProps {
  selectedStore: number;
  onSelectStore: (storeId: number) => void;
  forecastHorizon: ForecastHorizon;
  onChangeHorizon: (h: ForecastHorizon) => void;
  historyWindow: HistoryWindow;
  onChangeHistoryWindow: (hw: HistoryWindow) => void;
  showValidationActuals: boolean;
  onToggleValidationActuals: (show: boolean) => void;
  onExportForecast: () => void;
  forecastMetrics: {
    totalProjectedINR: number;
    dailyAvgINR: number;
    openDays: number;
    wapePct: number;
  };
  storeSeriesData: {
    history: any[];
    forecast: any[];
  };
  activeStoreObj: StoreCohort;
  cohortStores: StoreCohort[];
  currency: ActiveCurrency;
  setCurrency: (c: ActiveCurrency) => void;
  formatMoney: (valINR: number, decimals?: number) => string;
}

export default function DemandForecastRedesign({
  selectedStore,
  onSelectStore,
  forecastHorizon,
  onChangeHorizon,
  historyWindow,
  onChangeHistoryWindow,
  showValidationActuals,
  onToggleValidationActuals,
  onExportForecast,
  forecastMetrics,
  storeSeriesData,
  activeStoreObj,
  cohortStores,
  currency,
  setCurrency,
  formatMoney,
}: DemandForecastRedesignProps) {
  // Methodology dialog / popover state
  const [showMethodology, setShowMethodology] = useState(false);
  // Hovered data point for interactive chart tooltip
  const [hoveredPoint, setHoveredPoint] = useState<any | null>(null);

  const histPoints = storeSeriesData.history || [];
  const forecastPoints = storeSeriesData.forecast || [];
  const totalPoints = histPoints.length + forecastPoints.length;

  // Compute Y-axis max scale
  let maxY = 100000;
  histPoints.forEach((p: any) => {
    if (p.actualSalesINR > maxY) maxY = p.actualSalesINR;
  });
  forecastPoints.forEach((p: any) => {
    if (p.predictedSalesINR > maxY) maxY = p.predictedSalesINR;
    if (p.actualSalesINR > maxY) maxY = p.actualSalesINR;
  });
  maxY = Math.ceil((maxY * 1.15) / 100000) * 100000;

  const yAxisTicks = [maxY, Math.round(maxY * 0.66), Math.round(maxY * 0.33), 0];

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
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#10B981]/10 text-[#10B981] border border-[#10B981]/30 tracking-wide uppercase">
              Time-Series ML
            </span>
            <span className="text-[#64748B]">•</span>
            <span className="text-xs font-medium text-[#94A3B8] font-mono">
              Rossmann Benchmark Store {selectedStore}
            </span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            Demand Forecast
          </h1>
          <p className="text-xs sm:text-sm text-[#94A3B8] mt-1 max-w-2xl leading-relaxed">
            Explore predicted daily sales for stores in the public Rossmann dataset and compare forecasts with historical performance.
          </p>
        </div>

        {/* Quick Actions & Methodology Strip */}
        <div className="flex items-center gap-2.5 self-start md:self-auto flex-wrap">
          {/* Methodology Info Button */}
          <button
            onClick={() => setShowMethodology(!showMethodology)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-[#14181D] text-white hover:bg-[#222933] border border-[#222933] hover:border-[#10B981]/50 transition-all shadow-sm cursor-pointer"
            title="Inspect validation methodology"
          >
            <svg className="w-4 h-4 text-[#10B981] fill-none stroke-current stroke-2" viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 16v-4m0-4h.01" />
            </svg>
            <span>Methodology</span>
          </button>

          {/* Export Forecast CSV */}
          <button
            onClick={onExportForecast}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-[#10B981] to-[#059669] text-white hover:opacity-90 shadow-lg shadow-[#10B981]/20 transition-all active:scale-[0.98] cursor-pointer"
            title="Download active store forecast series as CSV"
          >
            <svg className="w-4 h-4 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
              <path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            <span>Export Forecast (CSV)</span>
          </button>

          {/* INR/USD Segmented Control */}
          <div className="flex items-center gap-1 p-1 bg-[#101418] rounded-xl border border-[#222933]">
            {(["INR", "USD"] as ActiveCurrency[]).map((c) => (
              <button
                key={c}
                onClick={() => setCurrency(c)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  currency === c
                    ? "bg-[#10B981] text-white shadow-sm"
                    : "text-[#94A3B8] hover:text-white"
                }`}
              >
                {c} ({CURRENCY_SYMBOLS[c]})
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Expandable Methodology Explainer Panel */}
      {showMethodology && (
        <div className="glass-card p-5 rounded-2xl border border-[#10B981]/40 shadow-xl space-y-3 soft-rise-fade">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#10B981]" />
              <h3 className="text-sm font-bold text-white">
                Validation Protocol & ML Architecture Specification
              </h3>
            </div>
            <button
              onClick={() => setShowMethodology(false)}
              className="text-xs text-[#94A3B8] hover:text-white p-1 font-semibold cursor-pointer"
            >
              Close ✕
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-[#94A3B8] leading-relaxed pt-2 border-t border-[#222933]">
            <div>
              <strong className="text-white block mb-1">Public Rossmann Benchmark:</strong>
              Data is sourced from the canonical Rossmann Store Sales benchmark (sample of 1,115 German drugstores). Store IDs, store formats, and assortments reflect public dataset characteristics.
            </div>
            <div>
              <strong className="text-white block mb-1">Fixed-Origin Holdout:</strong>
              Evaluation strictly preserves historical integrity with a fixed forecast origin at <code className="text-[#34D399] bg-[#101418] border border-[#222933] px-1 py-0.5 rounded font-mono">2015-06-19</code>. No future target leakage is permitted during multi-step recursive projection.
            </div>
            <div>
              <strong className="text-white block mb-1">WAPE Error Metric:</strong>
              WAPE = (Σ |actual - predicted| / Σ actual) × 100%. Note: WAPE measures forecast error, not accuracy. Lower percentage values represent superior forecasting fidelity.
            </div>
          </div>
        </div>
      )}

      {/* ----------------------------------------------------------------- */}
      {/* B. ROSSMANN STORE SELECTOR & DATASET DISCLOSURE                   */}
      {/* ----------------------------------------------------------------- */}
      <div
        className="soft-rise-card glass-card p-5 rounded-2xl border border-[#222933] space-y-4"
        style={{ animationDelay: `${1 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
      >
        {/* Dataset Disclosure Banner */}
        <div className="flex items-start sm:items-center gap-3 p-3.5 rounded-xl bg-[#10B981]/10 border border-[#10B981]/20 text-xs text-[#E8ECF6]">
          <span className="text-base shrink-0">ℹ️</span>
          <p className="leading-relaxed">
            <strong className="text-white">Public Rossmann dataset</strong> — a representative sample of German drugstores used for rigorous machine learning evaluation. These benchmark locations are independent of your internal business stores.
          </p>
        </div>

        {/* Store Selection & Characteristics Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          {/* Store Dropdown */}
          <div className="lg:col-span-5 space-y-1.5">
            <label className="block text-xs font-bold uppercase tracking-wider text-[#94A3B8]">
              Select Rossmann Store
            </label>
            <select
              value={selectedStore}
              onChange={(e) => onSelectStore(Number(e.target.value))}
              aria-label="Select Rossmann Store"
              className="w-full bg-[#101418] border border-[#222933] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white focus:outline-none focus:border-[#10B981] font-semibold cursor-pointer"
            >
              {cohortStores.map((s) => (
                <option key={s.storeId} value={s.storeId} className="bg-[#101418] text-white">
                  Store {s.storeId} — {s.format} ({s.assortment})
                </option>
              ))}
            </select>
          </div>

          {/* Active Store Characteristics Badges */}
          <div className="lg:col-span-7 flex flex-wrap items-center gap-2.5 pt-1 lg:pt-5">
            <div className="px-3 py-1.5 rounded-xl bg-[#101418] border border-[#222933] text-xs">
              <span className="text-[#94A3B8]">Store Format: </span>
              <strong className="text-white">{activeStoreObj.format}</strong>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-[#101418] border border-[#222933] text-xs">
              <span className="text-[#94A3B8]">Assortment Tier: </span>
              <strong className="text-white">{activeStoreObj.assortment}</strong>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-[#101418] border border-[#222933] text-xs">
              <span className="text-[#94A3B8]">Cohort Daily Mean: </span>
              <strong className="text-[#34D399]">{formatMoney(activeStoreObj.avgDailySalesINR)}</strong>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-[#101418] border border-[#222933] text-xs">
              <span className="text-[#94A3B8]">Days Evaluated: </span>
              <strong className="text-[#34D399]">{activeStoreObj.daysOpen} Open Days</strong>
            </div>
          </div>
        </div>
      </div>

      {/* ----------------------------------------------------------------- */}
      {/* C. FORECAST CONTROLS (HORIZONTAL SEGMENTED CONTROLS)              */}
      {/* ----------------------------------------------------------------- */}
      <div
        className="soft-rise-card glass-card p-4 sm:p-5 rounded-2xl border border-[#222933] flex flex-col md:flex-row md:items-center justify-between gap-4"
        style={{ animationDelay: `${2 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
      >
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          {/* Horizon Segmented Control */}
          <div className="space-y-1">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-[#94A3B8]">
              Forecast Horizon
            </span>
            <div className="flex items-center gap-1 p-1 bg-[#101418] rounded-xl border border-[#222933]">
              {([7, 14, 28, 42] as ForecastHorizon[]).map((h) => (
                <button
                  key={h}
                  onClick={() => onChangeHorizon(h)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    forecastHorizon === h
                      ? "bg-[#10B981] text-white shadow-sm"
                      : "text-[#94A3B8] hover:text-white"
                  }`}
                >
                  {h} Days
                </button>
              ))}
            </div>
          </div>

          {/* Historical Lookback Segmented Control */}
          <div className="space-y-1">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-[#94A3B8]">
              Historical Lookback
            </span>
            <div className="flex items-center gap-1 p-1 bg-[#101418] rounded-xl border border-[#222933]">
              {([14, 28, 42] as HistoryWindow[]).map((hw) => (
                <button
                  key={hw}
                  onClick={() => onChangeHistoryWindow(hw)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    historyWindow === hw
                      ? "bg-[#10B981] text-white shadow-sm"
                      : "text-[#94A3B8] hover:text-white"
                  }`}
                >
                  {hw} Days
                </button>
              ))}
            </div>
          </div>

          {/* Toggle Holdout Ground Truth */}
          <div className="self-end pb-1.5">
            <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-[#94A3B8] hover:text-white select-none">
              <input
                type="checkbox"
                checked={showValidationActuals}
                onChange={(e) => onToggleValidationActuals(e.target.checked)}
                className="w-4 h-4 rounded border-[#222933] bg-[#101418] text-[#10B981] focus:ring-[#10B981] cursor-pointer"
              />
              <span>Compare Holdout Ground Truth</span>
            </label>
          </div>
        </div>

        <div className="text-xs text-[#94A3B8] text-right hidden lg:block">
          Origin: <code className="bg-[#101418] text-[#34D399] font-mono px-1.5 py-0.5 rounded border border-[#222933]">2015-06-19</code>
        </div>
      </div>

      {/* ----------------------------------------------------------------- */}
      {/* D. FORECAST KPI CARDS (4 EQUAL HEIGHT CARDS)                      */}
      {/* ----------------------------------------------------------------- */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        {/* KPI 1: Horizon Projected Sales */}
        <div
          className="soft-rise-card glass-card p-5 rounded-2xl border border-[#222933] flex flex-col justify-between"
          style={{ animationDelay: `${3 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
        >
          <div>
            <span className="text-[11px] font-bold text-[#94A3B8] uppercase tracking-wider block mb-2">
              Horizon Projected Sales
            </span>
            <div className="text-2xl font-extrabold text-white tracking-tight">
              {formatMoney(forecastMetrics.totalProjectedINR)}
            </div>
          </div>
          <div className="text-xs text-[#34D399] font-semibold mt-3 pt-3 border-t border-[#222933]">
            Over {forecastHorizon} calendar days ({forecastMetrics.openDays} open)
          </div>
        </div>

        {/* KPI 2: Predicted Daily Mean */}
        <div
          className="soft-rise-card glass-card p-5 rounded-2xl border border-[#222933] flex flex-col justify-between"
          style={{ animationDelay: `${4 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-[#94A3B8] uppercase tracking-wider">
                Predicted Daily Mean
              </span>
              <span
                className="text-[11px] text-[#64748B] cursor-help"
                title="Average sales volume projected across open trading days within the selected horizon."
              >
                ⓘ
              </span>
            </div>
            <div className="text-2xl font-extrabold text-[#34D399] tracking-tight">
              {formatMoney(forecastMetrics.dailyAvgINR)} <span className="text-sm font-normal text-[#94A3B8]">/ day</span>
            </div>
          </div>
          <div className="text-xs text-[#94A3B8] mt-3 pt-3 border-t border-[#222933]">
            Open trading days only
          </div>
        </div>

        {/* KPI 3: Recursive Model WAPE (Error Metric) */}
        <div
          className="soft-rise-card glass-card p-5 rounded-2xl border border-[#222933] flex flex-col justify-between"
          style={{ animationDelay: `${5 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-[#94A3B8] uppercase tracking-wider">
                Recursive Model WAPE
              </span>
              <span
                className="text-[11px] text-[#64748B] cursor-help"
                title="Weighted Absolute Percentage Error (WAPE = Σ|actual - forecast| / Σactual). Note: This is an error metric, NOT accuracy. Lower is better."
              >
                ⓘ
              </span>
            </div>
            <div className="text-2xl font-extrabold text-[#A78BFA] tracking-tight">
              {forecastMetrics.wapePct}%
            </div>
          </div>
          <div className="text-xs text-[#94A3B8] mt-3 pt-3 border-t border-[#222933]">
            Store {selectedStore} holdout error metric
          </div>
        </div>

        {/* KPI 4: Validation Protocol */}
        <div
          className="soft-rise-card glass-card p-5 rounded-2xl border border-[#222933] flex flex-col justify-between"
          style={{ animationDelay: `${6 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
        >
          <div>
            <span className="text-[11px] font-bold text-[#94A3B8] uppercase tracking-wider block mb-2">
              Validation Protocol
            </span>
            <div className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#34D399] animate-pulse" />
              Fixed-Origin Autonomous
            </div>
          </div>
          <div className="text-xs text-[#34D399] font-semibold mt-3 pt-3 border-t border-[#222933]">
            0.00% Future Target Leakage
          </div>
        </div>
      </div>

      {/* ----------------------------------------------------------------- */}
      {/* E. FORECAST CHART — HIGH QUALITY REDESIGNED VISUALIZATION         */}
      {/* ----------------------------------------------------------------- */}
      <div
        className="soft-rise-card glass-card p-5 sm:p-6 rounded-2xl border border-[#222933]"
        style={{ animationDelay: `${7 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-white">
                Time-Series Demand Forecast (Store {selectedStore} • {activeStoreObj.format})
              </h2>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#10B981]/10 text-[#10B981] border border-[#10B981]/30">
                HistGradientBoosting Recursive
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#94A3B8] mt-0.5">
              Historical actuals (solid indigo) transitioning at Origin (T = Jun 19) to recursive multi-step predictions (violet bars).
            </p>
          </div>

          {/* Compact Legend */}
          <div className="flex items-center gap-3 text-xs flex-wrap">
            <span className="flex items-center gap-1.5 text-white font-semibold">
              <span className="w-3 h-3 bg-[#10B981] rounded-xs" /> Historical Actual
            </span>
            <span className="flex items-center gap-1.5 text-[#A78BFA] font-semibold">
              <span className="w-3 h-3 bg-[#059669]/40 border border-[#059669] rounded-xs" /> Recursive Forecast
            </span>
            {showValidationActuals && (
              <span className="flex items-center gap-1.5 text-[#34D399] font-medium">
                <span className="w-3.5 h-0.5 border-t-2 border-dotted border-[#34D399]" /> Holdout Actual
              </span>
            )}
            <span className="flex items-center gap-1 text-[#FBBF24] font-medium">
              <span className="w-2 h-2 rounded-full bg-[#FBBF24]" /> Promo
            </span>
            <span className="flex items-center gap-1 text-[#64748B]">
              <span className="w-2 h-2 rounded-full bg-[#64748B]" /> Closed
            </span>
          </div>
        </div>

        {/* Chart Canvas */}
        {totalPoints === 0 ? (
          <div className="h-64 flex items-center justify-center text-xs text-[#94A3B8]">
            No forecast series data available for the selected store.
          </div>
        ) : (
          <div className="relative w-full pt-2">
            <div className="h-72 sm:h-80 w-full relative">
              <svg
                className="w-full h-full overflow-visible"
                viewBox="0 0 1000 260"
                preserveAspectRatio="none"
              >
                {/* Horizontal Gridlines & Y-Axis Labels */}
                {yAxisTicks.map((val) => {
                  const yPos = 225 - (val / maxY) * 200;
                  return (
                    <g key={val}>
                      <line
                        x1="65"
                        y1={yPos}
                        x2="990"
                        y2={yPos}
                        stroke="#222933"
                        strokeWidth="1.2"
                      />
                      <text
                        x="55"
                        y={yPos + 3.5}
                        textAnchor="end"
                        fontSize="10"
                        fill="#64748B"
                        fontFamily="sans-serif"
                      >
                        {formatMoney(val, 0)}
                      </text>
                    </g>
                  );
                })}

                {/* Baseline zero line */}
                <line x1="65" y1="225" x2="990" y2="225" stroke="#222933" strokeWidth="1.5" />

                {(() => {
                  const availableWidth = 925;
                  const slotWidth = availableWidth / totalPoints;
                  const barWidth = Math.max(slotWidth * 0.62, 5);
                  const originIdx = histPoints.length - 1;
                  const originX = 65 + originIdx * slotWidth + slotWidth;

                  // Holdout ground truth line points (if toggled)
                  const holdoutPoints = forecastPoints
                    .map((p: any, idx: number) => {
                      const globalIdx = histPoints.length + idx;
                      const xCenter = 65 + globalIdx * slotWidth + slotWidth / 2;
                      const yPos = 225 - ((p.open === 1 ? p.actualSalesINR : 0) / maxY) * 200;
                      return `${xCenter},${yPos}`;
                    })
                    .join(" ");

                  // Closed days sit on the baseline; area follows the same bar-top geometry
                  const areaPath = (pts: any[], offset: number, key: "actualSalesINR" | "predictedSalesINR") => {
                    if (pts.length === 0) return "";
                    const coords = pts.map((p: any, idx: number) => {
                      const x = 65 + (offset + idx) * slotWidth + slotWidth / 2;
                      const closed = p.open === 0 || p.isSunday;
                      const v = Number(p[key]) || 0;
                      const y = closed || !(maxY > 0) ? 225 : 225 - Math.max((v / maxY) * 200, 3);
                      return { x, y };
                    });
                    const line = coords.map((c) => `${c.x},${c.y}`).join(" L");
                    return `M${coords[0].x},225 L${line} L${coords[coords.length - 1].x},225 Z`;
                  };
                  const histAreaD = areaPath(histPoints, 0, "actualSalesINR");
                  const fcAreaD = areaPath(forecastPoints, histPoints.length, "predictedSalesINR");

                  return (
                    <>
                      <defs>
                        <linearGradient id="demandHistArea" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#10B981" stopOpacity="0.6" />
                          <stop offset="100%" stopColor="#10B981" stopOpacity="0.06" />
                        </linearGradient>
                        <linearGradient id="demandFcArea" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#A78BFA" stopOpacity="0.55" />
                          <stop offset="100%" stopColor="#A78BFA" stopOpacity="0.06" />
                        </linearGradient>
                      </defs>

                      {/* Gradient area fills (behind bars) */}
                      {histAreaD && <path d={histAreaD} fill="url(#demandHistArea)" pointerEvents="none" />}
                      {fcAreaD && <path d={fcAreaD} fill="url(#demandFcArea)" pointerEvents="none" />}

                      {/* Forecast Zone Subtle Tint */}
                      <rect
                        x={originX}
                        y="25"
                        width={990 - originX}
                        height="200"
                        fill="#10B981"
                        fillOpacity="0.04"
                      />

                      {/* Origin Vertical Divider Line */}
                      <line
                        x1={originX}
                        y1="18"
                        x2={originX}
                        y2="225"
                        stroke="#34D399"
                        strokeWidth="1.5"
                        strokeDasharray="4 3"
                      />
                      <text
                        x={originX}
                        y="14"
                        textAnchor="middle"
                        fill="#34D399"
                        fontSize="10"
                        fontWeight="bold"
                      >
                        ▼ Origin (T = Jun 19)
                      </text>

                      {/* Historical Actual Bars */}
                      {histPoints.map((p: any, idx: number) => {
                        const xCenter = 65 + idx * slotWidth + slotWidth / 2;
                        const barX = xCenter - barWidth / 2;
                        const isClosed = p.open === 0 || p.isSunday;
                        const barHeight = isClosed ? 0 : Math.max((p.actualSalesINR / maxY) * 200, 3);
                        const barY = 225 - barHeight;

                        return (
                          <g
                            key={`h-${idx}`}
                            className="cursor-pointer group"
                            onMouseEnter={() =>
                              setHoveredPoint({
                                ...p,
                                isHistory: true,
                              })
                            }
                            onMouseLeave={() => setHoveredPoint(null)}
                          >
                            <rect
                              x={barX - 2}
                              y="20"
                              width={barWidth + 4}
                              height="210"
                              fill="transparent"
                            />

                            {isClosed ? (
                              <g>
                                <line
                                  x1={barX}
                                  y1="225"
                                  x2={barX + barWidth}
                                  y2="225"
                                  stroke="#64748B"
                                  strokeWidth="2.5"
                                  strokeLinecap="round"
                                />
                              </g>
                            ) : (
                              <rect
                                x={barX}
                                y={barY}
                                width={barWidth}
                                height={barHeight}
                                rx="2.5"
                                ry="2.5"
                                fill="#10B981"
                                className="soft-rise-bar group-hover:opacity-85 transition-opacity"
                                style={{
                                  animationDelay: `${idx * ANIMATION_TIMINGS.barStaggerMs}ms`,
                                  transformOrigin: `${xCenter}px 225px`,
                                }}
                              />
                            )}

                            {/* Promo Indicator Dot */}
                            {p.promo === 1 && !isClosed && (
                              <circle cx={xCenter} cy={barY - 5} r="2.5" fill="#FBBF24" />
                            )}
                          </g>
                        );
                      })}

                      {/* Forecast Prediction Bars */}
                      {forecastPoints.map((p: any, idx: number) => {
                        const globalIdx = histPoints.length + idx;
                        const xCenter = 65 + globalIdx * slotWidth + slotWidth / 2;
                        const barX = xCenter - barWidth / 2;
                        const isClosed = p.open === 0 || p.isSunday;
                        const barHeight = isClosed ? 0 : Math.max((p.predictedSalesINR / maxY) * 200, 3);
                        const barY = 225 - barHeight;

                        return (
                          <g
                            key={`f-${idx}`}
                            className="cursor-pointer group"
                            onMouseEnter={() =>
                              setHoveredPoint({
                                ...p,
                                isHistory: false,
                              })
                            }
                            onMouseLeave={() => setHoveredPoint(null)}
                          >
                            <rect
                              x={barX - 2}
                              y="20"
                              width={barWidth + 4}
                              height="210"
                              fill="transparent"
                            />

                            {isClosed ? (
                              <g>
                                <line
                                  x1={barX}
                                  y1="225"
                                  x2={barX + barWidth}
                                  y2="225"
                                  stroke="#64748B"
                                  strokeWidth="2.5"
                                  strokeLinecap="round"
                                />
                              </g>
                            ) : (
                              <rect
                                x={barX}
                                y={barY}
                                width={barWidth}
                                height={barHeight}
                                rx="2.5"
                                ry="2.5"
                                fill="#059669"
                                fillOpacity="0.45"
                                stroke="#A78BFA"
                                strokeWidth="1"
                                className="soft-rise-bar group-hover:opacity-85 transition-opacity"
                                style={{
                                  animationDelay: `${globalIdx * ANIMATION_TIMINGS.barStaggerMs}ms`,
                                  transformOrigin: `${xCenter}px 225px`,
                                }}
                              />
                            )}

                            {/* Promo Indicator Dot */}
                            {p.promo === 1 && !isClosed && (
                              <circle cx={xCenter} cy={barY - 5} r="2.5" fill="#FBBF24" />
                            )}
                          </g>
                        );
                      })}

                      {/* Holdout Actual Polyline (if toggled) */}
                      {showValidationActuals && holdoutPoints && (
                        <polyline
                          fill="none"
                          stroke="#34D399"
                          strokeWidth="2"
                          strokeDasharray="3 3"
                          points={holdoutPoints}
                        />
                      )}
                    </>
                  );
                })()}
              </svg>
            </div>

            {/* X-Axis Date Labels */}
            <div className="flex justify-between pl-16 pr-2 text-[10px] sm:text-xs text-[#64748B] font-medium pt-2 border-t border-[#222933]">
              {totalPoints > 0 &&
                [
                  0,
                  Math.floor(histPoints.length / 2),
                  histPoints.length - 1,
                  histPoints.length + Math.floor(forecastPoints.length / 2),
                  totalPoints - 1,
                ].map((idx) => {
                  const p =
                    idx < histPoints.length ? histPoints[idx] : forecastPoints[idx - histPoints.length];
                  if (!p) return null;
                  return (
                    <span key={idx} className="text-center">
                      {p.label}
                    </span>
                  );
                })}
            </div>

            {/* Interactive Hover Tooltip Box */}
            {hoveredPoint && (
              <div className="absolute top-2 right-4 bg-[#101418]/95 border border-[#222933] shadow-2xl rounded-xl p-3.5 text-xs z-20 pointer-events-none transition-all space-y-1.5 backdrop-blur-md">
                <div className="flex items-center justify-between gap-4">
                  <span className="font-bold text-white">
                    {hoveredPoint.date} ({hoveredPoint.dow})
                  </span>
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                      hoveredPoint.isHistory
                        ? "bg-[#10B981]/20 text-[#10B981]"
                        : "bg-[#059669]/20 text-[#A78BFA]"
                    }`}
                  >
                    {hoveredPoint.isHistory ? "Historical Actual" : "Recursive Prediction"}
                  </span>
                </div>

                {hoveredPoint.isHistory ? (
                  <div className="font-extrabold text-[#34D399] text-sm">
                    Sales: {formatMoney(hoveredPoint.actualSalesINR)}
                  </div>
                ) : (
                  <>
                    <div className="font-extrabold text-[#A78BFA] text-sm">
                      Predicted: {formatMoney(hoveredPoint.predictedSalesINR)}
                    </div>
                    {hoveredPoint.open === 1 && (
                      <div className="text-xs text-[#94A3B8]">
                        Ground Truth: <span className="font-semibold text-white">{formatMoney(hoveredPoint.actualSalesINR)}</span>
                      </div>
                    )}
                    {hoveredPoint.open === 1 && (
                      <div className="text-[11px] text-[#64748B]">
                        Variance:{" "}
                        <span className="font-mono text-white">
                          {formatMoney(
                            Math.abs(hoveredPoint.predictedSalesINR - hoveredPoint.actualSalesINR)
                          )}
                        </span>
                      </div>
                    )}
                  </>
                )}

                <div className="text-[10px] text-[#64748B] pt-1.5 border-t border-[#222933]">
                  {hoveredPoint.open === 0
                    ? "Store Closed (Sunday / Holiday)"
                    : hoveredPoint.promo === 1
                    ? "Store Open • Promotional Programme Active"
                    : "Store Open • Normal Trading Day"}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Footer info */}
        <div className="flex flex-col sm:flex-row items-center justify-between text-xs text-[#64748B] mt-4 pt-3 border-t border-[#222933] gap-2">
          <div>
            Evaluated on <strong>Rossmann Cohort Store {selectedStore}</strong>. Holdout origin:{" "}
            <code className="text-[#34D399] bg-[#101418] px-1.5 py-0.5 rounded border border-[#222933]">
              2015-06-19
            </code>
          </div>
          <div className="text-[11px] text-[#64748B]">
            Hover over any day bar for date, revenue volume, promo status, and error analytics.
          </div>
        </div>
      </div>
    </div>
  );
}