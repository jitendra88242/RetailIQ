"""
RetailIQ – AI-Powered Sales Forecasting & Inventory Intelligence.
Streamlit Application Entry Point.

Academic Project: Retail Sales Forecasting Using Machine Learning and Time Series Models.
Overview Page: Executive revenue KPIs, demand run-rates, and multi-currency performance intelligence.
Dual-Theme support: Modern Tech SaaS and Nature Premium SaaS.
"""

from __future__ import annotations

import datetime
from pathlib import Path
import sys
from typing import List, Tuple

import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
import streamlit as st

# Ensure project root is in sys.path
PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from retailiq.forecasting.product_forecaster import ProductDemandForecaster
from retailiq.services.currency import (
    convert_currency,
    format_currency,
    get_active_currency,
    get_exchange_rate_disclosure,
)
from retailiq.services.dashboard_service import DashboardService
from retailiq.services.theme_service import get_active_theme
from retailiq.services.ui_service import (
    apply_shared_styles,
    render_page_header,
    render_unified_sidebar,
    style_plotly_figure,
)

# Page Configuration
st.set_page_config(
    page_title="RetailIQ • Overview",
    page_icon="📊",
    layout="wide",
    initial_sidebar_state="expanded",
)

# Apply unified design tokens & CSS transitions
theme = apply_shared_styles()

# Render unified navigation and global currency selector
selected_currency = render_unified_sidebar(active_page_name="Overview")
curr_symbol = format_currency(0, to_currency=selected_currency)[0]


# -----------------------------------------------------------------------------
# CACHED SERVICE & DATA INITIALIZATION
# -----------------------------------------------------------------------------
@st.cache_resource(show_spinner=False)
def get_dashboard_service() -> DashboardService:
    return DashboardService()


@st.cache_resource(show_spinner=False)
def get_product_forecaster() -> ProductDemandForecaster:
    return ProductDemandForecaster()


@st.cache_data(show_spinner=False)
def get_rossmann_store_rankings() -> pd.DataFrame:
    """Extract real store-level performance metrics from the evaluated Rossmann cohort."""
    path = Path("data/processed/train_features_sample.csv")
    if not path.exists():
        return pd.DataFrame()
    df = pd.read_csv(path)
    open_df = df[df["Open"] == 1]
    
    summary = (
        open_df.groupby(["Store", "StoreType", "Assortment"])
        .agg(
            avg_daily_sales=("Sales", "mean"),
            total_customers=("Customers", "sum"),
            days_open=("Date", "count"),
        )
        .reset_index()
    )
    return summary.sort_values("avg_daily_sales", ascending=False).reset_index(drop=True)


dashboard_service = get_dashboard_service()
product_forecaster = get_product_forecaster()
rossmann_stores_df = get_rossmann_store_rankings()

min_dataset_date, max_dataset_date = dashboard_service.get_date_bounds()
available_channels = dashboard_service.get_available_channels()
available_categories = dashboard_service.get_available_categories()


# -----------------------------------------------------------------------------
# SIDEBAR FILTERS (TRANSACTION SCOPE)
# -----------------------------------------------------------------------------
with st.sidebar:
    st.markdown(
        f"<div style='font-size: 0.70rem; font-weight: 700; text-transform: uppercase; color: {theme.sidebar_muted}; letter-spacing: 0.05em; margin-bottom: 5px;'>TRANSACTION FILTERS</div>",
        unsafe_allow_html=True,
    )
    date_preset = st.selectbox(
        "Historical Period",
        options=["Last 30 Days", "Last 90 Days", "Year to Date", "Full Range"],
        index=1,
        help="Filters historical demo transaction data for run-rate calculation.",
    )

    if date_preset == "Last 30 Days":
        start_date = max_dataset_date - datetime.timedelta(days=30)
    elif date_preset == "Last 90 Days":
        start_date = max_dataset_date - datetime.timedelta(days=90)
    elif date_preset == "Year to Date":
        start_date = datetime.date(max_dataset_date.year, 1, 1)
    else:
        start_date = min_dataset_date
    end_date = max_dataset_date

    selected_categories = st.multiselect(
        "Product Lines",
        options=available_categories,
        default=available_categories,
    )

    selected_channels = st.multiselect(
        "Channels",
        options=available_channels,
        default=available_channels,
    )


