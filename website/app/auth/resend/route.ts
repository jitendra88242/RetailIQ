import { createClient } from '../../../utils/supabase/server'
import { NextResponse, type NextRequest } from 'next/server'
import { getTrustedCanonicalOrigin } from '../../../lib/security'

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData()
    const email = formData.get('email') as string

    if (!email) {
      return NextResponse.json({ error: 'Email is required' }, { status: 400 })
    }

    const origin = getTrustedCanonicalOrigin(request)
    const supabase = await createClient()
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: {
        emailRedirectTo: `${origin}/auth/callback`,
      },
    })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ success: true, message: 'Verification email resent successfully' })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Internal error' }, { status: 500 })
  }
}
