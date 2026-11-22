"""
RetailIQ Shared UI Component & Styling Service.

Provides a unified visual design system, navigation bar, global currency selector,
smooth CSS transitions, and dual theme support (Modern Tech & Nature Premium)
across all Streamlit application pages.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional
import plotly.graph_objects as go
import streamlit as st

from retailiq.services.currency import (
    CURRENCY_NAMES,
    CURRENCY_SYMBOLS,
    EXCHANGE_RATES,
    get_active_currency,
    get_exchange_rate_disclosure,
    set_active_currency,
)
from retailiq.services.theme_service import (
    THEME_REGISTRY,
    ThemeTokens,
    generate_theme_css,
    get_active_theme,
    get_active_theme_id,
    get_plotly_theme_layout,
    set_active_theme_id,
)


def apply_shared_styles() -> ThemeTokens:
    """Inject unified CSS design tokens and layout rules for the active theme."""
    theme = get_active_theme()
    css = generate_theme_css(theme)
    st.markdown(css, unsafe_allow_html=True)
    return theme


def render_unified_sidebar(active_page_name: str = "Overview") -> str:
    """
    Render clean, unified commercial SaaS sidebar navigation, active theme indicator,
    and global currency selector.
    
    Returns:
        The selected currency code (e.g. 'EUR', 'USD', 'INR', 'GBP').
    """
    theme = get_active_theme()
    
    with st.sidebar:
        # 1. SaaS Branding Header
        st.markdown(
            f"""
            <div style="padding: 4px 0 16px 0; border-bottom: 1px solid {theme.sidebar_border}; margin-bottom: 14px;">
                <div style="display: flex; align-items: center; justify-content: space-between;">
                    <span style="font-size: 1.45rem; font-weight: 800; color: {theme.sidebar_fg}; letter-spacing: -0.03em;">
                        RetailIQ
                    </span>
                    <span style="background: {theme.accent_primary}; color: {theme.text_inverse}; font-size: 0.65rem; font-weight: 700; padding: 2px 7px; border-radius: 4px; text-transform: uppercase;">
                        SaaS
                    </span>
                </div>
                <div style="font-size: 0.74rem; color: {theme.sidebar_muted}; margin-top: 4px; line-height: 1.35;">
                    AI-Powered Sales Forecasting & Inventory Intelligence
                </div>
            </div>
            """,
            unsafe_allow_html=True,
        )

        # 2. Display Currency Selector
        st.markdown(
            f"<div style='font-size: 0.70rem; font-weight: 700; text-transform: uppercase; color: {theme.sidebar_muted}; letter-spacing: 0.05em; margin-bottom: 5px;'>DISPLAY CURRENCY</div>",
            unsafe_allow_html=True,
        )
        curr_options = ["EUR", "USD", "GBP", "INR"]
        if hasattr(st, "query_params") and "currency" in st.query_params:
            qp_curr = str(st.query_params["currency"]).upper()
            if qp_curr in curr_options and st.session_state.get("selected_currency") != qp_curr:
                st.session_state["selected_currency"] = qp_curr
                st.session_state["currency_selectbox"] = qp_curr

        current_curr = get_active_currency()
        curr_index = curr_options.index(current_curr) if current_curr in curr_options else 0

        selected_curr = st.selectbox(
            "Select Global Currency",
            options=curr_options,
            index=curr_index,
            format_func=lambda c: CURRENCY_NAMES.get(c, c),
            key="currency_selectbox",
            label_visibility="collapsed",
            help="Numerically converts revenue and pricing displays using European Central Bank reference exchange rates.",
        )

        if selected_curr != current_curr:
            set_active_currency(selected_curr)
            st.rerun()

        st.caption(
            f"Rate: 1 EUR = {CURRENCY_SYMBOLS[selected_curr]}{EXCHANGE_RATES[selected_curr]:,.4f} {selected_curr} (ECB Benchmark • Nov 10, 2026)"
        )

        # 3. Active Theme Pill & Quick Switcher
        active_tid = get_active_theme_id()
        other_tid = "nature_premium" if active_tid == "modern_tech" else "modern_tech"
        other_name = "Nature Premium" if active_tid == "modern_tech" else "Modern Tech"

        st.markdown(
            f"""
            <div style="margin-top: 10px; margin-bottom: 14px; padding: 6px 10px; background: {theme.sidebar_active_bg}; border: 1px solid {theme.sidebar_border}; border-radius: 6px; display: flex; align-items: center; justify-content: space-between;">
                <span style="font-size: 0.72rem; color: {theme.sidebar_fg}; font-weight: 600;">Theme: {theme.name.split()[0]}</span>
                <span style="font-size: 0.68rem; color: {theme.sidebar_active_fg}; font-weight: 600;">● Active</span>
            </div>
            """,
            unsafe_allow_html=True,
        )

        st.markdown(f"<div style='height: 1px; background: {theme.sidebar_border}; margin-bottom: 14px;'></div>", unsafe_allow_html=True)

        # 4. Platform Navigation (The 8 Commercial SaaS Pages)
        st.markdown(
            f"<div style='font-size: 0.70rem; font-weight: 700; text-transform: uppercase; color: {theme.sidebar_muted}; letter-spacing: 0.05em; margin-bottom: 8px;'>PLATFORM NAVIGATION</div>",
            unsafe_allow_html=True,
        )

        pages = [
            ("Overview", "Home.py", "📊"),
            ("Products", "pages/1_Products.py", "📦"),
            ("Demand Forecast", "pages/2_Demand_Forecast.py", "📈"),
            ("Replenishment", "pages/3_Replenishment.py", "🚚"),
            ("Inventory", "pages/4_Inventory.py", "🏬"),
            ("Analytics", "pages/5_Analytics.py", "📉"),
            ("Model Performance", "pages/6_Model_Performance.py", "🏆"),
            ("Settings", "pages/7_Settings.py", "⚙️"),
        ]

        for name, path, icon in pages:
            is_active = (name.lower() == active_page_name.lower())
            if hasattr(st, "page_link"):
                st.page_link(path, label=name, icon=icon, disabled=is_active)
            else:
                cls = "nav-item nav-item-active" if is_active else "nav-item"
                st.markdown(f'<a href="#" class="{cls}"><span>{icon}</span> {name}</a>', unsafe_allow_html=True)

        st.markdown(f"<div style='height: 16px; border-bottom: 1px solid {theme.sidebar_border}; margin-bottom: 16px;'></div>", unsafe_allow_html=True)

        # 5. Academic & Technical Reference Badge
        st.markdown(
            f"""
            <div style="background: rgba(0,0,0,0.12); border: 1px solid {theme.sidebar_border}; border-radius: 6px; padding: 8px 10px; font-size: 0.68rem; color: {theme.sidebar_muted}; line-height: 1.4;">
                🎓 <strong>Academic Project</strong><br>
                Retail Sales Forecasting Using Machine Learning & Time Series Models
            </div>
            """,
            unsafe_allow_html=True,
        )

    return selected_curr


def render_page_header(
    title: str,
    subtitle: str,
    badge_label: str,
    badge_type: str = "real",
) -> None:
    """Render unified top page header with anti-clipping rules and theme tokens."""
    theme = get_active_theme()

    badge_class = {
        "real": "badge-real",
        "demo": "badge-demo",
        "warn": "badge-warn",
    }.get(badge_type, "badge-real")

    st.markdown(
        f"""
        <div style="margin-top: 4px; margin-bottom: 22px;">
            <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 12px;">
                <div style="flex: 1; min-width: 280px;">
                    <h1 style="font-size: 1.75rem; font-weight: 700; color: {theme.text_primary}; margin: 0 0 6px 0; letter-spacing: -0.02em; line-height: 1.25;">
                        {title}
                    </h1>
                    <div style="font-size: 0.88rem; color: {theme.text_secondary}; line-height: 1.45;">
                        {subtitle}
                    </div>
                </div>
                <div style="padding-top: 4px;">
                    <span class="{badge_class}">{badge_label}</span>
                </div>
            </div>
        </div>
        """,
        unsafe_allow_html=True,
    )


def style_plotly_figure(
    fig: go.Figure,
    height: int = 340,
    show_legend: bool = True,
    y_title: Optional[str] = None,
    x_title: Optional[str] = None,
    y_prefix: Optional[str] = None,
    y_suffix: Optional[str] = None,
    x_prefix: Optional[str] = None,
    x_suffix: Optional[str] = None,
) -> go.Figure:
    """Apply active theme styles, grid colors, and font colors to any Plotly figure."""
    theme = get_active_theme()
    base_layout = get_plotly_theme_layout(theme)

    tpl = "plotly_dark" if theme.id == "modern_tech" else "plotly_white"
    fig.update_layout(
        template=tpl,
        paper_bgcolor=theme.chart_bg,
        plot_bgcolor=theme.chart_bg,
        font=dict(color=theme.chart_font, family="'Inter', sans-serif", size=11),
        height=height,
        margin=dict(l=10, r=10, t=15, b=45 if show_legend else 20),
        legend_title_text="",
        showlegend=show_legend,
        legend=dict(
            orientation="h",
            yanchor="top",
            y=-0.18,
            xanchor="center",
            x=0.5,
            font=dict(size=10, color=theme.text_secondary),
            title=None,
        ) if show_legend else None,
        xaxis=dict(
            showgrid=True,
            gridcolor=theme.chart_grid,
            tickfont=dict(color=theme.text_muted, size=10),
            title=x_title,
            tickprefix=x_prefix,
            ticksuffix=x_suffix,
        ),
        yaxis=dict(
            showgrid=True,
            gridcolor=theme.chart_grid,
            tickfont=dict(color=theme.text_muted, size=10),
            title=y_title,
            tickprefix=y_prefix,
            ticksuffix=y_suffix,
        ),
    )
    return fig
