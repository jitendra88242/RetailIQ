"""
Unit tests for RetailIQ Data Validation.
"""

import datetime
import unittest
import pandas as pd
from retailiq.data.validation import validate_raw_data


class TestDataValidation(unittest.TestCase):
    def setUp(self):
        # Create minimal valid fixtures
        self.valid_train = pd.DataFrame({
            "Store": [1, 1, 2],
            "DayOfWeek": [1, 2, 1],
            "Date": pd.to_datetime(["2015-01-01", "2015-01-02", "2015-01-01"]),
            "Sales": [5000.0, 0.0, 6000.0],
            "Customers": [500.0, 0.0, 600.0],
            "Open": [1.0, 0.0, 1.0],
            "Promo": [1, 0, 1],
            "StateHoliday": ["0", "0", "0"],
            "SchoolHoliday": [0, 0, 0],
        })
        self.valid_store = pd.DataFrame({
            "Store": [1, 2],
            "StoreType": ["a", "c"],
            "Assortment": ["a", "c"],
            "CompetitionDistance": [500.0, 1200.0],
            "CompetitionOpenSinceMonth": [9.0, 11.0],
            "CompetitionOpenSinceYear": [2008.0, 2010.0],
            "Promo2": [0, 1],
            "Promo2SinceWeek": [None, 14.0],
            "Promo2SinceYear": [None, 2011.0],
            "PromoInterval": [None, "Jan,Apr,Jul,Oct"],
        })

    def test_valid_dataset_passes(self):
        report = validate_raw_data(self.valid_train, self.valid_store)
        self.assertTrue(report.is_valid)
        self.assertEqual(report.duplicate_store_date_count, 0)
        self.assertEqual(report.closed_store_days, 1)
        self.assertEqual(report.zero_sales_closed_days, 1)

    def test_duplicate_detection(self):
        # Introduce duplicate
        dup_train = pd.concat([self.valid_train, self.valid_train.iloc[[0]]], ignore_index=True)
        report = validate_raw_data(dup_train, self.valid_store)
        self.assertFalse(report.is_valid)
        self.assertEqual(report.duplicate_store_date_count, 1)

    def test_closed_store_with_sales_violation(self):
        # When Open == 0 but Sales > 0
        invalid_train = self.valid_train.copy()
        invalid_train.loc[1, "Sales"] = 450.0  # Open is 0.0 here
        report = validate_raw_data(invalid_train, self.valid_store)
        self.assertEqual(report.closed_store_days, 1)
        self.assertEqual(report.zero_sales_closed_days, 0)
        self.assertTrue(any("Open == 0 but Sales != 0" in a for a in report.anomalies))

    def test_negative_sales_violation(self):
        invalid_train = self.valid_train.copy()
        invalid_train.loc[0, "Sales"] = -100.0
        report = validate_raw_data(invalid_train, self.valid_store)
        self.assertFalse(report.is_valid)
        self.assertTrue(any("negative Sales" in a for a in report.anomalies))


if __name__ == "__main__":
    unittest.main()

