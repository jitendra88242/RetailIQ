'use client'

import React, { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createBusinessAction } from './actions'

interface Props {
  userEmail: string
}

export default function OnboardingForm({ userEmail }: Props) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [currency, setCurrency] = useState<'INR' | 'USD'>('INR')
  const [timezone, setTimezone] = useState('Asia/Kolkata (IST +05:30)')
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  // Auto-slug generator
  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value
    setName(val)
    const autoSlug = val
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
    setSlug(autoSlug)
  }

  const handleSubmit = async (e?: React.FormEvent | React.MouseEvent) => {
    if (e) {
      e.preventDefault()
    }
    setLoading(true)
    setErrorMsg('')

    const formData = new FormData()
    formData.append('name', name)
    formData.append('slug', slug)
    formData.append('currency', currency)
    formData.append('timezone', timezone)

    const res = await createBusinessAction(formData)

    if (res?.error) {
      // If user already belongs to a business, redirect cleanly to dashboard
      if (res?.alreadyExists) {
        router.push('/dashboard')
        router.refresh()
        return
      }
      setErrorMsg(res.error)
      setLoading(false)
      return
    }

    // Success: navigate to dashboard
    router.push('/dashboard')
    router.refresh()
  }

  return (
    <div className="space-y-5">
      {/* Active User Session & POST-only Logout Bar */}
      <div className="p-3.5 rounded-xl bg-[#101418] border border-[#222933] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <span className="text-[10px] uppercase font-semibold text-[#64748B] tracking-wider block mb-0.5">
            Active Account
          </span>
          <div className="text-white font-medium truncate text-xs" title={userEmail}>
            {userEmail}
          </div>
          <span className="text-[11px] text-[#34D399] font-medium block mt-0.5">
            Role: Owner (Pending Setup)
          </span>
        </div>
        <form action="/auth/signout" method="post">
          <button
            type="submit"
            disabled={loading}
            className="shrink-0 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-red-400 hover:text-red-300 hover:bg-red-500/10 border border-red-500/20 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Sign out of this account"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
            <span>Sign Out</span>
          </button>
        </form>
      </div>

      <form onSubmit={handleSubmit} action="#" className="space-y-4">
        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs flex items-start gap-2">
            <svg className="w-4 h-4 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <span>{errorMsg}</span>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Business / Organization Name</label>
          <input
            type="text"
            required
            value={name}
            onChange={handleNameChange}
            placeholder="e.g. Nexus Retail Group"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#101418] border border-[#222933] text-white text-sm placeholder-[#64748B] focus:outline-none focus:border-[#10B981] focus:ring-1 focus:ring-[#10B981] transition-all"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Tenant URL Slug</label>
          <div className="flex items-center rounded-xl bg-[#101418] border border-[#222933] overflow-hidden focus-within:border-[#10B981] transition-all">
            <span className="px-3 text-xs text-[#64748B] select-none font-mono">app.retailiq.ai/</span>
            <input
              type="text"
              required
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
              placeholder="nexus-retail"
              className="w-full pr-3.5 py-2.5 bg-transparent text-white text-sm font-mono placeholder-[#64748B] focus:outline-none"
            />
          </div>
          <p className="text-[11px] text-[#64748B] mt-1">Unique tenant identifier for team invitations and workspace resolution.</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Default Currency</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as 'INR' | 'USD')}
              className="w-full px-3 py-2.5 rounded-xl bg-[#101418] border border-[#222933] text-white text-xs focus:outline-none focus:border-[#10B981] focus:ring-1 focus:ring-[#10B981]"
            >
              <option value="INR">INR (₹) — Indian Rupee (Default)</option>
              <option value="USD">USD ($) — US Dollar</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Operating Timezone</label>
            <select
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-[#101418] border border-[#222933] text-white text-xs focus:outline-none focus:border-[#10B981] focus:ring-1 focus:ring-[#10B981]"
            >
              <option value="Asia/Kolkata (IST +05:30)">Asia/Kolkata (IST +05:30)</option>
              <option value="UTC (GMT +00:00)">UTC (GMT +00:00)</option>
              <option value="America/New_York (EST -05:00)">America/New_York (EST -05:00)</option>
              <option value="America/Los_Angeles (PST -08:00)">America/Los_Angeles (PST -08:00)</option>
              <option value="Europe/London (GMT +00:00)">Europe/London (GMT +00:00)</option>
              <option value="Asia/Singapore (SGT +08:00)">Asia/Singapore (SGT +08:00)</option>
            </select>
          </div>
        </div>

        <div className="pt-2">
          <button
            type="submit"
            onClick={handleSubmit}
            disabled={loading}
            className="w-full py-3 px-4 rounded-xl font-semibold text-xs text-white bg-[#10B981] hover:bg-[#059669] shadow-md shadow-[#10B981]/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {loading ? (
              <span className="inline-block w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
            ) : (
              'Create Workspace & Initialize Owner Access'
            )}
          </button>
        </div>
      </form>
    </div>
  )
}
