"""
Unit tests for RetailIQ ARIMA / SARIMAX Time Series Forecaster.
"""

import unittest
import numpy as np
import pandas as pd
from retailiq.forecasting.time_series import StoreARIMAForecaster


class TestARIMAForecaster(unittest.TestCase):
    def setUp(self):
        # 60 days of daily series with weekly cycle
        dates = pd.date_range("2015-01-01", periods=60, freq="D")
        dow = dates.day_of_week
        # Weekly pattern: base 5000 + 1000 for weekends
        sales = 5000.0 + (dow * 200) + np.random.normal(0, 50, size=60)
        self.series = pd.Series(sales, index=dates)

    def test_fit_and_forecast(self):
        forecaster = StoreARIMAForecaster(order=(1, 1, 0), seasonal_order=(0, 0, 0, 0))
        forecaster.fit(self.series, store_id=1)
        self.assertIsNotNone(forecaster.fitted_model)

        fc_df = forecaster.forecast(steps=7)
        self.assertEqual(len(fc_df), 7)
        self.assertIn("forecast_sales", fc_df.columns)
        self.assertIn("lower_bound_95", fc_df.columns)
        self.assertIn("upper_bound_95", fc_df.columns)
        # Verify bounds consistency
        self.assertTrue((fc_df["lower_bound_95"] <= fc_df["forecast_sales"]).all())
        self.assertTrue((fc_df["upper_bound_95"] >= fc_df["forecast_sales"]).all())


if __name__ == "__main__":
    unittest.main()
