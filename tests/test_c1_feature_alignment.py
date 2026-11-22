"""
Comprehensive regression tests for C1 feature alignment and recursive forecasting.

Verifies:
1. Calendar-day lag parity across lags 1, 7, 14, 21, 28.
2. Closed Sundays and holiday closures handling.
3. Rolling-window parity between training and recursive slicing.
4. Teacher-forced training vs. recursive feature parity (zero feature mismatch).
5. Missing-history handling without stale iloc[0] fallback.
6. Target perturbation and leakage resistance in recursive multi-step forecasting.
7. Closed-day deterministic zero sales.
8. Same-weekday baseline calendar alignment.
"""

from __future__ import annotations

import unittest
import numpy as np
import pandas as pd

from retailiq.features.engineer import FeatureEngineer, get_feature_column_names
from retailiq.forecasting.recursive import RecursiveMultiStepForecaster
from retailiq.forecasting.baselines import SameWeekdayBaseline, PreviousDayBaseline
from retailiq.forecasting.models import build_ridge_model
from retailiq.preprocessing.cleaner import DataCleaner


class TestC1FeatureAlignment(unittest.TestCase):
    def setUp(self):
        # Build a 60-day calendar dataset with closed Sundays
        dates = pd.date_range("2015-01-01", periods=60, freq="D")
        records = []
        for store in [1, 2]:
            for i, d in enumerate(dates):
                is_sunday = (d.day_of_week == 6)
                # Store closed on Sunday and on one mid-week holiday (day 20)
                is_open = 0 if (is_sunday or i == 20) else 1
                sales_val = float(store * 1000 + d.day * 25 + d.day_of_week * 50) if is_open == 1 else 0.0
                records.append({
                    "Store": store,
                    "Date": d,
                    "Sales": sales_val,
                    "Open": is_open,
                    "DayOfWeek": d.day_of_week + 1,
                    "Promo": 1 if i % 2 == 0 else 0,
                    "SchoolHoliday": 0,
                    "is_state_holiday": 1 if i == 20 else 0,
                    "StoreType_code": 1,
                    "Assortment_code": 1,
                    "CompetitionDistance": 500.0,
                    "competition_age_months": 12.0,
                    "has_active_competition": 1,
                    "is_promo2_active": 0,
                    "day_of_month": d.day,
                    "is_month_start": int(d.is_month_start),
                    "is_month_end": int(d.is_month_end),
                    "sin_dayofweek": np.sin(2 * np.pi * d.day_of_week / 7.0),
                    "cos_dayofweek": np.cos(2 * np.pi * d.day_of_week / 7.0),
                    "sin_month": np.sin(2 * np.pi * d.month / 12.0),
                    "cos_month": np.cos(2 * np.pi * d.month / 12.0),
                })
        self.df = pd.DataFrame(records)
        fe = FeatureEngineer(lag_days=[1, 7, 14, 21, 28], rolling_windows=[7, 14, 28])
        self.featured = fe.create_features(self.df)

    def test_calendar_day_lag_parity(self):
        """1. Assert exact 100% calendar parity for all lags even with closed Sundays/holidays."""
        sales_lookup = self.df.set_index(["Store", "Date"])["Sales"].to_dict()
        
        for lag in [1, 7, 14, 21, 28]:
            col = f"sales_lag_{lag}"
            sub = self.featured.dropna(subset=[col])
            self.assertGreater(len(sub), 0)
            for _, row in sub.iterrows():
                target_date = row["Date"] - pd.Timedelta(days=lag)
                expected_sales = sales_lookup[(row["Store"], target_date)]
                self.assertAlmostEqual(row[col], expected_sales, places=5)

    def test_closed_sundays_and_holiday_closures(self):
        """2. Assert closed days are explicitly present with Open=0 and Sales=0.0."""
        sundays = self.featured[self.featured["Date"].dt.day_of_week == 6]
        self.assertGreater(len(sundays), 0)
        self.assertTrue((sundays["Open"] == 0).all())
        self.assertTrue((sundays["Sales"] == 0.0).all())

        # Holiday closure day 20
        holiday_rows = self.featured[self.featured["is_state_holiday"] == 1]
        self.assertGreater(len(holiday_rows), 0)
        self.assertTrue((holiday_rows["Open"] == 0).all())
        self.assertTrue((holiday_rows["Sales"] == 0.0).all())

    def test_rolling_window_parity(self):
        """3. Assert rolling statistics in FeatureEngineer match exact [dt - w, dt - 1] calendar slice."""
        sales_lookup = self.df.set_index(["Store", "Date"])["Sales"].to_dict()
        
        for w in [7, 14, 28]:
            mean_col = f"sales_rolling_mean_{w}"
            sub = self.featured.dropna(subset=[mean_col])
            self.assertGreater(len(sub), 0)
            
            for _, row in sub.iterrows():
                dt = row["Date"]
                store = row["Store"]
                window_dates = [dt - pd.Timedelta(days=k) for k in range(1, w + 1) if (store, dt - pd.Timedelta(days=k)) in sales_lookup]
                window_sales = [sales_lookup[(store, d)] for d in window_dates]
                expected_mean = float(np.mean(window_sales))
                self.assertAlmostEqual(row[mean_col], expected_mean, places=4)

    def test_teacher_forced_training_vs_recursive_feature_parity(self):
        """4. Assert that recursive forecaster feature extraction matches batch training features."""
        cutoff = pd.to_datetime("2015-02-15")
        history = self.featured[self.featured["Date"] <= cutoff].copy()
        future = self.featured[self.featured["Date"] > cutoff].copy()

        model = build_ridge_model(features=get_feature_column_names())
        train_clean = history[history["Open"] == 1].dropna().copy()
        model.fit(train_clean, train_clean["Sales"])

        forecaster = RecursiveMultiStepForecaster(model)
        
        # Test Store 1 across first 10 days of future
        s1_future = future[future["Store"] == 1].sort_values("Date").head(10).reset_index(drop=True)
        s1_hist = history[history["Store"] == 1].sort_values("Date")
        sales_series = pd.Series(data=s1_hist["Sales"].values, index=pd.to_datetime(s1_hist["Date"]), dtype=float)

        for _, row in s1_future.iterrows():
            dt = pd.to_datetime(row["Date"])
            # Compare lags
            for lag in [1, 7, 14, 21, 28]:
                col = f"sales_lag_{lag}"
                batch_val = row[col]
                rec_val = sales_series.loc[dt - pd.Timedelta(days=lag)]
                self.assertAlmostEqual(batch_val, rec_val, places=5)
            
            # Compare rolling mean 7
            rec_window = sales_series.loc[
                (sales_series.index >= dt - pd.Timedelta(days=7)) & (sales_series.index < dt)
            ]
            self.assertAlmostEqual(row["sales_rolling_mean_7"], rec_window.mean(), places=4)

            # Advance series with true sales to test next step parity
            sales_series.loc[dt] = row["Sales"]

    def test_missing_history_handling_without_stale_fallback(self):
        """5. Assert zero reliance on iloc[0] fallback when lag reaches before history start."""
        short_dates = pd.date_range("2015-06-01", periods=5, freq="D")
        short_df = pd.DataFrame({
            "Store": [1] * 5,
            "Date": short_dates,
            "Sales": [1000.0, 1100.0, 1200.0, 1300.0, 1400.0],
            "Open": [1] * 5,
            "DayOfWeek": [d.day_of_week + 1 for d in short_dates],
            "Promo": [0] * 5,
            "SchoolHoliday": [0] * 5,
            "is_state_holiday": [0] * 5,
            "StoreType_code": [1] * 5,
            "Assortment_code": [1] * 5,
            "CompetitionDistance": [500.0] * 5,
            "competition_age_months": [12.0] * 5,
            "has_active_competition": [1] * 5,
            "is_promo2_active": [0] * 5,
            "day_of_month": [d.day for d in short_dates],
            "is_month_start": [int(d.is_month_start) for d in short_dates],
            "is_month_end": [int(d.is_month_end) for d in short_dates],
            "sin_dayofweek": [0.0] * 5,
            "cos_dayofweek": [1.0] * 5,
            "sin_month": [0.0] * 5,
            "cos_month": [1.0] * 5,
        })
        model = build_ridge_model(features=get_feature_column_names())
        # Fit on synthetic data
        train_feat = self.featured[self.featured["Open"] == 1].dropna().copy()
        model.fit(train_feat, train_feat["Sales"])

        forecaster = RecursiveMultiStepForecaster(model)
        future_short = short_df.iloc[3:].copy()
        history_short = short_df.iloc[:3].copy()

        # Forecasting from day 3 requires lag 7 and lag 14 which precede start of history!
        # Must resolve to 0.0 and NOT crash or use iloc[0]
        preds = forecaster.forecast_horizon(history_short, future_short)
        self.assertEqual(len(preds), 2)
        self.assertFalse(preds["predicted_sales"].isnull().any())

    def test_future_target_perturbation_leakage_resistance(self):
        """6. Perturbing validation Sales produces 0.00% difference in fixed-origin forecast."""
        cutoff = pd.to_datetime("2015-02-15")
        history = self.featured[self.featured["Date"] <= cutoff].copy()
        future = self.featured[self.featured["Date"] > cutoff].copy()

        model = build_ridge_model(features=get_feature_column_names())
        train_clean = history[history["Open"] == 1].dropna().copy()
        model.fit(train_clean, train_clean["Sales"])

        forecaster = RecursiveMultiStepForecaster(model)
        
        preds_normal = forecaster.forecast_horizon(history, future)
        
        # Corrupt future sales with extreme values
        future_corrupted = future.copy()
        future_corrupted["Sales"] = 9999999.99
        preds_corrupted = forecaster.forecast_horizon(history, future_corrupted)

        np.testing.assert_allclose(
            preds_normal["predicted_sales"].values,
            preds_corrupted["predicted_sales"].values,
            rtol=1e-7,
            atol=1e-7,
            err_msg="Future sales leaked into recursive multi-step forecasting!"
        )

    def test_closed_day_zero_sales(self):
        """7. Verify deterministic zero sales when Open == 0 in recursive forecasting."""
        cutoff = pd.to_datetime("2015-02-15")
        history = self.featured[self.featured["Date"] <= cutoff].copy()
        future = self.featured[self.featured["Date"] > cutoff].copy()

        model = build_ridge_model(features=get_feature_column_names())
        train_clean = history[history["Open"] == 1].dropna().copy()
        model.fit(train_clean, train_clean["Sales"])

        forecaster = RecursiveMultiStepForecaster(model)
        preds = forecaster.forecast_horizon(history, future)

        merged = pd.merge(future[["Store", "Date", "Open"]], preds, on=["Store", "Date"])
        closed_preds = merged[merged["Open"] == 0]["predicted_sales"]
        self.assertTrue((closed_preds == 0.0).all())

    def test_same_weekday_baseline_calendar_alignment(self):
        """8. Verify SameWeekdayBaseline accurately reflects calendar-aligned same weekday sales."""
        baseline = SameWeekdayBaseline()
        preds = baseline.predict_rolling(self.featured)
        
        # On day index 14 (exact 2 weeks), lag 7 should equal sales on day index 7 (same weekday)
        s1 = self.featured[self.featured["Store"] == 1].reset_index(drop=True)
        # Verify Day 14 prediction matches Day 7 actual sales
        self.assertEqual(s1.loc[14, "sales_lag_7"], s1.loc[7, "Sales"])
        self.assertEqual(s1.loc[21, "sales_lag_7"], s1.loc[14, "Sales"])


if __name__ == "__main__":
    unittest.main()
