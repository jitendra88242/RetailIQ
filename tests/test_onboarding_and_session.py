"""
RetailIQ — Focused Session & Onboarding Security Test Suite
Verifies:
1. Priority 1 (Security): GET /auth/signout is blocked (405 Method Not Allowed).
2. Priority 1 & 4 (Logout): POST /auth/signout clears cookies and redirects to /login.
3. Priority 3 (Redirect Consistency): Unauthenticated /dashboard & /onboarding redirect to /login.
4. Priority 1 (Auth Enforcement): Unverified users cannot sign in.
5. Priority 2 (Concurrency): Atomic create_business prevents duplicate businesses under concurrent requests.
6. Priority 2 (Invariant): Invariant blocks sequential duplicate creation.
7. Priority 2 (Isolation): Distinct users can create businesses independently.
"""

import unittest
import requests
import uuid
import threading
import time

BASE_URL = "http://127.0.0.1:3000"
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
    return r.json()


class TestSessionAndOnboarding(unittest.TestCase):
    def test_01_signout_endpoint_rejects_get_requests(self):
        """Priority 1: Ensure GET /auth/signout is blocked (405 Method Not Allowed) to prevent Logout CSRF."""
        res = requests.get(
            f"{BASE_URL}/auth/signout",
            headers={"Connection": "close"},
            allow_redirects=False,
            timeout=20,
        )
        self.assertEqual(
            res.status_code,
            405,
            f"Expected 405 Method Not Allowed for GET /auth/signout, got {res.status_code}"
        )

    def test_02_signout_endpoint_post_clears_cookies_and_redirects(self):
        """Priority 1 & 4: Ensure POST /auth/signout clears session cookies and redirects to /login."""
        session = requests.Session()
        session.headers.update({"Connection": "close"})
        session.cookies.set("sb-127-auth-token.0", "test-chunk-0", domain="127.0.0.1")
        session.cookies.set("sb-127-auth-token.1", "test-chunk-1", domain="127.0.0.1")

        res = session.post(f"{BASE_URL}/auth/signout", allow_redirects=False, timeout=20)
        self.assertIn(
            res.status_code,
            [302, 303],
            f"Expected 302/303 redirect, got {res.status_code}"
        )
        location = res.headers.get("Location", "")
        self.assertIn("/login", location, f"Expected redirect to /login, got {location}")

        set_cookies = res.headers.get("set-cookie", "").lower()
        self.assertTrue(
            "max-age=0" in set_cookies or "expires=" in set_cookies,
            "Response Set-Cookie header must instruct browser to delete session cookies"
        )

    def test_03_unauthenticated_dashboard_redirects_to_login(self):
        """Priority 3: Ensure unauthenticated /dashboard access redirects to /login."""
        res = requests.get(
            f"{BASE_URL}/dashboard",
            headers={"Connection": "close"},
            allow_redirects=False,
            timeout=20,
        )
        self.assertIn(res.status_code, [302, 307])
        self.assertIn("/login", res.headers.get("Location", ""))

    def test_04_unauthenticated_onboarding_redirects_to_login(self):
        """Priority 3: Ensure unauthenticated /onboarding access redirects to /login."""
        res = requests.get(
            f"{BASE_URL}/onboarding",
            headers={"Connection": "close"},
            allow_redirects=False,
            timeout=20,
        )
        self.assertIn(res.status_code, [302, 307])
        self.assertIn("/login", res.headers.get("Location", ""))

    def test_05_unverified_user_cannot_sign_in(self):
        """Priority 1: Ensure unconfirmed users cannot obtain JWT tokens."""
        unique_email = f"unverified_{uuid.uuid4().hex[:8]}@example.com"
        u = admin_create_user(unique_email, confirmed=False)
        self.assertIn("id", u)

        res = requests.post(
            f"{SUPABASE_URL}/auth/v1/token?grant_type=password",
            headers={"apikey": ANON_KEY, "Content-Type": "application/json", "Connection": "close"},
            json={"email": unique_email, "password": "TestPass@2026"},
            timeout=20,
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("Email not confirmed", res.text)

    def test_06_atomic_create_business_prevents_duplicate_concurrency(self):
        """Priority 2: Concurrent create_business requests must serialize via advisory lock; exactly one succeeds."""
        unique_email = f"founder_race_{uuid.uuid4().hex[:8]}@example.com"
        u = admin_create_user(unique_email, confirmed=True)
        self.assertIn("id", u)
        user_id = u["id"]

        token_data = sign_in_user(unique_email)
        self.assertIn("access_token", token_data)
        access_token = token_data["access_token"]

        url = f"{SUPABASE_URL}/rest/v1/rpc/create_business"
        headers = {
            "apikey": ANON_KEY,
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json",
            "Connection": "close",
        }

        results = []

        def call_create(name: str, slug: str):
            payload = {"p_name": name, "p_slug": slug, "p_default_currency": "INR"}
            r = requests.post(url, headers=headers, json=payload, timeout=20)
            results.append((r.status_code, r.text))

        slug_a = f"race-a-{uuid.uuid4().hex[:6]}"
        slug_b = f"race-b-{uuid.uuid4().hex[:6]}"

        t1 = threading.Thread(target=call_create, args=("Race Org A", slug_a))
        t2 = threading.Thread(target=call_create, args=("Race Org B", slug_b))

        t1.start()
        t2.start()
        t1.join()
        t2.join()

        successes = [r for r in results if r[0] == 200]
        failures = [r for r in results if r[0] != 200]

        self.assertEqual(len(successes), 1, f"Exactly one request must succeed. Got: {results}")
        self.assertEqual(len(failures), 1, f"Exactly one request must fail. Got: {results}")

        failed_response = failures[0][1]
        self.assertTrue(
            "already owns a business" in failed_response or "already has an active business membership" in failed_response or "23505" in failed_response,
            f"Expected unique violation error on duplicate creation. Got: {failed_response}"
        )

        # Verify database record count for this user
        members_res = requests.get(
            f"{SUPABASE_URL}/rest/v1/business_members?select=id,business_id,role&user_id=eq.{user_id}",
            headers={"apikey": SERVICE_ROLE_KEY, "Authorization": f"Bearer {SERVICE_ROLE_KEY}", "Connection": "close"},
            timeout=20,
        )
        members = members_res.json()
        self.assertEqual(len(members), 1, f"User must have exactly 1 business_members row. Found: {members}")
        self.assertEqual(members[0]["role"], "owner")

    def test_07_subsequent_create_business_blocked_by_database_invariant(self):
        """Priority 2: Subsequent calls to create_business for existing owner must fail."""
        # Use owner1_b6adfd@test.com which already has an active business
        token_data = sign_in_user("owner1_b6adfd@test.com", "TestPassword123!")
        self.assertIn("access_token", token_data)
        access_token = token_data["access_token"]

        url = f"{SUPABASE_URL}/rest/v1/rpc/create_business"
        headers = {
            "apikey": ANON_KEY,
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json",
            "Connection": "close",
        }
        payload = {
            "p_name": "Forbidden Second Business",
            "p_slug": f"forbidden-{uuid.uuid4().hex[:6]}",
            "p_default_currency": "INR",
        }

        r = requests.post(url, headers=headers, json=payload, timeout=20)
        self.assertNotEqual(r.status_code, 200, "Existing business owner must not be allowed to create second business")
        self.assertTrue("already owns a business" in r.text or "already has an active business membership" in r.text)

    def test_08_multi_business_distinct_users(self):
        """Priority 2: Distinct users are independent and not blocked by another user's advisory lock."""
        email1 = f"user1_{uuid.uuid4().hex[:8]}@example.com"
        email2 = f"user2_{uuid.uuid4().hex[:8]}@example.com"

        u1 = admin_create_user(email1, confirmed=True)
        u2 = admin_create_user(email2, confirmed=True)

        tok1 = sign_in_user(email1)["access_token"]
        tok2 = sign_in_user(email2)["access_token"]

        url = f"{SUPABASE_URL}/rest/v1/rpc/create_business"

        r1 = requests.post(
            url,
            headers={"apikey": ANON_KEY, "Authorization": f"Bearer {tok1}", "Content-Type": "application/json", "Connection": "close"},
            json={"p_name": "User 1 Biz", "p_slug": f"u1-{uuid.uuid4().hex[:6]}", "p_default_currency": "INR"},
            timeout=20,
        )
        r2 = requests.post(
            url,
            headers={"apikey": ANON_KEY, "Authorization": f"Bearer {tok2}", "Content-Type": "application/json", "Connection": "close"},
            json={"p_name": "User 2 Biz", "p_slug": f"u2-{uuid.uuid4().hex[:6]}", "p_default_currency": "USD"},
            timeout=20,
        )

        self.assertEqual(r1.status_code, 200, f"User 1 business creation failed: {r1.text}")
        self.assertEqual(r2.status_code, 200, f"User 2 business creation failed: {r2.text}")


if __name__ == "__main__":
    unittest.main()
