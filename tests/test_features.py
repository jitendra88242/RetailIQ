"""
Unit tests for RetailIQ Feature Engineering and Target Leakage Prevention.
"""

import unittest
import numpy as np
import pandas as pd
from retailiq.features.engineer import FeatureEngineer, get_feature_column_names


class TestFeatureEngineer(unittest.TestCase):
    def setUp(self):
        # 10 days of synthetic data for Store 1 and Store 2
        dates = pd.date_range("2015-01-01", periods=10, freq="D")
        records = []
        for store in [1, 2]:
            for i, d in enumerate(dates):
                # Sales for Store 1: 100, 110, 120...; Store 2: 200, 210, 220...
                sales_val = float(store * 100 + i * 10)
                records.append({
                    "Store": store,
                    "Date": d,
                    "Sales": sales_val,
                })
        self.df = pd.DataFrame(records)

    def test_leakage_safe_lag_and_rolling(self):
        fe = FeatureEngineer(lag_days=[1, 2], rolling_windows=[3])
        featured = fe.create_features(self.df)

        store1 = featured[featured["Store"] == 1].reset_index(drop=True)

        # Day 0: Sales = 100. lag_1 must be NaN
        self.assertTrue(np.isnan(store1.loc[0, "sales_lag_1"]))

        # Day 1: Sales = 110. lag_1 must be 100.0 (Day 0 sales)
        self.assertEqual(store1.loc[1, "sales_lag_1"], 100.0)

        # Day 2: Sales = 120. lag_1 must be 110.0, lag_2 must be 100.0
        self.assertEqual(store1.loc[2, "sales_lag_1"], 110.0)
        self.assertEqual(store1.loc[2, "sales_lag_2"], 100.0)

        # Day 3: Sales = 130.
        # Rolling window 3 over shift(1) should contain Sales from Day 0 (100), Day 1 (110), Day 2 (120)
        # Mean = (100 + 110 + 120) / 3 = 110.0
        # It must NOT contain Day 3 sales (130)!
        self.assertEqual(store1.loc[3, "sales_rolling_mean_3"], 110.0)

    def test_perturbation_leakage_check(self):
        """
        Critical Leakage Verification:
        If we perturb Sales on day t, features for day t MUST NOT CHANGE.
        Only features for day t+1 and later should change.
        """
        fe = FeatureEngineer(lag_days=[1], rolling_windows=[3])
        featured_orig = fe.create_features(self.df)

        # Modify day 5 sales from 150 to 9999
        df_perturbed = self.df.copy()
        idx_to_modify = df_perturbed[(df_perturbed["Store"] == 1) & (df_perturbed["Date"] == "2015-01-06")].index[0]
        df_perturbed.loc[idx_to_modify, "Sales"] = 9999.0

        featured_pert = fe.create_features(df_perturbed)

        store1_orig = featured_orig[featured_orig["Store"] == 1].reset_index(drop=True)
        store1_pert = featured_pert[featured_pert["Store"] == 1].reset_index(drop=True)

        # Row 5 (the perturbed day itself): lag_1 and rolling_mean_3 MUST BE EXACTLY IDENTICAL
        self.assertEqual(store1_orig.loc[5, "sales_lag_1"], store1_pert.loc[5, "sales_lag_1"])
        self.assertEqual(store1_orig.loc[5, "sales_rolling_mean_3"], store1_pert.loc[5, "sales_rolling_mean_3"])

        # Row 6 (day after perturbed day): lag_1 MUST reflect the change
        self.assertNotEqual(store1_orig.loc[6, "sales_lag_1"], store1_pert.loc[6, "sales_lag_1"])
        self.assertEqual(store1_pert.loc[6, "sales_lag_1"], 9999.0)

    def test_store_isolation(self):
        """Features for Store 2 must never use values from Store 1."""
        fe = FeatureEngineer(lag_days=[1])
        featured = fe.create_features(self.df)

        store2 = featured[featured["Store"] == 2].reset_index(drop=True)
        # Store 2 Day 0 lag_1 must be NaN (not Store 1 Day 9!)
        self.assertTrue(np.isnan(store2.loc[0, "sales_lag_1"]))


if __name__ == "__main__":
    unittest.main()

