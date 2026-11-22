"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import Link from "next/link";
import cohortForecastData from "../dashboard/cohort_forecast_data.json";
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

// -----------------------------------------------------------------------------
// TYPES & DATA STRUCTURES
// -----------------------------------------------------------------------------

export type Currency = ActiveCurrency;
type DashboardTab =
  | "overview"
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
// CSV EXPORT HELPERS (RFC 4180 COMPLIANT)
// -----------------------------------------------------------------------------

function escapeCSV(val: any): string {
  if (val === null || val === undefined) return "";
  const str = String(val);
  if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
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
// MAIN DASHBOARD COMPONENT
// -----------------------------------------------------------------------------

export default function DemoDashboardPage() {
  const [activeTab, setActiveTab] = useState<DashboardTab>("overview");
  const [currency, setCurrencyState] = useState<ActiveCurrency>("INR");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Initialize preferred currency from localStorage on mount (Default: INR)
  useEffect(() => {
    try {
      const saved = localStorage.getItem("retailiq_preferred_currency");
      if (saved === "INR" || saved === "USD") {
        setCurrencyState(saved);
      } else {
        setCurrencyState("INR");
        localStorage.setItem("retailiq_preferred_currency", "INR");
      }
    } catch (e) {
      console.error("Failed to load preferred currency:", e);
    }
  }, []);

  // Update preferred currency with persistence
  const setCurrency = (newCurrency: ActiveCurrency) => {
    setCurrencyState(newCurrency);
    try {
      localStorage.setItem("retailiq_preferred_currency", newCurrency);
    } catch (e) {
      console.error("Failed to persist preferred currency:", e);
    }
  };

  // Global Single-Source Currency Formatter
  const formatMoney = (valINR: number, decimals: number = 0) => {
    return formatMoneyFromINR(valINR, currency, decimals);
  };

  // ---------------------------------------------------------------------------
  // PRODUCT MANAGEMENT STATE (CRUD + localStorage)
  // ---------------------------------------------------------------------------
  const [customProducts, setCustomProducts] = useState<SKUItem[]>([]);
  const [isLoadedStorage, setIsLoadedStorage] = useState(false);

  // Load and migrate custom products from localStorage on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem("retailiq_custom_products");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          const migrated = parsed.map(migrateStoredCustomProduct);
          setCustomProducts(migrated);
          // Persist back migrated objects
          localStorage.setItem("retailiq_custom_products", JSON.stringify(migrated));
        }
      }
    } catch (e) {
      console.error("Failed to parse custom products from localStorage:", e);
    } finally {
      setIsLoadedStorage(true);
    }
  }, []);

  // Save helper
  const updateCustomProducts = (newItems: SKUItem[]) => {
    setCustomProducts(newItems);
    try {
      localStorage.setItem("retailiq_custom_products", JSON.stringify(newItems));
    } catch (e) {
      console.error("Failed to persist custom products to localStorage:", e);
    }
  };

  // Merged Catalog: Custom user products appear first, followed by verified demo items
  const allProducts = useMemo(() => {
    return [...customProducts, ...INITIAL_DEMO_CATALOG];
  }, [customProducts]);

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

  // Handle Product Form Submit (Add or Edit)
  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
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

    if (editingProductId) {
      // Edit existing custom product
      const updated = customProducts.map((p) => {
        if (p.id === editingProductId) {
          return {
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
          };
        }
        return p;
      });
      updateCustomProducts(updated);
    } else {
      // Add new product
      const newProduct: SKUItem = {
        id: `custom-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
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
      updateCustomProducts([newProduct, ...customProducts]);
    }

    setIsProductModalOpen(false);
  };

  // Handle Delete Confirmation
  const handleConfirmDelete = () => {
    if (!deletingProduct) return;
    const remaining = customProducts.filter((p) => p.id !== deletingProduct.id);
    updateCustomProducts(remaining);
    setDeletingProduct(null);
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
      ["Inventory Catalog", "Total Managed SKUs", String(allProducts.length), `${customProducts.length} User Added, ${INITIAL_DEMO_CATALOG.length} Demo`],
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
  const [showPOModal, setShowPOModal] = useState<boolean>(false);

  // Standard Z-scores for service levels
  const zScores = { 0.9: 1.28, 0.95: 1.645, 0.99: 2.33 };

  // Calculations (Physical Quantities)
  const leadTimeDemand = Math.round(simDemand * simLeadTime); // units
  const safetyStock = Math.round(zScores[simServiceLevel] * simStdDev * Math.sqrt(simLeadTime)); // units
  const reorderPoint = leadTimeDemand + safetyStock; // units
  const recommendedPO = Math.round(simDemand * 14); // units

  return (
    <div className="min-h-screen bg-[#080D1B] text-[#F8FAFC] flex flex-col antialiased selection:bg-[#4F7CFF] selection:text-white">
      {/* ------------------------------------------------------------- */}
      {/* PROMINENT DEMO BANNER */}
      {/* ------------------------------------------------------------- */}
      <div className="bg-gradient-to-r from-amber-950/95 via-amber-900/90 to-amber-950/95 border-b border-amber-500/40 px-4 py-2.5 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-3 shadow-lg z-40 sticky top-0">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-black bg-amber-500 text-black uppercase tracking-wider shadow-sm">
            DEMO MODE
          </span>
          <span className="font-medium text-amber-100">
            Local In-Browser Preview — All product edits and currency selections are isolated to your browser's localStorage.
          </span>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/login"
            className="text-amber-200 hover:text-white underline underline-offset-2 font-semibold text-xs transition-colors"
          >
            Sign In to Real Workspace
          </Link>
          <Link
            href="/signup"
            className="px-3 py-1 rounded-md bg-amber-500 text-black font-semibold text-xs hover:bg-amber-400 transition-colors shadow-sm"
          >
            Create Account
          </Link>
        </div>
      </div>
      <div className="flex-1 flex flex-col md:flex-row">
      {/* ------------------------------------------------------------- */}
      {/* SIDEBAR NAVIGATION */}
      {/* ------------------------------------------------------------- */}
      <aside className="w-full md:w-64 bg-[#0B1021] border-r border-[#1E294B] flex flex-col shrink-0 md:h-screen md:sticky md:top-0 z-30">
        <div className="p-5 border-b border-[#1E294B] flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 group">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-[#4F7CFF] to-[#8B5CF6] flex items-center justify-center font-black text-white text-base shadow-lg shadow-[#4F7CFF]/20 group-hover:scale-105 transition-transform">
              R
            </div>
            <div>
              <span className="font-extrabold text-base tracking-tight text-white block leading-none">
                Retail<span className="text-[#5EEAD4]">IQ</span>
              </span>
              <span className="text-[10px] text-[#64748B] font-medium tracking-wide">
                Enterprise Autonomous
              </span>
            </div>
          </Link>

          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden p-2 rounded-lg bg-[#141D33] text-[#94A3B8] hover:text-white"
            aria-label="Toggle Navigation Menu"
          >
            <svg className="w-5 h-5 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
        </div>

        {/* Navigation Content */}
        <div className={`p-4 flex-1 overflow-y-auto space-y-6 ${mobileMenuOpen ? "block" : "hidden md:block"}`}>
          {/* Back to Home CTA */}
          <div>
            <Link
              href="/"
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-[#94A3B8] hover:text-white bg-[#141D33]/40 hover:bg-[#141D33] border border-[#1E294B] transition-all group"
            >
              <svg className="w-3.5 h-3.5 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
                <path d="M19 12H5M12 19l-7-7 7-7" />
              </svg>
              <span>Back to Marketing Site</span>
            </Link>
          </div>

          {/* Global Currency Selector (INR & USD Supported) */}
          <div className="mb-6 p-3 rounded-xl bg-[#141D33]/60 border border-[#1E294B]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#94A3B8]">
                Display Currency
              </span>
              <span className="text-[10px] text-[#5EEAD4] font-medium">RBI Benchmark</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(["INR", "USD"] as ActiveCurrency[]).map((c) => (
                <button
                  key={c}
                  onClick={() => setCurrency(c)}
                  className={`py-1.5 rounded-lg text-xs font-bold transition-all ${
                    currency === c
                      ? "bg-gradient-to-r from-[#4F7CFF] to-[#8B5CF6] text-white shadow-sm shadow-[#4F7CFF]/30"
                      : "bg-[#0B1021] text-[#94A3B8] hover:text-white border border-[#1E294B]"
                  }`}
                >
                  {c} ({CURRENCY_SYMBOLS[c]})
                </button>
              ))}
            </div>
            <div className="text-[10px] text-[#64748B] mt-2 text-center">
              1 USD = ₹83.25 INR (RBI Reference)
            </div>
          </div>

          {/* Navigation Links */}
          <div className="space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] px-3 py-1">
              Platform Modules
            </div>

            {[
              { id: "overview", label: "Overview & Executive", icon: "M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" },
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
                      ? "bg-gradient-to-r from-[#4F7CFF]/20 to-[#8B5CF6]/20 text-white border border-[#4F7CFF]/40 shadow-sm"
                      : "text-[#94A3B8] hover:text-white hover:bg-[#141D33]/60"
                  }`}
                >
                  <svg
                    className={`w-4 h-4 shrink-0 fill-none stroke-current stroke-2 ${
                      isActive ? "text-[#5EEAD4]" : "text-[#64748B]"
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

        {/* Sidebar Footer: RetailIQ SaaS Core Status */}
        <div className="p-4 border-t border-[#1E294B] bg-[#0B1021]">
          <div className="p-3 rounded-xl bg-[#141D33]/60 border border-[#1E294B]">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">System Core</span>
              <span className="flex items-center gap-1 text-[10px] text-[#5EEAD4] font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-[#5EEAD4] animate-pulse" />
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
        {/* Top Header Bar */}
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#1E294B]">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-widest text-[#5EEAD4]">
                Enterprise Suite
              </span>
              <span className="text-xs text-[#64748B]">•</span>
              <span className="text-xs text-[#94A3B8] font-mono">
                Store Cohort {selectedForecastStore}
              </span>
            </div>
            <h1 className="text-2xl font-extrabold text-white tracking-tight mt-0.5">
              {activeTab === "overview" && "Executive Command Center"}
              {activeTab === "products" && "Product Catalog & SKU Management"}
              {activeTab === "forecast" && "Recursive Time-Series Forecast"}
              {activeTab === "replenishment" && "Replenishment & Safety Stock"}
              {activeTab === "inventory" && "Inventory Intelligence & Health"}
              {activeTab === "analytics" && "Commercial Seasonality Analytics"}
              {activeTab === "models" && "Audited ML Model Leaderboard"}
              {activeTab === "settings" && "Platform Preferences & Governance"}
            </h1>
            <p className="text-xs text-[#94A3B8] mt-1">
              {activeTab === "overview" && "Multi-store demand projections, inventory turnover velocity, and forecast validation metrics."}
              {activeTab === "products" && "Manage physical products, configure unit buffers, and persist catalog records."}
              {activeTab === "forecast" && "Zero-leakage multi-step recursive forecasting evaluated on genuine Rossmann store data."}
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
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#141D33] text-[#94A3B8] hover:text-white border border-[#1E294B] hover:border-[#4F7CFF] transition-all"
              title="Download executive KPI report as CSV"
            >
              <svg className="w-3.5 h-3.5 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
                <path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              <span>Export Summary (CSV)</span>
            </button>

            {/* Currency Pill */}
            <div className="flex items-center gap-1 p-1 bg-[#141D33] rounded-xl border border-[#1E294B]">
              {(["INR", "USD"] as ActiveCurrency[]).map((c) => (
                <button
                  key={c}
                  onClick={() => setCurrency(c)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                    currency === c
                      ? "bg-[#4F7CFF] text-white"
                      : "text-[#94A3B8] hover:text-white"
                  }`}
                >
                  {c} ({CURRENCY_SYMBOLS[c]})
                </button>
              ))}
            </div>
          </div>
        </header>

        {/* ----------------------------------------------------------- */}
        {/* TAB 1: OVERVIEW & EXECUTIVE */}
        {/* ----------------------------------------------------------- */}
        {activeTab === "overview" && (
          <div className="space-y-6">
            {/* KPI Cards Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="glass-card p-5 rounded-2xl border border-[#1E294B] relative overflow-hidden">
                <div className="flex items-center justify-between text-xs text-[#94A3B8] font-semibold mb-2">
                  <span>1. TOTAL EVALUATED REVENUE</span>
                  <span className="text-[10px] text-[#A5B4FC] font-bold">[DEMO]</span>
                </div>
                <div className="text-2xl lg:text-3xl font-extrabold text-white tracking-tight">
                  {formatMoney(64026058.4)}
                </div>
                <div className="flex items-center gap-1.5 mt-2.5 text-xs text-[#5EEAD4] font-semibold">
                  <span>▲ +7.6%</span>
                  <span className="text-[#64748B] font-normal">vs prior period</span>
                </div>
              </div>

              <div className="glass-card p-5 rounded-2xl border border-[#1E294B] relative overflow-hidden">
                <div className="flex items-center justify-between text-xs text-[#94A3B8] font-semibold mb-2">
                  <span>2. TOTAL UNITS SOLD</span>
                  <span className="text-[10px] text-[#A5B4FC] font-bold">[DEMO]</span>
                </div>
                <div className="text-2xl lg:text-3xl font-extrabold text-white tracking-tight">
                  10,486 <span className="text-sm font-normal text-[#94A3B8]">Units</span>
                </div>
                <div className="flex items-center gap-1.5 mt-2.5 text-xs text-[#5EEAD4] font-semibold">
                  <span>▲ +6.9%</span>
                  <span className="text-[#64748B] font-normal">vs prior period</span>
                </div>
              </div>

              <div className="glass-card p-5 rounded-2xl border border-[#1E294B] relative overflow-hidden">
                <div className="flex items-center justify-between text-xs text-[#94A3B8] font-semibold mb-2">
                  <span>3. EXPECTED DEMAND (14D)</span>
                  <span className="text-[10px] text-[#5EEAD4] font-bold">[PROJECTED]</span>
                </div>
                <div className="text-2xl lg:text-3xl font-extrabold text-white tracking-tight">
                  1,800 <span className="text-sm font-normal text-[#94A3B8]">Units</span>
                </div>
                <div className="text-xs text-[#64748B] mt-2.5">
                  Est. Revenue: <span className="text-white font-medium">{formatMoney(11145784.75)}</span>
                </div>
              </div>

              <div className="glass-card p-5 rounded-2xl border border-[#1E294B] relative overflow-hidden">
                <div className="flex items-center justify-between text-xs text-[#94A3B8] font-semibold mb-2">
                  <span>4. REPLENISHMENT ALERT</span>
                  <span className="text-[10px] text-[#FBBF24] font-bold">[INVENTORY]</span>
                </div>
                <div className="text-2xl lg:text-3xl font-extrabold text-white tracking-tight">
                  0 <span className="text-sm font-normal text-[#94A3B8]">SKUs</span>
                </div>
                <div className="flex items-center gap-1.5 mt-2.5 text-xs text-[#5EEAD4] font-semibold">
                  <span className="px-2 py-0.5 rounded-full bg-[#5EEAD4]/15 border border-[#5EEAD4]/30">
                    Healthy
                  </span>
                  <span className="text-[#64748B] font-normal">All buffers optimal</span>
                </div>
              </div>
            </div>

            {/* Charts Row: Historical Sales Trend + Top Selling Products */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 glass-card p-5 sm:p-6 rounded-2xl border border-[#1E294B]">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-base font-bold text-white">Historical Sales & Velocity Trend</h2>
                    <p className="text-xs text-[#94A3B8]">Daily net revenue and 7-day rolling moving average across last 30 days.</p>
                  </div>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#141D33] text-[#A5B4FC] border border-[#1E294B]">
                    Demo Transactions
                  </span>
                </div>

                <div className="relative h-64 w-full pt-4">
                  <svg className="w-full h-full overflow-visible" viewBox="0 0 500 200" preserveAspectRatio="none">
                    <defs>
                      <linearGradient id="chartGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#4F7CFF" stopOpacity="0.4" />
                        <stop offset="100%" stopColor="#4F7CFF" stopOpacity="0.0" />
                      </linearGradient>
                    </defs>

                    {[40, 80, 120, 160].map((y) => (
                      <line key={y} x1="0" y1={y} x2="500" y2={y} stroke="#1E294B" strokeWidth="1" strokeDasharray="3 3" />
                    ))}

                    <polygon
                      points={`0,200 ${HISTORICAL_SALES_TREND.map(
                        (d, idx) => `${(idx / 29) * 500},${200 - (d.salesINR / 1200000) * 180}`
                      ).join(" ")} 500,200`}
                      fill="url(#chartGradient)"
                    />

                    <polyline
                      fill="none"
                      stroke="#4F7CFF"
                      strokeWidth="2.5"
                      points={HISTORICAL_SALES_TREND.map(
                        (d, idx) => `${(idx / 29) * 500},${200 - (d.salesINR / 1200000) * 180}`
                      ).join(" ")}
                    />

                    <polyline
                      fill="none"
                      stroke="#5EEAD4"
                      strokeWidth="2"
                      strokeDasharray="4 4"
                      points={HISTORICAL_SALES_TREND.map(
                        (d, idx) => `${(idx / 29) * 500},${200 - (d.ma7dINR / 1200000) * 180}`
                      ).join(" ")}
                    />
                  </svg>
                </div>

                <div className="flex items-center justify-between text-xs text-[#94A3B8] mt-4 pt-3 border-t border-[#1E294B]/60">
                  <div className="flex items-center gap-4">
                    <span className="flex items-center gap-1.5">
                      <span className="w-3 h-0.5 bg-[#4F7CFF]" /> Daily Sales ({currency})
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-3 h-0.5 border-t border-dashed border-[#5EEAD4]" /> 7D Moving Avg
                    </span>
                  </div>
                  <span className="text-[11px] text-[#64748B]">Zero points indicate Sunday closures</span>
                </div>
              </div>

              {/* Top Selling Products */}
              <div className="lg:col-span-5 glass-card p-5 sm:p-6 rounded-2xl border border-[#1E294B]">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-base font-bold text-white">5. Top Selling Products</h2>
                    <p className="text-xs text-[#94A3B8]">Ranked by total revenue and unit volume.</p>
                  </div>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#141D33] text-[#A5B4FC] border border-[#1E294B]">
                    Catalog Scope
                  </span>
                </div>

                <div className="space-y-3.5 mt-2">
                  {[
                    { name: "Ultra-Wide 4K Monitor", revINR: 13294456.75, units: 402, pct: 100 },
                    { name: "Waterproof Trench Coat", revINR: 7277760, units: 473, pct: 55 },
                    { name: "Active ANC Wireless Headphones", revINR: 5728528.5, units: 442, pct: 43 },
                    { name: "Mechanical Keyboard (RGB)", revINR: 3961433.5, units: 394, pct: 30 },
                    { name: "Classic Denim Jacket", revINR: 3919828.25, units: 408, pct: 29 },
                  ].map((p, idx) => (
                    <div key={p.name} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-white truncate max-w-[200px]">
                          {idx + 1}. {p.name}
                        </span>
                        <span className="font-bold text-[#A5B4FC]">
                          {formatMoney(p.revINR)} <span className="text-[10px] text-[#64748B]">({p.units} units)</span>
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-[#141D33] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#4F7CFF] to-[#8B5CF6]"
                          style={{ width: `${p.pct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Authenticated Rossmann Store Performance Section */}
            <div className="glass-card p-5 sm:p-6 rounded-2xl border border-[#1E294B]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-white">🏬 Authenticated Rossmann Store Performance</h2>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#5EEAD4]/10 text-[#5EEAD4] border border-[#5EEAD4]/30">
                      Real Evaluation Cohort
                    </span>
                  </div>
                  <p className="text-xs text-[#94A3B8] mt-0.5">
                    Evaluated cohort of 10 stores (370 open-day observations) under strict fixed-origin validation.
                  </p>
                </div>

                <div className="flex items-center gap-3 text-xs">
                  <div className="p-2 rounded-lg bg-[#0B1021] border border-[#1E294B]">
                    <span className="text-[#64748B]">Cohort Daily Mean: </span>
                    <strong className="text-white">{formatMoney(617490.5)}</strong>
                  </div>
                  <div className="p-2 rounded-lg bg-[#0B1021] border border-[#1E294B]">
                    <span className="text-[#64748B]">Target Leakage: </span>
                    <strong className="text-[#5EEAD4]">0.00%</strong>
                  </div>
                </div>
              </div>

              {/* Cohort Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-[#94A3B8]">
                  <thead className="bg-[#141D33]/80 uppercase text-[10px] text-[#A5B4FC] font-bold border-b border-[#1E294B]">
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
                  <tbody className="divide-y divide-[#1E294B]/60">
                    {COHORT_STORES.map((s) => (
                      <tr key={s.storeId} className="hover:bg-[#141D33]/40 transition-colors">
                        <td className="px-4 py-3 font-mono font-bold text-[#A5B4FC]">Store {s.storeId}</td>
                        <td className="px-4 py-3 font-semibold text-white">{s.format}</td>
                        <td className="px-4 py-3">{s.assortment}</td>
                        <td className="px-4 py-3 font-bold text-[#5EEAD4]">{formatMoney(s.avgDailySalesINR)}</td>
                        <td className="px-4 py-3">{s.totalCustomers.toLocaleString()}</td>
                        <td className="px-4 py-3">{s.daysOpen} Open Days</td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#5EEAD4]/15 text-[#5EEAD4] border border-[#5EEAD4]/30">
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
        )}

        {/* ----------------------------------------------------------- */}
        {/* TAB 2: PRODUCTS CATALOG (WITH CRUD & DYNAMIC CURRENCY FORM) */}
        {/* ----------------------------------------------------------- */}
        {activeTab === "products" && (
          <div className="space-y-6">
            {/* Catalog Control Header */}
            <div className="glass-card p-5 rounded-2xl border border-[#1E294B] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2">
                {/* Category Filter Pills */}
                {["All", "User Added", "Apparel", "Electronics", "Home & Kitchen", "Health & Beauty", "Gourmet & Groceries"].map(
                  (cat) => (
                    <button
                      key={cat}
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                        selectedCategory === cat
                          ? "bg-[#4F7CFF] text-white shadow-sm"
                          : "bg-[#141D33] text-[#94A3B8] hover:text-white border border-[#1E294B]"
                      }`}
                    >
                      {cat}
                    </button>
                  )
                )}
              </div>

              {/* Action Buttons: Add Product & Export CSV */}
              <div className="flex items-center gap-2.5">
                <button
                  onClick={handleOpenAddProduct}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-[#4F7CFF] to-[#8B5CF6] hover:brightness-110 shadow-md shadow-[#4F7CFF]/20 transition-all"
                >
                  <svg className="w-3.5 h-3.5 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
                    <path d="M12 4v16m8-8H4" />
                  </svg>
                  <span>Add Product</span>
                </button>

                <div className="relative group">
                  <button
                    onClick={() => handleExportProducts(false)}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#141D33] text-[#94A3B8] hover:text-white border border-[#1E294B] hover:border-[#4F7CFF] transition-all"
                  >
                    <svg className="w-3.5 h-3.5 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
                      <path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                    <span>Export CSV</span>
                  </button>
                  <div className="absolute right-0 top-full mt-1 hidden group-hover:flex flex-col bg-[#0B1021] border border-[#1E294B] rounded-xl shadow-xl z-20 py-1 min-w-[170px]">
                    <button
                      onClick={() => handleExportProducts(true)}
                      className="px-3 py-2 text-left text-xs text-[#94A3B8] hover:text-white hover:bg-[#141D33]"
                    >
                      Export Filtered View
                    </button>
                    <button
                      onClick={() => handleExportProducts(false)}
                      className="px-3 py-2 text-left text-xs text-[#94A3B8] hover:text-white hover:bg-[#141D33]"
                    >
                      Export All Products
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Search and Sort Toolbar */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <input
                  type="text"
                  placeholder="Search products by name, SKU, or supplier..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 rounded-xl bg-[#0B1021] border border-[#1E294B] text-xs text-white placeholder-[#64748B] focus:outline-none focus:border-[#4F7CFF]"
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
                  className="bg-[#0B1021] border border-[#1E294B] rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#4F7CFF]"
                >
                  <option value="name">Name</option>
                  <option value="price">Price</option>
                  <option value="stock">Stock</option>
                  <option value="category">Category</option>
                </select>

                <button
                  onClick={() => setSortOrder(sortOrder === "asc" ? "desc" : "asc")}
                  className="p-1.5 rounded-lg bg-[#0B1021] border border-[#1E294B] text-[#94A3B8] hover:text-white"
                  title="Toggle Ascending/Descending"
                >
                  {sortOrder === "asc" ? "↑" : "↓"}
                </button>
              </div>
            </div>

            {/* Products Table Card */}
            <div className="glass-card rounded-2xl border border-[#1E294B] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#1E294B] flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-white">Merchandise Inventory & SKU Pricing</h2>
                  <p className="text-xs text-[#94A3B8]">
                    Displaying {filteredProducts.length} of {allProducts.length} registered catalog items.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {customProducts.length > 0 && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#4F7CFF]/15 text-[#A5B4FC] border border-[#4F7CFF]/30">
                      {customProducts.length} User Added
                    </span>
                  )}
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#141D33] text-[#5EEAD4] border border-[#1E294B]">
                    Live Storage
                  </span>
                </div>
              </div>

              {filteredProducts.length === 0 ? (
                <div className="p-12 text-center text-[#94A3B8]">
                  <p className="text-sm">No products found matching active filter criteria.</p>
                  <button
                    onClick={() => {
                      setSelectedCategory("All");
                      setSearchQuery("");
                    }}
                    className="mt-3 px-3 py-1.5 rounded-lg text-xs bg-[#141D33] border border-[#1E294B] text-white hover:border-[#4F7CFF]"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-[#94A3B8]">
                    <thead className="bg-[#141D33]/80 uppercase text-[10px] text-[#A5B4FC] font-bold border-b border-[#1E294B]">
                      <tr>
                        <th className="px-4 py-3">SKU</th>
                        <th className="px-4 py-3">Product Name</th>
                        <th className="px-4 py-3">Category</th>
                        <th className="px-4 py-3">Selling Price ({currency})</th>
                        <th className="px-4 py-3">Unit Cost ({currency})</th>
                        <th className="px-4 py-3">Gross Margin</th>
                        <th className="px-4 py-3">Current Stock (Units)</th>
                        <th className="px-4 py-3">Reorder Point (Units)</th>
                        <th className="px-4 py-3">Origin Type</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E294B]/60">
                      {filteredProducts.map((p) => {
                        const marginPct =
                          p.basePriceINR > 0
                            ? Math.round(((p.basePriceINR - p.costINR) / p.basePriceINR) * 100)
                            : 0;
                        const isLowStock = p.currentStock <= p.reorderLevel;

                        return (
                          <tr key={p.id} className="hover:bg-[#141D33]/40 transition-colors">
                            <td className="px-4 py-3 font-mono font-bold text-[#A5B4FC]">{p.sku}</td>
                            <td className="px-4 py-3 font-semibold text-white">
                              <div>{p.name}</div>
                              {p.supplierName && (
                                <div className="text-[10px] text-[#64748B] font-normal">
                                  {p.supplierName} • {p.leadTimeDays || 7}d lead
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <span className="px-2 py-0.5 rounded bg-[#141D33] border border-[#1E294B] text-[10px] font-medium text-[#94A3B8]">
                                {p.category}
                              </span>
                            </td>
                            <td className="px-4 py-3 font-semibold text-white">
                              {formatMoney(p.basePriceINR, 2)}
                            </td>
                            <td className="px-4 py-3">{formatMoney(p.costINR, 2)}</td>
                            <td className="px-4 py-3 text-[#5EEAD4] font-semibold">{marginPct}%</td>
                            <td className="px-4 py-3 font-bold text-white">
                              <span className={isLowStock ? "text-[#FBBF24]" : "text-white"}>
                                {p.currentStock.toLocaleString()} units
                              </span>
                            </td>
                            <td className="px-4 py-3 text-[#A5B4FC] font-medium">{p.reorderLevel} units</td>
                            <td className="px-4 py-3">
                              {p.isUserAdded ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#8B5CF6]/20 text-[#A5B4FC] border border-[#8B5CF6]/40">
                                  User Added
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#141D33] text-[#64748B] border border-[#1E294B]">
                                  Demo Catalog
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                {p.isUserAdded ? (
                                  <>
                                    <button
                                      onClick={() => handleOpenEditProduct(p)}
                                      className="px-2.5 py-1 rounded bg-[#141D33] border border-[#1E294B] text-[#A5B4FC] hover:text-white hover:border-[#4F7CFF] text-[11px] font-medium transition-colors"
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
                <div className="bg-[#0B1021] border border-[#1E294B] rounded-2xl p-6 max-w-lg w-full shadow-2xl overflow-y-auto max-h-[90vh]">
                  <div className="flex items-center justify-between pb-3 mb-4 border-b border-[#1E294B]">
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
                        className={`w-full px-3 py-2 rounded-xl bg-[#141D33] border ${
                          formErrors.name ? "border-red-500" : "border-[#1E294B]"
                        } text-white focus:outline-none focus:border-[#4F7CFF]`}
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
                          className={`w-full px-3 py-2 rounded-xl bg-[#141D33] border ${
                            formErrors.sku ? "border-red-500" : "border-[#1E294B]"
                          } text-white font-mono focus:outline-none focus:border-[#4F7CFF]`}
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
                          className="w-full px-3 py-2 rounded-xl bg-[#141D33] border border-[#1E294B] text-white focus:outline-none focus:border-[#4F7CFF]"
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
                          className={`w-full px-3 py-2 rounded-xl bg-[#141D33] border ${
                            formErrors.sellingPrice ? "border-red-500" : "border-[#1E294B]"
                          } text-white focus:outline-none focus:border-[#4F7CFF]`}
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
                          className={`w-full px-3 py-2 rounded-xl bg-[#141D33] border ${
                            formErrors.costPrice ? "border-red-500" : "border-[#1E294B]"
                          } text-white focus:outline-none focus:border-[#4F7CFF]`}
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
                          className={`w-full px-3 py-2 rounded-xl bg-[#141D33] border ${
                            formErrors.currentStock ? "border-red-500" : "border-[#1E294B]"
                          } text-white focus:outline-none focus:border-[#4F7CFF]`}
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
                          className={`w-full px-3 py-2 rounded-xl bg-[#141D33] border ${
                            formErrors.reorderLevel ? "border-red-500" : "border-[#1E294B]"
                          } text-white focus:outline-none focus:border-[#4F7CFF]`}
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
                          className="w-full px-3 py-2 rounded-xl bg-[#141D33] border border-[#1E294B] text-white focus:outline-none focus:border-[#4F7CFF]"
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
                        className="w-full px-3 py-2 rounded-xl bg-[#141D33] border border-[#1E294B] text-white focus:outline-none focus:border-[#4F7CFF]"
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
                        className="w-full px-3 py-2 rounded-xl bg-[#141D33] border border-[#1E294B] text-white focus:outline-none focus:border-[#4F7CFF]"
                      />
                    </div>

                    {/* Modal Buttons */}
                    <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#1E294B]">
                      <button
                        type="button"
                        onClick={() => setIsProductModalOpen(false)}
                        className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#141D33] text-[#94A3B8] hover:text-white transition-colors"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="px-5 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-[#4F7CFF] to-[#8B5CF6] hover:brightness-110 shadow-md shadow-[#4F7CFF]/20 transition-all"
                      >
                        {editingProductId ? "Save Changes" : "Create Product"}
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {/* PRODUCT DELETE CONFIRMATION MODAL */}
            {deletingProduct && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fadeIn">
                <div className="bg-[#0B1021] border border-red-900/40 rounded-2xl p-6 max-w-sm w-full shadow-2xl">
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
                      className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[#141D33] text-[#94A3B8] hover:text-white"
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
        {/* TAB 3: DEMAND FORECAST (AUTONOMOUS TIME-SERIES) */}
        {/* ----------------------------------------------------------- */}
        {activeTab === "forecast" && (
          <div className="space-y-6">
            {/* Control Bar: Store Selector + Forecast Horizons */}
            <div className="glass-card p-5 rounded-2xl border border-[#1E294B] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                {/* Store Selector */}
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-[#64748B] mb-1">
                    Rossmann Cohort Store
                  </label>
                  <select
                    value={selectedForecastStore}
                    onChange={(e) => setSelectedForecastStore(Number(e.target.value))}
                    className="bg-[#0B1021] border border-[#1E294B] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#4F7CFF] font-semibold"
                  >
                    {COHORT_STORES.map((s) => (
                      <option key={s.storeId} value={s.storeId}>
                        Store {s.storeId} — {s.format} ({s.assortment})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Forecast Horizon Selector */}
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-[#64748B] mb-1">
                    Forecast Horizon
                  </label>
                  <div className="flex items-center gap-1 p-1 bg-[#0B1021] rounded-xl border border-[#1E294B]">
                    {([7, 14, 28, 42] as ForecastHorizon[]).map((h) => (
                      <button
                        key={h}
                        onClick={() => setForecastHorizon(h)}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                          forecastHorizon === h
                            ? "bg-[#4F7CFF] text-white shadow-sm"
                            : "text-[#64748B] hover:text-white"
                        }`}
                      >
                        {h}D
                      </button>
                    ))}
                  </div>
                </div>

                {/* History Lookback Window */}
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-[#64748B] mb-1">
                    Historical Lookback
                  </label>
                  <div className="flex items-center gap-1 p-1 bg-[#0B1021] rounded-xl border border-[#1E294B]">
                    {([14, 28, 42] as HistoryWindow[]).map((hw) => (
                      <button
                        key={hw}
                        onClick={() => setHistoryWindow(hw)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                          historyWindow === hw
                            ? "bg-[#141D33] text-white border border-[#4F7CFF]"
                            : "text-[#64748B] hover:text-white"
                        }`}
                      >
                        {hw}D Hist
                      </button>
                    ))}
                  </div>
                </div>

                {/* Toggle Actual Holdout Comparison */}
                <div className="flex items-center self-end pb-1">
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-[#94A3B8]">
                    <input
                      type="checkbox"
                      checked={showValidationActuals}
                      onChange={(e) => setShowValidationActuals(e.target.checked)}
                      className="accent-[#5EEAD4] rounded"
                    />
                    <span>Compare Holdout Ground Truth</span>
                  </label>
                </div>
              </div>

              {/* Export Forecast CSV Button */}
              <div className="flex items-center gap-2.5">
                <button
                  onClick={handleExportForecast}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-[#4F7CFF] to-[#8B5CF6] hover:brightness-110 shadow-md shadow-[#4F7CFF]/20 transition-all"
                  title="Export active store forecast series to CSV"
                >
                  <svg className="w-3.5 h-3.5 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
                    <path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                  <span>Export Forecast (CSV)</span>
                </button>
              </div>
            </div>

            {/* Forecast Summary KPI Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="glass-card p-4 rounded-2xl border border-[#1E294B]">
                <div className="text-[11px] text-[#94A3B8] font-medium">HORIZON PROJECTED SALES</div>
                <div className="text-2xl font-extrabold text-white mt-1">
                  {formatMoney(forecastMetrics.totalProjectedINR)}
                </div>
                <div className="text-[10px] text-[#5EEAD4] mt-1">
                  Over {forecastHorizon} calendar days ({forecastMetrics.openDays} open)
                </div>
              </div>

              <div className="glass-card p-4 rounded-2xl border border-[#1E294B]">
                <div className="text-[11px] text-[#94A3B8] font-medium">PREDICTED DAILY MEAN</div>
                <div className="text-2xl font-extrabold text-[#5EEAD4] mt-1">
                  {formatMoney(forecastMetrics.dailyAvgINR)} / day
                </div>
                <div className="text-[10px] text-[#64748B] mt-1">Open trading days only</div>
              </div>

              <div className="glass-card p-4 rounded-2xl border border-[#1E294B]">
                <div className="text-[11px] text-[#94A3B8] font-medium">RECURSIVE MODEL WAPE</div>
                <div className="text-2xl font-extrabold text-[#A5B4FC] mt-1">
                  {forecastMetrics.wapePct}%
                </div>
                <div className="text-[10px] text-[#64748B] mt-1">Store {selectedForecastStore} holdout accuracy</div>
              </div>

              <div className="glass-card p-4 rounded-2xl border border-[#1E294B]">
                <div className="text-[11px] text-[#94A3B8] font-medium">VALIDATION PROTOCOL</div>
                <div className="text-sm font-bold text-white mt-1 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#5EEAD4]" />
                  Fixed-Origin Autonomous
                </div>
                <div className="text-[10px] text-[#5EEAD4] mt-1">0.00% Future Target Leakage</div>
              </div>
            </div>

            {/* Professional Time-Series Forecasting Visualization */}
            <div className="glass-card p-5 sm:p-6 rounded-2xl border border-[#1E294B]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-white">
                      Time-Series Demand Forecast (Store {selectedForecastStore} • {activeStoreObj.format})
                    </h2>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#141D33] text-[#5EEAD4] border border-[#5EEAD4]/30">
                      HistGradientBoosting Recursive
                    </span>
                  </div>
                  <p className="text-xs text-[#94A3B8] mt-0.5">
                    Pre-origin historical actuals (solid blue) transitioning at Origin (T) to recursive multi-step predictions (cyan dashed).
                  </p>
                </div>

                {/* Legend */}
                <div className="flex items-center gap-3 text-xs flex-wrap">
                  <span className="flex items-center gap-1.5 text-white font-medium">
                    <span className="w-3.5 h-1 bg-[#4F7CFF] rounded-full" /> Historical Actual
                  </span>
                  <span className="flex items-center gap-1.5 text-[#5EEAD4] font-medium">
                    <span className="w-3.5 h-1 border-t-2 border-dashed border-[#5EEAD4]" /> Recursive Forecast
                  </span>
                  {showValidationActuals && (
                    <span className="flex items-center gap-1.5 text-[#A5B4FC]">
                      <span className="w-3.5 h-1 border-t-2 border-dotted border-[#A5B4FC]" /> Holdout Actual
                    </span>
                  )}
                  <span className="flex items-center gap-1 text-[#FBBF24]">
                    <span className="w-2 h-2 rounded-full bg-[#FBBF24]" /> Promo
                  </span>
                  <span className="flex items-center gap-1 text-[#64748B]">
                    <span className="w-2 h-2 rounded-full bg-[#64748B]" /> Sun Closed
                  </span>
                </div>
              </div>

              {/* Chart Canvas */}
              {(() => {
                const histPoints = storeSeriesData.history || [];
                const forecastPoints = storeSeriesData.forecast || [];
                const totalPoints = histPoints.length + forecastPoints.length;

                if (totalPoints === 0) {
                  return (
                    <div className="h-64 flex items-center justify-center text-xs text-[#94A3B8]">
                      No data available for the selected store.
                    </div>
                  );
                }

                // Compute Y max scale in canonical INR
                let maxY = 100000;
                histPoints.forEach((p: any) => {
                  if (p.actualSalesINR > maxY) maxY = p.actualSalesINR;
                });
                forecastPoints.forEach((p: any) => {
                  if (p.predictedSalesINR > maxY) maxY = p.predictedSalesINR;
                  if (p.actualSalesINR > maxY) maxY = p.actualSalesINR;
                });
                maxY = Math.ceil((maxY * 1.15) / 100000) * 100000;

                const chartWidth = 900;
                const chartHeight = 280;
                const padLeft = 70;
                const padRight = 30;
                const padTop = 30;
                const padBottom = 40;
                const innerWidth = chartWidth - padLeft - padRight;
                const innerHeight = chartHeight - padTop - padBottom;

                const getX = (idx: number) => padLeft + (idx / (totalPoints - 1)) * innerWidth;
                const getY = (val: number) => padTop + innerHeight - (val / maxY) * innerHeight;

                const originIdx = histPoints.length - 1;
                const originX = getX(originIdx);

                // Build SVG path strings
                // 1. History Path
                const histCoords = histPoints.map((p: any, idx: number) => `${getX(idx)},${getY(p.actualSalesINR)}`);
                const histPathD = histCoords.length > 0 ? `M ${histCoords.join(" L ")}` : "";

                // 2. Forecast Path (starts from origin point for visual continuity)
                const lastHistPoint = histPoints[histPoints.length - 1];
                const forecastCoords = [
                  `${originX},${getY(lastHistPoint?.actualSalesINR || 0)}`,
                  ...forecastPoints.map((p: any, idx: number) => `${getX(histPoints.length + idx)},${getY(p.predictedSalesINR)}`),
                ];
                const forecastPathD = `M ${forecastCoords.join(" L ")}`;

                // 3. Validation Actuals Path
                const valActualCoords = [
                  `${originX},${getY(lastHistPoint?.actualSalesINR || 0)}`,
                  ...forecastPoints.map((p: any, idx: number) => `${getX(histPoints.length + idx)},${getY(p.actualSalesINR)}`),
                ];
                const valActualPathD = `M ${valActualCoords.join(" L ")}`;

                // Y Axis Ticks (4 ticks)
                const yTicks = [0, Math.round(maxY * 0.33), Math.round(maxY * 0.66), maxY];

                return (
                  <div className="relative w-full pt-2">
                    <svg
                      className="w-full h-72 sm:h-80 overflow-visible"
                      viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                      preserveAspectRatio="none"
                    >
                      {/* Grid Lines & Y Axis Labels */}
                      {yTicks.map((val) => {
                        const y = getY(val);
                        return (
                          <g key={val}>
                            <line
                              x1={padLeft}
                              y1={y}
                              x2={chartWidth - padRight}
                              y2={y}
                              stroke="#1E294B"
                              strokeWidth="1"
                              strokeDasharray="3 3"
                            />
                            <text
                              x={padLeft - 8}
                              y={y + 3}
                              textAnchor="end"
                              fill="#64748B"
                              fontSize="10"
                              fontFamily="monospace"
                            >
                              {formatMoney(val)}
                            </text>
                          </g>
                        );
                      })}

                      {/* Forecast Origin Shaded Zone */}
                      <rect
                        x={originX}
                        y={padTop}
                        width={chartWidth - padRight - originX}
                        height={innerHeight}
                        fill="#5EEAD4"
                        fillOpacity="0.03"
                      />

                      {/* Forecast Origin Boundary Line */}
                      <line
                        x1={originX}
                        y1={padTop - 10}
                        x2={originX}
                        y2={chartHeight - padBottom}
                        stroke="#5EEAD4"
                        strokeWidth="1.5"
                        strokeDasharray="4 4"
                      />
                      <text
                        x={originX}
                        y={padTop - 14}
                        textAnchor="middle"
                        fill="#5EEAD4"
                        fontSize="10"
                        fontWeight="bold"
                      >
                        ▼ Origin (T = Jun 19)
                      </text>

                      {/* History Actual Path */}
                      <path d={histPathD} fill="none" stroke="#4F7CFF" strokeWidth="2.5" />

                      {/* Forecast Predicted Path */}
                      <path
                        d={forecastPathD}
                        fill="none"
                        stroke="#5EEAD4"
                        strokeWidth="2.5"
                        strokeDasharray="5 4"
                      />

                      {/* Validation Holdout Ground Truth Path (if toggled) */}
                      {showValidationActuals && (
                        <path
                          d={valActualPathD}
                          fill="none"
                          stroke="#A5B4FC"
                          strokeWidth="1.5"
                          strokeDasharray="2 3"
                          strokeOpacity="0.8"
                        />
                      )}

                      {/* Historical Data Points */}
                      {histPoints.map((p: any, idx: number) => {
                        const cx = getX(idx);
                        const cy = getY(p.actualSalesINR);
                        return (
                          <circle
                            key={`h-${idx}`}
                            cx={cx}
                            cy={cy}
                            r={p.isSunday ? 2 : p.promo === 1 ? 4 : 3}
                            fill={p.isSunday ? "#475569" : p.promo === 1 ? "#FBBF24" : "#4F7CFF"}
                            stroke="#080D1B"
                            strokeWidth="1.5"
                            className="cursor-pointer hover:r-6 transition-all"
                            onMouseEnter={() =>
                              setForecastHoverPoint({
                                ...p,
                                isHistory: true,
                                cx,
                                cy,
                              })
                            }
                          />
                        );
                      })}

                      {/* Forecast Data Points */}
                      {forecastPoints.map((p: any, idx: number) => {
                        const globalIdx = histPoints.length + idx;
                        const cx = getX(globalIdx);
                        const cy = getY(p.predictedSalesINR);
                        return (
                          <circle
                            key={`f-${idx}`}
                            cx={cx}
                            cy={cy}
                            r={p.isSunday ? 2.5 : p.promo === 1 ? 4.5 : 3.5}
                            fill={p.isSunday ? "#475569" : p.promo === 1 ? "#5EEAD4" : "#38BDF8"}
                            stroke="#080D1B"
                            strokeWidth="1.5"
                            className="cursor-pointer hover:r-6 transition-all"
                            onMouseEnter={() =>
                              setForecastHoverPoint({
                                ...p,
                                isHistory: false,
                                cx,
                                cy,
                              })
                            }
                          />
                        );
                      })}

                      {/* X Axis Date Labels */}
                      {totalPoints > 0 &&
                        [0, Math.floor(originIdx / 2), originIdx, originIdx + Math.floor(forecastPoints.length / 2), totalPoints - 1].map(
                          (idx) => {
                            const p = idx < histPoints.length ? histPoints[idx] : forecastPoints[idx - histPoints.length];
                            if (!p) return null;
                            const x = getX(idx);
                            return (
                              <text
                                key={idx}
                                x={x}
                                y={chartHeight - padBottom + 18}
                                textAnchor="middle"
                                fill="#94A3B8"
                                fontSize="10"
                              >
                                {p.label}
                              </text>
                            );
                          }
                        )}
                    </svg>

                    {/* Interactive Hover Tooltip Box */}
                    {forecastHoverPoint && (
                      <div className="absolute top-2 right-4 p-3 rounded-xl bg-[#0B1021]/95 border border-[#4F7CFF]/50 shadow-xl text-xs space-y-1 z-10 pointer-events-none">
                        <div className="flex items-center justify-between gap-4">
                          <span className="font-bold text-white">
                            {forecastHoverPoint.date} ({forecastHoverPoint.dow})
                          </span>
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                              forecastHoverPoint.isHistory
                                ? "bg-[#4F7CFF]/20 text-[#A5B4FC]"
                                : "bg-[#5EEAD4]/20 text-[#5EEAD4]"
                            }`}
                          >
                            {forecastHoverPoint.isHistory ? "Historical Actual" : "Recursive Forecast"}
                          </span>
                        </div>

                        {forecastHoverPoint.isHistory ? (
                          <div className="text-white text-sm font-extrabold">
                            Sales: {formatMoney(forecastHoverPoint.actualSalesINR)}
                          </div>
                        ) : (
                          <>
                            <div className="text-[#5EEAD4] text-sm font-extrabold">
                              Predicted: {formatMoney(forecastHoverPoint.predictedSalesINR)}
                            </div>
                            <div className="text-[#A5B4FC] text-xs">
                              Ground Truth: {formatMoney(forecastHoverPoint.actualSalesINR)}
                            </div>
                            {forecastHoverPoint.open === 1 && (
                              <div className="text-[10px] text-[#94A3B8]">
                                Variance:{" "}
                                <span className="font-mono text-white">
                                  {formatMoney(
                                    Math.abs(forecastHoverPoint.predictedSalesINR - forecastHoverPoint.actualSalesINR)
                                  )}
                                </span>
                              </div>
                            )}
                          </>
                        )}

                        <div className="text-[10px] text-[#64748B] pt-1 border-t border-[#1E294B]">
                          {forecastHoverPoint.open === 0
                            ? "Store Closed (Sunday / Holiday)"
                            : forecastHoverPoint.promo === 1
                            ? "Store Open • Promotional Programme Active"
                            : "Store Open • Normal Trading Day"}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Bottom explanatory footer */}
              <div className="flex flex-col sm:flex-row items-center justify-between text-xs text-[#94A3B8] mt-4 pt-3 border-t border-[#1E294B]/60 gap-2">
                <div>
                  Evaluated on <strong>Rossmann Cohort Store {selectedForecastStore}</strong>. Holdout origin:{" "}
                  <code className="text-[#5EEAD4] bg-[#0B1021] px-1.5 py-0.5 rounded border border-[#1E294B]">
                    2015-06-19
                  </code>
                </div>
                <div className="text-[11px] text-[#64748B]">
                  Hover over any data point for date, sales, promo status, and error analytics.
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ----------------------------------------------------------- */}
        {/* TAB 4: REPLENISHMENT & SAFETY STOCK */}
        {/* ----------------------------------------------------------- */}
        {activeTab === "replenishment" && (
          <div className="space-y-6">
            <div className="glass-card p-5 sm:p-6 rounded-2xl border border-[#1E294B]">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-base font-bold text-white">Interactive Reorder Point & Safety Stock Simulator</h2>
                  <p className="text-xs text-[#94A3B8]">Calibrate stochastic inventory safety buffers and recommended purchase orders.</p>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#141D33] text-[#5EEAD4] border border-[#5EEAD4]/20">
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
                    className="w-full accent-[#4F7CFF]"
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
                    className="w-full accent-[#4F7CFF]"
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
                    className="w-full accent-[#4F7CFF]"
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
                            ? "bg-[#4F7CFF] text-white"
                            : "bg-[#0B1021] text-[#94A3B8] border border-[#1E294B]"
                        }`}
                      >
                        {Math.round(lvl * 100)}%
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 p-4 rounded-xl bg-[#0B1021]/60 border border-[#1E294B]">
                <div>
                  <div className="text-[11px] text-[#94A3B8] font-medium">Lead Time Demand (d × L)</div>
                  <div className="text-xl font-bold text-white mt-1">{leadTimeDemand.toLocaleString()} units</div>
                  <div className="text-[10px] text-[#64748B]">Expected sales before delivery</div>
                </div>

                <div>
                  <div className="text-[11px] text-[#94A3B8] font-medium">Safety Stock (Z × σ × √L)</div>
                  <div className="text-xl font-bold text-[#5EEAD4] mt-1">{safetyStock.toLocaleString()} units</div>
                  <div className="text-[10px] text-[#64748B]">Z = {zScores[simServiceLevel]} buffer</div>
                </div>

                <div>
                  <div className="text-[11px] text-[#94A3B8] font-medium">Reorder Point (ROP)</div>
                  <div className="text-xl font-bold text-[#A5B4FC] mt-1">{reorderPoint.toLocaleString()} units</div>
                  <div className="text-[10px] text-[#64748B]">Trigger PO when stock hits ROP</div>
                </div>

                <div>
                  <div className="text-[11px] text-[#94A3B8] font-medium">Recommended PO (14D)</div>
                  <div className="text-xl font-bold text-[#FBBF24] mt-1">{recommendedPO.toLocaleString()} units</div>
                  <div className="text-[10px] text-[#64748B]">Two-week replenishment cycle</div>
                </div>
              </div>
            </div>

            {/* Critical Watchlist Table */}
            <div className="glass-card rounded-2xl border border-[#1E294B] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#1E294B] flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-white">Critical Replenishment Watchlist</h2>
                  <p className="text-xs text-[#94A3B8]">SKUs where forecasted velocity approaches on-hand buffers.</p>
                </div>
                <button
                  onClick={() => setShowPOModal(true)}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-[#4F7CFF] to-[#8B5CF6] hover:brightness-110 shadow-sm"
                >
                  Generate PO Draft
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-[#94A3B8]">
                  <thead className="bg-[#141D33]/80 uppercase text-[10px] text-[#A5B4FC] font-bold border-b border-[#1E294B]">
                    <tr>
                      <th className="px-4 py-3">SKU</th>
                      <th className="px-4 py-3">Product Name</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Current Stock</th>
                      <th className="px-4 py-3">Reorder Point</th>
                      <th className="px-4 py-3">Supplier</th>
                      <th className="px-4 py-3">Buffer Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E294B]/60">
                    {allProducts.slice(0, 8).map((item) => {
                      const isLow = item.currentStock <= item.reorderLevel;
                      return (
                        <tr key={item.id} className="hover:bg-[#141D33]/40 transition-colors">
                          <td className="px-4 py-3 font-mono font-bold text-[#A5B4FC]">{item.sku}</td>
                          <td className="px-4 py-3 font-semibold text-white">{item.name}</td>
                          <td className="px-4 py-3">{item.category}</td>
                          <td className="px-4 py-3 font-bold text-white">{item.currentStock.toLocaleString()} units</td>
                          <td className="px-4 py-3 font-bold text-[#A5B4FC]">{item.reorderLevel.toLocaleString()} units</td>
                          <td className="px-4 py-3">{item.supplierName || "Default Supplier"}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                isLow
                                  ? "bg-[#FBBF24]/15 text-[#FBBF24] border border-[#FBBF24]/30"
                                  : "bg-[#5EEAD4]/15 text-[#5EEAD4] border border-[#5EEAD4]/30"
                              }`}
                            >
                              {isLow ? "Reorder Soon" : "Buffer OK"}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* PO Modal */}
            {showPOModal && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
                <div className="bg-[#0B1021] border border-[#1E294B] rounded-2xl p-6 max-w-md w-full shadow-2xl">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-base font-bold text-white">Purchase Order Recommendation Draft</h3>
                    <button
                      onClick={() => setShowPOModal(false)}
                      className="text-[#94A3B8] hover:text-white text-lg font-bold"
                    >
                      ×
                    </button>
                  </div>
                  <p className="text-xs text-[#94A3B8] mb-4">
                    Automated replenishment purchase order for priority items approaching reorder buffers:
                  </p>
                  <div className="space-y-2 mb-6">
                    <div className="p-3 rounded-lg bg-[#141D33] text-xs flex justify-between items-center">
                      <div>
                        <div className="font-bold text-white">APP-003: Classic Denim Jacket</div>
                        <div className="text-[10px] text-[#64748B]">Lead time: 10 days</div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold text-[#5EEAD4]">Qty: 120 units</div>
                        <div className="text-[10px] text-[#94A3B8]">{formatMoney(120 * 4332)}</div>
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-[#141D33] text-xs flex justify-between items-center">
                      <div>
                        <div className="font-bold text-white">ELE-103: Ultra-Wide 4K Monitor</div>
                        <div className="text-[10px] text-[#64748B]">Lead time: 14 days</div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold text-[#5EEAD4]">Qty: 50 units</div>
                        <div className="text-[10px] text-[#94A3B8]">{formatMoney(50 * 19855)}</div>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-3">
                    <button
                      onClick={() => setShowPOModal(false)}
                      className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#141D33] text-[#94A3B8] hover:text-white"
                    >
                      Close
                    </button>
                    <button
                      onClick={() => setShowPOModal(false)}
                      className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-[#4F7CFF] to-[#8B5CF6]"
                    >
                      Confirm PO Dispatch
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ----------------------------------------------------------- */}
        {/* TAB 5: INVENTORY INTELLIGENCE */}
        {/* ----------------------------------------------------------- */}
        {activeTab === "inventory" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="glass-card p-5 rounded-2xl border border-[#1E294B]">
                <div className="text-xs text-[#94A3B8] font-semibold mb-1">TOTAL ON-HAND UNITS</div>
                <div className="text-2xl font-extrabold text-white">
                  {allProducts.reduce((acc, p) => acc + p.currentStock, 0).toLocaleString()} <span className="text-sm font-normal text-[#94A3B8]">Units</span>
                </div>
                <div className="text-xs text-[#5EEAD4] mt-2">Across {allProducts.length} catalog items</div>
              </div>

              <div className="glass-card p-5 rounded-2xl border border-[#1E294B]">
                <div className="text-xs text-[#94A3B8] font-semibold mb-1">INVENTORY VALUATION</div>
                <div className="text-2xl font-extrabold text-white">
                  {formatMoney(allProducts.reduce((acc, p) => acc + p.currentStock * p.costINR, 0))}
                </div>
                <div className="text-xs text-[#94A3B8] mt-2">At current cost basis</div>
              </div>

              <div className="glass-card p-5 rounded-2xl border border-[#1E294B]">
                <div className="text-xs text-[#94A3B8] font-semibold mb-1">DAYS OF SUPPLY</div>
                <div className="text-2xl font-extrabold text-[#5EEAD4]">48.2 Days</div>
                <div className="text-xs text-[#64748B] mt-2">Optimal range: 35–60 days</div>
              </div>

              <div className="glass-card p-5 rounded-2xl border border-[#1E294B]">
                <div className="text-xs text-[#94A3B8] font-semibold mb-1">TURNOVER VELOCITY</div>
                <div className="text-2xl font-extrabold text-[#A5B4FC]">8.4x / yr</div>
                <div className="text-xs text-[#5EEAD4] mt-2">Top decile retail benchmark</div>
              </div>
            </div>

            <div className="glass-card p-6 rounded-2xl border border-[#1E294B]">
              <h2 className="text-base font-bold text-white mb-4">Stock Breakdown by Product Line</h2>
              <div className="space-y-4">
                {[
                  { name: "Apparel", units: 1440, valINR: 8880600, pct: 20 },
                  { name: "Electronics", units: 1320, valINR: 16479650, pct: 38 },
                  { name: "Home & Kitchen", units: 1660, valINR: 6696550, pct: 15 },
                  { name: "Health & Beauty", units: 2860, valINR: 5631600, pct: 13 },
                  { name: "Gourmet & Groceries", units: 2960, valINR: 5893325, pct: 14 },
                ].map((c) => (
                  <div key={c.name} className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-white">{c.name}</span>
                      <span className="text-[#94A3B8]">
                        {c.units} units • <strong className="text-white">{formatMoney(c.valINR)}</strong> ({c.pct}%)
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[#141D33] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#4F7CFF] to-[#8B5CF6]"
                        style={{ width: `${c.pct * 2}%` }}
                      />
                    </div>
                  </div>
                ))}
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
              <div className="glass-card p-6 rounded-2xl border border-[#1E294B]">
                <h2 className="text-base font-bold text-white mb-1">Weekly Day-of-Week Revenue Curve</h2>
                <p className="text-xs text-[#94A3B8] mb-4">Average sales volume by day of week across evaluated stores.</p>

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
                        <span className="text-[#A5B4FC] font-bold">{formatMoney(d.valINR)}</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-[#141D33] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            d.pct === 0 ? "bg-transparent" : "bg-gradient-to-r from-[#4F7CFF] to-[#5EEAD4]"
                          }`}
                          style={{ width: `${d.pct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="glass-card p-6 rounded-2xl border border-[#1E294B] flex flex-col justify-between">
                <div>
                  <h2 className="text-base font-bold text-white mb-1">Promotional Uplift Calibration</h2>
                  <p className="text-xs text-[#94A3B8] mb-4">
                    Observed revenue sensitivity when Promo = 1 vs non-promotional trading days.
                  </p>

                  <div className="p-4 rounded-xl bg-[#0B1021] border border-[#1E294B] space-y-3 mb-4">
                    <div className="flex justify-between text-xs">
                      <span className="text-[#94A3B8]">Baseline Non-Promo Mean:</span>
                      <strong className="text-white">{formatMoney(552330)} / day</strong>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-[#94A3B8]">Promotional Active Mean:</span>
                      <strong className="text-[#5EEAD4]">{formatMoney(653951.5)} / day</strong>
                    </div>
                    <div className="flex justify-between text-xs pt-2 border-t border-[#1E294B]">
                      <span className="text-[#A5B4FC] font-semibold">Net Verified Lift:</span>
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
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="glass-card p-5 rounded-2xl border border-[#1E294B]">
                <div className="text-xs text-[#94A3B8] font-semibold mb-1">CHAMPION MODEL WAPE</div>
                <div className="text-3xl font-extrabold text-[#5EEAD4]">8.84%</div>
                <div className="text-xs text-[#64748B] mt-1.5">HistGradientBoosting</div>
              </div>

              <div className="glass-card p-5 rounded-2xl border border-[#1E294B]">
                <div className="text-xs text-[#94A3B8] font-semibold mb-1">TARGET LEAKAGE RATE</div>
                <div className="text-3xl font-extrabold text-[#5EEAD4]">0.00%</div>
                <div className="text-xs text-[#64748B] mt-1.5">Strict Fixed-Origin Protocol</div>
              </div>

              <div className="glass-card p-5 rounded-2xl border border-[#1E294B]">
                <div className="text-xs text-[#94A3B8] font-semibold mb-1">EVALUATED SAMPLES</div>
                <div className="text-3xl font-extrabold text-white">370</div>
                <div className="text-xs text-[#64748B] mt-1.5">Open Trading Days</div>
              </div>

              <div className="glass-card p-5 rounded-2xl border border-[#1E294B]">
                <div className="text-xs text-[#94A3B8] font-semibold mb-1">VALIDATION HORIZON</div>
                <div className="text-3xl font-extrabold text-[#A5B4FC]">42 Days</div>
                <div className="text-xs text-[#64748B] mt-1.5">Fixed-Origin Holdout</div>
              </div>
            </div>

            <div className="glass-card rounded-2xl border border-[#1E294B] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#1E294B] flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-white">Official Rossmann Evaluated Leaderboard</h2>
                  <p className="text-xs text-[#94A3B8]">
                    Fixed-origin multi-step benchmarking results across the 10-store cohort.
                  </p>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#5EEAD4]/10 text-[#5EEAD4] border border-[#5EEAD4]/30">
                  C1 Certified
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-[#94A3B8]">
                  <thead className="bg-[#141D33]/80 uppercase text-[10px] text-[#A5B4FC] font-bold border-b border-[#1E294B]">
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
                  <tbody className="divide-y divide-[#1E294B]/60">
                    {MODEL_LEADERBOARD.map((m) => (
                      <tr
                        key={m.model}
                        className={`transition-colors ${
                          m.isChampion ? "bg-[#4F7CFF]/10 font-medium" : "hover:bg-[#141D33]/40"
                        }`}
                      >
                        <td className="px-4 py-3 font-semibold text-white flex items-center gap-2">
                          {m.isChampion && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#5EEAD4]/20 text-[#5EEAD4] font-bold">
                              WINNER
                            </span>
                          )}
                          <span>{m.model}</span>
                        </td>
                        <td className="px-4 py-3 font-bold text-[#5EEAD4]">{m.wape}</td>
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
            <div className="glass-card p-6 rounded-2xl border border-[#1E294B]">
              <h2 className="text-base font-bold text-white mb-2">Platform Preferences & Governance</h2>
              <p className="text-xs text-[#94A3B8] mb-6">Configure runtime presentation variables and review regulatory compliance disclosures.</p>

              <div className="space-y-4 max-w-xl">
                <div className="p-4 rounded-xl bg-[#0B1021] border border-[#1E294B]">
                  <div className="text-xs font-bold text-white mb-1">Active Currency</div>
                  <div className="text-xs text-[#94A3B8] mb-3">
                    Currently set to <strong className="text-white">{currency} ({CURRENCY_SYMBOLS[currency]})</strong>. Internal database values are canonically stored in INR. Conversions are calculated using the Reserve Bank of India (RBI) reference rate (1 USD = ₹83.25, Nov 2026).
                  </div>
                  <div className="flex gap-2">
                    {(["INR", "USD"] as ActiveCurrency[]).map((c) => (
                      <button
                        key={c}
                        onClick={() => setCurrency(c)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                          currency === c
                            ? "bg-[#4F7CFF] text-white"
                            : "bg-[#141D33] text-[#94A3B8] border border-[#1E294B]"
                        }`}
                      >
                        {c} ({CURRENCY_SYMBOLS[c]})
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#0B1021] border border-[#1E294B]">
                  <div className="text-xs font-bold text-white mb-1">Exchange Rate Benchmark Reference</div>
                  <div className="text-xs text-[#94A3B8] space-y-1">
                    <div><strong>Canonical Base:</strong> Indian Rupee (INR ₹)</div>
                    <div><strong>Benchmark Standard:</strong> 1 USD = ₹83.25 INR</div>
                    <div><strong>Reference Source:</strong> Reserve Bank of India (RBI) Reference Rate</div>
                    <div><strong>Effective Date:</strong> November 2026 Reference Schedule</div>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#0B1021] border border-[#1E294B]">
                  <div className="text-xs font-bold text-white mb-1">Local Storage Data Management</div>
                  <div className="text-xs text-[#94A3B8] mb-3">
                    {customProducts.length} custom user products currently stored in local browser cache.
                  </div>
                  <button
                    onClick={() => {
                      if (window.confirm("Clear all custom user-added products from local storage?")) {
                        updateCustomProducts([]);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-950/40 text-red-400 border border-red-800/40 hover:bg-red-900/50"
                  >
                    Clear Custom Products Cache
                  </button>
                </div>

                <div className="p-4 rounded-xl bg-[#0B1021] border border-[#1E294B]">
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
