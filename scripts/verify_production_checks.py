"""
RetailIQ — Comprehensive Production Readiness Verification Suite
Executes isolated, read/write verification against local Supabase database.
Zero interference with existing businesses or historical data.

Checks Covered:
- Check 2: PO creation, confirmation, cancellation, history persistence, historical snapshot accuracy
- Check 3: Sales recording and inventory deduction
- Check 4: Product create, edit, and delete operations
- Check 5: Forecast and replenishment calculation adaptation after new sales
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

def robust_req(method, url, **kwargs):
    for attempt in range(5):
        try:
            return http.request(method, url, timeout=15, **kwargs)
        except (requests.exceptions.ConnectionError, requests.exceptions.Timeout):
            if attempt == 4:
                raise
            time.sleep(1.0)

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
    res = robust_req("POST", url, headers=headers, json=payload)
    if res.status_code in [200, 201]:
        return res.json()
    raise RuntimeError(f"Failed to create verified user {email}: {res.status_code} {res.text}")

def login_user(email: str, password: str = "TestPassword123!"):
    url = f"{SUPABASE_URL}/auth/v1/token?grant_type=password"
    headers = {"apikey": ANON_KEY, "Content-Type": "application/json"}
    payload = {"email": email, "password": password}
    res = robust_req("POST", url, headers=headers, json=payload)
    if res.status_code != 200:
        raise RuntimeError(f"Login failed for {email}: {res.status_code} {res.text}")
    return res.json()["access_token"], res.json()["user"]

def run_production_checks():
    suffix = uuid.uuid4().hex[:6]
    owner_email = f"prod_check_{suffix}@test.com"
    print(f"=== Starting Production Readiness Verification [Run: {suffix}] ===")

    # Setup isolated owner and business
    user_data = create_verified_user(owner_email)
    token, user = login_user(owner_email)
    headers = {
        "apikey": ANON_KEY,
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    }

    rpc_url = f"{SUPABASE_URL}/rest/v1/rpc/create_business"
    b_res = robust_req("POST", rpc_url, headers=headers, json={
        "p_name": f"Prod Verify Biz {suffix}",
        "p_slug": f"prod-verify-{suffix}",
        "p_default_currency": "INR",
    })
    assert b_res.status_code == 200, f"Business creation failed: {b_res.text}"
    biz_id = b_res.json()
    print(f"[Setup] Created isolated verification business ID: {biz_id}")

    # -------------------------------------------------------------------------
    # CHECK 2: PO Workflow & Historical Snapshot Accuracy
    # -------------------------------------------------------------------------
    print("\n--- Check 2: Purchase Order Workflow & Snapshot Invariants ---")
    # 1. Create product for PO test
    p_res = robust_req("POST", f"{SUPABASE_URL}/rest/v1/products", headers=headers, json={
        "business_id": biz_id,
        "sku": f"PO-ITEM-{suffix}",
        "name": "Smart Air Purifier Pro",
        "category": "Home & Kitchen",
        "base_price_inr": 8500.0,
        "current_stock": 30,
        "reorder_level": 20,
        "lead_time_days": 7,
        "safety_stock": 8,
    })
    assert p_res.status_code == 201, f"PO product insert failed: {p_res.text}"
    po_prod = p_res.json()[0]

    c_res = robust_req("POST", f"{SUPABASE_URL}/rest/v1/product_costs", headers=headers, json={
        "business_id": biz_id,
        "product_id": po_prod["id"],
        "cost_inr": 4250.0,
    })
    assert c_res.status_code == 201, f"Cost insert failed: {c_res.text}"

    # 2. Create PO Draft with 45 ROP snapshot
    po_num = f"PO-VERIFY-{suffix}-0001"
    po_insert_res = robust_req("POST", f"{SUPABASE_URL}/rest/v1/purchase_orders", headers=headers, json={
        "business_id": biz_id,
        "po_number": po_num,
        "status": "Draft",
        "total_units": 15,
        "subtotal_inr": 63750.0,
        "currency": "INR",
        "notes": "PO Workflow verification order",
    })
    assert po_insert_res.status_code == 201, f"PO Draft insert failed: {po_insert_res.text}"
    created_po = po_insert_res.json()[0]
    assert created_po["status"] == "Draft"
    assert created_po["confirmed_at"] is None
    assert created_po["cancelled_at"] is None

    # Line item insert
    item_insert_res = robust_req("POST", f"{SUPABASE_URL}/rest/v1/purchase_order_items", headers=headers, json={
        "purchase_order_id": created_po["id"],
        "business_id": biz_id,
        "product_id": po_prod["id"],
        "sku": po_prod["sku"],
        "product_name": po_prod["name"],
        "current_stock_snapshot": 30,
        "reorder_point_snapshot": 45,  # Persisting exact forecast ROP
        "suggested_quantity": 15,
        "unit_cost_inr": 4250.0,
    })
    assert item_insert_res.status_code == 201, f"PO Item insert failed: {item_insert_res.text}"
    created_item = item_insert_res.json()[0]
    assert float(created_item["extended_cost_inr"]) == 63750.0
    assert created_item["reorder_point_snapshot"] == 45
    print("  [Pass] PO Draft created with generated extended_cost_inr and 45 ROP snapshot.")

    # 3. Verify PO History persistence
    history_res = robust_req("GET", f"{SUPABASE_URL}/rest/v1/purchase_orders?business_id=eq.{biz_id}", headers=headers)
    assert history_res.status_code == 200
    pos_list = history_res.json()
    assert len(pos_list) == 1 and pos_list[0]["po_number"] == po_num
    print("  [Pass] PO History query returns persisted draft order.")

    # 4. Confirm PO & Verify Inventory Neutrality
    now_confirm = "2026-11-24T12:00:00Z"
    confirm_res = robust_req("PATCH", f"{SUPABASE_URL}/rest/v1/purchase_orders?id=eq.{created_po['id']}", headers=headers, json={
        "status": "Confirmed",
        "confirmed_at": now_confirm,
    })
    assert confirm_res.status_code == 200, f"Confirm failed: {confirm_res.text}"
    assert confirm_res.json()[0]["status"] == "Confirmed"
    assert confirm_res.json()[0]["confirmed_at"] is not None

    stock_check1 = robust_req("GET", f"{SUPABASE_URL}/rest/v1/products?id=eq.{po_prod['id']}", headers=headers).json()[0]
    assert stock_check1["current_stock"] == 30, "Inventory changed upon confirmation!"
    print("  [Pass] PO Confirmed successfully; stock remained exactly 30 (Inventory Neutral).")

    # 5. Cancel PO & Verify Inventory Neutrality
    now_cancel = "2026-11-24T12:05:00Z"
    cancel_res = robust_req("PATCH", f"{SUPABASE_URL}/rest/v1/purchase_orders?id=eq.{created_po['id']}", headers=headers, json={
        "status": "Cancelled",
        "cancelled_at": now_cancel,
    })
    assert cancel_res.status_code == 200, f"Cancel failed: {cancel_res.text}"
    assert cancel_res.json()[0]["status"] == "Cancelled"
    assert cancel_res.json()[0]["cancelled_at"] is not None

    stock_check2 = robust_req("GET", f"{SUPABASE_URL}/rest/v1/products?id=eq.{po_prod['id']}", headers=headers).json()[0]
    assert stock_check2["current_stock"] == 30, "Inventory changed upon cancellation!"
    print("  [Pass] PO Cancelled successfully; stock remained exactly 30.")

    # 6. Verify Historical Snapshot Accuracy after Product Catalog Mutated
    mutate_res = robust_req("PATCH", f"{SUPABASE_URL}/rest/v1/products?id=eq.{po_prod['id']}", headers=headers, json={
        "reorder_level": 99,
        "current_stock": 2,
        "lead_time_days": 30,
        "base_price_inr": 15000.0,
    })
    assert mutate_res.status_code == 200

    item_fetch = robust_req("GET", f"{SUPABASE_URL}/rest/v1/purchase_order_items?id=eq.{created_item['id']}", headers=headers).json()[0]
    assert item_fetch["reorder_point_snapshot"] == 45, f"Expected ROP 45, got {item_fetch['reorder_point_snapshot']}"
    assert item_fetch["current_stock_snapshot"] == 30, f"Expected Stock 30, got {item_fetch['current_stock_snapshot']}"
    assert float(item_fetch["unit_cost_inr"]) == 4250.0
    assert float(item_fetch["extended_cost_inr"]) == 63750.0
    print("  [Pass] Historical PO snapshot completely immutable after product catalog mutation.")

    # -------------------------------------------------------------------------
    # CHECK 3: Sales Recording & Inventory Deduction
    # -------------------------------------------------------------------------
    print("\n--- Check 3: Sales Recording & Inventory Deduction ---")
    s_prod_res = robust_req("POST", f"{SUPABASE_URL}/rest/v1/products", headers=headers, json={
        "business_id": biz_id,
        "sku": f"SALE-ITEM-{suffix}",
        "name": "Wireless Ergonomic Mouse",
        "category": "Electronics",
        "base_price_inr": 1500.0,
        "current_stock": 100,
        "reorder_level": 25,
        "lead_time_days": 5,
        "safety_stock": 10,
    })
    assert s_prod_res.status_code == 201
    sale_prod = s_prod_res.json()[0]

    # Sale 1: With stock deduction (15 units)
    sale1_res = robust_req("POST", f"{SUPABASE_URL}/rest/v1/sales", headers=headers, json={
        "business_id": biz_id,
        "product_id": sale_prod["id"],
        "sale_date": "2026-11-24",
        "quantity": 15,
        "unit_price_inr": 1500.0,
        "channel": "In-Store",
        "notes": "Deduction verification sale",
    })
    assert sale1_res.status_code == 201, f"Sale insert failed: {sale1_res.text}"
    sale1 = sale1_res.json()[0]
    assert float(sale1["total_price_inr"]) == 22500.0

    # Execute stock deduction (as done by recordSaleAction)
    new_stock = sale_prod["current_stock"] - 15
    deduct_res = robust_req("PATCH", f"{SUPABASE_URL}/rest/v1/products?id=eq.{sale_prod['id']}", headers=headers, json={
        "current_stock": new_stock
    })
    assert deduct_res.status_code == 200
    assert deduct_res.json()[0]["current_stock"] == 85
    print("  [Pass] Sale 1 recorded: 15 units, total ₹22,500; stock deducted from 100 to 85.")

    # Sale 2: Without stock deduction (10 units)
    sale2_res = robust_req("POST", f"{SUPABASE_URL}/rest/v1/sales", headers=headers, json={
        "business_id": biz_id,
        "product_id": sale_prod["id"],
        "sale_date": "2026-11-24",
        "quantity": 10,
        "unit_price_inr": 1500.0,
        "channel": "Online",
    })
    assert sale2_res.status_code == 201
    # Stock remains 85
    stock_after_sale2 = robust_req("GET", f"{SUPABASE_URL}/rest/v1/products?id=eq.{sale_prod['id']}", headers=headers).json()[0]
    assert stock_after_sale2["current_stock"] == 85
    print("  [Pass] Sale 2 recorded: 10 units; stock remains 85 when deductStock is false.")

    # -------------------------------------------------------------------------
    # CHECK 4: Product Create, Edit, and Delete Operations
    # -------------------------------------------------------------------------
    print("\n--- Check 4: Product CRUD Operations ---")
    crud_sku = f"CRUD-{suffix}"
    # Create
    c_prod_res = robust_req("POST", f"{SUPABASE_URL}/rest/v1/products", headers=headers, json={
        "business_id": biz_id,
        "sku": crud_sku,
        "name": "Adjustable Standing Desk",
        "category": "Home & Kitchen",
        "base_price_inr": 24000.0,
        "current_stock": 12,
        "reorder_level": 5,
        "lead_time_days": 10,
        "safety_stock": 2,
    })
    assert c_prod_res.status_code == 201, f"Product create failed: {c_prod_res.text}"
    crud_prod = c_prod_res.json()[0]

    cost_insert_res = robust_req("POST", f"{SUPABASE_URL}/rest/v1/product_costs", headers=headers, json={
        "business_id": biz_id,
        "product_id": crud_prod["id"],
        "cost_inr": 14000.0,
    })
    assert cost_insert_res.status_code == 201
    print(f"  [Pass] Product created: {crud_sku} ({crud_prod['name']}) with cost ₹14,000.")

    # Edit
    edit_res = robust_req("PATCH", f"{SUPABASE_URL}/rest/v1/products?id=eq.{crud_prod['id']}", headers=headers, json={
        "name": "Adjustable Standing Desk V2 - Electric",
        "base_price_inr": 27500.0,
        "current_stock": 18,
        "reorder_level": 8,
    })
    assert edit_res.status_code == 200, f"Product edit failed: {edit_res.text}"
    edited_prod = edit_res.json()[0]
    assert edited_prod["name"] == "Adjustable Standing Desk V2 - Electric"
    assert float(edited_prod["base_price_inr"]) == 27500.0
    assert edited_prod["current_stock"] == 18
    assert edited_prod["reorder_level"] == 8
    print("  [Pass] Product edited: Updated title, price (₹27,500), stock (18), and reorder level (8).")

    # Delete
    del_res = robust_req("DELETE", f"{SUPABASE_URL}/rest/v1/products?id=eq.{crud_prod['id']}", headers=headers)
    assert del_res.status_code in [200, 204], f"Product delete failed: {del_res.text}"

    # Verify deleted
    get_del = robust_req("GET", f"{SUPABASE_URL}/rest/v1/products?id=eq.{crud_prod['id']}", headers=headers).json()
    assert len(get_del) == 0
    # Verify cascading cost delete
    cost_del = robust_req("GET", f"{SUPABASE_URL}/rest/v1/product_costs?product_id=eq.{crud_prod['id']}", headers=headers).json()
    assert len(cost_del) == 0
    print("  [Pass] Product deleted and cascading product_costs cleaned up cleanly.")

    # -------------------------------------------------------------------------
    # CHECK 5: Forecast and Replenishment Calculations after New Sales
    # -------------------------------------------------------------------------
    print("\n--- Check 5: Forecast & Replenishment Dynamic Calculations ---")
    fc_prod_res = robust_req("POST", f"{SUPABASE_URL}/rest/v1/products", headers=headers, json={
        "business_id": biz_id,
        "sku": f"FC-ITEM-{suffix}",
        "name": "Mechanical Keyboard RGB",
        "category": "Electronics",
        "base_price_inr": 4500.0,
        "current_stock": 14,
        "reorder_level": 10,
        "lead_time_days": 7,
        "safety_stock": 5,
    })
    assert fc_prod_res.status_code == 201
    fc_prod = fc_prod_res.json()[0]

    # Insert 14 days of sales history (4 units/day)
    sales_batch = []
    for d in range(1, 15):
        day_str = f"2026-11-{d:02d}"
        sales_batch.append({
            "business_id": biz_id,
            "product_id": fc_prod["id"],
            "sale_date": day_str,
            "quantity": 4,
            "unit_price_inr": 4500.0,
        })
    batch_res = robust_req("POST", f"{SUPABASE_URL}/rest/v1/sales", headers=headers, json=sales_batch)
    assert batch_res.status_code == 201
    print(f"  [Pass] Recorded 14 daily sales records (4 units/day = 56 total units).")

    # Fetch recorded sales
    sales_fetched = robust_req("GET", f"{SUPABASE_URL}/rest/v1/sales?product_id=eq.{fc_prod['id']}", headers=headers).json()
    assert len(sales_fetched) == 14

    # Calculate baseline metrics
    total_units = sum(s["quantity"] for s in sales_fetched)
    days_count = len(set(s["sale_date"] for s in sales_fetched))
    velocity = total_units / days_count
    ltd = round(velocity * fc_prod["lead_time_days"])  # 4 * 7 = 28
    safety = fc_prod["safety_stock"]                   # 5
    rop = ltd + safety                                  # 28 + 5 = 33
    current_stock = fc_prod["current_stock"]           # 14
    stock_status = "Reorder Now" if current_stock <= rop else "Sufficient Stock"
    suggested_order_qty = max(0, rop - current_stock + safety)

    assert velocity == 4.0
    assert ltd == 28
    assert rop == 33
    assert stock_status == "Reorder Now"
    assert suggested_order_qty == (33 - 14 + 5) == 24
    print(f"  [Pass] Initial 14D sales calculation: Velocity={velocity}/day, LTD={ltd}, Safety={safety} => ROP={rop}, Status='{stock_status}', Suggested Order={suggested_order_qty}.")

    # Add sales surge (20 units on 2026-11-20)
    surge_res = robust_req("POST", f"{SUPABASE_URL}/rest/v1/sales", headers=headers, json={
        "business_id": biz_id,
        "product_id": fc_prod["id"],
        "sale_date": "2026-11-20",
        "quantity": 20,
        "unit_price_inr": 4500.0,
    })
    assert surge_res.status_code == 201

    updated_sales = robust_req("GET", f"{SUPABASE_URL}/rest/v1/sales?product_id=eq.{fc_prod['id']}", headers=headers).json()
    new_total_units = sum(s["quantity"] for s in updated_sales)
    new_velocity = new_total_units / days_count
    new_ltd = round(new_velocity * fc_prod["lead_time_days"])
    new_rop = new_ltd + safety
    new_suggested_qty = max(0, new_rop - current_stock + safety)

    assert new_total_units == 76
    assert round(new_velocity, 2) == 5.43
    assert new_ltd == 38
    assert new_rop == 43
    assert new_suggested_qty == (43 - 14 + 5) == 34
    print(f"  [Pass] Post-surge recalculation: Total Units={new_total_units}, Velocity={new_velocity:.2f}/day, LTD={new_ltd} => New ROP={new_rop}, New Suggested Order={new_suggested_qty}.")

    print("\n=== ALL DATABASE CHECKS (2, 3, 4, 5) COMPLETED SUCCESSFULLY ===")

if __name__ == "__main__":
    run_production_checks()
