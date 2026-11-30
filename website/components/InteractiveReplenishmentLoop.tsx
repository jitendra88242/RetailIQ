"use client";

import React, { useState } from "react";
import Link from "next/link";

export type LoopStage = "understand" | "forecast" | "optimize";

interface StageInfo {
  id: LoopStage;
  number: string;
  shortTitle: string;
  title: string;
  tagline: string;
  summary: string;
  bullets: string[];
  metrics: { label: string; value: string }[];
}

const STAGES: StageInfo[] = [
  {
    id: "understand",
    number: "01",
    shortTitle: "UNDERSTAND",
    title: "Calendar & Seasonality",
    tagline: "See the real rhythm of your sales without the noise.",
    summary:
      "Every retail shop has natural rhythms — busy weekends, quiet Tuesdays, and closed holidays. RetailIQ automatically factors in your exact opening schedule, cleans up holiday distortions, and aligns past weeks so you're always comparing true like-for-like demand.",
    bullets: [
      "Automatic Sunday and holiday closure accounting",
      "Identifies payday and weekend shopping spikes",
      "Eliminates distorted day-to-day comparisons",
    ],
    metrics: [
      { label: "Calendar Lag Parity", value: "100.0%" },
      { label: "Weekday Cadence", value: "Exact D-7" },
    ],
  },
  {
    id: "forecast",
    number: "02",
    shortTitle: "FORECAST",
    title: "Demand Prediction",
    tagline: "Know what will sell weeks before it happens.",
    summary:
      "Stop guessing how much inventory you'll need. RetailIQ projects up to 42 days of expected daily demand across your products, learning from past trends and seasonal rushes without peeking ahead or overfitting.",
    bullets: [
      "42-day forward projections with 91.5% accuracy",
      "Learns from promotional sales and seasonal rushes",
      "Zero complex formulas or manual spreadsheets",
    ],
    metrics: [
      { label: "Model Accuracy", value: "91.54%" },
      { label: "Autonomous Horizon", value: "42 Days" },
    ],
  },
  {
    id: "optimize",
    number: "03",
    shortTitle: "OPTIMIZE",
    title: "Stockout Risk & Replenishment",
    tagline: "Restock the right items at the right time — automatically.",
    summary:
      "Never lose a customer to an empty shelf again. RetailIQ pairs your forecast with your suppliers' lead times and safety stock levels, automatically calculating your reorder point and drafting purchase orders when it's time to restock.",
    bullets: [
      "Dynamic safety stock buffers against delivery delays",
      "Automatic reorder triggers before shelves go empty",
      "One-click purchase order drafts ready for suppliers",
    ],
    metrics: [
      { label: "Stockout Protection", value: "95% Level" },
      { label: "Order Generation", value: "1-Click PO" },
    ],
  },
];

// Helper to calculate SVG donut arc path
function polarToCartesian(centerX: number, centerY: number, radius: number, angleInDegrees: number) {
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180.0;
  return {
    x: centerX + radius * Math.cos(angleInRadians),
    y: centerY + radius * Math.sin(angleInRadians),
  };
}

function createDonutSegment(
  cx: number,
  cy: number,
  rInner: number,
  rOuter: number,
  startAngle: number,
  endAngle: number
) {
  const startOuter = polarToCartesian(cx, cy, rOuter, endAngle);
  const endOuter = polarToCartesian(cx, cy, rOuter, startAngle);
  const startInner = polarToCartesian(cx, cy, rInner, endAngle);
  const endInner = polarToCartesian(cx, cy, rInner, startAngle);

  const arcSweep = endAngle - startAngle <= 180 ? "0" : "1";

  return [
    "M", startOuter.x, startOuter.y,
    "A", rOuter, rOuter, 0, arcSweep, 0, endOuter.x, endOuter.y,
    "L", endInner.x, endInner.y,
    "A", rInner, rInner, 0, arcSweep, 1, startInner.x, startInner.y,
    "Z"
  ].join(" ");
}

