-- =============================================================================
-- RETAILIQ PRE-LAUNCH REMEDIATION: TENANT INTEGRITY & ATOMICITY
-- Migration: 20261124190000_tenant_integrity_and_atomicity.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. PURCHASE ORDER TENANT INTEGRITY ENFORCEMENT
-- -----------------------------------------------------------------------------

-- Step 1.1: Verify no existing cross-tenant purchase_order_items exist before applying constraints
DO $$
DECLARE
    v_violations INTEGER;
BEGIN
    SELECT COUNT(*) INTO v_violations
    FROM public.purchase_order_items poi
    JOIN public.purchase_orders po ON poi.purchase_order_id = po.id
    WHERE poi.business_id <> po.business_id;

    IF v_violations > 0 THEN
        RAISE EXCEPTION 'Cannot add composite tenant constraint: % cross-business purchase_order_items exist in database.', v_violations
            USING ERRCODE = '23503';
    END IF;
END $$;

-- Step 1.2: Add unique constraint on parent table purchase_orders(id, business_id)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'uq_purchase_orders_id_business'
    ) THEN
        ALTER TABLE public.purchase_orders
        ADD CONSTRAINT uq_purchase_orders_id_business UNIQUE (id, business_id);
    END IF;
END $$;

-- Step 1.3: Add composite foreign key constraint on purchase_order_items
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_po_items_po_business'
    ) THEN
        ALTER TABLE public.purchase_order_items
        ADD CONSTRAINT fk_po_items_po_business
        FOREIGN KEY (purchase_order_id, business_id)
        REFERENCES public.purchase_orders(id, business_id)
        ON DELETE CASCADE;
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2. PURCHASE ORDER STATUS CONCURRENCY RPCS
-- -----------------------------------------------------------------------------

-- 2.1 Atomic Purchase Order Confirmation RPC
CREATE OR REPLACE FUNCTION public.confirm_purchase_order(
    p_business_id UUID,
    p_po_id UUID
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
    v_current_status TEXT;
    v_po_number TEXT;
    v_updated_id UUID;
BEGIN
    -- Authentication check
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '28000';
    END IF;

    -- Business write lock check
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

    -- Role validation (Owner or Admin)
    SELECT role INTO v_caller_role
    FROM public.business_members
    WHERE business_id = p_business_id AND user_id = v_user_id;

    IF v_caller_role IS NULL OR v_caller_role NOT IN ('owner', 'admin') THEN
        RAISE EXCEPTION 'Unauthorized: Only Owner or Admin can confirm purchase orders.' USING ERRCODE = '42501';
    END IF;

    -- Atomic status transition conditional on Draft status
    UPDATE public.purchase_orders
    SET status = 'Confirmed',
        confirmed_at = pg_catalog.now(),
        updated_at = pg_catalog.now()
    WHERE id = p_po_id
      AND business_id = p_business_id
      AND status = 'Draft'
    RETURNING id, po_number INTO v_updated_id, v_po_number;

    -- If no row was updated, inspect why and provide deterministic failure
    IF v_updated_id IS NULL THEN
        SELECT status, po_number INTO v_current_status, v_po_number
        FROM public.purchase_orders
        WHERE id = p_po_id AND business_id = p_business_id;

        IF v_current_status IS NULL THEN
            RAISE EXCEPTION 'Purchase order % not found.', p_po_id USING ERRCODE = '02000';
        ELSIF v_current_status = 'Confirmed' THEN
            RAISE EXCEPTION 'Purchase order % is already confirmed.', v_po_number USING ERRCODE = '23505';
        ELSIF v_current_status = 'Cancelled' THEN
            RAISE EXCEPTION 'Cannot confirm cancelled purchase order %.', v_po_number USING ERRCODE = '23514';
        ELSE
            RAISE EXCEPTION 'Purchase order % cannot be confirmed from status %.', v_po_number, v_current_status USING ERRCODE = '23514';
        END IF;
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'success', true,
        'po_id', v_updated_id,
        'po_number', v_po_number,
        'status', 'Confirmed'
    );
END;
$$;

