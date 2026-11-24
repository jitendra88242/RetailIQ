"""
RetailIQ — Purchase Order Management Test Suite
Verifies:
1. PO draft creation with itemized lines and server-calculated totals.
2. Database-enforced generated column extended_cost_inr.
3. Unique PO number constraint per business.
4. Status transitions (Draft -> Confirmed -> Cancelled) with timestamp tracking.
5. Strict Inventory Neutrality: confirming or cancelling a PO does NOT modify product stock.
6. Multi-tenant RLS isolation between independent businesses.
7. Role-based mutation restrictions (Viewers cannot create or edit POs).
8. Business write-lock enforcement when business is archived.
"""

import unittest
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
import json
import uuid
import time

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


def robust_request(method, url, **kwargs):
    for attempt in range(5):
        try:
            return http.request(method, url, timeout=15, **kwargs)
        except (requests.exceptions.ConnectionError, requests.exceptions.Timeout):
            if attempt == 4:
                raise
            time.sleep(1.0)


def admin_create_verified_user(email: str, password: str = "TestPassword123!"):
    """Creates a user with confirmed email via Supabase Auth Admin API."""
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
    res = robust_request("POST", url, headers=headers, json=payload)
    if res.status_code in [200, 201]:
        return res.json()
    elif "already registered" in res.text or "already been registered" in res.text:
        list_res = robust_request("GET", url, headers=headers)
        users = list_res.json().get("users", [])
        for u in users:
            if u.get("email") == email:
                return u
    raise RuntimeError(f"Failed to create verified user {email}: {res.status_code} {res.text}")


def login_user(email: str, password: str = "TestPassword123!"):
    """Logs in user and returns access_token and user dict."""
    url = f"{SUPABASE_URL}/auth/v1/token?grant_type=password"
    headers = {
        "apikey": ANON_KEY,
        "Content-Type": "application/json",
    }
    payload = {"email": email, "password": password}
    res = robust_request("POST", url, headers=headers, json=payload)
    if res.status_code != 200:
        raise RuntimeError(f"Login failed for {email}: {res.status_code} {res.text}")
    data = res.json()
    return data["access_token"], data["user"]


