CREATE OR REPLACE FUNCTION public.create_business(
    p_name TEXT,
    p_slug TEXT,
    p_default_currency TEXT DEFAULT 'INR'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $func$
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

    -- Check if user already belongs to any business (onboarding invariant: onboarding creates user's initial business)
    IF EXISTS (
        SELECT 1 FROM public.business_members WHERE user_id = v_user_id
    ) THEN
        RAISE EXCEPTION 'User already has an active business membership.' USING ERRCODE = '23505';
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
$func$;

ALTER FUNCTION public.create_business(TEXT, TEXT, TEXT) OWNER TO postgres;
GRANT EXECUTE ON FUNCTION public.create_business(TEXT, TEXT, TEXT) TO authenticated;
