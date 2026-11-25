/**
 * RetailIQ Product-Level Demand Forecaster & Replenishment Engine
 * 
 * Implements genuine transactional demand projections and inventory replenishment
 * based on actual product sales history stored in public.sales and catalog parameters.
 * 
 * Transparently handles data sufficiency:
 * - Insufficient: 0 historical sales records
 * - Provisional: 1 to 6 days of sales history (basic velocity)
 * - Sufficient: 7+ days of sales history (velocity + Day-of-Week seasonality + momentum)
 */

export interface ProductData {
  id: string
  sku: string
  name: string
  category: string
  base_price_inr: number
  cost_inr?: number | null
  current_stock: number
  reorder_level: number
  lead_time_days: number
  velocity_14d: number
  safety_stock: number
}

export interface SaleRecord {
  id: string
  product_id: string
  sale_date: string // YYYY-MM-DD
  quantity: number
  unit_price_inr: number
  total_price_inr?: number
  channel?: string
}

export interface ProductDailyForecast {
  date: string // YYYY-MM-DD
  dayOfWeek: string // Mon, Tue, Wed, etc.
  predictedUnits: number
  expectedRevenueINR: number
}

export type DataSufficiency = 'insufficient' | 'provisional' | 'sufficient'
export type StockStatus = 'Out of Stock' | 'Reorder Now' | 'Low Stock' | 'Sufficient Stock' | 'Insufficient Data'

export interface ProductForecastPlan {
  productId: string
  sku: string
  name: string
  category: string
  currentStock: number
  leadTimeDays: number
  safetyStock: number
  reorderLevel: number
  unitPriceINR: number
  unitCostINR: number

  // Historical Sales Metrics
  totalHistoricalSalesUnits: number
  totalHistoricalSalesRevenueINR: number
  salesDaysCount: number
  dataSufficiency: DataSufficiency
  dailyVelocity: number // Average daily units sold

  // 7-Day Forecast Projections
  predictedDemand7d: number
  predictedRevenue7d: number
  dailyForecast: ProductDailyForecast[]

  // Inventory Replenishment Calculations
  leadTimeDemand: number
  reorderPoint: number
  targetStock: number
  stockCoverDays: number
  suggestedOrderQty: number
  stockStatus: StockStatus
  estimatedReorderCostINR: number
  urgencyScore: number
}

