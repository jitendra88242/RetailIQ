import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function updateSession(request: NextRequest) {
  // Canonicalize localhost:3000 to 127.0.0.1:3000 in local development
  // to avoid origin/cookie segregation between localhost and 127.0.0.1
  const host = request.headers.get('host') || ''
  if (host.startsWith('localhost:3000')) {
    const canonicalUrl = request.nextUrl.clone()
    canonicalUrl.hostname = '127.0.0.1'
    return NextResponse.redirect(canonicalUrl)
  }

  let supabaseResponse = NextResponse.next({
    request,
  })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // Refresh user session by calling getUser()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const pathname = request.nextUrl.pathname

  // 0. If an authentication exchange code lands on the site root (/), forward it to /auth/callback
  // so PKCE session exchange and post-verification routing execute properly
  if (pathname === '/' && request.nextUrl.searchParams.has('code')) {
    const callbackUrl = request.nextUrl.clone()
    callbackUrl.pathname = '/auth/callback'
    return NextResponse.redirect(callbackUrl)
  }

  // 1. Unauthenticated users accessing protected routes (/dashboard or /onboarding) must be redirected to /login
  if (!user && (pathname.startsWith('/dashboard') || pathname.startsWith('/onboarding'))) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    url.searchParams.set('redirect', pathname)
    return NextResponse.redirect(url)
  }

  // 2. Unverified authenticated users accessing /dashboard or /onboarding must be redirected to /verify-email
  if (user && !user.email_confirmed_at && (pathname.startsWith('/dashboard') || pathname.startsWith('/onboarding'))) {
    const url = request.nextUrl.clone()
    url.pathname = '/verify-email'
    url.searchParams.set('email', user.email || '')
    return NextResponse.redirect(url)
  }

  // 3. Authenticated verified users accessing /login or /signup can be redirected to /dashboard
  // (which will forward to /onboarding if user has no business, or /dashboard if they do)
  if (user && user.email_confirmed_at && (pathname === '/login' || pathname === '/signup')) {
    const url = request.nextUrl.clone()
    url.pathname = '/dashboard'
    return NextResponse.redirect(url)
  }

  return supabaseResponse
}
