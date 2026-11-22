import React, { Suspense } from 'react'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getAuthenticatedUser } from '../../lib/auth'
import { createClient } from '../../utils/supabase/server'
import OnboardingForm from './OnboardingForm'

async function OnboardingContent() {
  const user = await getAuthenticatedUser('/onboarding')
  const supabase = await createClient()

  // Check if email is confirmed
  if (!user.email_confirmed_at) {
    redirect(`/verify-email?email=${encodeURIComponent(user.email || '')}`)
  }

  // Check if user already has an active business membership
  const { data: memberships, error } = await supabase
    .from('business_members')
    .select('business_id, role, businesses(id, name, slug)')
    .eq('user_id', user.id)

  if (error) {
    console.error('Failed to fetch memberships on onboarding:', error)
    throw new Error(`Failed to verify onboarding status: ${error.message}`)
  }

  // Harmonize with lib/auth.ts: only count memberships where the joined business record is valid and accessible
  const validMemberships = (memberships || []).filter((m: any) => m.businesses !== null)

  if (validMemberships.length > 0) {
    redirect('/dashboard')
  }

  return <OnboardingForm userEmail={user.email || ''} />
}

function OnboardingSkeleton() {
  return (
    <div className="py-12 flex flex-col items-center justify-center text-center">
      <div className="w-8 h-8 rounded-full border-2 border-[#5EEAD4] border-t-transparent animate-spin mb-3" />
      <span className="text-xs text-[#94A3B8]">Loading onboarding workspace...</span>
    </div>
  )
}

export default function OnboardingPage() {
  return (
    <div className="min-h-screen bg-[#0B0F17] text-white flex flex-col justify-center items-center px-4 font-sans relative overflow-hidden">
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[300px] bg-gradient-to-tr from-[#4F7CFF]/15 to-[#8B5CF6]/15 rounded-full blur-[120px] pointer-events-none" />

      {/* Brand Header */}
      <div className="mb-8 text-center relative z-10">
        <Link href="/" className="inline-flex items-center gap-2 mb-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[#4F7CFF] to-[#8B5CF6] flex items-center justify-center font-black text-white text-base shadow-lg shadow-[#4F7CFF]/30">
            R
          </div>
          <span className="text-xl font-bold tracking-tight text-white">RetailIQ</span>
          <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-[#4F7CFF]/20 text-[#60A5FA] border border-[#4F7CFF]/30">
            SaaS
          </span>
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">Set up your business workspace</h1>
        <p className="text-xs text-[#94A3B8] mt-1">Configure your organization and tenant parameters</p>
      </div>

      <div className="w-full max-w-lg bg-[#111827]/80 backdrop-blur-xl border border-white/[0.08] rounded-2xl p-7 shadow-2xl relative z-10">
        <Suspense fallback={<OnboardingSkeleton />}>
          <OnboardingContent />
        </Suspense>
      </div>
    </div>
  )
}
