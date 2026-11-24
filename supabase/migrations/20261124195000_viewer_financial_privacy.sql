-- =============================================================================
-- RETAILIQ SECURITY FIX: VIEWER FINANCIAL DATA ACCESS
-- Forward-only migration. Does not delete or rewrite business data.
-- =============================================================================

BEGIN;

-- 1. Sales rows contain unit prices and generated revenue totals.
-- Viewers are intentionally denied sales-table/view access. Owner/Admin/Staff
-- retain the existing access pattern.
DROP POLICY IF EXISTS "sales_select_member" ON public.sales;
CREATE POLICY "sales_select_operator"
ON public.sales FOR SELECT
TO authenticated
USING (
    public.get_user_business_role(business_id) IN ('owner', 'admin', 'staff')
);

-- 2. Purchase orders and their line items contain financial totals/unit costs.
DROP POLICY IF EXISTS "po_select_member" ON public.purchase_orders;
CREATE POLICY "po_select_operator"
ON public.purchase_orders FOR SELECT
TO authenticated
USING (
    public.get_user_business_role(business_id) IN ('owner', 'admin', 'staff')
);

DROP POLICY IF EXISTS "po_items_select_member" ON public.purchase_order_items;
CREATE POLICY "po_items_select_operator"
ON public.purchase_order_items FOR SELECT
TO authenticated
USING (
    public.get_user_business_role(business_id) IN ('owner', 'admin', 'staff')
);

-- 3. Move authentication, business-state and role checks ahead of the
-- idempotency lookup. SECURITY DEFINER must not reveal cached import metadata
-- to a non-member who knows a business ID and idempotency key.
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

    -- Lock and validate the business before any idempotency lookup.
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

    -- Membership and role validation must precede cached-result access.
    SELECT role INTO v_caller_role
    FROM public.business_members
    WHERE business_id = p_business_id AND user_id = v_user_id;

    IF v_caller_role IS NULL OR v_caller_role NOT IN ('owner', 'admin', 'staff') THEN
        RAISE EXCEPTION 'Unauthorized: Insufficient privileges to import sales.' USING ERRCODE = '42501';
    END IF;

    -- Clean idempotency key only after authorization.
    v_clean_key := NULLIF(pg_catalog.btrim(COALESCE(p_idempotency_key, '')), '');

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

    IF p_sales IS NULL OR pg_catalog.jsonb_array_length(p_sales) = 0 THEN
        RAISE EXCEPTION 'Sales data array is empty or null.' USING ERRCODE = '22023';
    END IF;

    -- Process each sale in the batch.
    FOR v_sale IN SELECT * FROM pg_catalog.jsonb_array_elements(p_sales)
    LOOP
        v_product_id := (v_sale.value->>'product_id')::UUID;
        v_qty := (v_sale.value->>'quantity')::INTEGER;
        v_unit_price := (v_sale.value->>'unit_price_inr')::NUMERIC(12, 2);
        v_sale_date := (v_sale.value->>'sale_date')::DATE;
        v_channel := COALESCE(v_sale.value->>'channel', 'In-Store');
        v_notes := v_sale.value->>'notes';

        IF v_qty IS NULL OR v_qty <= 0 THEN
            RAISE EXCEPTION 'Invalid quantity % for product %. Must be positive.', v_qty, v_product_id USING ERRCODE = '22023';
        END IF;

        IF v_unit_price IS NULL OR v_unit_price < 0 THEN
            RAISE EXCEPTION 'Invalid unit price % for product %. Must be non-negative.', v_unit_price, v_product_id USING ERRCODE = '22023';
        END IF;

        SELECT EXISTS (
            SELECT 1 FROM public.products
            WHERE id = v_product_id AND business_id = p_business_id
        ) INTO v_product_exists;

        IF NOT v_product_exists THEN
            RAISE EXCEPTION 'Product % not found in business %.', v_product_id, p_business_id USING ERRCODE = '02000';
        END IF;

        INSERT INTO public.sales (
            business_id, product_id, sale_date, quantity, unit_price_inr,
            channel, notes, created_by
        ) VALUES (
            p_business_id, v_product_id, v_sale_date, v_qty, v_unit_price,
            v_channel, v_notes, v_user_id
        );

        v_inserted_count := v_inserted_count + 1;
    END LOOP;

    -- Aggregate and apply optional stock deductions atomically.
    IF p_deduct_stock THEN
        FOR v_sale IN
            SELECT (elem->>'product_id')::UUID AS pid,
                   SUM((elem->>'quantity')::INTEGER) AS total_qty
            FROM pg_catalog.jsonb_array_elements(p_sales) AS elem
            GROUP BY 1
        LOOP
            UPDATE public.products
            SET current_stock = CASE
                    WHEN current_stock - v_sale.total_qty < 0 THEN 0
                    ELSE current_stock - v_sale.total_qty
                END,
                updated_at = pg_catalog.now()
            WHERE id = v_sale.pid AND business_id = p_business_id;
        END LOOP;
    END IF;

    IF v_clean_key IS NOT NULL THEN
        INSERT INTO public.sales_import_batches (
            business_id, idempotency_key, imported_count, deducted_stock, created_by
        ) VALUES (
            p_business_id, v_clean_key, v_inserted_count, p_deduct_stock, v_user_id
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

COMMIT;
