import { createClient } from '../../../utils/supabase/server'
import { NextResponse, type NextRequest } from 'next/server'
import { cookies } from 'next/headers'
import { getTrustedCanonicalOrigin } from '../../../lib/security'

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url)
  const code = requestUrl.searchParams.get('code')
  const rawNext = requestUrl.searchParams.get('next')
  let next = rawNext ? decodeURIComponent(rawNext) : null
  if (next?.startsWith('/reset-password') || rawNext?.startsWith('/reset-password')) {
    next = '/reset-password'
  }

  // Enforces trusted canonical origin (uses configured NEXT_PUBLIC_SITE_URL or verified request origin)
  function getCanonicalOrigin(req: NextRequest): string {
    // Local dev: stay on the exact host the browser used (localhost vs 127.0.0.1 have separate cookies)
    if (process.env.NODE_ENV !== 'production') {
      const hostHeader = req.headers.get('host') || ''
      if (/^(localhost|127\.0\.0\.1):\d+$/.test(hostHeader)) return `http://${hostHeader}`
    }
    const trusted = getTrustedCanonicalOrigin(req)
    if (trusted) return trusted
    if (process.env.NODE_ENV === 'production') {
      return req.nextUrl.origin
    }
    return 'http://127.0.0.1:3000'
  }

  const origin = getCanonicalOrigin(request)

  if (code) {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) {
      // 1. Password Reset / Recovery Flow:
      // Preserve the active session so the user can call supabase.auth.updateUser({ password }) at /reset-password
      if (next === '/reset-password') {
        const resetUrl = new URL('/reset-password', origin)
        const response = NextResponse.redirect(resetUrl)

        // Explicitly attach exchanged session cookies to redirect response
        const cookieStore = await cookies()
        cookieStore.getAll().forEach((cookie) => {
          response.cookies.set(cookie.name, cookie.value)
        })

        return response
      }

      // 2. Email Confirmation Flow:
      // Signup → Email Confirmation → Login → Business Onboarding → Dashboard
      // Explicitly sign out the exchanged session so the user signs in with credentials at /login
      await supabase.auth.signOut()

      const verifyUrl = new URL('/verify-email?verified=true', origin)
      const response = NextResponse.redirect(verifyUrl)

      // Ensure any session cookies set during exchangeCodeForSession are deleted
      request.cookies.getAll().forEach((cookie) => {
        if (cookie.name.includes('-auth-token') || cookie.name.startsWith('sb-')) {
          response.cookies.delete(cookie.name)
        }
      })

      return response
    }
  }

  // Handle errors gracefully based on flow
  if (next === '/reset-password') {
    const errorDescription =
      requestUrl.searchParams.get('error_description') ||
      requestUrl.searchParams.get('error') ||
      'Invalid or expired password reset link'
    const resetUrl = new URL('/reset-password', origin)
    resetUrl.searchParams.set('error', errorDescription)
    return NextResponse.redirect(resetUrl)
  }

  // Return the user to verify-email with error state
  return NextResponse.redirect(
    new URL('/verify-email?error=Invalid+or+expired+verification+link', origin)
  )
}

