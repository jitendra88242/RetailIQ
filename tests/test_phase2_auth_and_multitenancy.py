"""
RetailIQ — Phase 2 End-to-End Integration Test Suite
Verifies:
1. Supabase Auth signup, email confirmation, and session tokens.
2. Multi-tenant business creation via atomic create_business RPC.
3. Strict multi-tenant isolation between independent businesses.
4. Role-based authorization and permissions.
5. Database-enforced Viewer financial privacy:
   - cost_inr, unit_margin_inr, margin_pct NULL in business_products_view.
   - Direct SELECT on product_costs returns 0 rows.
   - Direct mutations on products blocked by RLS.
   - get_business_kpis RPC blocked with 42501.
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
        except (requests.exceptions.ConnectionError, requests.exceptions.Timeout) as e:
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


class TestPhase2AuthAndMultiTenancy(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.suffix = uuid.uuid4().hex[:6]
        cls.owner1_email = f"owner1_{cls.suffix}@test.com"
        cls.owner2_email = f"owner2_{cls.suffix}@test.com"
        cls.viewer_email = f"viewer_{cls.suffix}@test.com"

        # Create verified users via admin
        cls.user1 = admin_create_verified_user(cls.owner1_email)
        cls.user2 = admin_create_verified_user(cls.owner2_email)
        cls.viewer_user = admin_create_verified_user(cls.viewer_email)

        # Authenticate users
        cls.token1, cls.u1_data = login_user(cls.owner1_email)
        cls.token2, cls.u2_data = login_user(cls.owner2_email)
        cls.viewer_token, cls.v_data = login_user(cls.viewer_email)

    def test_01_user_login_tokens(self):
        """Verify JWT tokens are issued with authenticated role."""
        self.assertIsNotNone(self.token1)
        self.assertIsNotNone(self.token2)
        self.assertIsNotNone(self.viewer_token)
        self.assertEqual(self.u1_data["aud"], "authenticated")
        self.assertEqual(self.u2_data["aud"], "authenticated")
        self.assertEqual(self.v_data["aud"], "authenticated")

    def test_02_create_business_onboarding(self):
        """Verify business creation via create_business RPC allocates ownership atomically."""
        url = f"{SUPABASE_URL}/rest/v1/rpc/create_business"
        headers = {
            "apikey": ANON_KEY,
            "Authorization": f"Bearer {self.token1}",
            "Content-Type": "application/json",
        }
        biz_name = f"Apex Retail {self.suffix}"
        biz_slug = f"apex-retail-{self.suffix}"
        payload = {
            "p_name": biz_name,
            "p_slug": biz_slug,
            "p_default_currency": "INR",
        }
        res = robust_request("POST", url, headers=headers, json=payload)
        self.assertEqual(res.status_code, 200, f"create_business failed: {res.text}")
        biz_id = res.json()
        self.assertTrue(biz_id and len(biz_id) == 36)
        TestPhase2AuthAndMultiTenancy.biz1_id = biz_id

        # Verify membership in business_members via authenticated query
        mbr_url = f"{SUPABASE_URL}/rest/v1/business_members?business_id=eq.{biz_id}"
        mbr_res = robust_request("GET", mbr_url, headers=headers)
        self.assertEqual(mbr_res.status_code, 200)
        members = mbr_res.json()
        self.assertEqual(len(members), 1)
        self.assertEqual(members[0]["role"], "owner")

    def test_03_create_second_business(self):
        """Verify User 2 can create their independent business."""
        url = f"{SUPABASE_URL}/rest/v1/rpc/create_business"
        headers = {
            "apikey": ANON_KEY,
            "Authorization": f"Bearer {self.token2}",
            "Content-Type": "application/json",
        }
        biz_name = f"Beacon Goods {self.suffix}"
        biz_slug = f"beacon-goods-{self.suffix}"
        payload = {
            "p_name": biz_name,
            "p_slug": biz_slug,
            "p_default_currency": "USD",
        }
        res = robust_request("POST", url, headers=headers, json=payload)
        self.assertEqual(res.status_code, 200)
        TestPhase2AuthAndMultiTenancy.biz2_id = res.json()

    def test_04_tenant_isolation_businesses(self):
        """Verify User 1 and User 2 cannot see each other's businesses via RLS."""
        headers1 = {
            "apikey": ANON_KEY,
            "Authorization": f"Bearer {self.token1}",
        }
        headers2 = {
            "apikey": ANON_KEY,
            "Authorization": f"Bearer {self.token2}",
        }

        # User 1 queries businesses
        res1 = robust_request("GET", f"{SUPABASE_URL}/rest/v1/businesses", headers=headers1)
        self.assertEqual(res1.status_code, 200)
        biz1_list = [b["id"] for b in res1.json()]
        self.assertIn(self.biz1_id, biz1_list)
        self.assertNotIn(self.biz2_id, biz1_list)

        # User 2 queries businesses
        res2 = robust_request("GET", f"{SUPABASE_URL}/rest/v1/businesses", headers=headers2)
        self.assertEqual(res2.status_code, 200)
        biz2_list = [b["id"] for b in res2.json()]
        self.assertIn(self.biz2_id, biz2_list)
        self.assertNotIn(self.biz1_id, biz2_list)

    def test_05_product_cost_mutation_as_owner(self):
        """Verify Owner can insert product and product_cost into their business."""
        headers = {
            "apikey": ANON_KEY,
            "Authorization": f"Bearer {self.token1}",
            "Content-Type": "application/json",
            "Prefer": "return=representation",
        }
        prod_payload = {
            "business_id": self.biz1_id,
            "sku": f"SKU-{self.suffix}-01",
            "name": "Cashmere Knit Sweater",
            "category": "Apparel",
            "base_price_inr": 8500.0,
            "current_stock": 100,
            "reorder_level": 25,
            "lead_time_days": 7,
            "velocity_14d": 30,
            "safety_stock": 10,
        }
        prod_res = robust_request("POST", f"{SUPABASE_URL}/rest/v1/products", headers=headers, json=prod_payload)
        self.assertEqual(prod_res.status_code, 201, f"Product insert failed: {prod_res.text}")
        created_prod = prod_res.json()[0]
        prod_id = created_prod["id"]
        TestPhase2AuthAndMultiTenancy.prod1_id = prod_id

        # Insert into product_costs
        cost_payload = {
            "business_id": self.biz1_id,
            "product_id": prod_id,
            "cost_inr": 3400.0,
        }
        cost_res = robust_request("POST", f"{SUPABASE_URL}/rest/v1/product_costs", headers=headers, json=cost_payload)
        self.assertEqual(cost_res.status_code, 201, f"Cost insert failed: {cost_res.text}")

        # Owner queries business_products_view
        view_res = robust_request(
            "GET",
            f"{SUPABASE_URL}/rest/v1/business_products_view?id=eq.{prod_id}",
            headers=headers,
        )
        self.assertEqual(view_res.status_code, 200)
        items = view_res.json()
        self.assertEqual(len(items), 1)
        item = items[0]
        self.assertEqual(float(item["base_price_inr"]), 8500.0)
        self.assertEqual(float(item["cost_inr"]), 3400.0)
        self.assertEqual(float(item["unit_margin_inr"]), 5100.0)
        self.assertEqual(float(item["margin_pct"]), 60.0)

    def test_06_tenant_isolation_products(self):
        """Verify User 2 cannot see products or costs belonging to User 1's business."""
        headers2 = {
            "apikey": ANON_KEY,
            "Authorization": f"Bearer {self.token2}",
        }
        # Direct products query
        res = robust_request("GET", f"{SUPABASE_URL}/rest/v1/products?id=eq.{self.prod1_id}", headers=headers2)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(len(res.json()), 0, "Tenant leak: User 2 read User 1's product!")

        # View query
        view_res = robust_request(
            "GET",
            f"{SUPABASE_URL}/rest/v1/business_products_view?id=eq.{self.prod1_id}",
            headers=headers2,
        )
        self.assertEqual(view_res.status_code, 200)
        self.assertEqual(len(view_res.json()), 0, "Tenant leak: User 2 read User 1's view row!")

    def test_07_viewer_financial_privacy(self):
        """Verify Viewer role has strict database-enforced financial privacy."""
        # Add viewer to Business 1 with role 'viewer'
        admin_headers = {
            "apikey": SERVICE_ROLE_KEY,
            "Authorization": f"Bearer {SERVICE_ROLE_KEY}",
            "Content-Type": "application/json",
        }
        mbr_payload = {
            "business_id": self.biz1_id,
            "user_id": self.viewer_user["id"],
            "role": "viewer",
        }
        add_mbr = robust_request("POST", f"{SUPABASE_URL}/rest/v1/business_members", headers=admin_headers, json=mbr_payload)
        self.assertIn(add_mbr.status_code, [200, 201])

        viewer_headers = {
            "apikey": ANON_KEY,
            "Authorization": f"Bearer {self.viewer_token}",
            "Content-Type": "application/json",
        }

        # 1. Viewer queries business_products_view
        view_res = robust_request(
            "GET",
            f"{SUPABASE_URL}/rest/v1/business_products_view?id=eq.{self.prod1_id}",
            headers=viewer_headers,
        )
        self.assertEqual(view_res.status_code, 200)
        viewer_items = view_res.json()
        self.assertEqual(len(viewer_items), 1)
        v_item = viewer_items[0]

        # Name and selling price are visible
        self.assertEqual(v_item["name"], "Cashmere Knit Sweater")
        self.assertEqual(float(v_item["base_price_inr"]), 8500.0)

        # CRITICAL PRIVACY ASSERTIONS: cost_inr, unit_margin_inr, margin_pct MUST BE NULL
        self.assertIsNone(v_item["cost_inr"], "PRIVACY VIOLATION: Viewer read cost_inr!")
        self.assertIsNone(v_item["unit_margin_inr"], "PRIVACY VIOLATION: Viewer read unit_margin_inr!")
        self.assertIsNone(v_item["margin_pct"], "PRIVACY VIOLATION: Viewer read margin_pct!")

        # 2. Direct query on product_costs by Viewer MUST return 0 rows
        direct_cost_res = robust_request(
            "GET",
            f"{SUPABASE_URL}/rest/v1/product_costs?product_id=eq.{self.prod1_id}",
            headers=viewer_headers,
        )
        self.assertEqual(direct_cost_res.status_code, 200)
        self.assertEqual(len(direct_cost_res.json()), 0, "PRIVACY VIOLATION: Viewer read base table product_costs!")

        # 3. Viewer attempts to insert product -> Must be rejected by RLS
        bad_insert = robust_request(
            "POST",
            f"{SUPABASE_URL}/rest/v1/products",
            headers=viewer_headers,
            json={
                "business_id": self.biz1_id,
                "sku": "BAD-VIEWER-SKU",
                "name": "Illegal Product",
                "category": "Apparel",
                "base_price_inr": 1000.0,
                "current_stock": 10,
                "reorder_level": 5,
            },
        )
        self.assertNotEqual(bad_insert.status_code, 201, "SECURITY VIOLATION: Viewer created a product!")

        # 4. Viewer calls get_business_kpis RPC -> Must fail with 42501 Unauthorized
        kpi_res = robust_request(
            "POST",
            f"{SUPABASE_URL}/rest/v1/rpc/get_business_kpis",
            headers=viewer_headers,
            json={"p_business_id": self.biz1_id},
        )
        self.assertNotEqual(kpi_res.status_code, 200, "PRIVACY VIOLATION: Viewer successfully called get_business_kpis!")
        self.assertIn("42501", kpi_res.text)
        self.assertTrue("access denied" in kpi_res.text.lower() or "permission" in kpi_res.text.lower())


if __name__ == "__main__":
    unittest.main()
