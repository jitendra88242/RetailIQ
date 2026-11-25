'use server'

import { createClient } from '../../utils/supabase/server'
import { revalidatePath } from 'next/cache'
import { requireBusinessRole, MemberRole } from '../../lib/auth'
import { generateProductForecastPlans } from '../../lib/product-forecaster'
import { validateCSVRowInput } from '../../lib/security'

export interface DbProduct {
  id: string
  business_id: string
  sku: string
  name: string
  category: string
  base_price_inr: number
  current_stock: number
  reorder_level: number
  lead_time_days: number
  velocity_14d: number
  safety_stock: number
  description?: string | null
  supplier_name?: string | null
  cost_inr?: number | null
  unit_margin_inr?: number | null
  margin_pct?: number | null
  created_at: string
  updated_at: string
}

export interface BusinessKPIs {
  total_products: number
  total_stock_units: number
  total_inventory_cost_inr: number
  total_inventory_revenue_potential_inr: number
  total_potential_margin_inr: number
  active_members_count: number
  currency: string
  generated_at: string
}

/**
 * Fetch products from secure database view (business_products_view).
 * For Viewers, cost_inr, unit_margin_inr, and margin_pct are automatically NULL.
 */
export async function getBusinessProducts(businessId: string): Promise<{
  success: boolean
  products: DbProduct[]
  error?: string
}> {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from('business_products_view')
      .select('*')
      .eq('business_id', businessId)
      .order('name', { ascending: true })

    if (error) {
      return { success: false, products: [], error: error.message }
    }

    return { success: true, products: (data as DbProduct[]) || [] }
  } catch (err: any) {
    return { success: false, products: [], error: err.message }
  }
}

/**
 * Fetch business KPIs via privileged SECURITY DEFINER RPC get_business_kpis.
 * Fails with 42501 for Viewers due to strict financial privacy enforcement.
 */
export async function getBusinessKPIs(businessId: string): Promise<{
  success: boolean
  kpis: BusinessKPIs | null
  isFinancialRedacted: boolean
  error?: string
}> {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc('get_business_kpis', {
      p_business_id: businessId,
    })

    if (error) {
      // Postgres 42501: Viewer lacks permission to view financial KPIs
      if (
        error.code === '42501' ||
        error.message.includes('permission') ||
        error.message.includes('access denied') ||
        error.message.includes('viewers cannot access')
      ) {
        return {
          success: false,
          kpis: null,
          isFinancialRedacted: true,
          error: 'Financial metrics are restricted for Viewer accounts.',
        }
      }
      return { success: false, kpis: null, isFinancialRedacted: false, error: error.message }
    }

    return {
      success: true,
      kpis: data as BusinessKPIs,
      isFinancialRedacted: false,
    }
  } catch (err: any) {
    return { success: false, kpis: null, isFinancialRedacted: false, error: err.message }
  }
}

/**
 * Create a new product and its associated cost.
 * Enforces Owner, Admin, or Staff role both in Server Action and Database RLS.
 */
export async function createProductAction(
  businessId: string,
  payload: {
    sku: string
    name: string
    category: string
    base_price_inr: number
    cost_inr: number
    current_stock: number
    reorder_level: number
    lead_time_days?: number
    description?: string
    supplier_name?: string
  }
): Promise<{ success: boolean; productId?: string; error?: string }> {
  try {
    // 1. Verify caller role on server before executing
    await requireBusinessRole(businessId, ['owner', 'admin', 'staff'])
    const supabase = await createClient()

    // 2. Insert product and cost atomically in a single PostgreSQL transaction
    const { data: rpcRes, error: rpcErr } = await supabase.rpc('create_product_with_cost', {
      p_business_id: businessId,
      p_sku: payload.sku,
      p_name: payload.name,
      p_category: payload.category,
      p_base_price_inr: payload.base_price_inr,
      p_cost_inr: payload.cost_inr,
      p_current_stock: payload.current_stock,
      p_reorder_level: payload.reorder_level,
      p_lead_time_days: payload.lead_time_days || 7,
      p_description: payload.description?.trim() || null,
      p_supplier_name: payload.supplier_name?.trim() || null,
    })

    if (rpcErr || !rpcRes?.success) {
      return { success: false, error: rpcErr?.message || 'Failed to create product.' }
    }

    revalidatePath('/dashboard')
    return { success: true, productId: rpcRes.product_id }
  } catch (err: any) {
    return { success: false, error: err.message || 'Product creation failed.' }
  }
}

