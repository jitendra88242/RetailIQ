"""
RetailIQ Centralized Theme & Design Token Service.

Defines and manages the two complete, switchable commercial SaaS themes:
1. THEME A — MODERN TECH SAAS:
   - Primary Navy: #1F3A5F
   - Accent Blue: #5AA9E6
   - Light Surface: #EAF4F4
   - Dark Charcoal: #222831

2. THEME B — NATURE PREMIUM SAAS:
   - Forest Green: #1F3D2B
   - Sand Beige: #E8DCC4
   - Electric Purple: #8B5CF6

Provides token resolution, Streamlit CSS injection, Plotly chart layout templates,
and session-state persistence across pages.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, List, Optional
import plotly.graph_objects as go


@dataclass(frozen=True)
class ThemeTokens:
    id: str
    name: str
    tagline: str

    # Sidebar tokens
    sidebar_bg: str
    sidebar_fg: str
    sidebar_muted: str
    sidebar_border: str
    sidebar_active_bg: str
    sidebar_active_fg: str
    sidebar_active_border: str
    sidebar_hover_bg: str

    # Canvas & Surface tokens
    app_bg: str
    surface_bg: str
    surface_subtle: str
    surface_card: str
    card_border: str
    card_shadow: str

    # Typography tokens
    text_primary: str
    text_secondary: str
    text_muted: str
    text_inverse: str

    # Action & Accent tokens
    accent_primary: str
    accent_secondary: str
    accent_subtle: str
    accent_hover: str
    btn_primary_bg: str
    btn_primary_fg: str
    btn_primary_hover: str
    btn_secondary_bg: str
    btn_secondary_fg: str
    btn_secondary_border: str

    # Status & Badge tokens
    status_positive_bg: str
    status_positive_fg: str
    status_positive_border: str
    status_negative_bg: str
    status_negative_fg: str
    status_negative_border: str
    status_warning_bg: str
    status_warning_fg: str
    status_warning_border: str
    status_neutral_bg: str
    status_neutral_fg: str
    status_neutral_border: str

    badge_real_bg: str
    badge_real_fg: str
    badge_real_border: str
    badge_demo_bg: str
    badge_demo_fg: str
    badge_demo_border: str

    # Table tokens
    table_header_bg: str
    table_header_fg: str
    table_border: str

    # Plotly Chart tokens
    chart_bg: str
    chart_grid: str
    chart_font: str
    chart_primary: str
    chart_secondary: str
    chart_accent: str
    chart_colors: List[str]


# -----------------------------------------------------------------------------
# THEME DEFINITIONS
# -----------------------------------------------------------------------------

THEME_MODERN_TECH = ThemeTokens(
    id="modern_tech",
    name="Modern Tech SaaS",
    tagline="Precision Intelligence Interface with obsidian backdrop, elevated card surfaces, electric blue and violet.",
    # Exact required dark palette: #080D1B, #0B1226, #141D33, #1B2742, #4F7CFF, #8B5CF6, #E8ECF6, #A7B3CC, #5EEAD4, #FBBF24, #F87171
    sidebar_bg="#080D1B",
    sidebar_fg="#E8ECF6",
    sidebar_muted="#7E8B9B",
    sidebar_border="rgba(79, 124, 255, 0.16)",
    sidebar_active_bg="rgba(79, 124, 255, 0.18)",
    sidebar_active_fg="#4F7CFF",
    sidebar_active_border="#4F7CFF",
    sidebar_hover_bg="rgba(255, 255, 255, 0.05)",
    app_bg="#080D1B",
    surface_bg="#0B1226",
    surface_subtle="#1B2742",
    surface_card="#141D33",
    card_border="rgba(79, 124, 255, 0.16)",
    card_shadow="0 6px 20px rgba(0, 0, 0, 0.40)",
    text_primary="#E8ECF6",
    text_secondary="#A7B3CC",
    text_muted="#64748B",
    text_inverse="#080D1B",
    accent_primary="#4F7CFF",
    accent_secondary="#8B5CF6",
    accent_subtle="rgba(79, 124, 255, 0.14)",
    accent_hover="#6B92FF",
    btn_primary_bg="#4F7CFF",
    btn_primary_fg="#FFFFFF",
    btn_primary_hover="#3B67E0",
    btn_secondary_bg="#1B2742",
    btn_secondary_fg="#E8ECF6",
    btn_secondary_border="rgba(79, 124, 255, 0.28)",
    status_positive_bg="rgba(94, 234, 212, 0.12)",
    status_positive_fg="#5EEAD4",
    status_positive_border="rgba(94, 234, 212, 0.30)",
    status_negative_bg="rgba(248, 113, 113, 0.12)",
    status_negative_fg="#F87171",
    status_negative_border="rgba(248, 113, 113, 0.30)",
    status_warning_bg="rgba(251, 191, 36, 0.12)",
    status_warning_fg="#FBBF24",
    status_warning_border="rgba(251, 191, 36, 0.30)",
    status_neutral_bg="rgba(100, 116, 139, 0.15)",
    status_neutral_fg="#94A3B8",
    status_neutral_border="rgba(100, 116, 139, 0.25)",
    badge_real_bg="rgba(94, 234, 212, 0.14)",
    badge_real_fg="#5EEAD4",
    badge_real_border="rgba(94, 234, 212, 0.35)",
    badge_demo_bg="rgba(139, 92, 246, 0.16)",
    badge_demo_fg="#A78BFA",
    badge_demo_border="rgba(139, 92, 246, 0.35)",
    table_header_bg="#0B1226",
    table_header_fg="#E8ECF6",
    table_border="rgba(79, 124, 255, 0.12)",
    chart_bg="#141D33",
    chart_grid="rgba(255, 255, 255, 0.06)",
    chart_font="#E8ECF6",
    chart_primary="#4F7CFF",
    chart_secondary="#8B5CF6",
    chart_accent="#5EEAD4",
    chart_colors=["#4F7CFF", "#8B5CF6", "#5EEAD4", "#FBBF24", "#F87171"],
)

THEME_NATURE_PREMIUM = ThemeTokens(
    id="nature_premium",
    name="Nature Premium SaaS",
    tagline="Sophisticated luxury commerce palette with Forest Green, Sand Beige, and Electric Purple.",
    # Exact required colors: #1F3D2B, #E8DCC4, #8B5CF6
    sidebar_bg="#1F3D2B",
    sidebar_fg="#E8DCC4",
    sidebar_muted="#C4B9A1",
    sidebar_border="rgba(232, 220, 196, 0.15)",
    sidebar_active_bg="rgba(139, 92, 246, 0.22)",
    sidebar_active_fg="#D8B4FE",
    sidebar_active_border="#8B5CF6",
    sidebar_hover_bg="rgba(232, 220, 196, 0.08)",
    app_bg="#FAF7F0",
    surface_bg="#E8DCC4",
    surface_subtle="#F5EFE3",
    surface_card="#FFFFFF",
    card_border="rgba(31, 61, 43, 0.14)",
    card_shadow="0 4px 18px rgba(31, 61, 43, 0.07)",
    text_primary="#1F3D2B",
    text_secondary="#4A584E",
    text_muted="#718076",
    text_inverse="#FFFFFF",
    accent_primary="#8B5CF6",
    accent_secondary="#1F3D2B",
    accent_subtle="rgba(139, 92, 246, 0.14)",
    accent_hover="#7C3AED",
    btn_primary_bg="#8B5CF6",
    btn_primary_fg="#FFFFFF",
    btn_primary_hover="#7C3AED",
    btn_secondary_bg="#E8DCC4",
    btn_secondary_fg="#1F3D2B",
    btn_secondary_border="rgba(31, 61, 43, 0.30)",
    status_positive_bg="rgba(31, 61, 43, 0.12)",
    status_positive_fg="#1F3D2B",
    status_positive_border="rgba(31, 61, 43, 0.35)",
    status_negative_bg="rgba(220, 38, 38, 0.12)",
    status_negative_fg="#B91C1C",
    status_negative_border="rgba(220, 38, 38, 0.35)",
    status_warning_bg="rgba(217, 119, 6, 0.14)",
    status_warning_fg="#B45309",
    status_warning_border="rgba(217, 119, 6, 0.35)",
    status_neutral_bg="rgba(113, 128, 118, 0.12)",
    status_neutral_fg="#4A584E",
    status_neutral_border="rgba(113, 128, 118, 0.30)",
    badge_real_bg="rgba(31, 61, 43, 0.14)",
    badge_real_fg="#1F3D2B",
    badge_real_border="rgba(31, 61, 43, 0.40)",
    badge_demo_bg="rgba(139, 92, 246, 0.16)",
    badge_demo_fg="#6D28D9",
    badge_demo_border="rgba(139, 92, 246, 0.40)",
    table_header_bg="#E8DCC4",
    table_header_fg="#1F3D2B",
    table_border="rgba(31, 61, 43, 0.12)",
    chart_bg="#FFFFFF",
    chart_grid="rgba(31, 61, 43, 0.08)",
    chart_font="#1F3D2B",
    chart_primary="#8B5CF6",
    chart_secondary="#1F3D2B",
    chart_accent="#A78BFA",
    chart_colors=["#8B5CF6", "#1F3D2B", "#6D28D9", "#2D6A4F", "#A78BFA"],
)

THEME_REGISTRY: Dict[str, ThemeTokens] = {
    "modern_tech": THEME_MODERN_TECH,
    "nature_premium": THEME_NATURE_PREMIUM,
}

DEFAULT_THEME_ID = "modern_tech"


# -----------------------------------------------------------------------------
# SESSION & QUERY-PARAM RESOLUTION
# -----------------------------------------------------------------------------

def get_active_theme_id() -> str:
    """Retrieve active theme ID from Streamlit session state or query params."""
    try:
        import streamlit as st
        # 1. URL Query parameter takes precedence for automated tests or link sharing
        if hasattr(st, "query_params") and "theme" in st.query_params:
            param_theme = str(st.query_params["theme"]).lower()
            if param_theme in THEME_REGISTRY:
                st.session_state["retailiq_theme"] = param_theme
                return param_theme

        # 2. Session state
        return st.session_state.get("retailiq_theme", DEFAULT_THEME_ID)
    except Exception:
        return DEFAULT_THEME_ID


def set_active_theme_id(theme_id: str) -> None:
    """Set the active theme in session state."""
    if theme_id in THEME_REGISTRY:
        try:
            import streamlit as st
            st.session_state["retailiq_theme"] = theme_id
        except Exception:
            pass


def get_active_theme() -> ThemeTokens:
    """Return the active ThemeTokens instance."""
    tid = get_active_theme_id()
    return THEME_REGISTRY.get(tid, THEME_MODERN_TECH)


# -----------------------------------------------------------------------------
# PLOTLY TEMPLATE GENERATOR
# -----------------------------------------------------------------------------

def get_plotly_theme_layout(theme: Optional[ThemeTokens] = None) -> Dict[str, Any]:
    """Return a layout dictionary for Plotly figures matching the active theme."""
    t = theme or get_active_theme()
    tpl = "plotly_dark" if t.id == "modern_tech" else "plotly_white"
    return dict(
        template=tpl,
        paper_bgcolor=t.chart_bg,
        plot_bgcolor=t.chart_bg,
        font=dict(color=t.chart_font, family="'Inter', sans-serif", size=11),
        margin=dict(l=10, r=10, t=15, b=45),
        legend=dict(
            orientation="h",
            yanchor="top",
            y=-0.18,
            xanchor="center",
            x=0.5,
            font=dict(size=10, color=t.text_secondary),
            title=None,
        ),
        xaxis=dict(
            showgrid=True,
            gridcolor=t.chart_grid,
            tickfont=dict(color=t.text_muted, size=10),
            title=None,
        ),
        yaxis=dict(
            showgrid=True,
            gridcolor=t.chart_grid,
            tickfont=dict(color=t.text_muted, size=10),
            title=None,
        ),
    )


# -----------------------------------------------------------------------------
# DYNAMIC CSS GENERATOR
# -----------------------------------------------------------------------------

def generate_theme_css(theme: Optional[ThemeTokens] = None) -> str:
    """Generate scoped CSS variables and component styling for the given theme."""
    t = theme or get_active_theme()

    css = f"""
    <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');

    :root {{
        --theme-id: "{t.id}";
        --app-bg: {t.app_bg};
        --surface-bg: {t.surface_bg};
        --surface-subtle: {t.surface_subtle};
        --sidebar-bg: {t.sidebar_bg};
        --sidebar-fg: {t.sidebar_fg};
        --text-primary: {t.text_primary};
        --text-secondary: {t.text_secondary};
        --text-muted: {t.text_muted};
        --surface-card: {t.surface_card};
        --card-border: {t.card_border};
        --card-shadow: {t.card_shadow};
        --accent-primary: {t.accent_primary};
        --accent-secondary: {t.accent_secondary};
        --accent-subtle: {t.accent_subtle};
        --btn-primary-bg: {t.btn_primary_bg};
        --btn-primary-fg: {t.btn_primary_fg};
    }}

    html, body, [class*="css"] {{
        font-family: 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }}

    /* Global App Canvas */
    .stApp {{
        background-color: {t.app_bg} !important;
        color: {t.text_primary} !important;
    }}

    /* Page Container Anti-Clipping Spacing */
    .main .block-container {{
        padding-top: 2.2rem !important;
        padding-bottom: 3rem !important;
        max-width: 100% !important;
    }}

    [data-testid="stHeader"] {{
        background-color: transparent !important;
        z-index: 10 !important;
    }}

    /* Sidebar Theming */
    [data-testid="stSidebar"] {{
        background-color: {t.sidebar_bg} !important;
        border-right: 1px solid {t.sidebar_border} !important;
    }}

    [data-testid="stSidebar"] * {{
        color: {t.sidebar_fg};
    }}

    [data-testid="stSidebar"] .stSelectbox label,
    [data-testid="stSidebar"] .stMultiSelect label,
    [data-testid="stSidebar"] .stSlider label {{
        color: {t.sidebar_muted} !important;
        font-size: 0.72rem !important;
        text-transform: uppercase !important;
        letter-spacing: 0.05em !important;
        font-weight: 600 !important;
    }}

    /* Sidebar Navigation Links */
    .nav-item {{
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 9px 12px;
        border-radius: 8px;
        font-size: 0.86rem;
        font-weight: 500;
        color: {t.sidebar_muted} !important;
        text-decoration: none;
        margin-bottom: 4px;
        transition: all 0.18s cubic-bezier(0.16, 1, 0.3, 1);
    }}

    .nav-item:hover {{
        background-color: {t.sidebar_hover_bg} !important;
        color: {t.sidebar_fg} !important;
    }}

    .nav-item-active {{
        background: {t.sidebar_active_bg} !important;
        border-left: 3px solid {t.sidebar_active_border} !important;
        color: {t.sidebar_active_fg} !important;
        font-weight: 600 !important;
    }}

    /* Card Containers & Transitions (150-250ms) */
    .kpi-card, .forecast-card, .perf-card, .info-card, .explain-card {{
        background-color: {t.surface_card} !important;
        border: 1px solid {t.card_border} !important;
        border-radius: 12px;
        padding: 18px 20px;
        height: 100%;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        box-shadow: {t.card_shadow};
        transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1),
                    border-color 0.2s ease,
                    box-shadow 0.2s ease;
    }}

    .kpi-card:hover, .forecast-card:hover, .perf-card:hover, .info-card:hover {{
        transform: translateY(-2px);
        border-color: {t.accent_primary} !important;
        box-shadow: 0 10px 24px -4px {t.card_shadow}, 0 0 0 1px {t.accent_primary} !important;
    }}

    .kpi-label, .forecast-label, .perf-label, .info-label {{
        font-size: 0.72rem;
        font-weight: 600;
        letter-spacing: 0.05em;
        color: {t.text_muted} !important;
        text-transform: uppercase;
        display: flex;
        align-items: center;
        justify-content: space-between;
    }}

    .kpi-value, .forecast-value, .perf-value, .info-value {{
        font-size: 1.85rem;
        font-weight: 700;
        color: {t.text_primary} !important;
        letter-spacing: -0.02em;
        line-height: 1.15;
        margin: 6px 0;
    }}

    .kpi-footer {{
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 0.76rem;
        color: {t.text_muted} !important;
    }}

    /* Status Badges */
    .badge-positive {{
        background-color: {t.status_positive_bg};
        color: {t.status_positive_fg};
        border: 1px solid {t.status_positive_border};
        border-radius: 6px;
        padding: 2px 7px;
        font-weight: 600;
        font-size: 0.72rem;
        display: inline-flex;
        align-items: center;
        gap: 3px;
    }}

    .badge-negative {{
        background-color: {t.status_negative_bg};
        color: {t.status_negative_fg};
        border: 1px solid {t.status_negative_border};
        border-radius: 6px;
        padding: 2px 7px;
        font-weight: 600;
        font-size: 0.72rem;
        display: inline-flex;
        align-items: center;
        gap: 3px;
    }}

    .badge-warn {{
        background-color: {t.status_warning_bg};
        color: {t.status_warning_fg};
        border: 1px solid {t.status_warning_border};
        border-radius: 9999px;
        padding: 3px 10px;
        font-size: 0.72rem;
        font-weight: 600;
        letter-spacing: 0.03em;
        white-space: nowrap;
    }}

    .badge-neutral {{
        background-color: {t.status_neutral_bg};
        color: {t.status_neutral_fg};
        border: 1px solid {t.status_neutral_border};
        border-radius: 6px;
        padding: 2px 7px;
        font-weight: 600;
        font-size: 0.72rem;
        display: inline-flex;
        align-items: center;
    }}

    .badge-real {{
        background-color: {t.badge_real_bg};
        color: {t.badge_real_fg};
        border: 1px solid {t.badge_real_border};
        border-radius: 9999px;
        padding: 3px 10px;
        font-size: 0.72rem;
        font-weight: 600;
        letter-spacing: 0.03em;
        white-space: nowrap;
    }}

    .badge-demo {{
        background-color: {t.badge_demo_bg};
        color: {t.badge_demo_fg};
        border: 1px solid {t.badge_demo_border};
        border-radius: 9999px;
        padding: 3px 10px;
        font-size: 0.72rem;
        font-weight: 600;
        letter-spacing: 0.03em;
        white-space: nowrap;
    }}

    /* Disclosure Notice Boxes */
    .disclosure-box {{
        background: {t.surface_card};
        border: 1px solid {t.card_border};
        border-left: 4px solid {t.accent_primary};
        border-radius: 8px;
        padding: 12px 16px;
        font-size: 0.8rem;
        color: {t.text_secondary};
        margin-top: 14px;
        margin-bottom: 16px;
        line-height: 1.5;
        box-shadow: {t.card_shadow};
    }}

    /* Section Titles */
    .section-title {{
        font-size: 1.08rem;
        font-weight: 700;
        color: {t.text_primary} !important;
        margin: 0;
        display: flex;
        align-items: center;
        gap: 8px;
    }}

    .section-desc {{
        font-size: 0.82rem;
        color: {t.text_muted} !important;
        margin-top: 3px;
        margin-bottom: 12px;
    }}

    /* Table Container Styling */
    [data-testid="stDataFrame"] {{
        background-color: {t.surface_card} !important;
        border-radius: 8px;
        border: 1px solid {t.card_border} !important;
        overflow: hidden;
    }}

    /* Form Controls & Buttons */
    button[kind="primary"] {{
        background-color: {t.btn_primary_bg} !important;
        color: {t.btn_primary_fg} !important;
        border: none !important;
        border-radius: 8px !important;
        font-weight: 600 !important;
        transition: all 0.2s ease !important;
    }}

    button[kind="primary"]:hover {{
        background-color: {t.btn_primary_hover} !important;
        box-shadow: 0 4px 12px {t.accent_subtle} !important;
    }}

    button[kind="secondary"] {{
        background-color: {t.btn_secondary_bg} !important;
        color: {t.btn_secondary_fg} !important;
        border: 1px solid {t.btn_secondary_border} !important;
        border-radius: 8px !important;
        font-weight: 600 !important;
    }}

    /* Plotly Chart Container */
    .js-plotly-plot {{
        width: 100% !important;
        border-radius: 8px;
    }}

    /* Accessibility: Respect Reduced Motion */
    @media (prefers-reduced-motion: reduce) {{
        *, *::before, *::after {{
            animation-duration: 0.01ms !important;
            animation-iteration-count: 1 !important;
            transition-duration: 0.01ms !important;
        }}
    }}
    </style>
    """
    return css

