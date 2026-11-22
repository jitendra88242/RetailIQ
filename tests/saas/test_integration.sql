-- =============================================================================
-- RETAILIQ SAAS DATABASE INTEGRATION TESTS (PSQL COMPATIBLE)
-- Version: 3.4 Verified Test Suite
-- =============================================================================

\set ON_ERROR_STOP on

SELECT '--- STARTING RETAILIQ SAAS INTEGRATION TEST SUITE ---' AS status;

-- =============================================================================
-- TEST 1: Non-Member Authorization Block Across RPCs
-- =============================================================================
BEGIN;
SELECT 'TEST 1: Non-Member Authorization Block' AS test_name;

-- Privileged Setup as postgres
INSERT INTO auth.users (id, email, email_confirmed_at, role)
VALUES ('00000000-0000-0000-0000-000000000001', 'owner1@example.com', now(), 'authenticated'),
       ('00000000-0000-0000-0000-000000000002', 'attacker@example.com', now(), 'authenticated');

INSERT INTO public.businesses (id, name, slug)
VALUES ('11111111-1111-1111-1111-111111111111', 'Target Corp', 'target-corp');

INSERT INTO public.business_members (business_id, user_id, role)
VALUES ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000001', 'owner');

-- Switch to Authenticated Attacker
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '00000000-0000-0000-0000-000000000002';

DO $$
DECLARE
    v_caught BOOLEAN := FALSE;
BEGIN
    BEGIN
        PERFORM public.update_member_role('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000001', 'admin');
    EXCEPTION WHEN SQLSTATE '42501' THEN
        v_caught := TRUE;
    END;
    ASSERT v_caught, 'SECURITY FAILURE: Non-member bypassed update_member_role!';
END $$;

DO $$
DECLARE
    v_caught BOOLEAN := FALSE;
BEGIN
    BEGIN
        PERFORM public.create_business_invitation('11111111-1111-1111-1111-111111111111', 'intruder@example.com', 'staff', 'dummyhash');
    EXCEPTION WHEN SQLSTATE '42501' THEN
        v_caught := TRUE;
    END;
    ASSERT v_caught, 'SECURITY FAILURE: Non-member bypassed create_business_invitation!';
END $$;

DO $$
DECLARE
    v_caught BOOLEAN := FALSE;
BEGIN
    BEGIN
        PERFORM public.get_business_kpis('11111111-1111-1111-1111-111111111111');
    EXCEPTION WHEN SQLSTATE '42501' THEN
        v_caught := TRUE;
    END;
    ASSERT v_caught, 'SECURITY FAILURE: Non-member bypassed get_business_kpis!';
END $$;

ROLLBACK;
SELECT 'TEST 1 PASSED' AS result;

-- =============================================================================
-- TEST 2: Product Deletion and Trigger Verification
-- =============================================================================
BEGIN;
SELECT 'TEST 2: Product Deletion and Trigger Verification' AS test_name;

INSERT INTO auth.users (id, email, email_confirmed_at, role)
VALUES ('00000000-0000-0000-0000-000000000010', 'owner2@example.com', now(), 'authenticated'),
       ('00000000-0000-0000-0000-000000000011', 'viewer2@example.com', now(), 'authenticated');

INSERT INTO public.businesses (id, name, slug)
VALUES ('22222222-2222-2222-2222-222222222222', 'Delete Test Biz', 'delete-test-biz');

INSERT INTO public.business_members (business_id, user_id, role)
VALUES ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000010', 'owner'),
       ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000011', 'viewer');

INSERT INTO public.products (id, business_id, sku, name, category, base_price_inr)
VALUES ('33333333-3333-3333-3333-333333333333', '22222222-2222-2222-2222-222222222222', 'DEL-1', 'Item 1', 'Apparel', 100.00);

-- Viewer attempt
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '00000000-0000-0000-0000-000000000011';
DELETE FROM public.products WHERE id = '33333333-3333-3333-3333-333333333333';

-- Check count remains 1
SET LOCAL ROLE postgres;
DO $$
DECLARE v_c INTEGER;
BEGIN
    SELECT count(*) INTO v_c FROM public.products WHERE id = '33333333-3333-3333-3333-333333333333';
    ASSERT v_c = 1, 'SECURITY FAILURE: Viewer was able to delete product!';
END $$;

-- Owner attempt
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '00000000-0000-0000-0000-000000000010';
DELETE FROM public.products WHERE id = '33333333-3333-3333-3333-333333333333';

-- Check count is 0
SET LOCAL ROLE postgres;
DO $$
DECLARE v_c INTEGER;
BEGIN
    SELECT count(*) INTO v_c FROM public.products WHERE id = '33333333-3333-3333-3333-333333333333';
    ASSERT v_c = 0, 'TRIGGER BUG: check_business_write_lock cancelled valid Owner DELETE!';
END $$;

ROLLBACK;
SELECT 'TEST 2 PASSED' AS result;

