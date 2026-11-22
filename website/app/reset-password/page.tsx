'use client'

import React, { useState, useEffect, Suspense } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '../../utils/supabase/client'

function ResetPasswordContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const urlError = searchParams.get('error')

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [checkingSession, setCheckingSession] = useState(true)
  const [hasValidSession, setHasValidSession] = useState(false)
  const [errorMsg, setErrorMsg] = useState(urlError || '')
  const [passwordError, setPasswordError] = useState('')
  const [confirmError, setConfirmError] = useState('')
  const [success, setSuccess] = useState(false)

  // Password complexity rules matching Signup page
  const passwordCriteria = [
    { id: 'length', label: 'At least 8 characters', met: password.length >= 8 },
    { id: 'upper', label: 'At least 1 uppercase letter (A-Z)', met: /[A-Z]/.test(password) },
    { id: 'lower', label: 'At least 1 lowercase letter (a-z)', met: /[a-z]/.test(password) },
    { id: 'digit', label: 'At least 1 digit (0-9)', met: /[0-9]/.test(password) },
    { id: 'symbol', label: 'At least 1 special character (!@#$%^&*...)', met: /[!@#$%^&*()_+\-=\[\]{}|;':",./<>?`~\\]/.test(password) },
  ]

  const isPasswordValid = passwordCriteria.every((rule) => rule.met)

  useEffect(() => {
    // If opened on localhost, immediately replace with canonical 127.0.0.1 origin
    // to align with cookies and PKCE storage
    if (typeof window !== 'undefined' && window.location.hostname === 'localhost') {
      window.location.replace(
        `http://127.0.0.1:${window.location.port || '3000'}${window.location.pathname}${window.location.search}${window.location.hash}`
      )
      return
    }

    const supabase = createClient()

    // Check for errors in searchParams or URL hash
    const hash = typeof window !== 'undefined' ? window.location.hash : ''
    const hashParams = new URLSearchParams(hash.replace(/^#/, ''))
    const hashError = hashParams.get('error_description') || hashParams.get('error')
    const effectiveError = urlError || hashError

    if (effectiveError) {
      queueMicrotask(() => {
        setErrorMsg(decodeURIComponent(effectiveError.replace(/\+/g, ' ')))
        setCheckingSession(false)
        setHasValidSession(false)
      })
      return
    }

    let isMounted = true

    const validateSession = async () => {
      try {
        const { data: { session }, error: sessionErr } = await supabase.auth.getSession()
        if (session && !sessionErr) {
          if (isMounted) {
            setHasValidSession(true)
            setCheckingSession(false)
          }
          return
        }

        const { data: { user }, error: userErr } = await supabase.auth.getUser()
        if (user && !userErr) {
          if (isMounted) {
            setHasValidSession(true)
            setCheckingSession(false)
          }
          return
        }
      } catch {
        // Fall through to checkingSession false
      }

      if (isMounted) {
        setCheckingSession(false)
      }
    }

    validateSession()

    // Also listen for PASSWORD_RECOVERY or SIGNED_IN event (for implicit hash handling)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (
        event === 'PASSWORD_RECOVERY' ||
        (session && (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED'))
      ) {
        if (isMounted) {
          setHasValidSession(true)
          setCheckingSession(false)
        }
      }
    })

    return () => {
      isMounted = false
      subscription.unsubscribe()
    }
  }, [urlError])

  const handlePasswordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value
    setPassword(val)
    if (passwordError) {
      const allMet = passwordCriteria.every((rule) => {
        if (rule.id === 'length') return val.length >= 8
        if (rule.id === 'upper') return /[A-Z]/.test(val)
        if (rule.id === 'lower') return /[a-z]/.test(val)
        if (rule.id === 'digit') return /[0-9]/.test(val)
        if (rule.id === 'symbol') return /[!@#$%^&*()_+\-=\[\]{}|;':",./<>?`~\\]/.test(val)
        return false
      })
      if (allMet) setPasswordError('')
    }
    if (confirmPassword && val !== confirmPassword) {
      setConfirmError('Passwords do not match.')
    } else if (confirmPassword && val === confirmPassword) {
      setConfirmError('')
    }
  }

  const handleConfirmChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value
    setConfirmPassword(val)
    if (val && val !== password) {
      setConfirmError('Passwords do not match.')
    } else {
      setConfirmError('')
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg('')
    setPasswordError('')
    setConfirmError('')

    if (!isPasswordValid) {
      setPasswordError('Password does not meet all security requirements.')
      return
    }

    if (password !== confirmPassword) {
      setConfirmError('Passwords do not match.')
      return
    }

    setLoading(true)

    try {
      const supabase = createClient()
      const { error } = await supabase.auth.updateUser({
        password,
      })

      if (error) {
        setErrorMsg(error.message)
        setLoading(false)
        return
      }

      // Explicitly sign out so user signs in cleanly with new credentials
      await supabase.auth.signOut()
      setSuccess(true)
    } catch (err: any) {
      setErrorMsg(err.message || 'An unexpected error occurred.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#0B0F17] text-white flex flex-col justify-center items-center px-4 relative overflow-hidden font-sans py-12">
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
        <h1 className="text-2xl font-bold tracking-tight">Set new password</h1>
        <p className="text-xs text-[#94A3B8] mt-1">Create a strong password for your RetailIQ account</p>
      </div>

      <div className="w-full max-w-md bg-[#111827]/80 backdrop-blur-xl border border-white/[0.08] rounded-2xl p-7 shadow-2xl relative z-10">
        {checkingSession ? (
          <div className="py-8 text-center">
            <div className="inline-block w-6 h-6 border-2 border-white/20 border-t-[#4F7CFF] rounded-full animate-spin mb-3" />
            <p className="text-xs text-[#94A3B8]">Validating recovery session...</p>
          </div>
        ) : success ? (
          <div className="text-center py-4 space-y-4">
            <div className="w-14 h-14 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto text-2xl shadow-lg shadow-emerald-500/10">
              <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h2 className="text-lg font-bold text-white">Password Updated Successfully</h2>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Your password has been securely reset. You can now sign in with your new credentials.
            </p>
            <div className="pt-2">
              <Link
                href="/login"
                className="w-full py-2.5 px-4 rounded-xl font-semibold text-xs text-white bg-gradient-to-r from-[#4F7CFF] to-[#8B5CF6] hover:brightness-110 shadow-lg shadow-[#4F7CFF]/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                Sign In with New Password →
              </Link>
            </div>
          </div>
        ) : !hasValidSession ? (
          <div className="text-center py-4 space-y-4">
            <div className="w-12 h-12 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center mx-auto text-xl">
              ⚠
            </div>
            <h2 className="text-lg font-bold text-white">Invalid or Expired Link</h2>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              This password reset link is invalid, expired, or has already been used. Please request a new link to reset your password.
            </p>
            <div className="pt-2">
              <Link
                href="/forgot-password"
                className="w-full py-2.5 px-4 rounded-xl font-semibold text-xs text-white bg-gradient-to-r from-[#4F7CFF] to-[#8B5CF6] hover:brightness-110 shadow-lg shadow-[#4F7CFF]/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                Request New Reset Link →
              </Link>
            </div>
            <div className="pt-2">
              <Link href="/login" className="text-xs text-[#94A3B8] hover:text-white transition-colors">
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
                <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">New Password</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={handlePasswordChange}
                    placeholder="At least 8 characters"
                    className={`w-full px-3.5 py-2.5 pr-10 rounded-xl bg-[#1A2234] border ${
                      passwordError ? 'border-red-500/60 focus:border-red-500' : 'border-white/[0.08] focus:border-[#4F7CFF]'
                    } text-white text-sm placeholder-[#64748B] focus:outline-none transition-all`}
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
                {passwordError && (
                  <p className="text-[11px] text-red-400 mt-1.5 flex items-center gap-1">
                    <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <span>{passwordError}</span>
                  </p>
                )}

                {/* Real-time Password Requirements Checklist */}
                <div className="mt-2.5 p-3 rounded-xl bg-[#141D33]/60 border border-white/[0.04] space-y-1.5">
                  <div className="text-[10px] uppercase font-semibold text-[#94A3B8] tracking-wider mb-1">
                    Password Requirements:
                  </div>
                  <div className="grid grid-cols-1 gap-1 text-[11px]">
                    {passwordCriteria.map((rule) => (
                      <div
                        key={rule.id}
                        className={`flex items-center gap-2 transition-colors ${
                          rule.met ? 'text-emerald-400' : 'text-[#64748B]'
                        }`}
                      >
                        <span className="w-3.5 text-center font-bold text-xs">
                          {rule.met ? '✓' : '○'}
                        </span>
                        <span>{rule.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Confirm New Password</label>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={handleConfirmChange}
                    placeholder="Repeat new password"
                    className={`w-full px-3.5 py-2.5 pr-10 rounded-xl bg-[#1A2234] border ${
                      confirmError ? 'border-red-500/60 focus:border-red-500' : 'border-white/[0.08] focus:border-[#4F7CFF]'
                    } text-white text-sm placeholder-[#64748B] focus:outline-none transition-all`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-white transition-colors p-1 rounded-md focus:outline-none"
                  >
                    {showConfirmPassword ? (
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
                {confirmError && (
                  <p className="text-[11px] text-red-400 mt-1.5 flex items-center gap-1">
                    <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <span>{confirmError}</span>
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-xl font-semibold text-xs text-white bg-gradient-to-r from-[#4F7CFF] to-[#8B5CF6] hover:brightness-110 shadow-lg shadow-[#4F7CFF]/25 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {loading ? (
                  <span className="inline-block w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                ) : (
                  'Update Password'
                )}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  )
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0B0F17]" />}>
      <ResetPasswordContent />
    </Suspense>
  )
}
