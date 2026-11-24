-- =============================================================================
-- RETAILIQ SALES MANAGEMENT & TRANSACTIONAL HISTORY MIGRATION
-- Migration: 20261123000000_create_sales_table.sql
-- =============================================================================

-- STEP 1: CREATE SALES TABLE
CREATE TABLE IF NOT EXISTS public.sales (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    product_id UUID NOT NULL,
    sale_date DATE NOT NULL DEFAULT CURRENT_DATE,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price_inr NUMERIC(12, 2) NOT NULL CHECK (unit_price_inr >= 0),
    total_price_inr NUMERIC(14, 2) GENERATED ALWAYS AS (quantity * unit_price_inr) STORED,
    channel TEXT NOT NULL DEFAULT 'In-Store' CHECK (channel IN ('In-Store', 'Online', 'Wholesale', 'Other')),
    notes TEXT NULL,
    created_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    CONSTRAINT fk_sales_product_business 
        FOREIGN KEY (product_id, business_id) 
        REFERENCES public.products(id, business_id) 
        ON DELETE CASCADE
);

-- STEP 2: PERFORMANCE & LOOKUP INDEXES
CREATE INDEX IF NOT EXISTS idx_sales_business_date ON public.sales (business_id, sale_date DESC);
CREATE INDEX IF NOT EXISTS idx_sales_product_date ON public.sales (product_id, sale_date DESC);
CREATE INDEX IF NOT EXISTS idx_sales_business_product ON public.sales (business_id, product_id);
CREATE INDEX IF NOT EXISTS idx_sales_created_at ON public.sales (business_id, created_at DESC);

-- STEP 3: CONCURRENCY & ARCHIVE PROTECTION TRIGGER
DROP TRIGGER IF EXISTS trg_sales_write_lock ON public.sales;
CREATE TRIGGER trg_sales_write_lock
BEFORE INSERT OR UPDATE OR DELETE ON public.sales
FOR EACH ROW
EXECUTE FUNCTION public.check_business_write_lock();

-- STEP 4: ROW LEVEL SECURITY POLICIES
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales FORCE ROW LEVEL SECURITY;

-- 4.1 SELECT POLICY: Any active member of the business can view sales records
DROP POLICY IF EXISTS "sales_select_member" ON public.sales;
CREATE POLICY "sales_select_member"
ON public.sales FOR SELECT
TO authenticated
USING (public.get_user_business_role(business_id) IS NOT NULL);

-- 4.2 INSERT POLICY: Owner, Admin, Staff can insert sales into active businesses
DROP POLICY IF EXISTS "sales_insert_operator" ON public.sales;
CREATE POLICY "sales_insert_operator"
ON public.sales FOR INSERT
TO authenticated
WITH CHECK (
    public.get_user_business_role(business_id) IN ('owner', 'admin', 'staff')
    AND (SELECT NOT is_archived FROM public.businesses WHERE id = business_id)
);

-- 4.3 UPDATE POLICY: Owner, Admin, Staff can update sales in active businesses
DROP POLICY IF EXISTS "sales_update_operator" ON public.sales;
CREATE POLICY "sales_update_operator"
ON public.sales FOR UPDATE
TO authenticated
USING (
    public.get_user_business_role(business_id) IN ('owner', 'admin', 'staff')
    AND (SELECT NOT is_archived FROM public.businesses WHERE id = business_id)
)
WITH CHECK (
    public.get_user_business_role(business_id) IN ('owner', 'admin', 'staff')
    AND (SELECT NOT is_archived FROM public.businesses WHERE id = business_id)
);

-- 4.4 DELETE POLICY: Owner, Admin can delete sales in active businesses
DROP POLICY IF EXISTS "sales_delete_operator" ON public.sales;
CREATE POLICY "sales_delete_operator"
ON public.sales FOR DELETE
TO authenticated
USING (
    public.get_user_business_role(business_id) IN ('owner', 'admin')
    AND (SELECT NOT is_archived FROM public.businesses WHERE id = business_id)
);

-- STEP 5: SECURE BUSINESS SALES VIEW
CREATE OR REPLACE VIEW public.business_sales_view
WITH (security_invoker = true)
AS
SELECT
    s.id,
    s.business_id,
    s.product_id,
    s.sale_date,
    s.quantity,
    s.unit_price_inr,
    s.total_price_inr,
    s.channel,
    s.notes,
    s.created_by,
    s.created_at,
    p.sku AS product_sku,
    p.name AS product_name,
    p.category AS product_category,
    p.current_stock AS product_current_stock,
    p.lead_time_days AS product_lead_time_days,
    p.safety_stock AS product_safety_stock,
    p.reorder_level AS product_reorder_level
FROM public.sales s
JOIN public.products p 
    ON s.product_id = p.id AND s.business_id = p.business_id;

-- STEP 6: ROLE PERMISSIONS
REVOKE ALL ON public.sales FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales TO authenticated;
GRANT SELECT ON public.business_sales_view TO authenticated;

-- Reload PostgREST schema cache
NOTIFY pgrst, 'reload schema';
