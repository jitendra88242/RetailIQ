'use client'

import React, { useState, useEffect, Suspense } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { createClient, getAuthCallbackUrl } from '../../utils/supabase/client'

const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/

function ForgotPasswordContent() {
  const searchParams = useSearchParams()
  const initialEmail = searchParams.get('email') || ''

  const [email, setEmail] = useState(initialEmail)
  const [emailError, setEmailError] = useState('')
  const [loading, setLoading] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [isLocalDev, setIsLocalDev] = useState(false)

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' && typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
      setIsLocalDev(true)
    }
  }, [])

  const validateEmailFormat = (val: string): string => {
    const trimmed = val.trim()
    if (!trimmed) {
      return 'Email address is required.'
    }
    if (!EMAIL_REGEX.test(trimmed)) {
      return 'Please enter a valid email address (e.g. name@domain.com).'
    }
    return ''
  }

  const handleEmailChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setEmail(e.target.value)
    if (emailError) {
      setEmailError(validateEmailFormat(e.target.value))
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg('')

    const cleanEmail = email.trim()
    const validation = validateEmailFormat(cleanEmail)
    if (validation) {
      setEmailError(validation)
      return
    }

    setLoading(true)

    try {
      const supabase = createClient()
      const redirectTo = getAuthCallbackUrl('/reset-password')

      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo,
      })

      if (error) {
        // Handle rate limiting or server configuration errors, but do not leak user existence
        if (error.message.toLowerCase().includes('rate limit')) {
          setErrorMsg('Too many requests. Please wait a few moments before trying again.')
          setLoading(false)
          return
        }
      }

      // Always show submitted state to protect user privacy (prevent email enumeration)
      setSubmitted(true)
    } catch (err: any) {
      if (err.message?.includes('Failed to fetch') || err.message?.includes('NetworkError')) {
        setErrorMsg('Unable to connect to local authentication server (127.0.0.1:54321). Please ensure local Supabase services are running.')
      } else {
        setErrorMsg(err.message || 'An unexpected error occurred. Please try again.')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#0C0E12] text-white flex flex-col justify-center items-center px-4 relative overflow-hidden font-sans">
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
        <h1 className="text-2xl font-bold tracking-tight">Reset your password</h1>
        <p className="text-xs text-[#94A3B8] mt-1">We will send a recovery link to your registered email</p>
      </div>

      <div className="w-full max-w-md bg-[#14181D] backdrop-blur-xl border border-[#222933] rounded-2xl p-7 shadow-2xl relative z-10">
        {submitted ? (
          <div className="text-center py-3 space-y-4">
            <div className="w-12 h-12 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto text-xl">
              ✓
            </div>
            <h2 className="text-lg font-bold text-white">Recovery Link Sent</h2>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              If an account is associated with <strong className="text-white">{email.trim()}</strong>, you will receive an email with instructions to reset your password.
            </p>
            {isLocalDev && (
              <div className="p-3.5 rounded-xl bg-[#101418] border border-[#222933] text-xs text-left space-y-1.5">
                <div className="font-semibold text-white flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#10B981] animate-pulse" />
                  Local Development Testing
                </div>
                <p className="text-[#94A3B8] text-[11px] leading-relaxed">
                  Check local mail in Mailpit to access your recovery link:
                </p>
                <a
                  href="http://127.0.0.1:54324"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block text-[#10B981] hover:text-white font-medium underline text-xs pt-1"
                >
                  Open Mailpit (http://127.0.0.1:54324) →
                </a>
              </div>
            )}

            <div className="pt-2">
              <Link
                href="/login"
                className="inline-block px-5 py-2.5 rounded-xl text-xs font-semibold text-white bg-white/10 hover:bg-white/15 transition-all"
              >
                ← Back to Sign In
              </Link>
            </div>
          </div>
        ) : (
          <>
            {errorMsg && (
              <div className="mb-5 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs flex items-start gap-2">
                <svg className="w-4 h-4 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Registered Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={handleEmailChange}
                  placeholder="name@company.com"
                  className={`w-full px-3.5 py-2.5 rounded-xl bg-[#101418] border ${
                    emailError ? 'border-red-500/60 focus:border-red-500' : 'border-[#222933] focus:border-[#10B981] focus:ring-1 focus:ring-[#10B981]'
                  } text-white text-sm placeholder-[#64748B] focus:outline-none transition-all`}
                />
                {emailError && (
                  <p className="text-[11px] text-red-400 mt-1.5 flex items-center gap-1">
                    <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <span>{emailError}</span>
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-xl font-semibold text-xs text-white bg-[#10B981] hover:bg-[#059669] shadow-md shadow-[#10B981]/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {loading ? (
                  <span className="inline-block w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                ) : (
                  'Send Recovery Link'
                )}
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-[#222933] text-center text-xs text-[#94A3B8]">
              Remember your password?{' '}
              <Link href="/login" className="text-[#10B981] font-medium hover:underline">
                Sign in
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0C0E12]" />}>
      <ForgotPasswordContent />
    </Suspense>
  )
}
