-- Migration: 20261118014500_create_business_owner_invariant.sql
-- Description: Update create_business to enforce ownership invariant:
-- 1. A user who already has a membership with role = 'owner' cannot create another business.
-- 2. A user whose existing memberships are exclusively admin, staff, or viewer must be allowed to create their own business.
-- 3. Users can belong to multiple businesses.
-- 4. No global UNIQUE constraint on business_members.user_id.
-- 5. Preserves per-user transaction-level advisory lock and atomic business + owner membership creation.

CREATE OR REPLACE FUNCTION public.create_business(
    p_name TEXT,
    p_slug TEXT,
    p_default_currency TEXT DEFAULT 'INR'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id UUID;
    v_business_id UUID;
    v_clean_name TEXT;
    v_clean_slug TEXT;
BEGIN
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required to create a business.' USING ERRCODE = '28000';
    END IF;

    -- Concurrency Control: Acquire transaction-level advisory lock per user to serialize concurrent business creation attempts
    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtext('create_business'),
        pg_catalog.hashtext(v_user_id::text)
    );

    -- Ownership Invariant: A user who already owns a business cannot create another business.
    -- Users who are exclusively admin, staff, or viewer in other businesses are permitted.
    IF EXISTS (
        SELECT 1
        FROM public.business_members
        WHERE user_id = v_user_id
          AND role = 'owner'
    ) THEN
        RAISE EXCEPTION 'User already owns a business.'
            USING ERRCODE = '23505';
    END IF;

    v_clean_name := trim(p_name);
    v_clean_slug := lower(trim(p_slug));

    IF char_length(v_clean_name) < 2 THEN
        RAISE EXCEPTION 'Business name must be at least 2 characters.' USING ERRCODE = '22023';
    END IF;

    IF v_clean_slug !~* '^[a-z0-9-]+$' THEN
        RAISE EXCEPTION 'Invalid slug format. Use lowercase alphanumeric and hyphens.' USING ERRCODE = '22023';
    END IF;

    IF p_default_currency NOT IN ('INR', 'USD') THEN
        RAISE EXCEPTION 'Invalid default currency: %. Supported: INR, USD.', p_default_currency USING ERRCODE = '22023';
    END IF;

    -- Atomic Insert: Business + Initial Owner Membership
    INSERT INTO public.businesses (name, slug, default_currency)
    VALUES (v_clean_name, v_clean_slug, p_default_currency)
    RETURNING id INTO v_business_id;

    INSERT INTO public.business_members (business_id, user_id, role)
    VALUES (v_business_id, v_user_id, 'owner');

    RETURN v_business_id;
END;
$$;

ALTER FUNCTION public.create_business(TEXT, TEXT, TEXT) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.create_business(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_business(TEXT, TEXT, TEXT) TO authenticated;
