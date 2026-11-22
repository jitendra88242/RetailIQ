"""
RetailIQ Fixed-Origin Multi-Step Forecasting Engine.

Implements autonomous recursive multi-step forecasting from a fixed origin date T.
Zero actual validation sales values are read during the forecasting loop.
"""

from __future__ import annotations

import datetime
from typing import Any, Dict, List, Optional
import numpy as np
import pandas as pd
from retailiq.forecasting.models import ModelWrapper


class RecursiveMultiStepForecaster:
    """
    Simulates autonomous forward demand forecasting from a fixed origin date T.
    
    At forecast origin T:
    - True historical observations are known only for Date <= T.
    - For any horizon date t > T:
      - Calendar features and Open status are known in advance.
      - Lags and rolling statistics are computed strictly using history (Date <= T)
        and previously generated model predictions (T < Date < t).
      - Actual validation target values are NEVER read.
    """

    def __init__(
        self,
        model_wrapper: ModelWrapper,
        lag_days: Optional[List[int]] = None,
        rolling_windows: Optional[List[int]] = None,
    ) -> None:
        self.model = model_wrapper
        self.lag_days = lag_days or [1, 7, 14, 21, 28]
        self.rolling_windows = rolling_windows or [7, 14, 28]

    def forecast_horizon(
        self,
        history_df: pd.DataFrame,
        future_df: pd.DataFrame,
        target_col: str = "Sales",
    ) -> pd.DataFrame:
        """
        Generate recursive multi-step forecasts for all dates in future_df.

        Args:
            history_df: Historical records strictly prior to or on cutoff origin.
                        Must contain 'Store', 'Date', and target_col.
            future_df: Future validation rows (Date > cutoff origin).
                       Must contain 'Store', 'Date', 'Open', and all exogenous calendar/store features.
                       target_col in future_df is IGNORED (never read).

        Returns:
            DataFrame with ['Store', 'Date', 'predicted_sales'].
        """
        if not self.model.is_fitted:
            raise RuntimeError("Model must be fitted before running recursive forecast.")

        stores = sorted(future_df["Store"].unique())
        horizon_dates = sorted(future_df["Date"].unique())

        # Build in-memory sales history per store: dict mapping store -> Series of daily sales indexed by Date
        store_sales_history: Dict[int, pd.Series] = {}
        for s in stores:
            s_hist = history_df[history_df["Store"] == s].sort_values("Date")
            # Complete daily calendar series up to origin
            s_series = pd.Series(
                data=s_hist[target_col].astype(float).values,
                index=pd.to_datetime(s_hist["Date"]),
                dtype=float,
            )
            store_sales_history[s] = s_series.copy()

        predictions: List[Dict[str, Any]] = []

        # Iterate chronologically day by day across the forecast horizon
        for current_date in horizon_dates:
            dt = pd.to_datetime(current_date)
            step_rows = future_df[future_df["Date"] == current_date].copy()

            for _, row in step_rows.iterrows():
                store_id = int(row["Store"])
                is_open = int(row.get("Open", 1))

                # Deterministic rule: closed stores have zero sales
                if is_open == 0:
                    pred_val = 0.0
                else:
                    sales_series = store_sales_history[store_id]

                    # Construct lag features using simulated sales history
                    feature_dict = row.to_dict()

                    # 1. Calendar lags (strictly backward-looking)
                    for lag in self.lag_days:
                        lag_date = dt - pd.Timedelta(days=lag)
                        if lag_date in sales_series.index:
                            val = sales_series.loc[lag_date]
                            if isinstance(val, pd.Series):
                                val = val.iloc[-1]
                            if pd.isna(val):
                                val = 0.0
                            feature_dict[f"sales_lag_{lag}"] = float(val)
                        else:
                            # Clean zero fallback if horizon reaches prior to history start (NO iloc[0] fallback)
                            feature_dict[f"sales_lag_{lag}"] = 0.0

                    # 2. Rolling window statistics over shifted history (days prior to dt)
                    for w in self.rolling_windows:
                        start_window = dt - pd.Timedelta(days=w)
                        # Slice window [start_window, dt - 1 day]
                        window_vals = sales_series.loc[
                            (sales_series.index >= start_window) & (sales_series.index < dt)
                        ].dropna()
                        min_p = max(2, w // 2)
                        if len(window_vals) >= min_p:
                            feature_dict[f"sales_rolling_mean_{w}"] = float(window_vals.mean())
                            feature_dict[f"sales_rolling_std_{w}"] = float(window_vals.std()) if len(window_vals) > 1 else 0.0
                        elif len(window_vals) > 0:
                            feature_dict[f"sales_rolling_mean_{w}"] = float(window_vals.mean())
                            feature_dict[f"sales_rolling_std_{w}"] = 0.0
                        else:
                            feature_dict[f"sales_rolling_mean_{w}"] = 0.0
                            feature_dict[f"sales_rolling_std_{w}"] = 0.0

                    # Assemble row into DataFrame and predict
                    row_df = pd.DataFrame([feature_dict])
                    pred_raw = self.model.predict(row_df)[0]
                    pred_val = float(np.clip(pred_raw, 0.0, None))

                # Record prediction in simulated history for future recursive steps
                store_sales_history[store_id].loc[dt] = float(pred_val)

                predictions.append({
                    "Store": store_id,
                    "Date": current_date,
                    "predicted_sales": pred_val,
                })

        pred_df = pd.DataFrame(predictions)
        return pred_df