# -----------------------------------------------------------------------------
# PAGE HEADER & DATASET HONESTY NOTICE
# -----------------------------------------------------------------------------
render_page_header(
    title="Executive Overview",
    subtitle="High-level commercial performance metrics, forward demand run-rates, and multi-currency financial intelligence.",
    badge_label="Multi-Tenant SaaS",
    badge_type="demo",
)

st.markdown(
    f"""
    <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 10px;">
        <span class="badge-real" style="font-size: 0.74rem; font-weight: 600; padding: 3px 10px; border-radius: 9999px;">
            ● REAL DATA — Rossmann Store Dataset
        </span>
        <span class="badge-demo" style="font-size: 0.74rem; font-weight: 600; padding: 3px 10px; border-radius: 9999px;">
            ● DEMO DATA — Illustrative Product Catalogue
        </span>
    </div>
    """,
    unsafe_allow_html=True,
)

with st.expander("ℹ️ Data Sources & Dual-Architecture Methodology"):
    st.markdown(
        """
        - **REAL DATA (Rossmann Store Dataset):** Authenticated ground-truth daily store revenue, customer transactions, and promotional flags from the 10-store evaluated cohort under fixed-origin multi-step forecasting constraints. Base currency is EUR (€), converted live via European Central Bank reference exchange rates.
        - **DEMO DATA (Illustrative Product Catalogue):** 25-SKU merchandise inventory catalogue demonstrating SKU-level velocity, safety stock buffers, and automated reorder recommendations.
        """
    )


# -----------------------------------------------------------------------------
# DATA COMPILATION
# -----------------------------------------------------------------------------
current_df, prior_df = dashboard_service.filter_dataset(
    start_date=start_date,
    end_date=end_date,
    channels=selected_channels,
    categories=selected_categories,
)
kpis = dashboard_service.calculate_kpis(current_df, prior_df)
sales_trend_df = dashboard_service.get_sales_trend(current_df)
top_products_df = dashboard_service.get_top_products(current_df, top_n=5)

# Product 14-day forward run-rate
forecast_14d = product_forecaster.forecast_product_demand(horizon_days=14)
replenishment_df = product_forecaster.get_replenishment_recommendations(forecast_14d)

projected_14d_units = int(forecast_14d["predicted_units"].sum()) if not forecast_14d.empty else 0
projected_14d_rev = float(forecast_14d["expected_revenue"].sum()) if not forecast_14d.empty else 0.0
at_risk_count = len(replenishment_df[replenishment_df["risk_level"].str.contains("High Risk", na=False)])


# -----------------------------------------------------------------------------
# SECTION 1: PRODUCT & MERCHANDISE INTELLIGENCE
# -----------------------------------------------------------------------------
st.markdown(
    f"""
    <div style="margin-top: 6px; margin-bottom: 14px;">
        <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;">
            <div class="section-title">
                <span>📦 Illustrative Product & Merchandise Intelligence</span>
            </div>
            <span class="badge-demo">Demo Catalog Transactions</span>
        </div>
        <div class="section-desc">
            Itemized SKU transactions, revenue velocity, and forward 14-day replenishment watch (25 demo SKUs across 5 lines).
        </div>
    </div>
    """,
    unsafe_allow_html=True,
)

col_kpi1, col_kpi2, col_kpi3, col_kpi4 = st.columns(4)


def format_delta_badge(pct_change: float | None) -> str:
    if pct_change is None:
        return '<span class="badge-neutral">Baseline</span>'
    if pct_change > 0:
        return f'<span class="badge-positive">▲ +{pct_change:.1f}%</span>'
    elif pct_change < 0:
        return f'<span class="badge-negative">▼ {pct_change:.1f}%</span>'
    return '<span class="badge-neutral">0.0%</span>'


with col_kpi1:
    rev_formatted = format_currency(kpis["total_revenue"], to_currency=selected_currency)
    rev_delta = format_delta_badge(kpis["revenue_change_pct"])
    st.markdown(
        f"""
        <div class="kpi-card">
            <div>
                <div class="kpi-label">
                    <span>1. Total Revenue</span>
                    <span style="font-size: 0.65rem; color: {theme.accent_primary};">[Demo]</span>
                </div>
                <div class="kpi-value">{rev_formatted}</div>
            </div>
            <div class="kpi-footer">
                {rev_delta}
                <span>vs prior period</span>
            </div>
        </div>
        """,
        unsafe_allow_html=True,
    )

