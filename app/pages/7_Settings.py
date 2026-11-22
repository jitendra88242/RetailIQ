"""
RetailIQ – Platform Settings & Appearance.

Academic Project: Retail Sales Forecasting Using Machine Learning and Time Series Models.
Manages:
- Dual-Theme Switching: Theme A (Modern Tech SaaS) vs Theme B (Nature Premium SaaS)
- Global Multi-Currency Selection & European Central Bank (ECB) Reference Rates
- Default Replenishment Parameters
- Academic Citation & System Environment Certification
"""

from __future__ import annotations

from pathlib import Path
import sys
import streamlit as st

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from retailiq.services.currency import (
    CURRENCY_NAMES,
    CURRENCY_SYMBOLS,
    EXCHANGE_RATES,
    get_active_currency,
    get_exchange_rate_disclosure,
    set_active_currency,
)
from retailiq.services.theme_service import (
    THEME_MODERN_TECH,
    THEME_NATURE_PREMIUM,
    THEME_REGISTRY,
    get_active_theme,
    get_active_theme_id,
    set_active_theme_id,
)
from retailiq.services.ui_service import (
    apply_shared_styles,
    render_page_header,
    render_unified_sidebar,
)

st.set_page_config(
    page_title="RetailIQ • Settings",
    page_icon="⚙️",
    layout="wide",
    initial_sidebar_state="expanded",
)

theme = apply_shared_styles()
selected_currency = render_unified_sidebar(active_page_name="Settings")

render_page_header(
    title="Platform Settings & Appearance",
    subtitle="Customize the commercial SaaS design theme, inspect real-time exchange rates, and adjust default operational parameters.",
    badge_label="System Configuration",
    badge_type="real",
)

# -----------------------------------------------------------------------------
# THEME SWITCHER CARDS & PALETTES
# -----------------------------------------------------------------------------
st.markdown(
    """
    <div class="section-title"><span>1. Commercial Design System & Themes</span></div>
    <div class="section-desc">Select between two distinct enterprise design themes. Theme switching updates layouts and charts instantly.</div>
    """,
    unsafe_allow_html=True,
)

active_theme_id = get_active_theme_id()

col_th_a, col_th_b = st.columns(2)

with col_th_a:
    is_a_active = (active_theme_id == "modern_tech")
    border_style = f"2px solid {theme.accent_primary}" if is_a_active else f"1px solid {theme.card_border}"
    badge_a = f'<span class="badge-positive">● Active Theme</span>' if is_a_active else '<span class="badge-neutral">Available</span>'

    st.markdown(
        f"""
        <div style="background: {theme.surface_card}; border: {border_style}; border-radius: 12px; padding: 20px; height: 100%; box-shadow: {theme.card_shadow};">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                <span style="font-size: 1.15rem; font-weight: 700; color: {theme.text_primary};">Theme A — Modern Tech SaaS</span>
                {badge_a}
            </div>
            <div style="font-size: 0.82rem; color: {theme.text_secondary}; line-height: 1.45; margin-bottom: 14px;">
                Precision Intelligence Interface featuring deep obsidian (#080D1B), elevated card surfaces (#141D33), electric blue (#4F7CFF), and violet (#8B5CF6).
            </div>
            <div style="display: flex; gap: 8px; margin-bottom: 16px;">
                <div style="flex: 1; height: 38px; border-radius: 6px; background: #080D1B; border: 1px solid rgba(79, 124, 255, 0.2); display: flex; align-items: center; justify-content: center; font-size: 0.70rem; font-weight: 600; color: #E8ECF6;">#080D1B</div>
                <div style="flex: 1; height: 38px; border-radius: 6px; background: #141D33; border: 1px solid rgba(79, 124, 255, 0.2); display: flex; align-items: center; justify-content: center; font-size: 0.70rem; font-weight: 600; color: #E8ECF6;">#141D33</div>
                <div style="flex: 1; height: 38px; border-radius: 6px; background: #4F7CFF; display: flex; align-items: center; justify-content: center; font-size: 0.70rem; font-weight: 600; color: #FFFFFF;">#4F7CFF</div>
                <div style="flex: 1; height: 38px; border-radius: 6px; background: #8B5CF6; display: flex; align-items: center; justify-content: center; font-size: 0.70rem; font-weight: 600; color: #FFFFFF;">#8B5CF6</div>
            </div>
        </div>
        """,
        unsafe_allow_html=True,
    )
    if st.button("Activate Modern Tech SaaS", key="btn_activate_modern", disabled=is_a_active):
        set_active_theme_id("modern_tech")
        if hasattr(st, "query_params"):
            st.query_params["theme"] = "modern_tech"
        st.rerun()