-- =============================================================================
-- TEST 3: Viewer Financial Privacy
-- =============================================================================
BEGIN;
SELECT 'TEST 3: Viewer Financial Privacy' AS test_name;

INSERT INTO auth.users (id, email, email_confirmed_at, role)
VALUES ('00000000-0000-0000-0000-000000000020', 'owner3@example.com', now(), 'authenticated'),
       ('00000000-0000-0000-0000-000000000021', 'viewer3@example.com', now(), 'authenticated');

INSERT INTO public.businesses (id, name, slug)
VALUES ('44444444-4444-4444-4444-444444444444', 'Privacy Corp', 'privacy-corp');

INSERT INTO public.business_members (business_id, user_id, role)
VALUES ('44444444-4444-4444-4444-444444444444', '00000000-0000-0000-0000-000000000020', 'owner'),
       ('44444444-4444-4444-4444-444444444444', '00000000-0000-0000-0000-000000000021', 'viewer');

INSERT INTO public.products (id, business_id, sku, name, category, base_price_inr)
VALUES ('55555555-5555-5555-5555-555555555555', '44444444-4444-4444-4444-444444444444', 'PRIV-1', 'Private Item', 'Apparel', 500.00);

INSERT INTO public.product_costs (product_id, business_id, cost_inr)
VALUES ('55555555-5555-5555-5555-555555555555', '44444444-4444-4444-4444-444444444444', 200.00);

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '00000000-0000-0000-0000-000000000021';

DO $$
DECLARE
    v_rows INTEGER;
    v_cost NUMERIC;
    v_kpi_caught BOOLEAN := FALSE;
BEGIN
    -- 1. Direct table read must return 0 rows
    SELECT count(*) INTO v_rows FROM public.product_costs WHERE product_id = '55555555-5555-5555-5555-555555555555';
    ASSERT v_rows = 0, 'SECURITY FAILURE: Viewer read product_costs directly!';

    -- 2. View read must return NULL for cost_inr
    SELECT cost_inr INTO v_cost FROM public.business_products_view WHERE id = '55555555-5555-5555-5555-555555555555';
    ASSERT v_cost IS NULL, 'SECURITY FAILURE: Viewer read cost_inr via view!';

    -- 3. KPI RPC must be blocked for Viewer
    BEGIN
        PERFORM public.get_business_kpis('44444444-4444-4444-4444-444444444444');
    EXCEPTION WHEN SQLSTATE '42501' THEN
        v_kpi_caught := TRUE;
    END;
    ASSERT v_kpi_caught, 'SECURITY FAILURE: Viewer called get_business_kpis successfully!';
END $$;

ROLLBACK;
SELECT 'TEST 3 PASSED' AS result;

-- =============================================================================
-- TEST 4: Exactly-One-Owner Invariant & Ownership Transfer
-- =============================================================================
BEGIN;
SELECT 'TEST 4: Exactly-One-Owner Invariant & Ownership Transfer' AS test_name;

INSERT INTO auth.users (id, email, email_confirmed_at, role)
VALUES ('00000000-0000-0000-0000-000000000030', 'owner4@example.com', now(), 'authenticated'),
       ('00000000-0000-0000-0000-000000000031', 'admin4@example.com', now(), 'authenticated');

INSERT INTO public.businesses (id, name, slug)
VALUES ('66666666-6666-6666-6666-666666666666', 'Owner Test Biz', 'owner-test-biz');

INSERT INTO public.business_members (business_id, user_id, role)
VALUES ('66666666-6666-6666-6666-666666666666', '00000000-0000-0000-0000-000000000030', 'owner'),
       ('66666666-6666-6666-6666-666666666666', '00000000-0000-0000-0000-000000000031', 'admin');

-- 1. Attempting to insert a 2nd owner directly fails unique constraint
DO $$
DECLARE v_caught BOOLEAN := FALSE;
BEGIN
    BEGIN
        INSERT INTO public.business_members (business_id, user_id, role)
        VALUES ('66666666-6666-6666-6666-666666666666', '00000000-0000-0000-0000-000000000031', 'owner');
    EXCEPTION WHEN unique_violation THEN
        v_caught := TRUE;
    END;
    ASSERT v_caught, 'INVARIANT FAILURE: Multiple owners allowed!';
END $$;

-- 2. Ownership transfer from Owner to Admin
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '00000000-0000-0000-0000-000000000030';
SELECT public.transfer_business_ownership('66666666-6666-6666-6666-666666666666', '00000000-0000-0000-0000-000000000031');

-- Verify new roles
SET LOCAL ROLE postgres;
DO $$
DECLARE
    v_new_owner_role TEXT;
    v_old_owner_role TEXT;
BEGIN
    SELECT role INTO v_new_owner_role FROM public.business_members 
    WHERE business_id = '66666666-6666-6666-6666-666666666666' AND user_id = '00000000-0000-0000-0000-000000000031';
    ASSERT v_new_owner_role = 'owner', 'TRANSFER FAILURE: Admin did not become owner!';

    SELECT role INTO v_old_owner_role FROM public.business_members 
    WHERE business_id = '66666666-6666-6666-6666-666666666666' AND user_id = '00000000-0000-0000-0000-000000000030';
    ASSERT v_old_owner_role = 'admin', 'TRANSFER FAILURE: Old owner did not become admin!';
