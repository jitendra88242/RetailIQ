/**
 * RetailIQ Intelligent Flexible CSV Import Engine
 *
 * Provides resilient, enterprise-grade CSV parsing and normalization:
 * - UTF-8 / UTF-8 BOM handling and zero-width whitespace removal
 * - Standard RFC 4180 parsing with comma, semicolon, and tab delimiter auto-detection
 * - Intelligent column auto-detection using extensive synonym/alias matching
 * - Robust numerical cleaning (stripping currency symbols $, ₹, €, £, thousands commas)
 * - Flexible date parsing (ISO, DD/MM/YYYY, MM/DD/YYYY, YYYY/MM/DD)
 * - Shared canonical SKU normalization (`normalizeSKU`)
 * - Row-level validation and error reporting
 * - CSV error report exporter for user download
 */

import { parseCSVText as rfcParseCSVText, sanitizeCSVCell } from './security';

// ==========================================
// 1. SKU & Text Normalization
// ==========================================

/**
 * Normalizes SKU strings consistently across Product Catalog, Sales Import,
 * and database lookups:
 * - Strips UTF-8 BOM and zero-width characters
 * - Trims leading and trailing whitespace
 * - Converts to uppercase for deterministic case-insensitive matching
 */
export function normalizeSKU(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  const str = String(raw);
  // Remove BOM, zero-width spaces, and control characters
  const cleaned = str.replace(/[\uFEFF\u200B-\u200D\u00A0]/g, ' ').trim();
  return cleaned.toUpperCase();
}

/**
 * Strips UTF-8 Byte Order Mark (BOM) from the beginning of a string.
 */
export function stripBOM(text: string): string {
  if (!text) return '';
  if (text.charCodeAt(0) === 0xFEFF) {
    return text.slice(1);
  }
  return text;
}

// ==========================================
// 2. Intelligent Delimiter Detection & Parser
// ==========================================

/**
 * Detects the most probable delimiter (comma, semicolon, tab, or pipe) in the first line.
 */
export function detectDelimiter(rawText: string): string {
  const firstLine = rawText.split(/\r\n|\n|\r/)[0] || '';
  let inQuotes = false;
  let commas = 0;
  let semicolons = 0;
  let tabs = 0;
  let pipes = 0;

  for (let i = 0; i < firstLine.length; i++) {
    const char = firstLine[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (char === ',') commas++;
      else if (char === ';') semicolons++;
      else if (char === '\t') tabs++;
      else if (char === '|') pipes++;
    }
  }

  if (pipes > commas && pipes > semicolons && pipes > tabs) return '|';
  if (tabs > commas && tabs > semicolons) return '\t';
  if (semicolons > commas) return ';';
  return ',';
}

/**
 * Robust CSV parser that handles delimiters, multiline quoted fields, escaped quotes, and BOM.
 */
