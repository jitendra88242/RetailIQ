"""
RetailIQ Forecasting Heuristic Baselines.

Establishes critical non-machine-learning reference benchmarks under both:
1. Rolling One-Step-Ahead Evaluation (Daily actuals available)
2. Fixed-Origin Multi-Step Forecasting (Simulated from origin T without validation actuals)
"""

from __future__ import annotations

from typing import Any, Dict
import numpy as np
import pandas as pd
from retailiq.evaluation.metrics import calculate_metrics


class BaselineForecaster:
    """Base class for heuristic forecasting baselines."""

    def __init__(self, name: str) -> None:
        self.name = name

    def predict_rolling(self, df: pd.DataFrame) -> np.ndarray:
        """One-step-ahead prediction with actual historical lags available."""
        raise NotImplementedError

    def predict_fixed_origin(self, history_df: pd.DataFrame, future_df: pd.DataFrame) -> pd.DataFrame:
        """Multi-step prediction from fixed origin T without validation actuals."""
        raise NotImplementedError

    def evaluate_rolling(self, df: pd.DataFrame, target_col: str = "Sales", filter_open: bool = True) -> Dict[str, Any]:
        """Evaluate rolling one-step-ahead predictions."""
        preds = self.predict_rolling(df)
        eval_df = df.copy()
        eval_df["predicted_sales"] = preds

        if filter_open and "Open" in eval_df.columns:
            eval_df = eval_df[eval_df["Open"] == 1]

        y_true = eval_df[target_col].values
        y_pred = eval_df["predicted_sales"].values
        valid = ~np.isnan(y_pred) & ~np.isnan(y_true)
        if not np.any(valid):
            return {}

        metrics = calculate_metrics(y_true[valid], y_pred[valid])
        metrics["Model"] = self.name
        metrics["Evaluation_Mode"] = "Rolling 1-Step (Daily Actuals)"
        metrics["Sample_Count"] = int(np.sum(valid))
        return metrics

    def evaluate_fixed_origin(
        self,
        history_df: pd.DataFrame,
        future_df: pd.DataFrame,
        target_col: str = "Sales",
        filter_open: bool = True,
    ) -> Dict[str, Any]:
        """Evaluate fixed-origin multi-step predictions."""
        pred_df = self.predict_fixed_origin(history_df, future_df)
        eval_df = pd.merge(future_df, pred_df, on=["Store", "Date"], how="inner")

        if filter_open and "Open" in eval_df.columns:
            eval_df = eval_df[eval_df["Open"] == 1]

        y_true = eval_df[target_col].values
        y_pred = eval_df["predicted_sales"].values
        valid = ~np.isnan(y_pred) & ~np.isnan(y_true)
        if not np.any(valid):
            return {}

        metrics = calculate_metrics(y_true[valid], y_pred[valid])
        metrics["Model"] = self.name
        metrics["Evaluation_Mode"] = "Fixed-Origin Multi-Step"
        metrics["Sample_Count"] = int(np.sum(valid))
        return metrics


class PreviousDayBaseline(BaselineForecaster):
    """Predicts today's sales using the previous trading day's sales (Lag 1)."""

    def __init__(self) -> None:
        super().__init__("Baseline: Previous Day (Lag 1)")

    def predict_rolling(self, df: pd.DataFrame) -> np.ndarray:
        if "sales_lag_1" in df.columns:
            return df["sales_lag_1"].values
        return df.groupby("Store")["Sales"].shift(1).values

    def predict_fixed_origin(self, history_df: pd.DataFrame, future_df: pd.DataFrame) -> pd.DataFrame:
        # At origin T, get last observed open sales for each store
        open_hist = history_df[history_df["Open"] == 1] if "Open" in history_df.columns else history_df
        last_sales = open_hist.groupby("Store")["Sales"].last().to_dict()

        predictions = []
        for _, row in future_df.iterrows():
            store_id = int(row["Store"])
            is_open = int(row.get("Open", 1))
            pred = float(last_sales.get(store_id, 0.0)) if is_open == 1 else 0.0
            predictions.append({
                "Store": store_id,
                "Date": row["Date"],
                "predicted_sales": pred,
            })
        return pd.DataFrame(predictions)


class SameWeekdayBaseline(BaselineForecaster):
    """Predicts today's sales using sales on the exact same weekday last week (Lag 7)."""

    def __init__(self) -> None:
        super().__init__("Baseline: Same Weekday (Lag 7)")

    def predict_rolling(self, df: pd.DataFrame) -> np.ndarray:
        if "sales_lag_7" in df.columns:
            return df["sales_lag_7"].values
        return df.groupby("Store")["Sales"].shift(7).values

    def predict_fixed_origin(self, history_df: pd.DataFrame, future_df: pd.DataFrame) -> pd.DataFrame:
        # For each store and day of week, find the most recent sales in history_df
        open_hist = history_df[history_df["Open"] == 1].copy() if "Open" in history_df.columns else history_df.copy()
        if "DayOfWeek" not in open_hist.columns and "Date" in open_hist.columns:
            open_hist["DayOfWeek"] = pd.to_datetime(open_hist["Date"]).dt.day_of_week + 1

        recent_dow = open_hist.groupby(["Store", "DayOfWeek"])["Sales"].last().to_dict()
        overall_mean = open_hist.groupby("Store")["Sales"].mean().to_dict()

        predictions = []
        for _, row in future_df.iterrows():
            store_id = int(row["Store"])
            is_open = int(row.get("Open", 1))
            dow = int(row.get("DayOfWeek", pd.to_datetime(row["Date"]).day_of_week + 1))

            if is_open == 0:
                pred = 0.0
            else:
                pred = float(recent_dow.get((store_id, dow), overall_mean.get(store_id, 0.0)))

            predictions.append({
                "Store": store_id,
                "Date": row["Date"],
                "predicted_sales": pred,
            })
        return pd.DataFrame(predictions)


class MovingAverageBaseline(BaselineForecaster):
    """Predicts today's sales using the historical 7-day rolling mean."""

    def __init__(self, window: int = 7) -> None:
        super().__init__(f"Baseline: Moving Average ({window}D)")
        self.window = window

    def predict_rolling(self, df: pd.DataFrame) -> np.ndarray:
        col = f"sales_rolling_mean_{self.window}"
        if col in df.columns:
            return df[col].values
        return (
            df.groupby("Store")["Sales"]
            .transform(lambda s: s.shift(1).rolling(self.window, min_periods=2).mean())
            .values
        )

    def predict_fixed_origin(self, history_df: pd.DataFrame, future_df: pd.DataFrame) -> pd.DataFrame:
        # Compute mean of last `window` open days for each store
        open_hist = history_df[history_df["Open"] == 1] if "Open" in history_df.columns else history_df
        mean_sales = (
            open_hist.groupby("Store")["Sales"]
            .apply(lambda s: s.tail(self.window).mean())
            .to_dict()
        )

        predictions = []
        for _, row in future_df.iterrows():
            store_id = int(row["Store"])
            is_open = int(row.get("Open", 1))
            pred = float(mean_sales.get(store_id, 0.0)) if is_open == 1 else 0.0
            predictions.append({
                "Store": store_id,
                "Date": row["Date"],
                "predicted_sales": pred,
            })
        return pd.DataFrame(predictions)
