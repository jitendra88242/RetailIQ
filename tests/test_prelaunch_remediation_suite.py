"""
RetailIQ — Pre-Launch Remediation Integration Test Suite
Tests:
1. Cross-business PO item rejection (Composite FK tenant integrity).
2. Simultaneous PO confirm/cancel attempts (Status concurrency & conditional transition).
3. Product and cost write rollback on cost failure (Atomicity verification).
4. Direct PostgreSQL RPC testing for confirm_purchase_order and cancel_purchase_order.
"""

import sys
import uuid
import time
import concurrent.futures
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

SUPABASE_URL = "http://127.0.0.1:54321"
ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0"
SERVICE_ROLE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU"

def get_http_client():
    s = requests.Session()
    retries = Retry(total=5, backoff_factor=0.3, status_forcelist=[502, 503, 504])
    adapter = HTTPAdapter(max_retries=retries)
    s.mount("http://", adapter)
    s.mount("https://", adapter)
    s.headers.update({"Connection": "close"})
    return s

http = get_http_client()

def create_verified_user(email: str, password: str = "TestPassword123!"):
    url = f"{SUPABASE_URL}/auth/v1/admin/users"
    headers = {
        "apikey": SERVICE_ROLE_KEY,
        "Authorization": f"Bearer {SERVICE_ROLE_KEY}",
        "Content-Type": "application/json",
    }
    payload = {
        "email": email,
        "password": password,
        "email_confirm": True,
        "user_metadata": {"full_name": f"User {email.split('@')[0]}"},
    }
    res = http.post(url, headers=headers, json=payload, timeout=10)
    if res.status_code in [200, 201]:
        return res.json()
    raise RuntimeError(f"Failed to create user {email}: {res.status_code} {res.text}")

def login_user(email: str, password: str = "TestPassword123!"):
    url = f"{SUPABASE_URL}/auth/v1/token?grant_type=password"
    headers = {"apikey": ANON_KEY, "Content-Type": "application/json"}
    payload = {"email": email, "password": password}
    res = http.post(url, headers=headers, json=payload, timeout=10)
    if res.status_code != 200:
        raise RuntimeError(f"Login failed for {email}: {res.status_code} {res.text}")
    return res.json()["access_token"], res.json()["user"]