export function parseCSVWithBOM(text: string): string[][] {
  const cleaned = stripBOM(text);
  const delimiter = detectDelimiter(cleaned);

  // If standard comma, use the security-tested RFC 4180 parser
  if (delimiter === ',') {
    return rfcParseCSVText(cleaned);
  }

  // Otherwise handle semicolon or tab delimited files
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;
  let i = 0;

  while (i < cleaned.length) {
    const char = cleaned[i];

    if (char === '"') {
      if (inQuotes && i + 1 < cleaned.length && cleaned[i + 1] === '"') {
        currentField += '"';
        i += 2;
        continue;
      } else {
        inQuotes = !inQuotes;
        i++;
        continue;
      }
    }

    if (char === delimiter && !inQuotes) {
      currentRow.push(currentField.trim());
      currentField = '';
      i++;
      continue;
    }

    if ((char === '\r' || char === '\n') && !inQuotes) {
      if (char === '\r' && i + 1 < cleaned.length && cleaned[i + 1] === '\n') {
        i++;
      }
      currentRow.push(currentField.trim());
      if (currentRow.length > 1 || (currentRow.length === 1 && currentRow[0] !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
      i++;
      continue;
    }

    currentField += char;
    i++;
  }

  if (currentField !== '' || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.length > 1 || (currentRow.length === 1 && currentRow[0] !== '')) {
      rows.push(currentRow);
    }
  }

  return rows;
}

// ==========================================
// 3. Robust Numerical & Date Cleaners
// ==========================================

/**
 * Cleans currency strings, thousands commas, accounting parentheses, and extra whitespace to return a valid float.
 * E.g., "$1,299.50" -> 1299.5, "₹ 4,500" -> 4500, "(50.25)" -> -50.25, "1.250,50" -> 1250.5
 */
export function cleanNumber(value: unknown, fallback?: number): number;
export function cleanNumber(value: unknown, fallback: null): number | null;
export function cleanNumber(value: unknown, fallback: any = 0): any {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'number') {
    return isNaN(value) ? fallback : value;
  }

  let str = String(value).trim();
  if (!str) return fallback;

  // Check for accounting parentheses negative, e.g. (50.25) or ($50.25)
  const isParenthesesNegative = /^\s*\(.*?\)\s*$/.test(str);

  // Remove currency symbols, currency abbreviations, and whitespace
  str = str.replace(/[$₹€£]|(?:INR|USD|EUR|GBP|Rs\.?)/gi, '').trim();

  // Handle European format where comma is decimal separator:
  // 1. Single comma decimal e.g. "29,99" or "150,5"
  // 2. Dot thousands with comma decimal e.g. "1.250,50"
  if (/^-?\d+,\d{1,2}$/.test(str)) {
    str = str.replace(',', '.');
  } else if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(str)) {
    str = str.replace(/\./g, '').replace(',', '.');
  } else {
    // Standard format: remove commas used as thousands separators
    str = str.replace(/,/g, '');
  }

  // Remove any remaining characters except numbers, decimal point, and negative sign
  str = str.replace(/[^0-9.-]/g, '');

  const parsed = parseFloat(str);
  if (isNaN(parsed)) return fallback;
  return isParenthesesNegative ? -Math.abs(parsed) : parsed;
}

/**
 * Cleans integer quantities.
 */
export function cleanInteger(value: unknown, fallback?: number): number;
export function cleanInteger(value: unknown, fallback: null): number | null;
export function cleanInteger(value: unknown, fallback: any = 0): any {
  const num = cleanNumber(value, fallback);
  return num === null ? null : Math.round(num);
}

/**
 * Parses and formats dates into YYYY-MM-DD string.
 * Handles ISO, YYYY/MM/DD, DD/MM/YYYY, MM/DD/YYYY, and DD-MM-YYYY.
 */
export type DateOrder = 'DMY' | 'MDY'

/**
 * Inspects slash/dash dates (e.g. 03/04/2026) in a column. If any value has a first part > 12 the
 * file is DD/MM; if any has a second part > 12 it is MM/DD. If neither is provable the format is
 * 'ambiguous' and the UI must ask the user instead of silently guessing.
 */
export function detectDateOrder(values: unknown[]): 'DMY' | 'MDY' | 'ambiguous' | 'none' {
  let dmy = false
  let mdy = false
  let seen = false
  for (const v of values) {
    const m = String(v ?? '').trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/)
    if (!m) continue
    seen = true
    const a = parseInt(m[1], 10)
    const b = parseInt(m[2], 10)
    if (a > 12 && b <= 12) dmy = true
    if (b > 12 && a <= 12) mdy = true
  }
  if (!seen) return 'none'
  if (dmy && !mdy) return 'DMY'
  if (mdy && !dmy) return 'MDY'
  return 'ambiguous'
}

export function cleanDate(value: unknown, order: DateOrder = 'DMY'): string | null {
  if (!value) return null;
  const str = String(value).trim();
  if (!str) return null;

  // ISO format: YYYY-MM-DD or YYYY-MM-DDTHH:mm:ss
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    const part = str.substring(0, 10);
    const d = new Date(part);
    if (!isNaN(d.getTime())) return part;
  }

  // YYYY/MM/DD
  if (/^\d{4}\/\d{1,2}\/\d{1,2}/.test(str)) {
    const parts = str.split('/');
    const y = parts[0];
    const m = parts[1].padStart(2, '0');
    const day = parts[2].padStart(2, '0');
    const iso = `${y}-${m}-${day}`;
    if (!isNaN(new Date(iso).getTime())) return iso;
  }

  // DD/MM/YYYY, MM/DD/YYYY, DD.MM.YYYY, or DD-MM-YYYY (supports 2 or 4 digit years & optional time)
  const dmyMatch = str.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (dmyMatch) {
    const first = parseInt(dmyMatch[1], 10);
    const second = parseInt(dmyMatch[2], 10);
    const rawYear = dmyMatch[3];
    const year = rawYear.length === 2 ? (parseInt(rawYear, 10) < 50 ? '20' + rawYear : '19' + rawYear) : rawYear;

    // If first > 12, it must be DD/MM/YYYY
    if (first > 12 && second <= 12) {
      const day = String(first).padStart(2, '0');
      const month = String(second).padStart(2, '0');
      return `${year}-${month}-${day}`;
    }

    // If second > 12, it must be MM/DD/YYYY
    if (second > 12 && first <= 12) {
      const day = String(second).padStart(2, '0');
      const month = String(first).padStart(2, '0');
      return `${year}-${month}-${day}`;
    }

    // Both parts <= 12: use the caller-confirmed order (default DD/MM, the Indian/European standard)
    const day = String(order === 'MDY' ? second : first).padStart(2, '0');
    const month = String(order === 'MDY' ? first : second).padStart(2, '0');
    const iso = `${year}-${month}-${day}`;
    if (!isNaN(new Date(iso).getTime())) return iso;
  }

  // Fallback to JS Date constructor
  const d = new Date(str);
  if (!isNaN(d.getTime())) {
    return d.toISOString().split('T')[0];
  }

  return null;
}

