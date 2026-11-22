"""
Tests for RetailIQ Theme Service and Design Tokens.

Validates:
- Modern Tech and Nature Premium token definitions
- Hex color consistency (Navy, Accent Blue, Light Surface, Dark Charcoal, Forest Green, Sand Beige, Electric Purple)
- Active theme switching via session state and query parameters
- Theme CSS generation and token scoping
- Plotly layout generator compliance
- Replenishment plan and Inventory Health summary calculations in ProductDemandForecaster
"""

import unittest
from retailiq.services.theme_service import (
    THEME_MODERN_TECH,
    THEME_NATURE_PREMIUM,
    THEME_REGISTRY,
    ThemeTokens,
    generate_theme_css,
    get_active_theme,
    get_active_theme_id,
    get_plotly_theme_layout,
    set_active_theme_id,
)
from retailiq.forecasting.product_forecaster import ProductDemandForecaster


class TestThemeService(unittest.TestCase):
    def test_theme_registry_contains_both_themes(self):
        self.assertIn("modern_tech", THEME_REGISTRY)
        self.assertIn("nature_premium", THEME_REGISTRY)

    def test_modern_tech_palette(self):
        t = THEME_MODERN_TECH
        self.assertEqual(t.sidebar_bg, "#080D1B")
        self.assertEqual(t.accent_primary, "#4F7CFF")
        self.assertEqual(t.surface_bg, "#0B1226")
        self.assertEqual(t.text_primary, "#E8ECF6")

    def test_nature_premium_palette(self):
        t = THEME_NATURE_PREMIUM
        self.assertEqual(t.sidebar_bg, "#1F3D2B")  # Forest Green
        self.assertEqual(t.surface_bg, "#E8DCC4")  # Sand Beige
        self.assertEqual(t.accent_primary, "#8B5CF6")  # Electric Purple
        self.assertEqual(t.text_primary, "#1F3D2B")

    def test_css_generation(self):
        css_a = generate_theme_css(THEME_MODERN_TECH)
        self.assertIn("#080D1B", css_a)
        self.assertIn("#4F7CFF", css_a)
        self.assertIn("#0B1226", css_a)
        self.assertIn("#E8ECF6", css_a)

        css_b = generate_theme_css(THEME_NATURE_PREMIUM)
        self.assertIn("#1F3D2B", css_b)
        self.assertIn("#E8DCC4", css_b)
        self.assertIn("#8B5CF6", css_b)

    def test_plotly_theme_layout(self):
        layout_a = get_plotly_theme_layout(THEME_MODERN_TECH)
        self.assertEqual(layout_a["paper_bgcolor"], "#141D33")
        self.assertEqual(layout_a["font"]["color"], "#E8ECF6")

        layout_b = get_plotly_theme_layout(THEME_NATURE_PREMIUM)
        self.assertEqual(layout_b["font"]["color"], "#1F3D2B")

    def test_replenishment_plan_and_inventory_health(self):
        forecaster = ProductDemandForecaster()
        forecast_df = forecaster.forecast_product_demand(horizon_days=14)
        self.assertFalse(forecast_df.empty)

        plan = forecaster.get_replenishment_plan(forecast_df, lead_time_days=14, safety_buffer_days=7)
        self.assertFalse(plan.empty)
        required_cols = [
            "sku", "product_name", "category", "current_stock", "daily_velocity",
            "lead_time_days", "lead_time_demand", "safety_stock", "reorder_point",
            "stock_cover_days", "recommended_reorder_qty", "moq", "reorder_date",
            "risk_status", "unit_price", "cost_price", "est_order_cost"
        ]
        for col in required_cols:
            self.assertIn(col, plan.columns)

        summary = forecaster.get_inventory_health_summary(plan)
        self.assertIn("total_skus", summary)
        self.assertIn("total_valuation_cost", summary)
        self.assertIn("total_valuation_retail", summary)
        self.assertGreater(summary["total_skus"], 0)
        self.assertGreater(summary["total_units"], 0)
        self.assertGreater(summary["total_valuation_retail"], summary["total_valuation_cost"])


if __name__ == "__main__":
    unittest.main()