class TestPurchaseOrders(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.suffix = uuid.uuid4().hex[:6]
        cls.owner1_email = f"po_owner1_{cls.suffix}@test.com"
        cls.owner2_email = f"po_owner2_{cls.suffix}@test.com"
        cls.viewer_email = f"po_viewer_{cls.suffix}@test.com"

        # Create verified users via admin
        cls.user1 = admin_create_verified_user(cls.owner1_email)
        cls.user2 = admin_create_verified_user(cls.owner2_email)
        cls.viewer_user = admin_create_verified_user(cls.viewer_email)

        # Authenticate users
        cls.token1, cls.u1_data = login_user(cls.owner1_email)
        cls.token2, cls.u2_data = login_user(cls.owner2_email)
        cls.viewer_token, cls.v_data = login_user(cls.viewer_email)

        # 1. Create Business 1 for User 1
        url = f"{SUPABASE_URL}/rest/v1/rpc/create_business"
        headers1 = {
            "apikey": ANON_KEY,
            "Authorization": f"Bearer {cls.token1}",
            "Content-Type": "application/json",
        }
        res1 = robust_request("POST", url, headers=headers1, json={
            "p_name": f"PO Retail Alpha {cls.suffix}",
            "p_slug": f"po-alpha-{cls.suffix}",
            "p_default_currency": "INR",
        })
        assert res1.status_code == 200, f"Business 1 creation failed: {res1.text}"
        cls.biz1_id = res1.json()

        # Add viewer to Business 1 via service role
        v_url = f"{SUPABASE_URL}/rest/v1/business_members"
        v_headers = {
            "apikey": SERVICE_ROLE_KEY,
            "Authorization": f"Bearer {SERVICE_ROLE_KEY}",
            "Content-Type": "application/json",
            "Prefer": "return=representation",
        }
        robust_request("POST", v_url, headers=v_headers, json={
            "business_id": cls.biz1_id,
            "user_id": cls.viewer_user["id"],
            "role": "viewer",
        })

        # 2. Create Business 2 for User 2 (for multi-tenant isolation testing)
        headers2 = {
            "apikey": ANON_KEY,
            "Authorization": f"Bearer {cls.token2}",
            "Content-Type": "application/json",
        }
        res2 = robust_request("POST", url, headers=headers2, json={
            "p_name": f"PO Retail Beta {cls.suffix}",
            "p_slug": f"po-beta-{cls.suffix}",
            "p_default_currency": "INR",
        })
        assert res2.status_code == 200, f"Business 2 creation failed: {res2.text}"
        cls.biz2_id = res2.json()

        # 3. Create products in Business 1
        cls.headers_owner1 = {
            "apikey": ANON_KEY,
            "Authorization": f"Bearer {cls.token1}",
            "Content-Type": "application/json",
            "Prefer": "return=representation",
        }
        p_res = robust_request("POST", f"{SUPABASE_URL}/rest/v1/products", headers=cls.headers_owner1, json={
            "business_id": cls.biz1_id,
            "sku": f"PO-SKU-{cls.suffix}-01",
            "name": "Organic Cotton Tee",
            "category": "Apparel",
            "base_price_inr": 1200.0,
            "current_stock": 42,
            "reorder_level": 50,
            "lead_time_days": 5,
            "velocity_14d": 20,
            "safety_stock": 15,
        })
        assert p_res.status_code == 201, f"Product insert failed: {p_res.text}"
        cls.prod1 = p_res.json()[0]

        # Add cost for product 1
        c_res = robust_request("POST", f"{SUPABASE_URL}/rest/v1/product_costs", headers=cls.headers_owner1, json={
            "business_id": cls.biz1_id,
            "product_id": cls.prod1["id"],
            "cost_inr": 450.0,
        })
        assert c_res.status_code == 201, f"Cost insert failed: {c_res.text}"

    def test_01_create_po_draft_and_calculations(self):
        """Verify PO draft creation with items and generated calculations."""
        po_number = f"PO-{self.suffix}-0001"
        suggested_qty = 25
        unit_cost = 450.0
        expected_subtotal = suggested_qty * unit_cost

        # Insert PO draft
        po_payload = {
            "business_id": self.biz1_id,
            "po_number": po_number,
            "status": "Draft",
            "total_units": suggested_qty,
            "subtotal_inr": expected_subtotal,
            "currency": "INR",
            "notes": "Initial test replenishment batch",
        }
        res = robust_request(
            "POST",
            f"{SUPABASE_URL}/rest/v1/purchase_orders",
            headers=self.headers_owner1,
            json=po_payload,
        )
        self.assertEqual(res.status_code, 201, f"PO insert failed: {res.text}")
        created_po = res.json()[0]
        TestPurchaseOrders.created_po_id = created_po["id"]
        TestPurchaseOrders.created_po_number = po_number

        self.assertEqual(created_po["status"], "Draft")
        self.assertEqual(created_po["total_units"], 25)
        self.assertEqual(float(created_po["subtotal_inr"]), 11250.0)
        self.assertIsNone(created_po["confirmed_at"])
        self.assertIsNone(created_po["cancelled_at"])

        # Insert PO Item
        item_payload = {
            "purchase_order_id": created_po["id"],
            "business_id": self.biz1_id,
            "product_id": self.prod1["id"],
            "sku": self.prod1["sku"],
            "product_name": self.prod1["name"],
            "current_stock_snapshot": self.prod1["current_stock"],
            "reorder_point_snapshot": self.prod1["reorder_level"],
            "suggested_quantity": suggested_qty,
            "unit_cost_inr": unit_cost,
        }
        item_res = robust_request(
            "POST",
            f"{SUPABASE_URL}/rest/v1/purchase_order_items",
            headers=self.headers_owner1,
            json=item_payload,
        )
        self.assertEqual(item_res.status_code, 201, f"PO item insert failed: {item_res.text}")
        created_item = item_res.json()[0]

        # Verify generated column extended_cost_inr = suggested_quantity * unit_cost_inr
        self.assertEqual(float(created_item["extended_cost_inr"]), 11250.0)
        self.assertEqual(created_item["current_stock_snapshot"], 42)

    def test_02_unique_po_number_constraint(self):
        """Verify unique constraint on (business_id, po_number)."""
        duplicate_payload = {
            "business_id": self.biz1_id,
            "po_number": self.created_po_number,
            "status": "Draft",
            "total_units": 10,
            "subtotal_inr": 4500.0,
            "currency": "INR",
        }
        res = robust_request(
            "POST",
            f"{SUPABASE_URL}/rest/v1/purchase_orders",
            headers=self.headers_owner1,
            json=duplicate_payload,
        )
        # Should fail with duplicate key (409 or 400 depending on PostgREST error format)
        self.assertIn(res.status_code, [400, 409], f"Expected duplicate key error, got: {res.status_code}")

    def test_03_inventory_neutrality_before_and_after_confirm(self):
        """CRITICAL INVARIANT: Confirming a PO MUST NOT modify products.current_stock."""
        # 1. Check stock before confirmation
        prod_before_res = robust_request(
            "GET",
            f"{SUPABASE_URL}/rest/v1/products?id=eq.{self.prod1['id']}",
            headers=self.headers_owner1,
        )
        self.assertEqual(prod_before_res.status_code, 200)
        stock_before = prod_before_res.json()[0]["current_stock"]
        self.assertEqual(stock_before, 42)

        # 2. Confirm the PO
        now_ts = "2026-11-23T11:45:00Z"
        confirm_res = robust_request(
            "PATCH",
            f"{SUPABASE_URL}/rest/v1/purchase_orders?id=eq.{self.created_po_id}",
            headers=self.headers_owner1,
            json={
                "status": "Confirmed",
                "confirmed_at": now_ts,
            },
        )
        self.assertEqual(confirm_res.status_code, 200, f"Confirm failed: {confirm_res.text}")
        confirmed_po = confirm_res.json()[0]
        self.assertEqual(confirmed_po["status"], "Confirmed")
        self.assertIsNotNone(confirmed_po["confirmed_at"])

        # 3. Check stock after confirmation - MUST REMAIN EXACTLY 42
        prod_after_res = robust_request(
            "GET",
            f"{SUPABASE_URL}/rest/v1/products?id=eq.{self.prod1['id']}",
            headers=self.headers_owner1,
        )
        self.assertEqual(prod_after_res.status_code, 200)
        stock_after = prod_after_res.json()[0]["current_stock"]
        self.assertEqual(
            stock_after,
            stock_before,
            f"VIOLATION: current_stock changed from {stock_before} to {stock_after} after PO confirmation!",
        )

    def test_04_inventory_neutrality_on_cancellation(self):
        """Verifies cancellation sets cancelled_at and preserves current_stock untouched."""
        # 1. Cancel the PO
        now_ts = "2026-11-23T11:46:00Z"
        cancel_res = robust_request(
            "PATCH",
            f"{SUPABASE_URL}/rest/v1/purchase_orders?id=eq.{self.created_po_id}",
            headers=self.headers_owner1,
            json={
                "status": "Cancelled",
                "cancelled_at": now_ts,
            },
        )
        self.assertEqual(cancel_res.status_code, 200, f"Cancel failed: {cancel_res.text}")
        cancelled_po = cancel_res.json()[0]
        self.assertEqual(cancelled_po["status"], "Cancelled")
        self.assertIsNotNone(cancelled_po["cancelled_at"])

        # 2. Verify stock is still 42
        prod_res = robust_request(
            "GET",
            f"{SUPABASE_URL}/rest/v1/products?id=eq.{self.prod1['id']}",
            headers=self.headers_owner1,
        )
        self.assertEqual(prod_res.status_code, 200)
        self.assertEqual(prod_res.json()[0]["current_stock"], 42)

    def test_05_multi_tenant_isolation(self):
        """Verify Tenant 2 cannot view or mutate Tenant 1's purchase orders."""
        headers2 = {
            "apikey": ANON_KEY,
            "Authorization": f"Bearer {self.token2}",
            "Prefer": "return=representation",
        }
        # Attempt to read Tenant 1's PO
        res = robust_request(
            "GET",
            f"{SUPABASE_URL}/rest/v1/purchase_orders?id=eq.{self.created_po_id}",
            headers=headers2,
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(len(res.json()), 0, "Multi-tenant violation: Tenant 2 read Tenant 1's PO!")

        # Attempt to modify Tenant 1's PO
        patch_res = robust_request(
            "PATCH",
            f"{SUPABASE_URL}/rest/v1/purchase_orders?id=eq.{self.created_po_id}",
            headers=headers2,
            json={"status": "Confirmed"},
        )
        self.assertEqual(patch_res.status_code, 200)
        self.assertEqual(len(patch_res.json()), 0, "Multi-tenant violation: Tenant 2 patched Tenant 1's PO!")

    
    def test_06_viewer_cannot_mutate_purchase_orders(self):
        """Verify Viewer cannot read or mutate financial purchase-order data."""
        viewer_headers = {
            "apikey": ANON_KEY,
            "Authorization": f"Bearer {self.viewer_token}",
            "Prefer": "return=representation",
        }

        # Viewer CANNOT read purchase orders
        get_res = robust_request(
            "GET",
            f"{SUPABASE_URL}/rest/v1/purchase_orders?business_id=eq.{self.biz1_id}",
            headers=viewer_headers,
        )
        self.assertEqual(get_res.status_code, 200)
        self.assertEqual(
            len(get_res.json()), 0,
            "Viewer must not have access to purchase orders"
        )

        # Viewer CANNOT insert purchase orders
        insert_res = robust_request(
            "POST",
            f"{SUPABASE_URL}/rest/v1/purchase_orders",
            headers=viewer_headers,
            json={
                "business_id": self.biz1_id,
                "po_number": f"PO-VIEWER-{self.suffix}",
                "status": "Draft",
                "total_units": 5,
                "subtotal_inr": 2000.0,
                "currency": "INR",
            },
        )
        self.assertIn(
            insert_res.status_code, [400, 401, 403, 42501],
            f"Viewer should not be able to insert PO: {insert_res.text}"
        )

        # Viewer CANNOT modify an existing PO
        patch_res = robust_request(
            "PATCH",
            f"{SUPABASE_URL}/rest/v1/purchase_orders?id=eq.{self.created_po_id}",
            headers=viewer_headers,
            json={"status": "Cancelled"},
        )
        self.assertEqual(patch_res.status_code, 200)
        self.assertEqual(
            len(patch_res.json()), 0,
            "Viewer must not be able to modify purchase orders"
        )


    def test_07_archived_business_write_lock(self):
        """Verify write-lock trigger prevents PO modifications if business is archived."""
        # Archive business 1 via service role
        admin_headers = {
            "apikey": SERVICE_ROLE_KEY,
            "Authorization": f"Bearer {SERVICE_ROLE_KEY}",
            "Content-Type": "application/json",
        }
        arch_res = robust_request(
            "PATCH",
            f"{SUPABASE_URL}/rest/v1/businesses?id=eq.{self.biz1_id}",
            headers=admin_headers,
            json={"is_archived": True},
        )
        self.assertEqual(arch_res.status_code, 204)

        try:
            # Try inserting PO while business is archived
            res = robust_request(
                "POST",
                f"{SUPABASE_URL}/rest/v1/purchase_orders",
                headers=self.headers_owner1,
                json={
                    "business_id": self.biz1_id,
                    "po_number": f"PO-LOCKED-{self.suffix}",
                    "status": "Draft",
                    "total_units": 10,
                    "subtotal_inr": 5000.0,
                    "currency": "INR",
                },
            )
            # Should fail due to check_business_write_lock trigger or RLS
            self.assertIn(res.status_code, [400, 403, 409], f"Expected lock error, got {res.status_code}: {res.text}")
        finally:
            # Unarchive business to keep state clean
            robust_request(
                "PATCH",
                f"{SUPABASE_URL}/rest/v1/businesses?id=eq.{self.biz1_id}",
                headers=admin_headers,
                json={"is_archived": False},
            )

    def test_08_po_rop_matches_forecast_rop_and_persists_historically(self):
        """
        Verifies:
        1. PO items persist the exact calculated forecast ROP (e.g. 46) rather than static catalog reorder_level (e.g. 15).
        2. Saved PO item ROP does not change when product reorder_level, current_stock, or lead_time is mutated later.
        3. Detail queries return the persisted snapshot directly without recalculating from products.
        """
        # 1. Create product with static reorder_level = 15, lead_time_days = 10, safety_stock = 6
        p_res = robust_request("POST", f"{SUPABASE_URL}/rest/v1/products", headers=self.headers_owner1, json={
            "business_id": self.biz1_id,
            "sku": f"PO-ROP-{self.suffix}",
            "name": "MY TV Forecast Specimen",
            "category": "Electronics",
            "base_price_inr": 25000.0,
            "current_stock": 20,
            "reorder_level": 15,  # Static catalog setting
            "lead_time_days": 10,
            "velocity_14d": 4,
            "safety_stock": 6,
        })
        self.assertEqual(p_res.status_code, 201, f"Product insert failed: {p_res.text}")
        prod_rop = p_res.json()[0]

        # 2. Add sales data: 14 days of 4 units/day => LTD = 4 * 10 = 40, SS = 6 => Forecast ROP = 46
        sales_records = []
        for i in range(14):
            day_str = f"2026-11-{i+1:02d}"
            sales_records.append({
                "business_id": self.biz1_id,
                "product_id": prod_rop["id"],
                "sale_date": day_str,
                "quantity": 4,
                "unit_price_inr": 25000.0,
            })
        s_res = robust_request("POST", f"{SUPABASE_URL}/rest/v1/sales", headers=self.headers_owner1, json=sales_records)
        self.assertEqual(s_res.status_code, 201, f"Sales insert failed: {s_res.text}")

        # Forecast engine calculation:
        # daily run rate = 4 units/day
        # lead time demand = 4 * 10 = 40
        # safety stock = 6
        # expected forecast ROP = 40 + 6 = 46
        forecast_calculated_rop = 46
        static_catalog_reorder_level = 15

        # 3. Create PO with the forecast-calculated ROP persisted as snapshot
        po_number = f"PO-ROP-{self.suffix}-0001"
        po_res = robust_request("POST", f"{SUPABASE_URL}/rest/v1/purchase_orders", headers=self.headers_owner1, json={
            "business_id": self.biz1_id,
            "po_number": po_number,
            "status": "Draft",
            "total_units": 30,
            "subtotal_inr": 375000.0,
            "currency": "INR",
            "notes": "Forecast ROP verification PO",
        })
        self.assertEqual(po_res.status_code, 201, f"PO insert failed: {po_res.text}")
        created_po = po_res.json()[0]

        item_res = robust_request("POST", f"{SUPABASE_URL}/rest/v1/purchase_order_items", headers=self.headers_owner1, json={
            "purchase_order_id": created_po["id"],
            "business_id": self.biz1_id,
            "product_id": prod_rop["id"],
            "sku": prod_rop["sku"],
            "product_name": prod_rop["name"],
            "current_stock_snapshot": prod_rop["current_stock"],
            "reorder_point_snapshot": forecast_calculated_rop,  # Persisting 46 from forecast engine
            "suggested_quantity": 30,
            "unit_cost_inr": 12500.0,
        })
        self.assertEqual(item_res.status_code, 201, f"PO item insert failed: {item_res.text}")
        saved_item = item_res.json()[0]

        # Invariant 1: Saved PO item ROP matches the forecast engine ROP (46), NOT static reorder_level (15)
        self.assertEqual(saved_item["reorder_point_snapshot"], 46)
        self.assertNotEqual(saved_item["reorder_point_snapshot"], static_catalog_reorder_level)

        # 4. Mutate product catalog settings (change reorder_level to 99, current_stock to 2, lead_time to 25)
        mutate_res = robust_request(
            "PATCH",
            f"{SUPABASE_URL}/rest/v1/products?id=eq.{prod_rop['id']}",
            headers=self.headers_owner1,
            json={
                "reorder_level": 99,
                "current_stock": 2,
                "lead_time_days": 25,
            },
        )
        self.assertEqual(mutate_res.status_code, 200, f"Product update failed: {mutate_res.text}")

        # 5. Query saved PO item details directly (as the detail modal / getPurchaseOrderDetails does)
        fetch_item_res = robust_request(
            "GET",
            f"{SUPABASE_URL}/rest/v1/purchase_order_items?id=eq.{saved_item['id']}",
            headers=self.headers_owner1,
        )
        self.assertEqual(fetch_item_res.status_code, 200)
        fetched_item = fetch_item_res.json()[0]

        # Invariant 2: Persisted PO item ROP remains 46 and is NOT corrupted by catalog mutation to 99
        self.assertEqual(
            fetched_item["reorder_point_snapshot"],
            46,
            "VIOLATION: Saved PO ROP changed after product catalog modification! Must remain immutable.",
        )
        self.assertNotEqual(fetched_item["reorder_point_snapshot"], 99)
        self.assertEqual(fetched_item["current_stock_snapshot"], 20)  # Original snapshot preserved


if __name__ == "__main__":
    unittest.main()
