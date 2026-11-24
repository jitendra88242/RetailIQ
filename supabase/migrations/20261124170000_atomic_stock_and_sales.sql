-- =============================================================================
-- RETAILIQ PRODUCTION SECURITY REMEDIATION PHASE 1: ATOMIC STOCK & SALES
-- Migration: 20261124170000_atomic_stock_and_sales.sql
-- =============================================================================

-- 1. ATOMIC STOCK DEDUCTION RPC
-- Eliminates Check-Then-Act / Lost Update race conditions (CWE-362)
-- Enforces:
--   a) Authenticated user
--   b) Business existence and write-lock (not archived)
--   c) Business membership with role in ('owner', 'admin', 'staff')
--   d) Positive deduction quantity (> 0)
--   e) Product ownership by target business
--   f) Atomic update with floor at 0 (GREATEST(0, current_stock - p_quantity))
CREATE OR REPLACE FUNCTION public.deduct_product_stock(
    p_business_id UUID,
    p_product_id UUID,
    p_quantity INTEGER
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_caller_role TEXT;
    v_is_archived BOOLEAN;
    v_new_stock INTEGER;
BEGIN
    -- 1. Authentication check
    IF (SELECT auth.uid()) IS NULL THEN
        RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '28000';
    END IF;

    -- 2. Business write lock check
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

    -- 3. Membership & Role validation
    SELECT role INTO v_caller_role
    FROM public.business_members
    WHERE business_id = p_business_id AND user_id = (SELECT auth.uid());

    IF v_caller_role IS NULL THEN
        RAISE EXCEPTION 'Unauthorized: User is not a member of business %.', p_business_id USING ERRCODE = '42501';
    END IF;

    IF v_caller_role NOT IN ('owner', 'admin', 'staff') THEN
        RAISE EXCEPTION 'Unauthorized: Role % lacks permission to modify inventory.', v_caller_role USING ERRCODE = '42501';
    END IF;

    -- 4. Quantity validation
    IF p_quantity IS NULL OR p_quantity <= 0 THEN
        RAISE EXCEPTION 'Deduction quantity must be a positive integer. Received: %.', p_quantity USING ERRCODE = '22023';
    END IF;

    -- 5. Atomic Update with row-level locking
    UPDATE public.products
    SET current_stock = CASE WHEN current_stock - p_quantity < 0 THEN 0 ELSE current_stock - p_quantity END,
        updated_at = pg_catalog.now()
    WHERE id = p_product_id AND business_id = p_business_id
    RETURNING current_stock INTO v_new_stock;

    IF v_new_stock IS NULL THEN
        RAISE EXCEPTION 'Product % not found in business %.', p_product_id, p_business_id USING ERRCODE = '02000';
    END IF;

    RETURN v_new_stock;
END;
$$;

ALTER FUNCTION public.deduct_product_stock(UUID, UUID, INTEGER) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.deduct_product_stock(UUID, UUID, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.deduct_product_stock(UUID, UUID, INTEGER) TO authenticated;

-- 2. ATOMIC SALES BATCH IMPORT RPC
-- Executes batch sales insertion and optional inventory deduction inside a single
-- atomic PostgreSQL transaction. Guarantees all-or-nothing atomicity and prevents
-- partial import failure duplicates.
CREATE OR REPLACE FUNCTION public.import_sales_batch(
    p_business_id UUID,
    p_sales JSONB,
    p_deduct_stock BOOLEAN DEFAULT false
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
BEGIN
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '28000';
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

    RETURN pg_catalog.jsonb_build_object(
        'success', true,
        'imported_count', v_inserted_count
    );
END;
$$;

ALTER FUNCTION public.import_sales_batch(UUID, JSONB, BOOLEAN) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.import_sales_batch(UUID, JSONB, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_sales_batch(UUID, JSONB, BOOLEAN) TO authenticated;

NOTIFY pgrst, 'reload schema';
