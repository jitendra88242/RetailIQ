"""
Unit tests for RetailIQ Heuristic Baselines.
"""

import unittest
import numpy as np
import pandas as pd
from retailiq.forecasting.baselines import (
    MovingAverageBaseline,
    PreviousDayBaseline,
    SameWeekdayBaseline,
)


class TestBaselines(unittest.TestCase):
    def setUp(self):
        dates = pd.date_range("2015-01-01", periods=14, freq="D")
        self.df = pd.DataFrame({
            "Store": [1] * 14,
            "Date": dates,
            "Sales": [10.0 * (i + 1) for i in range(14)],  # 10, 20, 30... 140
            "Open": [1] * 14,
            "DayOfWeek": [(d.day_of_week + 1) for d in dates],
        })
        self.df["sales_lag_1"] = self.df["Sales"].shift(1)
        self.df["sales_lag_7"] = self.df["Sales"].shift(7)
        self.df["sales_rolling_mean_7"] = self.df["Sales"].shift(1).rolling(7).mean()

        self.history_df = self.df.iloc[:7].copy()
        self.future_df = self.df.iloc[7:].copy()

    def test_previous_day_baseline_rolling(self):
        baseline = PreviousDayBaseline()
        preds = baseline.predict_rolling(self.df)
        self.assertTrue(np.isnan(preds[0]))
        self.assertEqual(preds[1], 10.0)
        self.assertEqual(preds[13], 130.0)

    def test_same_weekday_baseline_rolling(self):
        baseline = SameWeekdayBaseline()
        preds = baseline.predict_rolling(self.df)
        self.assertTrue(np.isnan(preds[6]))
        self.assertEqual(preds[7], 10.0)  # Day 7 predicted by Day 0
        self.assertEqual(preds[13], 70.0)  # Day 13 predicted by Day 6

    def test_moving_average_baseline_rolling(self):
        baseline = MovingAverageBaseline(window=7)
        preds = baseline.predict_rolling(self.df)
        self.assertTrue(np.isnan(preds[0]))
        # Day 7: mean of 10..70 = 280 / 7 = 40.0
        self.assertEqual(preds[7], 40.0)

    def test_fixed_origin_prediction(self):
        base_prev = PreviousDayBaseline()
        pred_prev = base_prev.predict_fixed_origin(self.history_df, self.future_df)
        self.assertEqual(len(pred_prev), len(self.future_df))
        # Last sales in history_df was Day 6 (Sales=70)
        self.assertTrue((pred_prev["predicted_sales"] == 70.0).all())

        base_dow = SameWeekdayBaseline()
        pred_dow = base_dow.predict_fixed_origin(self.history_df, self.future_df)
        self.assertEqual(len(pred_dow), len(self.future_df))

    def test_evaluate_modes(self):
        baseline = PreviousDayBaseline()
        roll_res = baseline.evaluate_rolling(self.df)
        self.assertIn("MAE", roll_res)
        self.assertEqual(roll_res["Evaluation_Mode"], "Rolling 1-Step (Daily Actuals)")

        fixed_res = baseline.evaluate_fixed_origin(self.history_df, self.future_df)
        self.assertIn("MAE", fixed_res)
        self.assertEqual(fixed_res["Evaluation_Mode"], "Fixed-Origin Multi-Step")


if __name__ == "__main__":
    unittest.main()