export default function InteractiveReplenishmentLoop() {
  const [activeStage, setActiveStage] = useState<LoopStage>("understand");

  const current = STAGES.find((s) => s.id === activeStage) || STAGES[0];
  const currentIndex = STAGES.findIndex((s) => s.id === activeStage);

  const nextStage = () => {
    const nextIdx = (currentIndex + 1) % STAGES.length;
    setActiveStage(STAGES[nextIdx].id);
  };

  const prevStage = () => {
    const prevIdx = (currentIndex - 1 + STAGES.length) % STAGES.length;
    setActiveStage(STAGES[prevIdx].id);
  };

  // Three segment angles with 6deg gap between them (120deg per slice)
  // Segment 1 (Understand): 3° to 117°
  // Segment 2 (Forecast): 123° to 237°
  // Segment 3 (Optimize): 243° to 357°
  const segments: { id: LoopStage; start: number; end: number; textAngle: number }[] = [
    { id: "understand", start: 3, end: 117, textAngle: 60 },
    { id: "forecast", start: 123, end: 237, textAngle: 180 },
    { id: "optimize", start: 243, end: 357, textAngle: 300 },
  ];

  return (
    <div className="w-full">
      {/* Mobile Step Pills (< 768px) */}
      <div className="flex md:hidden items-center justify-between gap-1.5 p-1 rounded-xl bg-[#14181D] border border-[#222933] mb-6">
        {STAGES.map((s) => {
          const isActive = activeStage === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setActiveStage(s.id)}
              className={`flex-1 py-2 px-2 text-xs font-semibold rounded-lg transition-all text-center cursor-pointer ${
                isActive
                  ? "bg-[#10B981] text-white shadow-sm"
                  : "text-[#94A3B8] hover:text-white"
              }`}
            >
              <span className="block text-[10px] opacity-75">{s.number}</span>
              <span>{s.shortTitle}</span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left Column: Dynamic Plain-Language Explanation Panel */}
        <div className="lg:col-span-6 space-y-6">
          <div className="p-7 sm:p-8 rounded-2xl bg-[#14181D] border border-[#222933] shadow-xl relative overflow-hidden transition-all duration-300">
            {/* Ambient verdant accent glow */}
            <div className="absolute top-0 right-0 w-48 h-48 bg-[#10B981]/5 rounded-bl-full pointer-events-none blur-2xl" />

            {/* Header pill badge & counter */}
            <div className="flex items-center justify-between mb-4">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold tracking-wider uppercase bg-[#10B981]/10 text-[#34D399] border border-[#10B981]/25">
                <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] animate-pulse" />
                Step {current.number} of 03 • {current.shortTitle}
              </span>
              <span className="text-xs font-mono text-[#64748B]">
                {currentIndex + 1} / 3
              </span>
            </div>

            {/* Main Stage Title & Tagline */}
            <h4 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight mb-2">
              {current.title}
            </h4>
            <p className="text-sm sm:text-base font-medium text-[#34D399] mb-4">
              {current.tagline}
            </p>

            {/* Plain business explanation */}
            <p className="text-sm text-[#94A3B8] leading-relaxed mb-6">
              {current.summary}
            </p>

            {/* Takeaways list with emerald checks */}
            <div className="space-y-2.5 mb-6 pt-5 border-t border-[#222933]">
              {current.bullets.map((b, i) => (
                <div key={i} className="flex items-start gap-2.5 text-xs sm:text-sm text-[#E2E8F0]">
                  <span className="w-4 h-4 rounded-full bg-[#10B981]/15 text-[#34D399] flex items-center justify-center shrink-0 mt-0.5 text-xs font-bold">
                    ✓
                  </span>
                  <span>{b}</span>
                </div>
              ))}
            </div>

            {/* Micro metrics card */}
            <div className="grid grid-cols-2 gap-3 pt-5 border-t border-[#222933]">
              {current.metrics.map((m, i) => (
                <div key={i} className="p-3 rounded-xl bg-[#0C0E12] border border-[#222933]">
                  <div className="text-[11px] text-[#64748B] font-medium uppercase tracking-wider">{m.label}</div>
                  <div className="text-lg font-bold text-white mt-0.5">{m.value}</div>
                </div>
              ))}
            </div>

            {/* Prev / Next controls */}
            <div className="mt-6 pt-5 border-t border-[#222933] flex items-center justify-between">
              <button
                type="button"
                onClick={prevStage}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#94A3B8] hover:text-white hover:bg-[#1E2630] border border-transparent hover:border-[#2B3542] transition-all cursor-pointer"
              >
                ← Previous
              </button>
              <div className="flex items-center gap-1.5">
                {STAGES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setActiveStage(s.id)}
                    className={`w-2 h-2 rounded-full transition-all cursor-pointer ${
                      activeStage === s.id ? "w-6 bg-[#10B981]" : "bg-[#2B3542] hover:bg-[#475569]"
                    }`}
                    aria-label={`Jump to stage ${s.number}`}
                  />
                ))}
              </div>
              {activeStage === "optimize" ? (
                <Link
                  href="/demo"
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-[#10B981] to-[#059669] hover:brightness-110 transition-all shadow-sm cursor-pointer"
                >
                  <span>Explore Interactive Dashboard →</span>
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={nextStage}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#10B981] hover:bg-[#059669] transition-all shadow-sm cursor-pointer"
                >
                  Next Step →
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Circular Interactive Segmented Diagram */}
        <div className="lg:col-span-6 flex flex-col items-center justify-center">
          <div className="relative w-full max-w-[380px] aspect-square flex items-center justify-center">
            <svg
              viewBox="0 0 360 360"
              className="w-full h-full select-none"
              role="tablist"
              aria-label="Replenishment intelligence loop stages"
            >
              <defs>
                <filter id="emeraldGlow" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="8" result="blur" />
                  <feComposite in="SourceGraphic" in2="blur" operator="over" />
                </filter>
              </defs>

              {/* Background circular guide ring */}
              <circle
                cx="180"
                cy="180"
                r="150"
                fill="none"
                stroke="#1B222A"
                strokeWidth="1"
                strokeDasharray="4,4"
              />

              {/* 3 Interactive Clickable Donut Segments */}
              {segments.map((seg, idx) => {
                const stage = STAGES[idx];
                const isActive = activeStage === seg.id;
                const pathData = createDonutSegment(180, 180, 88, 148, seg.start, seg.end);
                const labelPos = polarToCartesian(180, 180, 118, seg.textAngle);

                return (
                  <g
                    key={seg.id}
                    role="tab"
                    aria-selected={isActive}
                    tabIndex={0}
                    onClick={() => setActiveStage(seg.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setActiveStage(seg.id);
                      } else if (e.key === "ArrowRight") {
                        e.preventDefault();
                        nextStage();
                      } else if (e.key === "ArrowLeft") {
                        e.preventDefault();
                        prevStage();
                      }
                    }}
                    className="cursor-pointer transition-transform duration-200 focus:outline-none"
                    style={{
                      transformOrigin: "180px 180px",
                      transform: isActive ? "scale(1.03)" : "scale(1)",
                    }}
                  >
                    {/* Segment Arc Path */}
                    <path
                      d={pathData}
                      fill={isActive ? "#10B981" : "#14181D"}
                      fillOpacity={isActive ? 0.22 : 0.9}
                      stroke={isActive ? "#10B981" : "#242C35"}
                      strokeWidth={isActive ? 2.5 : 1}
                      filter={isActive ? "url(#emeraldGlow)" : undefined}
                      className="transition-all duration-300 hover:stroke-[#34D399] hover:fill-[#1E2630]"
                    />

                    {/* Step Number & Label */}
                    <text
                      x={labelPos.x}
                      y={labelPos.y - 7}
                      textAnchor="middle"
                      fill={isActive ? "#34D399" : "#64748B"}
                      fontSize="10"
                      fontWeight="bold"
                      fontFamily="monospace"
                      letterSpacing="1"
                    >
                      {stage.number}
                    </text>
                    <text
                      x={labelPos.x}
                      y={labelPos.y + 9}
                      textAnchor="middle"
                      fill={isActive ? "#FFFFFF" : "#94A3B8"}
                      fontSize="11.5"
                      fontWeight={isActive ? "700" : "600"}
                      letterSpacing="0.5"
                    >
                      {stage.shortTitle}
                    </text>
                  </g>
                );
              })}

              {/* Central Hub Circle */}
              <circle
                cx="180"
                cy="180"
                r="72"
                fill="#0C0E12"
                stroke="#242C35"
                strokeWidth="1.5"
              />

              {/* Subtle inner emerald pulse on active stage */}
              <circle
                cx="180"
                cy="180"
                r="64"
                fill="#10B981"
                fillOpacity="0.06"
              />

              {/* Central Content */}
              <g transform="translate(180, 180)" textAnchor="middle">
                {/* Loop Icon / Circular Arrow Graphic */}
                <path
                  d="M -12 -18 A 22 22 0 1 1 16 -12"
                  fill="none"
                  stroke="#10B981"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <polygon points="16,-18 20,-10 12,-11" fill="#10B981" />

                <text y="6" fill="#F1F5F9" fontSize="13" fontWeight="bold" letterSpacing="0.5">
                  RETAILIQ
                </text>
                <text y="22" fill="#64748B" fontSize="9" fontWeight="600" letterSpacing="1" className="uppercase">
                  Closed Loop
                </text>
              </g>
            </svg>

            {/* Subtle rotating circular dashed border indicator */}
            <div className="absolute inset-0 rounded-full border border-dashed border-[#10B981]/20 pointer-events-none" />
          </div>

          {/* Interactive Hint Underneath Diagram */}
          <div className="mt-4 flex items-center gap-2 text-xs text-[#64748B]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
            <span>Click any segment to explore each stage of the loop</span>
          </div>
        </div>
      </div>
    </div>
  );
}
