"""
RetailIQ – Inventory Health & Valuation.

Academic Project: Retail Sales Forecasting Using Machine Learning and Time Series Models.
Provides executive inventory capitalization analytics, stock cover distribution,
category valuation breakdown, and dead-stock/overstock mitigation.
"""

from __future__ import annotations

from pathlib import Path
import sys
import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
import streamlit as st

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from retailiq.forecasting.product_forecaster import ProductDemandForecaster
from retailiq.services.currency import (
    convert_currency,
    format_currency,
    get_active_currency,
)
from retailiq.services.theme_service import get_active_theme
from retailiq.services.ui_service import (
    apply_shared_styles,
    render_page_header,
    render_unified_sidebar,
    style_plotly_figure,
)

st.set_page_config(
    page_title="RetailIQ • Inventory",
    page_icon="🏬",
    layout="wide",
    initial_sidebar_state="expanded",
)

theme = apply_shared_styles()
selected_currency = render_unified_sidebar(active_page_name="Inventory")
curr_symbol = format_currency(0, to_currency=selected_currency)[0]


@st.cache_resource(show_spinner=False)
def get_forecaster() -> ProductDemandForecaster:
    return ProductDemandForecaster()


forecaster = get_forecaster()

render_page_header(
    title="Inventory Health & Valuation",
    subtitle="Working capital allocation, days of stock cover, warehouse valuation, and excess stock mitigation.",
    badge_label="Valuation & Stock",
    badge_type="demo",
)

st.markdown(
    """
    <div class="disclosure-box">
        <strong>Inventory Health Architecture:</strong>
        Monitors simulated warehouse stock levels against forward 14-day demand run-rates.
        Identifies both working capital trapped in overstocked SKUs (>40 days cover) and stockout risks (<10 days cover).
    </div>
    """,
    unsafe_allow_html=True,
)

# Compute Inventory Health
forecast_14d = forecaster.forecast_product_demand(horizon_days=14)
plan_df = forecaster.get_replenishment_plan(forecast_14d)
summary = forecaster.get_inventory_health_summary(plan_df)

# Top KPI row (4 cols)
val_cost = convert_currency(summary["total_valuation_cost"], to_currency=selected_currency)
val_retail = convert_currency(summary["total_valuation_retail"], to_currency=selected_currency)

ik1, ik2, ik3, ik4 = st.columns(4)
with ik1:
    st.markdown(
        f"""
        <div class="kpi-card">
            <div class="kpi-label"><span>Total Units on Hand</span><span style="color: {theme.accent_primary};">[Units]</span></div>
            <div class="kpi-value">{summary['total_units']:,}</div>
            <div class="kpi-footer"><span>Across {summary['total_skus']} active SKUs</span></div>
        </div>
        """,
        unsafe_allow_html=True,
    )
with ik2:
    st.markdown(
        f"""
        <div class="kpi-card">
            <div class="kpi-label"><span>Valuation at Cost</span><span style="color: {theme.accent_primary};">[Capital]</span></div>
            <div class="kpi-value">{curr_symbol}{val_cost:,.0f}</div>
            <div class="kpi-footer"><span>Orig: €{summary['total_valuation_cost']:,.0f}</span></div>
        </div>
        """,
        unsafe_allow_html=True,
    )
with ik3:
    st.markdown(
        f"""
        <div class="kpi-card">
            <div class="kpi-label"><span>Valuation at Retail</span><span style="color: {theme.status_positive_fg};">[Potential]</span></div>
            <div class="kpi-value" style="color: {theme.status_positive_fg};">{curr_symbol}{val_retail:,.0f}</div>
            <div class="kpi-footer"><span>Orig: €{summary['total_valuation_retail']:,.0f}</span></div>
        </div>
        """,
        unsafe_allow_html=True,
    )
with ik4:
    st.markdown(
        f"""
        <div class="kpi-card">
            <div class="kpi-label"><span>Avg Stock Cover</span><span style="color: {theme.text_secondary};">[Coverage]</span></div>
            <div class="kpi-value">{summary['avg_cover_days']:.1f} <span style="font-size: 0.95rem; font-weight: 500; color: {theme.text_muted};">Days</span></div>
            <div class="kpi-footer"><span>Blended catalog coverage</span></div>
        </div>
        """,
        unsafe_allow_html=True,
    )

st.markdown("<div style='height: 18px;'></div>", unsafe_allow_html=True)

# Status distribution row (In-Stock, Low Stock, Overstock, Out of Stock)
sk1, sk2, sk3, sk4 = st.columns(4)
with sk1:
    st.markdown(
        f"""
        <div class="perf-card">
            <div class="perf-label">In-Stock SKUs</div>
            <div class="perf-value" style="color: {theme.status_positive_fg};">{summary['in_stock_skus']} / {summary['total_skus']}</div>
            <div style="font-size: 0.72rem; color: {theme.text_muted}; margin-top: 4px;">100% catalog availability</div>
        </div>
        """,
        unsafe_allow_html=True,
    )
with sk2:
    st.markdown(
        f"""
        <div class="perf-card">
            <div class="perf-label">Low Stock (≤10D)</div>
            <div class="perf-value" style="color: {theme.status_warning_fg};">{summary['low_stock_skus']} SKUs</div>
            <div style="font-size: 0.72rem; color: {theme.text_muted}; margin-top: 4px;">Approaching replenishment</div>
        </div>
        """,
        unsafe_allow_html=True,
    )
with sk3:
    st.markdown(
        f"""
        <div class="perf-card">
            <div class="perf-label">Overstocked (≥40D)</div>
            <div class="perf-value" style="color: {theme.accent_primary};">{summary['overstock_skus']} SKUs</div>
            <div style="font-size: 0.72rem; color: {theme.text_muted}; margin-top: 4px;">Trapped working capital</div>
        </div>
        """,
        unsafe_allow_html=True,
    )
