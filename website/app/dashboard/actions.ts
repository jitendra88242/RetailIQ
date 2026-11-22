'use server'

import { createClient } from '../../utils/supabase/server'
import { revalidatePath } from 'next/cache'
import { requireBusinessRole, MemberRole } from '../../lib/auth'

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

    const velocity_14d = Math.round(payload.reorder_level * 1.2)
    const safety_stock = Math.round(payload.reorder_level * 0.4)

    // 2. Insert into products
    const { data: newProd, error: prodErr } = await supabase
      .from('products')
      .insert({
        business_id: businessId,
        sku: payload.sku.trim().toUpperCase(),
        name: payload.name.trim(),
        category: payload.category,
        base_price_inr: payload.base_price_inr,
        current_stock: payload.current_stock,
        reorder_level: payload.reorder_level,
        lead_time_days: payload.lead_time_days || 7,
        velocity_14d: velocity_14d,
        safety_stock: safety_stock,
        description: payload.description?.trim() || null,
        supplier_name: payload.supplier_name?.trim() || null,
      })
      .select('id')
      .single()

    if (prodErr || !newProd) {
      return { success: false, error: prodErr?.message || 'Failed to create product.' }
    }

    // 3. Insert cost into product_costs
    const { error: costErr } = await supabase.from('product_costs').insert({
      business_id: businessId,
      product_id: newProd.id,
      cost_inr: payload.cost_inr,
    })

    if (costErr) {
      // Attempt cleanup if cost insertion fails
      await supabase.from('products').delete().eq('id', newProd.id)
      return { success: false, error: costErr.message }
    }

    revalidatePath('/dashboard')
    return { success: true, productId: newProd.id }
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

    const velocity_14d = Math.round(payload.reorder_level * 1.2)
    const safety_stock = Math.round(payload.reorder_level * 0.4)

    // Update product attributes
    const { error: prodErr } = await supabase
      .from('products')
      .update({
        sku: payload.sku.trim().toUpperCase(),
        name: payload.name.trim(),
        category: payload.category,
        base_price_inr: payload.base_price_inr,
        current_stock: payload.current_stock,
        reorder_level: payload.reorder_level,
        lead_time_days: payload.lead_time_days || 7,
        velocity_14d: velocity_14d,
        safety_stock: safety_stock,
        description: payload.description?.trim() || null,
        supplier_name: payload.supplier_name?.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', productId)
      .eq('business_id', businessId)

    if (prodErr) {
      return { success: false, error: prodErr.message }
    }

    // Update cost if provided
    if (typeof payload.cost_inr === 'number') {
      const { error: costErr } = await supabase
        .from('product_costs')
        .upsert({
          product_id: productId,
          business_id: businessId,
          cost_inr: payload.cost_inr,
          updated_at: new Date().toISOString(),
        })

      if (costErr) {
        return { success: false, error: costErr.message }
      }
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

    const { error } = await supabase
      .from('business_members')
      .update({ preferred_currency: currency, updated_at: new Date().toISOString() })
      .eq('business_id', businessId)
      .eq('user_id', user.id)

    if (error) {
      return { success: false, error: error.message }
    }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}