/**
 * Update an existing product and cost.
 * Enforces Owner, Admin, or Staff role.
 */
export async function updateProductAction(
  businessId: string,
  productId: string,
  payload: {
    sku: string
    name: string
    category: string
    base_price_inr: number
    cost_inr?: number
    current_stock: number
    reorder_level: number
    lead_time_days?: number
    description?: string
    supplier_name?: string
  }
): Promise<{ success: boolean; error?: string }> {
  try {
    await requireBusinessRole(businessId, ['owner', 'admin', 'staff'])
    const supabase = await createClient()

    // Update product and cost atomically in a single PostgreSQL transaction
    const { data: rpcRes, error: rpcErr } = await supabase.rpc('update_product_with_cost', {
      p_business_id: businessId,
      p_product_id: productId,
      p_sku: payload.sku,
      p_name: payload.name,
      p_category: payload.category,
      p_base_price_inr: payload.base_price_inr,
      p_cost_inr: typeof payload.cost_inr === 'number' ? payload.cost_inr : null,
      p_current_stock: payload.current_stock,
      p_reorder_level: payload.reorder_level,
      p_lead_time_days: payload.lead_time_days || 7,
      p_description: payload.description?.trim() || null,
      p_supplier_name: payload.supplier_name?.trim() || null,
    })

    if (rpcErr || !rpcRes?.success) {
      return { success: false, error: rpcErr?.message || 'Product update failed.' }
    }

    revalidatePath('/dashboard')
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Product update failed.' }
  }
}

/**
 * Delete a product.
 * Enforces Owner, Admin, or Staff role.
 * product_costs automatically cascades via PostgreSQL foreign key ON DELETE CASCADE.
 */
export async function deleteProductAction(
  businessId: string,
  productId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await requireBusinessRole(businessId, ['owner', 'admin', 'staff'])
    const supabase = await createClient()

    const { error } = await supabase
      .from('products')
      .delete()
      .eq('id', productId)
      .eq('business_id', businessId)

    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath('/dashboard')
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Product deletion failed.' }
  }
}

/**
 * Bulk import products from CSV with server-side validation and atomic creation.
 * Enforces max 5,000 rows and Owner/Admin/Staff role.
 */
export async function importProductsCSVAction(
  businessId: string,
  rows: Array<{
    sku: string
    name: string
    category?: string
    base_price_inr: number
    cost_inr: number
    current_stock: number
    reorder_level: number
    lead_time_days?: number
    description?: string
    supplier_name?: string
  }>
): Promise<{
  success: boolean
  importedCount: number
  failedCount: number
  errors: string[]
}> {
  try {
    const MAX_SERVER_CSV_ROWS = 5000
    if (!Array.isArray(rows) || rows.length === 0) {
      return {
        success: false,
        importedCount: 0,
        failedCount: 0,
        errors: ['No data rows found in the uploaded CSV file.'],
      }
    }

    if (rows.length > MAX_SERVER_CSV_ROWS) {
      return {
        success: false,
        importedCount: 0,
        failedCount: rows.length,
        errors: [
          `Uploaded CSV contains ${rows.length} rows, which exceeds the server limit of ${MAX_SERVER_CSV_ROWS} rows.`,
        ],
      }
    }

    await requireBusinessRole(businessId, ['owner', 'admin', 'staff'])
    const supabase = await createClient()

    let importedCount = 0
    let failedCount = 0
    const errors: string[] = []

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]
      const rowNum = i + 1

      if (!r.sku || !r.sku.trim()) {
        failedCount++
        errors.push(`Row ${rowNum}: Missing product SKU.`)
        continue
      }

      if (!r.name || !r.name.trim()) {
        failedCount++
        errors.push(`Row ${rowNum}: Missing product name.`)
        continue
      }

      const price = Number(r.base_price_inr)
      if (isNaN(price) || price < 0) {
        failedCount++
        errors.push(`Row ${rowNum}: Invalid selling price for SKU "${r.sku}".`)
        continue
      }

      const cost = Number(r.cost_inr)
      if (isNaN(cost) || cost < 0) {
        failedCount++
        errors.push(`Row ${rowNum}: Invalid cost price for SKU "${r.sku}".`)
        continue
      }

      const stock = Math.round(Number(r.current_stock) || 0)
      const reorder = Math.round(Number(r.reorder_level) || 0)
      const leadTime = Math.max(1, Math.round(Number(r.lead_time_days) || 7))

      const { data: rpcRes, error: rpcErr } = await supabase.rpc('create_product_with_cost', {
        p_business_id: businessId,
        p_sku: r.sku.trim().toUpperCase(),
        p_name: r.name.trim(),
        p_category: r.category?.trim() || 'General',
        p_base_price_inr: Math.round(price * 100) / 100,
        p_cost_inr: Math.round(cost * 100) / 100,
        p_current_stock: Math.max(0, stock),
        p_reorder_level: Math.max(0, reorder),
        p_lead_time_days: leadTime,
        p_description: r.description?.trim() || null,
        p_supplier_name: r.supplier_name?.trim() || null,
      })

      if (rpcErr || !rpcRes?.success) {
        failedCount++
        errors.push(`Row ${rowNum} (${r.sku}): ${rpcErr?.message || 'Failed to create product.'}`)
      } else {
        importedCount++
      }
    }

    revalidatePath('/dashboard')
    return {
      success: importedCount > 0,
      importedCount,
      failedCount,
      errors: errors.slice(0, 20),
    }
  } catch (err: any) {
    return {
      success: false,
      importedCount: 0,
      failedCount: rows.length,
      errors: [err.message || 'Product catalog import failed.'],
    }
  }
}