export interface ForecastSummaryTotals {
  totalProducts: number
  productsNeedingReorder: number
  outOfStockProducts: number
  totalPredictedUnits7d: number
  totalPredictedRevenue7dINR: number
  totalSuggestedReorderUnits: number
  totalEstimatedReorderCostINR: number
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/**
 * Format a Date to YYYY-MM-DD in local time
 */
export function formatDateISO(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * Generates an array of next N dates starting from tomorrow (or specified base date)
 */
export function getFutureDates(count: number, baseDate?: Date): Date[] {
  const base = baseDate ? new Date(baseDate) : new Date()
  const dates: Date[] = []
  for (let i = 1; i <= count; i++) {
    const next = new Date(base)
    next.setDate(base.getDate() + i)
    dates.push(next)
  }
  return dates
}

/**
 * Generates product-level 7-day demand forecasts and inventory replenishment recommendations
 * using actual historical sales records and product inventory configurations.
 */
export function generateProductForecastPlans(
  products: ProductData[],
  sales: SaleRecord[],
  horizonDays: number = 7
): ProductForecastPlan[] {
  // 1. Group sales by product_id
  const salesByProduct = new Map<string, SaleRecord[]>()
  for (const sale of sales) {
    const existing = salesByProduct.get(sale.product_id) || []
    existing.push(sale)
    salesByProduct.set(sale.product_id, existing)
  }

  // 2. Determine reference latest date or use today
  let latestSaleDate: Date = new Date()
  if (sales.length > 0) {
    const dates = sales.map((s) => new Date(s.sale_date).getTime()).filter((t) => !isNaN(t))
    if (dates.length > 0) {
      latestSaleDate = new Date(Math.max(...dates))
    }
  }

  const forecastFutureDates = getFutureDates(horizonDays, latestSaleDate)

  // 3. Process each product
  const plans: ProductForecastPlan[] = products.map((prod) => {
    const prodSales = salesByProduct.get(prod.id) || []
    const unitPrice = Number(prod.base_price_inr) || 0
    const unitCost =
      prod.cost_inr !== null && prod.cost_inr !== undefined && !isNaN(Number(prod.cost_inr))
        ? Number(prod.cost_inr)
        : 0
    const currentStock = Number(prod.current_stock) || 0
    const leadTime = Math.max(1, Number(prod.lead_time_days) || 7)

    // Aggregate daily sales
    const dailyMap = new Map<string, { units: number; revenue: number }>()
    let totalUnits = 0
    let totalRevenue = 0

    for (const sale of prodSales) {
      const dateKey = sale.sale_date
      const qty = Number(sale.quantity) || 0
      const rev = Number(sale.total_price_inr) || qty * (Number(sale.unit_price_inr) || unitPrice)
      totalUnits += qty
      totalRevenue += rev

      const existing = dailyMap.get(dateKey) || { units: 0, revenue: 0 }
      existing.units += qty
      existing.revenue += rev
      dailyMap.set(dateKey, existing)
    }

    const distinctDaysCount = dailyMap.size

    // Determine data sufficiency
    let sufficiency: DataSufficiency = 'insufficient'
    if (distinctDaysCount >= 7) {
      sufficiency = 'sufficient'
    } else if (distinctDaysCount > 0) {
      sufficiency = 'provisional'
    }

    let dailyVelocity = 0
    let dailyForecast: ProductDailyForecast[] = []

    if (sufficiency === 'insufficient') {
      // 0 sales recorded
      dailyVelocity = 0
      dailyForecast = forecastFutureDates.map((d) => ({
        date: formatDateISO(d),
        dayOfWeek: DAY_NAMES[d.getDay()],
        predictedUnits: 0,
        expectedRevenueINR: 0,
      }))
    } else if (sufficiency === 'provisional') {
      // 1 to 6 days recorded: simple velocity average
      dailyVelocity = Math.max(0.1, Number((totalUnits / distinctDaysCount).toFixed(2)))
      dailyForecast = forecastFutureDates.map((d) => {
        const units = Math.max(0, Math.round(dailyVelocity))
        return {
          date: formatDateISO(d),
          dayOfWeek: DAY_NAMES[d.getDay()],
          predictedUnits: units,
          expectedRevenueINR: Math.round(units * unitPrice),
        }
      })
    } else {
      // 7+ days recorded: velocity + day-of-week seasonality + trend momentum
      // Calculate Day of Week average units (0=Sun, 1=Mon, ..., 6=Sat)
      const dowSums: Record<number, { count: number; units: number }> = {}
      for (let i = 0; i < 7; i++) dowSums[i] = { count: 0, units: 0 }

      dailyMap.forEach((val, dateStr) => {
        const d = new Date(dateStr)
        if (!isNaN(d.getTime())) {
          const dow = d.getDay()
          dowSums[dow].count += 1
          dowSums[dow].units += val.units
        }
      })

      const overallDailyAvg = totalUnits / distinctDaysCount
      const dowMultipliers: Record<number, number> = {}
      for (let i = 0; i < 7; i++) {
        if (dowSums[i].count > 0 && overallDailyAvg > 0) {
          const dowAvg = dowSums[i].units / dowSums[i].count
          dowMultipliers[i] = Math.max(0.4, Math.min(2.0, dowAvg / overallDailyAvg))
        } else {
          dowMultipliers[i] = 1.0
        }
      }

      // 14-day momentum: compare recent 7 days vs prior 7 days
      const sortedDates = Array.from(dailyMap.keys()).sort()
      const cutoff7Time = latestSaleDate.getTime() - 7 * 86400000
      const cutoff14Time = latestSaleDate.getTime() - 14 * 86400000

      let recent7Units = 0
      let prior7Units = 0
      dailyMap.forEach((val, dateStr) => {
        const t = new Date(dateStr).getTime()
        if (t >= cutoff7Time) {
          recent7Units += val.units
        } else if (t >= cutoff14Time) {
          prior7Units += val.units
        }
      })

      let momentumGrowth = 0
      if (prior7Units > 0) {
        const rawGrowth = (recent7Units - prior7Units) / prior7Units
        momentumGrowth = Math.max(-0.25, Math.min(0.35, rawGrowth))
      }

      // Base velocity using recent 14-day run rate if available, else overall average
      const recentWindowUnits = recent7Units + prior7Units
      dailyVelocity =
        recentWindowUnits > 0
          ? Number((recentWindowUnits / 14).toFixed(2))
          : Number(overallDailyAvg.toFixed(2))

      dailyForecast = forecastFutureDates.map((d) => {
        const dow = d.getDay()
        const mult = dowMultipliers[dow] || 1.0
        // Weekend lift for Friday(5), Saturday(6), Sunday(0)
        const weekendFactor = dow === 5 || dow === 6 || dow === 0 ? 1.1 : 1.0
        const expected = dailyVelocity * mult * (1.0 + momentumGrowth * 0.5) * weekendFactor
        const units = Math.max(0, Math.round(expected))

        return {
          date: formatDateISO(d),
          dayOfWeek: DAY_NAMES[dow],
          predictedUnits: units,
          expectedRevenueINR: Math.round(units * unitPrice),
        }
      })
    }

    const predictedDemand7d = dailyForecast.reduce((sum, f) => sum + f.predictedUnits, 0)
    const predictedRevenue7d = Math.round(predictedDemand7d * unitPrice)

    // Inventory & Reorder Calculations
    // Lead Time Demand = (predictedDemand7d / 7) * lead_time_days
    const effectiveDailyRunRate = predictedDemand7d > 0 ? predictedDemand7d / horizonDays : dailyVelocity
    const leadTimeDemand = Math.round(effectiveDailyRunRate * leadTime)

    // Safety Stock: from product configured safety_stock, or 40% of lead time demand
    const configuredSafety = Number(prod.safety_stock) || 0
    const safetyStock = configuredSafety > 0 ? configuredSafety : Math.max(2, Math.round(leadTimeDemand * 0.4))

    // Reorder Point (ROP) = Lead Time Demand + Safety Stock
    const reorderPoint = leadTimeDemand + safetyStock

    // Target Stock = ROP + Predicted 7-day demand buffer
    const targetStock = reorderPoint + predictedDemand7d

    // Suggested Order Quantity = max(0, Target Stock - currentStock)
    const suggestedOrderQty = Math.max(0, targetStock - currentStock)

    // Stock Cover Days
    const stockCoverDays =
      effectiveDailyRunRate > 0
        ? Number((currentStock / effectiveDailyRunRate).toFixed(1))
        : currentStock > 0
        ? 999
        : 0

    // Stock Status
    let stockStatus: StockStatus = 'Sufficient Stock'
    if (currentStock <= 0) {
      stockStatus = 'Out of Stock'
    } else if (sufficiency === 'insufficient') {
      stockStatus = 'Insufficient Data'
    } else if (currentStock <= reorderPoint) {
      stockStatus = 'Reorder Now'
    } else if (currentStock <= Math.round(reorderPoint * 1.25)) {
      stockStatus = 'Low Stock'
    } else {
      stockStatus = 'Sufficient Stock'
    }

    // Urgency Score for sorting priority
    let urgencyScore = 0
    if (stockStatus === 'Out of Stock') {
      urgencyScore = 1000 + suggestedOrderQty
    } else if (stockStatus === 'Reorder Now') {
      urgencyScore = 500 + (reorderPoint - currentStock)
    } else if (stockStatus === 'Low Stock') {
      urgencyScore = 200 + (reorderPoint * 1.25 - currentStock)
    } else if (stockStatus === 'Insufficient Data') {
      urgencyScore = 50
    } else {
      urgencyScore = 0
    }

    const estimatedReorderCostINR = Math.round(suggestedOrderQty * unitCost)

    return {
      productId: prod.id,
      sku: prod.sku,
      name: prod.name,
      category: prod.category,
      currentStock,
      leadTimeDays: leadTime,
      safetyStock,
      reorderLevel: prod.reorder_level || reorderPoint,
      unitPriceINR: unitPrice,
      unitCostINR: unitCost,

      totalHistoricalSalesUnits: totalUnits,
      totalHistoricalSalesRevenueINR: totalRevenue,
      salesDaysCount: distinctDaysCount,
      dataSufficiency: sufficiency,
      dailyVelocity,

      predictedDemand7d,
      predictedRevenue7d,
      dailyForecast,

      leadTimeDemand,
      reorderPoint,
      targetStock,
      stockCoverDays,
      suggestedOrderQty,
      stockStatus,
      estimatedReorderCostINR,
      urgencyScore,
    }
  })

  // Sort by urgency descending (Out of stock & reorder now first)
  return plans.sort((a, b) => b.urgencyScore - a.urgencyScore)
}

/**
 * Calculates aggregate totals across all product forecast plans
 */
export function calculateForecastSummaryTotals(plans: ProductForecastPlan[]): ForecastSummaryTotals {
  let productsNeedingReorder = 0
  let outOfStockProducts = 0
  let totalPredictedUnits7d = 0
  let totalPredictedRevenue7dINR = 0
  let totalSuggestedReorderUnits = 0
  let totalEstimatedReorderCostINR = 0

  for (const p of plans) {
    if (p.stockStatus === 'Out of Stock') {
      outOfStockProducts += 1
      productsNeedingReorder += 1
    } else if (p.stockStatus === 'Reorder Now') {
      productsNeedingReorder += 1
    }

    totalPredictedUnits7d += p.predictedDemand7d
    totalPredictedRevenue7dINR += p.predictedRevenue7d
    totalSuggestedReorderUnits += p.suggestedOrderQty
    totalEstimatedReorderCostINR += p.estimatedReorderCostINR
  }

  return {
    totalProducts: plans.length,
    productsNeedingReorder,
    outOfStockProducts,
    totalPredictedUnits7d,
    totalPredictedRevenue7dINR,
    totalSuggestedReorderUnits,
    totalEstimatedReorderCostINR,
  }
}
