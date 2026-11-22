import { createClient } from '../utils/supabase/server'
import { redirect } from 'next/navigation'
import type { User } from '@supabase/supabase-js'

export type MemberRole = 'owner' | 'admin' | 'staff' | 'viewer'

export interface BusinessSummary {
  id: string
  name: string
  slug: string
  default_currency: 'INR' | 'USD'
  is_archived: boolean
}

export interface UserBusinessContext {
  user: User
  business: BusinessSummary
  role: MemberRole
  preferred_currency: 'INR' | 'USD'
  allBusinesses: { business: BusinessSummary; role: MemberRole }[]
}

/**
 * Returns the authenticated Supabase user or redirects to /login.
 */
export async function getAuthenticatedUser(redirectPath: string = '/dashboard'): Promise<User> {
  const supabase = await createClient()
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  if (error || !user) {
    redirect(`/login?redirect=${encodeURIComponent(redirectPath)}`)
  }

  if (!user.email_confirmed_at) {
    redirect(`/verify-email?email=${encodeURIComponent(user.email || '')}`)
  }

  return user
}

/**
 * Resolves the verified multi-tenant context from the database for the current user.
 * If user has no business, redirects to /onboarding.
 * Validates that any requested businessId is legitimately owned/joined by this user.
 */
export async function getUserBusinessContext(
  requestedBusinessId?: string | null
): Promise<UserBusinessContext> {
  const user = await getAuthenticatedUser()
  const supabase = await createClient()

  // Query all active memberships for this user
  const { data: memberships, error } = await supabase
    .from('business_members')
    .select(`
      business_id,
      role,
      preferred_currency,
      businesses (
        id,
        name,
        slug,
        default_currency,
        is_archived
      )
    `)
    .eq('user_id', user.id)

  if (error) {
    console.error('Failed to fetch memberships:', error)
    throw new Error(`Failed to load business memberships: ${error.message}`)
  }

  if (!memberships || memberships.length === 0) {
    redirect('/onboarding')
  }

  // Format list of all businesses the user belongs to (filter out null/inaccessible joined records)
  const allBusinesses = memberships
    .filter((m: any) => m.businesses !== null)
    .map((m: any) => ({
      business: m.businesses as BusinessSummary,
      role: m.role as MemberRole,
    }))

  if (allBusinesses.length === 0) {
    redirect('/onboarding')
  }

  // Determine active business: requestedBusinessId if member, else first valid active business
  let activeMembership = memberships.find(
    (m: any) => m.business_id === requestedBusinessId && m.businesses !== null
  )
  if (!activeMembership) {
    activeMembership = memberships.find((m: any) => m.businesses !== null)
  }

  if (!activeMembership) {
    redirect('/onboarding')
  }

  const business = (activeMembership as any).businesses as BusinessSummary
  const role = activeMembership.role as MemberRole
  const preferred_currency = (activeMembership.preferred_currency || business.default_currency || 'INR') as 'INR' | 'USD'

  return {
    user,
    business,
    role,
    preferred_currency,
    allBusinesses,
  }
}

/**
 * Ensures the caller holds an authorized role in the target business.
 */
export async function requireBusinessRole(
  businessId: string,
  allowedRoles: MemberRole[]
): Promise<{ user: User; role: MemberRole }> {
  const user = await getAuthenticatedUser()
  const supabase = await createClient()

  const { data: roleData, error } = await supabase.rpc('get_user_business_role', {
    target_business_id: businessId,
  })

  if (error || !roleData) {
    throw new Error('Unauthorized: You are not a member of this business.')
  }

  const role = roleData as MemberRole
  if (!allowedRoles.includes(role)) {
    throw new Error(`Unauthorized: Role '${role}' lacks permission for this operation.`)
  }

  return { user, role }
}