/**
 * Update member's preferred currency in business_members table.
 */
export async function updatePreferredCurrencyAction(
  businessId: string,
  currency: 'INR' | 'USD'
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return { success: false, error: 'Unauthenticated.' }
    }

    if (currency !== 'INR' && currency !== 'USD') {
      return { success: false, error: 'Invalid currency: must be INR or USD.' }
    }

    // Call secure SECURITY DEFINER RPC with auth.uid() validation
    const { data: rpcRes, error: rpcErr } = await supabase.rpc('update_preferred_currency', {
      p_business_id: businessId,
      p_currency: currency,
    })

    if (rpcErr) {
      return { success: false, error: rpcErr.message }
    }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

// -----------------------------------------------------------------------------
// SALES MANAGEMENT & REORDER TRANSACTIONS
// -----------------------------------------------------------------------------

export interface DbSale {
  id: string
  business_id: string
  product_id: string
  product_name: string
  product_sku: string
  product_category: string
  sale_date: string
  quantity: number
  unit_price_inr: number
  total_price_inr: number
  channel: 'In-Store' | 'Online' | 'Wholesale' | 'Other'
  notes?: string | null
  created_by?: string | null
  created_at: string
}

/**
 * Fetch sales transactions from secure view business_sales_view.
 */
export async function getBusinessSales(
  businessId: string,
  options?: {
    productId?: string
    startDate?: string
    endDate?: string
    limit?: number
  }
): Promise<{
  success: boolean
  sales: DbSale[]
  error?: string
}> {
  try {
    // Sales contain financial fields; Viewers must not access this endpoint.
    await requireBusinessRole(businessId, ['owner', 'admin', 'staff'])
    const supabase = await createClient()
    let query = supabase
      .from('business_sales_view')
      .select('*')
      .eq('business_id', businessId)
      .order('sale_date', { ascending: false })
      .order('created_at', { ascending: false })

    if (options?.productId) {
      query = query.eq('product_id', options.productId)
    }
    if (options?.startDate) {
      query = query.gte('sale_date', options.startDate)
    }
    if (options?.endDate) {
      query = query.lte('sale_date', options.endDate)
    }
    if (options?.limit) {
      query = query.limit(options.limit)
    }

    const { data, error } = await query

    if (error) {
      return { success: false, sales: [], error: error.message }
    }

    return { success: true, sales: (data as DbSale[]) || [] }
  } catch (err: any) {
    return { success: false, sales: [], error: err.message }
  }
}

/**
 * Record a manual sales entry.
 * Enforces Owner, Admin, or Staff role.
 * Optionally deducts the sold quantity from current product stock.
 */
