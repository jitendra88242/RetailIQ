"""
Unit tests for RetailIQ Currency Service and Product Demand Forecaster.
"""

import unittest
import pandas as pd
from retailiq.forecasting.product_forecaster import ProductDemandForecaster
from retailiq.services.currency import (
    BASE_CURRENCY,
    EXCHANGE_RATES,
    convert_currency,
    format_currency,
    get_exchange_rate_disclosure,
)


class TestCurrencyService(unittest.TestCase):
    def test_base_currency_identity(self):
        """Converting within EUR should return identical value."""
        val = 1500.50
        conv = convert_currency(val, from_currency="EUR", to_currency="EUR")
        self.assertAlmostEqual(conv, val, places=2)

    def test_numerical_conversion_rates(self):
        """Confirm actual numerical multiplication by benchmark exchange rates."""
        base_eur = 100.0
        # USD: 100 * 1.1214 = 112.14
        usd = convert_currency(base_eur, from_currency="EUR", to_currency="USD")
        self.assertAlmostEqual(usd, 112.14, places=2)

        # GBP: 100 * 0.8355 = 83.55
        gbp = convert_currency(base_eur, from_currency="EUR", to_currency="GBP")
        self.assertAlmostEqual(gbp, 83.55, places=2)

        # INR: 100 * 105.3315 = 10533.15
        inr = convert_currency(base_eur, from_currency="EUR", to_currency="INR")
        self.assertAlmostEqual(inr, 10533.15, places=2)

    def test_roundtrip_conversion(self):
        """Converting EUR -> USD -> EUR should preserve original value."""
        orig = 4850.75
        to_usd = convert_currency(orig, from_currency="EUR", to_currency="USD")
        back_eur = convert_currency(to_usd, from_currency="USD", to_currency="EUR")
        self.assertAlmostEqual(orig, back_eur, places=4)

    def test_format_currency_symbols(self):
        """Verify proper symbols and decimals."""
        val = 1250.50
        self.assertEqual(format_currency(val, to_currency="EUR"), "€1,250.50")
        self.assertTrue(format_currency(val, to_currency="USD").startswith("$"))
        self.assertTrue(format_currency(val, to_currency="GBP").startswith("£"))
        self.assertTrue(format_currency(val, to_currency="INR").startswith("₹"))

    def test_compact_formatting(self):
        """Verify millions and thousands compact notation."""
        large_val = 1_500_000.0  # EUR
        formatted_m = format_currency(large_val, to_currency="EUR", compact=True, decimals=1)
        self.assertEqual(formatted_m, "€1.5M")

        k_val = 25_400.0
        formatted_k = format_currency(k_val, to_currency="EUR", compact=True, decimals=1)
        self.assertEqual(formatted_k, "€25.4K")

    def test_invalid_currency_raises(self):
        """Unsupported currency codes should raise ValueError."""
        with self.assertRaises(ValueError):
            convert_currency(100.0, from_currency="XYZ")
        with self.assertRaises(ValueError):
            convert_currency(100.0, to_currency="ABC")

    def test_disclosure_string(self):
        """Disclosure string must disclose ECB and effective date."""
        disc = get_exchange_rate_disclosure()
        self.assertIn("ECB", disc)
        self.assertIn("November 10, 2026", disc)
        self.assertIn("1.1214", disc)


class TestProductDemandForecaster(unittest.TestCase):
    def setUp(self):
        self.forecaster = ProductDemandForecaster()

    def test_catalog_loaded(self):
        """Verify catalog reference contains valid SKUs and prices."""
        cat = self.forecaster.catalog
        self.assertGreaterEqual(len(cat), 20)
        self.assertIn("sku", cat.columns)
        self.assertIn("unit_price", cat.columns)
        self.assertTrue((cat["unit_price"] > 0).all())

    def test_forecast_horizon_and_schema(self):
        """Verify forecast output has exact expected columns and non-negative predictions."""
        for horizon in [7, 14]:
            fcst = self.forecaster.forecast_product_demand(horizon_days=horizon)
            expected_cols = {"Date", "sku", "product_name", "category", "predicted_units", "unit_price", "expected_revenue"}
            self.assertTrue(expected_cols.issubset(set(fcst.columns)))
            self.assertEqual(fcst["Date"].nunique(), horizon)
            self.assertTrue((fcst["predicted_units"] >= 0).all())
            self.assertTrue((fcst["expected_revenue"] >= 0.0).all())

    def test_category_and_sku_filtering(self):
        """Verify filtering by category and single SKU narrows the forecast slice."""
        categories = self.forecaster.get_categories()
        first_cat = categories[0]
        fcst_cat = self.forecaster.forecast_product_demand(horizon_days=7, category_filter=first_cat)
        self.assertTrue((fcst_cat["category"] == first_cat).all())

        # Single SKU filter
        single_sku = fcst_cat["sku"].iloc[0]
        fcst_sku = self.forecaster.forecast_product_demand(horizon_days=7, sku_filter=single_sku)
        self.assertEqual(fcst_sku["sku"].nunique(), 1)
        self.assertEqual(fcst_sku["sku"].iloc[0], single_sku)

    def test_top_demand_and_momentum(self):
        """Verify top demand ranking and momentum computation."""
        fcst = self.forecaster.forecast_product_demand(horizon_days=14)
        top_df = self.forecaster.get_top_demand_products(fcst, top_n=5)
        self.assertLessEqual(len(top_df), 5)
        self.assertIn("total_predicted_units", top_df.columns)
        # Check sort order descending
        self.assertTrue(top_df["total_predicted_units"].is_monotonic_decreasing)

        accel, decel = self.forecaster.get_demand_momentum(fcst)
        self.assertIsInstance(accel, pd.DataFrame)
        self.assertIsInstance(decel, pd.DataFrame)

    def test_replenishment_recommendations(self):
        """Verify replenishment advice computes valid risk levels and reorder quantities."""
        fcst = self.forecaster.forecast_product_demand(horizon_days=14)
        recs = self.forecaster.get_replenishment_recommendations(fcst)
        self.assertIn("stock_cover_days", recs.columns)
        self.assertIn("reorder_qty", recs.columns)
        self.assertIn("risk_level", recs.columns)
        self.assertTrue((recs["reorder_qty"] >= 0).all())


if __name__ == "__main__":
    unittest.main()

