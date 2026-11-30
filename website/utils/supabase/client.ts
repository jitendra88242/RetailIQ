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
  let origin = process.env.NEXT_PUBLIC_SITE_URL || ''
  if (typeof window !== 'undefined' && window.location.origin) {
    // Always use the browser's own origin so the PKCE code-verifier cookie set at signup
    // is sent back to the callback (localhost and 127.0.0.1 are different cookie origins).
    origin = window.location.origin
  } else if (!origin) {
    origin = 'http://127.0.0.1:3000'
  }
  const url = new URL('/auth/callback', origin)
  if (nextPath) {
    url.searchParams.set('next', nextPath)
  }
  return url.toString()
}