def run_tests():
    suffix = uuid.uuid4().hex[:6]
    owner_a_email = f"po_owner_a_{suffix}@test.com"
    owner_b_email = f"po_owner_b_{suffix}@test.com"

    print(f"\n================================================================================")
    print(f"RETAILIQ PRE-LAUNCH REMEDIATION VERIFICATION SUITE [Run: {suffix}]")
    print(f"================================================================================\n")

    create_verified_user(owner_a_email)
    create_verified_user(owner_b_email)

    token_a, user_a = login_user(owner_a_email)
    token_b, user_b = login_user(owner_b_email)

    headers_a = {
        "apikey": ANON_KEY,
        "Authorization": f"Bearer {token_a}",
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    }
    headers_b = {
        "apikey": ANON_KEY,
        "Authorization": f"Bearer {token_b}",
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    }

    # Setup Business A
    b_res_a = http.post(f"{SUPABASE_URL}/rest/v1/rpc/create_business", headers=headers_a, json={
        "p_name": f"Business Alpha {suffix}",
        "p_slug": f"biz-alpha-{suffix}",
        "p_default_currency": "INR",
    }, timeout=10)
    assert b_res_a.status_code == 200, f"Business A creation failed: {b_res_a.text}"
    biz_a_id = b_res_a.json()

    # Setup Business B
    b_res_b = http.post(f"{SUPABASE_URL}/rest/v1/rpc/create_business", headers=headers_b, json={
        "p_name": f"Business Beta {suffix}",
        "p_slug": f"biz-beta-{suffix}",
        "p_default_currency": "USD",
    }, timeout=10)
    assert b_res_b.status_code == 200, f"Business B creation failed: {b_res_b.text}"
    biz_b_id = b_res_b.json()

    # Create Product in Business A via new atomic RPC
    p_res_a = http.post(f"{SUPABASE_URL}/rest/v1/rpc/create_product_with_cost", headers=headers_a, json={
        "p_business_id": biz_a_id,
        "p_sku": f"SKU-A-{suffix}",
        "p_name": "Product Alpha",
        "p_category": "Electronics",
        "p_base_price_inr": 2000.0,
        "p_cost_inr": 1200.0,
        "p_current_stock": 50,
        "p_reorder_level": 15,
        "p_lead_time_days": 7,
    }, timeout=10)
    assert p_res_a.status_code == 200, f"Product A create failed: {p_res_a.text}"
    prod_a_id = p_res_a.json()["product_id"]

    # Create Product in Business B via new atomic RPC
    p_res_b = http.post(f"{SUPABASE_URL}/rest/v1/rpc/create_product_with_cost", headers=headers_b, json={
        "p_business_id": biz_b_id,
        "p_sku": f"SKU-B-{suffix}",
        "p_name": "Product Beta",
        "p_category": "Electronics",
        "p_base_price_inr": 3000.0,
        "p_cost_inr": 1800.0,
        "p_current_stock": 30,
        "p_reorder_level": 10,
        "p_lead_time_days": 5,
    }, timeout=10)
    assert p_res_b.status_code == 200, f"Product B create failed: {p_res_b.text}"
    prod_b_id = p_res_b.json()["product_id"]

    # Create Purchase Order in Business A
    po_res_a = http.post(f"{SUPABASE_URL}/rest/v1/purchase_orders", headers=headers_a, json={
        "business_id": biz_a_id,
        "po_number": f"PO-ALPHA-{suffix}-001",
        "status": "Draft",
        "total_units": 10,
        "subtotal_inr": 12000.0,
        "currency": "INR",
    }, timeout=10)
    assert po_res_a.status_code == 201, f"PO A create failed: {po_res_a.text}"
    po_a_id = po_res_a.json()[0]["id"]
    print(f"[Setup] Created PO {po_a_id} in Business A, Product B in Business B")

    # -------------------------------------------------------------------------
    # TEST 1: Purchase Order Tenant Integrity (Cross-Business PO Item Rejection)
    # -------------------------------------------------------------------------
    print("\n--- Test 1: Cross-Business PO Item Rejection (Tenant Integrity) ---")
    # Attempt to insert item for Business B pointing to Business A's PO
    # This violates fk_po_items_po_business (purchase_order_id, business_id)
    cross_item_res = http.post(f"{SUPABASE_URL}/rest/v1/purchase_order_items", headers=headers_b, json={
        "purchase_order_id": po_a_id,    # Belongs to Business A
        "business_id": biz_b_id,          # Belongs to Business B
        "product_id": prod_b_id,
        "sku": f"SKU-B-{suffix}",
        "product_name": "Product Beta",
        "current_stock_snapshot": 30,
        "reorder_point_snapshot": 10,
        "suggested_quantity": 5,
        "unit_cost_inr": 1800.0,
    }, timeout=10)

    assert cross_item_res.status_code in [400, 403, 409], f"Cross-tenant PO item was NOT rejected! Got: {cross_item_res.status_code} {cross_item_res.text}"
    assert "fk_po_items_po_business" in cross_item_res.text or "23503" in cross_item_res.text or "violates foreign key constraint" in cross_item_res.text
    print("  [PASS] Cross-business PO item injection rejected by composite foreign key (fk_po_items_po_business).")

    # -------------------------------------------------------------------------
    # TEST 2: Status Concurrency & Atomic Transitions (Simultaneous Confirm/Cancel)
    # -------------------------------------------------------------------------
    print("\n--- Test 2: Purchase Order Status Concurrency & Atomic Transitions ---")
    
    # 2.1 Simultaneous Confirm from 2 Threads
    def try_confirm(session, headers):
        return session.post(f"{SUPABASE_URL}/rest/v1/rpc/confirm_purchase_order", headers=headers, json={
            "p_business_id": biz_a_id,
            "p_po_id": po_a_id,
        }, timeout=10)

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as executor:
        s1 = requests.Session()
        s2 = requests.Session()
        f1 = executor.submit(try_confirm, s1, headers_a)
        f2 = executor.submit(try_confirm, s2, headers_a)
        r1 = f1.result()
        r2 = f2.result()

    status_codes = [r1.status_code, r2.status_code]
    print(f"  [Result] Simultaneous confirm responses: {status_codes}")
    assert 200 in status_codes, "At least one confirm request must succeed"
    # Exactly one must succeed and one must fail with 400 (already confirmed / state conflict)
    assert 400 in status_codes or 409 in status_codes, "Duplicate concurrent confirm must fail"
    
    # Verify PO is Confirmed in database
    po_check = http.get(f"{SUPABASE_URL}/rest/v1/purchase_orders?id=eq.{po_a_id}", headers=headers_a, timeout=10).json()[0]
    assert po_check["status"] == "Confirmed", f"PO status expected Confirmed, got {po_check['status']}"
    print("  [PASS] Concurrent confirm serialized: exactly 1 succeeded, duplicate was rejected with state error.")

    # 2.2 Attempt to confirm an already confirmed PO must fail deterministically
    repeat_confirm = http.post(f"{SUPABASE_URL}/rest/v1/rpc/confirm_purchase_order", headers=headers_a, json={
        "p_business_id": biz_a_id,
        "p_po_id": po_a_id,
    }, timeout=10)
    assert repeat_confirm.status_code in [400, 409] and ("23505" in repeat_confirm.text or "already confirmed" in repeat_confirm.text)
    print("  [PASS] Repeat confirm rejected with explicit 'already confirmed' message.")

    # 2.3 Cancel the confirmed PO
    cancel_res = http.post(f"{SUPABASE_URL}/rest/v1/rpc/cancel_purchase_order", headers=headers_a, json={
        "p_business_id": biz_a_id,
        "p_po_id": po_a_id,
    }, timeout=10)
    assert cancel_res.status_code == 200, f"Cancel failed: {cancel_res.text}"
    assert cancel_res.json()["status"] == "Cancelled"

    # 2.4 Cannot confirm a Cancelled PO
    cancelled_confirm = http.post(f"{SUPABASE_URL}/rest/v1/rpc/confirm_purchase_order", headers=headers_a, json={
        "p_business_id": biz_a_id,
        "p_po_id": po_a_id,
    }, timeout=10)
    assert cancelled_confirm.status_code in [400, 409] and ("23514" in cancelled_confirm.text or "cancelled" in cancelled_confirm.text)
    print("  [PASS] Cannot confirm cancelled PO rejected with explicit error.")

    # -------------------------------------------------------------------------
    # TEST 3: Product and Cost Atomicity & Rollback
    # -------------------------------------------------------------------------
    print("\n--- Test 3: Product and Cost Write Rollback on Cost Failure ---")
    products_count_before = len(http.get(f"{SUPABASE_URL}/rest/v1/products?business_id=eq.{biz_a_id}", headers=headers_a, timeout=10).json())

    # Attempt to create product with invalid negative cost (-50.0)
    bad_prod_res = http.post(f"{SUPABASE_URL}/rest/v1/rpc/create_product_with_cost", headers=headers_a, json={
        "p_business_id": biz_a_id,
        "p_sku": f"FAIL-SKU-{suffix}",
        "p_name": "Doomed Product",
        "p_category": "Electronics",
        "p_base_price_inr": 1000.0,
        "p_cost_inr": -50.0,           # Invalid negative cost
        "p_current_stock": 10,
        "p_reorder_level": 5,
    }, timeout=10)
    assert bad_prod_res.status_code == 400 and "22023" in bad_prod_res.text
    print("  [Pass] RPC rejected negative cost.")

    # Verify that NO product was created in public.products (complete transaction rollback)
    products_count_after = len(http.get(f"{SUPABASE_URL}/rest/v1/products?business_id=eq.{biz_a_id}", headers=headers_a, timeout=10).json())
    assert products_count_before == products_count_after, f"Orphaned product was created despite cost failure! Before: {products_count_before}, After: {products_count_after}"
    print("  [PASS] Zero orphaned products inserted. Complete database rollback verified.")

    # 3.2 Update rollback check
    # Attempt to update product with negative cost
    bad_update_res = http.post(f"{SUPABASE_URL}/rest/v1/rpc/update_product_with_cost", headers=headers_a, json={
        "p_business_id": biz_a_id,
        "p_product_id": prod_a_id,
        "p_sku": f"SKU-A-{suffix}",
        "p_name": "Mutated Name Should Rollback",
        "p_category": "Electronics",
        "p_base_price_inr": 99999.0,
        "p_cost_inr": -100.0,          # Invalid negative cost
        "p_current_stock": 50,
        "p_reorder_level": 15,
    }, timeout=10)
    assert bad_update_res.status_code == 400 and "22023" in bad_update_res.text

    # Verify product was NOT modified
    prod_check_a = http.get(f"{SUPABASE_URL}/rest/v1/products?id=eq.{prod_a_id}", headers=headers_a, timeout=10).json()[0]
    assert prod_check_a["name"] == "Product Alpha", "Product name was mutated despite update failure!"
    assert float(prod_check_a["base_price_inr"]) == 2000.0, "Product price was mutated despite update failure!"
    print("  [PASS] Product update rolled back completely when cost update was invalid.")

    print("\n================================================================================")
    print("ALL PRE-LAUNCH REMEDIATION INTEGRATION TESTS PASSED (3/3)")
    print("================================================================================\n")

if __name__ == "__main__":
    run_tests()
