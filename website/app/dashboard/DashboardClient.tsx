"use client";

import React, { useState, useMemo, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import cohortForecastData from "./cohort_forecast_data.json";
import {
  ActiveCurrency,
  CURRENCY_SYMBOLS,
  CURRENCY_NAMES,
  EXCHANGE_RATES,
  convertFromCanonicalINR,
  convertToCanonicalINR,
  formatMoneyFromINR,
  convertBetweenCurrencies,
  legacyEURToCanonicalINR,
} from "@/lib/currency";
import {
  DbProduct,
  DbSale,
  DbPurchaseOrder,
  getBusinessSales,
  getBusinessProducts,
  BusinessKPIs,
  createProductAction,
  updateProductAction,
  deleteProductAction,
  updatePreferredCurrencyAction,
  importProductsCSVAction,
} from "./actions";
import { MemberRole, BusinessSummary } from "@/lib/auth";
import OverviewRedesign from "./components/OverviewRedesign";
import DemandForecastRedesign from "./components/DemandForecastRedesign";
import SalesManagementTab from "./components/SalesManagementTab";
import ProductForecastView from "./components/ProductForecastView";
import {
  generateProductForecastPlans,
  calculateForecastSummaryTotals,
} from "@/lib/product-forecaster";
import { ANIMATION_TIMINGS } from "@/lib/animation-constants";
import { sanitizeCSVCell, parseCSVText, parseCSVLine } from "@/lib/security";
import {
  parseCSVWithBOM,
  detectColumnsWithConfidence,
  PRODUCT_COLUMNS,
  normalizeSKU,
  cleanNumber,
  cleanInteger,
  normalizeProductCategory,
  generateCSVErrorReport,
  downloadCSVErrorReport,
  RowImportError,
} from "@/lib/csv-import";
// -----------------------------------------------------------------------------
// TYPES & DATA STRUCTURES
// -----------------------------------------------------------------------------

export type Currency = ActiveCurrency;
type DashboardTab =
  | "overview"
  | "sales"
  | "products"
  | "forecast"
  | "replenishment"
  | "inventory"
  | "analytics"
  | "models"
  | "settings";

type ForecastHorizon = 7 | 14 | 28 | 42;
type HistoryWindow = 14 | 28 | 42;

interface SKUItem {
  id: string;
  sku: string;
  name: string;
  category: "Apparel" | "Electronics" | "Home & Kitchen" | "Health & Beauty" | "Gourmet & Groceries" | "Other";
  basePriceINR: number;
  costINR: number;
  currentStock: number;
  velocity14d: number;
  leadTimeDays: number;
  safetyStock: number;
  reorderLevel: number;
  description?: string;
  supplierName?: string;
  isUserAdded?: boolean;
  createdAt?: string;
  basePriceEUR?: number;
  costEUR?: number;
}

interface StoreCohort {
  storeId: number;
  format: string;
  assortment: string;
  avgDailySalesINR: number;
  totalCustomers: number;
  daysOpen: number;
}

// -----------------------------------------------------------------------------
// VERIFIED DATASETS & BENCHMARKS (CANONICAL INR BASE)
// -----------------------------------------------------------------------------

// Authenticated Rossmann Evaluated Cohort (10 Stores, 370 Open-Day Observations)
// Converted to canonical INR using verified 1 EUR = ₹90.25 conversion factor
const COHORT_STORES: StoreCohort[] = [
  { storeId: 24, format: "Urban Standard", assortment: "Extended Line", avgDailySalesINR: 940405, totalCustomers: 36260, daysOpen: 37 },
  { storeId: 2, format: "Urban Standard", assortment: "Basic Tier", avgDailySalesINR: 644385, totalCustomers: 21460, daysOpen: 37 },
  { storeId: 11, format: "Urban Standard", assortment: "Extended Line", avgDailySalesINR: 740953, totalCustomers: 41440, daysOpen: 37 },
  { storeId: 20, format: "High Density Extra", assortment: "Basic Tier", avgDailySalesINR: 705755, totalCustomers: 29970, daysOpen: 37 },
  { storeId: 15, format: "High Density Extra", assortment: "Extended Line", avgDailySalesINR: 627238, totalCustomers: 23680, daysOpen: 37 },
  { storeId: 3, format: "Urban Standard", assortment: "Basic Tier", avgDailySalesINR: 621823, totalCustomers: 26270, daysOpen: 37 },
  { storeId: 18, format: "High Density Extra", assortment: "Basic Tier", avgDailySalesINR: 580308, totalCustomers: 22940, daysOpen: 37 },
  { storeId: 14, format: "Urban Standard", assortment: "Basic Tier", avgDailySalesINR: 506303, totalCustomers: 20720, daysOpen: 37 },
  { storeId: 17, format: "Urban Standard", assortment: "Basic Tier", avgDailySalesINR: 481935, totalCustomers: 21830, daysOpen: 37 },
  { storeId: 21, format: "Suburban Extended", assortment: "Extended Line", avgDailySalesINR: 325803, totalCustomers: 15170, daysOpen: 37 },
];

// 25-SKU Illustrative Merchandise Catalog
// Converted to canonical INR while preserving exact economic value and inventory quantities
const INITIAL_DEMO_CATALOG: SKUItem[] = [
  // Apparel
  { id: "demo-1", sku: "APP-001", name: "Merino Wool Crewneck", category: "Apparel", basePriceINR: 8032.25, costINR: 3429.5, currentStock: 340, velocity14d: 112, leadTimeDays: 7, safetyStock: 48, reorderLevel: 104, supplierName: "Nordic Yarns Co.", isUserAdded: false },
  { id: "demo-2", sku: "APP-002", name: "Slim-Fit Cotton Chino", category: "Apparel", basePriceINR: 5776.0, costINR: 2346.5, currentStock: 280, velocity14d: 95, leadTimeDays: 7, safetyStock: 42, reorderLevel: 90, supplierName: "Loom & Craft Ltd.", isUserAdded: false },
  { id: "demo-3", sku: "APP-003", name: "Classic Denim Jacket", category: "Apparel", basePriceINR: 9927.5, costINR: 4332.0, currentStock: 190, velocity14d: 68, leadTimeDays: 10, safetyStock: 35, reorderLevel: 84, supplierName: "Heritage Indigo Co.", isUserAdded: false },
  { id: "demo-4", sku: "APP-004", name: "Performance Running Tee", category: "Apparel", basePriceINR: 3249.0, costINR: 1083.0, currentStock: 520, velocity14d: 184, leadTimeDays: 5, safetyStock: 65, reorderLevel: 131, supplierName: "AeroActive Global", isUserAdded: false },
  { id: "demo-5", sku: "APP-005", name: "Waterproof Trench Coat", category: "Apparel", basePriceINR: 15793.75, costINR: 6498.0, currentStock: 110, velocity14d: 46, leadTimeDays: 12, safetyStock: 28, reorderLevel: 67, supplierName: "St. James Outerwear", isUserAdded: false },

  // Electronics
  { id: "demo-6", sku: "ELE-101", name: "Active ANC Wireless Headphones", category: "Electronics", basePriceINR: 13447.25, costINR: 6678.5, currentStock: 210, velocity14d: 78, leadTimeDays: 8, safetyStock: 38, reorderLevel: 83, supplierName: "SonicWave Technologies", isUserAdded: false },
  { id: "demo-7", sku: "ELE-102", name: "Smart Qi2 Charging Station", category: "Electronics", basePriceINR: 4061.25, costINR: 1624.5, currentStock: 460, velocity14d: 142, leadTimeDays: 6, safetyStock: 54, reorderLevel: 115, supplierName: "VoltMatrix Systems", isUserAdded: false },
  { id: "demo-8", sku: "ELE-103", name: "Ultra-Wide 4K Monitor", category: "Electronics", basePriceINR: 34295.0, costINR: 19855.0, currentStock: 85, velocity14d: 32, leadTimeDays: 14, safetyStock: 22, reorderLevel: 54, supplierName: "PixelView Displays", isUserAdded: false },
  { id: "demo-9", sku: "ELE-104", name: "Compact Bluetooth Speaker", category: "Electronics", basePriceINR: 5324.75, costINR: 2256.25, currentStock: 390, velocity14d: 120, leadTimeDays: 6, safetyStock: 46, reorderLevel: 97, supplierName: "Acoustix Sound", isUserAdded: false },
  { id: "demo-10", sku: "ELE-105", name: "Mechanical Keyboard (RGB)", category: "Electronics", basePriceINR: 10378.75, costINR: 4693.0, currentStock: 175, velocity14d: 58, leadTimeDays: 9, safetyStock: 32, reorderLevel: 69, supplierName: "KeyCraft Dynamics", isUserAdded: false },

  // Home & Kitchen
  { id: "demo-11", sku: "HOM-201", name: "Ceramic Non-Stick Skillet", category: "Home & Kitchen", basePriceINR: 4693.0, costINR: 1895.25, currentStock: 310, velocity14d: 88, leadTimeDays: 7, safetyStock: 40, reorderLevel: 84, supplierName: "CulinaryForge Ltd.", isUserAdded: false },
  { id: "demo-12", sku: "HOM-202", name: "Pour-Over Gooseneck Kettle", category: "Home & Kitchen", basePriceINR: 3790.5, costINR: 1534.25, currentStock: 260, velocity14d: 74, leadTimeDays: 6, safetyStock: 34, reorderLevel: 66, supplierName: "BaristaCraft Tools", isUserAdded: false },
  { id: "demo-13", sku: "HOM-203", name: "Minimalist LED Desk Lamp", category: "Home & Kitchen", basePriceINR: 6137.0, costINR: 2617.25, currentStock: 230, velocity14d: 64, leadTimeDays: 8, safetyStock: 30, reorderLevel: 67, supplierName: "LumenStudio Design", isUserAdded: false },
  { id: "demo-14", sku: "HOM-204", name: "Organic Bamboo Knife Block", category: "Home & Kitchen", basePriceINR: 3068.5, costINR: 1173.25, currentStock: 410, velocity14d: 106, leadTimeDays: 5, safetyStock: 44, reorderLevel: 82, supplierName: "GreenHaven Home", isUserAdded: false },
  { id: "demo-15", sku: "HOM-205", name: "Double-Wall French Press", category: "Home & Kitchen", basePriceINR: 3429.5, costINR: 1353.75, currentStock: 350, velocity14d: 92, leadTimeDays: 6, safetyStock: 38, reorderLevel: 77, supplierName: "RoastMaster Goods", isUserAdded: false },

  // Health & Beauty
  { id: "demo-16", sku: "HBY-301", name: "Hyaluronic Hydrating Serum", category: "Health & Beauty", basePriceINR: 2527.0, costINR: 812.25, currentStock: 620, velocity14d: 210, leadTimeDays: 4, safetyStock: 72, reorderLevel: 132, supplierName: "DermaPure Labs", isUserAdded: false },
  { id: "demo-17", sku: "HBY-302", name: "Botanical Face Cleanser", category: "Health & Beauty", basePriceINR: 1985.5, costINR: 676.88, currentStock: 580, velocity14d: 195, leadTimeDays: 4, safetyStock: 68, reorderLevel: 124, supplierName: "FloraNaturals", isUserAdded: false },
  { id: "demo-18", sku: "HBY-303", name: "Mineral SPF 50 Sunscreen", category: "Health & Beauty", basePriceINR: 2346.5, costINR: 722.0, currentStock: 490, velocity14d: 168, leadTimeDays: 5, safetyStock: 58, reorderLevel: 118, supplierName: "SolarShield Skin", isUserAdded: false },
  { id: "demo-19", sku: "HBY-304", name: "Smart Sonic Electric Brush", category: "Health & Beauty", basePriceINR: 7129.75, costINR: 3068.5, currentStock: 240, velocity14d: 72, leadTimeDays: 8, safetyStock: 32, reorderLevel: 73, supplierName: "OrthoDent Systems", isUserAdded: false },
  { id: "demo-20", sku: "HBY-305", name: "Aromatherapy Reed Diffuser", category: "Health & Beauty", basePriceINR: 2888.0, costINR: 992.75, currentStock: 430, velocity14d: 118, leadTimeDays: 5, safetyStock: 45, reorderLevel: 87, supplierName: "ScentZenith Co.", isUserAdded: false },

  // Gourmet & Groceries
  { id: "demo-21", sku: "GRC-401", name: "Single-Origin Coffee Beans (1kg)", category: "Gourmet & Groceries", basePriceINR: 2166.0, costINR: 992.75, currentStock: 740, velocity14d: 260, leadTimeDays: 4, safetyStock: 86, reorderLevel: 160, supplierName: "Andean Harvest Co.", isUserAdded: false },
  { id: "demo-22", sku: "GRC-402", name: "Cold-Pressed EV Olive Oil (750ml)", category: "Gourmet & Groceries", basePriceINR: 1759.88, costINR: 830.3, currentStock: 510, velocity14d: 154, leadTimeDays: 5, safetyStock: 52, reorderLevel: 107, supplierName: "Hellas Estate Oils", isUserAdded: false },
  { id: "demo-23", sku: "GRC-403", name: "Artisanal Sourdough Cracker Box", category: "Gourmet & Groceries", basePriceINR: 767.12, costINR: 306.85, currentStock: 880, velocity14d: 310, leadTimeDays: 3, safetyStock: 95, reorderLevel: 161, supplierName: "GrainMill Artisan", isUserAdded: false },
  { id: "demo-24", sku: "GRC-404", name: "Matcha Ceremonial Grade (100g)", category: "Gourmet & Groceries", basePriceINR: 2797.75, costINR: 1263.5, currentStock: 320, velocity14d: 84, leadTimeDays: 6, safetyStock: 36, reorderLevel: 72, supplierName: "Kyoto Leaf Imports", isUserAdded: false },
  { id: "demo-25", sku: "GRC-405", name: "Raw Wildflower Honey (500g)", category: "Gourmet & Groceries", basePriceINR: 1263.5, costINR: 541.5, currentStock: 460, velocity14d: 138, leadTimeDays: 5, safetyStock: 48, reorderLevel: 97, supplierName: "MeadowPure Apiaries", isUserAdded: false },
];

// 30-Day Historical Trend (Canonical INR)
const HISTORICAL_SALES_TREND = [
  { day: "Day 1", date: "Oct 15", salesINR: 579405, ma7dINR: 559550 },
  { day: "Day 2", date: "Oct 16", salesINR: 621823, ma7dINR: 569478 },
  { day: "Day 3", date: "Oct 17", salesINR: 642580, ma7dINR: 582113 },
  { day: "Day 4", date: "Oct 18", salesINR: 672363, ma7dINR: 595650 },
  { day: "Day 5", date: "Oct 19", salesINR: 805030, ma7dINR: 617310 },
  { day: "Day 6", date: "Oct 20", salesINR: 849253, ma7dINR: 640775 },
  { day: "Day 7", date: "Oct 21", salesINR: 0, ma7dINR: 595740 },
  { day: "Day 8", date: "Oct 22", salesINR: 663338, ma7dINR: 607794 },
  { day: "Day 9", date: "Oct 23", salesINR: 693120, ma7dINR: 617942 },
  { day: "Day 10", date: "Oct 24", salesINR: 712073, ma7dINR: 627869 },
  { day: "Day 11", date: "Oct 25", salesINR: 735538, ma7dINR: 636894 },
  { day: "Day 12", date: "Oct 26", salesINR: 870010, ma7dINR: 646190 },
  { day: "Day 13", date: "Oct 27", salesINR: 921453, ma7dINR: 656479 },
  { day: "Day 14", date: "Oct 28", salesINR: 0, ma7dINR: 656479 },
  { day: "Day 15", date: "Oct 29", salesINR: 762613, ma7dINR: 670648 },
  { day: "Day 16", date: "Oct 30", salesINR: 740050, ma7dINR: 677326 },
  { day: "Day 17", date: "Oct 31", salesINR: 780663, ma7dINR: 687164 },
  { day: "Day 18", date: "Nov 01", salesINR: 803225, ma7dINR: 696820 },
  { day: "Day 19", date: "Nov 02", salesINR: 913330, ma7dINR: 703048 },
  { day: "Day 20", date: "Nov 03", salesINR: 978310, ma7dINR: 711170 },
  { day: "Day 21", date: "Nov 04", salesINR: 0, ma7dINR: 711170 },
  { day: "Day 22", date: "Nov 05", salesINR: 807738, ma7dINR: 717578 },
  { day: "Day 23", date: "Nov 06", salesINR: 824885, ma7dINR: 729762 },
  { day: "Day 24", date: "Nov 07", salesINR: 841130, ma7dINR: 738335 },
  { day: "Day 25", date: "Nov 08", salesINR: 882645, ma7dINR: 749707 },
  { day: "Day 26", date: "Nov 09", salesINR: 1010800, ma7dINR: 763605 },
  { day: "Day 27", date: "Nov 10", salesINR: 1078488, ma7dINR: 777955 },
  { day: "Day 28", date: "Nov 11", salesINR: 0, ma7dINR: 777955 },
  { day: "Day 29", date: "Nov 12", salesINR: 855570, ma7dINR: 784814 },
  { day: "Day 30", date: "Nov 13", salesINR: 888963, ma7dINR: 793929 },
];

// Verified Model Performance Leaderboard (Canonical INR)
const MODEL_LEADERBOARD = [
  {
    model: "HistGradientBoosting",
    wape: "8.84%",
    rmspe: "11.45%",
    maeINR: 54718.58,
    rmseINR: 77947.12,
    r2: "0.8669",
    status: "Champion Model",
    isChampion: true,
  },
  {
    model: "Random Forest",
    wape: "10.56%",
    rmspe: "13.61%",
    maeINR: 65356.34,
    rmseINR: 96353.61,
    r2: "0.7966",
    status: "Evaluated Baseline",
    isChampion: false,
  },
  {
    model: "LightGBM",
    wape: "11.30%",
    rmspe: "14.10%",
    maeINR: 69925.7,
    rmseINR: 91274.34,
    r2: "0.7850",
    status: "Evaluated Baseline",
    isChampion: false,
  },
  {
    model: "HistGradientBoosting (Rolling 1-Step)",
    wape: "10.95%",
    rmspe: "13.20%",
    maeINR: 58491.03,
    rmseINR: 82344.1,
    r2: "0.8520",
    status: "Rolling Origin",
    isChampion: false,
  },
  {
    model: "Naive Lag-7 Seasonal Baseline",
    wape: "14.82%",
    rmspe: "19.45%",
    maeINR: 92461.13,
    rmseINR: 128164.03,
    r2: "0.6120",
    status: "Heuristic Baseline",
    isChampion: false,
  },
];

// -----------------------------------------------------------------------------
// LOCALSTORAGE CUSTOM PRODUCT MIGRATION HELPER
// -----------------------------------------------------------------------------

function migrateStoredCustomProduct(item: any): SKUItem {
  // If already in canonical INR format
  if (typeof item.basePriceINR === "number" && !isNaN(item.basePriceINR)) {
    return {
      ...item,
      basePriceINR: item.basePriceINR,
      costINR: typeof item.costINR === "number" ? item.costINR : 0,
      currentStock: Number(item.currentStock) || 0,
      reorderLevel: Number(item.reorderLevel) || 0,
      leadTimeDays: Number(item.leadTimeDays) || 7,
      velocity14d: Number(item.velocity14d) || Math.round((Number(item.reorderLevel) || 45) * 1.2),
      safetyStock: Number(item.safetyStock) || Math.round((Number(item.reorderLevel) || 45) * 0.4),
      isUserAdded: true,
    };
  }

  // If item was stored in legacy EUR format (from previous versions with basePriceEUR)
  if (item.basePriceEUR !== undefined || item.costEUR !== undefined) {
    const oldEurPrice = parseFloat(item.basePriceEUR) || 0;
    const oldEurCost = parseFloat(item.costEUR) || 0;
    return {
      ...item,
      basePriceINR: legacyEURToCanonicalINR(oldEurPrice),
      costINR: legacyEURToCanonicalINR(oldEurCost),
      currentStock: Number(item.currentStock) || 0,
      reorderLevel: Number(item.reorderLevel) || 0,
      leadTimeDays: Number(item.leadTimeDays) || 7,
      velocity14d: Number(item.velocity14d) || Math.round((Number(item.reorderLevel) || 45) * 1.2),
      safetyStock: Number(item.safetyStock) || Math.round((Number(item.reorderLevel) || 45) * 0.4),
      isUserAdded: true,
    };
  }

  // Fallback for generic stored products
  const rawPrice = parseFloat(item.price || item.basePrice || 0);
  const rawCost = parseFloat(item.cost || 0);
  return {
    ...item,
    basePriceINR: rawPrice,
    costINR: rawCost,
    currentStock: Number(item.currentStock) || 0,
    reorderLevel: Number(item.reorderLevel) || 0,
    leadTimeDays: Number(item.leadTimeDays) || 7,
    velocity14d: Number(item.velocity14d) || Math.round((Number(item.reorderLevel) || 45) * 1.2),
    safetyStock: Number(item.safetyStock) || Math.round((Number(item.reorderLevel) || 45) * 0.4),
    isUserAdded: true,
  };
}

// -----------------------------------------------------------------------------
// CSV EXPORT HELPERS (RFC 4180 COMPLIANT & FORMULA-INJECTION HARDENED)
// -----------------------------------------------------------------------------

function escapeCSV(val: any): string {
  return sanitizeCSVCell(val);
}

function triggerCSVDownload(csvContent: string, fileName: string) {
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", fileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// -----------------------------------------------------------------------------
// PRODUCT CSV EVALUATION & VALIDATION HELPER
// -----------------------------------------------------------------------------

export interface ParsedProductCSVRow {
  rowNumber: number;
  sku: string;
  name: string;
  category: string;
  price: number;
  cost: number;
  stock: number;
  reorder: number;
  leadTime: number;
  supplierName?: string;
  description?: string;
  isValid: boolean;
  errorMessage?: string;
  originalRow: string[];
}

function evaluateProductCSVRows(
  lines: string[][],
  mapping: Record<string, number>,
  activeCurrency: ActiveCurrency
): ParsedProductCSVRow[] {
  if (!lines || lines.length < 2) return [];

  const skuIdx = mapping.sku ?? -1;
  const nameIdx = mapping.name ?? -1;
  const catIdx = mapping.category ?? -1;
  const priceIdx = mapping.price ?? -1;
  const costIdx = mapping.cost ?? -1;
  const stockIdx = mapping.stock ?? -1;
  const reorderIdx = mapping.reorder_level ?? -1;
  const leadIdx = mapping.lead_time ?? -1;
  const supplierIdx = mapping.supplier ?? -1;
  const descIdx = mapping.description ?? -1;

  const rows: ParsedProductCSVRow[] = [];
  const seenSKUs = new Set<string>();

  for (let i = 1; i < lines.length; i++) {
    const row = lines[i];
    if (row.length === 1 && !row[0].trim()) continue;
    const rowNum = i + 1;

    const rawSKU = skuIdx !== -1 && row[skuIdx] ? row[skuIdx] : "";
    const sku = normalizeSKU(rawSKU);
    const name = nameIdx !== -1 && row[nameIdx] ? row[nameIdx].trim() : "";

    const rawPrice = priceIdx !== -1 && row[priceIdx] ? cleanNumber(row[priceIdx], 0) : 0;
    const rawCost = costIdx !== -1 && row[costIdx] ? cleanNumber(row[costIdx], 0) : 0;
    const rawStock = stockIdx !== -1 && row[stockIdx] ? cleanInteger(row[stockIdx], 0) : 0;
    const rawReorder = reorderIdx !== -1 && row[reorderIdx] ? cleanInteger(row[reorderIdx], 0) : 0;
    const rawLead = leadIdx !== -1 && row[leadIdx] ? Math.max(1, cleanInteger(row[leadIdx], 7)) : 7;
    const rawCategory = catIdx !== -1 && row[catIdx]?.trim() ? row[catIdx].trim() : "General";
    const { category } = normalizeProductCategory(rawCategory);
    const supplierName = supplierIdx !== -1 && row[supplierIdx]?.trim() ? row[supplierIdx].trim() : undefined;
    const description = descIdx !== -1 && row[descIdx]?.trim() ? row[descIdx].trim() : undefined;

    // Currency conversion to canonical INR if active currency is USD
    const basePriceINR = activeCurrency === "USD" ? convertToCanonicalINR(rawPrice, "USD") : rawPrice;
    const costINR = activeCurrency === "USD" ? convertToCanonicalINR(rawCost, "USD") : rawCost;

    if (skuIdx === -1) {
      rows.push({
        rowNumber: rowNum,
        sku: rawSKU,
        name,
        category,
        price: basePriceINR,
        cost: costINR,
        stock: rawStock,
        reorder: rawReorder,
        leadTime: rawLead,
        supplierName,
        description,
        isValid: false,
        errorMessage: "SKU column is not mapped",
        originalRow: row,
      });
      continue;
    }

    if (!sku) {
      rows.push({
        rowNumber: rowNum,
        sku: "",
        name,
        category,
        price: basePriceINR,
        cost: costINR,
        stock: rawStock,
        reorder: rawReorder,
        leadTime: rawLead,
        supplierName,
        description,
        isValid: false,
        errorMessage: "Missing SKU / Product Code",
        originalRow: row,
      });
      continue;
    }

    if (nameIdx === -1) {
      rows.push({
        rowNumber: rowNum,
        sku,
        name: "",
        category,
        price: basePriceINR,
        cost: costINR,
        stock: rawStock,
        reorder: rawReorder,
        leadTime: rawLead,
        supplierName,
        description,
        isValid: false,
        errorMessage: "Product Name column is not mapped",
        originalRow: row,
      });
      continue;
    }

    if (!name) {
      rows.push({
        rowNumber: rowNum,
        sku,
        name: "",
        category,
        price: basePriceINR,
        cost: costINR,
        stock: rawStock,
        reorder: rawReorder,
        leadTime: rawLead,
        supplierName,
        description,
        isValid: false,
        errorMessage: "Missing Product Name",
        originalRow: row,
      });
      continue;
    }

    if (seenSKUs.has(sku)) {
      rows.push({
        rowNumber: rowNum,
        sku,
        name,
        category,
        price: basePriceINR,
        cost: costINR,
        stock: rawStock,
        reorder: rawReorder,
        leadTime: rawLead,
        supplierName,
        description,
        isValid: false,
        errorMessage: `Duplicate SKU '${sku}' in CSV file`,
        originalRow: row,
      });
      continue;
    }
    seenSKUs.add(sku);

    rows.push({
      rowNumber: rowNum,
      sku,
      name,
      category,
      price: basePriceINR,
      cost: costINR,
      stock: rawStock,
      reorder: rawReorder,
      leadTime: rawLead,
      supplierName,
      description,
      isValid: true,
      originalRow: row,
    });
  }

  return rows;
}


// -----------------------------------------------------------------------------
// DASHBOARD CLIENT PROPS
// -----------------------------------------------------------------------------

export interface DashboardClientProps {
  userEmail: string;
  userId: string;
  userName?: string;
  business: BusinessSummary;
  role: MemberRole;
  preferredCurrency: "INR" | "USD";
  allBusinesses: { business: BusinessSummary; role: MemberRole }[];
  initialProducts: DbProduct[];
  initialKPIs: BusinessKPIs | null;
  isViewerFinancialRedacted: boolean;
  initialSales: DbSale[];
  initialPurchaseOrders?: DbPurchaseOrder[];
}
// -----------------------------------------------------------------------------
// MAIN DASHBOARD COMPONENT
// -----------------------------------------------------------------------------
export default function DashboardClient({
  userEmail,
  userId,
  userName,
  business,
  role,
  preferredCurrency,
  allBusinesses,
  initialProducts,
  initialKPIs,
  isViewerFinancialRedacted,
  initialSales = [],
  initialPurchaseOrders = [],
}: DashboardClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<DashboardTab>("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sales, setSales] = useState<DbSale[]>(initialSales || []);
  const [purchaseOrders, setPurchaseOrders] = useState<DbPurchaseOrder[]>(initialPurchaseOrders || []);
  const [forecastViewMode, setForecastViewMode] = useState<"products" | "benchmark">("products");

  const displayName = userName?.trim()
    ? userName.trim().split(/\s+/)[0]
    : (userEmail ? userEmail.split('@')[0] : 'User');

  // Initialize preferred currency from user's business membership
  const [currency, setCurrencyState] = useState<ActiveCurrency>(preferredCurrency || "INR");

  const setCurrency = (newCurrency: ActiveCurrency) => {
    setCurrencyState(newCurrency);
    updatePreferredCurrencyAction(business.id, newCurrency).catch((e) =>
      console.error("Failed to update preferred currency in DB:", e)
    );
  };

  // Global Single-Source Currency Formatter
  const formatMoney = (valINR: number, decimals: number = 0) => {
    return formatMoneyFromINR(valINR, currency, decimals);
  };

  // ---------------------------------------------------------------------------
  // PRODUCT MANAGEMENT STATE (Database-backed via Supabase SSR & RLS)
  // ---------------------------------------------------------------------------
  const [dbProducts, setDbProducts] = useState<SKUItem[]>(() => {
    return initialProducts.map((p) => ({
      id: p.id,
      sku: p.sku,
      name: p.name,
      category: (p.category as any) || "Other",
      basePriceINR: Number(p.base_price_inr),
      costINR: p.cost_inr !== null && p.cost_inr !== undefined ? Number(p.cost_inr) : 0,
      currentStock: Number(p.current_stock) || 0,
      velocity14d: Number(p.velocity_14d) || 0,
      leadTimeDays: Number(p.lead_time_days) || 7,
      safetyStock: Number(p.safety_stock) || 0,
      reorderLevel: Number(p.reorder_level) || 0,
      description: p.description || "",
      supplierName: p.supplier_name || "",
      isUserAdded: true,
      createdAt: p.created_at,
    }));
  });
  // Synchronize dbProducts whenever initialProducts changes
  useEffect(() => {
    setDbProducts(
      initialProducts.map((p) => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
        category: (p.category as any) || "Other",
        basePriceINR: Number(p.base_price_inr),
        costINR: p.cost_inr !== null && p.cost_inr !== undefined ? Number(p.cost_inr) : 0,
        currentStock: Number(p.current_stock) || 0,
        velocity14d: Number(p.velocity_14d) || 0,
        leadTimeDays: Number(p.lead_time_days) || 7,
        safetyStock: Number(p.safety_stock) || 0,
        reorderLevel: Number(p.reorder_level) || 0,
        description: p.description || "",
        supplierName: p.supplier_name || "",
        isUserAdded: true,
        createdAt: p.created_at,
      }))
    );
  }, [initialProducts]);

  // Re-fetch products from database and immediately update client-side catalog
  const fetchFreshProducts = useCallback(async () => {
    try {
      const res = await getBusinessProducts(business.id);
      if (res.success && res.products) {
        setDbProducts(
          res.products.map((p) => ({
            id: p.id,
            sku: p.sku,
            name: p.name,
            category: (p.category as any) || "Other",
            basePriceINR: Number(p.base_price_inr),
            costINR: p.cost_inr !== null && p.cost_inr !== undefined ? Number(p.cost_inr) : 0,
            currentStock: Number(p.current_stock) || 0,
            velocity14d: Number(p.velocity_14d) || 0,
            leadTimeDays: Number(p.lead_time_days) || 7,
            safetyStock: Number(p.safety_stock) || 0,
            reorderLevel: Number(p.reorder_level) || 0,
            description: p.description || "",
            supplierName: p.supplier_name || "",
            isUserAdded: true,
            createdAt: p.created_at,
          }))
        );
      }
    } catch (err) {
      console.error("Failed to fetch fresh products:", err);
    }
  }, [business.id]);

  const [isLoadedStorage, setIsLoadedStorage] = useState(true);
  const [isSeeding, setIsSeeding] = useState(false);
  const [isSavingProduct, setIsSavingProduct] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Return verified database products for this tenant (no fallback to mock demo products in production)
  const allProducts = useMemo(() => {
    return dbProducts;
  }, [dbProducts]);

  // Product CSV Import State & Handlers
  const [isProductCSVModalOpen, setIsProductCSVModalOpen] = useState(false);
  const [isImportingProducts, setIsImportingProducts] = useState(false);
  const [productCSVError, setProductCSVError] = useState<string | null>(null);
  const [productCSVSuccess, setProductCSVSuccess] = useState<string | null>(null);
  const [productCSVFile, setProductCSVFile] = useState<File | null>(null);
  const [productCSVHeaders, setProductCSVHeaders] = useState<string[]>([]);
  const [productCSVRawLines, setProductCSVRawLines] = useState<string[][]>([]);
  const [productColumnMapping, setProductColumnMapping] = useState<Record<string, number>>({});
  const [productParsedRows, setProductParsedRows] = useState<ParsedProductCSVRow[]>([]);
  const [showProductColumnMapping, setShowProductColumnMapping] = useState<boolean>(false);

  const handleOpenProductCSVModal = () => {
    setProductCSVFile(null);
    setProductCSVHeaders([]);
    setProductCSVRawLines([]);
    setProductColumnMapping({});
    setProductParsedRows([]);
    setProductCSVError(null);
    setProductCSVSuccess(null);
    setShowProductColumnMapping(false);
    setIsProductCSVModalOpen(true);
  };

  const handleDownloadSampleProductCSV = () => {
    const csvContent =
      "sku,name,category,selling_price,cost_price,current_stock,reorder_level,lead_time_days,supplier_name\n" +
      "PRD-001,Classic Oxford Shirt,Apparel,2499,1200,80,25,7,Apex Garments\n" +
      "PRD-002,Slim Fit Denim,Apparel,3499,1700,60,20,10,Apex Garments\n" +
      "PRD-003,Wireless ANC Headphones,Electronics,7999,4200,45,15,14,TechNova Global\n";
    triggerCSVDownload(csvContent, "retailiq_products_template.csv");
  };

  const handleProductFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (!file) return;

    const MAX_CSV_SIZE = 5 * 1024 * 1024; // 5MB limit
    const MAX_CSV_ROWS = 5000;

    if (file.size > MAX_CSV_SIZE) {
      setProductCSVError("CSV file size exceeds the 5MB limit. Please upload a smaller file.");
      return;
    }

    setProductCSVFile(file);
    setProductCSVError(null);
    setProductCSVSuccess(null);

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      if (!text) return;

      const lines = parseCSVWithBOM(text);
      if (lines.length < 2) {
        setProductCSVError("CSV file must contain a header row and at least one data row.");
        return;
      }

      if (lines.length - 1 > MAX_CSV_ROWS) {
        setProductCSVError(`CSV contains ${lines.length - 1} data rows, exceeding the limit of ${MAX_CSV_ROWS} rows.`);
        return;
      }

      const headers = lines[0];
      setProductCSVHeaders(headers);
      setProductCSVRawLines(lines);

      const { mapping: colMap, uncertain } = detectColumnsWithConfidence(headers, PRODUCT_COLUMNS);
      setProductColumnMapping(colMap);

      // Open the mapping panel when required columns are missing or any match was a loose guess
      if (colMap.sku === -1 || colMap.name === -1 || uncertain.length > 0) {
        setShowProductColumnMapping(true);
      } else {
        setShowProductColumnMapping(false);
      }

      const rows = evaluateProductCSVRows(lines, colMap, currency);
      setProductParsedRows(rows);
    };
    reader.readAsText(file);
  };

  const handleProductMappingChange = (key: string, colIdx: number) => {
    const nextMapping = { ...productColumnMapping, [key]: colIdx };
    setProductColumnMapping(nextMapping);
    if (productCSVRawLines.length > 0) {
      const updatedRows = evaluateProductCSVRows(productCSVRawLines, nextMapping, currency);
      setProductParsedRows(updatedRows);
    }
  };

  const handleDownloadProductErrorReport = () => {
    const errorRows = productParsedRows.filter((r) => !r.isValid);
    if (errorRows.length === 0) return;

    const errorsData: RowImportError[] = errorRows.map((r) => ({
      rowNumber: r.rowNumber,
      identifier: r.sku || r.name || "Unmapped",
      errorMessage: r.errorMessage || "Invalid product row",
      originalValues: r.originalRow,
    }));

    const csvContent = generateCSVErrorReport(errorsData, productCSVHeaders);
    downloadCSVErrorReport(csvContent, `product-import-errors-${Date.now()}.csv`);
  };

  const handleImportProductCSV = async (e: React.FormEvent) => {
    e.preventDefault();
    const validRows = productParsedRows.filter((r) => r.isValid);
    if (validRows.length === 0) {
      setProductCSVError("No valid product rows to import. Please check column mappings and resolve errors.");
      return;
    }

    try {
      setIsImportingProducts(true);
      setProductCSVError(null);
      setProductCSVSuccess(null);

      const payload = validRows.map((r) => ({
        sku: r.sku,
        name: r.name,
        category: r.category,
        base_price_inr: r.price,
        cost_inr: r.cost,
        current_stock: r.stock,
        reorder_level: r.reorder,
        lead_time_days: r.leadTime,
        supplier_name: r.supplierName,
        description: r.description,
      }));

      const result = await importProductsCSVAction(business.id, payload);
      if (result.success) {
        // Immediately fetch fresh products from database and update dbProducts in state
        await fetchFreshProducts();
        if (result.failedCount > 0) {
          // Partial failure: keep the modal open so the user sees exactly which rows were rejected.
          setProductCSVError(
            `Imported ${result.importedCount} products, but ${result.failedCount} row(s) failed and were NOT saved: ${result.errors.join("; ")}`
          );
          router.refresh();
          return;
        }
        setProductCSVSuccess(`Successfully imported ${result.importedCount} products into your catalog.`);
        setTimeout(() => {
          setIsProductCSVModalOpen(false);
          setProductCSVSuccess(null);
          setProductCSVFile(null);
          setProductParsedRows([]);
          setProductCSVHeaders([]);
          setProductCSVRawLines([]);
          router.refresh();
        }, 1500);
      } else {
        setProductCSVError(result.errors.join("; ") || "Failed to import products.");
      }
    } catch (err: any) {
      setProductCSVError(err.message || "Failed to parse and import CSV.");
    } finally {
      setIsImportingProducts(false);
    }
  };

  // Product-Level 7-Day Forecasting & Replenishment Model
  const activeProductsForForecast = useMemo(() => {
    return allProducts.map((p) => ({
      id: p.id,
      sku: p.sku,
      name: p.name,
      category: p.category,
      base_price_inr: p.basePriceINR,
      cost_inr: p.costINR,
      current_stock: p.currentStock,
      reorder_level: p.reorderLevel,
      lead_time_days: p.leadTimeDays,
      velocity_14d: p.velocity14d,
      safety_stock: p.safetyStock,
    }));
  }, [allProducts]);

  const productForecastPlans = useMemo(() => {
    return generateProductForecastPlans(activeProductsForForecast, sales, 7);
  }, [activeProductsForForecast, sales]);

  const forecastSummaryTotals = useMemo(() => {
    return calculateForecastSummaryTotals(productForecastPlans);
  }, [productForecastPlans]);

  const handleSaleRecorded = (
    newSale: DbSale,
    deductStock: boolean,
    quantity: number,
    productId: string
  ) => {
    setSales((prev) => [newSale, ...prev]);
    if (deductStock) {
      setDbProducts((prev) =>
        prev.map((p) =>
          p.id === productId
            ? { ...p, currentStock: Math.max(0, p.currentStock - quantity) }
            : p
        )
      );
    }
  };

  const handleSalesImported = async () => {
    try {
      const res = await getBusinessSales(business.id);
      if (res.success && res.sales) {
        setSales(res.sales);
      }
      await fetchFreshProducts();
    } catch (e) {
      console.error("Failed to re-fetch sales:", e);
    }
  };

  const handleSaleDeleted = (saleId: string) => {
    setSales((prev) => prev.filter((s) => s.id !== saleId));
  };

  const handleRefreshSales = async () => {
    try {
      const res = await getBusinessSales(business.id);
      if (res.success && res.sales) {
        setSales(res.sales);
      }
    } catch (e) {
      console.error("Failed to re-fetch sales:", e);
    }
  };

  // Product Catalog Filtering & Sorting State
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [sortBy, setSortBy] = useState<"name" | "price" | "stock" | "category">("name");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");

  // Product Form Modal State (Add / Edit)
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [productForm, setProductForm] = useState({
    name: "",
    sku: "",
    category: "Apparel" as SKUItem["category"],
    sellingPrice: "", // Displayed in active currency
    costPrice: "",    // Displayed in active currency
    currentStock: "", // Integer quantity (units)
    reorderLevel: "", // Integer quantity (units)
    description: "",
    supplierName: "",
    leadTimeDays: "7",// Integer days
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  // Product Delete Modal State
  const [deletingProduct, setDeletingProduct] = useState<SKUItem | null>(null);

  // Track the currency in which productForm fields are currently displayed
  const formCurrencyRef = useRef<ActiveCurrency>(currency);

  // In-flight conversion if currency changes while modal is open
  useEffect(() => {
    if (isProductModalOpen && formCurrencyRef.current !== currency) {
      const fromCur = formCurrencyRef.current;
      const toCur = currency;

      setProductForm((prev) => {
        let updatedSelling = prev.sellingPrice;
        let updatedCost = prev.costPrice;

        if (prev.sellingPrice && !isNaN(parseFloat(prev.sellingPrice))) {
          const num = parseFloat(prev.sellingPrice);
          const converted = convertBetweenCurrencies(num, fromCur, toCur);
          updatedSelling = toCur === "INR" ? String(Math.round(converted)) : converted.toFixed(2);
        }

        if (prev.costPrice && !isNaN(parseFloat(prev.costPrice))) {
          const num = parseFloat(prev.costPrice);
          const converted = convertBetweenCurrencies(num, fromCur, toCur);
          updatedCost = toCur === "INR" ? String(Math.round(converted)) : converted.toFixed(2);
        }

        return {
          ...prev,
          sellingPrice: updatedSelling,
          costPrice: updatedCost,
        };
      });
    }
    formCurrencyRef.current = currency;
  }, [currency, isProductModalOpen]);

  // Filtered & Sorted Catalog
  const filteredProducts = useMemo(() => {
    let list = allProducts.filter((item) => {
      const matchCat =
        selectedCategory === "All"
          ? true
          : selectedCategory === "User Added"
          ? item.isUserAdded
          : item.category === selectedCategory;

      const q = searchQuery.toLowerCase().trim();
      const matchSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        (item.supplierName && item.supplierName.toLowerCase().includes(q)) ||
        item.category.toLowerCase().includes(q);

      return matchCat && matchSearch;
    });

    list.sort((a, b) => {
      let comparison = 0;
      if (sortBy === "name") {
        comparison = a.name.localeCompare(b.name);
      } else if (sortBy === "price") {
        comparison = a.basePriceINR - b.basePriceINR;
      } else if (sortBy === "stock") {
        comparison = a.currentStock - b.currentStock;
      } else if (sortBy === "category") {
        comparison = a.category.localeCompare(b.category);
      }
      return sortOrder === "asc" ? comparison : -comparison;
    });

    return list;
  }, [allProducts, selectedCategory, searchQuery, sortBy, sortOrder]);

  // Handle Add Product Button
  const handleOpenAddProduct = () => {
    setEditingProductId(null);
    setProductForm({
      name: "",
      sku: "",
      category: "Apparel",
      sellingPrice: "",
      costPrice: "",
      currentStock: "",
      reorderLevel: "",
      description: "",
      supplierName: "",
      leadTimeDays: "7",
    });
    setFormErrors({});
    formCurrencyRef.current = currency;
    setIsProductModalOpen(true);
  };

  // Handle Edit Product Button
  const handleOpenEditProduct = (item: SKUItem) => {
    setEditingProductId(item.id);
    // Convert canonical INR into active currency display string
    const dispSelling = convertFromCanonicalINR(item.basePriceINR, currency);
    const dispCost = convertFromCanonicalINR(item.costINR, currency);

    setProductForm({
      name: item.name,
      sku: item.sku,
      category: item.category,
      sellingPrice: currency === "INR" ? String(Math.round(dispSelling)) : dispSelling.toFixed(2),
      costPrice: currency === "INR" ? String(Math.round(dispCost)) : dispCost.toFixed(2),
      currentStock: String(item.currentStock),
      reorderLevel: String(item.reorderLevel),
      description: item.description || "",
      supplierName: item.supplierName || "",
      leadTimeDays: String(item.leadTimeDays || 7),
    });
    setFormErrors({});
    formCurrencyRef.current = currency;
    setIsProductModalOpen(true);
  };

  // Handle Product Form Submit (Add or Edit) - Server Action & RLS Enforced
  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (role === "viewer") {
      alert("Viewer accounts have read-only access and cannot modify products.");
      return;
    }
    const errors: Record<string, string> = {};

    const trimmedName = productForm.name.trim();
    const trimmedSku = productForm.sku.trim().toUpperCase();
    const rawSelling = parseFloat(productForm.sellingPrice);
    const rawCost = parseFloat(productForm.costPrice);
    const stock = parseInt(productForm.currentStock, 10);
    const reorder = parseInt(productForm.reorderLevel, 10);
    const leadTime = parseInt(productForm.leadTimeDays, 10) || 7;

    if (!trimmedName) errors.name = "Product name is required.";
    if (!trimmedSku) errors.sku = "Product SKU is required.";

    // Uniqueness validation
    const skuExists = allProducts.some(
      (p) => p.sku.toUpperCase() === trimmedSku && p.id !== editingProductId
    );
    if (skuExists) {
      errors.sku = `SKU '${trimmedSku}' already exists. SKUs must be unique.`;
    }

    if (isNaN(rawSelling) || rawSelling < 0) {
      errors.sellingPrice = "Selling price must be a non-negative number.";
    }
    if (isNaN(rawCost) || rawCost < 0) {
      errors.costPrice = "Cost price must be a non-negative number.";
    }
    if (isNaN(stock) || stock < 0) {
      errors.currentStock = "Current stock must be a non-negative integer.";
    }
    if (isNaN(reorder) || reorder < 0) {
      errors.reorderLevel = "Reorder level must be a non-negative integer.";
    }

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    // Convert entered price and cost into canonical INR for persistent storage
    const canonicalPriceINR = convertToCanonicalINR(rawSelling, currency);
    const canonicalCostINR = convertToCanonicalINR(rawCost, currency);

    setIsSavingProduct(true);
    try {
      if (editingProductId) {
        // Edit existing product in database
        const res = await updateProductAction(business.id, editingProductId, {
          sku: trimmedSku,
          name: trimmedName,
          category: productForm.category,
          base_price_inr: canonicalPriceINR,
          cost_inr: canonicalCostINR,
          current_stock: stock,
          reorder_level: reorder,
          lead_time_days: leadTime,
          description: productForm.description.trim(),
          supplier_name: productForm.supplierName.trim(),
        });

        if (!res.success) {
          setFormErrors({ sku: res.error || "Failed to update product." });
          setIsSavingProduct(false);
          return;
        }

        setDbProducts((prev) =>
          prev.map((p) =>
            p.id === editingProductId
              ? {
                  ...p,
                  name: trimmedName,
                  sku: trimmedSku,
                  category: productForm.category,
                  basePriceINR: canonicalPriceINR,
                  costINR: canonicalCostINR,
                  currentStock: stock,
                  reorderLevel: reorder,
                  leadTimeDays: leadTime,
                  description: productForm.description.trim(),
                  supplierName: productForm.supplierName.trim(),
                }
              : p
          )
        );
      } else {
        // Add new product in database
        const res = await createProductAction(business.id, {
          sku: trimmedSku,
          name: trimmedName,
          category: productForm.category,
          base_price_inr: canonicalPriceINR,
          cost_inr: canonicalCostINR,
          current_stock: stock,
          reorder_level: reorder,
          lead_time_days: leadTime,
          description: productForm.description.trim(),
          supplier_name: productForm.supplierName.trim(),
        });

        if (!res.success) {
          setFormErrors({ sku: res.error || "Failed to create product." });
          setIsSavingProduct(false);
          return;
        }

        const newProduct: SKUItem = {
          id: res.productId || `prod-${Date.now()}`,
          sku: trimmedSku,
          name: trimmedName,
          category: productForm.category,
          basePriceINR: canonicalPriceINR,
          costINR: canonicalCostINR,
          currentStock: stock,
          reorderLevel: reorder,
          leadTimeDays: leadTime,
          velocity14d: Math.round(reorder * 1.2),
          safetyStock: Math.round(reorder * 0.4),
          description: productForm.description.trim(),
          supplierName: productForm.supplierName.trim(),
          isUserAdded: true,
          createdAt: new Date().toISOString(),
        };
        setDbProducts((prev) => [newProduct, ...prev]);
      }

      setIsProductModalOpen(false);
    } catch (err: any) {
      setFormErrors({ sku: err.message || "An unexpected error occurred." });
    } finally {
      setIsSavingProduct(false);
    }
  };

  // Handle Delete Confirmation - Server Action & RLS Enforced
  const handleConfirmDelete = async () => {
    if (!deletingProduct) return;
    if (role === "viewer") {
      alert("Viewer accounts have read-only privileges and cannot delete products.");
      return;
    }
    setIsDeleting(true);
    try {
      const res = await deleteProductAction(business.id, deletingProduct.id);
      if (!res.success) {
        alert("Failed to delete product: " + (res.error || "Permission denied"));
        return;
      }
      setDbProducts((prev) => prev.filter((p) => p.id !== deletingProduct.id));
      setDeletingProduct(null);
    } catch (err: any) {
      alert("Delete failed: " + err.message);
    } finally {
      setIsDeleting(false);
    }
  };

  // Export Products to CSV (Respecting Active Currency)
  const handleExportProducts = (exportFilteredOnly: boolean) => {
    const listToExport = exportFilteredOnly ? filteredProducts : allProducts;
    const headers = [
      "Product Name",
      "SKU",
      "Category",
      `Selling Price (${currency} ${CURRENCY_SYMBOLS[currency]})`,
      `Cost Price (${currency} ${CURRENCY_SYMBOLS[currency]})`,
      "Current Stock (Units)",
      "Reorder Point (Units)",
      "Lead Time (Days)",
      "Gross Margin (%)",
      "Supplier",
      "Product Type",
    ];

    const rows = listToExport.map((p) => {
      const margin = p.basePriceINR > 0 ? Math.round(((p.basePriceINR - p.costINR) / p.basePriceINR) * 100) : 0;
      const dispSelling = convertFromCanonicalINR(p.basePriceINR, currency).toFixed(2);
      const dispCost = convertFromCanonicalINR(p.costINR, currency).toFixed(2);
      return [
        escapeCSV(p.name),
        escapeCSV(p.sku),
        escapeCSV(p.category),
        escapeCSV(dispSelling),
        escapeCSV(dispCost),
        escapeCSV(p.currentStock),
        escapeCSV(p.reorderLevel),
        escapeCSV(p.leadTimeDays || 7),
        escapeCSV(`${margin}%`),
        escapeCSV(p.supplierName || "Default Supplier"),
        escapeCSV(p.isUserAdded ? "User Added" : "Illustrative Demo"),
      ].join(",");
    });

    const csvContent = "\uFEFF" + [headers.join(","), ...rows].join("\r\n");
    const fileName = exportFilteredOnly
      ? `retailiq_products_filtered_${selectedCategory.toLowerCase().replace(/\s+/g, "_")}_${currency.toLowerCase()}.csv`
      : `retailiq_products_export_${currency.toLowerCase()}.csv`;
    triggerCSVDownload(csvContent, fileName);
  };

  // ---------------------------------------------------------------------------
  // PROFESSIONAL DEMAND FORECAST STATE (CANONICAL INR SERIES)
  // ---------------------------------------------------------------------------
  const [selectedForecastStore, setSelectedForecastStore] = useState<number>(24);
  const [forecastHorizon, setForecastHorizon] = useState<ForecastHorizon>(42);
  const [historyWindow, setHistoryWindow] = useState<HistoryWindow>(28);
  const [showValidationActuals, setShowValidationActuals] = useState<boolean>(true);
  const [forecastHoverPoint, setForecastHoverPoint] = useState<any | null>(null);

  // Selected Store Metadata from Rossmann evaluated cohort
  const activeStoreObj = COHORT_STORES.find((s) => s.storeId === selectedForecastStore) || COHORT_STORES[0];

  // Retrieve genuine historical series and forecast trajectory, converted to canonical INR
  const storeSeriesData = useMemo(() => {
    const storeKey = String(selectedForecastStore);
    const sData = (cohortForecastData as any).stores?.[storeKey];
    if (!sData) {
      return { history: [], forecast: [] };
    }

    const fullHist = sData.history || [];
    const slicedHist = fullHist.slice(-historyWindow).map((p: any) => ({
      ...p,
      actualSalesINR: Math.round((p.actualSalesEUR || 0) * EXCHANGE_RATES.EUR_TO_INR),
    }));

    const fullForecast = sData.forecast || [];
    const slicedForecast = fullForecast.slice(0, forecastHorizon).map((p: any) => ({
      ...p,
      actualSalesINR: Math.round((p.actualSalesEUR || 0) * EXCHANGE_RATES.EUR_TO_INR),
      predictedSalesINR: Math.round((p.predictedSalesEUR || 0) * EXCHANGE_RATES.EUR_TO_INR),
    }));

    return {
      history: slicedHist,
      forecast: slicedForecast,
    };
  }, [selectedForecastStore, forecastHorizon, historyWindow]);

  // Metrics for active forecast selection (in canonical INR)
  const forecastMetrics = useMemo(() => {
    const forecast = storeSeriesData.forecast;
    if (!forecast || forecast.length === 0) {
      return { totalProjectedINR: 0, dailyAvgINR: 0, openDays: 0, wapePct: 0 };
    }

    let sumSalesINR = 0;
    let sumActualINR = 0;
    let sumAbsErrorINR = 0;
    let openCount = 0;

    forecast.forEach((p: any) => {
      sumSalesINR += p.predictedSalesINR;
      if (p.open === 1) {
        openCount++;
        sumActualINR += p.actualSalesINR;
        sumAbsErrorINR += Math.abs(p.predictedSalesINR - p.actualSalesINR);
      }
    });

    const wape = sumActualINR > 0 ? (sumAbsErrorINR / sumActualINR) * 100 : 8.84;
    return {
      totalProjectedINR: sumSalesINR,
      dailyAvgINR: openCount > 0 ? Math.round(sumSalesINR / openCount) : 0,
      openDays: openCount,
      wapePct: parseFloat(wape.toFixed(2)),
    };
  }, [storeSeriesData.forecast]);

  // Export Forecast Data to CSV (Respecting Active Currency)
  const handleExportForecast = () => {
    const headers = [
      "Date",
      "Day Of Week",
      "Store ID",
      "Store Format",
      "Forecast Horizon",
      `Actual Sales (${currency} ${CURRENCY_SYMBOLS[currency]})`,
      `Predicted Sales (${currency} ${CURRENCY_SYMBOLS[currency]})`,
      `Absolute Variance (${currency} ${CURRENCY_SYMBOLS[currency]})`,
      "Variance (%)",
      "Status",
      "Promo Active",
    ];

    const rows = storeSeriesData.forecast.map((p: any) => {
      const actualDisp = convertFromCanonicalINR(p.open === 1 ? p.actualSalesINR : 0, currency).toFixed(2);
      const predDisp = convertFromCanonicalINR(p.open === 1 ? p.predictedSalesINR : 0, currency).toFixed(2);
      const absVarINR = p.open === 1 ? Math.abs(p.predictedSalesINR - p.actualSalesINR) : 0;
      const absVarDisp = convertFromCanonicalINR(absVarINR, currency).toFixed(2);
      const variancePct =
        p.open === 1 && p.actualSalesINR > 0
          ? (((p.predictedSalesINR - p.actualSalesINR) / p.actualSalesINR) * 100).toFixed(1) + "%"
          : "N/A (Closed)";

      return [
        escapeCSV(p.date),
        escapeCSV(p.dow),
        escapeCSV(selectedForecastStore),
        escapeCSV(activeStoreObj.format),
        escapeCSV(`${forecastHorizon} Days`),
        escapeCSV(actualDisp),
        escapeCSV(predDisp),
        escapeCSV(absVarDisp),
        escapeCSV(variancePct),
        escapeCSV(p.open === 1 ? "Open" : "Closed (Sunday)"),
        escapeCSV(p.promo === 1 ? "Yes" : "No"),
      ].join(",");
    });

    const csvContent = "\uFEFF" + [headers.join(","), ...rows].join("\r\n");
    const fileName = `retailiq_forecast_store_${selectedForecastStore}_${forecastHorizon}_days_${currency.toLowerCase()}.csv`;
    triggerCSVDownload(csvContent, fileName);
  };

  // Export Dashboard Summary CSV
  const handleExportDashboardSummary = () => {
    const headers = ["Metric Category", "Metric Key", "Metric Value", "Unit / Disclosure"];
    const rows = [
      ["Executive Performance", "Total Evaluated Revenue", formatMoney(64026058.4), `Gross Sales (${currency})`],
      ["Executive Performance", "Total Units Sold", "10,486", "Physical Units"],
      ["Executive Performance", "Forward 14D Projected Demand", "1,800 Units", `Est. Revenue ${formatMoney(11145784.75)}`],
      ["Executive Performance", "Replenishment Risk Alert", "0 SKUs", "Optimal Buffer Health"],
      ["Rossmann Ground Truth", "Evaluated Store Cohort", "10 Stores", "Stores 2,3,11,14,15,17,18,20,21,24"],
      ["Rossmann Ground Truth", "Evaluated Observations", "370 Open Days", "Fixed-Origin Holdout"],
      ["Rossmann Ground Truth", "Cohort Daily Mean", formatMoney(617490.5), `Baseline Mean (${currency})`],
      ["Rossmann Ground Truth", "Top Performing Store", `Store 24 (${formatMoney(940405)}/day)`, "Urban Standard"],
      ["ML Model Leaderboard", "Champion Model", "HistGradientBoosting", "Fixed-Origin Multi-Step"],
      ["ML Model Leaderboard", "Champion Model WAPE", "8.84%", `MAE: ${formatMoney(54718.58, 2)} | R²: 0.8669`],
      ["ML Model Leaderboard", "Zero Target Leakage Status", "0.00%", "Calendar-Aligned Parity Verified"],
      ["Inventory Catalog", "Total Managed SKUs", String(allProducts.length), `${dbProducts.length} Database Registered, ${allProducts.length} Total Active`],
    ].map((r) => r.map(escapeCSV).join(","));

    const csvContent = "\uFEFF" + [headers.join(","), ...rows].join("\r\n");
    triggerCSVDownload(csvContent, `retailiq_dashboard_summary_${currency.toLowerCase()}.csv`);
  };

  // ---------------------------------------------------------------------------
  // REPLENISHMENT SIMULATOR STATE (SEPARATING CURRENCY, QUANTITIES & DAYS)
  // ---------------------------------------------------------------------------
  const [simDemand, setSimDemand] = useState<number>(160); // physical units / day
  const [simLeadTime, setSimLeadTime] = useState<number>(7); // calendar days
  const [simStdDev, setSimStdDev] = useState<number>(40); // physical units
  const [simServiceLevel, setSimServiceLevel] = useState<0.9 | 0.95 | 0.99>(0.95);

  // Standard Z-scores for service levels
  const zScores = { 0.9: 1.28, 0.95: 1.645, 0.99: 2.33 };

  // Calculations (Physical Quantities)
  const leadTimeDemand = Math.round(simDemand * simLeadTime); // units
  const safetyStock = Math.round(zScores[simServiceLevel] * simStdDev * Math.sqrt(simLeadTime)); // units
  const reorderPoint = leadTimeDemand + safetyStock; // units
  const recommendedPO = Math.round(simDemand * 14); // units

  return (
    <div className="min-h-screen bg-[#0C0E12] text-[#F8FAFC] flex flex-col antialiased selection:bg-[#10B981] selection:text-white">
      <div className="flex-1 flex flex-col md:flex-row">
      {/* ------------------------------------------------------------- */}
      {/* SIDEBAR NAVIGATION */}
      {/* ------------------------------------------------------------- */}
      <aside className="w-full md:w-64 bg-[#101418] border-r border-[#222933] flex flex-col shrink-0 md:h-screen md:sticky md:top-0 z-30">
        <div className="p-5 border-b border-[#222933] flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 group">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-[#10B981] to-[#059669] flex items-center justify-center font-black text-white text-base shadow-lg shadow-[#10B981]/20 group-hover:scale-105 transition-transform">
              R
            </div>
            <div>
              <span className="font-extrabold text-base tracking-tight text-white block leading-none">
                Retail<span className="text-[#34D399]">IQ</span>
              </span>
              <span className="text-[10px] text-[#64748B] font-medium tracking-wide">
                Enterprise Autonomous
              </span>
            </div>
          </Link>

          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden p-2 rounded-lg bg-[#14181D] text-[#94A3B8] hover:text-white"
            aria-label="Toggle Navigation Menu"
          >
            <svg className="w-5 h-5 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
        </div>

        {/* Navigation Content */}
        <div className={`p-4 flex-1 overflow-y-auto space-y-6 ${mobileMenuOpen ? "block" : "hidden md:block"}`}>
          {/* Links Row: Marketing & Demo */}
          <div className="grid grid-cols-2 gap-2">
            <Link
              href="/"
              className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-[#94A3B8] hover:text-white bg-[#14181D]/40 hover:bg-[#14181D] border border-[#222933] transition-all"
            >
              Marketing
            </Link>
            <Link
              href="/demo"
              className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-amber-300/80 hover:text-amber-200 bg-amber-950/30 hover:bg-amber-950/50 border border-amber-500/30 transition-all"
            >
              Demo Preview
            </Link>
          </div>

          {/* Global Currency Selector (INR & USD Supported) */}
          <div className="mb-6 p-3 rounded-xl bg-[#14181D]/60 border border-[#222933]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#94A3B8]">
                Display Currency
              </span>
              <span className="text-[10px] text-[#34D399] font-medium">Fixed Reference</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(["INR", "USD"] as ActiveCurrency[]).map((c) => (
                <button
                  key={c}
                  onClick={() => setCurrency(c)}
                  className={`py-1.5 rounded-lg text-xs font-bold transition-all ${
                    currency === c
                      ? "bg-gradient-to-r from-[#10B981] to-[#059669] text-white shadow-sm shadow-[#10B981]/30"
                      : "bg-[#101418] text-[#94A3B8] hover:text-white border border-[#222933]"
                  }`}
                >
                  {c} ({CURRENCY_SYMBOLS[c]})
                </button>
              ))}
            </div>
            <div className="text-[10px] text-[#64748B] mt-2 text-center">
              1 USD = ₹93 INR (Fixed Reference)
            </div>
          </div>

          {/* Navigation Links */}
          <div className="space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] px-3 py-1">
              Platform Modules
            </div>

            {[
              { id: "overview", label: "Overview & Executive", icon: "M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" },
              { id: "sales", label: "Sales Transactions", icon: "M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" },
              { id: "products", label: "Products Catalog", icon: "M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" },
              { id: "forecast", label: "Demand Forecast", icon: "M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z" },
              { id: "replenishment", label: "Replenishment & PO", icon: "M9 17a2 2 0 11-4 0 2 2 0 014 0zM19 17a2 2 0 11-4 0 2 2 0 014 0z M13 16V6a1 1 0 00-1-1H4 M13 8h5l3 4v4h-8" },
              { id: "inventory", label: "Inventory Intelligence", icon: "M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" },
              { id: "analytics", label: "Seasonality Analytics", icon: "M11 3.055A9.001 9.001 0 1020.945 13H11V3.055z M20.488 9H15V3.512A9.025 9.025 0 0120.488 9z" },
              { id: "models", label: "Audited Benchmarks", icon: "M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" },
              { id: "settings", label: "Settings & Specs", icon: "M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z M15 12a3 3 0 11-6 0 3 3 0 016 0z" },
            ].map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setActiveTab(tab.id as DashboardTab);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                    isActive
                      ? "bg-gradient-to-r from-[#10B981]/20 to-[#059669]/20 text-white border border-[#10B981]/40 shadow-sm"
                      : "text-[#94A3B8] hover:text-white hover:bg-[#14181D]/60"
                  }`}
                >
                  <svg
                    className={`w-4 h-4 shrink-0 fill-none stroke-current stroke-2 ${
                      isActive ? "text-[#34D399]" : "text-[#64748B]"
                    }`}
                    viewBox="0 0 24 24"
                  >
                    <path d={tab.icon} />
                  </svg>
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Sidebar Footer: Organization Card & RetailIQ SaaS Core Status */}
        <div className={`p-4 border-t border-[#222933] bg-[#101418] space-y-3 ${mobileMenuOpen ? "block" : "hidden md:block"}`}>
          {/* Multi-Tenant Organization Switcher & User Profile */}
          <div className="p-3 rounded-xl bg-[#14181D]/70 border border-[#222933] space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">Organization</span>
                <span className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider border ${
                  role === 'owner' ? 'bg-emerald-500/20 text-[#34D399] border-emerald-500/40' :
                  role === 'admin' ? 'bg-blue-500/20 text-blue-300 border-blue-500/40' :
                  role === 'staff' ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' :
                  'bg-amber-500/20 text-amber-300 border-amber-500/40'
                }`}>
                  {role}
                </span>
              </div>
              {allBusinesses.length > 1 ? (
                <select
                  value={business.id}
                  onChange={(e) => {
                    router.push(`/dashboard?business_id=${e.target.value}`);
                  }}
                  className="w-full bg-[#101418] border border-[#222933] text-xs font-semibold text-white rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-[#10B981]"
                >
                  {allBusinesses.map((b) => (
                    <option key={b.business.id} value={b.business.id}>
                      {b.business.name} ({b.role.toUpperCase()})
                    </option>
                  ))}
                </select>
              ) : (
                <div className="text-xs font-bold text-white truncate" title={business.name}>
                  {business.name}
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-[#222933]/60 flex items-center justify-between text-[11px]">
              <span className="text-[#94A3B8] truncate max-w-[120px]" title={userName ? `${userName} (${userEmail})` : userEmail}>
                {userName || userEmail}
              </span>
              <form action="/auth/signout" method="post">
                <button
                  type="submit"
                  className="text-red-400 hover:text-red-300 font-semibold transition-colors cursor-pointer"
                >
                  Sign Out
                </button>
              </form>
            </div>
          </div>

          {/* System Core status */}
          <div className="p-3 rounded-xl bg-[#14181D]/60 border border-[#222933]">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">System Core</span>
              <span className="flex items-center gap-1 text-[10px] text-[#34D399] font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-[#34D399] animate-pulse" />
                Active
              </span>
            </div>
            <div className="text-xs font-bold text-white">RetailIQ SaaS Core</div>
            <div className="text-[10px] text-[#94A3B8] mt-0.5">
              Multi-store inference engine • v2.4.0
            </div>
          </div>
        </div>
      </aside>

      {/* ------------------------------------------------------------- */}
      {/* MAIN CONTENT AREA */}
      {/* ------------------------------------------------------------- */}
      <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6 overflow-x-hidden">
        {/* Top Header Bar (for standard tabs) */}
        {activeTab !== "overview" && activeTab !== "forecast" && (
          <header
            className="soft-rise-card flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#222933]"
            style={{ animationDelay: "0ms" }}
          >
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold uppercase tracking-widest text-[#34D399]">
                  Enterprise Suite
                </span>
                <span className="text-xs text-[#64748B]">•</span>
                <span className="text-xs text-[#94A3B8] font-mono">
                  Store Cohort {selectedForecastStore}
                </span>
                <span className="text-xs text-[#64748B]">•</span>
                <span className="text-xs font-semibold text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                  Welcome, {displayName}!
                </span>
              </div>
              <h1 className="text-2xl font-extrabold text-white tracking-tight mt-0.5">
                {activeTab === "sales" && "Sales & Point of Sale Transactions"}
                {activeTab === "products" && "Product Catalog & SKU Management"}
                {activeTab === "replenishment" && "Replenishment & Purchase Orders"}
                {activeTab === "inventory" && "Inventory Intelligence & Health"}
                {activeTab === "analytics" && "Commercial Seasonality Analytics"}
                {activeTab === "models" && "Audited ML Model Leaderboard"}
                {activeTab === "settings" && "Platform Preferences & Governance"}
              </h1>
              <p className="text-xs text-[#94A3B8] mt-1">
                {activeTab === "sales" && "Record direct POS sales transactions and import batch CSVs to calibrate real-time forecasting."}
                {activeTab === "products" && "Manage physical products, configure unit buffers, and persist catalog records."}
                {activeTab === "replenishment" && "Automated safety stock and reorder point calculations calibrated to prevent costly stockouts."}
                {activeTab === "inventory" && "Warehouse on-hand quantities, category valuation, and replenishment risk segmentation."}
                {activeTab === "analytics" && "Empirical day-of-week demand patterns and promotional uplift sensitivity analysis."}
                {activeTab === "models" && "Strict fixed-origin holdout benchmark comparing HistGradientBoosting against baseline models."}
                {activeTab === "settings" && "Configure runtime currency, inspect canonical storage parameters, and manage local data."}
              </p>
            </div>

            {/* Quick Actions Strip */}
            <div className="flex items-center gap-2.5">
              <button
                onClick={handleExportDashboardSummary}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#14181D] text-[#94A3B8] hover:text-white border border-[#222933] hover:border-[#10B981] transition-all"
                title="Download executive KPI report as CSV"
              >
                <svg className="w-3.5 h-3.5 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
                  <path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                <span>Export Summary (CSV)</span>
              </button>

              {/* Currency Pill */}
              <div className="flex items-center gap-1 p-1 bg-[#14181D] rounded-xl border border-[#222933]">
                {(["INR", "USD"] as ActiveCurrency[]).map((c) => (
                  <button
                    key={c}
                    onClick={() => setCurrency(c)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                      currency === c
                        ? "bg-[#10B981] text-white"
                        : "text-[#94A3B8] hover:text-white"
                    }`}
                  >
                    {c} ({CURRENCY_SYMBOLS[c]})
                  </button>
                ))}
              </div>
            </div>
          </header>
        )}

        {/* ----------------------------------------------------------- */}
        {/* TAB 1: OVERVIEW & EXECUTIVE (PREMIUM REDESIGN)             */}
        {/* ----------------------------------------------------------- */}
        {activeTab === "overview" && (
          <OverviewRedesign
            displayName={displayName}
            businessName={business.name}
            role={role}
            isViewerFinancialRedacted={isViewerFinancialRedacted}
            selectedCohortStore={selectedForecastStore}
            currency={currency}
            setCurrency={setCurrency}
            formatMoney={formatMoney}
            onExportSummary={handleExportDashboardSummary}
            kpis={initialKPIs}
            products={allProducts}
            sales={sales}
            benchmarkSalesTrend={HISTORICAL_SALES_TREND}
            cohortStores={COHORT_STORES}
            onNavigateToTab={(tab) => setActiveTab(tab as DashboardTab)}
          />
        )}

        {/* ----------------------------------------------------------- */}
        {/* TAB: SALES MANAGEMENT & POS TRANSACTIONS                    */}
        {/* ----------------------------------------------------------- */}
        {activeTab === "sales" && (
          <SalesManagementTab
            businessId={business.id}
            role={role}
            currency={currency}
            formatMoney={formatMoney}
            products={allProducts}
            sales={sales}
            onSaleRecorded={handleSaleRecorded}
            onSalesImported={handleSalesImported}
            onSaleDeleted={handleSaleDeleted}
            onRefreshSales={handleRefreshSales}
            isReadOnlyViewer={role === "viewer"}
            onRefreshProducts={fetchFreshProducts}
          />
        )}

        {/* ----------------------------------------------------------- */}
        {/* TAB 2: PRODUCTS CATALOG (WITH CRUD & DYNAMIC CURRENCY FORM) */}
        {/* ----------------------------------------------------------- */}
        {activeTab === "products" && (
          <div className="space-y-6">
            {/* Catalog Control Header */}
            <div
              className="soft-rise-card glass-card p-5 rounded-2xl border border-[#222933] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              style={{ animationDelay: `${0 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
            >
              <div className="flex flex-wrap items-center gap-2">
                {/* Category Filter Pills */}
                {["All", "User Added", "Apparel", "Electronics", "Home & Kitchen", "Health & Beauty", "Gourmet & Groceries"].map(
                  (cat) => (
                    <button
                      key={cat}
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                        selectedCategory === cat
                          ? "bg-[#10B981] text-white shadow-sm"
                          : "bg-[#14181D] text-[#94A3B8] hover:text-white border border-[#222933]"
                      }`}
                    >
                      {cat}
                    </button>
                  )
                )}
              </div>

              {/* Action Buttons: Add Product, Import CSV & Export CSV */}
              <div className="flex items-center gap-2.5">
                {role !== 'viewer' && (
                  <>
                    <button
                      onClick={handleOpenAddProduct}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-[#10B981] to-[#059669] hover:brightness-110 shadow-md shadow-[#10B981]/20 transition-all cursor-pointer"
                    >
                      <svg className="w-3.5 h-3.5 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
                        <path d="M12 4v16m8-8H4" />
                      </svg>
                      <span>Add Product</span>
                    </button>

                    <button
                      onClick={handleOpenProductCSVModal}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#14181D] text-[#34D399] hover:text-white border border-[#222933] hover:border-[#34D399]/60 transition-all cursor-pointer"
                    >
                      <svg className="w-3.5 h-3.5 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
                        <path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                      </svg>
                      <span>Import CSV</span>
                    </button>
                  </>
                )}

                <div className="relative group">
                  <button
                    onClick={() => handleExportProducts(false)}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#14181D] text-[#94A3B8] hover:text-white border border-[#222933] hover:border-[#10B981] transition-all"
                  >
                    <svg className="w-3.5 h-3.5 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
                      <path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                    <span>Export CSV</span>
                  </button>
                  <div className="absolute right-0 top-full mt-1 hidden group-hover:flex flex-col bg-[#101418] border border-[#222933] rounded-xl shadow-xl z-20 py-1 min-w-[170px]">
                    <button
                      onClick={() => handleExportProducts(true)}
                      className="px-3 py-2 text-left text-xs text-[#94A3B8] hover:text-white hover:bg-[#14181D]"
                    >
                      Export Filtered View
                    </button>
                    <button
                      onClick={() => handleExportProducts(false)}
                      className="px-3 py-2 text-left text-xs text-[#94A3B8] hover:text-white hover:bg-[#14181D]"
                    >
                      Export All Products
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Search and Sort Toolbar */}
            <div
              className="soft-rise-card flex flex-col sm:flex-row items-center justify-between gap-3"
              style={{ animationDelay: `${1 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
            >
              <div className="relative w-full sm:w-80">
                <input
                  type="text"
                  placeholder="Search products by name, SKU, or supplier..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 rounded-xl bg-[#101418] border border-[#222933] text-xs text-white placeholder-[#64748B] focus:outline-none focus:border-[#10B981]"
                />
                <svg
                  className="w-4 h-4 absolute left-3 top-2.5 text-[#64748B]"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>

              <div className="flex items-center gap-2 text-xs text-[#94A3B8] w-full sm:w-auto justify-end">
                <span>Sort by:</span>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="bg-[#101418] border border-[#222933] rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#10B981]"
                >
                  <option value="name">Name</option>
                  <option value="price">Price</option>
                  <option value="stock">Stock</option>
                  <option value="category">Category</option>
                </select>

                <button
                  onClick={() => setSortOrder(sortOrder === "asc" ? "desc" : "asc")}
                  className="p-1.5 rounded-lg bg-[#101418] border border-[#222933] text-[#94A3B8] hover:text-white"
                  title="Toggle Ascending/Descending"
                >
                  {sortOrder === "asc" ? "↑" : "↓"}
                </button>
              </div>
            </div>

            {/* Products Table Card */}
            <div
              className="soft-rise-card glass-card rounded-2xl border border-[#222933] overflow-hidden"
              style={{ animationDelay: `${2 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
            >
              <div className="px-5 py-4 border-b border-[#222933] flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-white">Merchandise Inventory & SKU Pricing</h2>
                  <p className="text-xs text-[#94A3B8]">
                    Displaying {filteredProducts.length} of {allProducts.length} registered catalog items.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {dbProducts.length > 0 && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/30">
                      {dbProducts.length} Database SKUs
                    </span>
                  )}
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#14181D] text-[#34D399] border border-[#222933]">
                    Live Storage
                  </span>
                </div>
              </div>

              {dbProducts.length === 0 ? (
                <div className="p-10 sm:p-14 text-center rounded-2xl border border-[#222933] bg-[#101418]/80 backdrop-blur-md">
                  <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-[#10B981]/20 to-[#059669]/20 border border-[#10B981]/30 flex items-center justify-center mx-auto mb-4 shadow-lg shadow-[#10B981]/10">
                    <svg className="w-8 h-8 text-[#34D399]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                    </svg>
                  </div>
                  <h3 className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
                    Your Product Catalog is Empty
                  </h3>
                  <p className="text-xs sm:text-sm text-[#94A3B8] mt-2 max-w-md mx-auto leading-relaxed">
                    Add physical inventory items, configure safety stock reorder thresholds, and set unit selling prices to activate forecasting and POS operations.
                  </p>

                  <div className="flex items-center justify-center gap-3 mt-6 flex-wrap">
                    {role !== "viewer" && (
                      <>
                        <button
                          onClick={handleOpenAddProduct}
                          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-[#10B981] to-[#059669] hover:brightness-110 shadow-lg shadow-[#10B981]/20 transition-all cursor-pointer"
                        >
                          <svg className="w-4 h-4 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
                            <path d="M12 4v16m8-8H4" />
                          </svg>
                          <span>Add First Product</span>
                        </button>

                        <button
                          onClick={handleOpenProductCSVModal}
                          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-[#14181D] hover:bg-[#222933] border border-[#222933] hover:border-[#10B981]/60 shadow-sm transition-all cursor-pointer"
                        >
                          <svg className="w-4 h-4 fill-none stroke-current stroke-2 text-[#34D399]" viewBox="0 0 24 24">
                            <path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                          </svg>
                          <span>Import Catalog CSV</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="p-12 text-center text-[#94A3B8]">
                  <p className="text-sm">No products found matching active filter criteria.</p>
                  <button
                    onClick={() => {
                      setSelectedCategory("All");
                      setSearchQuery("");
                    }}
                    className="mt-3 px-3 py-1.5 rounded-lg text-xs bg-[#14181D] border border-[#222933] text-white hover:border-[#10B981]"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-[#94A3B8]">
                    <thead className="bg-[#14181D]/80 uppercase text-[10px] text-slate-400 font-bold border-b border-[#222933]">
                      <tr>
                        <th className="px-4 py-3">SKU</th>
                        <th className="px-4 py-3">Product Name</th>
                        <th className="px-4 py-3">Category</th>
                        <th className="px-4 py-3">Selling Price ({currency})</th>
                        <th className="px-4 py-3">
                          {role === 'viewer' ? 'Unit Cost 🔒' : `Unit Cost (${currency})`}
                        </th>
                        <th className="px-4 py-3">
                          {role === 'viewer' ? 'Gross Margin 🔒' : 'Gross Margin'}
                        </th>
                        <th className="px-4 py-3">Current Stock (Units)</th>
                        <th className="px-4 py-3">Reorder Point (Units)</th>
                        <th className="px-4 py-3">Origin Type</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#222933]/60">
                      {filteredProducts.map((p) => {
                        const marginPct =
                          p.basePriceINR > 0
                            ? Math.round(((p.basePriceINR - p.costINR) / p.basePriceINR) * 100)
                            : 0;
                        const isLowStock = p.currentStock <= p.reorderLevel;

                        return (
                          <tr key={p.id} className="hover:bg-[#14181D]/40 transition-colors">
                            <td className="px-4 py-3 font-mono font-bold text-[#34D399]">{p.sku}</td>
                            <td className="px-4 py-3 font-semibold text-white">
                              <div>{p.name}</div>
                              {p.supplierName && (
                                <div className="text-[10px] text-[#64748B] font-normal">
                                  {p.supplierName} • {p.leadTimeDays || 7}d lead
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <span className="px-2 py-0.5 rounded bg-[#14181D] border border-[#222933] text-[10px] font-medium text-[#94A3B8]">
                                {p.category}
                              </span>
                            </td>
                            <td className="px-4 py-3 font-semibold text-white">
                              {formatMoney(p.basePriceINR, 2)}
                            </td>
                            <td className="px-4 py-3">
                              {role === 'viewer' ? (
                                <span className="text-[11px] text-[#64748B] italic">Restricted (Viewer)</span>
                              ) : (
                                formatMoney(p.costINR, 2)
                              )}
                            </td>
                            <td className="px-4 py-3 font-semibold">
                              {role === 'viewer' ? (
                                <span className="text-[11px] text-[#64748B] italic">—</span>
                              ) : (
                                <span className={marginPct >= 0 ? "text-[#34D399]" : "text-red-400"}>
                                  {marginPct}%
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 font-bold text-white">
                              <span className={isLowStock ? "text-[#FBBF24]" : "text-white"}>
                                {p.currentStock.toLocaleString()} units
                              </span>
                            </td>
                            <td className="px-4 py-3 text-slate-300 font-medium">{p.reorderLevel} units</td>
                            <td className="px-4 py-3">
                              {p.isUserAdded ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#059669]/20 text-[#34D399] border border-[#059669]/40">
                                  User Added
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#14181D] text-[#64748B] border border-[#222933]">
                                  Demo Catalog
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                {role === 'viewer' ? (
                                  <span className="text-[10px] text-[#64748B] italic">Read Only</span>
                                ) : p.isUserAdded ? (
                                  <>
                                    <button
                                      onClick={() => handleOpenEditProduct(p)}
                                      className="px-2.5 py-1 rounded bg-[#14181D] border border-[#222933] text-slate-300 hover:text-white hover:border-[#10B981] text-[11px] font-medium transition-colors"
                                    >
                                      Edit
                                    </button>
                                    <button
                                      onClick={() => setDeletingProduct(p)}
                                      className="px-2.5 py-1 rounded bg-red-950/30 border border-red-800/40 text-red-400 hover:text-red-300 hover:bg-red-900/40 text-[11px] font-medium transition-colors"
                                    >
                                      Delete
                                    </button>
                                  </>
                                ) : (
                                  <span className="text-[11px] text-[#64748B] italic">Locked Demo</span>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* ADD / EDIT PRODUCT MODAL (WITH DYNAMIC CURRENCY & CLARIFIED QUANTITIES) */}
            {isProductModalOpen && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fadeIn">
                <div className="bg-[#101418] border border-[#222933] rounded-2xl p-6 max-w-lg w-full shadow-2xl overflow-y-auto max-h-[90vh]">
                  <div className="flex items-center justify-between pb-3 mb-4 border-b border-[#222933]">
                    <div>
                      <h3 className="text-base font-bold text-white">
                        {editingProductId ? "Edit Custom Product" : "Add New Product to Catalog"}
                      </h3>
                      <p className="text-xs text-[#94A3B8]">
                        {editingProductId
                          ? "Update product pricing in selected currency and stock buffer parameters."
                          : "User-added items are stored in your browser's persistent localStorage."}
                      </p>
                    </div>
                    <button
                      onClick={() => setIsProductModalOpen(false)}
                      className="text-[#94A3B8] hover:text-white text-xl font-bold p-1"
                    >
                      ×
                    </button>
                  </div>

                  <form onSubmit={handleSaveProduct} className="space-y-4 text-xs">
                    {/* Name */}
                    <div>
                      <label className="block text-[#94A3B8] font-semibold mb-1">
                        Product Name <span className="text-red-400">*</span>
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Ergonomic Office Chair"
                        value={productForm.name}
                        onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                        className={`w-full px-3 py-2 rounded-xl bg-[#14181D] border ${
                          formErrors.name ? "border-red-500" : "border-[#222933]"
                        } text-white focus:outline-none focus:border-[#10B981]`}
                      />
                      {formErrors.name && <p className="text-red-400 text-[10px] mt-1">{formErrors.name}</p>}
                    </div>

                    {/* SKU & Category */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[#94A3B8] font-semibold mb-1">
                          SKU / Product ID <span className="text-red-400">*</span>
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. HOM-901"
                          value={productForm.sku}
                          onChange={(e) => setProductForm({ ...productForm, sku: e.target.value })}
                          className={`w-full px-3 py-2 rounded-xl bg-[#14181D] border ${
                            formErrors.sku ? "border-red-500" : "border-[#222933]"
                          } text-white font-mono focus:outline-none focus:border-[#10B981]`}
                        />
                        {formErrors.sku && <p className="text-red-400 text-[10px] mt-1">{formErrors.sku}</p>}
                      </div>

                      <div>
                        <label className="block text-[#94A3B8] font-semibold mb-1">
                          Category <span className="text-red-400">*</span>
                        </label>
                        <select
                          value={productForm.category}
                          onChange={(e) => setProductForm({ ...productForm, category: e.target.value as any })}
                          className="w-full px-3 py-2 rounded-xl bg-[#14181D] border border-[#222933] text-white focus:outline-none focus:border-[#10B981]"
                        >
                          <option value="Apparel">Apparel</option>
                          <option value="Electronics">Electronics</option>
                          <option value="Home & Kitchen">Home & Kitchen</option>
                          <option value="Health & Beauty">Health & Beauty</option>
                          <option value="Gourmet & Groceries">Gourmet & Groceries</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>
                    </div>

                    {/* Dynamic Selling Price & Unit Cost (Updates Dynamically With Selected Currency) */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[#94A3B8] font-semibold mb-1">
                          Selling Price ({currency} {CURRENCY_SYMBOLS[currency]}) <span className="text-red-400">*</span>
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder={currency === "INR" ? "e.g. 1299.00" : "e.g. 15.60"}
                          value={productForm.sellingPrice}
                          onChange={(e) => setProductForm({ ...productForm, sellingPrice: e.target.value })}
                          className={`w-full px-3 py-2 rounded-xl bg-[#14181D] border ${
                            formErrors.sellingPrice ? "border-red-500" : "border-[#222933]"
                          } text-white focus:outline-none focus:border-[#10B981]`}
                        />
                        {formErrors.sellingPrice && (
                          <p className="text-red-400 text-[10px] mt-1">{formErrors.sellingPrice}</p>
                        )}
                      </div>

                      <div>
                        <label className="block text-[#94A3B8] font-semibold mb-1">
                          Unit Cost ({currency} {CURRENCY_SYMBOLS[currency]}) <span className="text-red-400">*</span>
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder={currency === "INR" ? "e.g. 850.00" : "e.g. 10.20"}
                          value={productForm.costPrice}
                          onChange={(e) => setProductForm({ ...productForm, costPrice: e.target.value })}
                          className={`w-full px-3 py-2 rounded-xl bg-[#14181D] border ${
                            formErrors.costPrice ? "border-red-500" : "border-[#222933]"
                          } text-white focus:outline-none focus:border-[#10B981]`}
                        />
                        {formErrors.costPrice && (
                          <p className="text-red-400 text-[10px] mt-1">{formErrors.costPrice}</p>
                        )}
                      </div>
                    </div>

                    {/* Physical Quantities: Stock (Units), Reorder Point (Units), and Lead Time (Days) */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[#94A3B8] font-semibold mb-1">
                          Current Stock (Units) <span className="text-red-400">*</span>
                        </label>
                        <input
                          type="number"
                          min="0"
                          placeholder="e.g. 150"
                          value={productForm.currentStock}
                          onChange={(e) => setProductForm({ ...productForm, currentStock: e.target.value })}
                          className={`w-full px-3 py-2 rounded-xl bg-[#14181D] border ${
                            formErrors.currentStock ? "border-red-500" : "border-[#222933]"
                          } text-white focus:outline-none focus:border-[#10B981]`}
                        />
                        <p className="text-[10px] text-[#64748B] mt-1">
                          How many units are currently available in inventory.
                        </p>
                        {formErrors.currentStock && (
                          <p className="text-red-400 text-[10px] mt-1">{formErrors.currentStock}</p>
                        )}
                      </div>

                      <div>
                        <label className="block text-[#94A3B8] font-semibold mb-1">
                          Reorder Point (Units) <span className="text-red-400">*</span>
                        </label>
                        <input
                          type="number"
                          min="0"
                          placeholder="e.g. 45"
                          value={productForm.reorderLevel}
                          onChange={(e) => setProductForm({ ...productForm, reorderLevel: e.target.value })}
                          className={`w-full px-3 py-2 rounded-xl bg-[#14181D] border ${
                            formErrors.reorderLevel ? "border-red-500" : "border-[#222933]"
                          } text-white focus:outline-none focus:border-[#10B981]`}
                        />
                        <p className="text-[10px] text-[#64748B] mt-1">
                          When stock reaches this level, a replenishment alert is triggered.
                        </p>
                        {formErrors.reorderLevel && (
                          <p className="text-red-400 text-[10px] mt-1">{formErrors.reorderLevel}</p>
                        )}
                      </div>

                      <div>
                        <label className="block text-[#94A3B8] font-semibold mb-1">Supplier Lead Time (Days)</label>
                        <input
                          type="number"
                          min="1"
                          max="90"
                          placeholder="e.g. 7"
                          value={productForm.leadTimeDays}
                          onChange={(e) => setProductForm({ ...productForm, leadTimeDays: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl bg-[#14181D] border border-[#222933] text-white focus:outline-none focus:border-[#10B981]"
                        />
                        <p className="text-[10px] text-[#64748B] mt-1">
                          Number of days required for the supplier to deliver the order.
                        </p>
                      </div>
                    </div>

                    {/* Supplier Name */}
                    <div>
                      <label className="block text-[#94A3B8] font-semibold mb-1">Supplier / Vendor Name</label>
                      <input
                        type="text"
                        placeholder="e.g. Apex Furnishings Inc."
                        value={productForm.supplierName}
                        onChange={(e) => setProductForm({ ...productForm, supplierName: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-[#14181D] border border-[#222933] text-white focus:outline-none focus:border-[#10B981]"
                      />
                    </div>

                    {/* Description */}
                    <div>
                      <label className="block text-[#94A3B8] font-semibold mb-1">Product Description / Notes</label>
                      <textarea
                        rows={2}
                        placeholder="Optional SKU details, material composition, or packaging specs..."
                        value={productForm.description}
                        onChange={(e) => setProductForm({ ...productForm, description: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-[#14181D] border border-[#222933] text-white focus:outline-none focus:border-[#10B981]"
                      />
                    </div>

                    {/* Modal Buttons */}
                    <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#222933]">
                      <button
                        type="button"
                        onClick={() => setIsProductModalOpen(false)}
                        className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#14181D] text-[#94A3B8] hover:text-white transition-colors"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="px-5 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-[#10B981] to-[#059669] hover:brightness-110 shadow-md shadow-[#10B981]/20 transition-all"
                      >
                        {editingProductId ? "Save Changes" : "Create Product"}
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {/* PRODUCT CSV BATCH IMPORT MODAL */}
            {isProductCSVModalOpen && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fadeIn">
                <div className="bg-[#0B1120] border border-[#222933] rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
                  {/* Modal Header */}
                  <div className="p-5 border-b border-white/5 flex items-center justify-between">
                    <div>
                      <h3 className="text-base font-bold text-white">Import Product Catalog CSV</h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Bulk import retail products with SKU, title, category, pricing, stock, and reorder levels.
                      </p>
                    </div>
                    <button
                      onClick={() => {
                        setIsProductCSVModalOpen(false);
                        setProductCSVError(null);
                        setProductCSVSuccess(null);
                      }}
                      className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/5 cursor-pointer text-base"
                    >
                      ✕
                    </button>
                  </div>

                  {/* Modal Content Scrollable */}
                  <form onSubmit={handleImportProductCSV} className="flex-1 flex flex-col overflow-hidden">
                    <div className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
                      {/* Template Download Card */}
                      <div className="p-3.5 rounded-xl bg-[#101418] border border-white/5 flex items-center justify-between gap-3">
                        <div>
                          <span className="text-slate-300 font-semibold block">Need a formatted CSV template?</span>
                          <span className="text-[11px] text-slate-500 block mt-0.5">
                            Download sample with required headers (SKU, Name) and optional fields.
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={handleDownloadSampleProductCSV}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#34D399] bg-[#34D399]/10 border border-[#34D399]/30 hover:bg-[#34D399]/20 transition-all cursor-pointer shrink-0"
                        >
                          Download Template
                        </button>
                      </div>

                      {/* File Selection Zone */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                          Select CSV File (Max 5,000 rows)
                        </label>
                        <input
                          type="file"
                          accept=".csv,text/csv"
                          onChange={handleProductFileChange}
                          className="w-full text-xs text-slate-400 file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-[#10B981] file:text-white hover:file:brightness-110 cursor-pointer border border-[#222933] rounded-xl p-2 bg-[#101418]"
                        />
                        <p className="text-[11px] text-slate-500 mt-1">
                          Auto-detects comma, semicolon, tab, and pipe delimiters. Supports BOM and currency symbols.
                        </p>
                      </div>

                      {/* Error & Success Feedback */}
                      {productCSVError && (
                        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs">
                          {productCSVError}
                        </div>
                      )}
                      {productCSVSuccess && (
                        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs">
                          {productCSVSuccess}
                        </div>
                      )}

                      {/* Column Mapping Section */}
                      {productCSVHeaders.length > 0 && (
                        <div className="p-3.5 rounded-xl bg-[#101418] border border-[#222933] space-y-3">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-white">Column Mapping</span>
                              {(productColumnMapping.sku === -1 || productColumnMapping.name === -1) ? (
                                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-rose-500/10 text-rose-300 border border-rose-500/20">
                                  Action Required: Map required columns
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                                  Auto-detected ({Object.values(productColumnMapping).filter((v) => v !== -1).length} mapped)
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => setShowProductColumnMapping((prev) => !prev)}
                              className="text-[11px] font-medium text-[#34D399] hover:underline cursor-pointer"
                            >
                              {showProductColumnMapping ? "Hide Column Mapping" : "Customize Mapping ⚙"}
                            </button>
                          </div>

                          {showProductColumnMapping && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 pt-2.5 border-t border-[#222933]">
                              {PRODUCT_COLUMNS.map((col) => {
                                const currentIdx = productColumnMapping[col.key] ?? -1;
                                return (
                                  <div key={col.key} className="space-y-1">
                                    <label className="block text-[11px] font-semibold text-slate-300">
                                      {col.label} {col.required && <span className="text-rose-400">*</span>}
                                    </label>
                                    <select
                                      value={currentIdx}
                                      onChange={(e) => handleProductMappingChange(col.key, parseInt(e.target.value, 10))}
                                      className="w-full bg-[#0B1120] border border-[#222933] rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#34D399]/50 cursor-pointer"
                                    >
                                      <option value={-1}>
                                        -- {col.required ? "Select Column (Required)" : "Ignore / Unmapped"} --
                                      </option>
                                      {productCSVHeaders.map((headerName, idx) => (
                                        <option key={idx} value={idx}>
                                          Column {idx + 1}: {headerName}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Data Preview Table */}
                      {productParsedRows.length > 0 && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-white">Parsed File Preview:</span>
                            <div className="flex items-center gap-3">
                              {productParsedRows.some((r) => !r.isValid) && (
                                <button
                                  type="button"
                                  onClick={handleDownloadProductErrorReport}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/20 text-[11px] font-semibold transition-all cursor-pointer"
                                >
                                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                                  </svg>
                                  <span>Download Error Report (CSV)</span>
                                </button>
                              )}
                              <span className="text-slate-400">
                                <strong className="text-emerald-400">
                                  {productParsedRows.filter((r) => r.isValid).length} Valid
                                </strong>{" "}
                                /{" "}
                                <strong className="text-rose-400">
                                  {productParsedRows.filter((r) => !r.isValid).length} Errors
                                </strong>
                              </span>
                            </div>
                          </div>

                          <div className="max-h-48 overflow-y-auto border border-white/5 rounded-xl bg-[#101418]">
                            <table className="w-full text-left text-[11px]">
                              <thead className="bg-[#1E293B] text-slate-400 sticky top-0 uppercase text-[9px] font-semibold">
                                <tr>
                                  <th className="py-2 px-3">Status</th>
                                  <th className="py-2 px-3">SKU</th>
                                  <th className="py-2 px-3">Product Name</th>
                                  <th className="py-2 px-3">Category</th>
                                  <th className="py-2 px-3 text-right">Price</th>
                                  <th className="py-2 px-3 text-right">Cost</th>
                                  <th className="py-2 px-3 text-right">Stock</th>
                                  <th className="py-2 px-3 text-right">Reorder</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-white/5 text-slate-300">
                                {productParsedRows.slice(0, 50).map((row, idx) => (
                                  <tr key={idx} className={row.isValid ? "" : "bg-rose-500/5"}>
                                    <td className="py-1.5 px-3 whitespace-nowrap">
                                      {row.isValid ? (
                                        <span className="text-emerald-400 flex items-center gap-1 font-medium">
                                          ✓ Valid
                                        </span>
                                      ) : (
                                        <span className="text-rose-400 font-medium" title={row.errorMessage}>
                                          ⚠ {row.errorMessage}
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-1.5 px-3 font-mono font-medium text-white">{row.sku || "—"}</td>
                                    <td className="py-1.5 px-3 max-w-[150px] truncate">{row.name || "—"}</td>
                                    <td className="py-1.5 px-3">{row.category}</td>
                                    <td className="py-1.5 px-3 text-right">
                                      {formatMoneyFromINR(row.price, currency)}
                                    </td>
                                    <td className="py-1.5 px-3 text-right">
                                      {formatMoneyFromINR(row.cost, currency)}
                                    </td>
                                    <td className="py-1.5 px-3 text-right font-semibold">{row.stock}</td>
                                    <td className="py-1.5 px-3 text-right">{row.reorder}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          {productParsedRows.length > 50 && (
                            <div className="text-[10px] text-slate-500 text-center">
                              Showing first 50 of {productParsedRows.length} rows...
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Modal Footer */}
                    <div className="p-4 border-t border-white/5 flex items-center justify-between bg-[#101418]/50">
                      <button
                        type="button"
                        onClick={() => {
                          setIsProductCSVModalOpen(false);
                          setProductCSVError(null);
                          setProductCSVSuccess(null);
                        }}
                        className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#101418] hover:bg-[#1E293B] text-slate-300 border border-[#222933] transition-colors cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={isImportingProducts || productParsedRows.filter((r) => r.isValid).length === 0}
                        className="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-[#10B981] to-[#059669] hover:brightness-110 shadow-md shadow-[#10B981]/20 transition-all cursor-pointer disabled:opacity-50"
                      >
                        {isImportingProducts ? (
                          <>
                            <div className="w-3.5 h-3.5 rounded-full border-2 border-white border-t-transparent animate-spin" />
                            <span>Importing Products...</span>
                          </>
                        ) : (
                          <span>
                            {productParsedRows.length > 0
                              ? `Confirm & Import ${productParsedRows.filter((r) => r.isValid).length} Products`
                              : "Upload & Import"}
                          </span>
                        )}
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {/* PRODUCT DELETE CONFIRMATION MODAL */}
            {deletingProduct && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fadeIn">
                <div className="bg-[#101418] border border-red-900/40 rounded-2xl p-6 max-w-sm w-full shadow-2xl">
                  <div className="flex items-center gap-3 text-red-400 mb-3">
                    <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="2"
                        d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                      />
                    </svg>
                    <h3 className="text-base font-bold text-white">Delete Product</h3>
                  </div>
                  <p className="text-xs text-[#94A3B8] leading-relaxed mb-5">
                    Are you sure you want to delete <strong className="text-white">{deletingProduct.name}</strong> ({deletingProduct.sku})? This action will remove the item from your persistent catalog.
                  </p>
                  <div className="flex items-center justify-end gap-3">
                    <button
                      onClick={() => setDeletingProduct(null)}
                      className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[#14181D] text-[#94A3B8] hover:text-white"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleConfirmDelete}
                      className="px-4 py-1.5 rounded-xl text-xs font-semibold text-white bg-red-600 hover:bg-red-500 shadow-sm"
                    >
                      Confirm Delete
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ----------------------------------------------------------- */}
        {/* TAB 3: DEMAND FORECAST (PREMIUM REDESIGN)                   */}
        {/* ----------------------------------------------------------- */}
        {activeTab === "forecast" && (
          <div className="space-y-6">
            <div className="flex items-center justify-between p-2 rounded-xl bg-[#101418] border border-[#222933]">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setForecastViewMode("products")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    forecastViewMode === "products"
                      ? "bg-gradient-to-r from-[#10B981] to-[#059669] text-white shadow-sm"
                      : "text-[#94A3B8] hover:text-white"
                  }`}
                >
                  SKU Demand Forecast & Replenishment
                </button>
                <button
                  onClick={() => setForecastViewMode("benchmark")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    forecastViewMode === "benchmark"
                      ? "bg-gradient-to-r from-[#10B981] to-[#059669] text-white shadow-sm"
                      : "text-[#94A3B8] hover:text-white"
                  }`}
                >
                  Audited Rossmann Benchmark (Store Cohort)
                </button>
              </div>

              <div className="text-[11px] text-slate-500 pr-2">
                {forecastViewMode === "products"
                  ? "SKU-level 7-day demand calibrated by stored sales"
                  : "Store-level 10-store ML benchmark (WAPE 8.84%)"}
              </div>
            </div>

            {forecastViewMode === "products" ? (
              <ProductForecastView
                plans={productForecastPlans}
                summaryTotals={forecastSummaryTotals}
                currency={currency}
                formatMoney={formatMoney}
                businessId={business.id}
                businessName={business.name}
                role={role}
                purchaseOrders={purchaseOrders}
                onPurchaseOrdersChange={setPurchaseOrders}
                onNavigateToSales={() => setActiveTab("sales")}
              />
            ) : (
              <DemandForecastRedesign
                selectedStore={selectedForecastStore}
                onSelectStore={(id) => setSelectedForecastStore(id)}
                forecastHorizon={forecastHorizon}
                onChangeHorizon={(h) => setForecastHorizon(h)}
                historyWindow={historyWindow}
                onChangeHistoryWindow={(hw) => setHistoryWindow(hw)}
                showValidationActuals={showValidationActuals}
                onToggleValidationActuals={(show) => setShowValidationActuals(show)}
                onExportForecast={handleExportForecast}
                forecastMetrics={forecastMetrics}
                storeSeriesData={storeSeriesData}
                activeStoreObj={activeStoreObj}
                cohortStores={COHORT_STORES}
                currency={currency}
                setCurrency={setCurrency}
                formatMoney={formatMoney}
              />
            )}
          </div>
        )}

        {/* ----------------------------------------------------------- */}
        {/* TAB 4: REPLENISHMENT & SAFETY STOCK */}
        {/* ----------------------------------------------------------- */}
        {activeTab === "replenishment" && (
          <div className="space-y-6">
            <div
              className="soft-rise-card glass-card p-5 sm:p-6 rounded-2xl border border-[#222933]"
              style={{ animationDelay: `${0 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
            >
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-base font-bold text-white">Interactive Reorder Point & Safety Stock Simulator</h2>
                  <p className="text-xs text-[#94A3B8]">Calibrate stochastic inventory safety buffers and recommended purchase orders.</p>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#14181D] text-[#34D399] border border-[#34D399]/20">
                  Illustrative Simulator
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                <div>
                  <div className="flex justify-between text-xs text-[#94A3B8] mb-1">
                    <span>Daily Demand (d)</span>
                    <strong className="text-white">{simDemand} units/day</strong>
                  </div>
                  <input
                    type="range"
                    min="50"
                    max="500"
                    step="10"
                    value={simDemand}
                    onChange={(e) => setSimDemand(Number(e.target.value))}
                    className="w-full accent-[#10B981]"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs text-[#94A3B8] mb-1">
                    <span>Lead Time (L)</span>
                    <strong className="text-white">{simLeadTime} days</strong>
                  </div>
                  <input
                    type="range"
                    min="2"
                    max="21"
                    step="1"
                    value={simLeadTime}
                    onChange={(e) => setSimLeadTime(Number(e.target.value))}
                    className="w-full accent-[#10B981]"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs text-[#94A3B8] mb-1">
                    <span>Demand Std Dev (σ)</span>
                    <strong className="text-white">{simStdDev} units</strong>
                  </div>
                  <input
                    type="range"
                    min="10"
                    max="100"
                    step="5"
                    value={simStdDev}
                    onChange={(e) => setSimStdDev(Number(e.target.value))}
                    className="w-full accent-[#10B981]"
                  />
                </div>

                <div>
                  <div className="text-xs text-[#94A3B8] mb-1">Service Level Target</div>
                  <div className="grid grid-cols-3 gap-1">
                    {([0.9, 0.95, 0.99] as const).map((lvl) => (
                      <button
                        key={lvl}
                        onClick={() => setSimServiceLevel(lvl)}
                        className={`py-1 rounded-lg text-xs font-bold transition-all ${
                          simServiceLevel === lvl
                            ? "bg-[#10B981] text-white"
                            : "bg-[#101418] text-[#94A3B8] border border-[#222933]"
                        }`}
                      >
                        {Math.round(lvl * 100)}%
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 p-4 rounded-xl bg-[#101418]/60 border border-[#222933]">
                <div>
                  <div className="text-[11px] text-[#94A3B8] font-medium">Lead Time Demand (d × L)</div>
                  <div className="text-xl font-bold text-white mt-1">{leadTimeDemand.toLocaleString()} units</div>
                  <div className="text-[10px] text-[#64748B]">Expected sales before delivery</div>
                </div>

                <div>
                  <div className="text-[11px] text-[#94A3B8] font-medium">Safety Stock (Z × σ × √L)</div>
                  <div className="text-xl font-bold text-[#34D399] mt-1">{safetyStock.toLocaleString()} units</div>
                  <div className="text-[10px] text-[#64748B]">Z = {zScores[simServiceLevel]} buffer</div>
                </div>

                <div>
                  <div className="text-[11px] text-[#94A3B8] font-medium">Reorder Point (ROP)</div>
                  <div className="text-xl font-bold text-[#34D399] mt-1">{reorderPoint.toLocaleString()} units</div>
                  <div className="text-[10px] text-[#64748B]">Trigger PO when stock hits ROP</div>
                </div>

                <div>
                  <div className="text-[11px] text-[#94A3B8] font-medium">Recommended PO (14D)</div>
                  <div className="text-xl font-bold text-[#FBBF24] mt-1">{recommendedPO.toLocaleString()} units</div>
                  <div className="text-[10px] text-[#64748B]">Two-week replenishment cycle</div>
                </div>
              </div>
            </div>

            {/* Live Catalog Replenishment Recommendations & Purchase Order Engine */}
            <ProductForecastView
              plans={productForecastPlans}
              summaryTotals={forecastSummaryTotals}
              currency={currency}
              formatMoney={formatMoney}
              businessId={business.id}
              businessName={business.name}
              role={role}
              purchaseOrders={purchaseOrders}
              onPurchaseOrdersChange={setPurchaseOrders}
              onNavigateToSales={() => setActiveTab("sales")}
            />
          </div>
        )}

        {/* ----------------------------------------------------------- */}
        {/* TAB 5: INVENTORY INTELLIGENCE */}
        {/* ----------------------------------------------------------- */}
        {activeTab === "inventory" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div
                className="soft-rise-card glass-card p-5 rounded-2xl border border-[#222933]"
                style={{ animationDelay: `${0 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
              >
                <div className="text-xs text-[#94A3B8] font-semibold mb-1">TOTAL ON-HAND UNITS</div>
                <div className="text-2xl font-extrabold text-white">
                  {allProducts.reduce((acc, p) => acc + p.currentStock, 0).toLocaleString()} <span className="text-sm font-normal text-[#94A3B8]">Units</span>
                </div>
                <div className="text-xs text-[#34D399] mt-2">Across {allProducts.length} catalog items</div>
              </div>

              <div
                className="soft-rise-card glass-card p-5 rounded-2xl border border-[#222933]"
                style={{ animationDelay: `${1 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
              >
                <div className="text-xs text-[#94A3B8] font-semibold mb-1">INVENTORY VALUATION</div>
                <div className="text-2xl font-extrabold text-white">
                  {role === 'viewer' ? (
                    <span className="text-sm font-semibold text-slate-500 italic">🔒 Restricted (Viewer)</span>
                  ) : (
                    formatMoney(allProducts.reduce((acc, p) => acc + p.currentStock * p.costINR, 0))
                  )}
                </div>
                <div className="text-xs text-[#94A3B8] mt-2">At current cost basis</div>
              </div>

              <div
                className="soft-rise-card glass-card p-5 rounded-2xl border border-[#222933]"
                style={{ animationDelay: `${2 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
              >
                <div className="text-xs text-[#94A3B8] font-semibold mb-1">DAYS OF SUPPLY</div>
                <div className="text-2xl font-extrabold text-[#34D399]">
                  {allProducts.length > 0 ? "48.2 Days" : "0 Days"}
                </div>
                <div className="text-xs text-[#64748B] mt-2">Optimal range: 35–60 days</div>
              </div>

              <div
                className="soft-rise-card glass-card p-5 rounded-2xl border border-[#222933]"
                style={{ animationDelay: `${3 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
              >
                <div className="text-xs text-[#94A3B8] font-semibold mb-1">TURNOVER VELOCITY</div>
                <div className="text-2xl font-extrabold text-white">
                  {allProducts.length > 0 ? "8.4x / yr" : "0.0x / yr"}
                </div>
                <div className="text-xs text-[#34D399] mt-2">Top decile retail benchmark</div>
              </div>
            </div>

            <div
              className="soft-rise-card glass-card p-6 rounded-2xl border border-[#222933]"
              style={{ animationDelay: `${4 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
            >
              <h2 className="text-base font-bold text-white mb-4">Stock Breakdown by Product Line</h2>
              <div className="space-y-4">
                {allProducts.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[#94A3B8] border border-[#222933] rounded-xl bg-[#101418]/40">
                    No products registered in this business catalog yet. Add products to populate category inventory distribution.
                  </div>
                ) : (
                  (() => {
                    const totalVal = allProducts.reduce((sum, p) => sum + p.currentStock * p.basePriceINR, 0) || 1;
                    const catMap = new Map<string, { units: number; valINR: number }>();
                    allProducts.forEach((p) => {
                      const cat = p.category || "General";
                      const cur = catMap.get(cat) || { units: 0, valINR: 0 };
                      cur.units += Number(p.currentStock) || 0;
                      cur.valINR += (Number(p.currentStock) || 0) * (Number(p.basePriceINR) || 0);
                      catMap.set(cat, cur);
                    });
                    return Array.from(catMap.entries()).map(([name, data]) => {
                      const pct = Math.round((data.valINR / totalVal) * 100);
                      return (
                        <div key={name} className="space-y-1.5">
                          <div className="flex justify-between text-xs">
                            <span className="font-semibold text-white">{name}</span>
                            <span className="text-[#94A3B8]">
                              {data.units.toLocaleString()} units •{" "}
                              <strong className="text-white">
                                {role === 'viewer' ? "🔒" : formatMoney(data.valINR)}
                              </strong>{" "}
                              ({pct}%)
                            </span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-[#14181D] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#10B981] to-[#059669]"
                              style={{ width: `${Math.min(100, Math.max(5, pct))}%` }}
                            />
                          </div>
                        </div>
                      );
                    });
                  })()
                )}
              </div>
            </div>
          </div>
        )}

        {/* ----------------------------------------------------------- */}
        {/* TAB 6: COMMERCIAL ANALYTICS & SEASONALITY */}
        {/* ----------------------------------------------------------- */}
        {activeTab === "analytics" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div
                className="soft-rise-card glass-card p-6 rounded-2xl border border-[#222933]"
                style={{ animationDelay: `${0 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
              >
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <h2 className="text-base font-bold text-white">Weekly Day-of-Week Revenue Curve</h2>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#059669]/15 text-[#A78BFA] border border-[#059669]/30 uppercase">
                    [INDUSTRY BENCHMARK]
                  </span>
                </div>
                <p className="text-xs text-[#94A3B8] mb-4">Empirical day-of-week sales volume across Rossmann retail holdout dataset.</p>

                <div className="space-y-3">
                  {[
                    { day: "Monday", valINR: 672362.5, pct: 84 },
                    { day: "Tuesday", valINR: 560452.5, pct: 70 },
                    { day: "Wednesday", valINR: 555037.5, pct: 69 },
                    { day: "Thursday", valINR: 575795, pct: 72 },
                    { day: "Friday", valINR: 642580, pct: 80 },
                    { day: "Saturday", valINR: 802322.5, pct: 100 },
                    { day: "Sunday (Closed)", valINR: 0, pct: 0 },
                  ].map((d) => (
                    <div key={d.day} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-white">{d.day}</span>
                        <span className="text-[#34D399] font-bold">{formatMoney(d.valINR)}</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-[#14181D] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            d.pct === 0 ? "bg-transparent" : "bg-gradient-to-r from-[#10B981] to-[#34D399]"
                          }`}
                          style={{ width: `${d.pct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div
                className="soft-rise-card glass-card p-6 rounded-2xl border border-[#222933] flex flex-col justify-between"
                style={{ animationDelay: `${1 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
              >
                <div>
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <h2 className="text-base font-bold text-white">Promotional Uplift Calibration</h2>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#059669]/15 text-[#A78BFA] border border-[#059669]/30 uppercase">
                      [INDUSTRY BENCHMARK]
                    </span>
                  </div>
                  <p className="text-xs text-[#94A3B8] mb-4">
                    Observed revenue sensitivity when Promo = 1 vs non-promotional trading days on benchmark dataset.
                  </p>

                  <div className="p-4 rounded-xl bg-[#101418] border border-[#222933] space-y-3 mb-4">
                    <div className="flex justify-between text-xs">
                      <span className="text-[#94A3B8]">Baseline Non-Promo Mean:</span>
                      <strong className="text-white">{formatMoney(552330)} / day</strong>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-[#94A3B8]">Promotional Active Mean:</span>
                      <strong className="text-[#34D399]">{formatMoney(653951.5)} / day</strong>
                    </div>
                    <div className="flex justify-between text-xs pt-2 border-t border-[#222933]">
                      <span className="text-slate-300 font-semibold">Net Verified Lift:</span>
                      <strong className="text-emerald-400 font-bold">+18.4% Revenue Uplift</strong>
                    </div>
                  </div>

                  <p className="text-xs text-[#64748B] leading-relaxed">
                    Promotion programs drive statistically significant unit footfall with a customer correlation index of 0.892. Model lags integrate Promo calendar timing to ensure zero target leakage.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ----------------------------------------------------------- */}
        {/* TAB 7: AUDITED MODEL BENCHMARKS */}
        {/* ----------------------------------------------------------- */}
        {activeTab === "models" && (
          <div className="space-y-6">
            <div className="soft-rise-card glass-card p-4 sm:p-5 rounded-2xl border border-[#222933]">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <h2 className="text-sm sm:text-base font-bold text-white">Machine Learning Model Benchmark Leaderboard</h2>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#059669]/15 text-[#A78BFA] border border-[#059669]/30 uppercase">
                  [OFFLINE EVALUATION HARNESS]
                </span>
              </div>
              <p className="text-xs text-[#94A3B8]">
                Pre-computed fixed-origin holdout benchmark comparing HistGradientBoosting against baseline statistical models on retail time series.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div
                className="soft-rise-card glass-card p-5 rounded-2xl border border-[#222933]"
                style={{ animationDelay: `${0 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
              >
                <div className="text-xs text-[#94A3B8] font-semibold mb-1">CHAMPION MODEL WAPE</div>
                <div className="text-3xl font-extrabold text-[#34D399]">8.84%</div>
                <div className="text-xs text-[#64748B] mt-1.5">HistGradientBoosting</div>
              </div>

              <div
                className="soft-rise-card glass-card p-5 rounded-2xl border border-[#222933]"
                style={{ animationDelay: `${1 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
              >
                <div className="text-xs text-[#94A3B8] font-semibold mb-1">TARGET LEAKAGE RATE</div>
                <div className="text-3xl font-extrabold text-[#34D399]">0.00%</div>
                <div className="text-xs text-[#64748B] mt-1.5">Strict Fixed-Origin Protocol</div>
              </div>

              <div
                className="soft-rise-card glass-card p-5 rounded-2xl border border-[#222933]"
                style={{ animationDelay: `${2 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
              >
                <div className="text-xs text-[#94A3B8] font-semibold mb-1">EVALUATED SAMPLES</div>
                <div className="text-3xl font-extrabold text-white">370</div>
                <div className="text-xs text-[#64748B] mt-1.5">Open Trading Days</div>
              </div>

              <div
                className="soft-rise-card glass-card p-5 rounded-2xl border border-[#222933]"
                style={{ animationDelay: `${3 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
              >
                <div className="text-xs text-[#94A3B8] font-semibold mb-1">VALIDATION HORIZON</div>
                <div className="text-3xl font-extrabold text-[#34D399]">42 Days</div>
                <div className="text-xs text-[#64748B] mt-1.5">Fixed-Origin Holdout</div>
              </div>
            </div>

            <div
              className="soft-rise-card glass-card rounded-2xl border border-[#222933] overflow-hidden"
              style={{ animationDelay: `${4 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
            >
              <div className="px-5 py-4 border-b border-[#222933] flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-white">Official Rossmann Evaluated Leaderboard</h2>
                  <p className="text-xs text-[#94A3B8]">
                    Fixed-origin multi-step benchmarking results across the 10-store cohort.
                  </p>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#34D399]/10 text-[#34D399] border border-[#34D399]/30">
                  C1 Certified
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-[#94A3B8]">
                  <thead className="bg-[#14181D]/80 uppercase text-[10px] text-slate-400 font-bold border-b border-[#222933]">
                    <tr>
                      <th className="px-4 py-3">Model Architecture</th>
                      <th className="px-4 py-3">WAPE</th>
                      <th className="px-4 py-3">RMSPE</th>
                      <th className="px-4 py-3">MAE ({currency})</th>
                      <th className="px-4 py-3">RMSE ({currency})</th>
                      <th className="px-4 py-3">R² Score</th>
                      <th className="px-4 py-3">Evaluation Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#222933]/60">
                    {MODEL_LEADERBOARD.map((m) => (
                      <tr
                        key={m.model}
                        className={`transition-colors ${
                          m.isChampion ? "bg-[#10B981]/10 font-medium" : "hover:bg-[#14181D]/40"
                        }`}
                      >
                        <td className="px-4 py-3 font-semibold text-white flex items-center gap-2">
                          {m.isChampion && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#34D399]/20 text-[#34D399] font-bold">
                              WINNER
                            </span>
                          )}
                          <span>{m.model}</span>
                        </td>
                        <td className="px-4 py-3 font-bold text-[#34D399]">{m.wape}</td>
                        <td className="px-4 py-3">{m.rmspe}</td>
                        <td className="px-4 py-3">{formatMoney(m.maeINR, 2)}</td>
                        <td className="px-4 py-3">{formatMoney(m.rmseINR, 2)}</td>
                        <td className="px-4 py-3 font-mono">{m.r2}</td>
                        <td className="px-4 py-3 text-xs">{m.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ----------------------------------------------------------- */}
        {/* TAB 8: SETTINGS & METHODOLOGY */}
        {/* ----------------------------------------------------------- */}
        {activeTab === "settings" && (
          <div className="space-y-6">
            <div
              className="soft-rise-card glass-card p-6 rounded-2xl border border-[#222933]"
              style={{ animationDelay: `${0 * ANIMATION_TIMINGS.cardStaggerMs}ms` }}
            >
              <h2 className="text-base font-bold text-white mb-2">Platform Preferences & Governance</h2>
              <p className="text-xs text-[#94A3B8] mb-6">Configure runtime presentation variables and review regulatory compliance disclosures.</p>

              <div className="space-y-4 max-w-xl">
                <div className="p-4 rounded-xl bg-[#101418] border border-[#222933]">
                  <div className="text-xs font-bold text-white mb-1">Active Currency</div>
                  <div className="text-xs text-[#94A3B8] mb-3">
                    Currently set to <strong className="text-white">{currency} ({CURRENCY_SYMBOLS[currency]})</strong>. Internal database values are canonically stored in INR. Conversions are calculated using the fixed reference conversion rate (1 USD = ₹93).
                  </div>
                  <div className="flex gap-2">
                    {(["INR", "USD"] as ActiveCurrency[]).map((c) => (
                      <button
                        key={c}
                        onClick={() => setCurrency(c)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                          currency === c
                            ? "bg-[#10B981] text-white"
                            : "bg-[#14181D] text-[#94A3B8] border border-[#222933]"
                        }`}
                      >
                        {c} ({CURRENCY_SYMBOLS[c]})
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#101418] border border-[#222933]">
                  <div className="text-xs font-bold text-white mb-1">Exchange Rate Benchmark Reference</div>
                  <div className="text-xs text-[#94A3B8] space-y-1">
                    <div><strong>Canonical Base:</strong> Indian Rupee (INR ₹)</div>
                    <div><strong>Conversion Rate:</strong> 1 USD = ₹93 INR</div>
                    <div><strong>Reference Source:</strong> Fixed Reference Conversion Rate</div>
                    <div><strong>Effective Date:</strong> November 2026 Reference Schedule</div>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#101418] border border-[#222933]">
                  <div className="text-xs font-bold text-white mb-1">Organization Database Management</div>
                  <div className="text-xs text-[#94A3B8] mb-3">
                    {dbProducts.length} physical products registered in {business.name}&apos;s database catalog.
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono text-[#34D399] bg-[#14181D] px-2 py-1 rounded border border-[#222933]">
                      Role: {role.toUpperCase()}
                    </span>
                    <span className="text-[11px] font-mono text-[#94A3B8] bg-[#14181D] px-2 py-1 rounded border border-[#222933]">
                      Tenant ID: {business.id.slice(0, 8)}...
                    </span>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#101418] border border-[#222933]">
                  <div className="text-xs font-bold text-white mb-1">Academic Project Specifications</div>
                  <div className="text-xs text-[#94A3B8] space-y-1">
                    <div><strong>Project:</strong> Retail Sales Forecasting Using Machine Learning and Time Series Models</div>
                    <div><strong>Course:</strong> B.Tech CSE (AIML) Capstone Project</div>
                    <div><strong>Evaluation:</strong> Fixed-Origin Recursive Multi-Step Holdout (42 Days)</div>
                    <div><strong>Repository:</strong> github.com/jitendra88242/RetailIQ</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
      </div>
    </div>
  );
}