export async function recordSaleAction(
  businessId: string,
  payload: {
    productId: string
    saleDate: string
    quantity: number
    unitPriceINR?: number
    channel?: 'In-Store' | 'Online' | 'Wholesale' | 'Other'
    notes?: string
    deductStock?: boolean
  }
): Promise<{ success: boolean; saleId?: string; error?: string }> {
  try {
    const { user } = await requireBusinessRole(businessId, ['owner', 'admin', 'staff'])
    const supabase = await createClient()

    if (!payload.productId || !payload.productId.trim()) {
      return { success: false, error: 'Product selection is required.' }
    }

    const quantity = parseInt(String(payload.quantity), 10)
    if (isNaN(quantity) || quantity <= 0) {
      return { success: false, error: 'Sale quantity must be a positive integer.' }
    }

    const saleDate = payload.saleDate?.trim() || new Date().toISOString().split('T')[0]

    // Verify product exists and belongs to this business
    const { data: product, error: prodErr } = await supabase
      .from('products')
      .select('id, base_price_inr, current_stock')
      .eq('id', payload.productId)
      .eq('business_id', businessId)
      .single()

    if (prodErr || !product) {
      return { success: false, error: 'Selected product was not found in this business.' }
    }

    const unitPrice =
      typeof payload.unitPriceINR === 'number' && !isNaN(payload.unitPriceINR) && payload.unitPriceINR >= 0
        ? payload.unitPriceINR
        : Number(product.base_price_inr) || 0

    const channel = payload.channel || 'In-Store'

    // Record sale and optionally deduct stock in a single atomic PostgreSQL transaction
    const { data: rpcRes, error: rpcErr } = await supabase.rpc('record_sale_transaction', {
      p_business_id: businessId,
      p_product_id: payload.productId,
      p_sale_date: saleDate,
      p_quantity: quantity,
      p_unit_price: unitPrice,
      p_channel: channel,
      p_notes: payload.notes?.trim() || null,
      p_deduct_stock: payload.deductStock ?? true,
    })

    if (rpcErr || !rpcRes?.success) {
      return { success: false, error: rpcErr?.message || 'Failed to record sale.' }
    }

    revalidatePath('/dashboard')
    return { success: true, saleId: rpcRes.sale_id }
  } catch (err: any) {
    return { success: false, error: err.message || 'Recording sale failed.' }
  }
}

/**
 * Import sales from parsed CSV rows.
 * Matches each row against business products by SKU or Name.
 * Reports detailed counts and validation errors.
 */
export async function importSalesCSVAction(
  businessId: string,
  rows: Array<{
    skuOrName: string
    saleDate: string
    quantity: number
    unitPriceINR?: number
    channel?: string
    notes?: string
  }>,
  deductStock: boolean = false,
  idempotencyKey?: string
): Promise<{
  success: boolean
  importedCount: number
  failedCount: number
  errors: string[]
}> {
  try {
    const MAX_SERVER_CSV_ROWS = 5000
    if (!Array.isArray(rows) || rows.length === 0) {
      return {
        success: false,
        importedCount: 0,
        failedCount: 0,
        errors: ['No data rows found in the uploaded CSV file.'],
      }
    }

    if (rows.length > MAX_SERVER_CSV_ROWS) {
      return {
        success: false,
        importedCount: 0,
        failedCount: rows.length,
        errors: [`Uploaded CSV contains ${rows.length} rows, which exceeds the server limit of ${MAX_SERVER_CSV_ROWS} rows.`],
      }
    }

    const { user } = await requireBusinessRole(businessId, ['owner', 'admin', 'staff'])
    const supabase = await createClient()

    // Fetch existing products for lookup
    const { data: products, error: pErr } = await supabase
      .from('products')
      .select('id, sku, name, base_price_inr, current_stock')
      .eq('business_id', businessId)

    if (pErr || !products || products.length === 0) {
      return {
        success: false,
        importedCount: 0,
        failedCount: rows.length,
        errors: ['No products registered in this business yet. Please add products before importing sales.'],
      }
    }

    const skuMap = new Map<string, any>()
    const nameMap = new Map<string, any>()
    for (const p of products) {
      skuMap.set(p.sku.toUpperCase().trim(), p)
      nameMap.set(p.name.toLowerCase().trim(), p)
    }

    const validInserts: any[] = []
    const errors: string[] = []
    const stockDeductions = new Map<string, number>()

    rows.forEach((row, index) => {
      const rowNum = index + 1
      const identifier = String(row.skuOrName || '').trim()
      if (!identifier) {
        errors.push(`Row ${rowNum}: Missing product SKU or Name.`)
        return
      }

      const matchedProd =
        skuMap.get(identifier.toUpperCase()) || nameMap.get(identifier.toLowerCase())
      if (!matchedProd) {
        errors.push(`Row ${rowNum}: '${identifier}' does not match any registered product SKU or Name.`)
        return
      }

      // Strict validation of quantity, date, and price
      const valRes = validateCSVRowInput(row, rowNum)
      if (!valRes.valid) {
        errors.push(valRes.error!)
        return
      }

      const qty = valRes.quantity!
      const dateStr = valRes.saleDate!
      const unitPrice =
        typeof valRes.unitPriceINR === 'number'
          ? valRes.unitPriceINR
          : Number(matchedProd.base_price_inr) || 0

      const validChannels = ['In-Store', 'Online', 'Wholesale', 'Other']
      const channel = validChannels.includes(row.channel || '') ? row.channel : 'In-Store'

      validInserts.push({
        business_id: businessId,
        product_id: matchedProd.id,
        sale_date: dateStr,
        quantity: qty,
        unit_price_inr: unitPrice,
        channel: channel,
        notes: row.notes?.trim() || null,
        created_by: user.id,
      })

      if (deductStock) {
        const curDeduct = stockDeductions.get(matchedProd.id) || 0
        stockDeductions.set(matchedProd.id, curDeduct + qty)
      }
    })

    if (validInserts.length === 0) {
      return { success: false, importedCount: 0, failedCount: rows.length, errors }
    }

    // Execute atomic batch import and stock deduction inside a single PostgreSQL transaction with idempotency
    const { data: importRes, error: importErr } = await supabase.rpc('import_sales_batch', {
      p_business_id: businessId,
      p_sales: validInserts,
      p_deduct_stock: deductStock,
      p_idempotency_key: idempotencyKey || null,
    })

    if (importErr) {
      return {
        success: false,
        importedCount: 0,
        failedCount: rows.length,
        errors: [...errors, `Atomic batch import error: ${importErr.message}`],
      }
    }

    revalidatePath('/dashboard')
    return {
      success: true,
      importedCount: validInserts.length,
      failedCount: rows.length - validInserts.length,
      errors,
    }
  } catch (err: any) {
    return {
      success: false,
      importedCount: 0,
      failedCount: rows.length,
      errors: [err.message || 'Import failed.'],
    }
  }
}