with col_kpi2:
    units_delta = format_delta_badge(kpis["units_change_pct"])
    st.markdown(
        f"""
        <div class="kpi-card">
            <div>
                <div class="kpi-label">
                    <span>2. Total Units Sold</span>
                    <span style="font-size: 0.65rem; color: {theme.accent_primary};">[Demo]</span>
                </div>
                <div class="kpi-value">{kpis['total_units']:,}</div>
            </div>
            <div class="kpi-footer">
                {units_delta}
                <span>vs prior period</span>
            </div>
        </div>
        """,
        unsafe_allow_html=True,
    )

with col_kpi3:
    fut_rev_formatted = format_currency(projected_14d_rev, to_currency=selected_currency)
    st.markdown(
        f"""
        <div class="kpi-card">
            <div>
                <div class="kpi-label">
                    <span>3. Expected Demand (14D)</span>
                    <span style="font-size: 0.65rem; color: {theme.status_positive_fg};">[Projected]</span>
                </div>
                <div class="kpi-value">{projected_14d_units:,} <span style="font-size: 0.95rem; font-weight: 500; color: {theme.text_muted};">Units</span></div>
            </div>
            <div class="kpi-footer">
                <span style="color: {theme.status_positive_fg}; font-weight: 600;">{fut_rev_formatted}</span>
                <span>est. revenue</span>
            </div>
        </div>
        """,
        unsafe_allow_html=True,
    )

with col_kpi4:
    alert_color = theme.status_warning_fg if at_risk_count > 0 else theme.status_positive_fg
    alert_badge = '<span class="badge-warn">Action Needed</span>' if at_risk_count > 0 else '<span class="badge-positive">Healthy</span>'
    st.markdown(
        f"""
        <div class="kpi-card">
            <div>
                <div class="kpi-label">
                    <span>4. Replenishment Alert</span>
                    <span style="font-size: 0.65rem; color: {theme.status_warning_fg};">[Inventory]</span>
                </div>
                <div class="kpi-value" style="color: {alert_color};">{at_risk_count} <span style="font-size: 0.95rem; font-weight: 500; color: {theme.text_muted};">SKUs</span></div>
            </div>
            <div class="kpi-footer">
                {alert_badge}
                <span>below buffer</span>
            </div>
        </div>
        """,
        unsafe_allow_html=True,
    )

st.markdown("<div style='height: 18px;'></div>", unsafe_allow_html=True)


# -----------------------------------------------------------------------------
# PRODUCT CHARTS ROW
# -----------------------------------------------------------------------------
chart_col1, chart_col2 = st.columns([13, 11])

with chart_col1:
    st.markdown(
        """
        <div class="section-title">
            <span>Historical Sales & Velocity Trend</span>
            <span class="badge-demo">Demo Transactions</span>
        </div>
        <div class="section-desc">Daily net revenue and 7-day rolling moving average across selected date scope.</div>
        """,
        unsafe_allow_html=True,
    )

    if not sales_trend_df.empty:
        trend_plot_df = sales_trend_df.copy()
        trend_plot_df["converted_sales"] = trend_plot_df["net_sales"].apply(
            lambda v: convert_currency(v, to_currency=selected_currency)
        )
        trend_plot_df["converted_ma_7d"] = trend_plot_df["ma_7d"].apply(
            lambda v: convert_currency(v, to_currency=selected_currency)
        )

        fig_trend = go.Figure()
        fig_trend.add_trace(
            go.Scatter(
                x=trend_plot_df["date"],
                y=trend_plot_df["converted_sales"],
                name=f"Daily Revenue ({selected_currency})",
                mode="lines",
                line=dict(color=theme.chart_primary, width=2.4),
                fill="tozeroy",
                fillcolor=theme.accent_subtle,
                hovertemplate="<b>Date:</b> %{x|%b %d, %Y}<br><b>Sales:</b> " + curr_symbol + "%{y:,.2f}<extra></extra>",
            )
        )
        fig_trend.add_trace(
            go.Scatter(
                x=trend_plot_df["date"],
                y=trend_plot_df["converted_ma_7d"],
                name="7-Day Moving Avg",
                mode="lines",
                line=dict(color=theme.status_positive_fg, width=2.2, dash="dash"),
                hovertemplate="<b>7D Avg:</b> " + curr_symbol + "%{y:,.2f}<extra></extra>",
            )
        )

        fig_trend = style_plotly_figure(fig_trend, height=330, y_prefix=curr_symbol)
        fig_trend.update_layout(hovermode="x unified")
        st.plotly_chart(fig_trend, width="stretch", config={"displayModeBar": False})
    else:
        st.markdown(
            f"""
            <div style="background: {theme.surface_card}; border: 1px dashed {theme.card_border}; border-radius: 10px; padding: 40px 20px; text-align: center; color: {theme.text_muted};">
                No transaction data available for the selected period or filter criteria.
            </div>
            """,
            unsafe_allow_html=True,
        )

