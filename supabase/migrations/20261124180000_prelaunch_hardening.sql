-- =============================================================================
-- RETAILIQ PRE-LAUNCH HARDENING: ATOMIC MANUAL SALE & CSV IDEMPOTENCY
-- Migration: 20261124180000_prelaunch_hardening.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. BATCH IMPORT IDEMPOTENCY LOG TABLE
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sales_import_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    idempotency_key TEXT NOT NULL,
    imported_count INTEGER NOT NULL,
    deducted_stock BOOLEAN NOT NULL DEFAULT false,
    created_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    CONSTRAINT uq_sales_import_batch_key UNIQUE (business_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_sales_import_batches_lookup 
ON public.sales_import_batches (business_id, idempotency_key);

ALTER TABLE public.sales_import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_import_batches FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sales_import_batches_select" ON public.sales_import_batches;
CREATE POLICY "sales_import_batches_select"
ON public.sales_import_batches FOR SELECT
TO authenticated
USING (public.get_user_business_role(business_id) IS NOT NULL);

DROP POLICY IF EXISTS "sales_import_batches_insert" ON public.sales_import_batches;
CREATE POLICY "sales_import_batches_insert"
ON public.sales_import_batches FOR INSERT
TO authenticated
WITH CHECK (
    public.get_user_business_role(business_id) IN ('owner', 'admin', 'staff')
    AND (SELECT NOT is_archived FROM public.businesses WHERE id = business_id)
);

-- -----------------------------------------------------------------------------
-- 2. DEDICATED ATOMIC MANUAL SALE RPC
-- -----------------------------------------------------------------------------
-- Wraps sale creation and optional stock deduction in a single database transaction.
-- Guarantees atomicity and eliminates partial failure / orphaned sale risks.
CREATE OR REPLACE FUNCTION public.record_sale_transaction(
    p_business_id UUID,
    p_product_id UUID,
    p_sale_date DATE,
    p_quantity INTEGER,
    p_unit_price NUMERIC(12, 2),
    p_channel TEXT DEFAULT 'In-Store',
    p_notes TEXT DEFAULT NULL,
    p_deduct_stock BOOLEAN DEFAULT true
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id UUID;
    v_caller_role TEXT;
    v_is_archived BOOLEAN;
    v_product_exists BOOLEAN;
    v_sale_id UUID;
    v_channel TEXT;
    v_new_stock INTEGER := NULL;
BEGIN
    -- 1. Authentication
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '28000';
    END IF;

    -- 2. Business Write Lock Check
    SELECT is_archived INTO v_is_archived
    FROM public.businesses
    WHERE id = p_business_id
    FOR SHARE;

    IF v_is_archived IS NULL THEN
        RAISE EXCEPTION 'Business % not found.', p_business_id USING ERRCODE = '02000';
    END IF;

    IF v_is_archived IS TRUE THEN
        RAISE EXCEPTION 'Operation rejected: Business is archived.' USING ERRCODE = '23514';
    END IF;

    -- 3. Membership & Role Validation
    SELECT role INTO v_caller_role
    FROM public.business_members
    WHERE business_id = p_business_id AND user_id = v_user_id;

    IF v_caller_role IS NULL THEN
        RAISE EXCEPTION 'Unauthorized: User is not a member of business %.', p_business_id USING ERRCODE = '42501';
    END IF;

    IF v_caller_role NOT IN ('owner', 'admin', 'staff') THEN
        RAISE EXCEPTION 'Unauthorized: Role % lacks permission to record sales.', v_caller_role USING ERRCODE = '42501';
    END IF;

    -- 4. Parameter Validation
    IF p_quantity IS NULL OR p_quantity <= 0 THEN
        RAISE EXCEPTION 'Sale quantity must be a positive integer. Received: %.', p_quantity USING ERRCODE = '22023';
    END IF;

    IF p_unit_price IS NULL OR p_unit_price < 0 THEN
        RAISE EXCEPTION 'Sale unit price must be non-negative. Received: %.', p_unit_price USING ERRCODE = '22023';
    END IF;

    v_channel := COALESCE(p_channel, 'In-Store');
    IF v_channel NOT IN ('In-Store', 'Online', 'Wholesale', 'Other') THEN
        v_channel := 'In-Store';
    END IF;

    -- 5. Product Existence & Ownership Validation
    SELECT EXISTS (
        SELECT 1 FROM public.products
        WHERE id = p_product_id AND business_id = p_business_id
    ) INTO v_product_exists;

    IF NOT v_product_exists THEN
        RAISE EXCEPTION 'Product % not found in business %.', p_product_id, p_business_id USING ERRCODE = '02000';
    END IF;

    -- 6. Insert Sale Record
    INSERT INTO public.sales (
        business_id,
        product_id,
        sale_date,
        quantity,
        unit_price_inr,
        channel,
        notes,
        created_by
    ) VALUES (
        p_business_id,
        p_product_id,
        COALESCE(p_sale_date, CURRENT_DATE),
        p_quantity,
        p_unit_price,
        v_channel,
        p_notes,
        v_user_id
    ) RETURNING id INTO v_sale_id;

    -- 7. Atomic Stock Deduction (if requested)
    IF p_deduct_stock IS TRUE THEN
        UPDATE public.products
        SET current_stock = CASE WHEN current_stock - p_quantity < 0 THEN 0 ELSE current_stock - p_quantity END,
            updated_at = pg_catalog.now()
        WHERE id = p_product_id AND business_id = p_business_id
        RETURNING current_stock INTO v_new_stock;
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'success', true,
        'sale_id', v_sale_id,
        'new_stock', v_new_stock,
        'deducted_stock', p_deduct_stock
    );
END;
$$;

ALTER FUNCTION public.record_sale_transaction(UUID, UUID, DATE, INTEGER, NUMERIC(12, 2), TEXT, TEXT, BOOLEAN) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.record_sale_transaction(UUID, UUID, DATE, INTEGER, NUMERIC(12, 2), TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_sale_transaction(UUID, UUID, DATE, INTEGER, NUMERIC(12, 2), TEXT, TEXT, BOOLEAN) TO authenticated;

-- -----------------------------------------------------------------------------
-- 3. HARDENED BATCH IMPORT RPC WITH IDEMPOTENCY
-- -----------------------------------------------------------------------------
-- Drop legacy 3-parameter overload to prevent PostgREST PGRST203 ambiguous resolution
DROP FUNCTION IF EXISTS public.import_sales_batch(UUID, JSONB, BOOLEAN);

CREATE OR REPLACE FUNCTION public.import_sales_batch(
    p_business_id UUID,
    p_sales JSONB,
    p_deduct_stock BOOLEAN DEFAULT false,
    p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id UUID;
    v_caller_role TEXT;
    v_is_archived BOOLEAN;
    v_sale RECORD;
    v_inserted_count INTEGER := 0;
    v_product_exists BOOLEAN;
    v_qty INTEGER;
    v_unit_price NUMERIC(12, 2);
    v_sale_date DATE;
    v_channel TEXT;
    v_notes TEXT;
    v_product_id UUID;
    v_clean_key TEXT;
    v_existing_count INTEGER;
BEGIN
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '28000';
    END IF;

    -- Clean idempotency key
    v_clean_key := NULLIF(pg_catalog.btrim(COALESCE(p_idempotency_key, '')), '');

    -- Idempotency check: if already processed, return cached success without duplicate insert or deduction
    IF v_clean_key IS NOT NULL THEN
        SELECT imported_count INTO v_existing_count
        FROM public.sales_import_batches
        WHERE business_id = p_business_id AND idempotency_key = v_clean_key;

        IF v_existing_count IS NOT NULL THEN
            RETURN pg_catalog.jsonb_build_object(
                'success', true,
                'imported_count', v_existing_count,
                'idempotent_replay', true
            );
        END IF;
    END IF;

    -- Lock parent business row
    SELECT is_archived INTO v_is_archived
    FROM public.businesses
    WHERE id = p_business_id
    FOR SHARE;

    IF v_is_archived IS NULL THEN
        RAISE EXCEPTION 'Business % not found.', p_business_id USING ERRCODE = '02000';
    END IF;

    IF v_is_archived IS TRUE THEN
        RAISE EXCEPTION 'Operation rejected: Business is archived.' USING ERRCODE = '23514';
    END IF;

    -- Membership check
    SELECT role INTO v_caller_role
    FROM public.business_members
    WHERE business_id = p_business_id AND user_id = v_user_id;

    IF v_caller_role IS NULL OR v_caller_role NOT IN ('owner', 'admin', 'staff') THEN
        RAISE EXCEPTION 'Unauthorized: Insufficient privileges to import sales.' USING ERRCODE = '42501';
    END IF;

    IF p_sales IS NULL OR pg_catalog.jsonb_array_length(p_sales) = 0 THEN
        RAISE EXCEPTION 'Sales data array is empty or null.' USING ERRCODE = '22023';
    END IF;

    -- Process each sale in the batch
    FOR v_sale IN SELECT * FROM pg_catalog.jsonb_array_elements(p_sales)
    LOOP
        v_product_id := (v_sale.value->>'product_id')::UUID;
        v_qty := (v_sale.value->>'quantity')::INTEGER;
        v_unit_price := (v_sale.value->>'unit_price_inr')::NUMERIC(12, 2);
        v_sale_date := (v_sale.value->>'sale_date')::DATE;
        v_channel := COALESCE(v_sale.value->>'channel', 'In-Store');
        v_notes := v_sale.value->>'notes';

        IF v_qty <= 0 THEN
            RAISE EXCEPTION 'Invalid quantity % for product %. Must be positive.', v_qty, v_product_id USING ERRCODE = '22023';
        END IF;

        IF v_unit_price < 0 THEN
            RAISE EXCEPTION 'Invalid unit price % for product %. Must be non-negative.', v_unit_price, v_product_id USING ERRCODE = '22023';
        END IF;

        -- Verify product belongs to business
        SELECT EXISTS (
            SELECT 1 FROM public.products
            WHERE id = v_product_id AND business_id = p_business_id
        ) INTO v_product_exists;

        IF NOT v_product_exists THEN
            RAISE EXCEPTION 'Product % not found in business %.', v_product_id, p_business_id USING ERRCODE = '02000';
        END IF;

        -- Insert sale record
        INSERT INTO public.sales (
            business_id,
            product_id,
            sale_date,
            quantity,
            unit_price_inr,
            channel,
            notes,
            created_by
        ) VALUES (
            p_business_id,
            v_product_id,
            v_sale_date,
            v_qty,
            v_unit_price,
            v_channel,
            v_notes,
            v_user_id
        );

        v_inserted_count := v_inserted_count + 1;
    END LOOP;

    -- If stock deduction is requested, deduct atomically aggregated by product
    IF p_deduct_stock THEN
        FOR v_sale IN 
            SELECT (elem->>'product_id')::UUID AS pid, SUM((elem->>'quantity')::INTEGER) AS total_qty
            FROM pg_catalog.jsonb_array_elements(p_sales) AS elem
            GROUP BY 1
        LOOP
            UPDATE public.products
            SET current_stock = CASE WHEN current_stock - v_sale.total_qty < 0 THEN 0 ELSE current_stock - v_sale.total_qty END,
                updated_at = pg_catalog.now()
            WHERE id = v_sale.pid AND business_id = p_business_id;
        END LOOP;
    END IF;

    -- Log idempotency key to prevent duplicate replays
    IF v_clean_key IS NOT NULL THEN
        INSERT INTO public.sales_import_batches (
            business_id,
            idempotency_key,
            imported_count,
            deducted_stock,
            created_by
        ) VALUES (
            p_business_id,
            v_clean_key,
            v_inserted_count,
            p_deduct_stock,
            v_user_id
        );
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'success', true,
        'imported_count', v_inserted_count,
        'idempotent_replay', false
    );
END;
$$;

ALTER FUNCTION public.import_sales_batch(UUID, JSONB, BOOLEAN, TEXT) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.import_sales_batch(UUID, JSONB, BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_sales_batch(UUID, JSONB, BOOLEAN, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
