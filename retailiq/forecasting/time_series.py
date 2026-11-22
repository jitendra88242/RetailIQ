"""
RetailIQ Time Series Forecaster (ARIMA / SARIMAX).

Provides univariate econometric time-series models for individual store demand
forecasting using statsmodels, featuring weekly seasonality and statistical confidence intervals.
"""

from __future__ import annotations

from typing import Any, Dict, Optional, Tuple
import numpy as np
import pandas as pd
from statsmodels.tsa.statespace.sarimax import SARIMAX
from retailiq.evaluation.metrics import calculate_metrics


class StoreARIMAForecaster:
    """
    Fits an ARIMA / SARIMAX model to an individual store's daily sales time series.
    Provides forecast point predictions and theoretical 95% confidence bounds.
    """

    def __init__(
        self,
        order: Tuple[int, int, int] = (1, 1, 1),
        seasonal_order: Optional[Tuple[int, int, int, int]] = (1, 0, 1, 7),
    ) -> None:
        self.order = order
        self.seasonal_order = seasonal_order
        self.fitted_model: Optional[Any] = None
        self.store_id: Optional[int] = None
        self.last_training_date: Optional[pd.Timestamp] = None

    def fit(
        self,
        series: pd.Series,
        store_id: int,
        exog: Optional[pd.DataFrame] = None,
    ) -> "StoreARIMAForecaster":
        """
        Fit SARIMAX on a regular daily time series.
        
        Args:
            series: Daily sales indexed by DatetimeIndex (daily frequency).
            store_id: Store identifier.
            exog: Optional exogenous variables (e.g. Promo, Holiday).
        """
        self.store_id = store_id
        # Ensure series is sorted and has daily frequency
        ts = series.sort_index().asfreq("D")
        ts = ts.fillna(0.0)  # closed days or missing days have 0 sales
        self.last_training_date = ts.index.max()

        model = SARIMAX(
            endog=ts,
            exog=exog,
            order=self.order,
            seasonal_order=self.seasonal_order,
            enforce_stationarity=False,
            enforce_invertibility=False,
        )
        self.fitted_model = model.fit(disp=False, maxiter=50)
        return self

    def forecast(
        self,
        steps: int = 14,
        exog: Optional[pd.DataFrame] = None,
        alpha: float = 0.05,
    ) -> pd.DataFrame:
        """
        Generate out-of-sample forecast points and confidence intervals.
        """
        if self.fitted_model is None:
            raise RuntimeError("Model has not been fitted. Call fit() first.")

        forecast_res = self.fitted_model.get_forecast(steps=steps, exog=exog)
        predicted_mean = np.clip(forecast_res.predicted_mean.values, 0.0, None)
        conf_int = forecast_res.conf_int(alpha=alpha)
        lower_bound = np.clip(conf_int.iloc[:, 0].values, 0.0, None)
        upper_bound = np.clip(conf_int.iloc[:, 1].values, 0.0, None)

        forecast_dates = pd.date_range(
            start=self.last_training_date + pd.Timedelta(days=1),
            periods=steps,
            freq="D",
        )

        return pd.DataFrame({
            "Date": forecast_dates,
            "forecast_sales": predicted_mean,
            "lower_bound_95": lower_bound,
            "upper_bound_95": upper_bound,
            "store_id": self.store_id,
            "model": "SARIMAX(1,1,1)x(1,0,1,7)",
        })

    def evaluate(
        self,
        test_series: pd.Series,
        exog_test: Optional[pd.DataFrame] = None,
    ) -> Dict[str, Any]:
        """Evaluate out-of-sample predictions on test series."""
        steps = len(test_series)
        fc_df = self.forecast(steps=steps, exog=exog_test)
        metrics = calculate_metrics(test_series.values, fc_df["forecast_sales"].values)
        metrics["Model"] = f"SARIMAX {self.order}x{self.seasonal_order}"
        metrics["Store"] = self.store_id
        return metrics

