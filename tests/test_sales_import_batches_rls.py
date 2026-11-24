"""
Test: Verification of sales_import_batches RLS Policy
Verifies that:
1. Owner can SELECT from sales_import_batches.
2. Admin can SELECT from sales_import_batches.
3. Staff can SELECT from sales_import_batches.
4. Viewer CANNOT SELECT from sales_import_batches (0 rows returned due to RLS).
5. Non-member CANNOT SELECT from sales_import_batches (0 rows returned due to RLS).
"""

import sys
import uuid
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

SUPABASE_URL = "http://127.0.0.1:54321"
ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0"
SERVICE_ROLE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU"

http = requests.Session()
retries = Retry(total=5, backoff_factor=0.3, status_forcelist=[502, 503, 504])
adapter = HTTPAdapter(max_retries=retries)
http.mount("http://", adapter)
http.headers.update({"Connection": "close"})

def create_user(email: str, password: str = "TestPass123!"):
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
        "user_metadata": {"full_name": email.split('@')[0]},
    }
    res = http.post(url, headers=headers, json=payload, timeout=10)
    if res.status_code in [200, 201]:
        return res.json()
    raise RuntimeError(f"Failed to create user {email}: {res.text}")

def login_user(email: str, password: str = "TestPass123!"):
    url = f"{SUPABASE_URL}/auth/v1/token?grant_type=password"
    headers = {"apikey": ANON_KEY, "Content-Type": "application/json"}
    payload = {"email": email, "password": password}
    res = http.post(url, headers=headers, json=payload, timeout=10)
    if res.status_code == 200:
        return res.json()["access_token"]
    raise RuntimeError(f"Login failed for {email}: {res.text}")

def main():
    run_id = uuid.uuid4().hex[:6]
    print(f"=== Testing sales_import_batches RLS Policy [Run: {run_id}] ===")

    owner_email = f"owner_batch_{run_id}@retailiq.test"
    admin_email = f"admin_batch_{run_id}@retailiq.test"
    staff_email = f"staff_batch_{run_id}@retailiq.test"
    viewer_email = f"viewer_batch_{run_id}@retailiq.test"
    outsider_email = f"outsider_batch_{run_id}@retailiq.test"

    owner_usr = create_user(owner_email)
    admin_usr = create_user(admin_email)
    staff_usr = create_user(staff_email)
    viewer_usr = create_user(viewer_email)
    outsider_usr = create_user(outsider_email)

    owner_jwt = login_user(owner_email)
    admin_jwt = login_user(admin_email)
    staff_jwt = login_user(staff_email)
    viewer_jwt = login_user(viewer_email)
    outsider_jwt = login_user(outsider_email)

    # 1. Create Business
    res = http.post(
        f"{SUPABASE_URL}/rest/v1/rpc/create_business",
        headers={"apikey": ANON_KEY, "Authorization": f"Bearer {owner_jwt}", "Content-Type": "application/json"},
        json={"p_name": f"Batch Test {run_id}", "p_slug": f"batch-test-{run_id}", "p_default_currency": "INR"},
    )
    assert res.status_code == 200, f"create_business failed: {res.text}"
    business_id = res.json()

    # 2. Add members directly via service role
    sr_headers = {"apikey": SERVICE_ROLE_KEY, "Authorization": f"Bearer {SERVICE_ROLE_KEY}", "Content-Type": "application/json"}
    for usr, role in [(admin_usr, 'admin'), (staff_usr, 'staff'), (viewer_usr, 'viewer')]:
        r = http.post(
            f"{SUPABASE_URL}/rest/v1/business_members",
            headers=sr_headers,
            json={"business_id": business_id, "user_id": usr["id"], "role": role},
        )
        assert r.status_code in [200, 201], f"Failed to add {role}: {r.text}"

    # 3. Insert a batch entry via service role
    idempotency_key = f"key-{run_id}"
    r = http.post(
        f"{SUPABASE_URL}/rest/v1/sales_import_batches",
        headers=sr_headers,
        json={
            "business_id": business_id,
            "idempotency_key": idempotency_key,
            "imported_count": 42,
            "deducted_stock": True,
            "created_by": owner_usr["id"],
        },
    )
    assert r.status_code in [200, 201], f"Failed to insert test batch: {r.text}"
    print("[Setup] Business, members, and batch metadata record created.")

    # 4. Test SELECT as Owner
    def query_batches(jwt):
        return http.get(
            f"{SUPABASE_URL}/rest/v1/sales_import_batches?business_id=eq.{business_id}",
            headers={"apikey": ANON_KEY, "Authorization": f"Bearer {jwt}"},
        )

    r_owner = query_batches(owner_jwt)
    assert r_owner.status_code == 200 and len(r_owner.json()) == 1, f"Owner SELECT failed: {r_owner.status_code} {r_owner.text}"
    print("  [PASS] Owner can read sales_import_batches (1 record returned)")

    r_admin = query_batches(admin_jwt)
    assert r_admin.status_code == 200 and len(r_admin.json()) == 1, f"Admin SELECT failed: {r_admin.status_code} {r_admin.text}"
    print("  [PASS] Admin can read sales_import_batches (1 record returned)")

    r_staff = query_batches(staff_jwt)
    assert r_staff.status_code == 200 and len(r_staff.json()) == 1, f"Staff can read sales_import_batches: {r_staff.status_code} {r_staff.text}"
    print("  [PASS] Staff can read sales_import_batches (1 record returned)")

    # 5. Test SELECT as Viewer -> Must be empty due to RLS
    r_viewer = query_batches(viewer_jwt)
    assert r_viewer.status_code == 200 and len(r_viewer.json()) == 0, f"Viewer read was NOT blocked: {r_viewer.text}"
    print("  [PASS] Viewer CANNOT read sales_import_batches (0 records returned by RLS)")

    # 6. Test SELECT as Outsider -> Must be empty due to RLS
    r_outsider = query_batches(outsider_jwt)
    assert r_outsider.status_code == 200 and len(r_outsider.json()) == 0, f"Outsider read was NOT blocked: {r_outsider.text}"
    print("  [PASS] Outsider CANNOT read sales_import_batches (0 records returned by RLS)")

    print("\n========================================================")
    print("ALL SALES_IMPORT_BATCHES RLS CHECKS PASSED (5/5)")
    print("========================================================")

if __name__ == "__main__":
    main()
