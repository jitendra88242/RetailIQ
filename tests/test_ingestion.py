"""
Unit tests for RetailIQ Data Ingestion.
"""

import unittest
import pandas as pd
from retailiq.data.ingestion import load_store_data, load_train_data, merge_train_store


class TestDataIngestion(unittest.TestCase):
    def test_load_store_data(self):
        store_df = load_store_data()
        self.assertFalse(store_df.empty)
        self.assertEqual(len(store_df), 1115)
        self.assertIn("Store", store_df.columns)
        self.assertIn("StoreType", store_df.columns)
        self.assertIn("CompetitionDistance", store_df.columns)

    def test_load_train_sample(self):
        train_df = load_train_data(nrows=500)
        self.assertEqual(len(train_df), 500)
        self.assertIn("Date", train_df.columns)
        self.assertTrue(pd.api.types.is_datetime64_any_dtype(train_df["Date"]))
        self.assertIn("Sales", train_df.columns)
        self.assertIn("Open", train_df.columns)

    def test_merge_train_store(self):
        train_df = load_train_data(nrows=100)
        store_df = load_store_data()
        merged = merge_train_store(train_df, store_df)
        self.assertEqual(len(merged), 100)
        self.assertIn("StoreType", merged.columns)
        self.assertIn("Assortment", merged.columns)


if __name__ == "__main__":
    unittest.main()

