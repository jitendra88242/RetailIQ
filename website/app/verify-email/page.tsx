'use client'

import React, { useState, Suspense } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'

function VerifyEmailContent() {
  const searchParams = useSearchParams()
  const isVerified = searchParams.get('verified') === 'true'
  const urlError = searchParams.get('error')
  const emailParam = searchParams.get('email') || ''

  const [email, setEmail] = useState(emailParam)
  const [resending, setResending] = useState(false)
  const [statusMsg, setStatusMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState(urlError || '')

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email) {
      setErrorMsg('Please enter your email address.')
      return
    }
    setResending(true)
    setStatusMsg('')
    setErrorMsg('')

    try {
      const formData = new FormData()
      formData.append('email', email)
      const res = await fetch('/auth/resend', {
        method: 'POST',
        body: formData,
      })
      const data = await res.json()
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to resend verification email.')
      } else {
        setStatusMsg('A fresh verification link has been sent!')
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Network error.')
    } finally {
      setResending(false)
    }
  }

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
      </div>

      <div className="w-full max-w-md bg-[#111827]/80 backdrop-blur-xl border border-white/[0.08] rounded-2xl p-7 shadow-2xl relative z-10 text-center">
        {isVerified ? (
          <div className="py-2 space-y-4">
            <div className="w-14 h-14 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto text-2xl shadow-lg shadow-emerald-500/10">
              <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white">Email Verified Successfully</h1>
              <p className="text-xs text-[#94A3B8] leading-relaxed mt-2">
                Your email address has been verified. You can now sign in with your credentials to access your account and workspace.
              </p>
            </div>

            <div className="pt-2">
              <Link
                href="/login"
                className="w-full py-2.5 px-4 rounded-xl font-semibold text-xs text-white bg-gradient-to-r from-[#4F7CFF] to-[#8B5CF6] hover:brightness-110 shadow-lg shadow-[#4F7CFF]/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                Go to Sign In →
              </Link>
            </div>

            <div className="pt-3 border-t border-white/[0.06] text-xs text-[#94A3B8]">
              <Link href="/" className="hover:text-white transition-colors">
                ← Back to Home
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="w-12 h-12 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center mx-auto text-xl mb-4">
              ✉
            </div>
            <h1 className="text-xl font-bold tracking-tight mb-2">Email Verification Required</h1>
            <p className="text-xs text-[#94A3B8] leading-relaxed mb-6">
              Security policy mandates that your email address must be verified before you can create or access a business organization.
            </p>

            {statusMsg && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs">
                {statusMsg}
              </div>
            )}

            {errorMsg && (
              <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs flex items-start gap-2 text-left">
                <svg className="w-4 h-4 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="p-3.5 rounded-xl bg-[#1A2234] border border-white/[0.06] text-xs text-left mb-6 space-y-2">
              <div className="font-semibold text-white flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#5EEAD4] animate-pulse" />
                Local Development Testing (Mailpit)
              </div>
              <p className="text-[#94A3B8] text-[11px] leading-relaxed">
                All verification emails sent by the local Supabase engine are captured locally. Open Mailpit to click the confirmation link:
              </p>
              <a
                href="http://127.0.0.1:54324"
                target="_blank"
                rel="noreferrer"
                className="inline-block text-[#60A5FA] hover:text-white font-medium underline text-xs pt-1"
              >
                Open Mailpit (http://127.0.0.1:54324) →
              </a>
            </div>

            <form onSubmit={handleResend} className="space-y-3">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="your-email@example.com"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A2234] border border-white/[0.08] text-white text-xs placeholder-[#64748B] focus:outline-none focus:border-[#4F7CFF]"
              />
              <button
                type="submit"
                disabled={resending}
                className="w-full py-2.5 px-4 rounded-xl font-semibold text-xs text-white bg-gradient-to-r from-[#4F7CFF] to-[#8B5CF6] hover:brightness-110 shadow-lg shadow-[#4F7CFF]/25 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {resending ? 'Sending...' : 'Resend Verification Email'}
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-white/[0.06] text-xs text-[#94A3B8] flex justify-between">
              <Link href="/login" className="hover:text-white">
                ← Back to Sign In
              </Link>
              <Link href="/demo" className="text-[#5EEAD4] hover:underline">
                Try Demo Mode →
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0B0F17]" />}>
      <VerifyEmailContent />
    </Suspense>
  )
}
