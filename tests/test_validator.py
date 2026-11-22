"""
Unit tests for RetailIQ Chronological Validation and Splitting.
"""

import unittest
import pandas as pd
from retailiq.evaluation.validator import ChronologicalValidator


class TestChronologicalValidator(unittest.TestCase):
    def setUp(self):
        dates = pd.date_range("2015-01-01", periods=100, freq="D")
        self.df = pd.DataFrame({
            "Store": [1] * 100,
            "Date": dates,
            "Sales": [5000.0 + i * 10 for i in range(100)],
            "Open": [1] * 100,
            "DayOfWeek": [(d.day_of_week + 1) for d in dates],
            "Promo": [1 if i % 2 == 0 else 0 for i in range(100)],
            "SchoolHoliday": [0] * 100,
            "is_state_holiday": [0] * 100,
            "StoreType_code": [1] * 100,
            "Assortment_code": [1] * 100,
            "CompetitionDistance": [500.0] * 100,
            "competition_age_months": [12.0] * 100,
            "has_active_competition": [1] * 100,
            "is_promo2_active": [0] * 100,
            "day_of_month": [d.day for d in dates],
            "is_month_start": [0] * 100,
            "is_month_end": [0] * 100,
            "sin_dayofweek": [0.0] * 100,
            "cos_dayofweek": [1.0] * 100,
            "sin_month": [0.0] * 100,
            "cos_month": [1.0] * 100,
            "sales_lag_1": [5000.0] * 100,
            "sales_lag_7": [5000.0] * 100,
            "sales_rolling_mean_7": [5000.0] * 100,
        })

    def test_strict_chronological_split(self):
        validator = ChronologicalValidator(val_days=20)
        train_df, val_df = validator.split(self.df)

        self.assertEqual(len(train_df) + len(val_df), len(self.df))
        self.assertEqual(len(val_df), 21)  # cutoff inclusive

        # Verify zero temporal overlap
        max_train_date = train_df["Date"].max()
        min_val_date = val_df["Date"].min()
        self.assertLess(max_train_date, min_val_date)

    def test_run_rolling_benchmark(self):
        validator = ChronologicalValidator(val_days=20)
        train_df, val_df = validator.split(self.df)
        leaderboard = validator.run_rolling_benchmark(
            train_df,
            val_df,
            features=["Store", "DayOfWeek", "Promo", "sales_lag_1", "sales_lag_7", "sales_rolling_mean_7"],
        )
        self.assertFalse(leaderboard.empty)
        self.assertIn("Model", leaderboard.columns)
        self.assertIn("MAE", leaderboard.columns)
        self.assertIn("WAPE", leaderboard.columns)
        self.assertEqual(leaderboard["Evaluation_Mode"].iloc[0], "Rolling 1-Step (Daily Actuals)")


if __name__ == "__main__":
    unittest.main()
