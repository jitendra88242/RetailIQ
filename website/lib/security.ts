import { type NextRequest } from 'next/server'

/**
 * Validates that a redirect target is strictly a safe, relative internal path.
 * Neutralizes Open Redirect attacks (CWE-601).
 *
 * Rules:
 * 1. Must be a non-empty string.
 * 2. Must start with '/' but NOT '//' (blocks protocol-relative URLs like '//evil.com').
 * 3. Must NOT start with '/\' (blocks backslash evasion like '/\evil.com').
 * 4. Must NOT contain scheme separators ('://') to block 'https://evil.com', 'javascript:...', 'data:...'.
 * 5. Must NOT contain control characters (CRLF injection).
 */
export function isSafeInternalRedirect(path: string | null | undefined): boolean {
  if (!path || typeof path !== 'string') {
    return false
  }

  const trimmed = path.trim()
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return false
  }

  if (trimmed.includes('://')) {
    return false
  }

  if (/[\r\n\t\0]/.test(trimmed)) {
    return false
  }

  return true
}

/**
 * Sanitizes any cell value for CSV export to prevent Formula Injection (CWE-1236).
 *
 * If a text value begins with formula characters (=, +, -, @, \t, \r),
 * an apostrophe (') is prepended to ensure spreadsheet applications (Excel, LibreOffice)
 * render the value as plain text rather than executing code or DDE commands.
 *
 * Pure numbers (e.g. -42, +10.5, 1200) are preserved as numbers without unnecessary quoting.
 */
