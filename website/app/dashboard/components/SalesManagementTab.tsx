'use client'

import React, { useState, useMemo, useRef, useEffect } from 'react'
import {
  DbSale,
  recordSaleAction,
  importSalesCSVAction,
  deleteSaleAction,
  seedDemoSalesAction,
  getBusinessProducts,
} from '../actions'
import { ActiveCurrency, CURRENCY_SYMBOLS, convertFromCanonicalINR, convertToCanonicalINR } from '@/lib/currency'
import { MemberRole } from '@/lib/auth'
import { sanitizeCSVCell } from '@/lib/security'
import {
  parseCSVWithBOM,
  detectColumnsWithConfidence,
  detectDateOrder,
  DateOrder,
  SALES_COLUMNS,
  normalizeSKU,
  cleanInteger,
  cleanNumber,
  cleanDate,
  normalizeSalesChannel,
  generateCSVErrorReport,
  downloadCSVErrorReport,
  RowImportError,
} from '@/lib/csv-import'

export interface SKUItemProp {
  id: string
  sku: string
  name: string
  category: string
  basePriceINR: number
  costINR: number
  currentStock: number
  leadTimeDays: number
  safetyStock: number
  reorderLevel: number
}

interface SalesManagementTabProps {
  businessId: string
  role: MemberRole
  currency: ActiveCurrency
  formatMoney: (valINR: number, decimals?: number) => string
  products: SKUItemProp[]
  sales: DbSale[]
  onSaleRecorded: (newSale: DbSale, deductStock: boolean, quantity: number, productId: string) => void
  onSalesImported: () => void
  onSaleDeleted: (saleId: string) => void
  onRefreshSales: () => void
  isReadOnlyViewer: boolean
  onRefreshProducts?: () => Promise<void> | void
}

interface ParsedCSVRow {
  rowNumber: number
  skuOrName: string
  saleDate: string
  quantity: number
  unitPriceINR?: number
  channel?: string
  notes?: string
  isValid: boolean
  matchedProductName?: string
  errorMessage?: string
  originalParts?: string[]
}

/**
 * Evaluates parsed raw CSV rows against catalog items according to a given column mapping and date format order.
 */
function parseSalesRowsFromMapping(
  allRows: string[][],
  mapping: Record<string, number>,
  catalogItems: SKUItemProp[],
  dateOrder: DateOrder = 'DMY'
): ParsedCSVRow[] {
  if (!allRows || allRows.length < 2) return []

  const skuIdx = mapping.skuOrName ?? -1
  const dateIdx = mapping.date ?? -1
  const qtyIdx = mapping.quantity ?? -1
  const priceIdx = mapping.price ?? -1
  const channelIdx = mapping.channel ?? -1
  const notesIdx = mapping.notes ?? -1

  // Build product lookups using normalized SKUs and lowercase names
  const skuMap = new Map<string, SKUItemProp>()
  const nameMap = new Map<string, SKUItemProp>()
  for (const p of catalogItems) {
    skuMap.set(normalizeSKU(p.sku), p)
    nameMap.set(p.name.toLowerCase().trim(), p)
  }

  const rows: ParsedCSVRow[] = []
  for (let i = 1; i < allRows.length; i++) {
    const parts = allRows[i]
    if (parts.length === 1 && !parts[0].trim()) continue
    const rowNum = i + 1

    const rawIdentifier = skuIdx !== -1 && parts[skuIdx] ? parts[skuIdx].trim() : ''
    const normIdentifier = normalizeSKU(rawIdentifier)

    const rawQtyStr = qtyIdx !== -1 ? parts[qtyIdx] : ''
    const rawQty = cleanInteger(rawQtyStr, NaN)

    const rawDateStr = dateIdx !== -1 && parts[dateIdx] ? parts[dateIdx].trim() : ''
    let cleanedDate = new Date().toISOString().split('T')[0]
    let dateError: string | null = null
    if (rawDateStr) {
      const parsedD = cleanDate(rawDateStr, dateOrder)
      if (parsedD) {
        cleanedDate = parsedD
      } else {
        dateError = `Invalid date format '${rawDateStr}'`
        cleanedDate = rawDateStr
      }
    }

    const rawPriceStr = priceIdx !== -1 && parts[priceIdx] ? parts[priceIdx] : undefined
    const rawPrice = rawPriceStr !== undefined && String(rawPriceStr).trim() !== '' ? cleanNumber(rawPriceStr, NaN) : undefined
    let priceError: string | null = null
    if (rawPrice !== undefined && (isNaN(rawPrice) || rawPrice < 0)) {
      priceError = 'Unit price must be a valid non-negative number'
    }

    const rawChannel = channelIdx !== -1 && parts[channelIdx] ? parts[channelIdx].trim() : 'In-Store'
    const normalizedChannel = normalizeSalesChannel(rawChannel)
    const rawNotes = notesIdx !== -1 && parts[notesIdx] ? parts[notesIdx].trim() : ''

    if (skuIdx === -1) {
      rows.push({
        rowNumber: rowNum,
        skuOrName: rawIdentifier,
        saleDate: cleanedDate,
        quantity: isNaN(rawQty) ? 0 : rawQty,
        isValid: false,
        errorMessage: 'SKU / Product column not mapped',
        originalParts: parts,
      })
      continue
    }

    if (!rawIdentifier) {
      rows.push({
        rowNumber: rowNum,
        skuOrName: '',
        saleDate: cleanedDate,
        quantity: 0,
        isValid: false,
        errorMessage: 'Missing SKU or Product Name',
        originalParts: parts,
      })
      continue
    }

    const matched = skuMap.get(normIdentifier) || nameMap.get(rawIdentifier.toLowerCase())
    if (!matched) {
      rows.push({
        rowNumber: rowNum,
        skuOrName: rawIdentifier,
        saleDate: cleanedDate,
        quantity: isNaN(rawQty) ? 0 : rawQty,
        isValid: false,
        errorMessage: `Product '${rawIdentifier}' not found in catalog`,
        originalParts: parts,
      })
      continue
    }

    if (qtyIdx === -1) {
      rows.push({
        rowNumber: rowNum,
        skuOrName: rawIdentifier,
        saleDate: cleanedDate,
        quantity: 0,
        isValid: false,
        matchedProductName: matched.name,
        errorMessage: 'Quantity column not mapped',
        originalParts: parts,
      })
      continue
    }

    if (isNaN(rawQty) || rawQty <= 0) {
      rows.push({
        rowNumber: rowNum,
        skuOrName: rawIdentifier,
        saleDate: cleanedDate,
        quantity: 0,
        isValid: false,
        matchedProductName: matched.name,
        errorMessage: 'Quantity must be a positive whole number',
        originalParts: parts,
      })
      continue
    }

    if (dateError) {
      rows.push({
        rowNumber: rowNum,
        skuOrName: rawIdentifier,
        saleDate: cleanedDate,
        quantity: rawQty,
        isValid: false,
        matchedProductName: matched.name,
        errorMessage: dateError,
        originalParts: parts,
      })
      continue
    }

    if (priceError) {
      rows.push({
        rowNumber: rowNum,
        skuOrName: rawIdentifier,
        saleDate: cleanedDate,
        quantity: rawQty,
        isValid: false,
        matchedProductName: matched.name,
        errorMessage: priceError,
        originalParts: parts,
      })
      continue
    }

    rows.push({
      rowNumber: rowNum,
      skuOrName: rawIdentifier,
      saleDate: cleanedDate,
      quantity: rawQty,
      unitPriceINR: rawPrice !== undefined && !isNaN(rawPrice) ? rawPrice : matched.basePriceINR,
      channel: normalizedChannel,
      notes: rawNotes,
      isValid: true,
      matchedProductName: matched.name,
      originalParts: parts,
    })
  }

  return rows
}

