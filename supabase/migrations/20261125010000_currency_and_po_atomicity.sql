-- Migration: 20261125010000_currency_and_po_atomicity.sql
-- Description:
-- 1. Adds update_preferred_currency SECURITY DEFINER RPC to safely persist user currency preferences.
-- 2. Adds create_purchase_order_atomic SECURITY DEFINER RPC to ensure parent PO and line items
--    are inserted in a single atomic transaction, preventing orphaned records.

-- ============================================================================
-- 1. FUNCTION: update_preferred_currency
-- ============================================================================
CREATE OR REPLACE FUNCTION public.update_preferred_currency(
    p_business_id UUID,
    p_currency TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_caller_id UUID;
    v_clean_currency TEXT;
BEGIN
    -- 1. Check authentication
    v_caller_id := auth.uid();
    IF v_caller_id IS NULL THEN
        RAISE EXCEPTION 'Unauthenticated: Must be logged in to update preferences';
    END IF;

    -- 2. Validate currency
    v_clean_currency := UPPER(TRIM(p_currency));
    IF v_clean_currency NOT IN ('INR', 'USD') THEN
        RAISE EXCEPTION 'Invalid currency %: Allowed currencies are INR, USD', p_currency;
    END IF;

    -- 3. Verify user is active member of business
    IF NOT EXISTS (
        SELECT 1 FROM public.business_members
        WHERE business_id = p_business_id
          AND user_id = v_caller_id
          AND status = 'active'
    ) THEN
        RAISE EXCEPTION 'Unauthorized: User is not an active member of this business';
    END IF;

    -- 4. Update preference
    UPDATE public.business_members
    SET preferred_currency = v_clean_currency,
        updated_at = pg_catalog.now()
    WHERE business_id = p_business_id
      AND user_id = v_caller_id;

    RETURN jsonb_build_object(
        'success', true,
        'business_id', p_business_id,
        'preferred_currency', v_clean_currency
    );
END;
$$;

REVOKE ALL ON FUNCTION public.update_preferred_currency(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_preferred_currency(UUID, TEXT) TO authenticated;

-- ============================================================================
-- 2. FUNCTION: create_purchase_order_atomic
-- ============================================================================
CREATE OR REPLACE FUNCTION public.create_purchase_order_atomic(
    p_business_id UUID,
    p_po_number TEXT,
    p_notes TEXT,
    p_items JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
    v_po_id UUID;
    v_total_units INTEGER := 0;
    v_subtotal NUMERIC(14, 2) := 0;
    v_item RECORD;
    v_product RECORD;
    v_po_row RECORD;
    v_items_count INTEGER;
BEGIN
    -- 1. Check authentication
    v_caller_id := auth.uid();
    IF v_caller_id IS NULL THEN
        RAISE EXCEPTION 'Unauthenticated: Must be logged in to create purchase orders';
    END IF;

    -- 2. Verify business membership and role (owner, admin, staff)
    SELECT role INTO v_caller_role
    FROM public.business_members
    WHERE business_id = p_business_id
      AND user_id = v_caller_id
      AND status = 'active';

    IF v_caller_role IS NULL THEN
        RAISE EXCEPTION 'Unauthorized: User is not an active member of this business';
    END IF;

    IF v_caller_role NOT IN ('owner', 'admin', 'staff') THEN
        RAISE EXCEPTION 'Forbidden: Role % is not authorized to create purchase orders', v_caller_role;
    END IF;

    -- 3. Verify business is not archived
    IF EXISTS (SELECT 1 FROM public.businesses WHERE id = p_business_id AND is_archived = true) THEN
        RAISE EXCEPTION 'Business is archived; cannot create purchase orders';
    END IF;

    -- 4. Validate items array
    IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'Cannot create purchase order without line items';
    END IF;

    v_items_count := jsonb_array_length(p_items);

    -- 5. Calculate totals and validate each item exists in this business
    FOR v_item IN SELECT * FROM jsonb_to_recordset(p_items) AS (
        product_id UUID,
        suggested_quantity INTEGER,
        unit_cost_inr NUMERIC
    )
    LOOP
        IF v_item.suggested_quantity IS NULL OR v_item.suggested_quantity <= 0 THEN
            RAISE EXCEPTION 'Invalid quantity %: must be greater than 0', v_item.suggested_quantity;
        END IF;

        IF v_item.unit_cost_inr IS NULL OR v_item.unit_cost_inr < 0 THEN
            RAISE EXCEPTION 'Invalid unit cost %: must be non-negative', v_item.unit_cost_inr;
        END IF;

        -- Verify product ownership in this business
        SELECT id, sku, name, current_stock, reorder_level
        INTO v_product
        FROM public.products
        WHERE id = v_item.product_id AND business_id = p_business_id;

        IF v_product.id IS NULL THEN
            RAISE EXCEPTION 'Product % is not registered in this business', v_item.product_id;
        END IF;

        v_total_units := v_total_units + v_item.suggested_quantity;
        v_subtotal := v_subtotal + ROUND(v_item.suggested_quantity * v_item.unit_cost_inr, 2);
    END LOOP;

    -- 6. Insert parent purchase order
    INSERT INTO public.purchase_orders (
        business_id,
        po_number,
        status,
        total_units,
        subtotal_inr,
        currency,
        notes,
        created_by
    ) VALUES (
        p_business_id,
        TRIM(p_po_number),
        'Draft',
        v_total_units,
        v_subtotal,
        'INR',
        NULLIF(TRIM(p_notes), ''),
        v_caller_id
    ) RETURNING * INTO v_po_row;

    v_po_id := v_po_row.id;

    -- 7. Insert line items atomically
    INSERT INTO public.purchase_order_items (
        purchase_order_id,
        business_id,
        product_id,
        sku,
        product_name,
        current_stock_snapshot,
        reorder_point_snapshot,
        suggested_quantity,
        unit_cost_inr
    )
    SELECT
        v_po_id,
        p_business_id,
        p.id,
        p.sku,
        p.name,
        COALESCE(p.current_stock, 0),
        COALESCE(p.reorder_level, 0),
        (item->>'suggested_quantity')::INTEGER,
        ROUND((item->>'unit_cost_inr')::NUMERIC, 2)
    FROM jsonb_array_elements(p_items) AS item
    JOIN public.products p ON p.id = (item->>'product_id')::UUID AND p.business_id = p_business_id;

    -- 8. Return structured result
    RETURN jsonb_build_object(
        'success', true,
        'purchase_order_id', v_po_id,
        'po_number', v_po_row.po_number,
        'total_units', v_total_units,
        'subtotal_inr', v_subtotal,
        'items_count', v_items_count
    );
END;
$$;

REVOKE ALL ON FUNCTION public.create_purchase_order_atomic(UUID, TEXT, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_purchase_order_atomic(UUID, TEXT, TEXT, JSONB) TO authenticated;
