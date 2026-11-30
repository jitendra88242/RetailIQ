import { createClient } from '../../../utils/supabase/server'
import { NextResponse, type NextRequest } from 'next/server'

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  await supabase.auth.signOut()

  const response = NextResponse.redirect(new URL('/login', request.url), {
    status: 302,
  })

  // Explicitly delete all Supabase auth token cookies and chunks from the response
  request.cookies.getAll().forEach((cookie) => {
    if (cookie.name.includes('-auth-token') || cookie.name.startsWith('sb-')) {
      response.cookies.delete(cookie.name)
    }
  })

  return response
}

export async function GET(request: NextRequest) {
  return POST(request)
}