// ==========================================
// 4. Flexible Column Detection
// ==========================================

export interface ColumnDefinition {
  key: string;
  label: string;
  required: boolean;
  aliases: string[];
}

export const PRODUCT_COLUMNS: ColumnDefinition[] = [
  {
    key: 'sku',
    label: 'SKU / Product Code',
    required: true,
    aliases: [
      'sku', 'product_sku', 'item_sku', 'product_code', 'item_code', 'code',
      'barcode', 'product_id', 'item_id', 'identifier', 'part_number', 'part_no',
      'upc', 'ean', 'article_no', 'art_no'
    ],
  },
  {
    key: 'name',
    label: 'Product Name',
    required: true,
    aliases: [
      'name', 'product_name', 'item_name', 'title', 'product_title',
      'description', 'item_description', 'product', 'item'
    ],
  },
  {
    key: 'category',
    label: 'Category',
    required: false,
    aliases: [
      'category', 'product_category', 'cat', 'type', 'group', 'item_category',
      'department', 'class', 'classification'
    ],
  },
  {
    key: 'price',
    label: 'Selling Price',
    required: false,
    aliases: [
      'price', 'selling_price', 'sale_price', 'unit_price', 'base_price',
      'base_price_inr', 'retail_price', 'mrp', 'rate', 'selling_rate',
      'prix', 'prix_vente', 'preis', 'vk_preis', 'price_eur', 'selling_price_eur'
    ],
  },
  {
    key: 'cost',
    label: 'Cost Price',
    required: false,
    aliases: [
      'cost', 'cost_price', 'unit_cost', 'purchase_price', 'cost_inr',
      'cogs', 'buying_price', 'buy_price', 'cost_per_unit'
    ],
  },
  {
    key: 'stock',
    label: 'Current Stock',
    required: false,
    aliases: [
      'stock', 'current_stock', 'inventory', 'quantity', 'qty',
      'stock_quantity', 'available_stock', 'units_in_stock', 'on_hand',
      'qty_on_hand', 'current_inventory', 'opening_stock'
    ],
  },
  {
    key: 'reorder_level',
    label: 'Reorder Level',
    required: false,
    aliases: [
      'reorder_level', 'reorder_point', 'reorder_threshold', 'min_stock',
      'minimum_stock', 'minimum_level', 'min_level', 'threshold', 'safety_stock',
      'min_qty', 'reorder_qty', 'minimum_quantity', 'min_quantity', 'inventory_minimum'
    ],
  },
  {
    key: 'lead_time',
    label: 'Lead Time (Days)',
    required: false,
    aliases: [
      'lead_time', 'lead_time_days', 'leadtime', 'delivery_days',
      'supplier_lead_time', 'replenishment_time', 'days_to_deliver', 'lead_days'
    ],
  },
  {
    key: 'supplier',
    label: 'Supplier / Vendor',
    required: false,
    aliases: [
      'supplier', 'supplier_name', 'vendor', 'vendor_name',
      'distributor', 'manufacturer', 'source'
    ],
  },
  {
    key: 'description',
    label: 'Description',
    required: false,
    aliases: ['description', 'desc', 'product_description', 'details', 'notes'],
  },
];

