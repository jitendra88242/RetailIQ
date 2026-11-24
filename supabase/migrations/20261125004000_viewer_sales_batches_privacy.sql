-- =============================================================================
-- RETAILIQ SECURITY FIX: VIEWER SALES IMPORT BATCHES ACCESS
-- Migration: 20261125004000_viewer_sales_batches_privacy.sql
-- Forward-only migration. Does not delete or rewrite business data.
-- =============================================================================

BEGIN;

-- 1. sales_import_batches contains batch metadata, imported sales counts, and idempotency keys.
-- In accordance with viewer financial privacy protections, viewers are denied
-- SELECT access to sales records and sales batch metadata.
-- Restrict SELECT policy strictly to 'owner', 'admin', and 'staff'.
DROP POLICY IF EXISTS "sales_import_batches_select" ON public.sales_import_batches;

CREATE POLICY "sales_import_batches_select"
ON public.sales_import_batches FOR SELECT
TO authenticated
USING (
    public.get_user_business_role(business_id) IN ('owner', 'admin', 'staff')
);

-- 2. Notify PostgREST schema cache to reload
NOTIFY pgrst, 'reload schema';

COMMIT;