/**
 * Delete a sales record.
 * Enforces Owner or Admin role.
 */
export async function deleteSaleAction(
  businessId: string,
  saleId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await requireBusinessRole(businessId, ['owner', 'admin'])
    const supabase = await createClient()

    const { error } = await supabase
      .from('sales')
      .delete()
      .eq('id', saleId)
      .eq('business_id', businessId)

    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath('/dashboard')
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Sale deletion failed.' }
  }
}

/**
 * Seed realistic baseline sales transactions for the business's registered products.
 * Generates 14 days of realistic daily sales history for quick testing and demonstration.
 */
export async function seedDemoSalesAction(
  businessId: string
): Promise<{ success: boolean; seededCount?: number; error?: string }> {
  try {
    const { user } = await requireBusinessRole(businessId, ['owner', 'admin', 'staff'])
    const supabase = await createClient()

    const { data: products } = await supabase
      .from('products')
      .select('id, sku, name, base_price_inr, reorder_level')
      .eq('business_id', businessId)

    if (!products || products.length === 0) {
      return { success: false, error: 'No products registered in this business yet. Please add products first.' }
    }

    const today = new Date()
    const salesToInsert: any[] = []

    for (const prod of products) {
      const baseDaily = Math.max(2, Math.round((Number(prod.reorder_level) || 20) / 7))
      const price = Number(prod.base_price_inr) || 100

      for (let dayOffset = 14; dayOffset >= 1; dayOffset--) {
        const d = new Date(today)
        d.setDate(today.getDate() - dayOffset)
        const dateStr = d.toISOString().split('T')[0]
        const dow = d.getDay()
        const dowFactor = dow === 0 || dow === 6 || dow === 5 ? 1.35 : 1.0
        const variation = 0.85 + ((dayOffset * 3 + prod.name.length) % 4) * 0.1
        const qty = Math.max(1, Math.round(baseDaily * dowFactor * variation))
        const channels = ['In-Store', 'In-Store', 'Online', 'In-Store', 'Wholesale']
        const channel = channels[(dayOffset + prod.name.length) % channels.length]

        salesToInsert.push({
          business_id: businessId,
          product_id: prod.id,
          sale_date: dateStr,
          quantity: qty,
          unit_price_inr: price,
          channel: channel,
          notes: 'Baseline seed transaction',
          created_by: user.id,
        })
      }
    }

    const { error: insErr } = await supabase.from('sales').insert(salesToInsert)
    if (insErr) {
      return { success: false, error: insErr.message }
    }

    revalidatePath('/dashboard')
    return { success: true, seededCount: salesToInsert.length }
  } catch (err: any) {
    return { success: false, error: err.message || 'Seeding sales failed.' }
  }
}