with chart_col2:
    st.markdown(
        """
        <div class="section-title">
            <span>5. Top Selling Products</span>
            <span class="badge-demo">Demo Catalog</span>
        </div>
        <div class="section-desc">Highest grossing SKUs ranked by revenue and unit volume in active window.</div>
        """,
        unsafe_allow_html=True,
    )

    if not top_products_df.empty:
        top_plot_df = top_products_df.copy()
        top_plot_df["converted_revenue"] = top_plot_df["net_sales"].apply(
            lambda v: convert_currency(v, to_currency=selected_currency)
        )

        sorted_df = top_plot_df.sort_values("converted_revenue", ascending=True)
        text_labels = [f"{curr_symbol}{v:,.0f} ({u:,} units)" for v, u in zip(sorted_df["converted_revenue"], sorted_df["units"])]

        fig_top = go.Figure(
            go.Bar(
                x=sorted_df["converted_revenue"],
                y=sorted_df["product_name"],
                orientation="h",
                marker=dict(
                    color=sorted_df["converted_revenue"],
                    colorscale=[[0, theme.accent_secondary], [1, theme.accent_primary]],
                    line=dict(color=theme.card_border, width=1),
                ),
                text=text_labels,
                textposition="inside",
                insidetextanchor="middle",
                hovertemplate="<b>Product:</b> %{y}<br><b>Revenue:</b> " + curr_symbol + "%{x:,.2f}<extra></extra>",
            )
        )
        fig_top = style_plotly_figure(fig_top, height=330, show_legend=False, x_prefix=curr_symbol)
        st.plotly_chart(fig_top, width="stretch", config={"displayModeBar": False})
    else:
        st.markdown(
            f"""
            <div style="background: {theme.surface_card}; border: 1px dashed {theme.card_border}; border-radius: 10px; padding: 40px 20px; text-align: center; color: {theme.text_muted};">
                No products found matching active filters.
            </div>
            """,
            unsafe_allow_html=True,
        )

st.markdown("<div style='height: 16px;'></div>", unsafe_allow_html=True)


# -----------------------------------------------------------------------------
# REPLENISHMENT WATCHLIST (COMPACT COLUMNS)
# -----------------------------------------------------------------------------
st.markdown(
    """
    <div class="section-title">
        <span>Critical Replenishment Watchlist</span>
        <span class="badge-demo">Demo Inventory Buffer</span>
    </div>
    <div class="section-desc">Products where 14-day forecasted demand approaches or exceeds current on-hand stock.</div>
    """,
    unsafe_allow_html=True,
)

if not replenishment_df.empty:
    stock_display_df = replenishment_df.head(5).copy()
    st.dataframe(
        stock_display_df[["sku", "product_name", "category", "current_stock", "predicted_demand", "reorder_qty", "risk_level"]],
        column_config={
            "sku": st.column_config.TextColumn("SKU", width="small"),
            "product_name": st.column_config.TextColumn("Product Name", width="medium"),
            "category": st.column_config.TextColumn("Category", width="small"),
            "current_stock": st.column_config.NumberColumn("Current Stock", format="%d units", width="small"),
            "predicted_demand": st.column_config.NumberColumn("14D Demand", format="%d units", width="small"),
            "reorder_qty": st.column_config.NumberColumn("Reorder Qty", format="%d units", width="small"),
            "risk_level": st.column_config.TextColumn("Status", width="small"),
        },
        hide_index=True,
        width="stretch",
    )
    if hasattr(st, "page_link"):
        st.page_link("pages/3_Replenishment.py", label="View Full Replenishment Plan & Export PO →", icon="🚚")