export const SALES_COLUMNS: ColumnDefinition[] = [
  {
    key: 'skuOrName',
    label: 'Product SKU or Name',
    required: true,
    aliases: [
      'sku', 'product_sku', 'item_sku', 'product_code', 'item_code', 'code',
      'barcode', 'product_id', 'item_id', 'product', 'product_name', 'item',
      'item_name', 'name', 'identifier'
    ],
  },
  {
    key: 'date',
    label: 'Sale Date',
    required: false,
    aliases: [
      'date', 'sale_date', 'transaction_date', 'order_date', 'timestamp',
      'sold_on', 'invoice_date', 'created_at', 'saledate', 'trans_date'
    ],
  },
  {
    key: 'quantity',
    label: 'Quantity Sold',
    required: true,
    aliases: [
      'quantity', 'qty', 'units', 'units_sold', 'quantity_sold', 'volume',
      'amount_sold', 'items_sold', 'qty_sold', 'count', 'sold_quantity', 'sold_qty', 'units_ordered'
    ],
  },
  {
    key: 'price',
    label: 'Unit Price',
    required: false,
    aliases: [
      'price', 'unit_price', 'selling_price', 'sale_price', 'revenue',
      'rate', 'unit_price_inr', 'amount', 'unitprice', 'sellingprice'
    ],
  },
  {
    key: 'channel',
    label: 'Sales Channel',
    required: false,
    aliases: [
      'channel', 'sales_channel', 'platform', 'store', 'source', 'medium', 'sale_type'
    ],
  },
  {
    key: 'notes',
    label: 'Notes / Reference',
    required: false,
    aliases: [
      'notes', 'note', 'comment', 'comments', 'reference', 'ref',
      'order_id', 'order_number', 'transaction_id', 'invoice_no'
    ],
  },
];

/**
 * Automatically maps header names from a CSV to target column keys.
 * Returns a mapping of column key -> header column index (or -1 if unmatched).
 */
export function autoDetectColumns(
  headers: string[],
  columnDefinitions: ColumnDefinition[]
): Record<string, number> {
  return detectColumnsWithConfidence(headers, columnDefinitions).mapping;
}

/**
 * Same as autoDetectColumns, but also reports which target keys were matched only by a loose
 * (substring) heuristic. Callers must show those to the user for confirmation rather than trusting them.
 */
export function detectColumnsWithConfidence(
  headers: string[],
  columnDefinitions: ColumnDefinition[]
): { mapping: Record<string, number>; uncertain: string[] } {
  const mapping: Record<string, number> = {};
  const uncertain: string[] = [];
  const cleanedHeaders = headers.map((h) =>
    h.toLowerCase().replace(/[\uFEFF\u200B-\u200D\u00A0]/g, '').trim().replace(/[\s_-]+/g, '_')
  );

  const usedIndices = new Set<number>();

  // Pass 1: Exact alias match
  for (const col of columnDefinitions) {
    mapping[col.key] = -1;
    for (const alias of col.aliases) {
      const normalizedAlias = alias.toLowerCase().replace(/[\s_-]+/g, '_');
      const idx = cleanedHeaders.findIndex((h, i) => !usedIndices.has(i) && h === normalizedAlias);
      if (idx !== -1) {
        mapping[col.key] = idx;
        usedIndices.add(idx);
        break;
      }
    }
  }

  // Pass 2: Substring / includes match for unmapped required columns
  for (const col of columnDefinitions) {
    if (mapping[col.key] !== -1) continue;
    for (const alias of col.aliases) {
      const normalizedAlias = alias.toLowerCase().replace(/[\s_-]+/g, '_');
      const idx = cleanedHeaders.findIndex(
        (h, i) => !usedIndices.has(i) && (h.includes(normalizedAlias) || normalizedAlias.includes(h))
      );
      if (idx !== -1) {
        mapping[col.key] = idx;
        usedIndices.add(idx);
        uncertain.push(col.key);
        break;
      }
    }
  }

  return { mapping, uncertain };
}

// ==========================================
// 5. Downloadable Error CSV Generator
// ==========================================

export interface RowImportError {
  rowNumber: number;
  identifier?: string;
  errorMessage: string;
  originalValues?: Record<string, any> | string[];
}

/**
 * Creates a downloadable RFC 4180 CSV blob containing all failed rows and their error reasons.
 */
