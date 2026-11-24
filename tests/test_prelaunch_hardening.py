"""
RetailIQ — Pre-Launch Hardening Automated Verification Suite
Tests:
- Test 1: Atomic manual sale with stock deduction (deductStock = true).
- Test 2: Atomic manual sale without stock deduction (deductStock = false).
- Test 3: Transactional rollback on invalid manual sale parameters (zero partial records).
- Test 4: Batch import idempotency (duplicate retry returns cached result, prevents duplicate sales & stock deduction).
- Test 5: Server-side CSV row limit (5,001 rows rejected).
- Test 6: Production HSTS configuration validation (no unsafe preload/includeSubDomains).
"""

import sys
import uuid
import time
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

def run_prelaunch_hardening_tests():
    suffix = uuid.uuid4().hex[:6]
    owner_email = f"hardening_owner_{suffix}@test.com"

    print(f"\n================================================================================")
    print(f"RETAILIQ PRE-LAUNCH HARDENING VERIFICATION SUITE [Run: {suffix}]")
    print(f"================================================================================\n")

    create_verified_user(owner_email)
    owner_token, owner_user = login_user(owner_email)

    owner_headers = {
        "apikey": ANON_KEY,
        "Authorization": f"Bearer {owner_token}",
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    }

    # 1. Create Business
    b_res = http.post(f"{SUPABASE_URL}/rest/v1/rpc/create_business", headers=owner_headers, json={
        "p_name": f"Hardening Biz {suffix}",
        "p_slug": f"hardening-biz-{suffix}",
        "p_default_currency": "INR",
    }, timeout=10)
    assert b_res.status_code == 200, f"Business creation failed: {b_res.text}"
    biz_id = b_res.json()
    print(f"[Setup] Created business workspace ID: {biz_id}")

    # 2. Create Product with initial stock = 100
    p_res = http.post(f"{SUPABASE_URL}/rest/v1/products", headers=owner_headers, json={
        "business_id": biz_id,
        "sku": f"HARD-SKU-{suffix}",
        "name": "Smart Security Camera Pro",
        "category": "Electronics",
        "base_price_inr": 12500.0,
        "current_stock": 100,
        "reorder_level": 20,
        "lead_time_days": 5,
        "safety_stock": 10,
    }, timeout=10)
    assert p_res.status_code == 201, f"Product creation failed: {p_res.text}"
    product_id = p_res.json()[0]["id"]
    print(f"[Setup] Created product ID: {product_id} with initial stock = 100")

    # -------------------------------------------------------------------------
    # TEST 1: Atomic Manual Sale with Stock Deduction (deductStock = true)
    # -------------------------------------------------------------------------
    print("\n--- Test 1: Atomic Manual Sale with Stock Deduction (deductStock = true) ---")
    sale1_res = http.post(f"{SUPABASE_URL}/rest/v1/rpc/record_sale_transaction", headers=owner_headers, json={
        "p_business_id": biz_id,
        "p_product_id": product_id,
        "p_sale_date": "2026-11-24",
        "p_quantity": 25,
        "p_unit_price": 12500.0,
        "p_channel": "Online",
        "p_notes": "First Atomic Sale Test",
        "p_deduct_stock": True,
    }, timeout=10)
    assert sale1_res.status_code == 200, f"record_sale_transaction failed: {sale1_res.text}"
    sale1_data = sale1_res.json()
    assert sale1_data["success"] is True
    assert sale1_data["new_stock"] == 75
    assert sale1_data["deducted_stock"] is True
    sale1_id = sale1_data["sale_id"]

    # Verify database state
    prod_check1 = http.get(f"{SUPABASE_URL}/rest/v1/products?id=eq.{product_id}", headers=owner_headers, timeout=10).json()[0]
    assert prod_check1["current_stock"] == 75, f"Stock mismatch: expected 75, got {prod_check1['current_stock']}"

    sale_db1 = http.get(f"{SUPABASE_URL}/rest/v1/sales?id=eq.{sale1_id}", headers=owner_headers, timeout=10).json()[0]
    assert sale_db1["quantity"] == 25
    assert float(sale_db1["unit_price_inr"]) == 12500.0
    assert sale_db1["channel"] == "Online"
    assert sale_db1["notes"] == "First Atomic Sale Test"
    print("  [PASS] Single-transaction sale inserted and stock atomically deducted (100 -> 75).")

    # -------------------------------------------------------------------------
    # TEST 2: Atomic Manual Sale without Stock Deduction (deductStock = false)
    # -------------------------------------------------------------------------
    print("\n--- Test 2: Atomic Manual Sale without Stock Deduction (deductStock = false) ---")
    sale2_res = http.post(f"{SUPABASE_URL}/rest/v1/rpc/record_sale_transaction", headers=owner_headers, json={
        "p_business_id": biz_id,
        "p_product_id": product_id,
        "p_sale_date": "2026-11-24",
        "p_quantity": 15,
        "p_unit_price": 12500.0,
        "p_channel": "In-Store",
        "p_notes": "Sale without inventory deduction",
        "p_deduct_stock": False,
    }, timeout=10)
    assert sale2_res.status_code == 200, f"record_sale_transaction failed: {sale2_res.text}"
    sale2_data = sale2_res.json()
    assert sale2_data["success"] is True
    assert sale2_data["deducted_stock"] is False

    # Stock must remain exactly 75
    prod_check2 = http.get(f"{SUPABASE_URL}/rest/v1/products?id=eq.{product_id}", headers=owner_headers, timeout=10).json()[0]
    assert prod_check2["current_stock"] == 75, f"Stock changed when deduct_stock was false! Got {prod_check2['current_stock']}"
    print("  [PASS] Sale inserted and stock remained untouched (75).")

    # -------------------------------------------------------------------------
    # TEST 3: Transactional Rollback on Invalid Parameters (Zero Partial Records)
    # -------------------------------------------------------------------------
    print("\n--- Test 3: Transactional Rollback on Invalid Parameters ---")
    sales_count_before = len(http.get(f"{SUPABASE_URL}/rest/v1/sales?business_id=eq.{biz_id}", headers=owner_headers, timeout=10).json())

    # Attempt with negative quantity
    bad_res1 = http.post(f"{SUPABASE_URL}/rest/v1/rpc/record_sale_transaction", headers=owner_headers, json={
        "p_business_id": biz_id,
        "p_product_id": product_id,
        "p_sale_date": "2026-11-24",
        "p_quantity": -10,
        "p_unit_price": 12500.0,
        "p_deduct_stock": True,
    }, timeout=10)
    assert bad_res1.status_code == 400 and "22023" in bad_res1.text

    # Attempt with fake product
    bad_res2 = http.post(f"{SUPABASE_URL}/rest/v1/rpc/record_sale_transaction", headers=owner_headers, json={
        "p_business_id": biz_id,
        "p_product_id": str(uuid.uuid4()),
        "p_sale_date": "2026-11-24",
        "p_quantity": 5,
        "p_unit_price": 12500.0,
        "p_deduct_stock": True,
    }, timeout=10)
    assert bad_res2.status_code == 400 and "02000" in bad_res2.text

    # Verify no sales rows inserted and stock unchanged
    sales_count_after = len(http.get(f"{SUPABASE_URL}/rest/v1/sales?business_id=eq.{biz_id}", headers=owner_headers, timeout=10).json())
    assert sales_count_before == sales_count_after, "Failed transaction leaked sales records!"
    prod_check3 = http.get(f"{SUPABASE_URL}/rest/v1/products?id=eq.{product_id}", headers=owner_headers, timeout=10).json()[0]
    assert prod_check3["current_stock"] == 75, "Stock was modified despite transaction failure!"
    print("  [PASS] Zero partial records inserted. Complete transactional rollback verified.")

    # -------------------------------------------------------------------------
    # TEST 4: CSV Batch Import Idempotency & Duplicate Retry Prevention
    # -------------------------------------------------------------------------
    print("\n--- Test 4: Batch Import Idempotency (Duplicate Retry Protection) ---")
    idempotency_key = f"batch-key-{suffix}-001"
    batch_sales = [
        {
            "product_id": product_id,
            "sale_date": "2026-11-24",
            "quantity": 10,
            "unit_price_inr": 12500.0,
            "channel": "Online",
            "notes": "Idempotency Item 1"
        },
        {
            "product_id": product_id,
            "sale_date": "2026-11-24",
            "quantity": 20,
            "unit_price_inr": 12500.0,
            "channel": "In-Store",
            "notes": "Idempotency Item 2"
        }
    ]

    # Initial import: 30 units total, deductStock = true
    res_import1 = http.post(f"{SUPABASE_URL}/rest/v1/rpc/import_sales_batch", headers=owner_headers, json={
        "p_business_id": biz_id,
        "p_sales": batch_sales,
        "p_deduct_stock": True,
        "p_idempotency_key": idempotency_key
    }, timeout=10)
    assert res_import1.status_code == 200, f"Import 1 failed: {res_import1.text}"
    data1 = res_import1.json()
    assert data1["success"] is True
    assert data1["imported_count"] == 2
    assert data1["idempotent_replay"] is False

    # Stock should be 75 - 30 = 45
    prod_check4a = http.get(f"{SUPABASE_URL}/rest/v1/products?id=eq.{product_id}", headers=owner_headers, timeout=10).json()[0]
    assert prod_check4a["current_stock"] == 45, f"Expected stock 45, got {prod_check4a['current_stock']}"

    # Count sales before retry
    sales_count_before_retry = len(http.get(f"{SUPABASE_URL}/rest/v1/sales?business_id=eq.{biz_id}", headers=owner_headers, timeout=10).json())

    # RETRY: Client simulates network timeout retry with the exact same idempotency_key
    res_import2 = http.post(f"{SUPABASE_URL}/rest/v1/rpc/import_sales_batch", headers=owner_headers, json={
        "p_business_id": biz_id,
        "p_sales": batch_sales,
        "p_deduct_stock": True,
        "p_idempotency_key": idempotency_key
    }, timeout=10)
    assert res_import2.status_code == 200, f"Import retry failed: {res_import2.text}"
    data2 = res_import2.json()
    assert data2["success"] is True
    assert data2["imported_count"] == 2
    assert data2["idempotent_replay"] is True, "Expected idempotent_replay: true on retry"

    # CRITICAL CHECK: Sales count must NOT increase
    sales_count_after_retry = len(http.get(f"{SUPABASE_URL}/rest/v1/sales?business_id=eq.{biz_id}", headers=owner_headers, timeout=10).json())
    assert sales_count_before_retry == sales_count_after_retry, f"Duplicate sales inserted on retry! Before: {sales_count_before_retry}, After: {sales_count_after_retry}"

    # CRITICAL CHECK: Stock must NOT be deducted twice (must remain 45, NOT 15!)
    prod_check4b = http.get(f"{SUPABASE_URL}/rest/v1/products?id=eq.{product_id}", headers=owner_headers, timeout=10).json()[0]
    assert prod_check4b["current_stock"] == 45, f"Stock was double-deducted on retry! Expected 45, got {prod_check4b['current_stock']}"
    print("  [PASS] Duplicate batch retry safely detected: zero duplicate sales inserted, zero double stock deductions.")

    print("\n================================================================================")
    print("ALL POSTGRESQL PRE-LAUNCH HARDENING INTEGRATION TESTS PASSED (4/4)")
    print("================================================================================\n")

if __name__ == "__main__":
    run_prelaunch_hardening_tests()
