-- =============================================================================
-- RETAILIQ PURCHASE ORDER MANAGEMENT MIGRATION
-- Migration: 20261123010000_create_purchase_orders_table.sql
-- =============================================================================

-- STEP 1: CREATE PURCHASE ORDERS TABLE
CREATE TABLE IF NOT EXISTS public.purchase_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    po_number TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Confirmed', 'Cancelled')),
    total_units INTEGER NOT NULL CHECK (total_units >= 0),
    subtotal_inr NUMERIC(14, 2) NOT NULL CHECK (subtotal_inr >= 0),
    currency TEXT NOT NULL DEFAULT 'INR',
    notes TEXT NULL,
    created_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    confirmed_at TIMESTAMPTZ NULL,
    cancelled_at TIMESTAMPTZ NULL,
    CONSTRAINT uq_purchase_orders_business_po UNIQUE (business_id, po_number)
);

-- STEP 2: CREATE PURCHASE ORDER ITEMS TABLE
CREATE TABLE IF NOT EXISTS public.purchase_order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    purchase_order_id UUID NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    product_id UUID NOT NULL,
    sku TEXT NOT NULL,
    product_name TEXT NOT NULL,
    current_stock_snapshot INTEGER NOT NULL DEFAULT 0,
    reorder_point_snapshot INTEGER NOT NULL DEFAULT 0,
    suggested_quantity INTEGER NOT NULL CHECK (suggested_quantity > 0),
    unit_cost_inr NUMERIC(12, 2) NOT NULL CHECK (unit_cost_inr >= 0),
    extended_cost_inr NUMERIC(14, 2) GENERATED ALWAYS AS (suggested_quantity * unit_cost_inr) STORED,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    CONSTRAINT fk_po_items_product_business 
        FOREIGN KEY (product_id, business_id) 
        REFERENCES public.products(id, business_id) 
        ON DELETE RESTRICT
);

-- STEP 3: PERFORMANCE & LOOKUP INDEXES
CREATE INDEX IF NOT EXISTS idx_purchase_orders_business_created ON public.purchase_orders (business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_business_status ON public.purchase_orders (business_id, status);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_po_number ON public.purchase_orders (business_id, po_number);
CREATE INDEX IF NOT EXISTS idx_po_items_po_id ON public.purchase_order_items (purchase_order_id);
CREATE INDEX IF NOT EXISTS idx_po_items_business_product ON public.purchase_order_items (business_id, product_id);

-- STEP 4: CONCURRENCY & ARCHIVE PROTECTION TRIGGERS
DROP TRIGGER IF EXISTS trg_purchase_orders_write_lock ON public.purchase_orders;
CREATE TRIGGER trg_purchase_orders_write_lock
BEFORE INSERT OR UPDATE OR DELETE ON public.purchase_orders
FOR EACH ROW
EXECUTE FUNCTION public.check_business_write_lock();

DROP TRIGGER IF EXISTS trg_purchase_order_items_write_lock ON public.purchase_order_items;
CREATE TRIGGER trg_purchase_order_items_write_lock
BEFORE INSERT OR UPDATE OR DELETE ON public.purchase_order_items
FOR EACH ROW
EXECUTE FUNCTION public.check_business_write_lock();

-- STEP 5: ROW LEVEL SECURITY POLICIES
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_orders FORCE ROW LEVEL SECURITY;

ALTER TABLE public.purchase_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_order_items FORCE ROW LEVEL SECURITY;

-- 5.1 PURCHASE ORDERS POLICIES
-- SELECT: Any active member can view purchase orders
DROP POLICY IF EXISTS "po_select_member" ON public.purchase_orders;
CREATE POLICY "po_select_member"
ON public.purchase_orders FOR SELECT
TO authenticated
USING (public.get_user_business_role(business_id) IS NOT NULL);

-- INSERT: Owner and Admin can create purchase orders in active businesses
DROP POLICY IF EXISTS "po_insert_operator" ON public.purchase_orders;
CREATE POLICY "po_insert_operator"
ON public.purchase_orders FOR INSERT
TO authenticated
WITH CHECK (
    public.get_user_business_role(business_id) IN ('owner', 'admin')
    AND (SELECT NOT is_archived FROM public.businesses WHERE id = business_id)
);

-- UPDATE: Owner and Admin can update purchase orders in active businesses
DROP POLICY IF EXISTS "po_update_operator" ON public.purchase_orders;
CREATE POLICY "po_update_operator"
ON public.purchase_orders FOR UPDATE
TO authenticated
USING (
    public.get_user_business_role(business_id) IN ('owner', 'admin')
    AND (SELECT NOT is_archived FROM public.businesses WHERE id = business_id)
)
WITH CHECK (
    public.get_user_business_role(business_id) IN ('owner', 'admin')
    AND (SELECT NOT is_archived FROM public.businesses WHERE id = business_id)
);

-- DELETE: Owner and Admin can delete purchase orders in active businesses
DROP POLICY IF EXISTS "po_delete_operator" ON public.purchase_orders;
CREATE POLICY "po_delete_operator"
ON public.purchase_orders FOR DELETE
TO authenticated
USING (
    public.get_user_business_role(business_id) IN ('owner', 'admin')
    AND (SELECT NOT is_archived FROM public.businesses WHERE id = business_id)
);

-- 5.2 PURCHASE ORDER ITEMS POLICIES
-- SELECT: Any active member can view purchase order items
DROP POLICY IF EXISTS "po_items_select_member" ON public.purchase_order_items;
CREATE POLICY "po_items_select_member"
ON public.purchase_order_items FOR SELECT
TO authenticated
USING (public.get_user_business_role(business_id) IS NOT NULL);

-- INSERT: Owner and Admin can insert purchase order items in active businesses
DROP POLICY IF EXISTS "po_items_insert_operator" ON public.purchase_order_items;
CREATE POLICY "po_items_insert_operator"
ON public.purchase_order_items FOR INSERT
TO authenticated
WITH CHECK (
    public.get_user_business_role(business_id) IN ('owner', 'admin')
    AND (SELECT NOT is_archived FROM public.businesses WHERE id = business_id)
);

-- UPDATE: Owner and Admin can update purchase order items in active businesses
DROP POLICY IF EXISTS "po_items_update_operator" ON public.purchase_order_items;
CREATE POLICY "po_items_update_operator"
ON public.purchase_order_items FOR UPDATE
TO authenticated
USING (
    public.get_user_business_role(business_id) IN ('owner', 'admin')
    AND (SELECT NOT is_archived FROM public.businesses WHERE id = business_id)
)
WITH CHECK (
    public.get_user_business_role(business_id) IN ('owner', 'admin')
    AND (SELECT NOT is_archived FROM public.businesses WHERE id = business_id)
);

-- DELETE: Owner and Admin can delete purchase order items in active businesses
DROP POLICY IF EXISTS "po_items_delete_operator" ON public.purchase_order_items;
CREATE POLICY "po_items_delete_operator"
ON public.purchase_order_items FOR DELETE
TO authenticated
USING (
    public.get_user_business_role(business_id) IN ('owner', 'admin')
    AND (SELECT NOT is_archived FROM public.businesses WHERE id = business_id)
);

-- STEP 6: ROLE PERMISSIONS
REVOKE ALL ON public.purchase_orders FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_orders TO authenticated;

REVOKE ALL ON public.purchase_order_items FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_order_items TO authenticated;

-- Reload PostgREST schema cache
NOTIFY pgrst, 'reload schema';
