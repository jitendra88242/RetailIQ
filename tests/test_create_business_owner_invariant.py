"""
RetailIQ — Focused Ownership Invariant Test Suite
Verifies:
1. Existing owner cannot create another business (even if business is archived).
2. Existing admin can create their own business.
3. Existing staff can create their own business.
4. Existing viewer can create their own business.
5. Existing memberships remain intact after business creation.
6. Concurrent creation by the same user produces exactly one business.
7. Different users can create businesses independently.
"""

import unittest
import requests
import uuid
import threading
import time

SUPABASE_URL = "http://127.0.0.1:54321"
ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0"
SERVICE_ROLE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU"


def admin_create_user(email: str, password: str = "TestPass@2026", confirmed: bool = True):
    url = f"{SUPABASE_URL}/auth/v1/admin/users"
    headers = {
        "apikey": SERVICE_ROLE_KEY,
        "Authorization": f"Bearer {SERVICE_ROLE_KEY}",
        "Content-Type": "application/json",
        "Connection": "close",
    }
    payload = {
        "email": email,
        "password": password,
        "email_confirm": confirmed,
        "user_metadata": {"full_name": f"User {email.split('@')[0]}"},
    }
    r = requests.post(url, headers=headers, json=payload, timeout=20)
    if r.status_code not in [200, 201]:
        raise RuntimeError(f"admin_create_user failed ({r.status_code}): {r.text}")
    return r.json()


def sign_in_user(email: str, password: str = "TestPass@2026"):
    url = f"{SUPABASE_URL}/auth/v1/token?grant_type=password"
    headers = {
        "apikey": ANON_KEY,
        "Content-Type": "application/json",
        "Connection": "close",
    }
    payload = {
        "email": email,
        "password": password,
    }
    r = requests.post(url, headers=headers, json=payload, timeout=20)
    if r.status_code != 200:
        raise RuntimeError(f"sign_in_user failed ({r.status_code}): {r.text}")
    return r.json()


def add_business_member(business_id: str, user_id: str, role: str):
    url = f"{SUPABASE_URL}/rest/v1/business_members"
    headers = {
        "apikey": SERVICE_ROLE_KEY,
        "Authorization": f"Bearer {SERVICE_ROLE_KEY}",
        "Content-Type": "application/json",
        "Connection": "close",
    }
    payload = {
        "business_id": business_id,
        "user_id": user_id,
        "role": role,
    }
    r = requests.post(url, headers=headers, json=payload, timeout=20)
    return r.status_code, r.text


def get_user_memberships(user_id: str):
    url = f"{SUPABASE_URL}/rest/v1/business_members?select=business_id,role&user_id=eq.{user_id}"
    headers = {
        "apikey": SERVICE_ROLE_KEY,
        "Authorization": f"Bearer {SERVICE_ROLE_KEY}",
        "Connection": "close",
    }
    r = requests.get(url, headers=headers, timeout=20)
    return r.json()