END $$;

ROLLBACK;
SELECT 'TEST 4 PASSED' AS result;

-- =============================================================================
-- TEST 5: Business Archiving & Mutation Serialization
-- =============================================================================
BEGIN;
SELECT 'TEST 5: Business Archiving & Mutation Serialization' AS test_name;

INSERT INTO auth.users (id, email, email_confirmed_at, role)
VALUES ('00000000-0000-0000-0000-000000000040', 'owner5@example.com', now(), 'authenticated'),
       ('00000000-0000-0000-0000-000000000041', 'staff5@example.com', now(), 'authenticated');

INSERT INTO public.businesses (id, name, slug)
VALUES ('77777777-7777-7777-7777-777777777777', 'Archive Biz', 'archive-biz');

INSERT INTO public.business_members (business_id, user_id, role)
VALUES ('77777777-7777-7777-7777-777777777777', '00000000-0000-0000-0000-000000000040', 'owner'),
       ('77777777-7777-7777-7777-777777777777', '00000000-0000-0000-0000-000000000041', 'staff');

-- Owner archives business
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '00000000-0000-0000-0000-000000000040';
SELECT public.archive_business('77777777-7777-7777-7777-777777777777', true);

-- Staff attempts to insert product into archived business
SET LOCAL "request.jwt.claim.sub" = '00000000-0000-0000-0000-000000000041';
DO $$
DECLARE v_caught BOOLEAN := FALSE;
BEGIN
    BEGIN
        INSERT INTO public.products (business_id, sku, name, category, base_price_inr)
        VALUES ('77777777-7777-7777-7777-777777777777', 'ARCH-1', 'Arch Item', 'Apparel', 100);
    EXCEPTION WHEN check_violation THEN
        v_caught := TRUE;
    END;
    ASSERT v_caught, 'ARCHIVE FAILURE: Product inserted into archived business!';
END $$;

ROLLBACK;
SELECT 'TEST 5 PASSED' AS result;

-- =============================================================================
-- TEST 6: Multi-Business Account Deletion Pre-Check
-- =============================================================================
BEGIN;
SELECT 'TEST 6: Multi-Business Account Deletion Pre-Check' AS test_name;

INSERT INTO auth.users (id, email, email_confirmed_at, role)
VALUES ('00000000-0000-0000-0000-000000000050', 'multiuser@example.com', now(), 'authenticated');

INSERT INTO public.businesses (id, name, slug)
VALUES ('88888888-8888-8888-8888-888888888888', 'Owned Biz', 'owned-biz'),
       ('99999999-9999-9999-9999-999999999999', 'Staff Biz', 'staff-biz');

INSERT INTO public.business_members (business_id, user_id, role)
VALUES ('88888888-8888-8888-8888-888888888888', '00000000-0000-0000-0000-000000000050', 'owner'),
       ('99999999-9999-9999-9999-999999999999', '00000000-0000-0000-0000-000000000050', 'staff');

-- 1. Calling prepare_user_account_deletion while owning an active business must fail
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" = '00000000-0000-0000-0000-000000000050';

DO $$
DECLARE v_caught BOOLEAN := FALSE;
BEGIN
    BEGIN
        PERFORM public.prepare_user_account_deletion();
    EXCEPTION WHEN check_violation THEN
        v_caught := TRUE;
    END;
    ASSERT v_caught, 'ACCOUNT CLEANUP FAILURE: Owner of active business permitted to delete account!';
END $$;

-- 2. Archive owned business first, then cleanup non-owner memberships
SELECT public.archive_business('88888888-8888-8888-8888-888888888888', true);
SELECT public.prepare_user_account_deletion();

-- Verify staff membership deleted while archived owner membership remains until cascade
SET LOCAL ROLE postgres;
DO $$
DECLARE
    v_staff_count INTEGER;
    v_owner_count INTEGER;
BEGIN
    SELECT count(*) INTO v_staff_count FROM public.business_members 
    WHERE business_id = '99999999-9999-9999-9999-999999999999' AND user_id = '00000000-0000-0000-0000-000000000050';
    ASSERT v_staff_count = 0, 'CLEANUP FAILURE: Non-owner membership was not removed!';

    SELECT count(*) INTO v_owner_count FROM public.business_members 
    WHERE business_id = '88888888-8888-8888-8888-888888888888' AND user_id = '00000000-0000-0000-0000-000000000050';
    ASSERT v_owner_count = 1, 'CLEANUP FAILURE: Archived owner membership was unexpectedly modified!';
END $$;

ROLLBACK;
SELECT 'TEST 6 PASSED' AS result;

SELECT '--- ALL INTEGRATION TESTS PASSED CLEANLY ---' AS final_status;
