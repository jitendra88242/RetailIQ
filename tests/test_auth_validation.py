"""
RetailIQ — Authentication Validation & Security Test Suite
Tests:
1. Email format acceptance (Gmail, Outlook, Yahoo, enterprise custom domains).
2. Email format rejection for malformed addresses (missing @, missing domain, missing TLD, whitespace trimming).
3. Password complexity client-side rule evaluation:
   - Rejection of '12345' (short, missing upper, missing lower, missing special).
   - Rejection of 'password' (missing upper, digit, special).
   - Rejection of 'RetailIQ2026' (missing special character).
   - Rejection of 'retailiq@2026' (missing uppercase letter).
   - Acceptance of 'RetailIQ@2026' (valid complexity).
4. Direct Backend GoTrue API enforcement:
   - HTTP 422 'weak_password' rejection for weak passwords ('12345', 'RetailIQ2026', 'retailiq@2026').
   - Successful user registration with 'RetailIQ@2026'.
   - Verification that session is NOT granted immediately (session is None, email confirmation required).
"""

import unittest
import re
import requests
import uuid
import time
from urllib3.util.retry import Retry
from requests.adapters import HTTPAdapter

SUPABASE_URL = "http://127.0.0.1:54321"
ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0"

EMAIL_REGEX = re.compile(
    r"^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$"
)


def validate_password_rules(password: str) -> dict:
    return {
        "length": len(password) >= 8,
        "upper": bool(re.search(r"[A-Z]", password)),
        "lower": bool(re.search(r"[a-z]", password)),
        "digit": bool(re.search(r"[0-9]", password)),
        "symbol": bool(re.search(r"[!@#$%^&*()_+\-=\[\]{}|;':\",./<>?`~\\]", password)),
    }


def is_password_valid(password: str) -> bool:
    return all(validate_password_rules(password).values())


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


class TestEmailValidation(unittest.TestCase):
    def test_valid_email_providers(self):
        valid_emails = [
            "jane.doe@gmail.com",
            "executive.user@outlook.com",
            "merchant_ops@yahoo.com",
            "corp_admin@retailiq.ai",
            "store.lead@enterprise.co.uk",
        ]
        for email in valid_emails:
            with self.subTest(email=email):
                self.assertTrue(bool(EMAIL_REGEX.match(email.strip())), f"Failed to accept valid email: {email}")

    def test_malformed_emails_rejected(self):
        malformed_emails = [
            "missing-at-sign.com",
            "user@",
            "@domain.com",
            "user@domain",
            "user @domain.com",
            "user@domain..com",
        ]
        for email in malformed_emails:
            with self.subTest(email=email):
                self.assertFalse(bool(EMAIL_REGEX.match(email.strip())), f"Improperly accepted malformed email: {email}")

    def test_whitespace_trimming(self):
        raw_email = "   retailer.ops@gmail.com   "
        trimmed = raw_email.strip()
        self.assertEqual(trimmed, "retailer.ops@gmail.com")
        self.assertTrue(bool(EMAIL_REGEX.match(trimmed)))


class TestPasswordComplexityValidation(unittest.TestCase):
    def test_rejection_of_weak_passwords(self):
        # 12345: short, no letters, no symbols
        self.assertFalse(is_password_valid("12345"), "Should reject '12345'")
        # password: no upper, no digits, no symbols
        self.assertFalse(is_password_valid("password"), "Should reject 'password'")
        # RetailIQ2026: missing special character
        self.assertFalse(is_password_valid("RetailIQ2026"), "Should reject 'RetailIQ2026' (no special character)")
        # retailiq@2026: missing uppercase letter
        self.assertFalse(is_password_valid("retailiq@2026"), "Should reject 'retailiq@2026' (no uppercase letter)")
        # RETAILIQ@2026: missing lowercase letter
        self.assertFalse(is_password_valid("RETAILIQ@2026"), "Should reject 'RETAILIQ@2026' (no lowercase letter)")
        # RetailIQ@test: missing digit
        self.assertFalse(is_password_valid("RetailIQ@test"), "Should reject 'RetailIQ@test' (no digit)")

    def test_acceptance_of_compliant_password(self):
        compliant = "RetailIQ@2026"
        rules = validate_password_rules(compliant)
        self.assertTrue(rules["length"], "Length must be >= 8")
        self.assertTrue(rules["upper"], "Must contain uppercase")
        self.assertTrue(rules["lower"], "Must contain lowercase")
        self.assertTrue(rules["digit"], "Must contain digit")
        self.assertTrue(rules["symbol"], "Must contain special symbol")
        self.assertTrue(is_password_valid(compliant), "Should accept 'RetailIQ@2026'")


class TestGoTrueBackendEnforcement(unittest.TestCase):
    def signup_api_call(self, email: str, password: str):
        url = f"{SUPABASE_URL}/auth/v1/signup"
        headers = {
            "apikey": ANON_KEY,
            "Authorization": f"Bearer {ANON_KEY}",
            "Content-Type": "application/json",
        }
        payload = {
            "email": email,
            "password": password,
            "data": {"full_name": "Validation Test User"},
        }
        return robust_request("POST", url, headers=headers, json=payload)

    def test_backend_rejects_weak_passwords(self):
        weak_candidates = [
            ("12345", "weak_password"),
            ("RetailIQ2026", "weak_password"),
            ("retailiq@2026", "weak_password"),
            ("RETAILIQ@2026", "weak_password"),
        ]
        for pwd, expected_error in weak_candidates:
            with self.subTest(password=pwd):
                test_email = f"test_{uuid.uuid4().hex[:8]}@example.com"
                res = self.signup_api_call(test_email, pwd)
                self.assertEqual(res.status_code, 422, f"GoTrue did not reject password '{pwd}' with HTTP 422. Got {res.status_code}: {res.text}")
                res_data = res.json()
                self.assertIn("error_code", res_data)
                self.assertEqual(res_data["error_code"], expected_error)

    def test_backend_accepts_compliant_password_and_requires_confirmation(self):
        test_email = f"verified_signup_{uuid.uuid4().hex[:8]}@gmail.com"
        res = self.signup_api_call(test_email, "RetailIQ@2026")
        self.assertEqual(res.status_code, 200, f"GoTrue failed to register compliant password. Got {res.status_code}: {res.text}")
        data = res.json()

        # In GoTrue, when email confirmation is enabled:
        # data["session"] MUST be None (no active access token issued until email confirmation)
        self.assertIsNone(data.get("session"), "Session must not be granted before email confirmation!")
        self.assertIn("id", data, "User record must be returned upon signup")
        self.assertEqual(data.get("email"), test_email)


if __name__ == "__main__":
    unittest.main()
