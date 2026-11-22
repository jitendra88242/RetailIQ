"""
RetailIQ Dashboard Analytics Service.

Encapsulates data manipulation, metric computations, and aggregation logic
for dashboard presentation. Keeps business and calculation logic completely
separate from UI rendering.
"""

from __future__ import annotations

import datetime
from typing import Any, Dict, List, Tuple
import pandas as pd
from retailiq.data.demo_data import generate_synthetic_transactions


class DashboardService:
    """Service layer providing aggregated business metrics for the RetailIQ dashboard."""

    def __init__(self, raw_data: pd.DataFrame | None = None) -> None:
        if raw_data is None:
            self._df = generate_synthetic_transactions()
        else:
            self._df = raw_data

    @property
    def data(self) -> pd.DataFrame:
        return self._df

    def get_date_bounds(self) -> Tuple[datetime.date, datetime.date]:
        """Return minimum and maximum available dates in the dataset."""
        min_date = self._df["date"].min()
        max_date = self._df["date"].max()
        return min_date, max_date

    def get_available_channels(self) -> List[str]:
        return sorted(self._df["channel"].unique().tolist())

    def get_available_categories(self) -> List[str]:
        return sorted(self._df["category"].unique().tolist())

    def filter_dataset(
        self,
        start_date: datetime.date,
        end_date: datetime.date,
        channels: List[str] | None = None,
        categories: List[str] | None = None,
    ) -> Tuple[pd.DataFrame, pd.DataFrame]:
        """
        Filter transactions for the active window [start_date, end_date] and
        compute an equivalent previous period window for comparison deltas.
        """
        mask = (self._df["date"] >= start_date) & (self._df["date"] <= end_date)
        if channels:
            mask &= self._df["channel"].isin(channels)
        if categories:
            mask &= self._df["category"].isin(categories)

        current_df = self._df[mask].copy()

        # Prior period calculation
        duration_days = (end_date - start_date).days + 1
        prior_end_date = start_date - datetime.timedelta(days=1)
        prior_start_date = prior_end_date - datetime.timedelta(days=duration_days - 1)

        prior_mask = (self._df["date"] >= prior_start_date) & (self._df["date"] <= prior_end_date)
        if channels:
            prior_mask &= self._df["channel"].isin(channels)
        if categories:
            prior_mask &= self._df["category"].isin(categories)

        prior_df = self._df[prior_mask].copy()

        return current_df, prior_df

    @staticmethod
    def calculate_kpis(current_df: pd.DataFrame, prior_df: pd.DataFrame) -> Dict[str, Any]:
        """Compute core executive KPIs with period-over-period percentage changes."""
        # Current Period Metrics
        curr_revenue = float(current_df["net_sales"].sum()) if not current_df.empty else 0.0
        curr_orders = int(current_df["order_id"].nunique()) if not current_df.empty else 0
        curr_units = int(current_df["quantity"].sum()) if not current_df.empty else 0
        curr_profit = float(current_df["profit"].sum()) if not current_df.empty else 0.0
        curr_aov = (curr_revenue / curr_orders) if curr_orders > 0 else 0.0
        curr_margin_pct = (curr_profit / curr_revenue * 100.0) if curr_revenue > 0 else 0.0

        # Prior Period Metrics
        prior_revenue = float(prior_df["net_sales"].sum()) if not prior_df.empty else 0.0
        prior_orders = int(prior_df["order_id"].nunique()) if not prior_df.empty else 0
        prior_units = int(prior_df["quantity"].sum()) if not prior_df.empty else 0
        prior_profit = float(prior_df["profit"].sum()) if not prior_df.empty else 0.0
        prior_aov = (prior_revenue / prior_orders) if prior_orders > 0 else 0.0
        prior_margin_pct = (prior_profit / prior_revenue * 100.0) if prior_revenue > 0 else 0.0

        def calc_pct_change(curr: float, prior: float) -> float | None:
            if prior == 0:
                return None
            return round(((curr - prior) / prior) * 100.0, 1)

        return {
            "total_revenue": curr_revenue,
            "revenue_change_pct": calc_pct_change(curr_revenue, prior_revenue),
            "total_orders": curr_orders,
            "orders_change_pct": calc_pct_change(curr_orders, prior_orders),
            "average_order_value": curr_aov,
            "aov_change_pct": calc_pct_change(curr_aov, prior_aov),
            "gross_margin_pct": curr_margin_pct,
            "margin_change_pts": round(curr_margin_pct - prior_margin_pct, 1) if prior_revenue > 0 else None,
            "total_units": curr_units,
            "units_change_pct": calc_pct_change(curr_units, prior_units),
            "total_profit": curr_profit,
        }

    @staticmethod
    def get_sales_trend(current_df: pd.DataFrame) -> pd.DataFrame:
        """
        Aggregate daily sales trends with rolling 7-day moving average.
        """
        if current_df.empty:
            return pd.DataFrame(columns=["date", "net_sales", "orders", "units", "ma_7d"])

        daily = (
            current_df.groupby("date")
            .agg(
                net_sales=("net_sales", "sum"),
                orders=("order_id", "nunique"),
                units=("quantity", "sum"),
                profit=("profit", "sum"),
            )
            .reset_index()
            .sort_values("date")
        )

        daily["date_str"] = daily["date"].astype(str)
        daily["ma_7d"] = daily["net_sales"].rolling(window=7, min_periods=1).mean().round(2)
        return daily

    @staticmethod
    def get_category_performance(current_df: pd.DataFrame) -> pd.DataFrame:
        """Aggregate sales performance and profit margin by merchandise category."""
        if current_df.empty:
            return pd.DataFrame(columns=["category", "net_sales", "units", "profit", "margin_pct", "share_pct"])

        cat_summary = (
            current_df.groupby("category")
            .agg(
                net_sales=("net_sales", "sum"),
                units=("quantity", "sum"),
                profit=("profit", "sum"),
            )
            .reset_index()
            .sort_values("net_sales", ascending=False)
        )

        total_sales = cat_summary["net_sales"].sum()
        cat_summary["share_pct"] = (
            (cat_summary["net_sales"] / total_sales * 100.0).round(1) if total_sales > 0 else 0.0
        )
        cat_summary["margin_pct"] = (
            (cat_summary["profit"] / cat_summary["net_sales"] * 100.0).round(1)
            if total_sales > 0
            else 0.0
        )
        return cat_summary

    @staticmethod
    def get_top_products(current_df: pd.DataFrame, top_n: int = 5) -> pd.DataFrame:
        """Rank products by net sales volume and revenue generation."""
        if current_df.empty:
            return pd.DataFrame(
                columns=["sku", "product_name", "category", "units", "net_sales", "profit", "margin_pct"]
            )

        prod_summary = (
            current_df.groupby(["sku", "product_name", "category"])
            .agg(
                units=("quantity", "sum"),
                net_sales=("net_sales", "sum"),
                profit=("profit", "sum"),
            )
            .reset_index()
            .sort_values("net_sales", ascending=False)
            .head(top_n)
        )

        prod_summary["margin_pct"] = (
            prod_summary["profit"] / prod_summary["net_sales"] * 100.0
        ).round(1)
        return prod_summary

    @staticmethod
    def get_recent_transactions(current_df: pd.DataFrame, limit: int = 10) -> pd.DataFrame:
        """Extract latest retail order lines for the real-time activity ledger."""
        if current_df.empty:
            return pd.DataFrame(
                columns=["order_id", "timestamp", "channel", "category", "product_name", "quantity", "net_sales", "status"]
            )

        recent = (
            current_df.sort_values("timestamp", ascending=False)
            .head(limit)[
                [
                    "order_id",
                    "timestamp",
                    "channel",
                    "customer_segment",
                    "product_name",
                    "quantity",
                    "net_sales",
                    "status",
                ]
            ]
            .copy()
        )
        recent["formatted_time"] = recent["timestamp"].dt.strftime("%b %d, %H:%M")
        return recent