// -----------------------------------------------------------------------------
// PURCHASE ORDER MANAGEMENT
// -----------------------------------------------------------------------------

export type PurchaseOrderStatus = 'Draft' | 'Confirmed' | 'Cancelled'

export interface DbPurchaseOrderItem {
  id: string
  purchase_order_id: string
  business_id: string
  product_id: string
  sku: string
  product_name: string
  current_stock_snapshot: number
  reorder_point_snapshot: number
  suggested_quantity: number
  unit_cost_inr: number
  extended_cost_inr: number
  created_at: string
}

export interface DbPurchaseOrder {
  id: string
  business_id: string
  po_number: string
  status: PurchaseOrderStatus
  total_units: number
  subtotal_inr: number
  currency: string
  notes?: string | null
  created_by?: string | null
  created_at: string
  updated_at: string
  confirmed_at?: string | null
  cancelled_at?: string | null
  items?: DbPurchaseOrderItem[]
  item_count?: number
}

export interface CreatePurchaseOrderItemInput {
  productId: string
  quantity: number
  reorderPoint?: number
}

/**
 * Creates a new purchase order draft with verified server-side prices and quantities.
 * Enforces Owner or Admin role.
 */
export async function createPurchaseOrderAction(
  businessId: string,
  payload: {
    items: CreatePurchaseOrderItemInput[]
    notes?: string
  }
): Promise<{
  success: boolean
  purchaseOrder?: DbPurchaseOrder
  items?: DbPurchaseOrderItem[]
  error?: string
}> {
  try {
    const { user } = await requireBusinessRole(businessId, ['owner', 'admin'])
    const supabase = await createClient()

    if (!Array.isArray(payload.items) || payload.items.length === 0) {
      return { success: false, error: 'At least one product item is required to create a purchase order.' }
    }

    // Validate quantities
    for (const it of payload.items) {
      const q = parseInt(String(it.quantity), 10)
      if (isNaN(q) || q <= 0) {
        return { success: false, error: 'All purchase order item quantities must be positive integers.' }
      }
    }

    const productIds = payload.items.map((it) => it.productId)

    // Fetch verified products for this business
    const { data: dbProducts, error: prodErr } = await supabase
      .from('products')
      .select('id, sku, name, category, current_stock, reorder_level, base_price_inr, lead_time_days, safety_stock, velocity_14d')
      .eq('business_id', businessId)
      .in('id', productIds)

    if (prodErr || !dbProducts || dbProducts.length === 0) {
      return { success: false, error: 'Selected products not found in this business workspace.' }
    }

    // Fetch verified costs
    const { data: dbCosts } = await supabase
      .from('product_costs')
      .select('product_id, cost_inr')
      .eq('business_id', businessId)
      .in('product_id', productIds)

    const costMap = new Map<string, number>()
    if (dbCosts) {
      dbCosts.forEach((c) => {
        if (c.cost_inr !== null && c.cost_inr !== undefined) {
          costMap.set(c.product_id, Number(c.cost_inr))
        }
      })
    }

    const prodMap = new Map<string, any>()
    dbProducts.forEach((p) => prodMap.set(p.id, p))

    // Server-side forecast calculation as secondary verification / fallback
    const serverRopMap = new Map<string, number>()
    try {
      const { data: salesData } = await supabase
        .from('sales')
        .select('id, product_id, sale_date, quantity, unit_price_inr')
        .eq('business_id', businessId)
        .order('sale_date', { ascending: true })

      if (salesData && dbProducts && dbProducts.length > 0) {
        const prodDataList = dbProducts.map((p) => ({
          id: p.id,
          sku: p.sku,
          name: p.name,
          category: p.category || 'General',
          base_price_inr: Number(p.base_price_inr) || 0,
          cost_inr: costMap.get(p.id) ?? null,
          current_stock: Number(p.current_stock) || 0,
          reorder_level: Number(p.reorder_level) || 0,
          lead_time_days: Number(p.lead_time_days) || 7,
          velocity_14d: Number(p.velocity_14d) || 0,
          safety_stock: Number(p.safety_stock) || 0,
        }))
        const plans = generateProductForecastPlans(prodDataList, salesData as any[])
        for (const plan of plans) {
          serverRopMap.set(plan.productId, plan.reorderPoint)
        }
      }
    } catch {
      // Graceful fallback if sales query encounters issues
    }

    // Verify all requested products exist
    for (const it of payload.items) {
      if (!prodMap.has(it.productId)) {
        return { success: false, error: `Product ID '${it.productId}' is not registered in this business.` }
      }
    }

    // Recalculate line items and totals on the server (never trust client math)
    let totalUnits = 0
    let subtotalINR = 0
    const verifiedItems: Array<{
      product_id: string
      sku: string
      product_name: string
      current_stock_snapshot: number
      reorder_point_snapshot: number
      suggested_quantity: number
      unit_cost_inr: number
    }> = []

    for (const it of payload.items) {
      const p = prodMap.get(it.productId)
      const qty = parseInt(String(it.quantity), 10)
      const unitCost = costMap.has(p.id)
        ? costMap.get(p.id)!
        : Math.round(Number(p.base_price_inr || 0) * 0.5 * 100) / 100

      totalUnits += qty
      subtotalINR += qty * unitCost

      // Determine ROP snapshot:
      // 1. Client-supplied forecast engine reorderPoint (if valid non-negative number)
      // 2. Server-calculated forecast engine reorderPoint
      // 3. Fallback to product catalog reorder_level
      let ropSnapshot = 0
      if (typeof it.reorderPoint === 'number' && !isNaN(it.reorderPoint) && it.reorderPoint >= 0) {
        ropSnapshot = Math.round(it.reorderPoint)
      } else if (serverRopMap.has(p.id)) {
        ropSnapshot = serverRopMap.get(p.id)!
      } else {
        ropSnapshot = Number(p.reorder_level) || 0
      }

      verifiedItems.push({
        product_id: p.id,
        sku: p.sku,
        product_name: p.name,
        current_stock_snapshot: Number(p.current_stock) || 0,
        reorder_point_snapshot: ropSnapshot,
        suggested_quantity: qty,
        unit_cost_inr: unitCost,
      })
    }

    // Generate unique PO Number: PO-YYYYMMDD-XXXX
    const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '')
    const { count: poCount } = await supabase
      .from('purchase_orders')
      .select('id', { count: 'exact', head: true })
      .eq('business_id', businessId)

    let seqNum = (poCount || 0) + 1
    let poNumber = `PO-${todayStr}-${String(seqNum).padStart(4, '0')}`
    let tries = 0
    while (tries < 10) {
      const { data: existing } = await supabase
        .from('purchase_orders')
        .select('id')
        .eq('business_id', businessId)
        .eq('po_number', poNumber)
        .maybeSingle()
      if (!existing) break
      seqNum++
      poNumber = `PO-${todayStr}-${String(seqNum).padStart(4, '0')}`
      tries++
    }

    // Insert Purchase Order and line items atomically via PostgreSQL transaction
    const itemsPayload = verifiedItems.map((vi) => ({
      product_id: vi.product_id,
      suggested_quantity: vi.suggested_quantity,
      unit_cost_inr: vi.unit_cost_inr,
    }))

    const { data: rpcRes, error: rpcErr } = await supabase.rpc('create_purchase_order_atomic', {
      p_business_id: businessId,
      p_po_number: poNumber,
      p_notes: payload.notes?.trim() || null,
      p_items: itemsPayload,
    })

    if (rpcErr || !rpcRes?.success) {
      return { success: false, error: rpcErr?.message || 'Failed to create purchase order atomically.' }
    }

    const poId = rpcRes.purchase_order_id

    const { data: createdPO } = await supabase
      .from('purchase_orders')
      .select('*')
      .eq('id', poId)
      .single()

    const { data: createdItems } = await supabase
      .from('purchase_order_items')
      .select('*')
      .eq('purchase_order_id', poId)

    revalidatePath('/dashboard')
    return {
      success: true,
      purchaseOrder: (createdPO || {
        id: poId,
        business_id: businessId,
        po_number: rpcRes.po_number,
        status: 'Draft',
        total_units: rpcRes.total_units,
        subtotal_inr: rpcRes.subtotal_inr,
        currency: 'INR',
        notes: payload.notes?.trim() || null,
        created_by: user.id,
        created_at: new Date().toISOString(),
      }) as DbPurchaseOrder,
      items: (createdItems as DbPurchaseOrderItem[]) || [],
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Purchase order draft creation failed.' }
  }
}

