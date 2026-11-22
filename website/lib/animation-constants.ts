/**
 * RetailIQ Soft Rise Entrance Animation Constants
 * Calibrated against Layers.to Soft Rise Entrance for analytics:
 * https://layers.to/layers/cmwkl0y7i001bpa0qgrs4nvvi-soft-rise-entrance-for-analytics
 */

export const ANIMATION_TIMINGS = {
  // Cards entrance: opacity 0 -> 1, translateY 16px -> 0, ~550ms
  cardDurationMs: 550,
  cardStaggerMs: 60,
  cardEasing: "cubic-bezier(0.22, 1, 0.36, 1)",

  // Vertical chart bars: rise from baseline 0 -> actual height
  barDurationMs: 1100,
  barStaggerMs: 35,
  barEasing: "cubic-bezier(0.4, 0, 0.2, 1)",

  // Horizontal product progress bars: width 0% -> target%
  productBarDurationMs: 850,
  productBarStaggerMs: 90,
  productBarEasing: "cubic-bezier(0.22, 1, 0.36, 1)",

  // Text / Axis labels fade in
  textFadeDurationMs: 450,
  textFadeDelayMs: 200,
  textFadeEasing: "cubic-bezier(0.22, 1, 0.36, 1)",

  // Value change transition (for currency / store / horizon toggles)
  valueTransitionMs: 300,
  valueTransitionEasing: "cubic-bezier(0.4, 0, 0.2, 1)",
} as const;
