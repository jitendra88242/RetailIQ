"""
RetailIQ – Product Catalog & SKU Intelligence.

Academic Project: Retail Sales Forecasting Using Machine Learning and Time Series Models.
Displays catalog-level SKU performance, sales velocity, margin structure, and individual product demand trends.
"""

from __future__ import annotations

import datetime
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
    page_title="RetailIQ • Products",
    page_icon="📦",
    layout="wide",
    initial_sidebar_state="expanded",
)

theme = apply_shared_styles()
selected_currency = render_unified_sidebar(active_page_name="Products")
curr_symbol = format_currency(0, to_currency=selected_currency)[0]


@st.cache_resource(show_spinner=False)
def get_forecaster() -> ProductDemandForecaster:
    return ProductDemandForecaster()


forecaster = get_forecaster()

# Header
render_page_header(
    title="Product Catalog & SKU Intelligence",
    subtitle="Itemized merchandise performance, unit velocities, margin analytics, and individual SKU demand trends.",
    badge_label="Demo Catalog Data",
    badge_type="demo",
)

st.markdown(
    """
    <div class="disclosure-box">
        <strong>Catalog Notice:</strong> This SKU-level catalog displays 25 demo merchandise items across 5 categories.
        Rossmann ground truth does not contain SKU-level records; product-level demand analytics are provided for commercial SaaS inventory planning.
    </div>
    """,
    unsafe_allow_html=True,
)

# Compile SKU Master Metrics
df_tx = forecaster.df.copy()
sku_summary = (
    df_tx.groupby(["sku", "product_name", "category"])
    .agg(
        total_units=("quantity", "sum"),
        total_revenue=("net_sales", "sum"),
        min_date=("date", "min"),
        max_date=("date", "max"),
        unit_price=("unit_price", "mean"),
        cost_price=("cost_price", "mean") if "cost_price" in df_tx.columns else ("unit_price", lambda s: s.mean() * 0.5),
    )
    .reset_index()
)

# Daily velocity (units/day)
days_span = max(1, (sku_summary["max_date"].max() - sku_summary["min_date"].min()).days)
sku_summary["daily_velocity"] = (sku_summary["total_units"] / float(days_span)).round(1)

# Gross Margin %
sku_summary["margin_pct"] = (
    ((sku_summary["unit_price"] - sku_summary["cost_price"]) / sku_summary["unit_price"]) * 100.0
).round(1)

# Simulated stock status
plan_df = forecaster.get_replenishment_plan(forecaster.forecast_product_demand(14))
stock_map = dict(zip(plan_df["sku"], plan_df["risk_status"]))
current_stock_map = dict(zip(plan_df["sku"], plan_df["current_stock"]))

sku_summary["stock_status"] = sku_summary["sku"].map(stock_map).fillna("Stock Healthy 🟢")
sku_summary["current_stock"] = sku_summary["sku"].map(current_stock_map).fillna(50).astype(int)

# Top KPI Summary Cards
total_skus = len(sku_summary)
avg_margin = float(sku_summary["margin_pct"].mean())
total_catalog_rev_eur = float(sku_summary["total_revenue"].sum())
total_catalog_rev = convert_currency(total_catalog_rev_eur, to_currency=selected_currency)
total_catalog_units = int(sku_summary["total_units"].sum())

kc1, kc2, kc3, kc4 = st.columns(4)
with kc1:
    st.markdown(
        f"""
        <div class="kpi-card">
            <div class="kpi-label"><span>Active Catalog SKUs</span><span style="color: {theme.accent_primary};">[Catalog]</span></div>
            <div class="kpi-value">{total_skus}</div>
            <div class="kpi-footer"><span>5 merchandise categories</span></div>
        </div>
        """,
        unsafe_allow_html=True,
    )
with kc2:
    st.markdown(
        f"""
        <div class="kpi-card">
            <div class="kpi-label"><span>Avg Gross Margin</span><span style="color: {theme.status_positive_fg};">[Profitability]</span></div>
            <div class="kpi-value" style="color: {theme.status_positive_fg};">{avg_margin:.1f}%</div>
            <div class="kpi-footer"><span>Blended retail margin</span></div>
        </div>
        """,
        unsafe_allow_html=True,
    )
with kc3:
    st.markdown(
        f"""
        <div class="kpi-card">
            <div class="kpi-label"><span>Catalog Historical Sales</span><span style="color: {theme.accent_primary};">[Revenue]</span></div>
            <div class="kpi-value">{curr_symbol}{total_catalog_rev:,.0f}</div>
            <div class="kpi-footer"><span>{total_catalog_units:,} units sold total</span></div>
        </div>
        """,
        unsafe_allow_html=True,
    )
