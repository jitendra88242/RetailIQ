'use client'

import React, { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient, getAuthCallbackUrl } from '../../utils/supabase/client'

// RFC 5322-compliant general email regex accepting all standard domains (Gmail, Outlook, Yahoo, custom, etc.)
const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/

export default function SignupPage() {
  const router = useRouter()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [fullNameError, setFullNameError] = useState('')
  const [emailError, setEmailError] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [confirmError, setConfirmError] = useState('')
  const [success, setSuccess] = useState(false)
  const [submittedEmail, setSubmittedEmail] = useState('')
  const [isLocalDev, setIsLocalDev] = useState(false)

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' && typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
      setIsLocalDev(true)
    }
  }, [])

  // Password complexity rules
  const passwordCriteria = [
    { id: 'length', label: 'At least 8 characters', met: password.length >= 8 },
    { id: 'upper', label: 'At least 1 uppercase letter (A-Z)', met: /[A-Z]/.test(password) },
    { id: 'lower', label: 'At least 1 lowercase letter (a-z)', met: /[a-z]/.test(password) },
    { id: 'digit', label: 'At least 1 digit (0-9)', met: /[0-9]/.test(password) },
    { id: 'symbol', label: 'At least 1 special character (!@#$%^&*...)', met: /[!@#$%^&*()_+\-=\[\]{}|;':",./<>?`~\\]/.test(password) },
  ]

  const isPasswordValid = passwordCriteria.every((rule) => rule.met)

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
    const val = e.target.value
    setEmail(val)
    if (emailError) {
      setEmailError(validateEmailFormat(val))
    }
  }

  const handleEmailBlur = () => {
    if (email.length > 0) {
      setEmailError(validateEmailFormat(email))
    }
  }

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

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault()
    console.log('[SIGNUP] handleSignup called with:', { fullName, email, passwordLen: password.length, confirmPasswordLen: confirmPassword.length })
    setErrorMsg('')
    setFullNameError('')
    setEmailError('')
    setPasswordError('')
    setConfirmError('')

    const cleanName = fullName.trim()
    if (!cleanName) {
      console.log('[SIGNUP] validation error: cleanName is empty')
      setFullNameError('Full name is required.')
      return
    }
    if (cleanName.length < 2) {
      setFullNameError('Full name must be at least 2 characters.')
      return
    }

    const cleanEmail = email.trim()
    const emailValidation = validateEmailFormat(cleanEmail)
    if (emailValidation) {
      setEmailError(emailValidation)
      return
    }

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
      console.log('[SIGNUP] calling supabase.auth.signUp...', cleanEmail)
      const supabase = createClient()
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: {
            full_name: cleanName,
          },
          emailRedirectTo: getAuthCallbackUrl(),
        },
      })
      console.log('[SIGNUP] signUp completed:', { user: data?.user?.id, identities: data?.user?.identities?.length, error })

      if (error) {
        if (
          error.message.toLowerCase().includes('already registered') ||
          error.message.toLowerCase().includes('already exists') ||
          (error as any).status === 422
        ) {
          const duplicateMsg = 'An account with this email already exists. Please sign in or reset your password.'
          setEmailError(duplicateMsg)
          setErrorMsg(duplicateMsg)
        } else {
          setErrorMsg(error.message)
        }
        setLoading(false)
        return
      }

      // Supabase GoTrue returns empty identities array when user already exists (enumeration prevention)
      if (data?.user && (!data.user.identities || data.user.identities.length === 0)) {
        const duplicateMsg = 'An account with this email already exists. Please sign in or reset your password.'
        setEmailError(duplicateMsg)
        setErrorMsg(duplicateMsg)
        setLoading(false)
        return
      }

      setSubmittedEmail(cleanEmail)

      // Strictly enforce the flow: Signup → Email Confirmation → Login → Onboarding
      // New users must not be redirected directly to onboarding before confirming their email
      setSuccess(true)
    } catch (err: any) {
      console.error('[SIGNUP] caught exception:', err)
      if (
        err.message?.toLowerCase().includes('already registered') ||
        err.message?.toLowerCase().includes('already exists')
      ) {
        const duplicateMsg = 'An account with this email already exists. Please sign in or reset your password.'
        setEmailError(duplicateMsg)
        setErrorMsg(duplicateMsg)
      } else if (err.message?.includes('Failed to fetch') || err.message?.includes('NetworkError')) {
        setErrorMsg('Unable to connect to local authentication server (127.0.0.1:54321). Please ensure local Supabase services are running.')
      } else {
        setErrorMsg(err.message || 'An unexpected error occurred.')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#0C0E12] text-white flex flex-col justify-center items-center px-4 relative overflow-hidden font-sans py-12">
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[300px] bg-gradient-to-tr from-[#10B981]/5 to-[#059669]/5 rounded-full blur-[140px] pointer-events-none" />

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
        <h1 className="text-2xl font-bold tracking-tight">Create your account</h1>
        <p className="text-xs text-[#94A3B8] mt-1">Start managing multi-tenant demand and replenishment</p>
      </div>

      <div className="w-full max-w-md bg-[#14181D] backdrop-blur-xl border border-[#222933] rounded-2xl p-7 shadow-2xl relative z-10">
        {success ? (
          <div className="text-center py-4 space-y-4">
            <div className="w-12 h-12 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto text-xl">
              ✓
            </div>
            <h2 className="text-lg font-bold text-white">Verification Email Sent</h2>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              We&apos;ve sent a verification link to <strong className="text-white">{submittedEmail || email}</strong>.
              Please check your inbox and click the confirmation link to activate your account.
            </p>
            {isLocalDev && (
              <div className="p-3 rounded-xl bg-[#101418] border border-[#222933] text-xs text-[#10B981]">
                Local Development: View incoming mail in{' '}
                <a
                  href="http://127.0.0.1:54324"
                  target="_blank"
                  rel="noreferrer"
                  className="underline font-semibold text-white hover:text-[#34D399]"
                >
                  Mailpit (Port 54324)
                </a>
              </div>
            )}
            <div className="pt-2">
              <Link
                href="/login"
                className="inline-block px-5 py-2 rounded-xl text-xs font-semibold text-white bg-white/10 hover:bg-white/15 transition-all"
              >
                Back to Sign In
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

            <form onSubmit={handleSignup} className="space-y-4" noValidate>
              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value)
                    if (fullNameError) setFullNameError('')
                  }}
                  placeholder="Jane Doe"
                  className={`w-full px-3.5 py-2.5 rounded-xl bg-[#101418] border ${
                    fullNameError ? 'border-red-500/60 focus:border-red-500' : 'border-[#222933] focus:border-[#10B981] focus:ring-1 focus:ring-[#10B981]'
                  } text-white text-sm placeholder-[#64748B] focus:outline-none transition-all`}
                />
                {fullNameError && (
                  <p className="text-[11px] text-red-400 mt-1.5 flex items-center gap-1">
                    <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <span>{fullNameError}</span>
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Email address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={handleEmailChange}
                  onBlur={handleEmailBlur}
                  placeholder="jane@retailer.com"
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

              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Password</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={handlePasswordChange}
                    placeholder="At least 8 characters"
                    className={`w-full px-3.5 py-2.5 pr-10 rounded-xl bg-[#101418] border ${
                      passwordError ? 'border-red-500/60 focus:border-red-500' : 'border-[#222933] focus:border-[#10B981] focus:ring-1 focus:ring-[#10B981]'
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
                <div className="mt-2.5 p-3 rounded-xl bg-[#101418] border border-white/[0.04] space-y-1.5">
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
                <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Confirm Password</label>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={handleConfirmChange}
                    placeholder="Repeat password"
                    className={`w-full px-3.5 py-2.5 pr-10 rounded-xl bg-[#101418] border ${
                      confirmError ? 'border-red-500/60 focus:border-red-500' : 'border-[#222933] focus:border-[#10B981] focus:ring-1 focus:ring-[#10B981]'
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
                className="w-full py-2.5 px-4 rounded-xl font-semibold text-xs text-white bg-[#10B981] hover:bg-[#059669] shadow-md shadow-[#10B981]/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {loading ? (
                  <span className="inline-block w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                ) : (
                  'Create Account'
                )}
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-[#222933] text-center text-xs text-[#94A3B8]">
              Already have an account?{' '}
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
