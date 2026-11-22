"""
RetailIQ — Authentication UX & Dashboard Layout Unit Test Suite
Verifies:
1. Item 1: Email verification redirect & feedback
   - Auth callback redirects email confirmation to /verify-email?verified=true.
   - Auth callback clears session cookies so login credentials are required.
   - /verify-email component supports verified=true with "Email Verified Successfully" card and "Go to Sign In" button.
   - Middleware intercepts any auth code landing on site root (/) and forwards to /auth/callback.
   - getAuthCallbackUrl normalizes localhost to 127.0.0.1 to match Supabase GOTRUE_SITE_URL.
   - supabase/config.toml additional_redirect_urls allows wildcard local origins.
2. Item 2: Forgot Password & Reset Password flow
   - /login page links to /forgot-password.
   - /forgot-password page exists with email input and resetPasswordForEmail call.
   - /reset-password page exists with new password form, updateUser call, and invalid link handling.
   - Auth callback preserves recovery session when next=/reset-password.
3. Item 3: Password visibility toggle
   - Toggles implemented with eye / eye-off SVG icons and accessible buttons on Login, Signup, and Reset Password.
4. Item 4: Dashboard Organization Card & User Greeting
   - Full Name required and validated on signup.
   - Dashboard page passes user_metadata full_name to DashboardClient.
   - DashboardClient displays "Welcome, {displayName}!" personalized greeting with fallback.
   - Organization card is positioned at the bottom of the sidebar.
"""

import unittest
import os
import re

REPO_DIR = os.path.join(os.path.dirname(__file__), "..")
WEBSITE_DIR = os.path.join(REPO_DIR, "website")


