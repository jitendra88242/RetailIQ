'use client'

import React, { useState, useMemo } from 'react'
import { ProductForecastPlan, ForecastSummaryTotals } from '@/lib/product-forecaster'
import { ActiveCurrency, CURRENCY_SYMBOLS, formatMoneyFromINR } from '@/lib/currency'
import {
  DbPurchaseOrder,
  DbPurchaseOrderItem,
  createPurchaseOrderAction,
  confirmPurchaseOrderAction,
  cancelPurchaseOrderAction,
  getPurchaseOrderDetails,
} from '../actions'
import { MemberRole } from '@/lib/auth'

interface ProductForecastViewProps {
  plans: ProductForecastPlan[]
  summaryTotals: ForecastSummaryTotals
  currency: ActiveCurrency
  formatMoney: (valINR: number, decimals?: number) => string
  businessId: string
  businessName: string
  role: MemberRole
  purchaseOrders: DbPurchaseOrder[]
  onPurchaseOrdersChange: (pos: DbPurchaseOrder[]) => void
  onNavigateToSales: () => void
}

export default function ProductForecastView({
  plans,
  summaryTotals,
  currency,
  formatMoney,
  businessId,
  businessName,
  role,
  purchaseOrders,
  onPurchaseOrdersChange,
  onNavigateToSales,
}: ProductForecastViewProps) {
  // Top Subview Tab: 'forecast' (Replenishment & Forecast) or 'history' (Purchase Order History)
  const [activeSubView, setActiveSubView] = useState<'forecast' | 'history'>('forecast')

  // Forecast Filters & Search
  const [searchQuery, setSearchQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState<string>('All')
  const [selectedProductDetail, setSelectedProductDetail] = useState<ProductForecastPlan | null>(null)

  // PO History Filters & Search
  const [poSearchQuery, setPoSearchQuery] = useState('')
  const [poStatusFilter, setPoStatusFilter] = useState<string>('All')

  // PO Modal State
  const [isPOModalOpen, setIsPOModalOpen] = useState(false)
  const [activePO, setActivePO] = useState<DbPurchaseOrder | null>(null)
  const [activePOItems, setActivePOItems] = useState<DbPurchaseOrderItem[]>([])
  const [isLoadingPODetails, setIsLoadingPODetails] = useState(false)

  // Draft Creation Form State
  const [selectedPOProductIds, setSelectedPOProductIds] = useState<Set<string>>(new Set())
  const [customQuantities, setCustomQuantities] = useState<Record<string, number>>({})
  const [poNotes, setPoNotes] = useState<string>('')
  const [isSavingDraft, setIsSavingDraft] = useState(false)
  const [isConfirmingPO, setIsConfirmingPO] = useState(false)
  const [isCancellingPO, setIsCancellingPO] = useState(false)
  const [poActionFeedback, setPoActionFeedback] = useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)

  const isOperator = role === 'owner' || role === 'admin'

  // Categories list
  const categories = useMemo(() => {
    const cats = new Set<string>()
    plans.forEach((p) => cats.add(p.category))
    return ['All', ...Array.from(cats)]
  }, [plans])

  // Filtered forecast plans
  const filteredPlans = useMemo(() => {
    return plans.filter((p) => {
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false
      if (statusFilter !== 'All' && p.stockStatus !== statusFilter) return false
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase()
        const matchName = p.name.toLowerCase().includes(q)
        const matchSku = p.sku.toLowerCase().includes(q)
        if (!matchName && !matchSku) return false
      }
      return true
    })
  }, [plans, categoryFilter, statusFilter, searchQuery])

  // Filtered Purchase Orders
  const filteredPOs = useMemo(() => {
    return purchaseOrders.filter((po) => {
      if (poStatusFilter !== 'All' && po.status !== poStatusFilter) return false
      if (poSearchQuery.trim()) {
        const q = poSearchQuery.toLowerCase()
        const matchNumber = po.po_number.toLowerCase().includes(q)
        const matchNotes = po.notes?.toLowerCase().includes(q)
        if (!matchNumber && !matchNotes) return false
      }
      return true
    })
  }, [purchaseOrders, poStatusFilter, poSearchQuery])

  // PO History Statistics
  const poStats = useMemo(() => {
    let confirmedCount = 0
    let draftCount = 0
    let cancelledCount = 0
    let totalSpendINR = 0

    purchaseOrders.forEach((po) => {
      if (po.status === 'Confirmed') {
        confirmedCount++
        totalSpendINR += Number(po.subtotal_inr) || 0
      } else if (po.status === 'Draft') {
        draftCount++
      } else if (po.status === 'Cancelled') {
        cancelledCount++
      }
    })

    return {
      totalCount: purchaseOrders.length,
      confirmedCount,
      draftCount,
      cancelledCount,
      totalSpendINR,
    }
  }, [purchaseOrders])

  // Open Draft Modal from recommendations
  const handleOpenNewDraftModal = () => {
    setPoActionFeedback(null)
    setActivePO(null)
    setActivePOItems([])
    setPoNotes('')

    const reorderIds = new Set<string>()
    const initialQtys: Record<string, number> = {}

    plans.forEach((p) => {
      if (p.stockStatus === 'Out of Stock' || p.stockStatus === 'Reorder Now' || p.stockStatus === 'Low Stock') {
        if (p.suggestedOrderQty > 0) {
          reorderIds.add(p.productId)
          initialQtys[p.productId] = p.suggestedOrderQty
        }
      }
    })

    // If no urgent items, preselect the top 3 items with recommended qty or 10
    if (reorderIds.size === 0 && plans.length > 0) {
      plans.slice(0, 3).forEach((p) => {
        reorderIds.add(p.productId)
        initialQtys[p.productId] = p.suggestedOrderQty > 0 ? p.suggestedOrderQty : 10
      })
    }

    setSelectedPOProductIds(reorderIds)
    setCustomQuantities(initialQtys)
    setIsPOModalOpen(true)
  }

  // Toggle item selection in draft
  const togglePOProduct = (prodId: string) => {
    setSelectedPOProductIds((prev) => {
      const next = new Set(prev)
      if (next.has(prodId)) {
        next.delete(prodId)
      } else {
        next.add(prodId)
        if (!customQuantities[prodId]) {
          const plan = plans.find((p) => p.productId === prodId)
          setCustomQuantities((q) => ({
            ...q,
            [prodId]: plan?.suggestedOrderQty && plan.suggestedOrderQty > 0 ? plan.suggestedOrderQty : 10,
          }))
        }
      }
      return next
    })
  }

  // Update item quantity in draft
  const handleQuantityChange = (prodId: string, val: number) => {
    setCustomQuantities((prev) => ({
      ...prev,
      [prodId]: Math.max(1, isNaN(val) ? 1 : val),
    }))
  }

  // Draft items computed for preview
  const draftSelectedPlans = useMemo(() => {
    return plans.filter((p) => selectedPOProductIds.has(p.productId))
  }, [plans, selectedPOProductIds])

  const draftTotals = useMemo(() => {
    let units = 0
    let costINR = 0
    draftSelectedPlans.forEach((p) => {
      const q = customQuantities[p.productId] || p.suggestedOrderQty || 1
      units += q
      costINR += q * p.unitCostINR
    })
    return { units, costINR }
  }, [draftSelectedPlans, customQuantities])

  // Save PO as Draft in Supabase
  const handleSaveDraft = async () => {
    if (draftSelectedPlans.length === 0) {
      setPoActionFeedback({ type: 'error', message: 'Please select at least one product item.' })
      return
    }

    setIsSavingDraft(true)
    setPoActionFeedback(null)

    try {
      const itemsPayload = draftSelectedPlans.map((p) => ({
        productId: p.productId,
        quantity: customQuantities[p.productId] || p.suggestedOrderQty || 1,
        reorderPoint: p.reorderPoint,
      }))

      const res = await createPurchaseOrderAction(businessId, {
        items: itemsPayload,
        notes: poNotes,
      })

      if (!res.success || !res.purchaseOrder) {
        setPoActionFeedback({ type: 'error', message: res.error || 'Failed to save purchase order draft.' })
      } else {
        setActivePO(res.purchaseOrder)
        setActivePOItems(res.items || [])
        onPurchaseOrdersChange([res.purchaseOrder, ...purchaseOrders])
        setPoActionFeedback({
          type: 'success',
          message: `Purchase Order ${res.purchaseOrder.po_number} successfully saved as Draft in Supabase.`,
        })
      }
    } catch (err: any) {
      setPoActionFeedback({ type: 'error', message: err.message || 'An unexpected error occurred.' })
    } finally {
      setIsSavingDraft(false)
    }
  }

  // Inspect existing PO from history
  const handleInspectPO = async (po: DbPurchaseOrder) => {
    setPoActionFeedback(null)
    setActivePO(po)
    setActivePOItems(po.items || [])
    setIsPOModalOpen(true)

    // Fetch line items if not loaded
    if (!po.items || po.items.length === 0) {
      setIsLoadingPODetails(true)
      try {
        const details = await getPurchaseOrderDetails(businessId, po.id)
        if (details.success && details.purchaseOrder) {
          setActivePO(details.purchaseOrder)
          setActivePOItems(details.purchaseOrder.items || [])
        }
      } catch (e) {
        console.error('Failed to load PO details:', e)
      } finally {
        setIsLoadingPODetails(false)
      }
    }
  }

  // Confirm Purchase Order (Strictly preserves inventory integrity)
  const handleConfirmPO = async (poId: string) => {
    if (!confirm('Are you sure you want to confirm this Purchase Order? Confirming commits the order internally without modifying current inventory stock.')) {
      return
    }

    setIsConfirmingPO(true)
    setPoActionFeedback(null)

    try {
      const res = await confirmPurchaseOrderAction(businessId, poId)
      if (!res.success) {
        setPoActionFeedback({ type: 'error', message: res.error || 'Failed to confirm purchase order.' })
      } else {
        const nowIso = new Date().toISOString()
        const updatedPOs = purchaseOrders.map((p) =>
          p.id === poId ? { ...p, status: 'Confirmed' as const, confirmed_at: nowIso } : p
        )
        onPurchaseOrdersChange(updatedPOs)

        if (activePO && activePO.id === poId) {
          setActivePO({ ...activePO, status: 'Confirmed', confirmed_at: nowIso })
        }

        setPoActionFeedback({
          type: 'success',
          message: 'Purchase Order Confirmed. Product inventory remains unchanged until goods are received.',
        })
      }
    } catch (err: any) {
      setPoActionFeedback({ type: 'error', message: err.message || 'Confirmation failed.' })
    } finally {
      setIsConfirmingPO(false)
    }
  }

  // Cancel Purchase Order
  const handleCancelPO = async (poId: string) => {
    if (!confirm('Are you sure you want to cancel this Purchase Order? Historical record will be preserved with Cancelled status.')) {
      return
    }

    setIsCancellingPO(true)
    setPoActionFeedback(null)

    try {
      const res = await cancelPurchaseOrderAction(businessId, poId)
      if (!res.success) {
        setPoActionFeedback({ type: 'error', message: res.error || 'Failed to cancel purchase order.' })
      } else {
        const nowIso = new Date().toISOString()
        const updatedPOs = purchaseOrders.map((p) =>
          p.id === poId ? { ...p, status: 'Cancelled' as const, cancelled_at: nowIso } : p
        )
        onPurchaseOrdersChange(updatedPOs)

        if (activePO && activePO.id === poId) {
          setActivePO({ ...activePO, status: 'Cancelled', cancelled_at: nowIso })
        }

        setPoActionFeedback({
          type: 'success',
          message: 'Purchase Order Cancelled. Record preserved.',
        })
      }
    } catch (err: any) {
      setPoActionFeedback({ type: 'error', message: err.message || 'Cancellation failed.' })
    } finally {
      setIsCancellingPO(false)
    }
  }

  // Clean Single-Page Print Layout Trigger
  const handlePrintPO = () => {
    window.print()
  }

  return (
    <div className="space-y-6">
      {/* View Switcher Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-3 rounded-2xl bg-[#0B1120] border border-white/5">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveSubView('forecast')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeSubView === 'forecast'
                ? 'bg-gradient-to-r from-[#6366F1] to-[#4F46E5] text-white shadow-md shadow-indigo-500/20'
                : 'text-slate-400 hover:text-white bg-[#101418]'
            }`}
          >
            Product Replenishment & 7D Forecast
          </button>
          <button
            onClick={() => setActiveSubView('history')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeSubView === 'history'
                ? 'bg-gradient-to-r from-[#6366F1] to-[#4F46E5] text-white shadow-md shadow-indigo-500/20'
                : 'text-slate-400 hover:text-white bg-[#101418]'
            }`}
          >
            <span>Purchase Order History</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white/10 text-white">
              {purchaseOrders.length}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {activeSubView === 'forecast' && role !== 'viewer' && (
            <button
              onClick={handleOpenNewDraftModal}
              disabled={summaryTotals.totalProducts === 0}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#34D399] to-[#059669] hover:from-[#059669] hover:to-[#14B8A6] text-[#0C0E12] text-xs font-bold shadow-lg shadow-teal-500/20 flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
              </svg>
              <span>Draft Purchase Order</span>
            </button>
          )}

          <button
            onClick={onNavigateToSales}
            className="px-3.5 py-2 rounded-xl bg-[#101418] hover:bg-[#1E293B] text-slate-200 border border-[#222933] text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <span>Record Sales</span>
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* SUBVIEW 1: PRODUCT REPLENISHMENT & 7D FORECAST TABLE          */}
      {/* ------------------------------------------------------------- */}
      {activeSubView === 'forecast' && (
        <div className="space-y-6">
          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-[#0B1120] border border-white/5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-400">
                <span>7-Day Predicted Demand</span>
                <span className="p-1.5 rounded-lg bg-indigo-500/10 text-indigo-400">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                  </svg>
                </span>
              </div>
              <div className="text-2xl font-bold text-white mt-2">
                {summaryTotals.totalPredictedUnits7d.toLocaleString()} units
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Expected revenue:{' '}
                <span className="text-emerald-400 font-semibold">
                  {formatMoney(summaryTotals.totalPredictedRevenue7dINR)}
                </span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-[#0B1120] border border-white/5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-400">
                <span>Products Needing Reorder</span>
                <span className="p-1.5 rounded-lg bg-rose-500/10 text-rose-400">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                </span>
              </div>
              <div className="text-2xl font-bold text-rose-400 mt-2">
                {summaryTotals.productsNeedingReorder}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {summaryTotals.outOfStockProducts} completely out of stock
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-[#0B1120] border border-white/5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-400">
                <span>Suggested Reorder Units</span>
                <span className="p-1.5 rounded-lg bg-amber-500/10 text-amber-400">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>
                </span>
              </div>
              <div className="text-2xl font-bold text-white mt-2">
                {summaryTotals.totalSuggestedReorderUnits.toLocaleString()} units
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Calculated to prevent stockouts</div>
            </div>

            <div className="p-4 rounded-2xl bg-[#0B1120] border border-white/5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-400">
                <span>Estimated Reorder Budget</span>
                <span className="p-1.5 rounded-lg bg-teal-500/10 text-teal-400">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>
                </span>
              </div>
              <div className="text-2xl font-bold text-teal-400 mt-2">
                {role === 'viewer' ? (
                  <span className="text-sm font-semibold text-slate-500 italic">🔒 Restricted (Viewer)</span>
                ) : (
                  formatMoney(summaryTotals.totalEstimatedReorderCostINR)
                )}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {role === 'viewer' ? 'Wholesale spend hidden' : 'At wholesale cost prices'}
              </div>
            </div>
          </div>

          {/* Filters Bar */}
          <div className="flex flex-col md:flex-row items-center gap-3 bg-[#0B1120] p-3 rounded-2xl border border-white/5">
            <div className="relative flex-1 w-full">
              <svg className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="text"
                placeholder="Search by product name or SKU..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 bg-[#101418] border border-[#222933] rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#34D399]/50"
              />
            </div>

            <div className="flex items-center gap-2 w-full md:w-auto">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="bg-[#101418] border border-[#222933] rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-[#34D399]/50 cursor-pointer"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-[#101418] border border-[#222933] rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-[#34D399]/50 cursor-pointer"
              >
                <option value="All">All Statuses</option>
                <option value="Out of Stock">🔴 Out of Stock</option>
                <option value="Reorder Now">🔴 Reorder Now</option>
                <option value="Low Stock">🟡 Low Stock</option>
                <option value="Sufficient Stock">🟢 Sufficient Stock</option>
                <option value="Insufficient Data">⚪ Insufficient Data</option>
              </select>
            </div>
          </div>

          {/* Main Forecast & Replenishment Table */}
          <div className="rounded-2xl bg-[#0B1120] border border-white/5 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#101418] text-slate-400 font-semibold border-b border-white/5 uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-3 px-4">Product / SKU</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4 text-right">Current Stock</th>
                    <th className="py-3 px-4 text-right">Lead Time (L)</th>
                    <th className="py-3 px-4 text-right">Reorder Point (ROP)</th>
                    <th className="py-3 px-4 text-right">7D Forecast</th>
                    <th className="py-3 px-4 text-center">7D Daily Projection</th>
                    <th className="py-3 px-4 text-right">Suggested Order</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-slate-300">
                  {filteredPlans.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-slate-500">
                        No products match the selected criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredPlans.map((plan) => {
                      const maxDayUnit = Math.max(1, ...plan.dailyForecast.map((d) => d.predictedUnits))
                      return (
                        <tr
                          key={plan.productId}
                          className="hover:bg-white/[0.02] transition-colors cursor-pointer"
                          onClick={() => setSelectedProductDetail(plan)}
                        >
                          <td className="py-3 px-4">
                            <div className="font-medium text-white">{plan.name}</div>
                            <div className="flex items-center gap-1.5 text-[10px] text-slate-500 font-mono mt-0.5">
                              <span>{plan.sku}</span>
                              <span>•</span>
                              <span className="font-sans">{plan.category}</span>
                            </div>
                          </td>

                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                                plan.stockStatus === 'Out of Stock'
                                  ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                                  : plan.stockStatus === 'Reorder Now'
                                  ? 'bg-rose-500/10 text-rose-300 border-rose-500/20'
                                  : plan.stockStatus === 'Low Stock'
                                  ? 'bg-amber-500/10 text-amber-300 border-amber-500/20'
                                  : plan.stockStatus === 'Sufficient Stock'
                                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                                  : 'bg-slate-500/10 text-slate-400 border-slate-500/20'
                              }`}
                            >
                              {plan.stockStatus}
                            </span>
                          </td>

                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <span className={`font-semibold ${plan.currentStock <= 0 ? 'text-rose-400' : 'text-white'}`}>
                              {plan.currentStock.toLocaleString()}
                            </span>
                            <div className="text-[10px] text-slate-500">
                              {plan.stockCoverDays < 900 ? `${plan.stockCoverDays}d cover` : '∞ cover'}
                            </div>
                          </td>

                          <td className="py-3 px-4 text-right whitespace-nowrap text-slate-300">
                            {plan.leadTimeDays} days
                          </td>

                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <span className="font-semibold text-indigo-300">{plan.reorderPoint}</span>
                            <div className="text-[10px] text-slate-500">
                              LTD: {plan.leadTimeDemand} | SS: {plan.safetyStock}
                            </div>
                          </td>

                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <span className="font-bold text-[#34D399]">{plan.predictedDemand7d} units</span>
                            <div className="text-[10px] text-slate-400">{formatMoney(plan.predictedRevenue7d)}</div>
                          </td>

                          <td className="py-3 px-4 text-center">
                            <div className="flex items-end justify-center gap-1 h-7">
                              {plan.dailyForecast.map((d, idx) => {
                                const barHeightPct = Math.max(10, Math.round((d.predictedUnits / maxDayUnit) * 100))
                                return (
                                  <div
                                    key={idx}
                                    className="w-2.5 bg-indigo-500/30 hover:bg-[#34D399] rounded-t transition-all group relative"
                                    style={{ height: `${barHeightPct}%` }}
                                  >
                                    <div className="hidden group-hover:block absolute bottom-8 left-1/2 -translate-x-1/2 px-2 py-1 bg-black/90 text-[10px] text-white rounded whitespace-nowrap z-20 pointer-events-none shadow-lg">
                                      {d.dayOfWeek} ({d.date.slice(5)}): {d.predictedUnits} units
                                    </div>
                                  </div>
                                )
                              })}
                            </div>
                            <div className="text-[9px] text-slate-500 mt-1 font-mono">
                              {plan.dailyForecast[0]?.dayOfWeek} → {plan.dailyForecast[6]?.dayOfWeek}
                            </div>
                          </td>

                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {plan.suggestedOrderQty > 0 ? (
                              <div className="font-bold text-amber-400">
                                +{plan.suggestedOrderQty} units
                                <div className="text-[10px] text-slate-500 font-normal">
                                  {formatMoney(plan.estimatedReorderCostINR)}
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-500 font-mono">—</span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            <button
                              onClick={() => setSelectedProductDetail(plan)}
                              className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-medium cursor-pointer"
                            >
                              Inspect
                            </button>
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="p-3 bg-[#101418] border-t border-white/5 text-[11px] text-slate-500 flex items-center justify-between">
              <span>Showing {filteredPlans.length} products</span>
              <span>Forecast Horizon: 7 Days Ahead</span>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* SUBVIEW 2: PURCHASE ORDER HISTORY TABLE                       */}
      {/* ------------------------------------------------------------- */}
      {activeSubView === 'history' && (
        <div className="space-y-6">
          {/* PO Stats Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-[#0B1120] border border-white/5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-400">
                <span>Total Purchase Orders</span>
                <span className="p-1.5 rounded-lg bg-indigo-500/10 text-indigo-400">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                </span>
              </div>
              <div className="text-2xl font-bold text-white mt-2">
                {poStats.totalCount}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Generated procurement orders</div>
            </div>

            <div className="p-4 rounded-2xl bg-[#0B1120] border border-white/5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-400">
                <span>Confirmed Orders</span>
                <span className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-400">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                  </svg>
                </span>
              </div>
              <div className="text-2xl font-bold text-emerald-400 mt-2">
                {poStats.confirmedCount}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Committed to suppliers</div>
            </div>

            <div className="p-4 rounded-2xl bg-[#0B1120] border border-white/5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-400">
                <span>Pending Drafts</span>
                <span className="p-1.5 rounded-lg bg-amber-500/10 text-amber-400">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </span>
              </div>
              <div className="text-2xl font-bold text-amber-400 mt-2">
                {poStats.draftCount}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Awaiting owner/admin confirmation</div>
            </div>

            <div className="p-4 rounded-2xl bg-[#0B1120] border border-white/5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-400">
                <span>Committed Procurement Spend</span>
                <span className="p-1.5 rounded-lg bg-teal-500/10 text-teal-400">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>
                </span>
              </div>
              <div className="text-2xl font-bold text-teal-400 mt-2">
                {formatMoney(poStats.totalSpendINR)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Confirmed purchase order value</div>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="flex flex-col md:flex-row items-center gap-3 bg-[#0B1120] p-3 rounded-2xl border border-white/5">
            <div className="relative flex-1 w-full">
              <svg className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="text"
                placeholder="Search by PO Number (e.g. PO-20261123-0001) or notes..."
                value={poSearchQuery}
                onChange={(e) => setPoSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 bg-[#101418] border border-[#222933] rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#34D399]/50"
              />
            </div>

            <div className="w-full md:w-auto">
              <select
                value={poStatusFilter}
                onChange={(e) => setPoStatusFilter(e.target.value)}
                className="bg-[#101418] border border-[#222933] rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-[#34D399]/50 cursor-pointer w-full md:w-auto"
              >
                <option value="All">All Statuses</option>
                <option value="Draft">Draft</option>
                <option value="Confirmed">Confirmed</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          {/* PO Table */}
          <div className="rounded-2xl bg-[#0B1120] border border-white/5 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#101418] text-slate-400 font-semibold border-b border-white/5 uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-3 px-4">PO Number</th>
                    <th className="py-3 px-4">Created Date</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4 text-right">Items</th>
                    <th className="py-3 px-4 text-right">Total Units</th>
                    <th className="py-3 px-4 text-right">Subtotal</th>
                    <th className="py-3 px-4">Notes</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-slate-300">
                  {filteredPOs.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-500">
                        <div className="flex flex-col items-center gap-2">
                          <svg className="w-8 h-8 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                          </svg>
                          <div className="text-sm text-slate-400 font-medium">No purchase orders found</div>
                          <p className="text-xs text-slate-500">
                            {purchaseOrders.length === 0
                              ? "Generate a draft PO from the Replenishment tab to save your first purchase order."
                              : "No purchase orders match your filter criteria."}
                          </p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredPOs.map((po) => (
                      <tr key={po.id} className="hover:bg-white/[0.02] transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-white whitespace-nowrap">
                          {po.po_number}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-400 whitespace-nowrap">
                          {new Date(po.created_at).toLocaleDateString()}
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                              po.status === 'Confirmed'
                                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                : po.status === 'Draft'
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                : 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                            }`}
                          >
                            {po.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap text-slate-400">
                          {po.item_count || po.items?.length || '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-white whitespace-nowrap">
                          {po.total_units.toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-emerald-400 whitespace-nowrap">
                          {formatMoney(Number(po.subtotal_inr), 2)}
                        </td>
                        <td className="py-3 px-4 text-slate-400 max-w-[150px] truncate" title={po.notes || ''}>
                          {po.notes || '—'}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => handleInspectPO(po)}
                              className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-medium cursor-pointer"
                            >
                              Inspect
                            </button>

                            {isOperator && po.status === 'Draft' && (
                              <button
                                onClick={() => handleConfirmPO(po.id)}
                                disabled={isConfirmingPO}
                                className="px-2.5 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-medium cursor-pointer"
                              >
                                Confirm
                              </button>
                            )}

                            {isOperator && po.status !== 'Cancelled' && (
                              <button
                                onClick={() => handleCancelPO(po.id)}
                                disabled={isCancellingPO}
                                className="px-2 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 text-xs cursor-pointer"
                                title="Cancel Purchase Order"
                              >
                                Cancel
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="p-3 bg-[#101418] border-t border-white/5 text-[11px] text-slate-500 flex items-center justify-between">
              <span>Showing {filteredPOs.length} of {purchaseOrders.length} purchase orders</span>
              <span>Committed storage: public.purchase_orders (PostgreSQL)</span>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* PRODUCT FORMULA INSPECTION MODAL                              */}
      {/* ------------------------------------------------------------- */}
      {selectedProductDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fadeIn">
          <div className="bg-[#0B1120] border border-[#222933] rounded-2xl w-full max-w-xl overflow-hidden shadow-2xl">
            <div className="p-5 border-b border-white/5 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <span>{selectedProductDetail.name}</span>
                  <span className="font-mono text-xs text-indigo-400">({selectedProductDetail.sku})</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Category: {selectedProductDetail.category} • Data Sufficiency:{' '}
                  <span className="capitalize font-semibold text-[#34D399]">
                    {selectedProductDetail.dataSufficiency} ({selectedProductDetail.salesDaysCount} active days)
                  </span>
                </p>
              </div>
              <button
                onClick={() => setSelectedProductDetail(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/5 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-[#101418] border border-white/5">
                  <span className="text-slate-500 text-[10px] block">Current Stock</span>
                  <span className="text-lg font-bold text-white mt-1 block">
                    {selectedProductDetail.currentStock} units
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {selectedProductDetail.stockCoverDays < 900 ? `${selectedProductDetail.stockCoverDays} days cover` : 'No run-rate'}
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-[#101418] border border-white/5">
                  <span className="text-slate-500 text-[10px] block">Daily Velocity (d)</span>
                  <span className="text-lg font-bold text-indigo-300 mt-1 block">
                    {selectedProductDetail.dailyVelocity} units/day
                  </span>
                  <span className="text-[10px] text-slate-400">Average historical run rate</span>
                </div>

                <div className="p-3 rounded-xl bg-[#101418] border border-white/5">
                  <span className="text-slate-500 text-[10px] block">Lead Time Demand</span>
                  <span className="text-lg font-bold text-[#34D399] mt-1 block">
                    {selectedProductDetail.leadTimeDemand} units
                  </span>
                  <span className="text-[10px] text-slate-400">Over {selectedProductDetail.leadTimeDays}d lead time</span>
                </div>

                <div className="p-3 rounded-xl bg-[#101418] border border-white/5">
                  <span className="text-slate-500 text-[10px] block">Reorder Point (ROP)</span>
                  <span className="text-lg font-bold text-amber-400 mt-1 block">
                    {selectedProductDetail.reorderPoint} units
                  </span>
                  <span className="text-[10px] text-slate-400">Safety stock: {selectedProductDetail.safetyStock}</span>
                </div>
              </div>

              <div>
                <h4 className="font-semibold text-slate-300 mb-2">7-Day Daily Predicted Demand Breakdown:</h4>
                <div className="grid grid-cols-7 gap-1.5">
                  {selectedProductDetail.dailyForecast.map((d, i) => (
                    <div key={i} className="p-2 rounded-xl bg-[#101418] border border-white/5 text-center">
                      <div className="text-[10px] font-mono text-slate-400">{d.dayOfWeek}</div>
                      <div className="text-[9px] text-slate-500">{d.date.slice(5)}</div>
                      <div className="text-sm font-bold text-[#34D399] mt-1">{d.predictedUnits}</div>
                      <div className="text-[9px] text-slate-400 mt-0.5">{formatMoney(d.expectedRevenueINR)}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-200 text-[11px] space-y-1">
                <div className="font-semibold text-white">Mathematical Replenishment Formula:</div>
                <div>• Lead Time Demand (LTD) = Daily Velocity ({selectedProductDetail.dailyVelocity}) × Lead Time ({selectedProductDetail.leadTimeDays} days) = <strong>{selectedProductDetail.leadTimeDemand} units</strong></div>
                <div>• Safety Stock (SS) = <strong>{selectedProductDetail.safetyStock} units</strong></div>
                <div>• Reorder Point (ROP) = LTD + SS = <strong>{selectedProductDetail.reorderPoint} units</strong></div>
                <div>• Target Stock = ROP ({selectedProductDetail.reorderPoint}) + 7D Forecast ({selectedProductDetail.predictedDemand7d}) = <strong>{selectedProductDetail.targetStock} units</strong></div>
                <div>• Suggested Order Qty = max(0, Target Stock - Current Stock) = <strong className="text-amber-300">{selectedProductDetail.suggestedOrderQty} units</strong></div>
              </div>
            </div>

            <div className="p-4 border-t border-white/5 flex items-center justify-end bg-[#101418]/50">
              <button
                onClick={() => setSelectedProductDetail(null)}
                className="px-4 py-2 rounded-xl bg-[#101418] hover:bg-[#1E293B] text-slate-300 border border-[#222933] text-xs font-medium cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* PURCHASE ORDER DRAFT & INSPECTION MODAL (PRINT OPTIMIZED)     */}
      {/* ------------------------------------------------------------- */}
      {isPOModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn print:static print:p-0 print:bg-white print:text-black">
          <div className="bg-[#0B1120] border border-[#222933] rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl print:border-none print:shadow-none print:max-h-none print:w-full print:bg-white print:text-black">
            
            {/* Modal Screen Header (hidden in print) */}
            <div className="p-5 border-b border-white/5 flex items-center justify-between print:hidden">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2.5">
                  <span>{activePO ? `Purchase Order ${activePO.po_number}` : 'Draft Purchase Order'}</span>
                  {activePO && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        activePO.status === 'Confirmed'
                          ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                          : activePO.status === 'Draft'
                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                          : 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                      }`}
                    >
                      {activePO.status}
                    </span>
                  )}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {activePO
                    ? `Persisted in Supabase database • Created ${new Date(activePO.created_at).toLocaleString()}`
                    : 'Review suggested quantities, edit line items, and save the draft directly into Supabase.'}
                </p>
              </div>
              <button
                onClick={() => setIsPOModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/5 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Notification / Alert Banner */}
            {poActionFeedback && (
              <div
                className={`mx-6 mt-4 p-3.5 rounded-xl border text-xs flex items-center justify-between print:hidden ${
                  poActionFeedback.type === 'success'
                    ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/20 text-rose-300'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="font-bold">{poActionFeedback.type === 'success' ? '✓' : '⚠'}</span>
                  <span>{poActionFeedback.message}</span>
                </div>
                <button onClick={() => setPoActionFeedback(null)} className="opacity-60 hover:opacity-100">
                  ✕
                </button>
              </div>
            )}

            {/* Scrollable Printable Document Body */}
            <div className="p-6 overflow-y-auto space-y-5 text-xs flex-1 print:p-0 print:space-y-4">
              
              {/* Document Header (Clean Single Page Formatted) */}
              <div className="flex justify-between items-start border-b border-[#222933] print:border-black/20 pb-4">
                <div>
                  <div className="text-2xl font-black text-white print:text-black tracking-tight">
                    PURCHASE ORDER
                  </div>
                  <div className="text-xs text-slate-400 print:text-gray-600 mt-1 font-mono">
                    {activePO ? activePO.po_number : 'PO-DRAFT-PREVIEW'}
                  </div>
                  <div className="text-xs text-slate-400 print:text-gray-600 mt-0.5">
                    Date:{' '}
                    <strong className="text-slate-200 print:text-black">
                      {activePO ? new Date(activePO.created_at).toLocaleDateString() : new Date().toLocaleDateString()}
                    </strong>
                  </div>
                  {activePO?.confirmed_at && (
                    <div className="text-xs text-emerald-400 print:text-green-800 font-semibold mt-0.5">
                      Confirmed At: {new Date(activePO.confirmed_at).toLocaleString()}
                    </div>
                  )}
                  {activePO?.cancelled_at && (
                    <div className="text-xs text-rose-400 print:text-red-800 font-semibold mt-0.5">
                      Cancelled At: {new Date(activePO.cancelled_at).toLocaleString()}
                    </div>
                  )}
                </div>

                <div className="text-right">
                  <div className="text-base font-bold text-white print:text-black">{businessName}</div>
                  <div className="text-xs text-[#34D399] print:text-gray-700 font-medium">RetailIQ Procurement Division</div>
                  <div className="text-xs text-slate-400 print:text-gray-600">Canonical Storage: INR (₹)</div>
                  {currency !== 'INR' && (
                    <div className="text-[11px] text-slate-500 print:hidden">
                      Display Currency: {currency} ({CURRENCY_SYMBOLS[currency]})
                    </div>
                  )}
                </div>
              </div>

              {/* Status Notice Banner (When Confirmed) */}
              {activePO?.status === 'Confirmed' && (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs print:border print:border-green-300">
                  <strong>Status: Confirmed Purchase Order</strong>
                  <p className="text-[11px] text-emerald-300/80 mt-0.5">
                    This order is officially committed. Product inventory balances remain unmodified until physical goods receipt.
                  </p>
                </div>
              )}

              {/* Line Items Table */}
              <div>
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-[#101418] print:bg-gray-100 text-slate-400 print:text-black uppercase text-[10px] font-bold border-b border-[#222933] print:border-black">
                    <tr>
                      {!activePO && <th className="py-2.5 px-3 print:hidden">Include</th>}
                      <th className="py-2.5 px-3">SKU</th>
                      <th className="py-2.5 px-3">Product Description</th>
                      <th className="py-2.5 px-3 text-right">Current Stock</th>
                      <th className="py-2.5 px-3 text-right">ROP</th>
                      <th className="py-2.5 px-3 text-right">Quantity</th>
                      <th className="py-2.5 px-3 text-right">Unit Cost</th>
                      <th className="py-2.5 px-3 text-right">Extended Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 print:divide-gray-300 text-slate-300 print:text-black">
                    {/* CASE A: Viewing Saved PO */}
                    {activePO ? (
                      activePOItems.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-6 text-center text-slate-500">
                            {isLoadingPODetails ? 'Loading line items from database...' : 'No line items found.'}
                          </td>
                        </tr>
                      ) : (
                        activePOItems.map((item) => (
                          <tr key={item.id} className="hover:bg-white/[0.01]">
                            <td className="py-2 px-3 font-mono font-semibold text-slate-200 print:text-black">
                              {item.sku}
                            </td>
                            <td className="py-2 px-3 font-medium text-white print:text-black">
                              {item.product_name}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-slate-400 print:text-gray-700">
                              {item.current_stock_snapshot}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-slate-400 print:text-gray-700">
                              {item.reorder_point_snapshot}
                            </td>
                            <td className="py-2 px-3 text-right font-bold text-amber-400 print:text-black">
                              {item.suggested_quantity}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-slate-400">
                              {role === 'viewer' ? '🔒' : formatMoney(Number(item.unit_cost_inr), 2)}
                            </td>
                            <td className="py-2 px-3 text-right font-semibold text-emerald-400 print:text-black font-mono">
                              {role === 'viewer' ? '🔒' : formatMoney(Number(item.extended_cost_inr), 2)}
                            </td>
                          </tr>
                        ))
                      )
                    ) : (
                      /* CASE B: Creating New Draft */
                      plans.map((item) => {
                        const isIncluded = selectedPOProductIds.has(item.productId)
                        const currentQty = customQuantities[item.productId] ?? item.suggestedOrderQty ?? 10
                        return (
                          <tr key={item.productId} className={isIncluded ? 'hover:bg-white/[0.01]' : 'opacity-40'}>
                            <td className="py-2 px-3 print:hidden">
                              <input
                                type="checkbox"
                                checked={isIncluded}
                                onChange={() => togglePOProduct(item.productId)}
                                className="rounded border-white/20 text-indigo-600 focus:ring-0 cursor-pointer"
                              />
                            </td>
                            <td className="py-2 px-3 font-mono font-semibold text-slate-200 print:text-black">
                              {item.sku}
                            </td>
                            <td className="py-2 px-3 font-medium text-white print:text-black">
                              {item.name}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-slate-400 print:text-gray-700">
                              {item.currentStock}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-slate-400 print:text-gray-700">
                              {item.reorderPoint}
                            </td>
                            <td className="py-2 px-3 text-right">
                              {isIncluded ? (
                                <input
                                  type="number"
                                  min="1"
                                  value={currentQty}
                                  onChange={(e) =>
                                    handleQuantityChange(item.productId, parseInt(e.target.value, 10))
                                  }
                                  className="w-20 px-2 py-1 bg-[#101418] border border-[#222933] rounded text-right text-amber-400 font-bold focus:outline-none focus:border-[#34D399] print:bg-transparent print:border-none print:text-black"
                                />
                              ) : (
                                <span className="text-slate-500 font-mono">{currentQty}</span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-slate-400">
                              {role === 'viewer' ? '🔒' : formatMoney(item.unitCostINR, 2)}
                            </td>
                            <td className="py-2 px-3 text-right font-semibold text-emerald-400 print:text-black font-mono">
                              {role === 'viewer' ? '🔒' : formatMoney(currentQty * item.unitCostINR, 2)}
                            </td>
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Order Notes (Editable in draft, read-only when saved) */}
              <div className="pt-2">
                {!activePO ? (
                  <div>
                    <label className="block text-slate-300 font-medium mb-1 print:text-black">
                      Procurement Notes & Delivery Instructions (Optional)
                    </label>
                    <textarea
                      rows={2}
                      value={poNotes}
                      onChange={(e) => setPoNotes(e.target.value)}
                      placeholder="e.g. Expedited warehouse delivery via primary distributor..."
                      className="w-full bg-[#101418] border border-[#222933] rounded-xl p-3 text-white placeholder-slate-500 focus:outline-none focus:border-[#34D399]/50 print:border print:border-gray-300 print:text-black print:bg-transparent"
                    />
                  </div>
                ) : activePO.notes ? (
                  <div className="p-3 rounded-xl bg-[#101418] border border-white/5 print:border print:border-gray-200">
                    <span className="text-slate-400 print:text-gray-600 font-semibold block text-[11px]">
                      Procurement Notes:
                    </span>
                    <p className="text-white print:text-black mt-0.5">{activePO.notes}</p>
                  </div>
                ) : null}
              </div>

              {/* Totals Summary Box */}
              <div className="p-4 rounded-xl bg-[#101418] print:bg-gray-50 flex items-center justify-between border border-white/5 print:border-black/20">
                <div>
                  <span className="text-slate-400 print:text-gray-600 block text-xs">Total Ordered Units:</span>
                  <span className="text-lg font-bold text-white print:text-black">
                    {activePO ? activePO.total_units.toLocaleString() : draftTotals.units.toLocaleString()} units
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-slate-400 print:text-gray-600 block text-xs">Total Order Value:</span>
                  <span className="text-2xl font-black text-teal-400 print:text-black">
                    {formatMoney(activePO ? Number(activePO.subtotal_inr) : draftTotals.costINR, 2)}
                  </span>
                </div>
              </div>

              {/* Professional Print Signoff Block (Visible only in Print) */}
              <div className="hidden print:block pt-8 border-t border-gray-300 space-y-6">
                <div className="grid grid-cols-2 gap-8 text-xs text-gray-700">
                  <div>
                    <div className="font-bold text-black mb-1">Authorized Buyer / Store Manager:</div>
                    <div className="border-b border-black h-8 mt-2" />
                    <div className="text-[10px] mt-1 text-gray-500">Signature & Date</div>
                  </div>
                  <div>
                    <div className="font-bold text-black mb-1">Vendor Confirmation / Acceptance:</div>
                    <div className="border-b border-black h-8 mt-2" />
                    <div className="text-[10px] mt-1 text-gray-500">Authorized Vendor Signature</div>
                  </div>
                </div>
                <div className="text-[10px] text-gray-500 text-center pt-2">
                  Generated by RetailIQ Procurement & Inventory System • All values canonical in INR
                </div>
              </div>
            </div>

            {/* Modal Screen Footer Actions (hidden during print) */}
            <div className="p-5 border-t border-white/5 flex flex-wrap items-center justify-between gap-3 bg-[#101418]/50 print:hidden">
              <button
                type="button"
                onClick={() => setIsPOModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-[#101418] hover:bg-[#1E293B] text-slate-300 border border-[#222933] text-xs font-medium cursor-pointer"
              >
                Close
              </button>

              <div className="flex items-center gap-2">
                {/* Print button (always available) */}
                <button
                  type="button"
                  onClick={handlePrintPO}
                  className="px-4 py-2 rounded-xl bg-[#101418] hover:bg-[#1E293B] text-white border border-[#222933] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
                  </svg>
                  <span>Print PO</span>
                </button>

                {/* Case 1: Unsaved Draft -> Save as Draft in Supabase */}
                {!activePO && isOperator && (
                  <button
                    type="button"
                    onClick={handleSaveDraft}
                    disabled={isSavingDraft || draftSelectedPlans.length === 0}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#6366F1] to-[#4F46E5] hover:from-[#4F46E5] hover:to-[#4338CA] text-white text-xs font-bold shadow-lg shadow-indigo-500/20 flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {isSavingDraft && (
                      <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    )}
                    <span>{isSavingDraft ? 'Saving Draft...' : 'Save Draft in Supabase'}</span>
                  </button>
                )}

                {/* Case 2: Saved Draft -> Confirm PO */}
                {activePO && activePO.status === 'Draft' && isOperator && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleCancelPO(activePO.id)}
                      disabled={isCancellingPO}
                      className="px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 text-xs font-semibold cursor-pointer"
                    >
                      Cancel PO
                    </button>

                    <button
                      type="button"
                      onClick={() => handleConfirmPO(activePO.id)}
                      disabled={isConfirmingPO}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#10B981] to-[#059669] hover:from-[#059669] hover:to-[#047857] text-white text-xs font-bold shadow-lg shadow-emerald-500/20 flex items-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      {isConfirmingPO && (
                        <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      )}
                      <span>Confirm & Commit PO</span>
                    </button>
                  </>
                )}

                {/* Case 3: Confirmed PO -> Option to Cancel if needed */}
                {activePO && activePO.status === 'Confirmed' && isOperator && (
                  <button
                    type="button"
                    onClick={() => handleCancelPO(activePO.id)}
                    disabled={isCancellingPO}
                    className="px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 text-xs font-semibold cursor-pointer"
                  >
                    Cancel Order
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
