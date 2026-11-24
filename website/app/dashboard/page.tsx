import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'
import { getAuthenticatedUser, getUserBusinessContext } from '@/lib/auth'
import {
  getBusinessProducts,
  getBusinessKPIs,
  getBusinessSales,
  getBusinessPurchaseOrders,
} from './actions'
import DashboardClient from './DashboardClient'

interface PageProps {
  searchParams: Promise<{ business_id?: string }>
}

async function DashboardData({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{ business_id?: string }>
}) {
  await connection()
  const searchParams = await searchParamsPromise
  const user = await getAuthenticatedUser('/dashboard')
  if (!user) {
    redirect('/login')
  }

  const context = await getUserBusinessContext(searchParams.business_id)
  if (!context || !context.business) {
    redirect('/onboarding')
  }

  // Fetch verified products from database view
  const productsResult = await getBusinessProducts(context.business.id)

  // Fetch verified KPIs via RPC (fails gracefully with 42501 for Viewers)
  const kpisResult = await getBusinessKPIs(context.business.id)

  // Fetch verified sales history from database view
  const salesResult = await getBusinessSales(context.business.id)

  // Fetch verified purchase orders from database
  const poResult = await getBusinessPurchaseOrders(context.business.id)

  return (
    <DashboardClient
      userEmail={context.user.email || ''}
      userId={context.user.id}
      userName={context.user.user_metadata?.full_name || ''}
      business={context.business}
      role={context.role}
      preferredCurrency={context.preferred_currency}
      allBusinesses={context.allBusinesses}
      initialProducts={productsResult.products || []}
      initialKPIs={kpisResult.kpis}
      isViewerFinancialRedacted={kpisResult.isFinancialRedacted}
      initialSales={salesResult.sales || []}
      initialPurchaseOrders={poResult.purchaseOrders || []}
    />
  )
}

function DashboardSkeleton() {
  return (
    <div className="min-h-screen bg-[#080D1B] flex items-center justify-center text-white">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 rounded-full border-2 border-[#5EEAD4] border-t-transparent animate-spin" />
        <span className="text-xs font-semibold text-[#94A3B8]">Loading workspace...</span>
      </div>
    </div>
  )
}

export default function DashboardPage(props: PageProps) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardData searchParamsPromise={props.searchParams} />
    </Suspense>
  )
}