class TestCreateBusinessOwnerInvariant(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Create a primary business and owner
        cls.owner_email = f"owner_inv_{uuid.uuid4().hex[:6]}@test.com"
        cls.owner_user = admin_create_user(cls.owner_email)
        cls.owner_id = cls.owner_user["id"]
        cls.owner_token = sign_in_user(cls.owner_email)["access_token"]

        # Call create_business for the primary business
        url = f"{SUPABASE_URL}/rest/v1/rpc/create_business"
        headers = {
            "apikey": ANON_KEY,
            "Authorization": f"Bearer {cls.owner_token}",
            "Content-Type": "application/json",
            "Connection": "close",
        }
        res = requests.post(
            url,
            headers=headers,
            json={"p_name": "Primary Enterprise", "p_slug": f"primary-{uuid.uuid4().hex[:6]}", "p_default_currency": "INR"},
            timeout=20,
        )
        assert res.status_code == 200, f"Failed to create primary business: {res.text}"
        cls.primary_business_id = res.json()

    def test_01_existing_owner_cannot_create_another_business(self):
        """Rule 1: A user who already has a membership with role = 'owner' cannot create another business."""
        url = f"{SUPABASE_URL}/rest/v1/rpc/create_business"
        headers = {
            "apikey": ANON_KEY,
            "Authorization": f"Bearer {self.owner_token}",
            "Content-Type": "application/json",
            "Connection": "close",
        }
        payload = {
            "p_name": "Second Forbidden Enterprise",
            "p_slug": f"second-{uuid.uuid4().hex[:6]}",
            "p_default_currency": "INR",
        }
        res = requests.post(url, headers=headers, json=payload, timeout=20)
        self.assertNotEqual(res.status_code, 200, "Existing owner must not be allowed to create a second business")
        self.assertIn("User already owns a business.", res.text)

    def test_02_existing_admin_can_create_their_own_business(self):
        """Rule 2: An existing admin in a business is allowed to create their own business."""
        admin_email = f"admin_{uuid.uuid4().hex[:6]}@test.com"
        admin_user = admin_create_user(admin_email)
        admin_id = admin_user["id"]
        admin_token = sign_in_user(admin_email)["access_token"]

        # Assign as admin to Primary Enterprise
        status, text = add_business_member(self.primary_business_id, admin_id, "admin")
        self.assertIn(status, [200, 201], f"Failed to add admin: {text}")

        # Admin creates their own business
        url = f"{SUPABASE_URL}/rest/v1/rpc/create_business"
        headers = {
            "apikey": ANON_KEY,
            "Authorization": f"Bearer {admin_token}",
            "Content-Type": "application/json",
            "Connection": "close",
        }
        payload = {
            "p_name": "Admin Venture",
            "p_slug": f"admin-venture-{uuid.uuid4().hex[:6]}",
            "p_default_currency": "USD",
        }
        res = requests.post(url, headers=headers, json=payload, timeout=20)
        self.assertEqual(res.status_code, 200, f"Admin should be permitted to create their own business: {res.text}")
        created_biz_id = res.json()
        self.assertTrue(bool(created_biz_id))

        # Check memberships: user must belong to both
        memberships = get_user_memberships(admin_id)
        self.assertEqual(len(memberships), 2)
        roles = {m["business_id"]: m["role"] for m in memberships}
        self.assertEqual(roles.get(self.primary_business_id), "admin")
        self.assertEqual(roles.get(created_biz_id), "owner")

    def test_03_existing_staff_can_create_their_own_business(self):
        """Rule 2: An existing staff member is allowed to create their own business."""
        staff_email = f"staff_{uuid.uuid4().hex[:6]}@test.com"
        staff_user = admin_create_user(staff_email)
        staff_id = staff_user["id"]
        staff_token = sign_in_user(staff_email)["access_token"]

        status, text = add_business_member(self.primary_business_id, staff_id, "staff")
        self.assertIn(status, [200, 201], f"Failed to add staff: {text}")

        url = f"{SUPABASE_URL}/rest/v1/rpc/create_business"
        headers = {
            "apikey": ANON_KEY,
            "Authorization": f"Bearer {staff_token}",
            "Content-Type": "application/json",
            "Connection": "close",
        }
        payload = {
            "p_name": "Staff Venture",
            "p_slug": f"staff-venture-{uuid.uuid4().hex[:6]}",
            "p_default_currency": "INR",
        }
        res = requests.post(url, headers=headers, json=payload, timeout=20)
        self.assertEqual(res.status_code, 200, f"Staff should be permitted to create their own business: {res.text}")
        created_biz_id = res.json()

        memberships = get_user_memberships(staff_id)
        self.assertEqual(len(memberships), 2)
        roles = {m["business_id"]: m["role"] for m in memberships}
        self.assertEqual(roles.get(self.primary_business_id), "staff")
        self.assertEqual(roles.get(created_biz_id), "owner")

    def test_04_existing_viewer_can_create_their_own_business(self):
        """Rule 2: An existing viewer is allowed to create their own business."""
        viewer_email = f"viewer_{uuid.uuid4().hex[:6]}@test.com"
        viewer_user = admin_create_user(viewer_email)
        viewer_id = viewer_user["id"]
        viewer_token = sign_in_user(viewer_email)["access_token"]

        status, text = add_business_member(self.primary_business_id, viewer_id, "viewer")
        self.assertIn(status, [200, 201], f"Failed to add viewer: {text}")

        url = f"{SUPABASE_URL}/rest/v1/rpc/create_business"
        headers = {
            "apikey": ANON_KEY,
            "Authorization": f"Bearer {viewer_token}",
            "Content-Type": "application/json",
            "Connection": "close",
        }
        payload = {
            "p_name": "Viewer Venture",
            "p_slug": f"viewer-venture-{uuid.uuid4().hex[:6]}",
            "p_default_currency": "INR",
        }
        res = requests.post(url, headers=headers, json=payload, timeout=20)
        self.assertEqual(res.status_code, 200, f"Viewer should be permitted to create their own business: {res.text}")
        created_biz_id = res.json()

        memberships = get_user_memberships(viewer_id)
        self.assertEqual(len(memberships), 2)
        roles = {m["business_id"]: m["role"] for m in memberships}
        self.assertEqual(roles.get(self.primary_business_id), "viewer")
        self.assertEqual(roles.get(created_biz_id), "owner")

    def test_05_concurrent_creation_by_same_user_produces_exactly_one_business(self):
        """Rule 5 & Invariant: Concurrent creation by the same user produces exactly one business."""
        race_email = f"race_{uuid.uuid4().hex[:6]}@test.com"
        race_user = admin_create_user(race_email)
        race_id = race_user["id"]
        race_token = sign_in_user(race_email)["access_token"]

        url = f"{SUPABASE_URL}/rest/v1/rpc/create_business"
        headers = {
            "apikey": ANON_KEY,
            "Authorization": f"Bearer {race_token}",
            "Content-Type": "application/json",
            "Connection": "close",
        }

        results = []

        def call_create(name: str, slug: str):
            payload = {"p_name": name, "p_slug": slug, "p_default_currency": "INR"}
            r = requests.post(url, headers=headers, json=payload, timeout=20)
            results.append((r.status_code, r.text))

        slug_1 = f"race1-{uuid.uuid4().hex[:6]}"
        slug_2 = f"race2-{uuid.uuid4().hex[:6]}"

        t1 = threading.Thread(target=call_create, args=("Race Org 1", slug_1))
        t2 = threading.Thread(target=call_create, args=("Race Org 2", slug_2))

        t1.start()
        t2.start()
        t1.join()
        t2.join()

        successes = [r for r in results if r[0] == 200]
        failures = [r for r in results if r[0] != 200]

        self.assertEqual(len(successes), 1, f"Exactly one request must succeed. Got: {results}")
        self.assertEqual(len(failures), 1, f"Exactly one request must fail. Got: {results}")
        self.assertIn("User already owns a business.", failures[0][1])

        # Exactly 1 membership created
        memberships = get_user_memberships(race_id)
        self.assertEqual(len(memberships), 1)
        self.assertEqual(memberships[0]["role"], "owner")

    def test_06_different_users_can_create_businesses_independently(self):
        """Rule 3: Different users can create businesses independently without blocking."""
        u1_email = f"user_indep1_{uuid.uuid4().hex[:6]}@test.com"
        u2_email = f"user_indep2_{uuid.uuid4().hex[:6]}@test.com"

        u1 = admin_create_user(u1_email)
        u2 = admin_create_user(u2_email)

        tok1 = sign_in_user(u1_email)["access_token"]
        tok2 = sign_in_user(u2_email)["access_token"]

        url = f"{SUPABASE_URL}/rest/v1/rpc/create_business"

        r1 = requests.post(
            url,
            headers={"apikey": ANON_KEY, "Authorization": f"Bearer {tok1}", "Content-Type": "application/json", "Connection": "close"},
            json={"p_name": "Indep 1", "p_slug": f"indep1-{uuid.uuid4().hex[:6]}", "p_default_currency": "INR"},
            timeout=20,
        )
        r2 = requests.post(
            url,
            headers={"apikey": ANON_KEY, "Authorization": f"Bearer {tok2}", "Content-Type": "application/json", "Connection": "close"},
            json={"p_name": "Indep 2", "p_slug": f"indep2-{uuid.uuid4().hex[:6]}", "p_default_currency": "USD"},
            timeout=20,
        )

        self.assertEqual(r1.status_code, 200)
        self.assertEqual(r2.status_code, 200)

    def test_07_archived_business_owner_still_blocked(self):
        """Rule: An existing owner membership blocks creation even if that business is archived."""
        arch_email = f"arch_owner_{uuid.uuid4().hex[:6]}@test.com"
        arch_user = admin_create_user(arch_email)
        arch_id = arch_user["id"]
        arch_token = sign_in_user(arch_email)["access_token"]

        # Create business
        url_create = f"{SUPABASE_URL}/rest/v1/rpc/create_business"
        headers = {
            "apikey": ANON_KEY,
            "Authorization": f"Bearer {arch_token}",
            "Content-Type": "application/json",
            "Connection": "close",
        }
        res = requests.post(
            url_create,
            headers=headers,
            json={"p_name": "Archivable Biz", "p_slug": f"arch-{uuid.uuid4().hex[:6]}", "p_default_currency": "INR"},
            timeout=20,
        )
        self.assertEqual(res.status_code, 200)
        biz_id = res.json()

        # Archive business via archive_business RPC
        url_archive = f"{SUPABASE_URL}/rest/v1/rpc/archive_business"
        res_arch = requests.post(
            url_archive,
            headers=headers,
            json={"p_business_id": biz_id, "p_archive": True},
            timeout=20,
        )
        self.assertIn(res_arch.status_code, [200, 204], f"Archive failed: {res_arch.text}")

        # Attempt to create another business while owning the archived business
        res_second = requests.post(
            url_create,
            headers=headers,
            json={"p_name": "Post Archive Attempt", "p_slug": f"post-arch-{uuid.uuid4().hex[:6]}", "p_default_currency": "INR"},
            timeout=20,
        )
        self.assertNotEqual(res_second.status_code, 200, "Owner of archived business must still be blocked")
        self.assertIn("User already owns a business.", res_second.text)


if __name__ == "__main__":
    unittest.main()
