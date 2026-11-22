"""
RetailIQ – Inventory Replenishment & Purchase Orders.

Academic Project: Retail Sales Forecasting Using Machine Learning and Time Series Models.
Implements automated replenishment recommendations inspired by Stokrio and Inventory Planner:
- Reorder Point triggers
- Supplier Lead-Time Demand
- Safety Stock buffers
- Minimum Order Quantity (MOQ) adjustments
- Automated Purchase Order (PO) export
"""

from __future__ import annotations

import datetime
from pathlib import Path
import sys
import pandas as pd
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
)

st.set_page_config(
    page_title="RetailIQ • Replenishment",
    page_icon="🚚",
    layout="wide",
    initial_sidebar_state="expanded",
)

theme = apply_shared_styles()
selected_currency = render_unified_sidebar(active_page_name="Replenishment")
curr_symbol = format_currency(0, to_currency=selected_currency)[0]


@st.cache_resource(show_spinner=False)
def get_forecaster() -> ProductDemandForecaster:
    return ProductDemandForecaster()


forecaster = get_forecaster()

render_page_header(
    title="Replenishment & Purchase Orders",
    subtitle="Lead-time buffer analytics, reorder point triggers, minimum order quantity rules, and automated PO generation.",
    badge_label="Inventory Planner",
    badge_type="demo",
)

st.markdown(
    """
    <div class="disclosure-box">
        <strong>Replenishment Workflow Notice:</strong>
        Generates automated reorder recommendations by applying deterministic lead-time and safety stock formulas to forward SKU demand projections.
        Designed for retail inventory managers and replenishment planners.
    </div>
    """,
    unsafe_allow_html=True,
)

# Controls Row
ctl1, ctl2, ctl3 = st.columns([4, 4, 4])
with ctl1:
    lead_time_param = st.slider("Default Supplier Lead Time (Days)", min_value=5, max_value=35, value=14, step=1)
with ctl2:
    safety_buffer_param = st.slider("Safety Stock Buffer (Days)", min_value=3, max_value=21, value=7, step=1)
with ctl3:
    status_filter = st.selectbox(
        "Risk Filter",
        options=["All Products", "Action Required Only (🔴 Critical & 🟡 Review)", "Critical Only (🔴 Stockout Imminent)"],
    )

# Compute Plan
forecast_14d = forecaster.forecast_product_demand(horizon_days=14)
plan_df = forecaster.get_replenishment_plan(
    forecast_df=forecast_14d,
    lead_time_days=lead_time_param,
    safety_buffer_days=safety_buffer_param,
)

if plan_df.empty:
    st.info("No replenishment data available.")
