"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import InteractiveReplenishmentLoop from "@/components/InteractiveReplenishmentLoop";
import {
  ActiveCurrency,
  CURRENCY_SYMBOLS,
  formatMoneyFromINR,
  legacyEURToCanonicalINR,
} from "@/lib/currency";

// =============================================================================
// AUDITED BENCHMARK DATASETS (CANONICAL INR BASE)
// Migrated from evaluated Rossmann holdout observations (1 EUR = ₹90.25)
// =============================================================================

interface BenchmarkModel {
  rank: number;
  name: string;
  accuracy: string;
  wape: string;
  maeINR: number;
  rmseINR: number;
  r2: string;
  biasINR: number;
  biasPct: string;
  statusBadge?: string;
  statusLabel?: string;
  isLeader?: boolean;
  isHeuristic?: boolean;
}

const FIXED_ORIGIN_MODELS: BenchmarkModel[] = [
  {
    rank: 1,
    name: "HistGradientBoosting (Tuned)",
    accuracy: "91.54%",
    wape: "8.46%",
    maeINR: legacyEURToCanonicalINR(579.94),
    rmseINR: legacyEURToCanonicalINR(791.44),
    r2: "0.8882",
    biasINR: legacyEURToCanonicalINR(116.64),
    biasPct: "+1.7%",
    statusBadge: "Tuned Leader 🥇",
    isLeader: true,
  },
  {
    rank: 2,
    name: "HistGradientBoosting (Base)",
    accuracy: "91.16%",
    wape: "8.84%",
    maeINR: legacyEURToCanonicalINR(606.30),
    rmseINR: legacyEURToCanonicalINR(863.68),
    r2: "0.8669",
    biasINR: legacyEURToCanonicalINR(150.94),
    biasPct: "+2.2%",
    statusBadge: "Base Model 🥈",
  },
  {
    rank: 3,
    name: "Random Forest Regressor",
    accuracy: "89.44%",
    wape: "10.56%",
    maeINR: legacyEURToCanonicalINR(724.17),
    rmseINR: legacyEURToCanonicalINR(1067.63),
    r2: "0.7966",
    biasINR: legacyEURToCanonicalINR(236.03),
    biasPct: "+3.4%",
    statusBadge: "Bagging Ensemble 🥉",
  },
  {
    rank: 4,
    name: "Ridge Regression (L2)",
    accuracy: "88.70%",
    wape: "11.30%",
    maeINR: legacyEURToCanonicalINR(774.80),
    rmseINR: legacyEURToCanonicalINR(1011.35),
    r2: "0.8175",
    biasINR: legacyEURToCanonicalINR(229.18),
    biasPct: "+3.3%",
    statusLabel: "Linear Regularized",
  },
  {
    rank: 5,
    name: "Decision Tree Regressor",
    accuracy: "87.70%",
    wape: "12.30%",
    maeINR: legacyEURToCanonicalINR(843.42),
    rmseINR: legacyEURToCanonicalINR(1207.26),
    r2: "0.7399",
    biasINR: legacyEURToCanonicalINR(50.83),
    biasPct: "+0.7%",
    statusLabel: "Unpruned Tree",
  },
  {
    rank: 6,
    name: "Same-Weekday Baseline (Lag-7)",
    accuracy: "78.36%",
    wape: "21.64%",
    maeINR: legacyEURToCanonicalINR(1483.53),
    rmseINR: legacyEURToCanonicalINR(2012.53),
    r2: "0.2772",
    biasINR: legacyEURToCanonicalINR(526.92),
    biasPct: "+7.7%",
    statusLabel: "Heuristic Benchmark",
    isHeuristic: true,
  },
];

const ROLLING_MODELS: BenchmarkModel[] = [
  {
    rank: 1,
    name: "HistGradientBoosting (Rolling)",
    accuracy: "91.64%",
    wape: "8.36%",
    maeINR: legacyEURToCanonicalINR(572.99),
    rmseINR: legacyEURToCanonicalINR(789.88),
    r2: "0.8887",
    biasINR: legacyEURToCanonicalINR(58.24),
    biasPct: "+0.9%",
    statusBadge: "Best Rolling 🥇",
    isLeader: true,
  },
  {
    rank: 2,
    name: "Random Forest (Rolling)",
    accuracy: "90.84%",
    wape: "9.16%",
    maeINR: legacyEURToCanonicalINR(627.93),
    rmseINR: legacyEURToCanonicalINR(872.64),
    r2: "0.8641",
    biasINR: legacyEURToCanonicalINR(90.58),
    biasPct: "+1.3%",
    statusLabel: "High-Accuracy 🥈",
  },
  {
    rank: 3,
    name: "Ridge Regression (Rolling)",
    accuracy: "89.30%",
    wape: "10.70%",
    maeINR: legacyEURToCanonicalINR(733.76),
    rmseINR: legacyEURToCanonicalINR(968.15),
    r2: "0.8327",
    biasINR: legacyEURToCanonicalINR(105.70),
    biasPct: "+1.5%",
    statusLabel: "Re-anchored Linear 🥉",
  },
];