ALTER FUNCTION public.confirm_purchase_order(UUID, UUID) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.confirm_purchase_order(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_purchase_order(UUID, UUID) TO authenticated;

-- 2.2 Atomic Purchase Order Cancellation RPC
CREATE OR REPLACE FUNCTION public.cancel_purchase_order(
    p_business_id UUID,
    p_po_id UUID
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
    v_current_status TEXT;
    v_po_number TEXT;
    v_updated_id UUID;
BEGIN
    -- Authentication check
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '28000';
    END IF;

    -- Business write lock check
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

    -- Role validation (Owner or Admin)
    SELECT role INTO v_caller_role
    FROM public.business_members
    WHERE business_id = p_business_id AND user_id = v_user_id;

    IF v_caller_role IS NULL OR v_caller_role NOT IN ('owner', 'admin') THEN
        RAISE EXCEPTION 'Unauthorized: Only Owner or Admin can cancel purchase orders.' USING ERRCODE = '42501';
    END IF;

    -- Atomic status transition conditional on NOT Cancelled
    UPDATE public.purchase_orders
    SET status = 'Cancelled',
        cancelled_at = pg_catalog.now(),
        updated_at = pg_catalog.now()
    WHERE id = p_po_id
      AND business_id = p_business_id
      AND status <> 'Cancelled'
    RETURNING id, po_number INTO v_updated_id, v_po_number;

    -- If no row was updated, inspect why
    IF v_updated_id IS NULL THEN
        SELECT status, po_number INTO v_current_status, v_po_number
        FROM public.purchase_orders
        WHERE id = p_po_id AND business_id = p_business_id;

        IF v_current_status IS NULL THEN
            RAISE EXCEPTION 'Purchase order % not found.', p_po_id USING ERRCODE = '02000';
        ELSIF v_current_status = 'Cancelled' THEN
            RAISE EXCEPTION 'Purchase order % is already cancelled.', v_po_number USING ERRCODE = '23505';
        ELSE
            RAISE EXCEPTION 'Purchase order % cannot be cancelled from status %.', v_po_number, v_current_status USING ERRCODE = '23514';
        END IF;
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'success', true,
        'po_id', v_updated_id,
        'po_number', v_po_number,
        'status', 'Cancelled'
    );
END;
$$;

ALTER FUNCTION public.cancel_purchase_order(UUID, UUID) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.cancel_purchase_order(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_purchase_order(UUID, UUID) TO authenticated;

-- -----------------------------------------------------------------------------
-- 3. PRODUCT AND COST ATOMICITY RPCS
-- -----------------------------------------------------------------------------

-- 3.1 Create Product with Cost (Single Transaction)
CREATE OR REPLACE FUNCTION public.create_product_with_cost(
    p_business_id UUID,
    p_sku TEXT,
    p_name TEXT,
    p_category TEXT,
    p_base_price_inr NUMERIC(12, 2),
    p_cost_inr NUMERIC(12, 2),
    p_current_stock INTEGER,
    p_reorder_level INTEGER,
    p_lead_time_days INTEGER DEFAULT 7,
    p_description TEXT DEFAULT NULL,
    p_supplier_name TEXT DEFAULT NULL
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
    v_product_id UUID;
    v_clean_sku TEXT;
    v_clean_name TEXT;
    v_clean_category TEXT;
    v_lead_time INTEGER;
    v_velocity NUMERIC(10, 2);
    v_safety INTEGER;
BEGIN
    -- Authentication check
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '28000';
    END IF;

    -- Business write lock check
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

    -- Role validation (Owner, Admin, or Staff)
    SELECT role INTO v_caller_role
    FROM public.business_members
    WHERE business_id = p_business_id AND user_id = v_user_id;

    IF v_caller_role IS NULL OR v_caller_role NOT IN ('owner', 'admin', 'staff') THEN
        RAISE EXCEPTION 'Unauthorized: Role % lacks permission to create products.', v_caller_role USING ERRCODE = '42501';
    END IF;

    -- Input sanitization and validation
    v_clean_sku := pg_catalog.upper(pg_catalog.btrim(COALESCE(p_sku, '')));
    v_clean_name := pg_catalog.btrim(COALESCE(p_name, ''));
    v_clean_category := pg_catalog.btrim(COALESCE(p_category, ''));

    IF v_clean_sku = '' THEN
        RAISE EXCEPTION 'Product SKU cannot be empty.' USING ERRCODE = '22023';
    END IF;

    IF v_clean_name = '' THEN
        RAISE EXCEPTION 'Product name cannot be empty.' USING ERRCODE = '22023';
    END IF;

    IF p_base_price_inr IS NULL OR p_base_price_inr < 0 THEN
        RAISE EXCEPTION 'Base price must be a non-negative number.' USING ERRCODE = '22023';
    END IF;

    IF p_cost_inr IS NULL OR p_cost_inr < 0 THEN
        RAISE EXCEPTION 'Cost must be a non-negative number.' USING ERRCODE = '22023';
    END IF;

    IF p_current_stock IS NULL OR p_current_stock < 0 THEN
        RAISE EXCEPTION 'Current stock must be a non-negative integer.' USING ERRCODE = '22023';
    END IF;

    IF p_reorder_level IS NULL OR p_reorder_level < 0 THEN
        RAISE EXCEPTION 'Reorder level must be a non-negative integer.' USING ERRCODE = '22023';
    END IF;

    v_lead_time := COALESCE(p_lead_time_days, 7);
    IF v_lead_time <= 0 THEN
        v_lead_time := 7;
    END IF;

    v_velocity := pg_catalog.round(p_reorder_level * 1.2);
    v_safety := pg_catalog.round(p_reorder_level * 0.4);

    -- Step 1: Insert Product
    INSERT INTO public.products (
        business_id,
        sku,
        name,
        category,
        base_price_inr,
        current_stock,
        reorder_level,
        lead_time_days,
        velocity_14d,
        safety_stock,
        description,
        supplier_name,
        created_at,
        updated_at
    ) VALUES (
        p_business_id,
        v_clean_sku,
        v_clean_name,
        v_clean_category,
        p_base_price_inr,
        p_current_stock,
        p_reorder_level,
        v_lead_time,
        v_velocity,
        v_safety,
        NULLIF(pg_catalog.btrim(COALESCE(p_description, '')), ''),
        NULLIF(pg_catalog.btrim(COALESCE(p_supplier_name, '')), ''),
        pg_catalog.now(),
        pg_catalog.now()
    ) RETURNING id INTO v_product_id;

    -- Step 2: Insert Product Cost (Same Transaction)
    INSERT INTO public.product_costs (
        product_id,
        business_id,
        cost_inr,
        updated_by,
        updated_at
    ) VALUES (
        v_product_id,
        p_business_id,
        p_cost_inr,
        v_user_id,
        pg_catalog.now()
    );

    RETURN pg_catalog.jsonb_build_object(
        'success', true,
        'product_id', v_product_id
    );
END;
$$;

ALTER FUNCTION public.create_product_with_cost(UUID, TEXT, TEXT, TEXT, NUMERIC(12, 2), NUMERIC(12, 2), INTEGER, INTEGER, INTEGER, TEXT, TEXT) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.create_product_with_cost(UUID, TEXT, TEXT, TEXT, NUMERIC(12, 2), NUMERIC(12, 2), INTEGER, INTEGER, INTEGER, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_product_with_cost(UUID, TEXT, TEXT, TEXT, NUMERIC(12, 2), NUMERIC(12, 2), INTEGER, INTEGER, INTEGER, TEXT, TEXT) TO authenticated;

-- 3.2 Update Product with Cost (Single Transaction)
CREATE OR REPLACE FUNCTION public.update_product_with_cost(
    p_business_id UUID,
    p_product_id UUID,
    p_sku TEXT,
    p_name TEXT,
    p_category TEXT,
    p_base_price_inr NUMERIC(12, 2),
    p_cost_inr NUMERIC(12, 2) DEFAULT NULL,
    p_current_stock INTEGER DEFAULT NULL,
    p_reorder_level INTEGER DEFAULT NULL,
    p_lead_time_days INTEGER DEFAULT 7,
    p_description TEXT DEFAULT NULL,
    p_supplier_name TEXT DEFAULT NULL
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
    v_clean_sku TEXT;
    v_clean_name TEXT;
    v_clean_category TEXT;
    v_lead_time INTEGER;
    v_velocity NUMERIC(10, 2);
    v_safety INTEGER;
    v_updated_id UUID;
BEGIN
    -- Authentication check
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '28000';
    END IF;

    -- Business write lock check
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

    -- Role validation (Owner, Admin, or Staff)
    SELECT role INTO v_caller_role
    FROM public.business_members
    WHERE business_id = p_business_id AND user_id = v_user_id;

    IF v_caller_role IS NULL OR v_caller_role NOT IN ('owner', 'admin', 'staff') THEN
        RAISE EXCEPTION 'Unauthorized: Role % lacks permission to update products.', v_caller_role USING ERRCODE = '42501';
    END IF;

    v_clean_sku := pg_catalog.upper(pg_catalog.btrim(COALESCE(p_sku, '')));
    v_clean_name := pg_catalog.btrim(COALESCE(p_name, ''));
    v_clean_category := pg_catalog.btrim(COALESCE(p_category, ''));

    IF v_clean_sku = '' THEN
        RAISE EXCEPTION 'Product SKU cannot be empty.' USING ERRCODE = '22023';
    END IF;

    IF v_clean_name = '' THEN
        RAISE EXCEPTION 'Product name cannot be empty.' USING ERRCODE = '22023';
    END IF;

    IF p_base_price_inr IS NULL OR p_base_price_inr < 0 THEN
        RAISE EXCEPTION 'Base price must be a non-negative number.' USING ERRCODE = '22023';
    END IF;

    IF p_cost_inr IS NOT NULL AND p_cost_inr < 0 THEN
        RAISE EXCEPTION 'Cost must be a non-negative number.' USING ERRCODE = '22023';
    END IF;

    IF p_current_stock IS NULL OR p_current_stock < 0 THEN
        RAISE EXCEPTION 'Current stock must be a non-negative integer.' USING ERRCODE = '22023';
    END IF;

    IF p_reorder_level IS NULL OR p_reorder_level < 0 THEN
        RAISE EXCEPTION 'Reorder level must be a non-negative integer.' USING ERRCODE = '22023';
    END IF;

    v_lead_time := COALESCE(p_lead_time_days, 7);
    IF v_lead_time <= 0 THEN
        v_lead_time := 7;
    END IF;

    v_velocity := pg_catalog.round(p_reorder_level * 1.2);
    v_safety := pg_catalog.round(p_reorder_level * 0.4);

    -- Step 1: Update Product
    UPDATE public.products
    SET sku = v_clean_sku,
        name = v_clean_name,
        category = v_clean_category,
        base_price_inr = p_base_price_inr,
        current_stock = p_current_stock,
        reorder_level = p_reorder_level,
        lead_time_days = v_lead_time,
        velocity_14d = v_velocity,
        safety_stock = v_safety,
        description = NULLIF(pg_catalog.btrim(COALESCE(p_description, '')), ''),
        supplier_name = NULLIF(pg_catalog.btrim(COALESCE(p_supplier_name, '')), ''),
        updated_at = pg_catalog.now()
    WHERE id = p_product_id AND business_id = p_business_id
    RETURNING id INTO v_updated_id;

    IF v_updated_id IS NULL THEN
        RAISE EXCEPTION 'Product % not found in business %.', p_product_id, p_business_id USING ERRCODE = '02000';
    END IF;

    -- Step 2: Update Product Cost if provided (Same Transaction)
    IF p_cost_inr IS NOT NULL THEN
        INSERT INTO public.product_costs (
            product_id,
            business_id,
            cost_inr,
            updated_by,
            updated_at
        ) VALUES (
            p_product_id,
            p_business_id,
            p_cost_inr,
            v_user_id,
            pg_catalog.now()
        )
        ON CONFLICT (product_id) DO UPDATE
        SET cost_inr = EXCLUDED.cost_inr,
            updated_by = EXCLUDED.updated_by,
            updated_at = EXCLUDED.updated_at;
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'success', true,
        'product_id', p_product_id
    );
END;
$$;

ALTER FUNCTION public.update_product_with_cost(UUID, UUID, TEXT, TEXT, TEXT, NUMERIC(12, 2), NUMERIC(12, 2), INTEGER, INTEGER, INTEGER, TEXT, TEXT) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.update_product_with_cost(UUID, UUID, TEXT, TEXT, TEXT, NUMERIC(12, 2), NUMERIC(12, 2), INTEGER, INTEGER, INTEGER, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_product_with_cost(UUID, UUID, TEXT, TEXT, TEXT, NUMERIC(12, 2), NUMERIC(12, 2), INTEGER, INTEGER, INTEGER, TEXT, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