with sk4:
    st.markdown(
        f"""
        <div class="perf-card">
            <div class="perf-label">Stockout Outages</div>
            <div class="perf-value" style="color: {theme.status_positive_fg};">{summary['out_of_stock_skus']} SKUs</div>
            <div style="font-size: 0.72rem; color: {theme.text_muted}; margin-top: 4px;">Zero stockouts currently</div>
        </div>
        """,
        unsafe_allow_html=True,
    )

st.markdown("<div style='height: 20px;'></div>", unsafe_allow_html=True)

# Visualizations Row
ch1, ch2 = st.columns([13, 11])

with ch1:
    st.markdown(
        """
        <div class="section-title"><span>Days of Stock Cover by SKU</span></div>
        <div class="section-desc">On-hand coverage vs recommended 14-30 day balance target.</div>
        """,
        unsafe_allow_html=True,
    )
    sorted_plan = plan_df.sort_values("stock_cover_days", ascending=True)
    fig_cover = px.bar(
        sorted_plan,
        x="stock_cover_days",
        y="product_name",
        orientation="h",
        color="category",
        color_discrete_sequence=theme.chart_colors,
        text=[f"{v:.0f}d" for v in sorted_plan["stock_cover_days"]],
    )
    fig_cover = style_plotly_figure(
        fig_cover,
        height=350,
        show_legend=False,
        x_title="Stock Cover (Days)",
    )
    fig_cover.update_traces(textposition="inside", insidetextanchor="middle")
    st.plotly_chart(fig_cover, width="stretch", config={"displayModeBar": False})

with ch2:
    st.markdown(
        """
        <div class="section-title"><span>Capital Valuation by Category</span></div>
        <div class="section-desc">Total cost investment distribution across merchandise lines.</div>
        """,
        unsafe_allow_html=True,
    )
    cat_val = (
        plan_df.groupby("category")
        .apply(lambda g: (g["current_stock"] * g["cost_price"]).sum())
        .reset_index(name="valuation_cost_eur")
    )
    cat_val["valuation_cost"] = cat_val["valuation_cost_eur"].apply(lambda v: convert_currency(v, to_currency=selected_currency))

    fig_val = px.pie(
        cat_val,
        names="category",
        values="valuation_cost",
        color_discrete_sequence=theme.chart_colors,
        hole=0.45,
    )
    fig_val = style_plotly_figure(fig_val, height=350, show_legend=True)
    fig_val.update_traces(textinfo="label+percent")
    st.plotly_chart(fig_val, width="stretch", config={"displayModeBar": False})

st.markdown("<div style='height: 16px;'></div>", unsafe_allow_html=True)

# Complete Inventory Ledger Table
st.markdown(
    """
    <div class="section-title"><span>Complete Warehouse Inventory Ledger</span></div>
    <div class="section-desc">Detailed SKU stock positions, cost valuation, retail value, and coverage status.</div>
    """,
    unsafe_allow_html=True,
)

ledger_df = plan_df.copy()
ledger_df["Valuation Cost"] = (ledger_df["current_stock"] * ledger_df["cost_price"]).apply(
    lambda v: convert_currency(v, to_currency=selected_currency)
)
ledger_df["Valuation Retail"] = (ledger_df["current_stock"] * ledger_df["unit_price"]).apply(
    lambda v: convert_currency(v, to_currency=selected_currency)
)
ledger_df["Unit Price Conv"] = ledger_df["unit_price"].apply(lambda v: convert_currency(v, to_currency=selected_currency))
ledger_df["Unit Cost Conv"] = ledger_df["cost_price"].apply(lambda v: convert_currency(v, to_currency=selected_currency))

st.dataframe(
    ledger_df[[
        "sku", "product_name", "category", "current_stock", "daily_velocity",
        "stock_cover_days", "Unit Cost Conv", "Unit Price Conv", "Valuation Cost", "Valuation Retail", "risk_status"
    ]],
    column_config={
        "sku": st.column_config.TextColumn("SKU", width="small"),
        "product_name": st.column_config.TextColumn("Product Name", width="medium"),
        "category": st.column_config.TextColumn("Category", width="small"),
        "current_stock": st.column_config.NumberColumn("Current Stock", format="%d units", width="small"),
        "daily_velocity": st.column_config.NumberColumn("Run Rate", format="%.1f /d", width="small"),
        "stock_cover_days": st.column_config.NumberColumn("Days Cover", format="%.1f d", width="small"),
        "Unit Cost Conv": st.column_config.NumberColumn(f"Cost ({selected_currency})", format=f"{curr_symbol}%.2f", width="small"),
        "Unit Price Conv": st.column_config.NumberColumn(f"Retail ({selected_currency})", format=f"{curr_symbol}%.2f", width="small"),
        "Valuation Cost": st.column_config.NumberColumn(f"Total Cost ({selected_currency})", format=f"{curr_symbol}%.2f"),
        "Valuation Retail": st.column_config.NumberColumn(f"Total Retail ({selected_currency})", format=f"{curr_symbol}%.2f"),
        "risk_status": st.column_config.TextColumn("Status", width="medium"),
    },
    hide_index=True,
    width="stretch",
)

# Export Inventory Ledger
csv_ledger = ledger_df.to_csv(index=False).encode("utf-8")
st.download_button(
    label="📥 Export Full Inventory Ledger (CSV)",
    data=csv_ledger,
    file_name="retailiq_inventory_health_ledger.csv",
    mime="text/csv",
)