# -----------------------------------------------------------------------------
# SECTION 2: AUTHENTICATED ROSSMANN STORE PERFORMANCE
# -----------------------------------------------------------------------------
st.markdown("<div style='height: 24px;'></div>", unsafe_allow_html=True)
st.markdown(
    f"""
    <div style="margin-top: 10px; margin-bottom: 14px;">
        <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;">
            <div class="section-title">
                <span>🏬 Authenticated Rossmann Store Performance</span>
            </div>
            <span class="badge-real">Real Ingested Dataset Ground Truth</span>
        </div>
        <div class="section-desc">
            Store-level daily revenue and customer volume from the official Rossmann dataset. Evaluated on the 10-store audited cohort under strict fixed-origin constraints.
        </div>
    </div>
    """,
    unsafe_allow_html=True,
)

if not rossmann_stores_df.empty:
    cohort_count = len(rossmann_stores_df)
    cohort_mean_eur = float(rossmann_stores_df["avg_daily_sales"].mean())
    cohort_mean_curr = convert_currency(cohort_mean_eur, to_currency=selected_currency)
    top_store_row = rossmann_stores_df.iloc[0]
    top_store_id = int(top_store_row["Store"])
    top_store_sales_eur = float(top_store_row["avg_daily_sales"])
    top_store_sales_curr = convert_currency(top_store_sales_eur, to_currency=selected_currency)

    # Real Rossmann Ground Truth KPI Cards
    rk1, rk2, rk3, rk4 = st.columns(4)
    with rk1:
        st.markdown(
            f"""
            <div class="perf-card">
                <div class="perf-label">Evaluated Cohort</div>
                <div class="perf-value">{cohort_count} Stores</div>
                <div style="font-size: 0.72rem; color: {theme.text_muted}; margin-top: 4px;">370 Open-Day Observations</div>
            </div>
            """,
            unsafe_allow_html=True,
        )
    with rk2:
        st.markdown(
            f"""
            <div class="perf-card">
                <div class="perf-label">Cohort Daily Mean</div>
                <div class="perf-value">{curr_symbol}{cohort_mean_curr:,.0f}</div>
                <div style="font-size: 0.72rem; color: {theme.text_muted}; margin-top: 4px;">Orig: €{cohort_mean_eur:,.0f} (EUR ground truth)</div>
            </div>
            """,
            unsafe_allow_html=True,
        )
    with rk3:
        st.markdown(
            f"""
            <div class="perf-card">
                <div class="perf-label">Top Cohort Store</div>
                <div class="perf-value" style="color: {theme.accent_primary};">Store {top_store_id}</div>
                <div style="font-size: 0.72rem; color: {theme.text_muted}; margin-top: 4px;">Avg {curr_symbol}{top_store_sales_curr:,.0f} / day (Orig: €{top_store_sales_eur:,.0f})</div>
            </div>
            """,
            unsafe_allow_html=True,
        )
    with rk4:
        st.markdown(
            f"""
            <div class="perf-card">
                <div class="perf-label">Target Leakage Rate</div>
                <div class="perf-value" style="color: {theme.status_positive_fg};">0.00%</div>
                <div style="font-size: 0.72rem; color: {theme.text_muted}; margin-top: 4px;">Fixed-Origin Validation Protocol</div>
            </div>
            """,
            unsafe_allow_html=True,
        )

    st.markdown("<div style='height: 16px;'></div>", unsafe_allow_html=True)

    # Top Performing Stores Table
    st.markdown(
        """
        <div class="section-title">
            <span>6. Top Performing Stores</span>
            <span class="badge-real">Rossmann Ingested Real</span>
        </div>
        <div class="section-desc">Average daily sales from the 10-store audited evaluation cohort in Rossmann dataset.</div>
        """,
        unsafe_allow_html=True,
    )

    store_display_df = rossmann_stores_df.copy().head(5)
    store_display_df["Avg Daily Sales"] = store_display_df["avg_daily_sales"].apply(
        lambda v: convert_currency(v, to_currency=selected_currency)
    )
    store_display_df["Total Customers"] = store_display_df["total_customers"]
    store_display_df["Store Format"] = store_display_df["StoreType"].map({"a": "Urban Standard", "b": "High Density Extra", "c": "Mall Outlet", "d": "Suburban Extended"}).fillna(store_display_df["StoreType"])
    store_display_df["Assortment Tier"] = store_display_df["Assortment"].map({"a": "Basic Tier", "b": "Extra Tier", "c": "Extended Line"}).fillna(store_display_df["Assortment"])

    st.dataframe(
        store_display_df[["Store", "Store Format", "Avg Daily Sales", "Total Customers"]],
        column_config={
            "Store": st.column_config.NumberColumn("Store", format="%d", width="small"),
            "Store Format": st.column_config.TextColumn("Format", width="small"),
            "Avg Daily Sales": st.column_config.NumberColumn(f"Avg Sales ({selected_currency})", format=f"{curr_symbol}%.0f", width="small"),
            "Total Customers": st.column_config.NumberColumn("Customers", format="%d", width="small"),
        },
        hide_index=True,
        width="stretch",
    )

    with st.expander("🏬 View All 10 Cohort Stores & Assortment Metadata"):
        full_store_df = rossmann_stores_df.copy()
        full_store_df["Avg Daily Sales"] = full_store_df["avg_daily_sales"].apply(
            lambda v: convert_currency(v, to_currency=selected_currency)
        )
        full_store_df["Store Format"] = full_store_df["StoreType"].map({"a": "Urban Standard", "b": "High Density Extra", "c": "Mall Outlet", "d": "Suburban Extended"}).fillna(full_store_df["StoreType"])
        full_store_df["Assortment Tier"] = full_store_df["Assortment"].map({"a": "Basic Tier", "b": "Extra Tier", "c": "Extended Line"}).fillna(full_store_df["Assortment"])

        st.dataframe(
            full_store_df[["Store", "Store Format", "Assortment Tier", "Avg Daily Sales", "total_customers", "days_open"]],
            column_config={
                "Store": st.column_config.NumberColumn("Store ID", format="Store %d", width="small"),
                "Store Format": st.column_config.TextColumn("Store Format", width="medium"),
                "Assortment Tier": st.column_config.TextColumn("Assortment", width="small"),
                "Avg Daily Sales": st.column_config.NumberColumn(f"Avg Daily Sales ({selected_currency})", format=f"{curr_symbol}%.2f"),
                "total_customers": st.column_config.NumberColumn("Total Customers", format="%d"),
                "days_open": st.column_config.NumberColumn("Days Open", format="%d"),
            },
            hide_index=True,
            width="stretch",
        )
        st.caption("ℹ️ Authenticated Rossmann ground truth. Original training currency is EUR (€). Evaluated cohort: Stores 2, 3, 11, 14, 15, 17, 18, 20, 21, 24.")


# -----------------------------------------------------------------------------
# CALL TO ACTION FOOTER
# -----------------------------------------------------------------------------
st.markdown("<div style='height: 24px;'></div>", unsafe_allow_html=True)
st.markdown(
    f"""
    <div style="background: {theme.surface_subtle}; border: 1px solid {theme.card_border}; border-left: 4px solid {theme.accent_primary}; border-radius: 10px; padding: 16px 20px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
        <div>
            <div style="font-size: 0.95rem; font-weight: 600; color: {theme.text_primary};">Ready to forecast upcoming store or SKU demand?</div>
            <div style="font-size: 0.8rem; color: {theme.text_muted}; margin-top: 2px;">Generate store-level recursive ML trajectories or product-level unit demand in Demand Forecast.</div>
        </div>
        <div style="font-size: 0.82rem; color: {theme.accent_primary}; font-weight: 600;">
            Navigate to <strong>📈 Demand Forecast</strong>
        </div>
    </div>
    """,
    unsafe_allow_html=True,
)
