"""
Unit tests for RetailIQ Forecasting Evaluation Metrics.
"""

import unittest
import numpy as np
from retailiq.evaluation.metrics import calculate_metrics


class TestMetrics(unittest.TestCase):
    def test_perfect_prediction(self):
        y_true = np.array([100.0, 200.0, 300.0])
        y_pred = np.array([100.0, 200.0, 300.0])
        metrics = calculate_metrics(y_true, y_pred)

        self.assertEqual(metrics["MAE"], 0.0)
        self.assertEqual(metrics["RMSE"], 0.0)
        self.assertEqual(metrics["WAPE"], 0.0)
        self.assertEqual(metrics["Accuracy"], 100.0)
        self.assertEqual(metrics["MAPE"], 0.0)
        self.assertEqual(metrics["RMSPE"], 0.0)
        self.assertEqual(metrics["R2"], 1.0)
        self.assertEqual(metrics["Bias"], 0.0)

    def test_known_error_values(self):
        y_true = np.array([100.0, 200.0])
        y_pred = np.array([110.0, 180.0])  # errors: +10, -20. Absolute errors: 10, 20
        # MAE: (10 + 20) / 2 = 15.0
        # RMSE: sqrt((100 + 400) / 2) = sqrt(250) ≈ 15.81
        # WAPE: 30 / 300 = 10.0%
        # Bias: (-10) / 2 = -5.0
        metrics = calculate_metrics(y_true, y_pred)
        self.assertEqual(metrics["MAE"], 15.0)
        self.assertAlmostEqual(metrics["RMSE"], 15.81, places=1)
        self.assertEqual(metrics["WAPE"], 10.0)
        self.assertEqual(metrics["Accuracy"], 90.0)
        self.assertEqual(metrics["Bias"], -5.0)

    def test_empty_input(self):
        metrics = calculate_metrics([], [])
        self.assertEqual(metrics, {})


if __name__ == "__main__":
    unittest.main()

