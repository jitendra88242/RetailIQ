"""
RetailIQ — Production Security Remediation Automated Verification Suite
Tests:
- Check 1: Concurrency test for simultaneous stock deductions (CWE-362 Lost Update prevention).
- Check 2: RBAC and membership validation on deduct_product_stock (Owner/Admin/Staff allowed, Viewer/Non-member blocked).
- Check 3: Input validation on deduct_product_stock (zero, negative, and invalid product ID).
- Check 4: Cross-tenant isolation (product ownership enforced).
- Check 5: Atomic sales batch import with atomic stock deduction (import_sales_batch).
- Check 6: All-or-nothing rollback on partial import failure (zero duplicates on retry).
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
    raise RuntimeError(f"Failed to create verified user {email}: {res.status_code} {res.text}")

def login_user(email: str, password: str = "TestPassword123!"):
    url = f"{SUPABASE_URL}/auth/v1/token?grant_type=password"
    headers = {"apikey": ANON_KEY, "Content-Type": "application/json"}
    payload = {"email": email, "password": password}
    res = http.post(url, headers=headers, json=payload, timeout=10)
    if res.status_code != 200:
        raise RuntimeError(f"Login failed for {email}: {res.status_code} {res.text}")
    return res.json()["access_token"], res.json()["user"]

def run_security_remediation_tests():
    suffix = uuid.uuid4().hex[:6]
    owner_email = f"sec_owner_{suffix}@test.com"
    viewer_email = f"sec_viewer_{suffix}@test.com"
    stranger_email = f"sec_stranger_{suffix}@test.com"

    print(f"\n================================================================================")
    print(f"RETAILIQ PRODUCTION SECURITY REMEDIATION VERIFICATION SUITE [Run: {suffix}]")
    print(f"================================================================================\n")

    # 1. Setup Owner, Business, and Members
    create_verified_user(owner_email)
    create_verified_user(viewer_email)
    create_verified_user(stranger_email)

    owner_token, owner_user = login_user(owner_email)
    viewer_token, viewer_user = login_user(viewer_email)
    stranger_token, stranger_user = login_user(stranger_email)

    owner_headers = {
        "apikey": ANON_KEY,
        "Authorization": f"Bearer {owner_token}",
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    }

    # Create Owner's business
    b_res = http.post(f"{SUPABASE_URL}/rest/v1/rpc/create_business", headers=owner_headers, json={
        "p_name": f"Sec Rem Business {suffix}",
        "p_slug": f"sec-rem-{suffix}",
        "p_default_currency": "INR",
    }, timeout=10)
    assert b_res.status_code == 200, f"Business creation failed: {b_res.text}"
    biz_id = b_res.json()
    print(f"[Setup] Created business workspace ID: {biz_id}")

    # Add viewer to business
    admin_headers = {
        "apikey": SERVICE_ROLE_KEY,
        "Authorization": f"Bearer {SERVICE_ROLE_KEY}",
        "Content-Type": "application/json",
    }
    http.post(f"{SUPABASE_URL}/rest/v1/business_members", headers=admin_headers, json={
        "business_id": biz_id,
        "user_id": viewer_user["id"],
        "role": "viewer"
    }, timeout=10)

    # Create product with 1000 stock
    p_res = http.post(f"{SUPABASE_URL}/rest/v1/products", headers=owner_headers, json={
        "business_id": biz_id,
        "sku": f"SEC-PROD-{suffix}",
        "name": "High Performance Gaming Laptop",
        "category": "Electronics",
        "base_price_inr": 85000.0,
        "current_stock": 1000,
        "reorder_level": 50,
        "lead_time_days": 7,
        "safety_stock": 20,
    }, timeout=10)
    assert p_res.status_code == 201, f"Product create failed: {p_res.text}"
    product_id = p_res.json()[0]["id"]
    print(f"[Setup] Created test product ID: {product_id} with initial stock = 1000")

    # -------------------------------------------------------------------------
    # TEST 1: Concurrency Test for Simultaneous Stock Deductions (Lost Update)
    # -------------------------------------------------------------------------
    print("\n--- Test 1: Concurrency - Simultaneous Stock Deductions (CWE-362) ---")
    NUM_CONCURRENT_THREADS = 20
    DEDUCTION_PER_THREAD = 15
    TOTAL_EXPECTED_DEDUCTION = NUM_CONCURRENT_THREADS * DEDUCTION_PER_THREAD  # 300
    EXPECTED_FINAL_STOCK = 1000 - TOTAL_EXPECTED_DEDUCTION                     # 700

    def concurrent_deduct(thread_id):
        # Dedicated session per thread to ensure distinct socket connections
        sess = requests.Session()
        res = sess.post(
            f"{SUPABASE_URL}/rest/v1/rpc/deduct_product_stock",
            headers=owner_headers,
            json={
                "p_business_id": biz_id,
                "p_product_id": product_id,
                "p_quantity": DEDUCTION_PER_THREAD
            },
            timeout=15
        )
        return res.status_code, res.text

    with concurrent.futures.ThreadPoolExecutor(max_workers=NUM_CONCURRENT_THREADS) as executor:
        futures = [executor.submit(concurrent_deduct, i) for i in range(NUM_CONCURRENT_THREADS)]
        results = [f.result() for f in concurrent.futures.as_completed(futures)]

    for code, text in results:
        assert code == 200, f"Concurrent deduction failed: {code} {text}"

    # Verify final stock in database
    p_check = http.get(f"{SUPABASE_URL}/rest/v1/products?id=eq.{product_id}", headers=owner_headers, timeout=10).json()[0]
    actual_final_stock = p_check["current_stock"]
    print(f"  [Result] {NUM_CONCURRENT_THREADS} simultaneous deductions of {DEDUCTION_PER_THREAD} units completed.")
    print(f"  [Result] Initial: 1000 | Expected Final: {EXPECTED_FINAL_STOCK} | Actual In Database: {actual_final_stock}")
    assert actual_final_stock == EXPECTED_FINAL_STOCK, f"Lost update detected! Expected {EXPECTED_FINAL_STOCK}, got {actual_final_stock}"
    print("  [PASS] Zero lost updates. Atomic PostgreSQL RPC guarantees perfect concurrency serialization.")

    # -------------------------------------------------------------------------
    # TEST 2: RBAC and Membership Validation on deduct_product_stock
    # -------------------------------------------------------------------------
    print("\n--- Test 2: Authorization Checks (Viewer & Non-member Rejection) ---")
    viewer_headers = {
        "apikey": ANON_KEY,
        "Authorization": f"Bearer {viewer_token}",
        "Content-Type": "application/json",
    }
    stranger_headers = {
        "apikey": ANON_KEY,
        "Authorization": f"Bearer {stranger_token}",
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    }

    # 1. Viewer attempt
    v_res = http.post(f"{SUPABASE_URL}/rest/v1/rpc/deduct_product_stock", headers=viewer_headers, json={
        "p_business_id": biz_id,
        "p_product_id": product_id,
        "p_quantity": 5
    }, timeout=10)
    assert v_res.status_code in [400, 401, 403], f"Viewer deduction should fail: {v_res.status_code} {v_res.text}"
    assert "Unauthorized" in v_res.text or "42501" in v_res.text
    print("  [PASS] Viewer account rejected with error 42501 (Unauthorized: Role viewer lacks permission).")

    # 2. Non-member (stranger) attempt
    s_res = http.post(f"{SUPABASE_URL}/rest/v1/rpc/deduct_product_stock", headers=stranger_headers, json={
        "p_business_id": biz_id,
        "p_product_id": product_id,
        "p_quantity": 5
    }, timeout=10)
    assert s_res.status_code in [400, 401, 403], f"Stranger deduction should fail: {s_res.status_code}"
    assert "Unauthorized" in s_res.text or "42501" in s_res.text
    print("  [PASS] Non-member account rejected with error 42501 (Unauthorized: User is not a member).")

    # -------------------------------------------------------------------------
    # TEST 3: Input Validation on deduct_product_stock
    # -------------------------------------------------------------------------
    print("\n--- Test 3: Input Validation (Zero, Negative, & Invalid Product) ---")
    # 1. Zero quantity
    zero_res = http.post(f"{SUPABASE_URL}/rest/v1/rpc/deduct_product_stock", headers=owner_headers, json={
        "p_business_id": biz_id,
        "p_product_id": product_id,
        "p_quantity": 0
    }, timeout=10)
    assert zero_res.status_code == 400 and "22023" in zero_res.text
    print("  [PASS] Zero quantity rejected with error 22023.")

    # 2. Negative quantity
    neg_res = http.post(f"{SUPABASE_URL}/rest/v1/rpc/deduct_product_stock", headers=owner_headers, json={
        "p_business_id": biz_id,
        "p_product_id": product_id,
        "p_quantity": -10
    }, timeout=10)
    assert neg_res.status_code == 400 and "22023" in neg_res.text
    print("  [PASS] Negative quantity rejected with error 22023.")

    # 3. Nonexistent product
    fake_id = str(uuid.uuid4())
    fake_res = http.post(f"{SUPABASE_URL}/rest/v1/rpc/deduct_product_stock", headers=owner_headers, json={
        "p_business_id": biz_id,
        "p_product_id": fake_id,
        "p_quantity": 5
    }, timeout=10)
    assert fake_res.status_code == 400 and "02000" in fake_res.text
    print("  [PASS] Nonexistent product ID rejected with error 02000.")

    # -------------------------------------------------------------------------
    # TEST 4: Cross-Tenant Isolation (Product Ownership Check)
    # -------------------------------------------------------------------------
    print("\n--- Test 4: Cross-Tenant Product Ownership Isolation ---")
    # Create Business 2 for Stranger
    b2_res = http.post(f"{SUPABASE_URL}/rest/v1/rpc/create_business", headers=stranger_headers, json={
        "p_name": f"Stranger Biz {suffix}",
        "p_slug": f"stranger-biz-{suffix}",
        "p_default_currency": "USD",
    }, timeout=10)
    assert b2_res.status_code == 200
    biz2_id = b2_res.json()

    # Create Product in Business 2
    p2_res = http.post(f"{SUPABASE_URL}/rest/v1/products", headers=stranger_headers, json={
        "business_id": biz2_id,
        "sku": f"STRANGER-PROD-{suffix}",
        "name": "Secret Enterprise Server",
        "category": "Electronics",
        "base_price_inr": 200000.0,
        "current_stock": 50,
        "reorder_level": 5,
        "lead_time_days": 14,
        "safety_stock": 2,
    }, timeout=10)
    assert p2_res.status_code == 201
    prod2_id = p2_res.json()[0]["id"]

    # Owner 1 attempts to deduct Business 2's product passing Business 1 ID
    cross_res = http.post(f"{SUPABASE_URL}/rest/v1/rpc/deduct_product_stock", headers=owner_headers, json={
        "p_business_id": biz_id,
        "p_product_id": prod2_id,
        "p_quantity": 5
    }, timeout=10)
    assert cross_res.status_code == 400 and "02000" in cross_res.text
    print("  [PASS] Cross-tenant deduction rejected. Product ownership strictly validated.")

    # -------------------------------------------------------------------------
    # TEST 5: Atomic Batch Sales Import with Atomic Stock Deduction
    # -------------------------------------------------------------------------
    print("\n--- Test 5: Atomic Batch Sales Import with Stock Deduction ---")
    # Current stock is 700. We will import 3 sales totaling 60 units (20 + 25 + 15).
    batch_sales = [
        {
            "product_id": product_id,
            "sale_date": "2026-11-20",
            "quantity": 20,
            "unit_price_inr": 85000.0,
            "channel": "In-Store",
            "notes": "Batch Item 1"
        },
        {
            "product_id": product_id,
            "sale_date": "2026-11-21",
            "quantity": 25,
            "unit_price_inr": 85000.0,
            "channel": "Online",
            "notes": "Batch Item 2"
        },
        {
            "product_id": product_id,
            "sale_date": "2026-11-22",
            "quantity": 15,
            "unit_price_inr": 85000.0,
            "channel": "Wholesale",
            "notes": "Batch Item 3"
        }
    ]

    import_res = http.post(f"{SUPABASE_URL}/rest/v1/rpc/import_sales_batch", headers=owner_headers, json={
        "p_business_id": biz_id,
        "p_sales": batch_sales,
        "p_deduct_stock": True
    }, timeout=10)
    assert import_res.status_code == 200, f"Batch import failed: {import_res.text}"
    import_data = import_res.json()
    assert import_data["success"] is True
    assert import_data["imported_count"] == 3

    # Verify database state
    p_check_after_batch = http.get(f"{SUPABASE_URL}/rest/v1/products?id=eq.{product_id}", headers=owner_headers, timeout=10).json()[0]
    expected_after_batch = 700 - 60  # 640
    assert p_check_after_batch["current_stock"] == expected_after_batch
    print(f"  [PASS] Batch of 3 sales (60 units) imported atomically. Stock updated from 700 to {expected_after_batch}.")

    # -------------------------------------------------------------------------
    # TEST 6: All-or-Nothing Rollback on Partial Import Failure
    # -------------------------------------------------------------------------
    print("\n--- Test 6: Atomic Rollback on Partial Import Failure (Zero Duplicate Risk) ---")
    # Count current sales in database before failed attempt
    sales_before = http.get(f"{SUPABASE_URL}/rest/v1/sales?business_id=eq.{biz_id}", headers=owner_headers, timeout=10).json()
    count_before = len(sales_before)

    # Batch with 1 valid item followed by 1 invalid item (fake product ID)
    bad_batch = [
        {
            "product_id": product_id,
            "sale_date": "2026-11-23",
            "quantity": 10,
            "unit_price_inr": 85000.0,
            "channel": "In-Store",
            "notes": "Should Be Rolled Back"
        },
        {
            "product_id": str(uuid.uuid4()),  # Invalid product
            "sale_date": "2026-11-23",
            "quantity": 10,
            "unit_price_inr": 85000.0,
            "channel": "In-Store",
            "notes": "Trigger Error"
        }
    ]

    bad_import_res = http.post(f"{SUPABASE_URL}/rest/v1/rpc/import_sales_batch", headers=owner_headers, json={
        "p_business_id": biz_id,
        "p_sales": bad_batch,
        "p_deduct_stock": True
    }, timeout=10)
    assert bad_import_res.status_code == 400
    print("  [Pass] RPC raised exception on invalid product in batch.")

    # Verify that NO items were inserted from the bad batch (transaction rolled back completely)
    sales_after = http.get(f"{SUPABASE_URL}/rest/v1/sales?business_id=eq.{biz_id}", headers=owner_headers, timeout=10).json()
    count_after = len(sales_after)
    assert count_after == count_before, f"Rollback failed! Expected {count_before} sales, found {count_after}."

    # Verify stock was untouched
    p_check_after_rollback = http.get(f"{SUPABASE_URL}/rest/v1/products?id=eq.{product_id}", headers=owner_headers, timeout=10).json()[0]
    assert p_check_after_rollback["current_stock"] == expected_after_batch, "Stock was modified despite batch failure!"
    print("  [PASS] Zero records inserted. Complete database rollback prevents duplicate records on retry.")

    print("\n================================================================================")
    print("ALL PRODUCTION SECURITY REMEDIATION TESTS PASSED (6/6)")
    print("================================================================================\n")

if __name__ == "__main__":
    run_security_remediation_tests()
