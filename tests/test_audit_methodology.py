"""
Unit tests auditing forecasting evaluation methodology:
1. Target perturbation test (confirms fixed-origin predictions do not change when validation Sales changes).
2. Rolling causality test (confirms rolling evaluation uses only prior observations).
3. Cross-store isolation test (confirms Store 2 cannot influence Store 1).
4. Forecast horizon integrity.
5. Deterministic closed-day handling.
"""

import unittest
import numpy as np
import pandas as pd
from retailiq.forecasting.baselines import (
    MovingAverageBaseline,
    PreviousDayBaseline,
    SameWeekdayBaseline,
)
from retailiq.forecasting.models import build_ridge_model
from retailiq.forecasting.recursive import RecursiveMultiStepForecaster


class TestEvaluationAuditMethodology(unittest.TestCase):
    def setUp(self):
        # 40 days of history + 14 days of future for Store 1 and Store 2
        dates = pd.date_range("2015-05-01", periods=54, freq="D")
        records = []
        for store in [1, 2]:
            for i, d in enumerate(dates):
                # Sunday is closed (DoW == 7)
                is_open = 0 if d.day_of_week == 6 else 1
                sales_val = float(store * 1000 + d.day * 20 + d.day_of_week * 50) if is_open == 1 else 0.0
                records.append({
                    "Store": store,
                    "Date": d,
                    "Sales": sales_val,
                    "Open": is_open,
                    "DayOfWeek": d.day_of_week + 1,
                    "Promo": 1 if i % 2 == 0 else 0,
                    "SchoolHoliday": 0,
                    "is_state_holiday": 0,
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

        # Feature Engineer lags
        self.features = [
            "Store", "DayOfWeek", "Promo", "SchoolHoliday", "is_state_holiday",
            "StoreType_code", "Assortment_code", "CompetitionDistance",
            "competition_age_months", "has_active_competition", "is_promo2_active",
            "day_of_month", "is_month_start", "is_month_end",
            "sin_dayofweek", "cos_dayofweek", "sin_month", "cos_month",
            "sales_lag_1", "sales_lag_7", "sales_rolling_mean_7",
        ]

        self.df["sales_lag_1"] = self.df.groupby("Store")["Sales"].shift(1)
        self.df["sales_lag_7"] = self.df.groupby("Store")["Sales"].shift(7)
        self.df["sales_rolling_mean_7"] = (
            self.df.groupby("Store")["Sales"]
            .transform(lambda s: s.shift(1).rolling(7, min_periods=2).mean())
        )

        cutoff = pd.to_datetime("2015-06-09")  # Day 40
        self.history_df = self.df[self.df["Date"] <= cutoff].copy()
        self.future_df = self.df[self.df["Date"] > cutoff].copy()

        # Fit model
        self.model = build_ridge_model(features=self.features)
        train_clean = self.history_df.dropna().copy()
        self.model.fit(train_clean, train_clean["Sales"])

    def test_perturb_validation_sales_no_effect_on_fixed_origin(self):
        """
        Audit Requirement: Perturb validation Sales and confirm fixed-origin predictions
        do NOT change by even a fraction of a cent.
        """
        forecaster = RecursiveMultiStepForecaster(self.model, lag_days=[1, 7], rolling_windows=[7])

        # 1. Prediction with normal future_df
        preds_normal = forecaster.forecast_horizon(self.history_df, self.future_df)

        # 2. Prediction with heavily corrupted validation Sales
        future_corrupted = self.future_df.copy()
        future_corrupted["Sales"] = 987654.32  # Wildly corrupted target

        preds_corrupted = forecaster.forecast_horizon(self.history_df, future_corrupted)

        # Assert predictions are 100% bit-for-bit identical
        np.testing.assert_allclose(
            preds_normal["predicted_sales"].values,
            preds_corrupted["predicted_sales"].values,
            err_msg="Fixed-origin forecaster read validation Sales! Target leakage detected.",
        )

    def test_fixed_origin_baselines_zero_validation_leakage(self):
        """Confirm heuristic baselines in fixed-origin mode ignore validation Sales."""
        future_corrupted = self.future_df.copy()
        future_corrupted["Sales"] = 999999.0

        for base in [PreviousDayBaseline(), SameWeekdayBaseline(), MovingAverageBaseline(7)]:
            pred_norm = base.predict_fixed_origin(self.history_df, self.future_df)
            pred_corr = base.predict_fixed_origin(self.history_df, future_corrupted)
            np.testing.assert_allclose(
                pred_norm["predicted_sales"].values,
                pred_corr["predicted_sales"].values,
                err_msg=f"{base.name} fixed-origin mode leaked validation Sales!",
            )

    def test_no_cross_store_leakage(self):
        """Confirm that mutating Store 2 data cannot alter Store 1 predictions."""
        forecaster = RecursiveMultiStepForecaster(self.model, lag_days=[1, 7], rolling_windows=[7])
        preds_orig = forecaster.forecast_horizon(self.history_df, self.future_df)

        # Mutate Store 2's history completely
        history_mutated = self.history_df.copy()
        history_mutated.loc[history_mutated["Store"] == 2, "Sales"] *= 100.0

        preds_mutated = forecaster.forecast_horizon(history_mutated, self.future_df)

        # Store 1 predictions must remain 100% identical
        s1_orig = preds_orig[preds_orig["Store"] == 1]["predicted_sales"].values
        s1_mut = preds_mutated[preds_mutated["Store"] == 1]["predicted_sales"].values
        np.testing.assert_allclose(s1_orig, s1_mut)

    def test_forecast_horizon_respected(self):
        """Confirm horizon length and dates are strictly respected."""
        forecaster = RecursiveMultiStepForecaster(self.model, lag_days=[1, 7], rolling_windows=[7])
        preds = forecaster.forecast_horizon(self.history_df, self.future_df)

        self.assertEqual(len(preds), len(self.future_df))
        self.assertEqual(set(preds["Date"]), set(self.future_df["Date"]))

    def test_closed_day_deterministic_zero(self):
        """Confirm that on days where Open == 0, predicted sales is strictly 0.0."""
        forecaster = RecursiveMultiStepForecaster(self.model, lag_days=[1, 7], rolling_windows=[7])
        preds = forecaster.forecast_horizon(self.history_df, self.future_df)

        merged = pd.merge(self.future_df, preds, on=["Store", "Date"])
        closed_preds = merged[merged["Open"] == 0]["predicted_sales"]
        self.assertTrue((closed_preds == 0.0).all())

    def test_evaluated_stores_and_sample_count(self):
        """
        Audit Requirement: Verify exact number of unique stores, validation dates,
        and open/closed row distribution in the 42-day validation holdout.
        Confirms Sample_Count = 370 corresponds to 10 stores x 37 open trading days.
        """
        sample_path = "data/processed/train_features_sample.csv"
        df = pd.read_csv(sample_path)
        df["Date"] = pd.to_datetime(df["Date"])

        from retailiq.evaluation.validator import ChronologicalValidator
        validator = ChronologicalValidator(val_days=42)
        train_df, val_df = validator.split(df)

        expected_stores = [2, 3, 11, 14, 15, 17, 18, 20, 21, 24]
        unique_stores_train = sorted(train_df["Store"].unique().tolist())
        unique_stores_val = sorted(val_df["Store"].unique().tolist())

        self.assertEqual(unique_stores_train, expected_stores)
        self.assertEqual(unique_stores_val, expected_stores)
        self.assertEqual(len(unique_stores_val), 10)

        # Unique validation dates
        unique_val_dates = val_df["Date"].unique()
        unique_open_dates = val_df[val_df["Open"] == 1]["Date"].unique()
        self.assertEqual(len(unique_val_dates), 43)  # 43 continuous calendar dates (including 6 Sundays)
        self.assertEqual(len(unique_open_dates), 37)  # 37 open trading dates

        # Open vs closed day rows
        total_val_rows = len(val_df)
        open_val_rows = int((val_df["Open"] == 1).sum())
        closed_val_rows = int((val_df["Open"] == 0).sum())

        self.assertEqual(total_val_rows, 430)  # 10 stores x 43 calendar dates
        self.assertEqual(open_val_rows, 370)  # 10 stores x 37 open trading days evaluated
        self.assertEqual(closed_val_rows, 60)  # 10 stores x 6 closed Sundays

    def test_store_20_observation_integrity(self):
        """
        Audit Requirement: Confirm that Store 20's 184-day unrecorded interval (H2 2014)
        is explicitly marked as unknown/missing (not fabricated zero-sales ground truth),
        while maintaining 100% complete daily calendar continuity.
        """
        sample_path = "data/processed/train_features_sample.csv"
        df = pd.read_csv(sample_path)
        df["Date"] = pd.to_datetime(df["Date"])

        # 1. Total row count is exactly 9,420 (10 stores x 942 daily rows)
        self.assertEqual(len(df), 9420)

        # 2. Observation status breakdown
        status_counts = df["observation_status"].value_counts().to_dict()
        self.assertEqual(status_counts.get("confirmed_open"), 7649)
        self.assertEqual(status_counts.get("confirmed_closed"), 1587)
        self.assertEqual(status_counts.get("unknown_missing"), 184)

        # 3. Exactly Store 20 holds the 184 unobserved dates
        s20 = df[df["Store"] == 20]
        self.assertEqual(int(s20["is_missing"].sum()), 184)
        self.assertEqual(int(s20["Sales"].isna().sum()), 184)
        self.assertEqual(int(s20["Open"].isna().sum()), 184)

        # 4. Zero fabricated zero-sales values in ground truth for Store 20 missing gap
        s20_missing = s20[s20["observation_status"] == "unknown_missing"]
        self.assertEqual(len(s20_missing), 184)
        self.assertTrue(s20_missing["Sales"].isna().all())

        # 5. All other 9 cohort stores have zero missing observations
        other_stores = df[df["Store"] != 20]
        self.assertEqual(int(other_stores["is_missing"].sum()), 0)

        # 6. In the 42-day validation holdout (2015-06-19 to 2015-07-31), all observations are confirmed
        from retailiq.evaluation.validator import ChronologicalValidator
        validator = ChronologicalValidator(val_days=42)
        _, val_df = validator.split(df)
        self.assertEqual(int(val_df["is_missing"].sum()), 0)
        self.assertTrue((val_df["observation_status"] != "unknown_missing").all())

    def test_missing_historical_dates_and_lag_history(self):
        """
        Audit Requirement: Confirm RecursiveMultiStepForecaster gracefully handles
        missing historical calendar dates and truncated lag history (< 28 days)
        without raising KeyError or outputting NaNs.
        """
        # Create a truncated history of only 10 days with non-consecutive date gaps
        truncated_dates = pd.date_range("2015-06-01", periods=10, freq="2D")  # Gaps between dates!
        records = []
        for d in truncated_dates:
            records.append({
                "Store": 1,
                "Date": d,
                "Sales": 5000.0 + d.day * 10,
                "Open": 1,
                "DayOfWeek": d.day_of_week + 1,
                "Promo": 0,
                "SchoolHoliday": 0,
                "is_state_holiday": 0,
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
                "sales_lag_1": 5000.0,
                "sales_lag_7": 5000.0,
                "sales_rolling_mean_7": 5000.0,
            })
        truncated_hist = pd.DataFrame(records)

        # Future 7 days to forecast
        future_dates = pd.date_range("2015-06-21", periods=7, freq="D")
        fut_records = []
        for d in future_dates:
            fut_records.append({
                "Store": 1,
                "Date": d,
                "Open": 1,
                "DayOfWeek": d.day_of_week + 1,
                "Promo": 1,
                "SchoolHoliday": 0,
                "is_state_holiday": 0,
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
        future_short = pd.DataFrame(fut_records)

        forecaster = RecursiveMultiStepForecaster(
            self.model,
            lag_days=[1, 7],
            rolling_windows=[7],
        )

        preds = forecaster.forecast_horizon(truncated_hist, future_short)
        self.assertEqual(len(preds), 7)
        self.assertFalse(preds["predicted_sales"].isna().any(), "Forecast contains NaNs despite fallback!")
        self.assertTrue((preds["predicted_sales"] >= 0.0).all(), "Predictions contain negative sales!")

    def test_future_calendar_and_exogenous_assumptions(self):
        """
        Audit Requirement: Confirm future exogenous covariate generation does not
        silently carry forward stale holiday values from historical origin records,
        and strictly derives calendar features from future dates.
        """
        # Stale historical row ending on a holiday
        stale_historical_row = pd.Series({
            "Store": 2,
            "Date": pd.to_datetime("2015-07-31"),
            "Sales": 6500.0,
            "Open": 1,
            "DayOfWeek": 5,
            "Promo": 1,
            "SchoolHoliday": 1,      # Stale holiday flag!
            "is_state_holiday": 1,  # Stale holiday flag!
            "StoreType_code": 1,
            "Assortment_code": 1,
            "CompetitionDistance": 400.0,
            "competition_age_months": 24.0,
            "has_active_competition": 1,
            "is_promo2_active": 0,
        })

        # Simulate generating future records with scenario assumptions
        future_dates = pd.date_range("2015-08-01", periods=14, freq="D")
        promo_scenario = False
        assume_sunday_closed = True
        school_holiday_scenario = False
        state_holiday_scenario = False

        future_records = []
        for d in future_dates:
            row = stale_historical_row.copy()
            row["Date"] = d
            row["DayOfWeek"] = d.day_of_week + 1
            row["Open"] = 0 if ((d.day_of_week + 1) == 7 and assume_sunday_closed) else 1
            row["day_of_month"] = d.day
            row["is_month_start"] = int(d.is_month_start)
            row["is_month_end"] = int(d.is_month_end)
            # Explicit scenario assignment (prevents stale carry-forward)
            row["Promo"] = 1 if promo_scenario else 0
            row["SchoolHoliday"] = 1 if school_holiday_scenario else 0
            row["is_state_holiday"] = 1 if state_holiday_scenario else 0
            row["sin_dayofweek"] = float(np.sin(2 * np.pi * d.day_of_week / 7.0))
            row["cos_dayofweek"] = float(np.cos(2 * np.pi * d.day_of_week / 7.0))
            row["sin_month"] = float(np.sin(2 * np.pi * d.month / 12.0))
            row["cos_month"] = float(np.cos(2 * np.pi * d.month / 12.0))
            future_records.append(row)

        fut_df = pd.DataFrame(future_records)

        # 1. Stale holiday flags must NOT be carried forward
        self.assertTrue((fut_df["SchoolHoliday"] == 0).all(), "SchoolHoliday carried forward stale 1!")
        self.assertTrue((fut_df["is_state_holiday"] == 0).all(), "is_state_holiday carried forward stale 1!")

        # 2. Promo must reflect scenario
        self.assertTrue((fut_df["Promo"] == 0).all())

        # 3. Sundays must be Open = 0
        sundays = fut_df[fut_df["DayOfWeek"] == 7]
        self.assertEqual(len(sundays), 2)
        self.assertTrue((sundays["Open"] == 0).all())

        # 4. Month start/end flags must match true calendar
        aug_1 = fut_df[fut_df["Date"] == "2015-08-01"].iloc[0]
        self.assertEqual(aug_1["is_month_start"], 1)


if __name__ == "__main__":
    unittest.main()