class TestAuthUXImprovements(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Read source files for verification
        with open(os.path.join(WEBSITE_DIR, "app", "auth", "callback", "route.ts"), "r", encoding="utf-8") as f:
            cls.callback_src = f.read()
        with open(os.path.join(WEBSITE_DIR, "app", "verify-email", "page.tsx"), "r", encoding="utf-8") as f:
            cls.verify_email_src = f.read()
        with open(os.path.join(WEBSITE_DIR, "app", "forgot-password", "page.tsx"), "r", encoding="utf-8") as f:
            cls.forgot_password_src = f.read()
        with open(os.path.join(WEBSITE_DIR, "app", "reset-password", "page.tsx"), "r", encoding="utf-8") as f:
            cls.reset_password_src = f.read()
        with open(os.path.join(WEBSITE_DIR, "app", "login", "page.tsx"), "r", encoding="utf-8") as f:
            cls.login_src = f.read()
        with open(os.path.join(WEBSITE_DIR, "app", "signup", "page.tsx"), "r", encoding="utf-8") as f:
            cls.signup_src = f.read()
        with open(os.path.join(WEBSITE_DIR, "app", "dashboard", "page.tsx"), "r", encoding="utf-8") as f:
            cls.dashboard_page_src = f.read()
        with open(os.path.join(WEBSITE_DIR, "app", "dashboard", "DashboardClient.tsx"), "r", encoding="utf-8") as f:
            cls.dashboard_client_src = f.read()
        with open(os.path.join(WEBSITE_DIR, "utils", "supabase", "middleware.ts"), "r", encoding="utf-8") as f:
            cls.middleware_src = f.read()
        with open(os.path.join(WEBSITE_DIR, "utils", "supabase", "client.ts"), "r", encoding="utf-8") as f:
            cls.client_src = f.read()
        with open(os.path.join(REPO_DIR, "supabase", "config.toml"), "r", encoding="utf-8") as f:
            cls.config_src = f.read()

    # --------------------------------------------------------------------------
    # ITEM 1: EMAIL VERIFICATION FEEDBACK & REDIRECT
    # --------------------------------------------------------------------------
    def test_01_callback_redirects_to_verify_email_verified(self):
        """Callback must redirect confirmation to /verify-email?verified=true."""
        self.assertIn("'/verify-email?verified=true'", self.callback_src)
        self.assertIn("await supabase.auth.signOut()", self.callback_src)
        self.assertIn("response.cookies.delete(cookie.name)", self.callback_src)

    def test_02_callback_handles_error_gracefully(self):
        """Callback must redirect to /verify-email with error when verification fails."""
        self.assertIn("'/verify-email?error=Invalid+or+expired+verification+link'", self.callback_src)

    def test_03_verify_email_success_card(self):
        """Verify-email page must render verified state with success card and Sign In button."""
        self.assertIn("searchParams.get('verified') === 'true'", self.verify_email_src)
        self.assertIn("Email Verified Successfully", self.verify_email_src)
        self.assertIn("Go to Sign In →", self.verify_email_src)
        self.assertIn("href=\"/login\"", self.verify_email_src)

    def test_04_middleware_forwards_root_code_to_auth_callback(self):
        """Middleware must intercept any code landing on site root (/) and forward to /auth/callback."""
        self.assertIn("pathname === '/' && request.nextUrl.searchParams.has('code')", self.middleware_src)
        self.assertIn("callbackUrl.pathname = '/auth/callback'", self.middleware_src)

    def test_05_client_normalizes_auth_callback_url(self):
        """getAuthCallbackUrl must normalize localhost to 127.0.0.1 to match Supabase GOTRUE_SITE_URL."""
        self.assertIn("function getAuthCallbackUrl", self.client_src)
        self.assertIn("127.0.0.1", self.client_src)
        self.assertIn("getAuthCallbackUrl()", self.signup_src)

    def test_06_supabase_config_allows_local_wildcards(self):
        """supabase/config.toml must include wildcard redirect URLs for local ports."""
        self.assertIn('"http://127.0.0.1:3000/**"', self.config_src)
        self.assertIn('"http://localhost:3000/**"', self.config_src)

    # --------------------------------------------------------------------------
    # ITEM 2: FORGOT PASSWORD & RESET PASSWORD FLOW
    # --------------------------------------------------------------------------
    def test_07_login_has_forgot_password_link(self):
        """Login page must contain a link to /forgot-password."""
        self.assertIn("href=\"/forgot-password\"", self.login_src)
        self.assertIn("Forgot password?", self.login_src)

    def test_08_forgot_password_page_implementation(self):
        """Forgot password page must call resetPasswordForEmail with /reset-password redirect."""
        self.assertIn("resetPasswordForEmail", self.forgot_password_src)
        self.assertIn("getAuthCallbackUrl('/reset-password')", self.forgot_password_src)
        self.assertIn("Reset your password", self.forgot_password_src)
        self.assertIn("Registered Email", self.forgot_password_src)
        self.assertIn("Recovery Link Sent", self.forgot_password_src)

    def test_09_callback_preserves_session_for_reset_password(self):
        """Callback must NOT sign out when next === '/reset-password' to preserve recovery session."""
        self.assertIn("if (next === '/reset-password')", self.callback_src)
        self.assertIn("NextResponse.redirect(resetUrl)", self.callback_src)

    def test_10_reset_password_page_implementation(self):
        """Reset password page must validate session, complexity rules, and call updateUser."""
        self.assertIn("updateUser", self.reset_password_src)
        self.assertIn("Set new password", self.reset_password_src)
        self.assertIn("Password Updated Successfully", self.reset_password_src)
        self.assertIn("Invalid or Expired Link", self.reset_password_src)
        self.assertIn("At least 8 characters", self.reset_password_src)

    # --------------------------------------------------------------------------
    # ITEM 3: PASSWORD VISIBILITY TOGGLE
    # --------------------------------------------------------------------------
    def test_11_password_toggles_on_all_password_fields(self):
        """Password visibility toggles must be present on Login, Signup, and Reset Password."""
        # Login
        self.assertIn("showPassword", self.login_src)
        self.assertIn("aria-label={showPassword ? 'Hide password' : 'Show password'}", self.login_src)

        # Signup (both password and confirmPassword)
        self.assertIn("showPassword", self.signup_src)
        self.assertIn("showConfirmPassword", self.signup_src)
        self.assertIn("aria-label={showPassword ? 'Hide password' : 'Show password'}", self.signup_src)
        self.assertIn("aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}", self.signup_src)

        # Reset Password (both password and confirmPassword)
        self.assertIn("showPassword", self.reset_password_src)
        self.assertIn("showConfirmPassword", self.reset_password_src)
        self.assertIn("aria-label={showPassword ? 'Hide password' : 'Show password'}", self.reset_password_src)
        self.assertIn("aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}", self.reset_password_src)

    # --------------------------------------------------------------------------
    # ITEM 4: DASHBOARD LAYOUT & USER GREETING
    # --------------------------------------------------------------------------
    def test_12_signup_requires_and_validates_fullname(self):
        """Signup page must require and validate Full Name and send it in options.data.full_name."""
        self.assertIn("fullNameError", self.signup_src)
        self.assertIn("Full name is required.", self.signup_src)
        self.assertIn("Full name must be at least 2 characters.", self.signup_src)
        self.assertIn("full_name: cleanName", self.signup_src)

    def test_13_dashboard_page_passes_username_to_client(self):
        """Dashboard page component must retrieve user_metadata full_name and pass userName."""
        self.assertIn("userName={context.user.user_metadata?.full_name || ''}", self.dashboard_page_src)

    def test_14_dashboard_client_greeting(self):
        """DashboardClient must derive personalized displayName and render Welcome greeting."""
        self.assertIn("userName?: string", self.dashboard_client_src)
        self.assertIn("displayName", self.dashboard_client_src)
        self.assertIn("Welcome, {displayName}!", self.dashboard_client_src)

    def test_15_dashboard_sidebar_organization_card_location(self):
        """Organization card must be located in the bottom sidebar footer section."""
        self.assertIn("Sidebar Footer: Organization Card & RetailIQ SaaS Core Status", self.dashboard_client_src)
        org_card_pos = self.dashboard_client_src.find("Sidebar Footer: Organization Card & RetailIQ SaaS Core Status")
        system_core_pos = self.dashboard_client_src.find("System Core", org_card_pos)
        self.assertGreater(system_core_pos, org_card_pos)
        self.assertIn("action=\"/auth/signout\" method=\"post\"", self.dashboard_client_src)


if __name__ == "__main__":
    unittest.main()
