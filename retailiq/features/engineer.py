"""
RetailIQ Feature Engineering Module.

Constructs strictly historical, leak-free temporal, lag, and rolling features
for store-level time series forecasting.
"""

from __future__ import annotations

from typing import List, Optional
import numpy as np
import pandas as pd


class FeatureEngineer:
    """
    Constructs leak-free feature vectors for supervised retail sales forecasting.
    Guarantees no target leakage by shifting historical series before aggregation.
    """

    def __init__(
        self,
        lag_days: Optional[List[int]] = None,
        rolling_windows: Optional[List[int]] = None,
    ) -> None:
        self.lag_days = lag_days or [1, 7, 14, 21, 28]
        self.rolling_windows = rolling_windows or [7, 14, 28]

    def create_features(
        self,
        df: pd.DataFrame,
        target_col: str = "Sales",
        dropna: bool = False,
    ) -> pd.DataFrame:
        """
        Generate calendar, lag, and rolling statistics grouped by Store.

        Args:
            df: Cleaned dataframe with Store, Date, and target_col.
            target_col: The target column to generate lags and rolling statistics for.
            dropna: Whether to drop initial warm-up rows containing NaNs.
        """
        if "Store" not in df.columns or "Date" not in df.columns:
            raise KeyError("DataFrame must contain 'Store' and 'Date' columns.")

        featured = df.sort_values(["Store", "Date"]).copy()
        if not pd.api.types.is_datetime64_any_dtype(featured["Date"]):
            featured["Date"] = pd.to_datetime(featured["Date"])

        # 1. Advanced Calendar Features
        featured["day_of_month"] = featured["Date"].dt.day
        featured["is_month_start"] = featured["Date"].dt.is_month_start.astype(int)
        featured["is_month_end"] = featured["Date"].dt.is_month_end.astype(int)
        featured["quarter"] = featured["Date"].dt.quarter

        # Cyclical transformations for DayOfWeek (1-7) and Month (1-12)
        featured["sin_dayofweek"] = np.sin(2 * np.pi * featured["Date"].dt.day_of_week / 7.0)
        featured["cos_dayofweek"] = np.cos(2 * np.pi * featured["Date"].dt.day_of_week / 7.0)
        featured["sin_month"] = np.sin(2 * np.pi * featured["Date"].dt.month / 12.0)
        featured["cos_month"] = np.cos(2 * np.pi * featured["Date"].dt.month / 12.0)

        # 2. Historical Group-wise Lags (Strictly backward-looking)
        if target_col in featured.columns:
            store_grouped = featured.groupby("Store")[target_col]

            for lag in self.lag_days:
                col_name = f"sales_lag_{lag}"
                featured[col_name] = store_grouped.shift(lag)

            # 3. Rolling Statistics over Shifted History
            # Critical: shift(1) guarantees that day t's sales are NOT in the window
            shifted_series = store_grouped.shift(1)
            for window in self.rolling_windows:
                mean_col = f"sales_rolling_mean_{window}"
                std_col = f"sales_rolling_std_{window}"
                
                # Group-wise rolling computation
                featured[mean_col] = (
                    featured.groupby("Store")[target_col]
                    .transform(lambda s: s.shift(1).rolling(window=window, min_periods=max(2, window // 2)).mean())
                )
                featured[std_col] = (
                    featured.groupby("Store")[target_col]
                    .transform(lambda s: s.shift(1).rolling(window=window, min_periods=max(2, window // 2)).std())
                )

        if dropna:
            featured = featured.dropna().reset_index(drop=True)

        return featured


def get_feature_column_names(
    lag_days: Optional[List[int]] = None,
    rolling_windows: Optional[List[int]] = None,
) -> List[str]:
    """Return standard feature names used for model training."""
    lags = lag_days or [1, 7, 14, 21, 28]
    windows = rolling_windows or [7, 14, 28]

    features = [
        "Store",
        "DayOfWeek",
        "Promo",
        "SchoolHoliday",
        "is_state_holiday",
        "StoreType_code",
        "Assortment_code",
        "CompetitionDistance",
        "competition_age_months",
        "has_active_competition",
        "is_promo2_active",
        "day_of_month",
        "is_month_start",
        "is_month_end",
        "sin_dayofweek",
        "cos_dayofweek",
        "sin_month",
        "cos_month",
    ]

    for lag in lags:
        features.append(f"sales_lag_{lag}")

    for w in windows:
        features.append(f"sales_rolling_mean_{w}")
        features.append(f"sales_rolling_std_{w}")

    return features
