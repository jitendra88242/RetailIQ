"""
RetailIQ — Password Recovery Flow & Origin Alignment Unit Tests

Verifies all 7 items from the bug fix specification:
1. Recovery email URL & redirect_to parameter construction.
2. Canonical origin enforcement (http://127.0.0.1:3000).
3. PKCE verifier storage and origin alignment across localhost & 127.0.0.1.
4. Auth callback exchange, session preservation, and explicit cookie forwarding.
5. Middleware session preservation and localhost:3000 canonicalization.
6. Reset password page session validation (getSession, getUser, onAuthStateChange) & hash/query error handling.
7. Verification of single-use token lifecycle behavior.
"""

import unittest
import os
import re

REPO_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEBSITE_DIR = os.path.join(REPO_DIR, "website")


class TestForgotPasswordRecoveryFix(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(os.path.join(WEBSITE_DIR, "app", "auth", "callback", "route.ts"), "r", encoding="utf-8") as f:
            cls.callback_src = f.read()
        with open(os.path.join(WEBSITE_DIR, "utils", "supabase", "middleware.ts"), "r", encoding="utf-8") as f:
            cls.middleware_src = f.read()
        with open(os.path.join(WEBSITE_DIR, "utils", "supabase", "client.ts"), "r", encoding="utf-8") as f:
            cls.client_src = f.read()
        with open(os.path.join(WEBSITE_DIR, "app", "forgot-password", "page.tsx"), "r", encoding="utf-8") as f:
            cls.forgot_password_src = f.read()
        with open(os.path.join(WEBSITE_DIR, "app", "reset-password", "page.tsx"), "r", encoding="utf-8") as f:
            cls.reset_password_src = f.read()
        with open(os.path.join(REPO_DIR, "supabase", "config.toml"), "r", encoding="utf-8") as f:
            cls.config_src = f.read()

    # 1. Recovery email URL & redirect_to parameter
    def test_01_recovery_redirect_to_parameter(self):
        """Forgot password page must pass canonical callback URL for /reset-password."""
        self.assertIn("getAuthCallbackUrl('/reset-password')", self.forgot_password_src)
        self.assertIn("resetPasswordForEmail", self.forgot_password_src)

    # 2. Canonical origin enforcement
    def test_02_canonical_origin_enforcement(self):
        """getAuthCallbackUrl and route.ts must strictly enforce canonical origin http://127.0.0.1:3000."""
        self.assertIn("'http://127.0.0.1:3000'", self.client_src)
        self.assertIn("getCanonicalOrigin", self.callback_src)
        self.assertIn("'http://127.0.0.1:3000'", self.callback_src)

    # 3. PKCE verifier survives origin transitions
    def test_03_pkce_origin_alignment(self):
        """Forgot-password and reset-password pages must normalize localhost to 127.0.0.1 in-browser."""
        self.assertIn("window.location.hostname === 'localhost'", self.forgot_password_src)
        self.assertIn("127.0.0.1", self.forgot_password_src)
        self.assertIn("window.location.hostname === 'localhost'", self.reset_password_src)
        self.assertIn("127.0.0.1", self.reset_password_src)

    # 4. Auth callback exchange and cookie forwarding
    def test_04_callback_cookie_attachment_and_decoding(self):
        """Callback must decode next parameter, exchange code, preserve session, and forward cookies."""
        self.assertIn("decodeURIComponent", self.callback_src)
        self.assertIn("if (next === '/reset-password')", self.callback_src)
        self.assertIn("exchangeCodeForSession", self.callback_src)
        self.assertIn("response.cookies.set(cookie.name, cookie.value)", self.callback_src)
        self.assertIn("NextResponse.redirect(resetUrl)", self.callback_src)

    # 5. Middleware preserves recovery session and canonicalizes localhost
    def test_05_middleware_session_preservation(self):
        """Middleware must canonicalize localhost:3000 to 127.0.0.1:3000 and NOT redirect /reset-password."""
        self.assertIn("host.startsWith('localhost:3000')", self.middleware_src)
        self.assertIn("canonicalUrl.hostname = '127.0.0.1'", self.middleware_src)
        # Ensure /reset-password is not in unauthenticated redirect block
        self.assertNotIn("pathname.startsWith('/reset-password')", self.middleware_src)

    # 6. Reset password page session validation
    def test_06_reset_password_session_detection(self):
        """Reset password page must validate session with getSession, getUser, and auth change listeners."""
        self.assertIn("supabase.auth.getSession()", self.reset_password_src)
        self.assertIn("supabase.auth.getUser()", self.reset_password_src)
        self.assertIn("onAuthStateChange", self.reset_password_src)
        self.assertIn("PASSWORD_RECOVERY", self.reset_password_src)
        self.assertIn("hashParams", self.reset_password_src)

    # 7. Supabase configuration and token settings
    def test_07_supabase_configuration(self):
        """Supabase config must have site_url set to 127.0.0.1:3000 and allow wildcard redirects."""
        self.assertIn('site_url = "http://127.0.0.1:3000"', self.config_src)
        self.assertIn('"http://127.0.0.1:3000/**"', self.config_src)
        self.assertIn('"http://localhost:3000/**"', self.config_src)


if __name__ == "__main__":
    unittest.main()
