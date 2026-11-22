"""
Unit tests for RetailIQ Dashboard Service and Data Generation.
"""

import datetime
import unittest
import pandas as pd
from retailiq.data.demo_data import generate_synthetic_transactions
from retailiq.services.dashboard_service import DashboardService


class TestDashboardService(unittest.TestCase):
    def test_generate_synthetic_transactions(self):
        df = generate_synthetic_transactions(
            start_date=datetime.date(2026, 10, 1),
            end_date=datetime.date(2026, 10, 31),
            seed=123,
        )
        self.assertFalse(df.empty)
        self.assertIn("order_id", df.columns)
        self.assertIn("net_sales", df.columns)
        self.assertIn("profit", df.columns)
        self.assertIn("channel", df.columns)
        self.assertIn("category", df.columns)
        self.assertTrue(df["is_demo"].all())
        self.assertGreaterEqual(df["date"].min(), datetime.date(2026, 10, 1))
        self.assertLessEqual(df["date"].max(), datetime.date(2026, 10, 31))

    def test_dashboard_service_kpis(self):
        service = DashboardService()
        min_date, max_date = service.get_date_bounds()
        self.assertLess(min_date, max_date)

        # Filter 30-day window
        start_date = max_date - datetime.timedelta(days=29)
        current_df, prior_df = service.filter_dataset(start_date=start_date, end_date=max_date)
        self.assertFalse(current_df.empty)
        self.assertFalse(prior_df.empty)

        kpis = service.calculate_kpis(current_df, prior_df)
        self.assertGreater(kpis["total_revenue"], 0)
        self.assertGreater(kpis["total_orders"], 0)
        self.assertGreater(kpis["average_order_value"], 0)
        self.assertTrue(0 < kpis["gross_margin_pct"] < 100)
        self.assertIsNotNone(kpis["revenue_change_pct"])

    def test_dashboard_service_aggregations(self):
        service = DashboardService()
        min_date, max_date = service.get_date_bounds()
        start_date = max_date - datetime.timedelta(days=14)
        current_df, _ = service.filter_dataset(start_date=start_date, end_date=max_date)

        # Trend
        trend = service.get_sales_trend(current_df)
        self.assertFalse(trend.empty)
        self.assertIn("ma_7d", trend.columns)
        self.assertEqual(len(trend), 15)

        # Categories
        categories = service.get_category_performance(current_df)
        self.assertFalse(categories.empty)
        self.assertTrue(set(categories["category"].unique()).issubset(set(service.get_available_categories())))
        self.assertAlmostEqual(categories["share_pct"].sum(), 100.0, places=0)

        # Top Products
        top_prods = service.get_top_products(current_df, top_n=5)
        self.assertLessEqual(len(top_prods), 5)
        self.assertIn("sku", top_prods.columns)

        # Recent Transactions
        recent_tx = service.get_recent_transactions(current_df, limit=5)
        self.assertLessEqual(len(recent_tx), 5)
        self.assertIn("formatted_time", recent_tx.columns)

    def test_empty_filter_handling(self):
        service = DashboardService()
        current_df, prior_df = service.filter_dataset(
            start_date=datetime.date(2026, 1, 1),
            end_date=datetime.date(2026, 1, 2),
            channels=["NonExistentChannel"],
        )
        self.assertTrue(current_df.empty)
        self.assertTrue(prior_df.empty)

        kpis = service.calculate_kpis(current_df, prior_df)
        self.assertEqual(kpis["total_revenue"], 0.0)
        self.assertEqual(kpis["total_orders"], 0)
        self.assertIsNone(kpis["revenue_change_pct"])

        trend = service.get_sales_trend(current_df)
        self.assertTrue(trend.empty)

        categories = service.get_category_performance(current_df)
        self.assertTrue(categories.empty)


if __name__ == "__main__":
    unittest.main()
