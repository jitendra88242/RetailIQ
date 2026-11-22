'use server'

import { createClient } from '../../utils/supabase/server'
import { getAuthenticatedUser } from '../../lib/auth'

export async function createBusinessAction(formData: FormData) {
  const user = await getAuthenticatedUser('/onboarding')

  // Enforce server-side verified email check
  if (!user.email_confirmed_at) {
    return { error: 'Email verification required. Please verify your email before creating a business.' }
  }

  const name = (formData.get('name') as string)?.trim() || ''
  let slug = (formData.get('slug') as string)?.trim().toLowerCase() || ''
  const currency = (formData.get('currency') as string) || 'INR'

  if (name.length < 2) {
    return { error: 'Business name must be at least 2 characters.' }
  }

  if (!slug) {
    slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  }

  if (!/^[a-z0-9-]+$/.test(slug)) {
    return { error: 'Slug must contain only lowercase alphanumeric characters and hyphens.' }
  }

  if (currency !== 'INR' && currency !== 'USD') {
    return { error: 'Default currency must be INR or USD.' }
  }

  const supabase = await createClient()

  // Guard against duplicate businesses and duplicate Owner memberships
  const { data: existingOwnerMemberships } = await supabase
    .from('business_members')
    .select('business_id')
    .eq('user_id', user.id)
    .eq('role', 'owner')

  if (existingOwnerMemberships && existingOwnerMemberships.length > 0) {
    return { success: true, alreadyExists: true, businessId: existingOwnerMemberships[0].business_id }
  }

  // Invoke the atomic create_business SECURITY DEFINER RPC
  const { data: businessId, error } = await supabase.rpc('create_business', {
    p_name: name,
    p_slug: slug,
    p_default_currency: currency,
  })

  if (error) {
    if (error.message.includes('already owns a business') || error.message.includes('already has an active business membership')) {
      // Race condition / duplicate onboarding: User already owns a business
      const { data: existing } = await supabase
        .from('business_members')
        .select('business_id')
        .eq('user_id', user.id)
        .eq('role', 'owner')
        .limit(1)

      if (existing && existing.length > 0) {
        return { success: true, alreadyExists: true, businessId: existing[0].business_id }
      }
    }
    if (error.message.includes('uq_business_slug')) {
      return { error: 'This organization slug is already in use. Please choose another slug.' }
    }
    return { error: error.message || 'Failed to create business workspace.' }
  }

  return { success: true, businessId }
}
