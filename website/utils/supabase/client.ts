import { createBrowserClient } from '@supabase/ssr'

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )
}

/**
 * Returns the canonical auth callback URL for Supabase Auth redirects.
 * Ensures the origin matches Supabase's configured GOTRUE_SITE_URL (http://127.0.0.1:3000),
 * preventing GoTrue from rejecting localhost:3000 and falling back to site root.
 */
export function getAuthCallbackUrl(nextPath?: string): string {
  let origin = 'http://127.0.0.1:3000'
  if (typeof window !== 'undefined' && window.location.origin) {
    if (window.location.hostname === 'localhost') {
      origin = `${window.location.protocol}//127.0.0.1:${window.location.port || '3000'}`
    } else {
      origin = window.location.origin
    }
  }
  const url = new URL('/auth/callback', origin)
  if (nextPath) {
    url.searchParams.set('next', nextPath)
  }
  return url.toString()
}