with kc4:
    critical_count = len(sku_summary[sku_summary["stock_status"].str.contains("Critical", na=False)])
    status_color = theme.status_warning_fg if critical_count > 0 else theme.status_positive_fg
    st.markdown(
        f"""
        <div class="kpi-card">
            <div class="kpi-label"><span>Inventory Attention</span><span style="color: {theme.status_warning_fg};">[Watchlist]</span></div>
            <div class="kpi-value" style="color: {status_color};">{critical_count} <span style="font-size: 0.95rem; font-weight: 500; color: {theme.text_muted};">SKUs</span></div>
            <div class="kpi-footer"><span>Requires immediate reorder</span></div>
        </div>
        """,
        unsafe_allow_html=True,
    )

st.markdown("<div style='height: 18px;'></div>", unsafe_allow_html=True)

# Filters Toolbar
f_col1, f_col2, f_col3 = st.columns([6, 3, 3])
with f_col1:
    search_query = st.text_input("🔍 Search SKU or Product Name", placeholder="e.g. Skin, Vitamin, PROD-001...")
with f_col2:
    cat_options = ["All Categories"] + sorted(sku_summary["category"].unique().tolist())
    selected_cat = st.selectbox("Category Filter", options=cat_options)
with f_col3:
    status_options = ["All Statuses", "Critical Stockout Risk 🔴", "Review / Approaching 🟡", "Stock Healthy 🟢"]
    selected_status = st.selectbox("Stock Status", options=status_options)

# Filter dataframe
filtered_catalog = sku_summary.copy()
if search_query:
    q = search_query.lower()
    filtered_catalog = filtered_catalog[
        filtered_catalog["product_name"].str.lower().str.contains(q)
        | filtered_catalog["sku"].str.lower().str.contains(q)
    ]
if selected_cat != "All Categories":
    filtered_catalog = filtered_catalog[filtered_catalog["category"] == selected_cat]
if selected_status != "All Statuses":
    filtered_catalog = filtered_catalog[filtered_catalog["stock_status"] == selected_status]

# Table Display
st.markdown(
    f"""
    <div class="section-title">
        <span>Product Directory ({len(filtered_catalog)} Products)</span>
    </div>
    <div class="section-desc">Comprehensive SKU ledger with unit sales, converted revenue, gross margins, and on-hand stock.</div>
    """,
    unsafe_allow_html=True,
)

display_table = filtered_catalog.copy()
display_table["Converted Revenue"] = display_table["total_revenue"].apply(lambda v: convert_currency(v, to_currency=selected_currency))
display_table["Converted Price"] = display_table["unit_price"].apply(lambda v: convert_currency(v, to_currency=selected_currency))
display_table["Converted Cost"] = display_table["cost_price"].apply(lambda v: convert_currency(v, to_currency=selected_currency))

st.dataframe(
    display_table[[
        "sku", "product_name", "category", "current_stock", "daily_velocity",
        "total_units", "Converted Revenue", "Converted Price", "margin_pct", "stock_status"
    ]],
    column_config={
        "sku": st.column_config.TextColumn("SKU", width="small"),
        "product_name": st.column_config.TextColumn("Product Name", width="medium"),
        "category": st.column_config.TextColumn("Category", width="small"),
        "current_stock": st.column_config.NumberColumn("Current Stock", format="%d units", width="small"),
        "daily_velocity": st.column_config.NumberColumn("Daily Velocity", format="%.1f /day", width="small"),
        "total_units": st.column_config.NumberColumn("Historical Units", format="%d", width="small"),
        "Converted Revenue": st.column_config.NumberColumn(f"Total Revenue ({selected_currency})", format=f"{curr_symbol}%.2f"),
        "Converted Price": st.column_config.NumberColumn(f"Unit Price ({selected_currency})", format=f"{curr_symbol}%.2f", width="small"),
        "margin_pct": st.column_config.NumberColumn("Gross Margin", format="%.1f%%", width="small"),
        "stock_status": st.column_config.TextColumn("Stock Status", width="medium"),
    },
    hide_index=True,
    width="stretch",
)

# Export Button
csv_data = display_table.to_csv(index=False).encode("utf-8")
st.download_button(
    label="📥 Export Filtered Catalog (CSV)",
    data=csv_data,
    file_name="retailiq_product_catalog.csv",
    mime="text/csv",
)

st.markdown("<div style='height: 24px;'></div>", unsafe_allow_html=True)