else:
    # Filter
    if status_filter == "Critical Only (🔴 Stockout Imminent)":
        filtered_plan = plan_df[plan_df["risk_status"].str.contains("Critical", na=False)]
    elif status_filter == "Action Required Only (🔴 Critical & 🟡 Review)":
        filtered_plan = plan_df[plan_df["risk_status"].str.contains("Critical|Review", na=False)]
    else:
        filtered_plan = plan_df

    # Summary KPIs
    critical_skus = len(plan_df[plan_df["risk_status"].str.contains("Critical", na=False)])
    review_skus = len(plan_df[plan_df["risk_status"].str.contains("Review", na=False)])
    total_reorder_units = int(plan_df["recommended_reorder_qty"].sum())
    total_order_cost_eur = float(plan_df["est_order_cost"].sum())
    total_order_cost = convert_currency(total_order_cost_eur, to_currency=selected_currency)

    rk1, rk2, rk3, rk4 = st.columns(4)
    with rk1:
        st.markdown(
            f"""
            <div class="kpi-card">
                <div class="kpi-label"><span>Orders Due Today</span><span style="color: {theme.status_negative_fg};">[Critical]</span></div>
                <div class="kpi-value" style="color: {theme.status_negative_fg};">{critical_skus} <span style="font-size: 0.95rem; font-weight: 500; color: {theme.text_muted};">SKUs</span></div>
                <div class="kpi-footer"><span>Stock cover < lead time</span></div>
            </div>
            """,
            unsafe_allow_html=True,
        )
    with rk2:
        st.markdown(
            f"""
            <div class="kpi-card">
                <div class="kpi-label"><span>Approaching Reorder</span><span style="color: {theme.status_warning_fg};">[Review]</span></div>
                <div class="kpi-value" style="color: {theme.status_warning_fg};">{review_skus} <span style="font-size: 0.95rem; font-weight: 500; color: {theme.text_muted};">SKUs</span></div>
                <div class="kpi-footer"><span>Within safety buffer</span></div>
            </div>
            """,
            unsafe_allow_html=True,
        )
    with rk3:
        st.markdown(
            f"""
            <div class="kpi-card">
                <div class="kpi-label"><span>Total Reorder Units</span><span style="color: {theme.accent_primary};">[Units]</span></div>
                <div class="kpi-value">{total_reorder_units:,}</div>
                <div class="kpi-footer"><span>MOQ adjusted quantity</span></div>
            </div>
            """,
            unsafe_allow_html=True,
        )
    with rk4:
        st.markdown(
            f"""
            <div class="kpi-card">
                <div class="kpi-label"><span>Estimated PO Value</span><span style="color: {theme.status_positive_fg};">[Cost]</span></div>
                <div class="kpi-value">{curr_symbol}{total_order_cost:,.0f}</div>
                <div class="kpi-footer"><span>Orig: €{total_order_cost_eur:,.0f}</span></div>
            </div>
            """,
            unsafe_allow_html=True,
        )

    st.markdown("<div style='height: 18px;'></div>", unsafe_allow_html=True)

    # Replenishment Table
    st.markdown(
        f"""
        <div class="section-title">
            <span>Replenishment Schedule & Order Triggers ({len(filtered_plan)} SKUs)</span>
        </div>
        <div class="section-desc">Inventory cover days, safety buffer requirements, recommended purchase order units, and suggested order dates.</div>
        """,
        unsafe_allow_html=True,
    )

    display_plan = filtered_plan.copy()
    display_plan["Converted Cost"] = display_plan["est_order_cost"].apply(
        lambda v: convert_currency(v, to_currency=selected_currency)
    )
    display_plan["Converted Unit Cost"] = display_plan["cost_price"].apply(
        lambda v: convert_currency(v, to_currency=selected_currency)
    )

    st.dataframe(
        display_plan[[
            "sku", "product_name", "category", "current_stock", "daily_velocity",
            "stock_cover_days", "reorder_point", "recommended_reorder_qty", "moq",
            "reorder_date", "Converted Cost", "risk_status"
        ]],
        column_config={
            "sku": st.column_config.TextColumn("SKU", width="small"),
            "product_name": st.column_config.TextColumn("Product Name", width="medium"),
            "category": st.column_config.TextColumn("Category", width="small"),
            "current_stock": st.column_config.NumberColumn("Current Stock", format="%d units", width="small"),
            "daily_velocity": st.column_config.NumberColumn("Velocity", format="%.1f /d", width="small"),
            "stock_cover_days": st.column_config.NumberColumn("Cover Days", format="%.1f days", width="small"),
            "reorder_point": st.column_config.NumberColumn("Reorder Pt", format="%d units", width="small"),
            "recommended_reorder_qty": st.column_config.NumberColumn("Reorder Qty", format="%d units", width="small"),
            "moq": st.column_config.NumberColumn("MOQ", format="%d", width="small"),
            "reorder_date": st.column_config.TextColumn("Reorder By", width="small"),
            "Converted Cost": st.column_config.NumberColumn(f"Est Cost ({selected_currency})", format=f"{curr_symbol}%.2f"),
            "risk_status": st.column_config.TextColumn("Risk Level", width="medium"),
        },
        hide_index=True,
        width="stretch",
    )

    st.markdown("<div style='height: 12px;'></div>", unsafe_allow_html=True)

    # Export Purchase Order CSV
    po_export_df = filtered_plan[filtered_plan["recommended_reorder_qty"] > 0].copy()
    if not po_export_df.empty:
        today_str = datetime.date.today().strftime("%Y%m%d")
        po_export_df["PO_Number"] = [f"PO-{today_str}-{i+1:03d}" for i in range(len(po_export_df))]
        po_export_df["Converted Unit Cost"] = po_export_df["cost_price"].apply(lambda v: convert_currency(v, to_currency=selected_currency))
        po_export_df["Converted Total Cost"] = po_export_df["est_order_cost"].apply(lambda v: convert_currency(v, to_currency=selected_currency))

        po_clean = po_export_df[[
            "PO_Number", "sku", "product_name", "category",
            "recommended_reorder_qty", "moq", "lead_time_days",
            "Converted Unit Cost", "Converted Total Cost", "reorder_date"
        ]].rename(columns={
            "recommended_reorder_qty": "Order_Quantity",
            "Converted Unit Cost": f"Unit_Cost_{selected_currency}",
            "Converted Total Cost": f"Total_Cost_{selected_currency}",
            "reorder_date": "Required_Order_Date",
        })

        po_csv = po_clean.to_csv(index=False).encode("utf-8")
        st.download_button(
            label="📄 Export Official Purchase Order (CSV)",
            data=po_csv,
            file_name=f"retailiq_purchase_order_{today_str}.csv",
            mime="text/csv",
        )

    # Replenishment Logic Formula Breakdown
    with st.expander("📐 Replenishment Formulas & Decision Rules"):
        st.markdown(
            f"""
            <div style="font-size: 0.84rem; color: {theme.text_secondary}; line-height: 1.7;">
                <strong>1. Lead Time Demand (LTD):</strong><br>
                <code>LTD = Daily Run Rate × Supplier Lead Time (Days)</code><br>
                Represents expected units consumed while waiting for incoming supplier shipments.<br><br>

                <strong>2. Safety Stock (SS):</strong><br>
                <code>Safety Stock = Daily Run Rate × Safety Buffer Days</code><br>
                Cushion against unforeseen supplier delivery delays or unexpected demand spikes.<br><br>

                <strong>3. Reorder Point (ROP):</strong><br>
                <code>Reorder Point = Lead Time Demand + Safety Stock</code><br>
                When on-hand inventory drops to or below this threshold, a replenishment order is triggered immediately.<br><br>

                <strong>4. Recommended Reorder Quantity:</strong><br>
                <code>Reorder Qty = max(Supplier MOQ, (Reorder Point - Current Stock) + (Daily Run Rate × 14))</code><br>
                Ensures vendor minimum order quantities (MOQ) are respected and covers a standard 14-day cycle.
            </div>
            """,
            unsafe_allow_html=True,
        )

