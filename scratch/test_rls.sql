-- Test RLS for jbc8712@gmail.com
\echo '=== Testing RLS for jbc8712@gmail.com (9c9fff69-2555-4268-a2b6-cfe4dac9868c) ==='
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '9c9fff69-2555-4268-a2b6-cfe4dac9868c', true);
SELECT auth.uid() as current_uid;
SELECT id, business_id, user_id, role FROM public.business_members;
SELECT id, name, slug FROM public.businesses;

-- Test joined query used in lib/auth.ts and onboarding/page.tsx
SELECT bm.business_id, bm.role, b.id as b_id, b.name as b_name, b.slug as b_slug
FROM public.business_members bm
LEFT JOIN public.businesses b ON bm.business_id = b.id
WHERE bm.user_id = '9c9fff69-2555-4268-a2b6-cfe4dac9868c';

RESET ROLE;

-- Test RLS for jbc8824238426@gmail.com
\echo '=== Testing RLS for jbc8824238426@gmail.com (98081637-6f5b-4f8a-852c-f8eb9180a1c8) ==='
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '98081637-6f5b-4f8a-852c-f8eb9180a1c8', true);
SELECT auth.uid() as current_uid;
SELECT id, business_id, user_id, role FROM public.business_members;
SELECT id, name, slug FROM public.businesses;

RESET ROLE;