export default function SalesManagementTab({
  businessId,
  role,
  currency,
  formatMoney,
  products,
  sales,
  onSaleRecorded,
  onSalesImported,
  onSaleDeleted,
  onRefreshSales,
  isReadOnlyViewer,
  onRefreshProducts,
}: SalesManagementTabProps) {
  // Local catalog synchronized with parent products prop + refresh action
  const [catalog, setCatalog] = useState<SKUItemProp[]>(products)
  useEffect(() => {
    setCatalog(products)
  }, [products])

  const refreshCatalog = async () => {
    try {
      if (onRefreshProducts) {
        await onRefreshProducts()
      }
      const res = await getBusinessProducts(businessId)
      if (res.success && res.products) {
        setCatalog(
          res.products.map((p) => ({
            id: p.id,
            sku: p.sku,
            name: p.name,
            category: p.category,
            basePriceINR: Number(p.base_price_inr),
            costINR: Number(p.cost_inr || 0),
            currentStock: p.current_stock,
            leadTimeDays: p.lead_time_days,
            safetyStock: p.safety_stock,
            reorderLevel: p.reorder_level,
          }))
        )
        const freshCatalog: SKUItemProp[] = res.products.map((p) => ({
          id: p.id,
          sku: p.sku,
          name: p.name,
          category: p.category,
          basePriceINR: Number(p.base_price_inr),
          costINR: Number(p.cost_inr || 0),
          currentStock: p.current_stock,
          leadTimeDays: p.lead_time_days,
          safetyStock: p.safety_stock,
          reorderLevel: p.reorder_level,
        }))
        setCatalog(freshCatalog)
        if (csvRawRows.length > 0) {
          const updated = parseSalesRowsFromMapping(csvRawRows, columnMapping, freshCatalog, dateOrder)
          setParsedRows(updated)
        }
      }
    } catch (err) {
      console.error('Failed to sync catalog in sales tab:', err)
    }
  }

  // Filter & Search state
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedChannel, setSelectedChannel] = useState<string>('All')
  const [selectedProductId, setSelectedProductId] = useState<string>('All')
  const [dateFilter, setDateFilter] = useState<'all' | '7d' | '30d' | '90d'>('all')

  // Modals
  const [isRecordModalOpen, setIsRecordModalOpen] = useState(false)
  const [isImportModalOpen, setIsImportModalOpen] = useState(false)
  const [isSeeding, setIsSeeding] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionSuccess, setActionSuccess] = useState<string | null>(null)

  // Manual Sale Form State
  const [formProductId, setFormProductId] = useState<string>(catalog[0]?.id || '')
  const [formDate, setFormDate] = useState<string>(() => new Date().toISOString().split('T')[0])
  const [formQuantity, setFormQuantity] = useState<number>(1)
  const [formUnitPrice, setFormUnitPrice] = useState<string>('')
  const [formChannel, setFormChannel] = useState<'In-Store' | 'Online' | 'Wholesale' | 'Other'>('In-Store')
  const [formNotes, setFormNotes] = useState<string>('')
  const [formDeductStock, setFormDeductStock] = useState<boolean>(true)
  const [isSubmittingRecord, setIsSubmittingRecord] = useState(false)

  // CSV Import State
  const fileInputRef = useRef<HTMLInputElement>(null)
  const currentBatchIdRef = useRef<string>('')
  const csvHeadersRef = useRef<string[]>([])
  const [csvFileName, setCsvFileName] = useState<string>('')
  const [csvHeaders, setCsvHeaders] = useState<string[]>([])
  const [csvRawRows, setCsvRawRows] = useState<string[][]>([])
  const [columnMapping, setColumnMapping] = useState<Record<string, number>>({})
  const [showColumnMapping, setShowColumnMapping] = useState<boolean>(false)
  const [uncertainColumns, setUncertainColumns] = useState<string[]>([])
  const [dateOrder, setDateOrder] = useState<DateOrder>('DMY')
  const [isDateAmbiguous, setIsDateAmbiguous] = useState<boolean>(false)
  const [parsedRows, setParsedRows] = useState<ParsedCSVRow[]>([])
  const [csvDeductStock, setCsvDeductStock] = useState<boolean>(false)
  const [isImporting, setIsImporting] = useState(false)
  const [importSummary, setImportSummary] = useState<{
    imported: number
    failed: number
    skippedDuplicates?: number
    errors: string[]
  } | null>(null)

  // Deleting State
  const [deletingSaleId, setDeletingSaleId] = useState<string | null>(null)

  // Auto-fill unit price when product selection changes
  const selectedProduct = useMemo(() => {
    return catalog.find((p) => p.id === formProductId) || catalog[0]
  }, [formProductId, catalog])

  const effectiveFormUnitPrice = useMemo(() => {
    if (formUnitPrice !== '') return formUnitPrice
    if (!selectedProduct) return '0'
    const inActiveCur = convertFromCanonicalINR(selectedProduct.basePriceINR, currency)
    return String(Math.round(inActiveCur * 100) / 100)
  }, [formUnitPrice, selectedProduct, currency])

  // Open Record Modal
  const openRecordModal = () => {
    setActionError(null)
    setActionSuccess(null)
    const initialProd = catalog[0]
    setFormProductId(initialProd?.id || '')
    setFormDate(new Date().toISOString().split('T')[0])
    setFormQuantity(1)
    if (initialProd) {
      const inActiveCur = convertFromCanonicalINR(initialProd.basePriceINR, currency)
      setFormUnitPrice(String(Math.round(inActiveCur * 100) / 100))
    } else {
      setFormUnitPrice('0')
    }
    setFormChannel('In-Store')
    setFormNotes('')
    setFormDeductStock(true)
    setIsRecordModalOpen(true)
  }

  // Handle Product selection in form
  const handleProductSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const pId = e.target.value
    setFormProductId(pId)
    const prod = catalog.find((p) => p.id === pId)
    if (prod) {
      const inActiveCur = convertFromCanonicalINR(prod.basePriceINR, currency)
      setFormUnitPrice(String(Math.round(inActiveCur * 100) / 100))
    }
  }

  // Submit Manual Sale
  const handleRecordSaleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formProductId) {
      setActionError('Please select a product.')
      return
    }
    if (formQuantity <= 0) {
      setActionError('Quantity must be at least 1.')
      return
    }

    setIsSubmittingRecord(true)
    setActionError(null)

    try {
      const numPrice = parseFloat(effectiveFormUnitPrice) || 0
      const priceINR = convertToCanonicalINR(numPrice, currency)

      const result = await recordSaleAction(businessId, {
        productId: formProductId,
        saleDate: formDate,
        quantity: formQuantity,
        unitPriceINR: priceINR,
        channel: formChannel,
        notes: formNotes,
        deductStock: formDeductStock,
      })

      if (!result.success) {
        setActionError(result.error || 'Failed to record sale.')
      } else {
        const prod = catalog.find((p) => p.id === formProductId)
        const newSaleObj: DbSale = {
          id: result.saleId || `temp-${Date.now()}`,
          business_id: businessId,
          product_id: formProductId,
          product_name: prod?.name || 'Product',
          product_sku: prod?.sku || 'SKU',
          product_category: prod?.category || 'General',
          sale_date: formDate,
          quantity: formQuantity,
          unit_price_inr: priceINR,
          total_price_inr: priceINR * formQuantity,
          channel: formChannel,
          notes: formNotes || null,
          created_at: new Date().toISOString(),
        }

        onSaleRecorded(newSaleObj, formDeductStock, formQuantity, formProductId)
        setIsRecordModalOpen(false)
        setActionSuccess(`Sale of ${formQuantity} × ${prod?.name || 'item'} recorded successfully.`)
        setTimeout(() => setActionSuccess(null), 4000)
      }
    } catch (err: any) {
      setActionError(err.message || 'An unexpected error occurred.')
    } finally {
      setIsSubmittingRecord(false)
    }
  }

  // Evaluates breakdown of parsed rows before import
  const previewMetrics = useMemo(() => {
    let validCount = 0
    let invalidCount = 0
    let missingFields = 0
    let invalidDates = 0
    let invalidQtys = 0
    let invalidPrices = 0
    let notInCatalog = 0

    const seenRows = new Set<string>()
    let inFileDataDuplicates = 0

    for (const r of parsedRows) {
      if (r.isValid) validCount++
      else {
        invalidCount++
        const msg = (r.errorMessage || '').toLowerCase()
        if (msg.includes('missing') || msg.includes('not mapped')) missingFields++
        else if (msg.includes('date')) invalidDates++
        else if (msg.includes('quantity')) invalidQtys++
        else if (msg.includes('price')) invalidPrices++
        else if (msg.includes('not found')) notInCatalog++
      }

      // Check for exact duplicate rows within the CSV file
      const rowSignature = [r.skuOrName, r.saleDate, r.quantity, r.unitPriceINR ?? '', r.channel ?? '', r.notes ?? ''].join('|')
      if (seenRows.has(rowSignature)) {
        inFileDataDuplicates++
      } else {
        seenRows.add(rowSignature)
      }
    }

    return {
      total: parsedRows.length,
      validCount,
      invalidCount,
      missingFields,
      invalidDates,
      invalidQtys,
      invalidPrices,
      notInCatalog,
      inFileDataDuplicates,
    }
  }, [parsedRows])

  // Handle CSV File Selection & Intelligent Parsing
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const MAX_CSV_SIZE = 5 * 1024 * 1024 // 5MB limit
    const MAX_CSV_ROWS = 5000

    if (file.size > MAX_CSV_SIZE) {
      setActionError('CSV file size exceeds the 5MB limit. Please upload a smaller file.')
      return
    }

    setCsvFileName(file.name)
    currentBatchIdRef.current = `batch-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`
    setImportSummary(null)
    setActionError(null)

    const reader = new FileReader()
    reader.onload = (event) => {
      const text = event.target?.result as string
      if (!text) return

      const allRows = parseCSVWithBOM(text)
      if (allRows.length < 2) {
        setActionError('CSV must include a header line and at least one data row.')
        return
      }

      if (allRows.length - 1 > MAX_CSV_ROWS) {
        setActionError(`CSV contains ${allRows.length - 1} data rows, exceeding the maximum limit of ${MAX_CSV_ROWS} rows.`)
        return
      }

      const headers = allRows[0]
      csvHeadersRef.current = headers
      setCsvHeaders(headers)
      setCsvRawRows(allRows)

      const { mapping: colMap, uncertain } = detectColumnsWithConfidence(headers, SALES_COLUMNS)
      setColumnMapping(colMap)
      setUncertainColumns(uncertain)

      // Intelligent Date Order Detection
      let detectedOrder: DateOrder = 'DMY'
      if (colMap.date !== -1) {
        const sampleDateVals = allRows.slice(1).map((r) => r[colMap.date]).filter(Boolean)
        const dateConfidence = detectDateOrder(sampleDateVals)
        if (dateConfidence === 'ambiguous') {
          setIsDateAmbiguous(true)
          detectedOrder = 'DMY'
        } else if (dateConfidence === 'MDY') {
          setIsDateAmbiguous(false)
          detectedOrder = 'MDY'
        } else {
          setIsDateAmbiguous(false)
          detectedOrder = 'DMY'
        }
      } else {
        setIsDateAmbiguous(false)
      }
      setDateOrder(detectedOrder)

      // If required columns were not detected automatically or loose match, open mapping UI
      if (colMap.skuOrName === -1 || colMap.quantity === -1 || uncertain.length > 0) {
        setShowColumnMapping(true)
      } else {
        setShowColumnMapping(false)
      }

      const rows = parseSalesRowsFromMapping(allRows, colMap, catalog, detectedOrder)
      setParsedRows(rows)
    }
    reader.readAsText(file)
  }

  // Handle manual date format confirmation change
  const handleDateOrderChange = (newOrder: DateOrder) => {
    setDateOrder(newOrder)
    if (csvRawRows.length > 0) {
      const updatedRows = parseSalesRowsFromMapping(csvRawRows, columnMapping, catalog, newOrder)
      setParsedRows(updatedRows)
    }
  }

  // Handle manual column mapping change
  const handleMappingChange = (key: string, colIdx: number) => {
    const nextMapping = { ...columnMapping, [key]: colIdx }
    setColumnMapping(nextMapping)
    if (uncertainColumns.includes(key)) {
      setUncertainColumns((prev) => prev.filter((k) => k !== key))
    }
    let activeOrder = dateOrder
    if (key === 'date') {
      if (colIdx !== -1) {
        const sampleDateVals = csvRawRows.slice(1).map((r) => r[colIdx]).filter(Boolean)
        const detected = detectDateOrder(sampleDateVals)
        if (detected === 'ambiguous') {
          setIsDateAmbiguous(true)
        } else if (detected === 'MDY') {
          setIsDateAmbiguous(false)
          activeOrder = 'MDY'
          setDateOrder('MDY')
        } else {
          setIsDateAmbiguous(false)
          activeOrder = 'DMY'
          setDateOrder('DMY')
        }
      } else {
        setIsDateAmbiguous(false)
      }
    }
    if (csvRawRows.length > 0) {
      const updatedRows = parseSalesRowsFromMapping(csvRawRows, nextMapping, catalog, activeOrder)
      setParsedRows(updatedRows)
    }
  }

  // Download CSV Error Report
  const handleDownloadErrorReport = () => {
    const errorRows = parsedRows.filter((r) => !r.isValid)
    if (errorRows.length === 0) return

    const errorsData: RowImportError[] = errorRows.map((r) => ({
      rowNumber: r.rowNumber,
      identifier: r.skuOrName || 'Unmapped',
      errorMessage: r.errorMessage || 'Invalid row',
      originalValues: r.originalParts,
    }))

    const csvContent = generateCSVErrorReport(errorsData, csvHeaders.length > 0 ? csvHeaders : csvHeadersRef.current)
    downloadCSVErrorReport(csvContent, `sales-import-errors-${Date.now()}.csv`)
  }

  // Execute CSV Import
  const handleExecuteImport = async () => {
    const validRows = parsedRows.filter((r) => r.isValid)
    if (validRows.length === 0) {
      setActionError('No valid rows to import.')
      return
    }

    setIsImporting(true)
    setActionError(null)

    try {
      const payloadRows = validRows.map((r) => ({
        skuOrName: r.skuOrName,
        saleDate: r.saleDate,
        quantity: r.quantity,
        unitPriceINR: r.unitPriceINR,
        channel: r.channel,
        notes: r.notes,
      }))

      const result = await importSalesCSVAction(businessId, payloadRows, csvDeductStock, currentBatchIdRef.current)
      setImportSummary({
        imported: result.importedCount,
        failed: result.failedCount,
        skippedDuplicates: result.skippedDuplicatesCount,
        errors: result.errors,
      })

      if (result.success && result.importedCount > 0) {
        onSalesImported()
        if (csvDeductStock) {
          refreshCatalog()
        }
        if (result.failedCount === 0) {
          setActionSuccess(`All ${result.importedCount} transactions imported successfully.`)
          setTimeout(() => setActionSuccess(null), 5000)
        } else {
          // Partial import: never show false full success
          setActionError(
            `Partial Import: ${result.importedCount} saved, ${result.failedCount} skipped or failed. Review details below.`
          )
        }
      } else if (!result.success && result.duplicate) {
        setActionError('Duplicate import prevented: identical transactions already exist.')
      }
    } catch (err: any) {
      setActionError(err.message || 'Import failed.')
    } finally {
      setIsImporting(false)
    }
  }

  // Delete Sale Handler
  const handleDeleteSale = async (saleId: string) => {
    if (!confirm('Are you sure you want to delete this sales transaction?')) return

    setDeletingSaleId(saleId)
    try {
      const res = await deleteSaleAction(businessId, saleId)
      if (res.success) {
        onSaleDeleted(saleId)
        setActionSuccess('Transaction deleted.')
        setTimeout(() => setActionSuccess(null), 3000)
      } else {
        alert(res.error || 'Failed to delete sale.')
      }
    } catch (err: any) {
      alert(err.message || 'Deletion error.')
    } finally {
      setDeletingSaleId(null)
    }
  }

  // Seed Baseline Sales
  const handleSeedBaselineSales = async () => {
    if (products.length === 0) {
      alert('Please add products first before generating baseline sales.')
      return
    }
    if (!confirm('This will insert 14 days of realistic sales transactions for your existing products. Proceed?')) {
      return
    }

    setIsSeeding(true)
    setActionError(null)

    try {
      const res = await seedDemoSalesAction(businessId)
      if (res.success) {
        onSalesImported()
        setActionSuccess(`Successfully generated ${res.seededCount} baseline sales transactions across 14 days!`)
        setTimeout(() => setActionSuccess(null), 5000)
      } else {
        setActionError(res.error || 'Failed to generate baseline sales.')
      }
    } catch (err: any) {
      setActionError(err.message || 'Seeding error.')
    } finally {
      setIsSeeding(false)
    }
  }

  // Download Sample CSV Template
  const handleDownloadTemplate = () => {
    const sampleSKU = products[0]?.sku || 'APP-001'
    const today = new Date().toISOString().split('T')[0]
    const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0]
    const csv = [
      'sku,date,quantity,unit_price,channel,notes',
      `${sampleSKU},${yesterday},5,${products[0]?.basePriceINR || 100},In-Store,Counter 1`,
      `${sampleSKU},${today},8,${products[0]?.basePriceINR || 100},Online,Web Order #402`,
    ].join('\n')

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `retailiq_sales_import_template.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  // Export Sales History as CSV
  const handleExportCSV = () => {
    if (sales.length === 0) {
      alert('No sales records to export.')
      return
    }

    const header = ['ID,Product Name,SKU,Category,Date,Quantity,Unit Price (INR),Total Revenue (INR),Channel,Notes']
    const rows = filteredSales.map((s) => {
      return [
        sanitizeCSVCell(s.id),
        sanitizeCSVCell(s.product_name),
        sanitizeCSVCell(s.product_sku),
        sanitizeCSVCell(s.product_category),
        sanitizeCSVCell(s.sale_date),
        sanitizeCSVCell(s.quantity),
        sanitizeCSVCell(s.unit_price_inr),
        sanitizeCSVCell(s.total_price_inr),
        sanitizeCSVCell(s.channel),
        sanitizeCSVCell(s.notes || ''),
      ].join(',')
    })

    const csvContent = [header, ...rows].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `retailiq_sales_export_${new Date().toISOString().split('T')[0]}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  // Filtered Sales Records
  const filteredSales = useMemo(() => {
    const now = new Date()
    return sales.filter((s) => {
      // Product Filter
      if (selectedProductId !== 'All' && s.product_id !== selectedProductId) {
        return false
      }
      // Channel Filter
      if (selectedChannel !== 'All' && s.channel !== selectedChannel) {
        return false
      }
      // Date Filter
      if (dateFilter !== 'all') {
        const saleTime = new Date(s.sale_date).getTime()
        const days = dateFilter === '7d' ? 7 : dateFilter === '30d' ? 30 : 90
        const cutoff = now.getTime() - days * 86400000
        if (saleTime < cutoff) return false
      }
      // Text Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase()
        const matchName = s.product_name?.toLowerCase().includes(q)
        const matchSku = s.product_sku?.toLowerCase().includes(q)
        const matchNotes = s.notes?.toLowerCase().includes(q)
        if (!matchName && !matchSku && !matchNotes) return false
      }
      return true
    })
  }, [sales, selectedProductId, selectedChannel, dateFilter, searchQuery])

  // Summary Statistics
  const stats = useMemo(() => {
    let totalUnits = 0
    let totalRevenueINR = 0
    const productUnitsMap = new Map<string, { name: string; units: number }>()

    for (const s of sales) {
      totalUnits += Number(s.quantity) || 0
      totalRevenueINR += Number(s.total_price_inr) || 0

      const pEntry = productUnitsMap.get(s.product_id) || { name: s.product_name, units: 0 }
      pEntry.units += Number(s.quantity) || 0
      productUnitsMap.set(s.product_id, pEntry)
    }

    let topProduct = 'None'
    let maxUnits = 0
    productUnitsMap.forEach((val) => {
      if (val.units > maxUnits) {
        maxUnits = val.units
        topProduct = `${val.name} (${val.units} units)`
      }
    })

    return {
      totalUnits,
      totalRevenueINR,
      totalTransactions: sales.length,
      topProduct,
    }
  }, [sales])

  return (
    <div className="space-y-6">
      {/* Notifications */}
      {actionSuccess && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm flex items-center justify-between animate-fadeIn">
          <div className="flex items-center gap-2">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
            </svg>
            <span>{actionSuccess}</span>
          </div>
          <button onClick={() => setActionSuccess(null)} className="text-emerald-400/60 hover:text-emerald-400">
            ✕
          </button>
        </div>
      )}

      {actionError && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm flex items-center justify-between animate-fadeIn">
          <div className="flex items-center gap-2">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span>{actionError}</span>
          </div>
          <button onClick={() => setActionError(null)} className="text-rose-400/60 hover:text-rose-400">
            ✕
          </button>
        </div>
      )}

      {/* Header and Action Buttons */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-white/5">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <span>Sales & Transaction Management</span>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#34D399]/10 text-[#34D399] border border-[#34D399]/20">
              Live Database
            </span>
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Record point-of-sale transactions or import CSV files. Every entry directly powers your 7-day demand forecasts and automated inventory replenishment.
          </p>
        </div>

        <div className="flex items-center flex-wrap gap-2.5">
          {!isReadOnlyViewer && (
            <>
              <button
                onClick={openRecordModal}
                className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#10B981] to-[#059669] hover:from-[#059669] hover:to-[#047857] text-white text-xs font-semibold shadow-lg shadow-emerald-500/20 flex items-center gap-2 transition-all cursor-pointer"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
                </svg>
                <span>Record Sale</span>
              </button>

              <button
                onClick={() => {
                  setParsedRows([])
                  setCsvFileName('')
                  setImportSummary(null)
                  refreshCatalog()
                  setIsImportModalOpen(true)
                }}
                className="px-3.5 py-2 rounded-xl bg-[#101418] hover:bg-[#1E293B] text-slate-200 border border-[#222933] text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer"
              >
                <svg className="w-4 h-4 text-[#34D399]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                </svg>
                <span>Import CSV</span>
              </button>

              {sales.length === 0 && (
                <button
                  onClick={handleSeedBaselineSales}
                  disabled={isSeeding}
                  className="px-3.5 py-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer"
                  title="Generate 14 days of realistic sales data for demonstration"
                >
                  <svg className={`w-4 h-4 ${isSeeding ? 'animate-spin' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                  <span>{isSeeding ? 'Generating...' : 'Seed 14-Day Sales Demo'}</span>
                </button>
              )}
            </>
          )}

          <button
            onClick={handleExportCSV}
            disabled={sales.length === 0}
            className="px-3 py-2 rounded-xl bg-[#101418] hover:bg-[#1E293B] text-slate-300 border border-[#222933] text-xs font-medium flex items-center gap-1.5 transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-[#0B1120] border border-white/5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Total Units Sold</span>
            <span className="p-1.5 rounded-lg bg-[#10B981]/10 text-[#34D399]">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
              </svg>
            </span>
          </div>
          <div className="text-2xl font-bold text-white mt-2">
            {stats.totalUnits.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Across all channels</div>
        </div>

        <div className="p-4 rounded-2xl bg-[#0B1120] border border-white/5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Total Sales Revenue</span>
            <span className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-400">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </span>
          </div>
          <div className="text-2xl font-bold text-emerald-400 mt-2">
            {formatMoney(stats.totalRevenueINR)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Calculated from stored transactions</div>
        </div>

        <div className="p-4 rounded-2xl bg-[#0B1120] border border-white/5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Recorded Transactions</span>
            <span className="p-1.5 rounded-lg bg-cyan-500/10 text-cyan-400">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
              </svg>
            </span>
          </div>
          <div className="text-2xl font-bold text-white mt-2">
            {stats.totalTransactions.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Total sales receipts</div>
        </div>

        <div className="p-4 rounded-2xl bg-[#0B1120] border border-white/5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Top Performing SKU</span>
            <span className="p-1.5 rounded-lg bg-amber-500/10 text-amber-400">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
              </svg>
            </span>
          </div>
          <div className="text-sm font-semibold text-white mt-2 truncate" title={stats.topProduct}>
            {stats.topProduct}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">By sales unit volume</div>
        </div>
      </div>

      {/* Filters & Search Bar */}
      <div className="flex flex-col md:flex-row items-center gap-3 bg-[#0B1120] p-3 rounded-2xl border border-white/5">
        <div className="relative flex-1 w-full">
          <svg className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            type="text"
            placeholder="Search by product name, SKU, or receipt notes..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-[#101418] border border-[#222933] rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#34D399]/50"
          />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto">
          {/* Product Filter */}
          <select
            value={selectedProductId}
            onChange={(e) => setSelectedProductId(e.target.value)}
            className="bg-[#101418] border border-[#222933] rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-[#34D399]/50 cursor-pointer"
          >
            <option value="All">All Products ({products.length})</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.sku})
              </option>
            ))}
          </select>

          {/* Channel Filter */}
          <select
            value={selectedChannel}
            onChange={(e) => setSelectedChannel(e.target.value)}
            className="bg-[#101418] border border-[#222933] rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-[#34D399]/50 cursor-pointer"
          >
            <option value="All">All Channels</option>
            <option value="In-Store">In-Store</option>
            <option value="Online">Online</option>
            <option value="Wholesale">Wholesale</option>
            <option value="Other">Other</option>
          </select>

          {/* Date Filter */}
          <select
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value as any)}
            className="bg-[#101418] border border-[#222933] rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-[#34D399]/50 cursor-pointer"
          >
            <option value="all">All Dates</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="90d">Last 90 Days</option>
          </select>
        </div>
      </div>

      {/* Sales Transactions Table */}
      <div className="rounded-2xl bg-[#0B1120] border border-white/5 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#101418] text-slate-400 font-semibold border-b border-white/5 uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Product / SKU</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4 text-right">Qty</th>
                <th className="py-3 px-4 text-right">Unit Price</th>
                <th className="py-3 px-4 text-right">Total Revenue</th>
                <th className="py-3 px-4 text-center">Channel</th>
                <th className="py-3 px-4">Notes</th>
                {!isReadOnlyViewer && <th className="py-3 px-4 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-slate-300">
              {filteredSales.length === 0 ? (
                <tr>
                  <td colSpan={isReadOnlyViewer ? 8 : 9} className="py-12 text-center text-slate-500">
                    <div className="flex flex-col items-center gap-3">
                      <div className="w-12 h-12 rounded-full bg-slate-800/60 flex items-center justify-center text-slate-400">
                        <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                        </svg>
                      </div>
                      <div className="text-sm font-medium text-slate-300">No sales transactions found</div>
                      <p className="text-xs text-slate-500 max-w-sm">
                        {sales.length === 0
                          ? 'Get started by recording your first sale or importing historical sales via CSV.'
                          : 'No sales match your current search and filter criteria.'}
                      </p>
                      {sales.length === 0 && !isReadOnlyViewer && (
                        <div className="flex items-center gap-2 mt-2">
                          <button
                            onClick={openRecordModal}
                            className="px-3 py-1.5 rounded-lg bg-[#10B981] hover:bg-[#059669] text-white font-medium text-xs cursor-pointer"
                          >
                            Record First Sale
                          </button>
                          <button
                            onClick={handleSeedBaselineSales}
                            disabled={isSeeding}
                            className="px-3 py-1.5 rounded-lg bg-[#1E293B] hover:bg-[#334155] text-amber-400 border border-amber-500/30 font-medium text-xs cursor-pointer"
                          >
                            {isSeeding ? 'Generating...' : 'Seed 14-Day Sales Demo'}
                          </button>
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredSales.map((sale) => (
                  <tr key={sale.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="py-3 px-4 font-mono text-slate-400 whitespace-nowrap">
                      {sale.sale_date}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-white">{sale.product_name}</div>
                      <div className="text-[10px] text-slate-500 font-mono">{sale.product_sku}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-400 whitespace-nowrap">
                      {sale.product_category || '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-white">
                      {sale.quantity}
                    </td>
                    <td className="py-3 px-4 text-right text-slate-300 whitespace-nowrap">
                      {formatMoney(Number(sale.unit_price_inr), 2)}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-emerald-400 whitespace-nowrap">
                      {formatMoney(Number(sale.total_price_inr), 2)}
                    </td>
                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                          sale.channel === 'Online'
                            ? 'bg-sky-500/10 text-sky-400 border-sky-500/20'
                            : sale.channel === 'Wholesale'
                            ? 'bg-teal-500/10 text-teal-300 border-teal-500/20'
                            : sale.channel === 'In-Store'
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                            : 'bg-slate-500/10 text-slate-400 border-slate-500/20'
                        }`}
                      >
                        {sale.channel}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-400 max-w-[180px] truncate" title={sale.notes || ''}>
                      {sale.notes || '—'}
                    </td>
                    {!isReadOnlyViewer && (
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          onClick={() => handleDeleteSale(sale.id)}
                          disabled={deletingSaleId === sale.id}
                          className="text-slate-500 hover:text-rose-400 p-1 transition-colors cursor-pointer"
                          title="Delete transaction"
                        >
                          {deletingSaleId === sale.id ? (
                            <span className="w-3.5 h-3.5 border-2 border-rose-400 border-t-transparent rounded-full animate-spin inline-block" />
                          ) : (
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          )}
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="p-3 bg-[#101418] border-t border-white/5 text-[11px] text-slate-500 flex items-center justify-between">
          <span>Showing {filteredSales.length} of {sales.length} transactions</span>
          <span>Target storage: canonical INR (₹)</span>
        </div>
      </div>

      {/* RECORD SALE MODAL */}
      {isRecordModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fadeIn">
          <div className="bg-[#0B1120] border border-[#222933] rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="p-5 border-b border-white/5 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-white">Record Point-of-Sale Transaction</h3>
                <p className="text-xs text-slate-400 mt-0.5">Captures customer unit demand for live inventory forecasting</p>
              </div>
              <button
                onClick={() => setIsRecordModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/5 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleRecordSaleSubmit} className="p-5 space-y-4 text-xs">
              {/* Product Selector */}
              <div>
                <label className="block text-slate-300 font-medium mb-1.5">
                  Select Product <span className="text-rose-400">*</span>
                </label>
                <select
                  value={formProductId}
                  onChange={handleProductSelectChange}
                  className="w-full bg-[#101418] border border-[#222933] rounded-xl px-3 py-2 text-white text-xs focus:outline-none focus:border-[#34D399]/50 cursor-pointer"
                  required
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku}) — Stock: {p.currentStock} units
                    </option>
                  ))}
                </select>
                {selectedProduct && (
                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                    <span>Current Inventory: <strong className="text-slate-300">{selectedProduct.currentStock} units</strong></span>
                    <span>Catalog Price: <strong className="text-slate-300">{formatMoney(selectedProduct.basePriceINR)}</strong></span>
                  </div>
                )}
              </div>

              {/* Date & Quantity */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1.5">
                    Sale Date <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="date"
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    max={new Date().toISOString().split('T')[0]}
                    className="w-full bg-[#101418] border border-[#222933] rounded-xl px-3 py-2 text-white text-xs focus:outline-none focus:border-[#34D399]/50"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1.5">
                    Quantity (Units) <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={formQuantity}
                    onChange={(e) => setFormQuantity(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="w-full bg-[#101418] border border-[#222933] rounded-xl px-3 py-2 text-white text-xs focus:outline-none focus:border-[#34D399]/50 font-semibold"
                    required
                  />
                </div>
              </div>

              {/* Unit Price & Channel */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1.5">
                    Unit Price ({CURRENCY_SYMBOLS[currency]})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formUnitPrice}
                    onChange={(e) => setFormUnitPrice(e.target.value)}
                    placeholder={effectiveFormUnitPrice}
                    className="w-full bg-[#101418] border border-[#222933] rounded-xl px-3 py-2 text-white text-xs focus:outline-none focus:border-[#34D399]/50 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1.5">Sales Channel</label>
                  <select
                    value={formChannel}
                    onChange={(e) => setFormChannel(e.target.value as any)}
                    className="w-full bg-[#101418] border border-[#222933] rounded-xl px-3 py-2 text-white text-xs focus:outline-none focus:border-[#34D399]/50 cursor-pointer"
                  >
                    <option value="In-Store">In-Store</option>
                    <option value="Online">Online</option>
                    <option value="Wholesale">Wholesale</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-slate-300 font-medium mb-1.5">Receipt / Transaction Notes (Optional)</label>
                <input
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="e.g., Register #1 POS order or invoice number"
                  className="w-full bg-[#101418] border border-[#222933] rounded-xl px-3 py-2 text-white text-xs focus:outline-none focus:border-[#34D399]/50"
                />
              </div>

              {/* Deduct Stock Checkbox */}
              <div className="p-3 rounded-xl bg-[#10B981]/10 border border-[#10B981]/20 flex items-start gap-2.5">
                <input
                  type="checkbox"
                  id="deductStockToggle"
                  checked={formDeductStock}
                  onChange={(e) => setFormDeductStock(e.target.checked)}
                  className="mt-0.5 rounded border-[#10B981] text-[#10B981] focus:ring-0 cursor-pointer"
                />
                <label htmlFor="deductStockToggle" className="text-[11px] text-emerald-200 cursor-pointer">
                  <strong>Automatically deduct from current inventory</strong>
                  <br />
                  Decreases available stock in the catalog by {formQuantity} {formQuantity === 1 ? 'unit' : 'units'}.
                </label>
              </div>

              {/* Total Calculation Preview */}
              <div className="p-3 rounded-xl bg-[#101418] border border-white/5 flex items-center justify-between text-xs">
                <span className="text-slate-400">Total Transaction Amount:</span>
                <span className="text-base font-bold text-emerald-400">
                  {CURRENCY_SYMBOLS[currency]}
                  {(
                    formQuantity * (parseFloat(effectiveFormUnitPrice) || 0)
                  ).toLocaleString(currency === 'INR' ? 'en-IN' : 'en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </span>
              </div>

              {/* Submit Buttons */}
              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsRecordModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-[#101418] hover:bg-[#1E293B] text-slate-300 border border-[#222933] text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingRecord}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#10B981] to-[#059669] hover:from-[#059669] hover:to-[#047857] text-white text-xs font-semibold shadow-lg shadow-emerald-500/20 flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isSubmittingRecord && (
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  )}
                  <span>{isSubmittingRecord ? 'Saving...' : 'Record Transaction'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CSV IMPORT MODAL */}
      {isImportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fadeIn">
          <div className="bg-[#0B1120] border border-[#222933] rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="p-5 border-b border-white/5 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-white">Import Historical Sales from CSV</h3>
                <p className="text-xs text-slate-400 mt-0.5">Bulk upload transactions to immediately calibrate your 7-day forecast</p>
              </div>
              <button
                onClick={() => setIsImportModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/5 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
              {/* Instructions & Template Download */}
              <div className="p-3.5 rounded-xl bg-[#101418] border border-white/5 flex items-center justify-between gap-3">
                <div>
                  <span className="text-slate-300 font-semibold block">Expected CSV Columns (Flexible):</span>
                  <code className="text-[11px] text-[#34D399] font-mono mt-0.5 block">
                    sku (or product_code/name), date, quantity, price, channel, notes
                  </code>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    type="button"
                    onClick={refreshCatalog}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-[#34D399] border border-emerald-500/20 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                    title="Reload catalog products from database"
                  >
                    <span>↻ Sync Catalog ({catalog.length})</span>
                  </button>
                  <button
                    onClick={handleDownloadTemplate}
                    className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 border border-[#222933] text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                    <span>Template</span>
                  </button>
                </div>
              </div>

              {/* File Upload Zone */}
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-[#222933] hover:border-[#34D399]/50 rounded-2xl p-6 text-center cursor-pointer transition-colors bg-white/[0.01] hover:bg-white/[0.02]"
              >
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileChange}
                  accept=".csv,text/csv"
                  className="hidden"
                />
                <div className="w-10 h-10 rounded-full bg-emerald-500/10 text-[#34D399] flex items-center justify-center mx-auto mb-2">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                  </svg>
                </div>
                <div className="text-white font-medium text-xs">
                  {csvFileName ? (
                    <span className="text-[#34D399] font-mono">{csvFileName}</span>
                  ) : (
                    'Click to select or drag and drop your CSV sales file'
                  )}
                </div>
                <p className="text-[11px] text-slate-500 mt-1">UTF-8 encoded comma, semicolon, or tab delimited (.csv)</p>
              </div>

              {/* Column Mapping Section */}
              {csvHeaders.length > 0 && (
                <div className="p-3.5 rounded-xl bg-[#101418] border border-[#222933] space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-white">Column Mapping</span>
                      {(columnMapping.skuOrName === -1 || columnMapping.quantity === -1) ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-rose-500/10 text-rose-300 border border-rose-500/20">
                          Action Required: Map required columns
                        </span>
                      ) : uncertainColumns.length > 0 ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-500/10 text-amber-300 border border-amber-500/20">
                          Confirmation Required: Loose matches ({uncertainColumns.join(', ')})
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                          Auto-detected ({Object.values(columnMapping).filter((v) => v !== -1).length} mapped)
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowColumnMapping((prev) => !prev)}
                      className="text-[11px] font-medium text-[#34D399] hover:underline cursor-pointer"
                    >
                      {showColumnMapping ? 'Hide Column Mapping' : 'Customize Mapping ⚙'}
                    </button>
                  </div>

                  {showColumnMapping && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 pt-2.5 border-t border-[#222933]">
                      {SALES_COLUMNS.map((col) => {
                        const currentIdx = columnMapping[col.key] ?? -1;
                        const isUncertain = uncertainColumns.includes(col.key);
                        return (
                          <div key={col.key} className="space-y-1">
                            <label className="block text-[11px] font-semibold text-slate-300">
                              {col.label} {col.required && <span className="text-rose-400">*</span>}
                              {isUncertain && (
                                <span className="ml-1 text-[10px] text-amber-400 font-normal">
                                  (Loose match — please confirm)
                                </span>
                              )}
                            </label>
                            <select
                              value={currentIdx}
                              onChange={(e) => handleMappingChange(col.key, parseInt(e.target.value, 10))}
                              className={`w-full bg-[#0B1120] border rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#34D399]/50 cursor-pointer ${
                                isUncertain ? 'border-amber-500/50' : 'border-[#222933]'
                              }`}
                            >
                              <option value={-1}>-- {col.required ? 'Select Column (Required)' : 'Ignore / Unmapped'} --</option>
                              {csvHeaders.map((headerName, idx) => (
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

              {/* Date Format Confirmation Card */}
              {csvHeaders.length > 0 && columnMapping.date !== -1 && (
                <div
                  className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                    isDateAmbiguous ? 'bg-amber-500/10 border-amber-500/30' : 'bg-[#101418] border-[#222933]'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <span className="text-base leading-none mt-0.5">{isDateAmbiguous ? '⚠️' : '📅'}</span>
                    <div>
                      <span className="font-semibold text-white block">
                        {isDateAmbiguous
                          ? 'Ambiguous Date Format Detected (e.g. 03/04/2026)'
                          : 'Date Format Configuration'}
                      </span>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {isDateAmbiguous
                          ? 'Dates with both day and month <= 12 can be either April 3 or March 4. Confirm format:'
                          : 'Ensure transaction dates are correctly mapped to your calendar convention.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => handleDateOrderChange('DMY')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                        dateOrder === 'DMY'
                          ? 'bg-[#10B981] text-white shadow-sm'
                          : 'bg-white/5 text-slate-400 hover:text-white border border-[#222933]'
                      }`}
                    >
                      DD/MM/YYYY (Day first)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDateOrderChange('MDY')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                        dateOrder === 'MDY'
                          ? 'bg-[#10B981] text-white shadow-sm'
                          : 'bg-white/5 text-slate-400 hover:text-white border border-[#222933]'
                      }`}
                    >
                      MM/DD/YYYY (Month first)
                    </button>
                  </div>
                </div>
              )}

              {/* Deduct Stock Option */}
              {parsedRows.length > 0 && (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    id="csvDeductStockToggle"
                    checked={csvDeductStock}
                    onChange={(e) => setCsvDeductStock(e.target.checked)}
                    className="mt-0.5 rounded border-emerald-500/40 text-emerald-500 focus:ring-0 cursor-pointer"
                  />
                  <label htmlFor="csvDeductStockToggle" className="text-[11px] text-emerald-200 cursor-pointer">
                    <strong>Deduct imported quantities from current catalog inventory</strong>
                    <br />
                    Check this if the uploaded sales have not yet been subtracted from your on-hand stock.
                  </label>
                </div>
              )}

              {/* Parsed Preview Table & Diagnostic Breakdown */}
              {parsedRows.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">Parsed File Preview:</span>
                    <div className="flex items-center gap-3">
                      {parsedRows.some((r) => !r.isValid) && (
                        <button
                          type="button"
                          onClick={handleDownloadErrorReport}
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
                          {previewMetrics.validCount} Valid
                        </strong>{' '}
                        /{' '}
                        <strong className="text-rose-400">
                          {previewMetrics.invalidCount} Errors
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* Diagnostic Breakdown Chips */}
                  <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
                    <span className="px-2 py-0.5 rounded bg-white/5 text-slate-300 font-medium">
                      Total: <strong className="text-white">{previewMetrics.total}</strong>
                    </span>
                    <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 font-medium border border-emerald-500/20">
                      ✓ Valid: <strong>{previewMetrics.validCount}</strong>
                    </span>
                    {previewMetrics.invalidCount > 0 && (
                      <span className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-300 font-medium border border-rose-500/20">
                        ✕ Invalid: <strong>{previewMetrics.invalidCount}</strong>
                      </span>
                    )}
                    {previewMetrics.missingFields > 0 && (
                      <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 font-medium">
                        Missing Fields: {previewMetrics.missingFields}
                      </span>
                    )}
                    {previewMetrics.notInCatalog > 0 && (
                      <span className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-300 font-medium">
                        Unregistered SKUs: {previewMetrics.notInCatalog}
                      </span>
                    )}
                    {previewMetrics.invalidDates > 0 && (
                      <span className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-300 font-medium">
                        Invalid Dates: {previewMetrics.invalidDates}
                      </span>
                    )}
                    {previewMetrics.invalidQtys > 0 && (
                      <span className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-300 font-medium">
                        Invalid Qty: {previewMetrics.invalidQtys}
                      </span>
                    )}
                    {previewMetrics.invalidPrices > 0 && (
                      <span className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-300 font-medium">
                        Invalid Prices: {previewMetrics.invalidPrices}
                      </span>
                    )}
                    {previewMetrics.inFileDataDuplicates > 0 && (
                      <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 font-medium">
                        ℹ️ Exact Duplicates in File: {previewMetrics.inFileDataDuplicates}
                      </span>
                    )}
                  </div>

                  <div className="max-h-48 overflow-y-auto border border-white/5 rounded-xl bg-[#101418]">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-[#1E293B] text-slate-400 sticky top-0 uppercase text-[9px] font-semibold">
                        <tr>
                          <th className="py-2 px-3">Status</th>
                          <th className="py-2 px-3">Identifier</th>
                          <th className="py-2 px-3">Date</th>
                          <th className="py-2 px-3 text-right">Qty</th>
                          <th className="py-2 px-3 text-right">Unit Price</th>
                          <th className="py-2 px-3">Channel</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5 text-slate-300">
                        {parsedRows.slice(0, 50).map((row, idx) => (
                          <tr key={idx} className={row.isValid ? '' : 'bg-rose-500/5'}>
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
                            <td className="py-1.5 px-3 font-mono">
                              {row.skuOrName}
                              {row.matchedProductName && (
                                <span className="block text-[10px] text-slate-400 font-sans">
                                  {row.matchedProductName}
                                </span>
                              )}
                            </td>
                            <td className="py-1.5 px-3 font-mono">{row.saleDate}</td>
                            <td className="py-1.5 px-3 text-right font-semibold">{row.quantity}</td>
                            <td className="py-1.5 px-3 text-right">{row.unitPriceINR ?? '—'}</td>
                            <td className="py-1.5 px-3">{row.channel || 'In-Store'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {parsedRows.length > 50 && (
                    <div className="text-[10px] text-slate-500 text-center">
                      Showing first 50 of {parsedRows.length} rows...
                    </div>
                  )}
                </div>
              )}

              {/* Import Summary Result */}
              {importSummary && (
                <div
                  className={`p-4 rounded-xl border ${
                    importSummary.imported > 0 && importSummary.failed === 0
                      ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
                      : importSummary.imported > 0
                      ? 'bg-amber-500/10 border-amber-500/20 text-amber-300'
                      : 'bg-rose-500/10 border-rose-500/20 text-rose-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="font-semibold text-xs">
                      {importSummary.imported > 0 && importSummary.failed === 0 ? (
                        <span>✓ Full Success: All {importSummary.imported} transactions imported into ledger!</span>
                      ) : importSummary.imported > 0 ? (
                        <span>
                          ⚠ Partial Import: {importSummary.imported} saved, {importSummary.failed} skipped
                          {importSummary.skippedDuplicates ? ` (${importSummary.skippedDuplicates} duplicates prevented)` : ''}.
                        </span>
                      ) : (
                        <span>
                          ✕ Import Failed: 0 saved, {importSummary.failed} skipped
                          {importSummary.skippedDuplicates ? ` (${importSummary.skippedDuplicates} duplicates prevented)` : ''}.
                        </span>
                      )}
                    </div>
                    {importSummary.failed > 0 && (
                      <button
                        type="button"
                        onClick={handleDownloadErrorReport}
                        className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/30 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                        </svg>
                        <span>Download Error Report</span>
                      </button>
                    )}
                  </div>
                  {importSummary.errors.length > 0 && (
                    <ul className="list-disc list-inside text-[11px] mt-2 space-y-0.5 opacity-90">
                      {importSummary.errors.slice(0, 5).map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                      {importSummary.errors.length > 5 && (
                        <li>...and {importSummary.errors.length - 5} more issues.</li>
                      )}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <div className="p-5 border-t border-white/5 flex items-center justify-between bg-[#101418]/50">
              <button
                type="button"
                onClick={() => setIsImportModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-[#101418] hover:bg-[#1E293B] text-slate-300 border border-[#222933] text-xs font-medium cursor-pointer"
              >
                Close
              </button>

              <button
                type="button"
                onClick={handleExecuteImport}
                disabled={isImporting || parsedRows.filter((r) => r.isValid).length === 0}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#34D399] to-[#059669] hover:from-[#059669] hover:to-[#14B8A6] text-[#0C0E12] text-xs font-bold shadow-lg shadow-teal-500/20 flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isImporting && (
                  <span className="w-3.5 h-3.5 border-2 border-[#0C0E12] border-t-transparent rounded-full animate-spin" />
                )}
                <span>
                  {isImporting
                    ? 'Importing...'
                    : `Confirm & Import ${parsedRows.filter((r) => r.isValid).length} Rows`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