export default function Home() {
  // Rotating phrases for Hero headline
  const phrases = [
    "Confident forecasts.",
    "Smarter inventory.",
    "Fewer stockouts.",
    "Clearer decisions.",
  ];
  const [currentPhraseIdx, setCurrentPhraseIdx] = useState(0);
  const [charIndex, setCharIndex] = useState(0);
  const [isDeleting, setIsDeleting] = useState(false);

  // Model benchmark active tab
  const [benchmarkTab, setBenchmarkTab] = useState<"fixed" | "rolling">("fixed");

  // Currency toggle for benchmark values: INR (default canonical) & USD
  const [activeCurrency, setActiveCurrency] = useState<ActiveCurrency>("INR");

  // Interactive Replenishment Simulator state
  const [simDemand, setSimDemand] = useState(160);
  const [simLeadTime, setSimLeadTime] = useState(7);
  const [simStdDev, setSimStdDev] = useState(35);
  const [simServiceLevel, setSimServiceLevel] = useState<0.90 | 0.95 | 0.99>(0.95);

  const zScores: Record<number, number> = { 0.90: 1.282, 0.95: 1.645, 0.99: 2.326 };
  const leadTimeDemand = Math.round(simDemand * simLeadTime);
  const safetyStock = Math.round(zScores[simServiceLevel] * simStdDev * Math.sqrt(simLeadTime));
  const reorderPoint = leadTimeDemand + safetyStock;
  const recommendedPO = Math.round(simDemand * 14); // 14-day replenishment cycle

  // Interactive Architecture FAQ Drawer state
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  // Interactive In-Page Modals
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [showSpecModal, setShowSpecModal] = useState(false);

  // Smooth typewriter-style text animation for rotating hero phrases
  useEffect(() => {
    // If reduced motion is requested, display full phrase without character-by-character typing
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setCharIndex(phrases[currentPhraseIdx].length);
      setIsDeleting(false);
      const timer = setTimeout(() => {
        setCurrentPhraseIdx((prev) => (prev + 1) % phrases.length);
      }, 3000);
      return () => clearTimeout(timer);
    }

    const currentPhrase = phrases[currentPhraseIdx];

    // 1. Typing forward: reveal characters one by one
    if (!isDeleting && charIndex < currentPhrase.length) {
      const typeTimer = setTimeout(() => {
        setCharIndex((prev) => prev + 1);
      }, 55); // 55ms per character for natural typing pace
      return () => clearTimeout(typeTimer);
    }

    // 2. Phrase fully typed: dwell pause so user can comfortably read
    if (!isDeleting && charIndex >= currentPhrase.length) {
      const dwellTimer = setTimeout(() => {
        setIsDeleting(true);
      }, 2200); // 2.2s dwell time
      return () => clearTimeout(dwellTimer);
    }

    // 3. Deleting backward: erase characters one by one
    if (isDeleting && charIndex > 0) {
      const deleteTimer = setTimeout(() => {
        setCharIndex((prev) => prev - 1);
      }, 30); // 30ms per character for crisp backspacing
      return () => clearTimeout(deleteTimer);
    }

    // 4. Fully erased: pause on empty cursor before typing next phrase
    if (isDeleting && charIndex === 0) {
      const resetTimer = setTimeout(() => {
        setIsDeleting(false);
        setCurrentPhraseIdx((prev) => (prev + 1) % phrases.length);
      }, 400); // 400ms pause before next phrase starts
      return () => clearTimeout(resetTimer);
    }
  }, [charIndex, isDeleting, currentPhraseIdx, phrases]);

  // Handle ESC key to dismiss modals
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowAuditModal(false);
        setShowSpecModal(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const downloadMarkdown = (filename: string, text: string) => {
    const element = document.createElement("a");
    const file = new Blob([text], { type: "text/markdown;charset=utf-8" });
    element.href = URL.createObjectURL(file);
    element.download = filename;
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
  };

  const convertVal = (amountINR: number) => {
    return formatMoneyFromINR(amountINR, activeCurrency, 2);
  };

  const formatBias = (biasINR: number, pct: string) => {
    const formatted = formatMoneyFromINR(biasINR, activeCurrency, 2);
    return `+${formatted} (${pct})`;
  };

  const faqs = [
    {
      q: "Why evaluate under Fixed-Origin Multi-Step instead of standard Rolling 1-Step?",
      a: "In real-world retail replenishment, buyers order stock 2 to 6 weeks in advance. During that period, future actual sales are unknown. Rolling 1-step evaluation feeds daily ground-truth actuals back into feature lags (teacher-forcing), which artificially masks recursive error compounding. RetailIQ benchmarks both, but establishes 42-day Fixed-Origin as the primary academic gold standard.",
    },
    {
      q: "How did the C1 Feature Alignment Audit improve HistGradientBoosting accuracy?",
      a: "Before the C1 audit, positional groupby shifts on data with dropped Sundays created a 0% calendar alignment on lag-7 features (sampling D-8 instead of D-7). By reconstructing a continuous 9,420-row daily calendar grid and fixing the recursive inferrer fallback, HistGradientBoosting WAPE improved from 10.97% to 9.00% (an 18.0% relative error reduction), outperforming Random Forest across every metric.",
    },
    {
      q: "Why does RetailIQ maintain two strictly separated data modes?",
      a: "The Rossmann dataset contains store-level aggregate daily revenue, not itemized SKU barcode transactions. RetailIQ refuses to fabricate synthetic product rows and claim they are trained ML models. Store-level forecasting uses genuine Rossmann data and trained ML models; product-level inventory planning is an explicitly disclosed 25-SKU illustrative simulation.",
    },
    {
      q: "How is the 85%–95% forecasting performance objective validated?",
      a: "For continuous regression, reporting classification accuracy is invalid. Instead, RetailIQ reports Volume-Weighted Forecast Accuracy (100% - WAPE), which sits at 91.00% (and 91.52% tuned) for HistGradientBoosting, and R² (Explained Variance), which sits at 85.97% to 88.29%. Both metrics confirm the model reliably operates in the 85%–95% target band.",
    },
  ];

  return (
    <div className="relative min-h-screen bg-[#0C0E12] text-[#E8ECF6] selection:bg-[#10B981] selection:text-white overflow-x-clip">
      {/* Background ambient lighting glows */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
        <div className="absolute top-0 left-1/4 w-96 h-96 bg-[#10B981] opacity-5 blur-[140px] rounded-full" />
        <div className="absolute top-1/3 right-1/4 w-[28rem] h-[28rem] bg-[#059669] opacity-5 blur-[140px] rounded-full" />
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 1. STICKY GLASS NAVBAR */}
      {/* ------------------------------------------------------------- */}
      <header className="sticky top-0 z-50 w-full backdrop-blur-md bg-[#0C0E12]/80 border-b border-[#222933]/80 transition-all entrance-nav">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[#10B981] to-[#059669] flex items-center justify-center font-bold text-white shadow-lg shadow-[#10B981]/20">
              <svg className="w-5 h-5 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
                <path d="M3 3v18h18" />
                <path d="M18 9l-5 5-4-4-6 6" />
              </svg>
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight text-white">Retail<span className="text-[#10B981]">IQ</span></span>
              <span className="ml-2 text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-[#14181D] text-[#34D399] border border-[#34D399]/20">v2.0 SaaS</span>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#94A3B8]">
            <a href="#story" className="hover:text-white transition-colors">How It Works</a>
            <a href="#simulator" className="hover:text-white transition-colors">Interactive Planner</a>
            <a href="#benchmarks" className="hover:text-white transition-colors">Verified Benchmarks</a>
            <a href="#features" className="hover:text-white transition-colors">Core Architecture</a>
            <a href="#transparency" className="hover:text-white transition-colors">Data Honesty</a>
            <a href="#faq" className="hover:text-white transition-colors">FAQ</a>
          </nav>

          <div className="flex items-center gap-3">
            <a
              href="https://github.com/jitendra88242/RetailIQ.git"
              target="_blank"
              rel="noreferrer"
              className="hidden sm:inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-[#E8ECF6] bg-[#14181D] border border-[#222933] hover:border-[#10B981]/40 transition-all"
            >
              <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/>
              </svg>
              GitHub
            </a>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-[#10B981] to-[#059669] hover:brightness-110 shadow-md shadow-[#10B981]/20 transition-all"
            >
              <span>Launch App</span>
              <svg className="w-3.5 h-3.5 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
                <path d="M5 12h14M12 5l7 7-7 7" />
              </svg>
            </Link>
          </div>
        </div>
      </header>

      {/* ------------------------------------------------------------- */}
      {/* 2. HERO SECTION WITH ROTATING PHRASES */}
      {/* ------------------------------------------------------------- */}
      <section className="relative pt-20 pb-16 md:pt-28 md:pb-24 overflow-hidden">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          {/* Eyebrow badge */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#14181D] border border-[#10B981]/30 text-[#34D399] mb-8 entrance-hero-badge">
            <span className="w-2 h-2 rounded-full bg-[#34D399] animate-pulse" />
            <span>C1 AUDITED & ZERO LEAKAGE VERIFIED SUITE</span>
          </div>

          {/* Main Headline */}
          <h1 className="text-[1.75rem] leading-tight sm:text-5xl md:text-6xl lg:text-7xl font-extrabold tracking-tight text-white mb-6 entrance-hero-title">
            Autonomous Retail Forecasting for{" "}
            <span className="block sm:inline-block relative text-left align-bottom mt-2 sm:mt-0">
              {/* Invisible anchor of longest phrase to permanently lock exact width & height, preventing any layout shift */}
              <span className="invisible select-none pointer-events-none opacity-0" aria-hidden="true">
                Confident forecasts.
              </span>
              {/* Active revealed phrase with smooth typewriter animation */}
              <span className="absolute inset-0 flex items-center">
                <span className="gradient-text font-extrabold whitespace-nowrap">
                  {phrases[currentPhraseIdx].slice(0, charIndex)}
                </span>
                <span
                  className="inline-block w-0.5 sm:w-1 h-[0.8em] bg-[#10B981] ml-1.5 align-middle animate-pulse shrink-0"
                  aria-hidden="true"
                />
              </span>
            </span>
          </h1>

          <p className="max-w-3xl mx-auto text-lg sm:text-xl text-[#94A3B8] leading-relaxed mb-10 entrance-hero-sub">
            Production-grade recursive time-series forecasting powered by <strong className="text-white">HistGradientBoosting</strong>. 
            Engineered with strict zero future-target leakage, calendar-aligned lag parity, and automated inventory replenishment intelligence.
          </p>

          {/* Primary CTA Buttons */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-14 entrance-hero-cta">
            <Link
              href="/dashboard"
              className="w-full sm:w-auto px-8 py-3.5 rounded-xl font-semibold text-white bg-gradient-to-r from-[#10B981] to-[#059669] hover:brightness-110 shadow-lg shadow-[#10B981]/30 transition-all flex items-center justify-center gap-2"
            >
              <span>Explore Interactive Dashboard</span>
              <svg className="w-4 h-4 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
                <path d="M5 12h14M12 5l7 7-7 7" />
              </svg>
            </Link>
            <a
              href="#benchmarks"
              className="w-full sm:w-auto px-8 py-3.5 rounded-xl font-semibold text-[#E8ECF6] bg-[#14181D] border border-[#222933] hover:border-[#10B981]/40 transition-all flex items-center justify-center gap-2"
            >
              <svg className="w-4 h-4 fill-none stroke-current stroke-2 text-[#34D399]" viewBox="0 0 24 24">
                <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span>View Audited Leaderboard</span>
            </a>
          </div>

          {/* Verified Proof Strip */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 max-w-4xl mx-auto pt-6 border-t border-[#222933]/60 text-left entrance-hero-proof">
            <div className="p-3.5 rounded-xl bg-[#14181D]/60 border border-[#222933]">
              <div className="text-2xl font-bold text-[#34D399]">91.54%</div>
              <div className="text-xs text-[#94A3B8] mt-0.5">Forecast Accuracy (8.46% WAPE)</div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#14181D]/60 border border-[#222933]">
              <div className="text-2xl font-bold text-[#10B981]">60.91%</div>
              <div className="text-xs text-[#94A3B8] mt-0.5">Error Reduction vs Baseline</div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#14181D]/60 border border-[#222933]">
              <div className="text-2xl font-bold text-[#059669]">100.0%</div>
              <div className="text-xs text-[#94A3B8] mt-0.5">Lag-7 Calendar Parity</div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#14181D]/60 border border-[#222933]">
              <div className="text-2xl font-bold text-white">0.00%</div>
              <div className="text-xs text-[#94A3B8] mt-0.5">Future Target Leakage</div>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------- */}
      {/* 3. AUTONOMOUS INTELLIGENCE LOOP (VERDANT INTERACTIVE 3-STEP) */}
      {/* ------------------------------------------------------------- */}
      <section id="story" className="py-20 bg-[#101418] border-y border-[#222933]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#10B981] mb-2">The Autonomous Intelligence Loop</h2>
            <h3 className="text-3xl sm:text-4xl font-extrabold text-white">Three steps from historical data to confident replenishment.</h3>
          </div>
          <InteractiveReplenishmentLoop />
        </div>
      </section>

      {/* ------------------------------------------------------------- */}
      <section id="simulator" className="py-20 bg-[#0C0E12]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-14">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-[#14181D] text-[#FBBF24] border border-[#FBBF24]/20 mb-3">
              <span>INTERACTIVE DEMAND & INVENTORY PLANNER</span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-white">Experience Dynamic Replenishment Live</h2>
            <p className="text-sm text-[#94A3B8] mt-2">
              Adjust daily demand, lead times, and service levels to see how RetailIQ prevents stockouts in real time.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            {/* Controls */}
            <div className="lg:col-span-6 p-7 rounded-2xl bg-[#14181D] border border-[#222933] space-y-6">
              <div>
                <div className="flex justify-between text-sm font-semibold mb-2">
                  <span className="text-white">Average Daily Sales (Units)</span>
                  <span className="text-[#10B981]">{simDemand} units / day</span>
                </div>
                <input
                  type="range"
                  min="50"
                  max="500"
                  step="10"
                  value={simDemand}
                  onChange={(e) => setSimDemand(Number(e.target.value))}
                  className="w-full accent-[#10B981] cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-sm font-semibold mb-2">
                  <span className="text-white">Supplier Lead Time (Days)</span>
                  <span className="text-[#059669]">{simLeadTime} days</span>
                </div>
                <input
                  type="range"
                  min="3"
                  max="21"
                  step="1"
                  value={simLeadTime}
                  onChange={(e) => setSimLeadTime(Number(e.target.value))}
                  className="w-full accent-[#059669] cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-sm font-semibold mb-2">
                  <span className="text-white">Daily Demand Volatility (σ)</span>
                  <span className="text-[#34D399]">{simStdDev} units σ</span>
                </div>
                <input
                  type="range"
                  min="10"
                  max="80"
                  step="5"
                  value={simStdDev}
                  onChange={(e) => setSimStdDev(Number(e.target.value))}
                  className="w-full accent-[#34D399] cursor-pointer"
                />
              </div>

              <div className="pt-1">
                <span className="block text-sm font-semibold text-white mb-2">Target Service Level & Safety Buffer</span>
                <div className="grid grid-cols-3 gap-3">
                  {[0.90, 0.95, 0.99].map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setSimServiceLevel(lvl as 0.90 | 0.95 | 0.99)}
                      className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-all ${
                        simServiceLevel === lvl
                          ? "bg-[#10B981] text-white border-[#10B981] shadow-md shadow-[#10B981]/20"
                          : "bg-[#0C0E12] text-[#94A3B8] border-[#222933] hover:text-white"
                      }`}
                    >
                      {(lvl * 100).toFixed(0)}% (z = {zScores[lvl]})
                    </button>
                  ))}
                </div>

                {/* Plain-Language Service Level Explanation & Operational Guidance */}
                <div className="mt-3.5 p-3.5 rounded-xl bg-[#0C0E12]/80 border border-[#222933] text-xs">
                  <div className="flex items-center justify-between font-semibold mb-1">
                    <span className="text-white text-xs">
                      {simServiceLevel === 0.90 && "90% — Lean Inventory Strategy"}
                      {simServiceLevel === 0.95 && "95% — Industry Standard Balance"}
                      {simServiceLevel === 0.99 && "99% — Maximum Availability Defense"}
                    </span>
                    <span className={`text-[10px] px-2 py-0.5 rounded font-mono font-bold ${
                      simServiceLevel === 0.90 ? "bg-amber-500/10 text-[#FBBF24] border border-[#FBBF24]/20" :
                      simServiceLevel === 0.95 ? "bg-[#10B981]/10 text-[#10B981] border border-[#10B981]/20" :
                      "bg-[#34D399]/10 text-[#34D399] border border-[#34D399]/20"
                    }`}>
                      z = {zScores[simServiceLevel]}
                    </span>
                  </div>
                  <p className="text-[#94A3B8] text-[11px] leading-relaxed">
                    {simServiceLevel === 0.90 &&
                      "Lean inventory strategy prioritizing capital efficiency and lower holding costs. Accepts a 10% risk of stockout during replenishment lead time. Best suited for high-velocity, easily substitutable, or non-critical SKUs."}
                    {simServiceLevel === 0.95 &&
                      "The recommended retail benchmark balance between inventory carrying costs and on-shelf product availability. Carries a controlled 5% stockout risk buffer during transit."}
                    {simServiceLevel === 0.99 &&
                      "Maximum availability defense against stockouts (1% stockout risk). Best suited for hero products, high-margin essentials, and contract-bound SLA items where out-of-stock penalties heavily exceed holding costs."}
                  </p>

                  {/* Operational Trade-off Indicator Strip */}
                  <div className="mt-3 pt-2.5 border-t border-[#222933]/60 grid grid-cols-3 gap-2 text-center text-[10px]">
                    <div>
                      <span className="text-[#64748B] block">Stockout Risk</span>
                      <span className={`font-semibold ${
                        simServiceLevel === 0.90 ? "text-[#FBBF24]" :
                        simServiceLevel === 0.95 ? "text-[#34D399]" : "text-[#34D399]"
                      }`}>
                        {((1 - simServiceLevel) * 100).toFixed(0)}% Lead-Time Risk
                      </span>
                    </div>
                    <div>
                      <span className="text-[#64748B] block">Capital Exposure</span>
                      <span className={`font-semibold ${
                        simServiceLevel === 0.90 ? "text-[#34D399]" :
                        simServiceLevel === 0.95 ? "text-[#34D399]" : "text-[#F87171]"
                      }`}>
                        {simServiceLevel === 0.90 ? "Low / Lean" : simServiceLevel === 0.95 ? "Balanced" : "High Buffer"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#64748B] block">Safety Stock</span>
                      <span className="font-semibold text-white font-mono">+{safetyStock} units</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Live Calculated Cards */}
            <div className="lg:col-span-6 grid grid-cols-2 gap-4">
              <div className="p-6 rounded-2xl bg-[#14181D] border border-[#222933]">
                <div className="text-xs font-semibold text-[#94A3B8] uppercase tracking-wider">Lead Time Demand</div>
                <div className="text-3xl font-extrabold text-white mt-2">{leadTimeDemand.toLocaleString()}</div>
                <div className="text-xs text-[#94A3B8] mt-1">Expected units consumed during transit ({simLeadTime}d)</div>
              </div>

              <div className="p-6 rounded-2xl bg-[#14181D] border border-[#222933]">
                <div className="text-xs font-semibold text-[#34D399] uppercase tracking-wider">Dynamic Safety Stock</div>
                <div className="text-3xl font-extrabold text-[#34D399] mt-2">{safetyStock.toLocaleString()}</div>
                <div className="text-xs text-[#94A3B8] mt-1">Statistical buffer against demand spikes</div>
              </div>

              <div className="p-6 rounded-2xl bg-[#14181D] border border-[#10B981]/50 shadow-lg shadow-[#10B981]/10">
                <div className="text-xs font-semibold text-[#10B981] uppercase tracking-wider">Reorder Point Trigger</div>
                <div className="text-3xl font-extrabold text-[#10B981] mt-2">{reorderPoint.toLocaleString()}</div>
                <div className="text-xs text-[#94A3B8] mt-1">Issue PO when inventory hits this threshold</div>
              </div>

              <div className="p-6 rounded-2xl bg-[#14181D] border border-[#FBBF24]/50">
                <div className="text-xs font-semibold text-[#FBBF24] uppercase tracking-wider">Recommended Order Size</div>
                <div className="text-3xl font-extrabold text-[#FBBF24] mt-2">{recommendedPO.toLocaleString()}</div>
                <div className="text-xs text-[#94A3B8] mt-1">Batch quantity for optimal holding cost</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------- */}
      {/* 5. VERIFIED MODEL BENCHMARKS SECTION */}
      {/* ------------------------------------------------------------- */}
      <section id="benchmarks" className="py-20 bg-[#101418] border-y border-[#222933]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-12">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-[#14181D] text-[#34D399] border border-[#34D399]/20 mb-3">
                <span>AUDITED BENCHMARK PROTOCOL</span>
              </div>
              <h2 className="text-3xl sm:text-4xl font-extrabold text-white">Empirically Verified Accuracy Leaderboard</h2>
              <p className="text-sm text-[#94A3B8] mt-2 max-w-2xl">
                Evaluated on 420 store-date holdout observations (370 open trading days) across 10 Rossmann stores under strict zero-leakage conditions.
              </p>
            </div>

            {/* Currency Selector & Tab Switcher */}
            <div className="mt-6 md:mt-0 flex items-center gap-3">
              <div className="flex rounded-lg bg-[#14181D] p-1 border border-[#222933]">
                {(["INR", "USD"] as const).map((curr) => (
                  <button
                    key={curr}
                    onClick={() => setActiveCurrency(curr)}
                    className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${
                      activeCurrency === curr ? "bg-[#10B981] text-white" : "text-[#94A3B8] hover:text-white"
                    }`}
                  >
                    {curr} ({CURRENCY_SYMBOLS[curr]})
                  </button>
                ))}
              </div>

              <div className="flex rounded-lg bg-[#14181D] p-1 border border-[#222933]">
                <button
                  onClick={() => setBenchmarkTab("fixed")}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${
                    benchmarkTab === "fixed" ? "bg-[#10B981] text-white" : "text-[#94A3B8] hover:text-white"
                  }`}
                >
                  Fixed-Origin (42 Days)
                </button>
                <button
                  onClick={() => setBenchmarkTab("rolling")}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${
                    benchmarkTab === "rolling" ? "bg-[#10B981] text-white" : "text-[#94A3B8] hover:text-white"
                  }`}
                >
                  Rolling 1-Step (Daily)
                </button>
              </div>
            </div>
          </div>

          {/* Leaderboard Table / Cards */}
          <div className="overflow-x-auto rounded-2xl border border-[#222933] bg-[#14181D]/60 backdrop-blur-md">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#222933] bg-[#0C0E12]/90 text-[#94A3B8] text-xs uppercase tracking-wider">
                  <th className="py-4 px-5 font-semibold">
                    <div>Model & Architecture</div>
                    <div className="text-[10px] text-[#64748B] font-normal normal-case mt-0.5">Algorithm specification</div>
                  </th>
                  <th className="py-4 px-5 font-semibold">
                    <div>Forecast Accuracy</div>
                    <div className="text-[10px] text-[#64748B] font-normal normal-case mt-0.5">100% − WAPE (Volume-Weighted)</div>
                  </th>
                  <th className="py-4 px-5 font-semibold">
                    <div>WAPE (%)</div>
                    <div className="text-[10px] text-[#64748B] font-normal normal-case mt-0.5">Lower is better</div>
                  </th>
                  <th className="py-4 px-5 font-semibold">
                    <div>MAE ({CURRENCY_SYMBOLS[activeCurrency]})</div>
                    <div className="text-[10px] text-[#64748B] font-normal normal-case mt-0.5">Mean daily deviation</div>
                  </th>
                  <th className="py-4 px-5 font-semibold">
                    <div>RMSE ({CURRENCY_SYMBOLS[activeCurrency]})</div>
                    <div className="text-[10px] text-[#64748B] font-normal normal-case mt-0.5">Penalizes outliers</div>
                  </th>
                  <th className="py-4 px-5 font-semibold">
                    <div>R² Score</div>
                    <div className="text-[10px] text-[#64748B] font-normal normal-case mt-0.5">Explained variance</div>
                  </th>
                  <th className="py-4 px-5 font-semibold">
                    <div>Mean Bias</div>
                    <div className="text-[10px] text-[#64748B] font-normal normal-case mt-0.5">Directional drift</div>
                  </th>
                  <th className="py-4 px-5 font-semibold">
                    <div>Operational Status</div>
                    <div className="text-[10px] text-[#64748B] font-normal normal-case mt-0.5">Production readiness</div>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222933]/60">
                {benchmarkTab === "fixed" ? (
                  FIXED_ORIGIN_MODELS.map((m) => (
                    <tr
                      key={m.rank}
                      className={`hover:bg-[#14181D] transition-colors ${
                        m.isLeader ? "bg-[#10B981]/5 hover:bg-[#10B981]/10" : ""
                      } ${m.isHeuristic ? "bg-[#0C0E12]/40" : ""}`}
                    >
                      <td className={`py-4 px-5 font-semibold flex items-center gap-2 ${m.isHeuristic ? "text-[#94A3B8] italic" : "text-white"}`}>
                        <span className={`w-5 h-5 rounded-full text-[10px] flex items-center justify-center ${m.isLeader ? "bg-[#10B981] text-white" : "bg-[#222933] text-[#94A3B8]"}`}>
                          {m.rank}
                        </span>
                        {m.name}
                      </td>
                      <td className={`py-4 px-5 ${m.isLeader ? "font-bold text-[#34D399]" : m.isHeuristic ? "text-[#FBBF24]" : "text-white font-medium"}`}>
                        {m.accuracy}
                      </td>
                      <td className={`py-4 px-5 ${m.isLeader ? "font-bold text-[#34D399]" : m.isHeuristic ? "text-[#FBBF24]" : "text-white font-medium"}`}>
                        {m.wape}
                      </td>
                      <td className="py-4 px-5 text-[#E8ECF6]">{convertVal(m.maeINR)}</td>
                      <td className="py-4 px-5 text-[#94A3B8]">{convertVal(m.rmseINR)}</td>
                      <td className="py-4 px-5 text-[#E8ECF6] font-medium">{m.r2}</td>
                      <td className={`py-4 px-5 font-mono text-xs ${m.isLeader ? "text-[#34D399]" : m.rank === 2 ? "text-[#34D399]" : m.isHeuristic ? "text-[#FBBF24]" : "text-[#94A3B8]"}`}>
                        {formatBias(m.biasINR, m.biasPct)}
                      </td>
                      <td className="py-4 px-5">
                        {m.statusBadge ? (
                          <span className={`px-2.5 py-1 text-xs font-semibold rounded-md ${
                            m.isLeader
                              ? "bg-[#34D399]/10 text-[#34D399] border border-[#34D399]/20"
                              : "bg-[#222933] text-[#34D399]"
                          }`}>
                            {m.statusBadge}
                          </span>
                        ) : (
                          <span className={`text-xs ${m.isHeuristic ? "text-[#FBBF24]" : "text-[#94A3B8]"}`}>
                            {m.statusLabel}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  ROLLING_MODELS.map((m) => (
                    <tr
                      key={m.rank}
                      className={`hover:bg-[#14181D] transition-colors ${
                        m.isLeader ? "bg-[#10B981]/5 hover:bg-[#10B981]/10" : ""
                      }`}
                    >
                      <td className="py-4 px-5 font-semibold text-white flex items-center gap-2">
                        <span className={`w-5 h-5 rounded-full text-[10px] flex items-center justify-center ${m.isLeader ? "bg-[#10B981] text-white" : "bg-[#222933] text-[#94A3B8]"}`}>
                          {m.rank}
                        </span>
                        {m.name}
                      </td>
                      <td className="py-4 px-5 font-bold text-[#34D399]">{m.accuracy}</td>
                      <td className="py-4 px-5 font-bold text-[#34D399]">{m.wape}</td>
                      <td className="py-4 px-5 text-[#E8ECF6]">{convertVal(m.maeINR)}</td>
                      <td className="py-4 px-5 text-[#94A3B8]">{convertVal(m.rmseINR)}</td>
                      <td className="py-4 px-5 text-[#E8ECF6] font-medium">{m.r2}</td>
                      <td className={`py-4 px-5 font-mono text-xs ${m.isLeader ? "text-[#34D399]" : "text-[#34D399]"}`}>
                        {formatBias(m.biasINR, m.biasPct)}
                      </td>
                      <td className="py-4 px-5">
                        {m.statusBadge ? (
                          <span className="px-2.5 py-1 text-xs font-semibold rounded-md bg-[#34D399]/10 text-[#34D399] border border-[#34D399]/20">
                            {m.statusBadge}
                          </span>
                        ) : (
                          <span className="text-xs text-[#34D399]">{m.statusLabel}</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between text-xs text-[#94A3B8] gap-3">
            <div>
              Forecast Accuracy is volume-weighted: <code className="text-[#34D399]">Accuracy = 100% - WAPE</code>. Canonical base: <strong className="text-white">INR (₹)</strong> (Fixed reference conversion rate ₹93/USD, migrated from Rossmann evaluation data). All benchmarks evaluate 370 open trading observations.
            </div>
            <button
              type="button"
              onClick={() => setShowAuditModal(true)}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#14181D] border border-[#222933] hover:border-[#10B981] text-[#10B981] hover:text-white transition-all font-semibold self-start sm:self-auto cursor-pointer"
            >
              <svg className="w-3.5 h-3.5 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
                <path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <span>Read Full Audit Report</span>
              <svg className="w-3 h-3 fill-none stroke-current stroke-2" viewBox="0 0 24 24"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
            </button>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------- */}
      {/* 6. TRANSPARENT ARCHITECTURE & DATA INTEGRITY (TWO DISTINCT MODES) */}
      {/* ------------------------------------------------------------- */}
      <section id="transparency" className="py-20 bg-[#0C0E12] border-b border-[#222933]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-14">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-[#10B981]/10 text-[#10B981] border border-[#10B981]/20 mb-3">
              <span>ACADEMIC INTEGRITY & ARCHITECTURAL DISCLOSURE</span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-white">Two Distinct, Non-Conflated Data Modes</h2>
            <p className="text-sm text-[#94A3B8] mt-2">
              RetailIQ enforces strict separation between real-world macro econometric forecasting and unit-level inventory planning.
            </p>
          </div>

          {/* Two Side-by-Side Architectural Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8">
            {/* Mode A: Store-Level Revenue Forecasting */}
            <div className="p-8 rounded-2xl bg-[#14181D] border border-[#222933] flex flex-col justify-between relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-[#10B981]/5 rounded-bl-full pointer-events-none" />
              <div>
                <div className="flex items-center justify-between mb-4">
                  <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded bg-[#10B981]/10 text-[#10B981] border border-[#10B981]/20">
                    Mode A: Real Machine Learning
                  </span>
                  <span className="text-xs font-mono text-[#34D399]">100% Calendar Parity</span>
                </div>
                <h3 className="text-2xl font-bold text-white mb-3">Store Revenue Forecasting</h3>
                <p className="text-sm text-[#94A3B8] leading-relaxed mb-6">
                  Trained and evaluated exclusively on genuine Rossmann daily store sales data across a continuous daily calendar grid (<code className="text-xs text-[#34D399]">freq=&quot;D&quot;</code>).
                </p>

                <div className="space-y-3 border-t border-[#222933] pt-5 text-xs">
                  <div className="flex items-start gap-2.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] mt-1.5 shrink-0" />
                    <div>
                      <strong className="text-white">Cohort Scope:</strong> 10 audited Rossmann stores over 942 consecutive days (9,420 total calendar rows).
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] mt-1.5 shrink-0" />
                    <div>
                      <strong className="text-white">Validation Protocol:</strong> 42-day fixed-origin multi-step recursive rollout (<code className="text-[#34D399]">T₀ = 2015-06-18</code>) with 0.00% target leakage.
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] mt-1.5 shrink-0" />
                    <div>
                      <strong className="text-white">Store 20 Policy:</strong> 184 unrecorded days (H2 2014) explicitly classified as unknown/missing; zero sales values are never fabricated.
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-[#222933]/60 flex items-center justify-between text-xs text-[#94A3B8]">
                <span>Models: HistGradientBoosting, Random Forest, Ridge</span>
                <span className="text-[#34D399] font-semibold">91.54% Verified</span>
              </div>
            </div>

            {/* Mode B: Illustrative 25-SKU Inventory Planning */}
            <div className="p-8 rounded-2xl bg-[#14181D] border border-[#222933] flex flex-col justify-between relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-[#059669]/5 rounded-bl-full pointer-events-none" />
              <div>
                <div className="flex items-center justify-between mb-4">
                  <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded bg-[#059669]/10 text-[#34D399] border border-[#059669]/20">
                    Mode B: Supply Chain Engine
                  </span>
                  <span className="text-xs font-mono text-[#FBBF24]">Disclosed Simulation</span>
                </div>
                <h3 className="text-2xl font-bold text-white mb-3">Product Inventory Planning</h3>
                <p className="text-sm text-[#94A3B8] leading-relaxed mb-6">
                  Clearly labeled illustrative 25-SKU catalog demonstrating how macro store demand run-rates translate into executable purchase orders and stockout buffers.
                </p>

                <div className="space-y-3 border-t border-[#222933] pt-5 text-xs">
                  <div className="flex items-start gap-2.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#059669] mt-1.5 shrink-0" />
                    <div>
                      <strong className="text-white">Catalog Structure:</strong> 25 retail products across 5 categories (Beverages, Dairy, Bakery, Pantry, Snacks).
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#059669] mt-1.5 shrink-0" />
                    <div>
                      <strong className="text-white">Operational Math:</strong> Dynamic safety stock (<code className="text-[#34D399]">SS = z × σ_L</code>), Reorder Point (<code className="text-[#34D399]">ROP = d × L + SS</code>), and EOQ batching.
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#059669] mt-1.5 shrink-0" />
                    <div>
                      <strong className="text-white">Disclosed Scope:</strong> Explicitly segregated from ML training; RetailIQ refuses to fabricate fake barcode transactions and claim they are trained models.
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-[#222933]/60 flex items-center justify-between text-xs text-[#94A3B8]">
                <span>Algorithms: EOQ, Safety Buffer, Lead-Time ROP</span>
                <span className="text-[#FBBF24] font-semibold">Operational Sandbox</span>
              </div>
            </div>
          </div>

          {/* Academic Honesty Callout Banner & Preprocessing Spec Trigger */}
          <div className="p-6 rounded-2xl bg-[#14181D]/60 border border-[#10B981]/30 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="flex items-start gap-3 max-w-3xl">
              <div className="w-8 h-8 rounded-lg bg-[#10B981]/10 text-[#10B981] flex items-center justify-center shrink-0 mt-0.5">
                <svg className="w-4 h-4 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
                  <path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <div className="text-xs text-[#94A3B8] leading-relaxed">
                <strong className="text-white block mb-0.5">Why This Architectural Separation Matters:</strong>
                The Rossmann dataset contains aggregate store-level daily revenue, not itemized SKU barcode transactions. Many projects fabricate fake product sales and falsely claim their ML model predicted them. RetailIQ preserves rigorous academic honesty: Store revenue is real ML; SKU replenishment is explicit algorithmic planning.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowSpecModal(true)}
              className="px-5 py-2.5 rounded-xl text-xs font-semibold text-white bg-[#222933] hover:bg-[#10B981] transition-all inline-flex items-center gap-2 shrink-0 cursor-pointer"
            >
              <svg className="w-3.5 h-3.5 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
                <path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <span>Read Data Preprocessing Spec</span>
              <svg className="w-3.5 h-3.5 fill-none stroke-current stroke-2" viewBox="0 0 24 24"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
            </button>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------- */}
      {/* 7. BENTO GRID ARCHITECTURE SHOWCASE */}
      {/* ------------------------------------------------------------- */}
      <section id="features" className="py-20 bg-[#101418]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#10B981] mb-2">Engineered for Reliability</h2>
            <h3 className="text-3xl sm:text-4xl font-extrabold text-white">Full-Stack Production Intelligence</h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-7 rounded-2xl bg-[#14181D] border border-[#222933] flex flex-col justify-between glass-card-hover">
              <div>
                <div className="w-10 h-10 rounded-xl bg-[#10B981]/10 text-[#10B981] flex items-center justify-center mb-5">
                  <svg className="w-5 h-5 fill-none stroke-current stroke-2" viewBox="0 0 24 24"><path d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                </div>
                <h4 className="text-lg font-bold text-white mb-2">Recursive Multi-Step ML</h4>
                <p className="text-sm text-[#94A3B8] leading-relaxed">
                  Strictly chronological recursive inference prevents future-value target leakage, feeding predicted lags into expanding horizons.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-[#222933] text-xs font-semibold text-[#34D399]">
                Validated on 42-day origin
              </div>
            </div>

            <div className="p-7 rounded-2xl bg-[#14181D] border border-[#222933] flex flex-col justify-between glass-card-hover">
              <div>
                <div className="w-10 h-10 rounded-xl bg-[#059669]/10 text-[#059669] flex items-center justify-center mb-5">
                  <svg className="w-5 h-5 fill-none stroke-current stroke-2" viewBox="0 0 24 24"><path d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
                </div>
                <h4 className="text-lg font-bold text-white mb-2">Continuous Calendar Parity</h4>
                <p className="text-sm text-[#94A3B8] leading-relaxed">
                  Daily date reconstruction accounts for Sunday closures and refurbishment periods, guaranteeing true 7-day calendar alignment.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-[#222933] text-xs font-semibold text-[#34D399]">
                100.0000% mathematical parity
              </div>
            </div>

            <div className="p-7 rounded-2xl bg-[#14181D] border border-[#222933] flex flex-col justify-between glass-card-hover">
              <div>
                <div className="w-10 h-10 rounded-xl bg-[#34D399]/10 text-[#34D399] flex items-center justify-center mb-5">
                  <svg className="w-5 h-5 fill-none stroke-current stroke-2" viewBox="0 0 24 24"><path d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                </div>
                <h4 className="text-lg font-bold text-white mb-2">Live Currency Engine</h4>
                <p className="text-sm text-[#94A3B8] leading-relaxed">
                  Real numerical currency conversion across canonical INR (₹) and USD ($) powered by Reserve Bank of India reference benchmark rates.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-[#222933] text-xs font-semibold text-[#34D399]">
                Canonical INR Ground Truth Preserved
              </div>
            </div>

            <div className="p-7 rounded-2xl bg-[#14181D] border border-[#222933] flex flex-col justify-between glass-card-hover">
              <div>
                <div className="w-10 h-10 rounded-xl bg-[#FBBF24]/10 text-[#FBBF24] flex items-center justify-center mb-5">
                  <svg className="w-5 h-5 fill-none stroke-current stroke-2" viewBox="0 0 24 24"><path d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"/></svg>
                </div>
                <h4 className="text-lg font-bold text-white mb-2">Replenishment Watchlist</h4>
                <p className="text-sm text-[#94A3B8] leading-relaxed">
                  Dynamic safety stock calculation, automated reorder flags, and supplier lead-time buffers to eliminate inventory stockouts.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-[#222933] text-xs font-semibold text-[#FBBF24]">
                Stockout Prevention Engine
              </div>
            </div>

            <div className="p-7 rounded-2xl bg-[#14181D] border border-[#222933] flex flex-col justify-between glass-card-hover">
              <div>
                <div className="w-10 h-10 rounded-xl bg-[#10B981]/10 text-[#10B981] flex items-center justify-center mb-5">
                  <svg className="w-5 h-5 fill-none stroke-current stroke-2" viewBox="0 0 24 24"><path d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01"/></svg>
                </div>
                <h4 className="text-lg font-bold text-white mb-2">Dual SaaS Design System</h4>
                <p className="text-sm text-[#94A3B8] leading-relaxed">
                  Switch dynamically between "Modern Tech SaaS" (Obsidian & Electric Blue) and "Nature Premium" (Warm Slate & Deep Emerald).
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-[#222933] text-xs font-semibold text-[#34D399]">
                Consistent Design Tokens
              </div>
            </div>

            <div className="p-7 rounded-2xl bg-[#14181D] border border-[#222933] flex flex-col justify-between glass-card-hover">
              <div>
                <div className="w-10 h-10 rounded-xl bg-[#059669]/10 text-[#059669] flex items-center justify-center mb-5">
                  <svg className="w-5 h-5 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
                    <path d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                  </svg>
                </div>
                <h4 className="text-lg font-bold text-white mb-2">Model Explainability & Feature Drivers</h4>
                <p className="text-sm text-[#94A3B8] leading-relaxed">
                  Interpretable feature attribution isolating 7-day cyclicality, promotional lift multipliers (+18.4%), and holiday lead-time pulses to ensure transparent, accountable predictions.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-[#222933] text-xs font-semibold text-[#059669]">
                Gini & Permutation Importance Verified
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------- */}
      {/* 9. INTERACTIVE ARCHITECTURE & AUDIT FAQ DRAWER */}
      {/* ------------------------------------------------------------- */}
      <section id="faq" className="py-20 bg-[#101418] border-t border-[#222933]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#10B981] mb-2">Technical Rigor & Transparency</h2>
            <h3 className="text-3xl font-extrabold text-white">Frequently Addressed Audit Questions</h3>
          </div>

          <div className="space-y-4">
            {faqs.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={idx}
                  className="rounded-xl border border-[#222933] bg-[#14181D] overflow-hidden transition-all"
                >
                  <button
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full py-4 px-6 text-left flex items-center justify-between text-white font-semibold text-sm hover:text-[#10B981] transition-colors"
                  >
                    <span>{faq.q}</span>
                    <svg
                      className={`w-4 h-4 shrink-0 transition-transform duration-200 ${isOpen ? "rotate-180 text-[#10B981]" : "text-[#94A3B8]"}`}
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-4 text-xs text-[#94A3B8] leading-relaxed border-t border-[#222933]/60 pt-3">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------- */}
      {/* 10. CALL TO ACTION & FOOTER */}
      {/* ------------------------------------------------------------- */}
      <footer className="py-16 bg-[#0C0E12] border-t border-[#222933] text-center">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white mb-4">
            Experience the RetailIQ Platform Live
          </h2>
          <p className="text-sm text-[#94A3B8] mb-8 max-w-xl mx-auto">
            Explore interactive forecasting, multi-store demand run-rates, and inventory replenishment in the RetailIQ SaaS dashboard.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-12">
            <Link
              href="/dashboard"
              className="px-8 py-3.5 rounded-xl font-semibold text-white bg-gradient-to-r from-[#10B981] to-[#059669] hover:brightness-110 shadow-lg shadow-[#10B981]/30 transition-all"
            >
              Launch Interactive Dashboard
            </Link>
            <a
              href="https://github.com/jitendra88242/RetailIQ.git"
              target="_blank"
              rel="noreferrer"
              className="px-8 py-3.5 rounded-xl font-semibold text-[#E8ECF6] bg-[#14181D] border border-[#222933] hover:border-[#10B981]/40 transition-all"
            >
              View GitHub Repository
            </a>
          </div>

          <div className="pt-8 border-t border-[#222933]/60 text-xs text-[#94A3B8] space-y-2">
            <div>
              <strong>RetailIQ</strong> — Smart Retail Management & AI-Powered Business Intelligence Platform
            </div>
            <div>
              Academic Project: Retail Sales Forecasting Using Machine Learning and Time Series Models (B.Tech CSE - AIML)
            </div>
            <div className="text-[11px] text-[#64748B]">
              Audited & Verified in November 2026 • 74 Automated Tests Passing • Zero Target Leakage Guaranteed
            </div>
          </div>
        </div>
      </footer>

      {/* ------------------------------------------------------------- */}
      {/* MODAL 1: C1 FORECASTING BENCHMARK & AUDIT REPORT MODAL */}
      {/* ------------------------------------------------------------- */}
      {showAuditModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-fade-in"
          onClick={() => setShowAuditModal(false)}
        >
          <div
            className="max-w-3xl w-full max-h-[88vh] overflow-y-auto bg-[#101418] border border-[#222933] rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6 relative my-auto text-left"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-[#222933] pb-4">
              <div>
                <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-[#34D399]/10 text-[#34D399] border border-[#34D399]/20 mb-2">
                  AUDITED & RATIFIED BENCHMARK PROTOCOL
                </div>
                <h3 className="text-xl sm:text-2xl font-extrabold text-white">
                  C1 Corrected Forecasting Benchmark Audit
                </h3>
                <p className="text-xs text-[#94A3B8] mt-1">
                  Evaluation on 370 open trading observations across 10 Rossmann stores under strict zero-leakage conditions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAuditModal(false)}
                className="w-8 h-8 rounded-lg bg-[#14181D] border border-[#222933] text-[#94A3B8] hover:text-white hover:border-[#10B981] flex items-center justify-center transition-all cursor-pointer shrink-0"
              >
                <svg className="w-4 h-4 fill-none stroke-current stroke-2" viewBox="0 0 24 24"><path d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            {/* Section 1: Executive Summary */}
            <div className="space-y-2 text-xs leading-relaxed text-[#94A3B8]">
              <h4 className="text-sm font-bold text-white uppercase tracking-wider">1. Forensic Finding & Methodology Correction</h4>
              <p>
                Prior to the C1 audit, positional groupby shifts on datasets with dropped Sundays caused <code className="text-[#34D399]">sales_lag_7</code> to sample Day <code className="text-[#34D399]">D-8</code> instead of same-weekday <code className="text-[#34D399]">D-7</code> (0% calendar parity). In recursive inference, calendar-day lookups for missing dates defaulted to earliest-history fallbacks (<code className="text-[#F87171]">16.22% fallback rate</code>).
              </p>
              <p>
                The C1 correction reconstructed a continuous 9,420-row daily calendar grid (<code className="text-[#34D399]">freq=&quot;D&quot;</code>), classified Store 20&apos;s 184 unrecorded days as unknown/missing (preventing zero-sales fabrication), and established 100% calendar lag parity.
              </p>
            </div>

            {/* Section 2: Before vs After Metric Shifts */}
            <div>
              <h4 className="text-sm font-bold text-white uppercase tracking-wider mb-2.5">2. Before vs. After C1 Audit Metric Comparison</h4>
              <div className="overflow-x-auto rounded-xl border border-[#222933] bg-[#14181D]/60">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#222933] bg-[#0C0E12]/80 text-[#94A3B8] uppercase tracking-wider text-[10px]">
                      <th className="py-2.5 px-4 font-semibold">Evaluation Dimension</th>
                      <th className="py-2.5 px-4 font-semibold text-[#F87171]">Pre-C1 Pipeline</th>
                      <th className="py-2.5 px-4 font-semibold text-[#34D399]">C1 Corrected Pipeline</th>
                      <th className="py-2.5 px-4 font-semibold">Audit Impact</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#222933]/60 text-[#E8ECF6]">
                    <tr>
                      <td className="py-2.5 px-4 font-medium">Lag-7 Calendar Alignment</td>
                      <td className="py-2.5 px-4 text-[#F87171] font-mono">0.00% (Day D-8)</td>
                      <td className="py-2.5 px-4 text-[#34D399] font-mono font-bold">100.00% Exact</td>
                      <td className="py-2.5 px-4 text-[#34D399]">Full parity restored</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 font-medium">Recursive Fallback Rate</td>
                      <td className="py-2.5 px-4 text-[#F87171] font-mono">16.22% Stale</td>
                      <td className="py-2.5 px-4 text-[#34D399] font-mono font-bold">0.00% Zero-Stale</td>
                      <td className="py-2.5 px-4 text-[#34D399]">Pure recursive rollout</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 font-medium">HGB Fixed-Origin WAPE</td>
                      <td className="py-2.5 px-4 text-[#F87171] font-mono">10.97% WAPE</td>
                      <td className="py-2.5 px-4 text-[#34D399] font-mono font-bold">8.46% (Tuned) / 8.84% (Base)</td>
                      <td className="py-2.5 px-4 text-[#34D399]">18.0% error reduction</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 font-medium">Volume-Weighted Accuracy</td>
                      <td className="py-2.5 px-4 text-[#F87171] font-mono">89.03%</td>
                      <td className="py-2.5 px-4 text-[#34D399] font-mono font-bold">91.54% (Tuned)</td>
                      <td className="py-2.5 px-4 text-[#34D399]">Operates in 85–95% target</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 font-medium">Explained Variance (R²)</td>
                      <td className="py-2.5 px-4 text-[#94A3B8] font-mono">0.8597</td>
                      <td className="py-2.5 px-4 text-[#34D399] font-mono font-bold">0.8882</td>
                      <td className="py-2.5 px-4 text-[#34D399]">+2.85 pts variance explained</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 font-medium">Future Target Leakage</td>
                      <td className="py-2.5 px-4 text-[#34D399] font-mono">0.00% Verified</td>
                      <td className="py-2.5 px-4 text-[#34D399] font-mono font-bold">0.00% Guaranteed</td>
                      <td className="py-2.5 px-4 text-[#34D399]">Zero ground-truth peeking</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Section 3: Official Fixed-Origin Benchmark Table */}
            <div>
              <h4 className="text-sm font-bold text-white uppercase tracking-wider mb-2.5">3. Audited Fixed-Origin 42-Day Leaderboard</h4>
              <div className="overflow-x-auto rounded-xl border border-[#222933] bg-[#14181D]/60">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#222933] bg-[#0C0E12]/80 text-[#94A3B8] uppercase tracking-wider text-[10px]">
                      <th className="py-2 px-3">Rank & Model</th>
                      <th className="py-2 px-3">Accuracy</th>
                      <th className="py-2 px-3">WAPE</th>
                      <th className="py-2 px-3">MAE ({CURRENCY_SYMBOLS[activeCurrency]})</th>
                      <th className="py-2 px-3">RMSE ({CURRENCY_SYMBOLS[activeCurrency]})</th>
                      <th className="py-2 px-3">R²</th>
                      <th className="py-2 px-3">Bias ({CURRENCY_SYMBOLS[activeCurrency]})</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#222933]/60 text-[#E8ECF6]">
                    {FIXED_ORIGIN_MODELS.map((m) => (
                      <tr
                        key={m.rank}
                        className={m.isLeader ? "bg-[#10B981]/10 font-semibold" : m.isHeuristic ? "text-[#94A3B8]" : ""}
                      >
                        <td className={`py-2 px-3 ${m.isLeader ? "text-[#34D399]" : m.isHeuristic ? "italic" : ""}`}>
                          {m.rank}. {m.name}
                        </td>
                        <td className={`py-2 px-3 ${m.isLeader ? "text-[#34D399]" : m.isHeuristic ? "text-[#FBBF24]" : ""}`}>
                          {m.accuracy}
                        </td>
                        <td className={`py-2 px-3 ${m.isLeader ? "text-[#34D399]" : m.isHeuristic ? "text-[#FBBF24]" : ""}`}>
                          {m.wape}
                        </td>
                        <td className="py-2 px-3">{convertVal(m.maeINR)}</td>
                        <td className="py-2 px-3">{convertVal(m.rmseINR)}</td>
                        <td className="py-2 px-3">{m.r2}</td>
                        <td className={`py-2 px-3 ${m.isLeader ? "text-[#34D399]" : m.isHeuristic ? "text-[#FBBF24]" : ""}`}>
                          +{convertVal(m.biasINR)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="pt-4 border-t border-[#222933] flex flex-col sm:flex-row items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  const auditContent = `# RetailIQ — C1 Corrected Forecasting Benchmark Report\n\n- Holdout: 370 Open Trading Days across 10 Stores (2015-06-19 to 2015-07-31)\n- Origin: 2015-06-18 (Fixed-Origin Multi-Step Rollout, 42 Days)\n- Model Leader: HistGradientBoosting (Tuned) — WAPE: 8.46%, Accuracy: 91.54%, MAE: ₹52,339.59 ($562.79), RMSE: ₹71,427.46 ($768.04), R²: 0.8882\n- Base HGB: WAPE: 8.84%, Accuracy: 91.16%, MAE: ₹54,718.58 ($588.37), RMSE: ₹77,947.12 ($838.14), R²: 0.8669\n- Random Forest: WAPE: 10.56%, Accuracy: 89.44%, MAE: ₹65,356.34 ($702.76), RMSE: ₹96,353.61 ($1,036.06), R²: 0.7966\n- Same-Weekday Baseline: WAPE: 21.64%, Accuracy: 78.36%, MAE: ₹133,888.58 ($1,439.66), RMSE: ₹181,630.83 ($1,953.02), R²: 0.2772\n- Calendar Parity: 100.00% verified\n- Target Leakage: 0.00% verified\n- Store 20 Policy: Categorized as unknown/missing, zero synthetic rows fabricated.\n- Currency Engine: Canonical Base INR (₹) at fixed reference conversion rate (1 USD = ₹93; historical 1 EUR = ₹90.25 conversion).`;
                  downloadMarkdown("RetailIQ_C1_CORRECTED_BENCHMARK_REPORT.md", auditContent);
                }}
                className="w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-semibold text-white bg-[#14181D] border border-[#222933] hover:border-[#10B981] transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <svg className="w-4 h-4 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
                  <path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                <span>Download Report Markdown (.md)</span>
              </button>

              <button
                type="button"
                onClick={() => setShowAuditModal(false)}
                className="w-full sm:w-auto px-5 py-2 rounded-xl text-xs font-semibold text-white bg-[#10B981] hover:bg-[#3D6CE5] transition-all cursor-pointer"
              >
                Close Audit Report
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL 2: DATA PREPROCESSING & CALENDAR RECONSTRUCTION SPEC */}
      {/* ------------------------------------------------------------- */}
      {showSpecModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-fade-in"
          onClick={() => setShowSpecModal(false)}
        >
          <div
            className="max-w-3xl w-full max-h-[88vh] overflow-y-auto bg-[#101418] border border-[#222933] rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6 relative my-auto text-left"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-[#222933] pb-4">
              <div>
                <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-[#10B981]/10 text-[#10B981] border border-[#10B981]/20 mb-2">
                  DATA INTEGRITY SPECIFICATION SPEC-C1-01
                </div>
                <h3 className="text-xl sm:text-2xl font-extrabold text-white">
                  Continuous Calendar Reconstruction & Preprocessing Spec
                </h3>
                <p className="text-xs text-[#94A3B8] mt-1">
                  Standardized preprocessing protocol, calendar parity rules, and missing data classification.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSpecModal(false)}
                className="w-8 h-8 rounded-lg bg-[#14181D] border border-[#222933] text-[#94A3B8] hover:text-white hover:border-[#10B981] flex items-center justify-center transition-all cursor-pointer shrink-0"
              >
                <svg className="w-4 h-4 fill-none stroke-current stroke-2" viewBox="0 0 24 24"><path d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            {/* Section 1: Continuous Calendar Grid Architecture */}
            <div className="space-y-3 text-xs leading-relaxed text-[#94A3B8]">
              <h4 className="text-sm font-bold text-white uppercase tracking-wider">1. Continuous Daily Calendar Grid (freq=&quot;D&quot;)</h4>
              <p>
                To avoid positional lag skew caused by variable trading calendars and holiday closures, RetailIQ reconstructs a continuous daily date index for each store spanning exactly 942 days (<code className="text-[#34D399]">2013-01-01</code> to <code className="text-[#34D399]">2015-07-31</code>), yielding a cohort total of 9,420 calendar records.
              </p>
              <div className="p-3.5 rounded-xl bg-[#14181D] border border-[#222933] space-y-2">
                <div className="flex items-start gap-2">
                  <span className="text-[#34D399] font-bold">✓</span>
                  <div>
                    <strong className="text-white">Confirmed Closed Days:</strong> Sundays and state/school holidays where <code className="text-[#34D399]">Open == 0</code> are recorded with <code className="text-[#34D399]">Sales = 0.0</code> and <code className="text-[#34D399]">Customers = 0</code>.
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <span className="text-[#34D399] font-bold">✓</span>
                  <div>
                    <strong className="text-white">Store 20 Missing Window Policy:</strong> Store 20 has 184 unrecorded calendar days in H2 2014. These are classified as <code className="text-[#34D399]">unknown_missing</code>. The system never fabricates zero-sales values. Observations with unobserved lag history are excluded from training via clean drops.
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <span className="text-[#34D399] font-bold">✓</span>
                  <div>
                    <strong className="text-white">42-Day Validation Holdout:</strong> All 420 store-date observations in the holdout are 100% confirmed, observed records in raw Rossmann data.
                  </div>
                </div>
              </div>
            </div>

            {/* Section 2: Lag Feature Calendar Parity */}
            <div className="space-y-2 text-xs leading-relaxed text-[#94A3B8]">
              <h4 className="text-sm font-bold text-white uppercase tracking-wider">2. Exact Calendar-Day Arithmetic</h4>
              <p>
                All lag features (<code className="text-[#34D399]">sales_lag_1, 7, 14, 21, 28</code>) are computed by explicit calendar-day offsets (<code className="text-[#34D399]">date - pd.Timedelta(days=k)</code>) rather than positional index shifts (<code className="text-[#F87171]">.shift(k)</code>). This guarantees 100.00% calendar lag alignment.
              </p>
            </div>

            {/* Section 3: Two Distinct Data Modes */}
            <div className="space-y-2 text-xs leading-relaxed text-[#94A3B8]">
              <h4 className="text-sm font-bold text-white uppercase tracking-wider">3. Segregated Data Modes Disclosure</h4>
              <p>
                <strong className="text-white">Mode A (Store ML):</strong> Genuine Rossmann econometric sales records across 10 stores, validating machine learning algorithms against real retail volatility.<br />
                <strong className="text-white">Mode B (Inventory Sandbox):</strong> Disclosed 25-SKU simulation providing unit-level operations (safety stock, lead times, EOQ, reorder triggers) without pretending synthetic product barcodes were trained by ML.
              </p>
            </div>

            {/* Modal Actions */}
            <div className="pt-4 border-t border-[#222933] flex flex-col sm:flex-row items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  const specContent = `# RetailIQ — C1 Data Preprocessing & Calendar Reconstruction Specification\n\n- Scope: 10 Rossmann Cohort Stores (942 Days: 2013-01-01 to 2015-07-31)\n- Total Grid Rows: 9,420 continuous daily calendar records (freq="D")\n- Confirmed Closures: Open=0, Sales=0, Customers=0\n- Store 20 Missing Policy: 184 days (H2 2014) classified as observation_status="unknown_missing"\n- Validation Window: 2015-06-19 to 2015-07-31 (42 Days, 370 open trading observations)\n- Feature Lags: Computed via exact calendar offsets (pd.Timedelta), achieving 100% calendar parity\n- Target Leakage: 0.00% across multi-step recursive rollout\n- Segregated Data Modes: Store Revenue ML (Rossmann genuine) vs 25-SKU Inventory Planning (disclosed illustrative simulation).`;
                  downloadMarkdown("RetailIQ_DATA_PREPROCESSING_SPEC.md", specContent);
                }}
                className="w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-semibold text-white bg-[#14181D] border border-[#222933] hover:border-[#10B981] transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <svg className="w-4 h-4 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
                  <path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                <span>Download Spec Markdown (.md)</span>
              </button>

              <button
                type="button"
                onClick={() => setShowSpecModal(false)}
                className="w-full sm:w-auto px-5 py-2 rounded-xl text-xs font-semibold text-white bg-[#10B981] hover:bg-[#3D6CE5] transition-all cursor-pointer"
              >
                Close Specification
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