# -----------------------------------------------------------------------------
# INTERACTIVE SKU DEEP DIVE & FORWARD DEMAND TRAJECTORY
# -----------------------------------------------------------------------------
st.markdown(
    f"""
    <div class="section-title">
        <span>Single SKU Historical & Demand Deep Dive</span>
    </div>
    <div class="section-desc">Select any SKU from the catalog to inspect daily sales history and 30-day forecast projection.</div>
    """,
    unsafe_allow_html=True,
)

sku_choices = filtered_catalog["sku"].tolist() if not filtered_catalog.empty else sku_summary["sku"].tolist()
sku_labels = {r["sku"]: f"{r['sku']} — {r['product_name']} ({r['category']})" for _, r in sku_summary.iterrows()}

selected_sku = st.selectbox(
    "Select Target SKU for Deep Dive",
    options=sku_choices,
    format_func=lambda s: sku_labels.get(s, s),
)

if selected_sku:
    sku_row = sku_summary[sku_summary["sku"] == selected_sku].iloc[0]
    hist_trend = forecaster.get_historical_product_trend(selected_sku)
    forecast_30d = forecaster.forecast_product_demand(horizon_days=30, sku_filter=selected_sku)

    col_chart, col_meta = st.columns([16, 8])

    with col_chart:
        fig_sku = go.Figure()
        if not hist_trend.empty:
            # Show last 45 days of historical units
            hist_slice = hist_trend.tail(45)
            fig_sku.add_trace(
                go.Scatter(
                    x=hist_slice["date"],
                    y=hist_slice["units"],
                    name="Historical Daily Units",
                    mode="lines+markers",
                    line=dict(color=theme.status_positive_fg, width=2),
                    marker=dict(size=4),
                    hovertemplate="<b>Date:</b> %{x|%b %d, %Y}<br><b>Units:</b> %{y}<extra></extra>",
                )
            )

        if not forecast_30d.empty:
            fig_sku.add_trace(
                go.Scatter(
                    x=forecast_30d["Date"],
                    y=forecast_30d["predicted_units"],
                    name="Forecasted Demand (30D)",
                    mode="lines+markers",
                    line=dict(color=theme.accent_primary, width=2.5, dash="dash"),
                    marker=dict(size=5, symbol="circle-open"),
                    hovertemplate="<b>Forecast Date:</b> %{x|%b %d, %Y}<br><b>Predicted:</b> %{y} units<extra></extra>",
                )
            )

        fig_sku = style_plotly_figure(
            fig_sku,
            height=340,
            y_title="Units",
            x_title="Date",
        )
        st.plotly_chart(fig_sku, width="stretch", config={"displayModeBar": False})

    with col_meta:
        sku_unit_price = convert_currency(sku_row["unit_price"], to_currency=selected_currency)
        sku_cost_price = convert_currency(sku_row["cost_price"], to_currency=selected_currency)
        fut_30d_units = int(forecast_30d["predicted_units"].sum()) if not forecast_30d.empty else 0
        fut_30d_rev = convert_currency(float(forecast_30d["expected_revenue"].sum()), to_currency=selected_currency) if not forecast_30d.empty else 0.0

        st.markdown(
            f"""
            <div class="info-card">
                <div class="info-label"><span>SKU Profile</span><span style="color: {theme.accent_primary};">{sku_row['sku']}</span></div>
                <div style="font-size: 1.1rem; font-weight: 700; color: {theme.text_primary}; margin: 8px 0 12px 0;">
                    {sku_row['product_name']}
                </div>
                <div style="font-size: 0.82rem; color: {theme.text_secondary}; line-height: 1.6;">
                    • <strong>Category:</strong> {sku_row['category']}<br>
                    • <strong>Unit Price:</strong> {curr_symbol}{sku_unit_price:,.2f}<br>
                    • <strong>Cost Price:</strong> {curr_symbol}{sku_cost_price:,.2f}<br>
                    • <strong>Gross Margin:</strong> {sku_row['margin_pct']:.1f}%<br>
                    • <strong>Daily Velocity:</strong> {sku_row['daily_velocity']} units / day<br>
                    • <strong>On-Hand Stock:</strong> {sku_row['current_stock']} units<br>
                    • <strong>30D Projected Demand:</strong> {fut_30d_units:,} units ({curr_symbol}{fut_30d_rev:,.2f})<br>
                    • <strong>Status:</strong> {sku_row['stock_status']}
                </div>
            </div>
            """,
            unsafe_allow_html=True,
        )

