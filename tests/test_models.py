"""
Unit tests for RetailIQ Supervised Machine Learning Models and Persistence.
"""

import tempfile
import unittest
from pathlib import Path
import numpy as np
import pandas as pd
from retailiq.forecasting.models import (
    build_decision_tree_model,
    build_hist_gradient_boosting_model,
    build_ridge_model,
)
from retailiq.forecasting.persistence import load_forecaster, save_forecaster, validate_inference_features


class TestModelsAndPersistence(unittest.TestCase):
    def setUp(self):
        np.random.seed(42)
        n = 100
        self.features = ["feat1", "feat2"]
        self.X = pd.DataFrame({
            "feat1": np.random.randn(n),
            "feat2": np.random.randn(n) * 2,
        })
        self.y = self.X["feat1"] * 50 + self.X["feat2"] * 25 + 500

    def test_fit_and_predict(self):
        model = build_ridge_model(features=self.features)
        self.assertFalse(model.is_fitted)

        model.fit(self.X, self.y)
        self.assertTrue(model.is_fitted)

        preds = model.predict(self.X)
        self.assertEqual(len(preds), len(self.X))
        self.assertTrue((preds >= 0).all())

        metrics = model.evaluate(self.X, self.y)
        self.assertIn("MAE", metrics)
        self.assertGreater(metrics["R2"], 0.9)

    def test_persistence_roundtrip(self):
        model = build_decision_tree_model(features=self.features, max_depth=5)
        model.fit(self.X, self.y)
        original_preds = model.predict(self.X)

        with tempfile.TemporaryDirectory() as tmp_dir:
            model_path, meta_path = save_forecaster(model, models_dir=tmp_dir, model_id="test_tree")
            self.assertTrue(model_path.exists())
            self.assertTrue(meta_path.exists())

            # Load back
            loaded = load_forecaster("test_tree", models_dir=tmp_dir)
            self.assertEqual(loaded.name, model.name)
            self.assertEqual(loaded.features, self.features)
            loaded_preds = loaded.predict(self.X)
            np.testing.assert_allclose(original_preds, loaded_preds)

    def test_validate_inference_features(self):
        missing = validate_inference_features(self.X, ["feat1", "feat2", "missing_feat"])
        self.assertEqual(missing, ["missing_feat"])


if __name__ == "__main__":
    unittest.main()

