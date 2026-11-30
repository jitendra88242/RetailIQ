# RetailIQ Custom Supabase GoTrue Email Templates

This directory contains production-ready, dark-mode email templates formatted for Supabase Auth (GoTrue).

## Palette & Design Tokens
All templates adhere to RetailIQ's Verdant Design System:
- **Canvas Background:** `#0C0E12` (Deep Void)
- **Container Card:** `#14181D` (Verdant Dark Surface)
- **Card Border:** `#222933` (Subtle Slate Border)
- **Primary Brand Accent:** `#10B981` (Emerald Green)
- **Secondary Accent:** `#34D399` (Light Emerald)
- **Primary Text:** `#FFFFFF`
- **Muted Text:** `#94A3B8` / `#64748B`
- **Callout Background:** `#101418`

## Email Templates Inventory

| Template File | Supabase Email Type | Recommended Subject | Variables Supported |
|---|---|---|---|
| `welcome-verification.html` | **Confirm signup** | `Confirm your RetailIQ Account` | `{{ .ConfirmationURL }}`, `{{ .Email }}`, `{{ .SiteURL }}` |
| `password-reset.html` | **Reset password** | `Reset your RetailIQ Password` | `{{ .ConfirmationURL }}`, `{{ .Email }}` |
| `email-confirmation.html` | **Change Email Address** | `Confirm your new email address for RetailIQ` | `{{ .ConfirmationURL }}`, `{{ .Email }}`, `{{ .NewEmail }}` |
| `password-changed.html` | *(Optional Webhook / Security Notification)* | `Security Alert: Your RetailIQ password was changed` | `{{ .Email }}` |
| `org-invitation.html` | **Invite user** | `You've been invited to join a RetailIQ Workspace` | `{{ .ConfirmationURL }}`, `{{ .Email }}`, `{{ .SiteURL }}` |

## How to Configure in Supabase Dashboard

1. Navigate to your [Supabase Dashboard](https://supabase.com/dashboard).
2. Select your project.
3. In the sidebar, navigate to **Authentication** &rarr; **Email Templates**.
4. For each email template:
   - Click the template name (e.g. **Confirm signup**).
   - Set the **Subject** line (see table above).
   - In the **Body** editor, paste the raw HTML content from the corresponding file in this directory.
   - Click **Save changes**.

## Technical Compatibility
- **Clients Tested:** Apple Mail (macOS / iOS), Gmail (Web, iOS, Android), Outlook (Desktop 365, Web, Outlook Mobile), Yahoo Mail.
- **VML Buttons:** Includes Microsoft Office VML fallback markup (`v:roundrect`) for Outlook desktop client button rendering.
- **Plaintext URL Fallback:** All templates include an explicit unstyled fallback URL at the bottom of the card in case HTML buttons are suppressed by the recipient's mail agent.
- **Dark Mode Enforcement:** `meta name="color-scheme" content="dark"` and explicit inline background hex colors prevent invertion bugs across Gmail and Apple Mail dark modes.