export function sanitizeCSVCell(val: any): string {
  if (val === null || val === undefined) {
    return '""'
  }

  // Preserve pure numeric values
  if (typeof val === 'number') {
    return String(val)
  }

  let str = String(val)

  // Check if it is a pure numeric string (e.g. "42", "-15.5", "+300")
  const isPureNumber =
    !isNaN(Number(str)) &&
    !isNaN(parseFloat(str)) &&
    !/^[=+\-@\t\r]{2,}/.test(str)

  // Prepend single quote if it begins with formula trigger character and is not pure number
  if (!isPureNumber && /^[=+\-@\t\r]/.test(str)) {
    str = "'" + str
  }

  // Quote and escape if contains comma, quote, or newline
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`
  }

  return `"${str}"`
}

/**
 * Full RFC 4180-compliant CSV parser supporting multiline quoted fields,
 * embedded newlines, escaped quotes (""), and commas.
 */
export function parseCSVText(text: string): string[][] {
  if (!text || typeof text !== 'string') {
    return []
  }

  const rows: string[][] = []
  let currentRow: string[] = []
  let currentField = ''
  let inQuotes = false
  let i = 0

  while (i < text.length) {
    const char = text[i]

    if (char === '"') {
      if (inQuotes && i + 1 < text.length && text[i + 1] === '"') {
        currentField += '"'
        i += 2
        continue
      } else {
        inQuotes = !inQuotes
        i++
        continue
      }
    }

    if (char === ',' && !inQuotes) {
      currentRow.push(currentField.trim())
      currentField = ''
      i++
      continue
    }

    if ((char === '\r' || char === '\n') && !inQuotes) {
      if (char === '\r' && i + 1 < text.length && text[i + 1] === '\n') {
        i++
      }
      currentRow.push(currentField.trim())
      if (currentRow.length > 1 || (currentRow.length === 1 && currentRow[0] !== '')) {
        rows.push(currentRow)
      }
      currentRow = []
      currentField = ''
      i++
      continue
    }

    currentField += char
    i++
  }

  if (currentField !== '' || currentRow.length > 0) {
    currentRow.push(currentField.trim())
    if (currentRow.length > 1 || (currentRow.length === 1 && currentRow[0] !== '')) {
      rows.push(currentRow)
    }
  }

  return rows
}

/**
 * RFC 4180-compliant CSV single-row parser.
 * Handles quoted fields, embedded commas, and escaped quotes ("").
 */
export function parseCSVLine(line: string): string[] {
  const fields: string[] = []
  let field = ''
  let inQuotes = false
  let i = 0

  while (i < line.length) {
    const char = line[i]

    if (char === '"') {
      if (inQuotes && i + 1 < line.length && line[i + 1] === '"') {
        field += '"'
        i += 2
        continue
      } else {
        inQuotes = !inQuotes
        i++
        continue
      }
    }

    if (char === ',' && !inQuotes) {
      fields.push(field.trim())
      field = ''
      i++
      continue
    }

    field += char
    i++
  }

  fields.push(field.trim())
  return fields
}

/**
 * Strict validator for a single CSV sale row input.
 * Rejects non-integer/fractional quantities, malformed dates, and invalid/negative prices.
 */
export function validateCSVRowInput(
  row: { skuOrName?: any; saleDate?: any; quantity?: any; unitPriceINR?: any },
  rowNum: number = 1
): { valid: boolean; error?: string; quantity?: number; saleDate?: string; unitPriceINR?: number } {
  // 1. Strict Quantity validation: Reject non-integer / fractional / non-positive quantities
  const rawQty = row.quantity
  let qty: number
  if (typeof rawQty === 'number') {
    if (!Number.isInteger(rawQty) || rawQty <= 0) {
      return { valid: false, error: `Row ${rowNum}: Invalid quantity '${rawQty}'. Must be a positive whole integer.` }
    }
    qty = rawQty
  } else {
    const strQty = String(rawQty ?? '').trim()
    if (!/^\d+$/.test(strQty) || parseInt(strQty, 10) <= 0) {
      return { valid: false, error: `Row ${rowNum}: Invalid quantity '${rawQty}'. Must be a positive whole integer.` }
    }
    qty = parseInt(strQty, 10)
  }

  // 2. Strict Date validation: Reject invalid dates rather than silently substituting today
  let dateStr = String(row.saleDate || '').trim()
  if (dateStr) {
    const parsedDate = new Date(dateStr)
    if (isNaN(parsedDate.getTime())) {
      return { valid: false, error: `Row ${rowNum}: Invalid sale date '${row.saleDate}'. Must be a valid date.` }
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      const [y, m, d] = dateStr.split('-').map(Number)
      if (m < 1 || m > 12 || d < 1 || d > 31) {
        return { valid: false, error: `Row ${rowNum}: Invalid calendar date '${row.saleDate}'.` }
      }
      dateStr = parsedDate.toISOString().split('T')[0]
    } else {
      dateStr = parsedDate.toISOString().split('T')[0]
    }
  } else {
    dateStr = new Date().toISOString().split('T')[0]
  }

  // 3. Strict Price validation: Reject invalid or negative prices explicitly provided
  let unitPrice: number | undefined
  const rawPrice = row.unitPriceINR
  if (rawPrice !== undefined && rawPrice !== null && String(rawPrice).trim() !== '') {
    const numPrice = typeof rawPrice === 'number' ? rawPrice : parseFloat(String(rawPrice).trim())
    if (isNaN(numPrice) || numPrice < 0) {
      return { valid: false, error: `Row ${rowNum}: Invalid unit price '${rawPrice}'. Must be a non-negative number.` }
    }
    unitPrice = numPrice
  }

  return {
    valid: true,
    quantity: qty,
    saleDate: dateStr,
    unitPriceINR: unitPrice,
  }
}

/**
 * Resolves the trusted canonical origin for auth callbacks and redirects.
 * NEVER trusts arbitrary incoming x-forwarded-host or host headers.
 */
export function getTrustedCanonicalOrigin(request: NextRequest): string {
  // 1. Authoritative canonical origin from environment variable
  const configuredOrigin =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.APP_URL ||
    process.env.SITE_URL

  if (configuredOrigin) {
    try {
      const parsed = new URL(configuredOrigin)
      return parsed.origin
    } catch {
      // Invalid URL in env, fallback to safe checks
    }
  }

  // 2. Strict local development check against server hostname
  const hostname = request.nextUrl.hostname
  const port = request.nextUrl.port ? `:${request.nextUrl.port}` : ''
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return `http://127.0.0.1${port || ':3000'}`
  }

  // 3. Fallback to server's own verified request URL (never x-forwarded-host)
  const protocol = request.nextUrl.protocol || 'https:'
  return `${protocol}//${hostname}${port}`
}