/**
 * Confirms a draft purchase order.
 * Enforces Owner or Admin role.
 * Validates that PO is currently in Draft status.
 * CRITICAL: Confirming a PO MUST NOT modify product stock.
 */
export async function confirmPurchaseOrderAction(
  businessId: string,
  poId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await requireBusinessRole(businessId, ['owner', 'admin'])
    const supabase = await createClient()

    // Atomic status transition conditional on Draft status via secure PostgreSQL RPC
    const { data: rpcRes, error: rpcErr } = await supabase.rpc('confirm_purchase_order', {
      p_business_id: businessId,
      p_po_id: poId,
    })

    if (rpcErr || !rpcRes?.success) {
      return { success: false, error: rpcErr?.message || 'Confirming purchase order failed.' }
    }

    revalidatePath('/dashboard')
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Confirming purchase order failed.' }
  }
}

/**
 * Cancels an eligible purchase order.
 * Enforces Owner or Admin role.
 * Preserves historical records (does not delete).
 * Does not modify stock.
 */
export async function cancelPurchaseOrderAction(
  businessId: string,
  poId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await requireBusinessRole(businessId, ['owner', 'admin'])
    const supabase = await createClient()

    // Atomic status transition conditional on NOT Cancelled via secure PostgreSQL RPC
    const { data: rpcRes, error: rpcErr } = await supabase.rpc('cancel_purchase_order', {
      p_business_id: businessId,
      p_po_id: poId,
    })

    if (rpcErr || !rpcRes?.success) {
      return { success: false, error: rpcErr?.message || 'Cancelling purchase order failed.' }
    }

    revalidatePath('/dashboard')
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Cancelling purchase order failed.' }
  }
}

