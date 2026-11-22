"""
Unit tests for RetailIQ Data Cleaner.
"""

import datetime
import unittest
import numpy as np
import pandas as pd
from retailiq.preprocessing.cleaner import DataCleaner


class TestDataCleaner(unittest.TestCase):
    def setUp(self):
        self.cleaner = DataCleaner()
        self.sample_df = pd.DataFrame({
            "Store": [1, 2],
            "Date": pd.to_datetime(["2015-05-15", "2015-06-20"]),
            "Open": [1, 0],
            "Sales": [5000.0, 0.0],
            "StateHoliday": ["0", "a"],
            "StoreType": ["a", "d"],
            "Assortment": ["a", "c"],
            "CompetitionDistance": [500.0, np.nan],
            "CompetitionOpenSinceMonth": [3.0, np.nan],
            "CompetitionOpenSinceYear": [2014.0, np.nan],
            "Promo2": [1, 0],
            "Promo2SinceWeek": [10.0, np.nan],
            "Promo2SinceYear": [2015.0, np.nan],
            "PromoInterval": ["Mar,Jun,Sept,Dec", np.nan],
        })

    def test_fit_transform_imputation(self):
        cleaned = self.cleaner.fit_transform(self.sample_df)
        # Verify missing CompetitionDistance was imputed
        self.assertFalse(cleaned["CompetitionDistance"].isnull().any())
        self.assertEqual(cleaned.loc[1, "CompetitionDistance"], 500.0)

    def test_state_holiday_clean(self):
        cleaned = self.cleaner.transform(self.sample_df)
        self.assertEqual(cleaned.loc[0, "is_state_holiday"], 0)
        self.assertEqual(cleaned.loc[1, "is_state_holiday"], 1)

    def test_competition_age(self):
        cleaned = self.cleaner.transform(self.sample_df)
        self.assertIn("competition_age_months", cleaned.columns)
        # Store 1: Date is 2015-05, opened 2014-03 -> 12 * 1 + (5 - 3) = 14 months
        self.assertEqual(cleaned.loc[0, "competition_age_months"], 14.0)
        self.assertEqual(cleaned.loc[0, "has_active_competition"], 1)
        # Store 2: No competition date -> 0
        self.assertEqual(cleaned.loc[1, "competition_age_months"], 0.0)
        self.assertEqual(cleaned.loc[1, "has_active_competition"], 0)

    def test_filter_closed(self):
        filtered = self.cleaner.transform(self.sample_df, filter_closed=True)
        self.assertEqual(len(filtered), 1)
        self.assertEqual(filtered.iloc[0]["Store"], 1)


if __name__ == "__main__":
    unittest.main()

