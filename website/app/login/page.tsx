'use client'

import React, { useState, Suspense } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '../../utils/supabase/client'
import { isSafeInternalRedirect } from '../../lib/security'

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const redirectPath = searchParams.get('redirect') || ''
  const urlError = searchParams.get('error')
  const isVerified = searchParams.get('verified') === 'true'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState(urlError || '')
  const [successMsg, setSuccessMsg] = useState(
    isVerified ? 'Email verified successfully! Please sign in to continue.' : ''
  )

  const handleLogin = async (e?: React.FormEvent | React.MouseEvent) => {
    if (e) {
      e.preventDefault()
    }
    setLoading(true)
    setErrorMsg('')
    setSuccessMsg('')

    const cleanEmail = email.trim()

    try {
      const supabase = createClient()
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      })

      if (error) {
        if (error.message.toLowerCase().includes('email not confirmed')) {
          router.push(`/verify-email?email=${encodeURIComponent(cleanEmail)}`)
          return
        }
        if (error.message.toLowerCase().includes('invalid login credentials')) {
          setErrorMsg('Invalid email or password. Please verify your credentials.')
          setLoading(false)
          return
        }
        setErrorMsg(error.message)
        setLoading(false)
        return
      }

      if (data?.user) {
        // Query user's business memberships to route appropriately:
        // - If user has no business membership -> /onboarding
        // - If user already has a business membership -> /dashboard (or requested redirectPath)
        const { data: memberships, error: memberError } = await supabase
          .from('business_members')
          .select('business_id')
          .eq('user_id', data.user.id)
          .limit(1)

        if (memberError) {
          console.error('Failed to lookup business memberships:', memberError)
          setErrorMsg('Failed to verify business membership. Please try again.')
          setLoading(false)
          return
        }

        const hasBusiness = memberships && memberships.length > 0
        let targetPath = '/dashboard'

        if (!hasBusiness) {
          targetPath = '/onboarding'
        } else if (redirectPath && isSafeInternalRedirect(redirectPath)) {
          targetPath = redirectPath
        }

        window.location.href = targetPath
      }
    } catch (err: any) {
      if (err.message?.includes('Failed to fetch') || err.message?.includes('NetworkError')) {
        setErrorMsg('Unable to connect to local authentication server (127.0.0.1:54321). Please ensure local Supabase services are running.')
      } else {
        setErrorMsg(err.message || 'An unexpected error occurred.')
      }
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#0C0E12] text-white flex flex-col justify-center items-center px-4 relative overflow-hidden font-sans">
      {/* Background glow effects */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[300px] bg-gradient-to-tr from-[#10B981]/5 to-[#059669]/5 rounded-full blur-[140px] pointer-events-none" />

      {/* Brand Header */}
      <div className="mb-8 text-center relative z-10">
        <Link href="/" className="inline-flex items-center gap-2 mb-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[#10B981] to-[#059669] flex items-center justify-center font-black text-white text-base shadow-lg shadow-[#10B981]/20">
            R
          </div>
          <span className="text-xl font-bold tracking-tight text-white">RetailIQ</span>
          <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/25">
            SaaS
          </span>
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">Sign in to your account</h1>
        <p className="text-xs text-[#94A3B8] mt-1">Multi-tenant AI forecasting & inventory intelligence</p>
      </div>

      {/* Login Card */}
      <div className="w-full max-w-md bg-[#14181D] backdrop-blur-xl border border-[#222933] rounded-2xl p-7 shadow-2xl relative z-10">
        {successMsg && (
          <div className="mb-5 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs flex items-start gap-2">
            <svg className="w-4 h-4 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
            <span>{successMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div className="mb-5 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs flex items-start gap-2">
            <svg className="w-4 h-4 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleLogin} action="#" className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Email address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#101418] border border-[#222933] text-white text-sm placeholder-[#64748B] focus:outline-none focus:border-[#10B981] focus:ring-1 focus:ring-[#10B981] transition-all"
            />
          </div>

          <div>
            <div className="flex justify-between items-center mb-1.5">
              <label className="block text-xs font-medium text-[#94A3B8]">Password</label>
              <Link
                href="/forgot-password"
                className="text-xs text-[#10B981] hover:text-white transition-colors"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-[#101418] border border-[#222933] text-white text-sm placeholder-[#64748B] focus:outline-none focus:border-[#10B981] focus:ring-1 focus:ring-[#10B981] transition-all"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-white transition-colors p-1 rounded-md focus:outline-none"
              >
                {showPassword ? (
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18" />
                  </svg>
                ) : (
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                  </svg>
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            onClick={handleLogin}
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-xl font-semibold text-xs text-white bg-[#10B981] hover:bg-[#059669] shadow-md shadow-[#10B981]/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {loading ? (
              <span className="inline-block w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
            ) : (
              'Sign In'
            )}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-[#222933] text-center text-xs text-[#94A3B8] space-y-3">
          <p>
            Don&apos;t have an account?{' '}
            <Link href="/signup" className="text-[#10B981] font-medium hover:underline">
              Create account
            </Link>
          </p>
          <div className="pt-2">
            <Link
              href="/demo"
              className="inline-flex items-center gap-1.5 text-xs text-[#94A3B8] hover:text-white px-3 py-1.5 rounded-lg bg-white/[0.03] border border-[#222933] hover:border-white/10 transition-all"
            >
              <span>Explore Interactive Demo Mode</span>
              <span className="text-[10px] text-[#34D399] bg-[#10B981]/10 px-1.5 py-0.5 rounded font-mono">Offline</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0C0E12]" />}>
      <LoginForm />
    </Suspense>
  )
}