/**
 * Fetch all purchase orders for the business.
 */
export async function getBusinessPurchaseOrders(businessId: string): Promise<{
  success: boolean
  purchaseOrders: DbPurchaseOrder[]
  error?: string
}> {
  try {
    // Purchase orders contain financial totals; restrict reads to non-Viewer roles.
    await requireBusinessRole(businessId, ['owner', 'admin', 'staff'])
    const supabase = await createClient()
    const { data, error } = await supabase
      .from('purchase_orders')
      .select(`
        *,
        purchase_order_items (id)
      `)
      .eq('business_id', businessId)
      .order('created_at', { ascending: false })

    if (error) {
      return { success: false, purchaseOrders: [], error: error.message }
    }

    const pos: DbPurchaseOrder[] = (data || []).map((row: any) => ({
      ...row,
      item_count: row.purchase_order_items?.length || 0,
      subtotal_inr: Number(row.subtotal_inr) || 0,
    }))

    return { success: true, purchaseOrders: pos }
  } catch (err: any) {
    return { success: false, purchaseOrders: [], error: err.message }
  }
}

/**
 * Fetch full purchase order details including line items.
 */
export async function getPurchaseOrderDetails(
  businessId: string,
  poId: string
): Promise<{
  success: boolean
  purchaseOrder?: DbPurchaseOrder
  error?: string
}> {
  try {
    // PO line items expose unit costs and extended costs; block Viewer access.
    await requireBusinessRole(businessId, ['owner', 'admin', 'staff'])
    const supabase = await createClient()
    const { data: po, error: poErr } = await supabase
      .from('purchase_orders')
      .select('*')
      .eq('id', poId)
      .eq('business_id', businessId)
      .single()

    if (poErr || !po) {
      return { success: false, error: poErr?.message || 'Purchase order not found.' }
    }

    const { data: items, error: itemsErr } = await supabase
      .from('purchase_order_items')
      .select('*')
      .eq('purchase_order_id', poId)
      .eq('business_id', businessId)
      .order('product_name', { ascending: true })

    if (itemsErr) {
      return { success: false, error: itemsErr.message }
    }

    return {
      success: true,
      purchaseOrder: {
        ...po,
        subtotal_inr: Number(po.subtotal_inr) || 0,
        items: (items as DbPurchaseOrderItem[]) || [],
      },
    }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}