with col_th_b:
    is_b_active = (active_theme_id == "nature_premium")
    border_style_b = f"2px solid {theme.accent_primary}" if is_b_active else f"1px solid {theme.card_border}"
    badge_b = f'<span class="badge-positive">● Active Theme</span>' if is_b_active else '<span class="badge-neutral">Available</span>'

    st.markdown(
        f"""
        <div style="background: {theme.surface_card}; border: {border_style_b}; border-radius: 12px; padding: 20px; height: 100%; box-shadow: {theme.card_shadow};">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                <span style="font-size: 1.15rem; font-weight: 700; color: {theme.text_primary};">Theme B — Nature Premium SaaS</span>
                {badge_b}
            </div>
            <div style="font-size: 0.82rem; color: {theme.text_secondary}; line-height: 1.45; margin-bottom: 14px;">
                Sophisticated commercial analytics palette featuring deep Forest Green, warm Sand Beige, and Electric Purple accents.
            </div>
            <div style="display: flex; gap: 8px; margin-bottom: 16px;">
                <div style="flex: 1; height: 38px; border-radius: 6px; background: #1F3D2B; display: flex; align-items: center; justify-content: center; font-size: 0.70rem; font-weight: 600; color: #FFFFFF;">#1F3D2B</div>
                <div style="flex: 1; height: 38px; border-radius: 6px; background: #E8DCC4; border: 1px solid #CBD5E1; display: flex; align-items: center; justify-content: center; font-size: 0.70rem; font-weight: 600; color: #1F3D2B;">#E8DCC4</div>
                <div style="flex: 1; height: 38px; border-radius: 6px; background: #8B5CF6; display: flex; align-items: center; justify-content: center; font-size: 0.70rem; font-weight: 600; color: #FFFFFF;">#8B5CF6</div>
                <div style="flex: 1; height: 38px; border-radius: 6px; background: #FAF7F0; border: 1px solid #CBD5E1; display: flex; align-items: center; justify-content: center; font-size: 0.70rem; font-weight: 600; color: #1F3D2B;">#FAF7F0</div>
            </div>
        </div>
        """,
        unsafe_allow_html=True,
    )
    if st.button("Activate Nature Premium SaaS", key="btn_activate_nature", disabled=is_b_active):
        set_active_theme_id("nature_premium")
        if hasattr(st, "query_params"):
            st.query_params["theme"] = "nature_premium"
        st.rerun()

st.markdown("<div style='height: 24px;'></div>", unsafe_allow_html=True)


# -----------------------------------------------------------------------------
# CURRENCY & EXCHANGE RATES
# -----------------------------------------------------------------------------
st.markdown(
    """
    <div class="section-title"><span>2. Multi-Currency Engine & Reference Rates</span></div>
    <div class="section-desc">Monetary values are converted on-the-fly using verifiable European Central Bank reference benchmarks.</div>
    """,
    unsafe_allow_html=True,
)

rate_rows = []
for code, rate in EXCHANGE_RATES.items():
    rate_rows.append({
        "Currency": f"{CURRENCY_NAMES.get(code, code)} ({code})",
        "Symbol": CURRENCY_SYMBOLS.get(code, ""),
        "Exchange Rate (vs 1 EUR)": f"{rate:,.4f}",
        "Reference Source": "European Central Bank (ECB)",
        "Effective Date": "November 10, 2026",
    })

rate_df = pd.DataFrame(rate_rows)
st.dataframe(
    rate_df,
    hide_index=True,
    width="stretch",
)

st.markdown("<div style='height: 24px;'></div>", unsafe_allow_html=True)


# -----------------------------------------------------------------------------
# ACADEMIC CITATION & ENVIRONMENT
# -----------------------------------------------------------------------------
st.markdown(
    """
    <div class="section-title"><span>3. Academic Integrity & System Environment</span></div>
    <div class="section-desc">Technical stack and peer-reviewed project provenance.</div>
    """,
    unsafe_allow_html=True,
)

st.markdown(
    f"""
    <div class="info-card">
        <div style="font-size: 0.86rem; color: {theme.text_secondary}; line-height: 1.7;">
            • <strong>Academic Title:</strong> Retail Sales Forecasting Using Machine Learning and Time Series Models<br>
            • <strong>Primary Dataset:</strong> Rossmann Store Sales (1,115 German retail stores, 2013–2015)<br>
            • <strong>Evaluated Cohort:</strong> 10 stores, 370 open-day validation observations (zero target leakage)<br>
            • <strong>Python Runtime:</strong> Python 3.11 (Virtual Environment <code>.venv</code>)<br>
            • <strong>Core Libraries:</strong> Scikit-learn, Statsmodels, Pandas, NumPy, Plotly, Streamlit
        </div>
    </div>
    """,
    unsafe_allow_html=True,
)

