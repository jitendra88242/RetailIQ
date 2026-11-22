"""
RetailIQ Product-Level Demand Forecaster.

Implements SKU-level unit demand and revenue projections for inventory planning.
Designed for genuine transactional SKU data; when used with synthetic data,
results are explicitly disclosed as illustrative demo predictions.

Never conflates product-level heuristics with Rossmann store-level ML benchmarks.
"""

from __future__ import annotations

import datetime
from typing import Any, Dict, List, Optional, Tuple
import numpy as np
import pandas as pd
from retailiq.data.demo_data import CATALOG, generate_synthetic_transactions


class ProductDemandForecaster:
    """
    Forecasting engine for SKU-level demand (units sold and expected revenue).
    """

    def __init__(self, transactions_df: Optional[pd.DataFrame] = None) -> None:
        if transactions_df is None:
            self.df = generate_synthetic_transactions()
            self.is_demo = True
        else:
            self.df = transactions_df.copy()
            self.is_demo = bool(self.df.get("is_demo", [False])[0]) if "is_demo" in self.df.columns else False

        # Ensure datetime typing
        if not pd.api.types.is_datetime64_any_dtype(self.df["date"]):
            self.df["date"] = pd.to_datetime(self.df["date"])

        self.catalog = self._build_catalog_reference()

    def _build_catalog_reference(self) -> pd.DataFrame:
        """Extract SKU metadata (name, category, unit price, cost)."""
        if "sku" in self.df.columns and "product_name" in self.df.columns:
            cat_df = (
                self.df.groupby(["sku", "product_name", "category"])
                .agg(
                    unit_price=("unit_price", "mean"),
                    cost_price=("cost_price", "mean") if "cost_price" in self.df.columns else ("unit_price", lambda s: s.mean() * 0.5),
                )
                .reset_index()
            )
            return cat_df
        return pd.DataFrame(CATALOG)

    def get_categories(self) -> List[str]:
        return sorted(self.catalog["category"].unique().tolist())

    def get_products(self, category: Optional[str] = None) -> List[Dict[str, str]]:
        cat_filtered = self.catalog if category is None else self.catalog[self.catalog["category"] == category]
        return [
            {"sku": r["sku"], "name": r["product_name"], "category": r["category"]}
            for _, r in cat_filtered.iterrows()
        ]

    def get_historical_product_trend(self, sku: str) -> pd.DataFrame:
        """Return daily historical units and revenue for a single SKU."""
        sku_data = self.df[self.df["sku"] == sku].copy()
        if sku_data.empty:
            return pd.DataFrame(columns=["date", "units", "net_sales", "rolling_7d_units"])

        daily = (
            sku_data.groupby("date")
            .agg(units=("quantity", "sum"), net_sales=("net_sales", "sum"))
            .reset_index()
            .sort_values("date")
        )
        daily["rolling_7d_units"] = daily["units"].rolling(window=7, min_periods=1).mean().round(1)
        return daily

    def forecast_product_demand(
        self,
        horizon_days: int = 14,
        category_filter: Optional[str] = None,
        sku_filter: Optional[str] = None,
        channel_filter: Optional[str] = None,
    ) -> pd.DataFrame:
        """
        Generate daily SKU-level demand predictions for the specified horizon.
        
        Methodology:
        - Recent 28-day baseline velocity per SKU.
        - Day-of-week demand seasonality weights.
        - Demand momentum trend adjustment.
        - Outputs predicted units and expected revenue by product and date.
        """
        filtered_df = self.df.copy()
        if category_filter and category_filter != "All Categories":
            filtered_df = filtered_df[filtered_df["category"] == category_filter]
        if sku_filter and sku_filter != "All Products":
            filtered_df = filtered_df[filtered_df["sku"] == sku_filter]
        if channel_filter and channel_filter != "All Channels":
            filtered_df = filtered_df[filtered_df["channel"] == channel_filter]

        if filtered_df.empty:
            return pd.DataFrame(
                columns=["Date", "sku", "product_name", "category", "predicted_units", "unit_price", "expected_revenue"]
            )

        last_date = filtered_df["date"].max()
        if isinstance(last_date, pd.Timestamp):
            last_date = last_date.date()
        
        forecast_dates = [last_date + datetime.timedelta(days=i) for i in range(1, horizon_days + 1)]

        # Unique SKUs in the active slice
        active_skus = filtered_df["sku"].unique().tolist()
        forecast_rows: List[Dict[str, Any]] = []

        # Reference window: last 28 days of history
        cutoff_28 = last_date - datetime.timedelta(days=28)
        recent_history = filtered_df[filtered_df["date"] >= pd.to_datetime(cutoff_28)]

        for sku in active_skus:
            sku_hist = recent_history[recent_history["sku"] == sku]
            sku_meta = self.catalog[self.catalog["sku"] == sku].iloc[0]
            unit_price = float(sku_meta["unit_price"])
            prod_name = str(sku_meta["product_name"])
            category = str(sku_meta["category"])

            if sku_hist.empty:
                continue

            # Daily units
            daily_u = sku_hist.groupby("date")["quantity"].sum()
            mean_daily_units = float(daily_u.mean()) if len(daily_u) > 0 else 1.0

            # Day of week seasonality factors (Monday=0 ... Sunday=6)
            sku_hist_dow = sku_hist.copy()
            sku_hist_dow["dow"] = pd.to_datetime(sku_hist_dow["date"]).dt.day_of_week
            dow_means = sku_hist_dow.groupby("dow")["quantity"].mean().to_dict()

            overall_dow_mean = float(np.mean(list(dow_means.values()))) if dow_means else 1.0
            dow_multipliers = {
                d: (dow_means[d] / overall_dow_mean) if overall_dow_mean > 0 and d in dow_means else 1.0
                for d in range(7)
            }

            # Momentum factor: compare last 14 days vs prior 14 days
            cutoff_14 = last_date - datetime.timedelta(days=14)
            recent_14 = sku_hist[sku_hist["date"] >= pd.to_datetime(cutoff_14)]["quantity"].sum()
            prior_14 = sku_hist[sku_hist["date"] < pd.to_datetime(cutoff_14)]["quantity"].sum()
            if prior_14 > 0:
                growth_rate = np.clip((recent_14 - prior_14) / prior_14, -0.30, 0.40)
            else:
                growth_rate = 0.0

            for f_date in forecast_dates:
                dow = f_date.weekday()
                dow_mult = dow_multipliers.get(dow, 1.0)
                
                # Base expected demand
                expected_units = mean_daily_units * dow_mult * (1.0 + (growth_rate * 0.5))
                # Add slight weekend lift
                if dow in (4, 5, 6):
                    expected_units *= 1.15
                
                pred_units = int(max(0, round(expected_units)))
                expected_revenue = round(pred_units * unit_price, 2)

                forecast_rows.append({
                    "Date": f_date,
                    "sku": sku,
                    "product_name": prod_name,
                    "category": category,
                    "predicted_units": pred_units,
                    "unit_price": unit_price,
                    "expected_revenue": expected_revenue,
                })

        result_df = pd.DataFrame(forecast_rows)
        return result_df

    def get_top_demand_products(self, forecast_df: pd.DataFrame, top_n: int = 10) -> pd.DataFrame:
        """Rank products by total predicted unit volume over the forecast horizon."""
        if forecast_df.empty:
            return pd.DataFrame(columns=["sku", "product_name", "category", "total_predicted_units", "expected_revenue"])

        top_df = (
            forecast_df.groupby(["sku", "product_name", "category"])
            .agg(
                total_predicted_units=("predicted_units", "sum"),
                expected_revenue=("expected_revenue", "sum"),
            )
            .reset_index()
            .sort_values("total_predicted_units", ascending=False)
            .head(top_n)
        )
        return top_df

    def get_demand_momentum(self, forecast_df: pd.DataFrame) -> Tuple[pd.DataFrame, pd.DataFrame]:
        """
        Identify products with accelerating vs decelerating demand.
        Returns:
            (accelerating_df, decelerating_df)
        """
        if forecast_df.empty:
            empty_df = pd.DataFrame(columns=["sku", "product_name", "category", "historical_daily_avg", "forecast_daily_avg", "change_pct"])
            return empty_df, empty_df

        horizon_days = forecast_df["Date"].nunique()
        fut_daily = (
            forecast_df.groupby(["sku", "product_name", "category"])["predicted_units"]
            .sum()
            .div(max(1, horizon_days))
            .reset_index(name="forecast_daily_avg")
        )

        # Historical baseline: last 14 days
        last_date = self.df["date"].max()
        cutoff_14 = last_date - datetime.timedelta(days=14)
        hist_14 = self.df[self.df["date"] >= pd.to_datetime(cutoff_14)]
        hist_daily = (
            hist_14.groupby("sku")["quantity"]
            .sum()
            .div(14.0)
            .reset_index(name="historical_daily_avg")
        )

        merged = pd.merge(fut_daily, hist_daily, on="sku", how="inner")
        merged["change_pct"] = np.where(
            merged["historical_daily_avg"] > 0,
            ((merged["forecast_daily_avg"] - merged["historical_daily_avg"]) / merged["historical_daily_avg"]) * 100.0,
            0.0,
        ).round(1)

        accelerating = merged[merged["change_pct"] > 5.0].sort_values("change_pct", ascending=False)
        decelerating = merged[merged["change_pct"] < -5.0].sort_values("change_pct", ascending=True)

        return accelerating, decelerating

    def get_replenishment_recommendations(self, forecast_df: pd.DataFrame) -> pd.DataFrame:
        """
        Compute replenishment advice based on forecasted demand vs simulated current inventory.
        Preserved for baseline backwards compatibility.
        """
        if forecast_df.empty:
            return pd.DataFrame(
                columns=["sku", "product_name", "category", "current_stock", "predicted_demand", "stock_cover_days", "reorder_qty", "risk_level"]
            )

        grouped = (
            forecast_df.groupby(["sku", "product_name", "category"])
            .agg(predicted_demand=("predicted_units", "sum"), expected_rev=("expected_revenue", "sum"))
            .reset_index()
        )

        horizon_days = forecast_df["Date"].nunique()
        recs = []
        for _, r in grouped.iterrows():
            daily_run_rate = r["predicted_demand"] / max(1, horizon_days)
            current_stock = int(max(5, round(daily_run_rate * 7)))
            cover_days = round(current_stock / daily_run_rate, 1) if daily_run_rate > 0 else 99.0
            
            deficit = r["predicted_demand"] - current_stock
            if cover_days < 7.0:
                risk = "High Risk 🔴"
                reorder = int(max(10, deficit + round(daily_run_rate * 7)))
            elif cover_days <= 10.0:
                risk = "Moderate 🟡"
                reorder = int(max(5, round(daily_run_rate * 5)))
            else:
                risk = "Adequate 🟢"
                reorder = 0

            recs.append({
                "sku": r["sku"],
                "product_name": r["product_name"],
                "category": r["category"],
                "current_stock": current_stock,
                "predicted_demand": int(r["predicted_demand"]),
                "stock_cover_days": cover_days,
                "reorder_qty": reorder,
                "risk_level": risk,
            })

        recs_df = pd.DataFrame(recs).sort_values("stock_cover_days")
        return recs_df

    def get_replenishment_plan(
        self,
        forecast_df: pd.DataFrame,
        lead_time_days: int = 14,
        safety_buffer_days: int = 7,
    ) -> pd.DataFrame:
        """
        Comprehensive commercial replenishment plan with lead-time demand,
        safety stock, reorder point, MOQ compliance, and recommended reorder dates.
        """
        if forecast_df.empty:
            return pd.DataFrame()

        horizon_days = max(1, forecast_df["Date"].nunique())
        grouped = (
            forecast_df.groupby(["sku", "product_name", "category"])
            .agg(predicted_demand=("predicted_units", "sum"), unit_price=("unit_price", "mean"))
            .reset_index()
        )

        today = datetime.date.today()
        plan_rows = []

        # Deterministic SKU-specific lead times and MOQs
        for idx, r in grouped.iterrows():
            sku = r["sku"]
            daily_run_rate = r["predicted_demand"] / float(horizon_days)
            
            # Simulated realistic supplier lead times and MOQs
            sku_seed = abs(hash(sku)) % 10
            sku_lead_time = lead_time_days + (sku_seed - 4)
            sku_lead_time = max(5, sku_lead_time)
            sku_moq = max(10, (sku_seed * 5) + 10)

            # Simulated on-hand stock: varied distribution (some low, some healthy, some overstocked)
            stock_mult = [4, 6, 8, 11, 14, 18, 24, 32, 45, 55][sku_seed]
            current_stock = int(max(0, round(daily_run_rate * stock_mult)))
            
            # Calculations
            lead_time_demand = round(daily_run_rate * sku_lead_time, 1)
            safety_stock = int(round(daily_run_rate * safety_buffer_days))
            reorder_point = int(round(lead_time_demand + safety_stock))
            stock_cover_days = round(current_stock / daily_run_rate, 1) if daily_run_rate > 0 else 99.0

            # Reorder calculation
            if current_stock <= reorder_point:
                raw_reorder = (reorder_point - current_stock) + int(daily_run_rate * 14)
                reorder_qty = int(max(sku_moq, raw_reorder))
            else:
                reorder_qty = 0

            # Reorder date calculation
            days_until_order = max(0.0, stock_cover_days - sku_lead_time)
            if days_until_order <= 0:
                reorder_date = "Order Today ⚡"
                risk_status = "Critical Stockout Risk 🔴"
            elif days_until_order <= safety_buffer_days:
                order_dt = today + datetime.timedelta(days=int(days_until_order))
                reorder_date = order_dt.strftime("%b %d, %Y")
                risk_status = "Review / Approaching 🟡"
            else:
                order_dt = today + datetime.timedelta(days=int(days_until_order))
                reorder_date = order_dt.strftime("%b %d, %Y")
                risk_status = "Stock Healthy 🟢"

            # Cost and price from catalog
            cat_match = self.catalog[self.catalog["sku"] == sku]
            cost_price = float(cat_match["cost_price"].iloc[0]) if not cat_match.empty else round(r["unit_price"] * 0.5, 2)
            est_order_cost = round(reorder_qty * cost_price, 2)

            plan_rows.append({
                "sku": sku,
                "product_name": r["product_name"],
                "category": r["category"],
                "current_stock": current_stock,
                "daily_velocity": round(daily_run_rate, 1),
                "lead_time_days": sku_lead_time,
                "lead_time_demand": lead_time_demand,
                "safety_stock": safety_stock,
                "reorder_point": reorder_point,
                "stock_cover_days": stock_cover_days,
                "recommended_reorder_qty": reorder_qty,
                "moq": sku_moq,
                "reorder_date": reorder_date,
                "risk_status": risk_status,
                "unit_price": r["unit_price"],
                "cost_price": cost_price,
                "est_order_cost": est_order_cost,
            })

        plan_df = pd.DataFrame(plan_rows).sort_values("stock_cover_days").reset_index(drop=True)
        return plan_df

    def get_inventory_health_summary(self, plan_df: pd.DataFrame) -> Dict[str, Any]:
        """Compute aggregated inventory health KPIs across all SKUs."""
        if plan_df.empty:
            return {
                "total_skus": 0,
                "in_stock_skus": 0,
                "low_stock_skus": 0,
                "overstock_skus": 0,
                "out_of_stock_skus": 0,
                "total_units": 0,
                "total_valuation_cost": 0.0,
                "total_valuation_retail": 0.0,
                "avg_cover_days": 0.0,
            }

        total_skus = len(plan_df)
        out_of_stock = len(plan_df[plan_df["current_stock"] == 0])
        low_stock = len(plan_df[plan_df["stock_cover_days"] <= 10.0])
        overstock = len(plan_df[plan_df["stock_cover_days"] >= 40.0])
        in_stock = total_skus - out_of_stock
        
        total_units = int(plan_df["current_stock"].sum())
        val_cost = float((plan_df["current_stock"] * plan_df["cost_price"]).sum())
        val_retail = float((plan_df["current_stock"] * plan_df["unit_price"]).sum())
        avg_cover = float(plan_df["stock_cover_days"].mean())

        return {
            "total_skus": total_skus,
            "in_stock_skus": in_stock,
            "low_stock_skus": low_stock,
            "overstock_skus": overstock,
            "out_of_stock_skus": out_of_stock,
            "total_units": total_units,
            "total_valuation_cost": val_cost,
            "total_valuation_retail": val_retail,
            "avg_cover_days": round(avg_cover, 1),
        }