export function generateCSVErrorReport(
  errors: RowImportError[],
  originalHeaders?: string[]
): string {
  if (!errors || errors.length === 0) return '';

  const headers = originalHeaders && originalHeaders.length > 0
    ? ['Row #', 'Identifier', 'Error Reason', ...originalHeaders]
    : ['Row #', 'Identifier', 'Error Reason'];

  const lines: string[] = [headers.map(sanitizeCSVCell).join(',')];

  for (const err of errors) {
    const rowCells: string[] = [
      String(err.rowNumber),
      err.identifier || 'N/A',
      err.errorMessage,
    ];

    if (originalHeaders && err.originalValues) {
      if (Array.isArray(err.originalValues)) {
        for (let i = 0; i < originalHeaders.length; i++) {
          rowCells.push(String(err.originalValues[i] ?? ''));
        }
      } else if (typeof err.originalValues === 'object') {
        for (const h of originalHeaders) {
          rowCells.push(String((err.originalValues as Record<string, any>)[h] ?? ''));
        }
      }
    }

    lines.push(rowCells.map(sanitizeCSVCell).join(','));
  }

  return lines.join('\r\n');
}

/**
 * Triggers a browser file download of the generated CSV error report.
 */
export function downloadCSVErrorReport(csvContent: string, fileName = 'import-errors.csv'): void {
  if (typeof window === 'undefined') return;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', fileName);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/** Categories permitted by the products.category CHECK constraint. */
export const ALLOWED_PRODUCT_CATEGORIES = [
  'Apparel',
  'Electronics',
  'Home & Kitchen',
  'Health & Beauty',
  'Gourmet & Groceries',
  'Other',
] as const

const CATEGORY_SYNONYMS: Record<string, (typeof ALLOWED_PRODUCT_CATEGORIES)[number]> = {
  clothing: 'Apparel', clothes: 'Apparel', fashion: 'Apparel', garments: 'Apparel', footwear: 'Apparel',
  electronic: 'Electronics', gadgets: 'Electronics', gadget: 'Electronics', appliances: 'Electronics',
  home: 'Home & Kitchen', kitchen: 'Home & Kitchen', 'home and kitchen': 'Home & Kitchen', homeware: 'Home & Kitchen', furniture: 'Home & Kitchen',
  health: 'Health & Beauty', beauty: 'Health & Beauty', 'health and beauty': 'Health & Beauty', cosmetics: 'Health & Beauty', personal_care: 'Health & Beauty',
  grocery: 'Gourmet & Groceries', groceries: 'Gourmet & Groceries', gourmet: 'Gourmet & Groceries', food: 'Gourmet & Groceries', 'gourmet and groceries': 'Gourmet & Groceries', beverages: 'Gourmet & Groceries',
}

/**
 * Maps any customer-supplied category onto the DB-permitted set (case-insensitive, with common
 * synonyms). Unrecognized values fall back to 'Other'; `exact` is false so callers can preserve the
 * original label elsewhere rather than silently discarding it.
 */
export function normalizeProductCategory(raw: unknown): { category: string; exact: boolean } {
  const value = typeof raw === 'string' ? raw.trim() : ''
  if (!value) return { category: 'Other', exact: true }
  const lower = value.toLowerCase()
  const direct = ALLOWED_PRODUCT_CATEGORIES.find((c) => c.toLowerCase() === lower)
  if (direct) return { category: direct, exact: true }
  const syn = CATEGORY_SYNONYMS[lower]
  if (syn) return { category: syn, exact: false }
  return { category: 'Other', exact: false }
}

/** Channels permitted by the sales.channel CHECK constraint. */
export const ALLOWED_SALES_CHANNELS = ['In-Store', 'Online', 'Wholesale', 'Other'] as const

/** Maps free-form channel labels ("Retail", "POS", "Shopify", "B2B"...) onto the DB-permitted set. */
export function normalizeSalesChannel(raw: unknown): (typeof ALLOWED_SALES_CHANNELS)[number] {
  const v = typeof raw === 'string' ? raw.trim().toLowerCase().replace(/[\s_-]+/g, ' ') : ''
  if (!v) return 'In-Store'
  const direct = ALLOWED_SALES_CHANNELS.find((c) => c.toLowerCase().replace(/-/g, ' ') === v)
  if (direct) return direct
  if (/(shopify|online|web|e ?commerce|app|amazon|marketplace|website)/.test(v)) return 'Online'
  if (/(wholesale|b2b|bulk|distribut|trade)/.test(v)) return 'Wholesale'
  if (/(retail|store|\bshop\b|pos|counter|offline|walk|pop ?up|booth|kiosk)/.test(v)) return 'In-Store'
  return 'Other'
}
