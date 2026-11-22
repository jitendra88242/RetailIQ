"""
Unit tests for INT395 Academic Syllabus Lab.
"""

from __future__ import annotations

import unittest
import numpy as np
import pandas as pd

from retailiq.evaluation.syllabus_lab import (
    detect_outliers_iqr,
    compute_pca_reduction,
    select_features_mutual_info,
    train_syllabus_classifiers,
    build_stacking_forecaster,
    run_grid_search_tuning,
    train_syllabus_regressors,
    compute_model_learning_curve,
)


class TestSyllabusLab(unittest.TestCase):
    def setUp(self):
        np.random.seed(42)
        n = 100
        self.X = pd.DataFrame({
            "f1": np.random.normal(10, 2, n),
            "f2": np.random.normal(50, 10, n),
            "f3": np.random.uniform(0, 1, n),
            "f4": np.random.choice([0, 1], n),
        })
        self.y_reg = self.X["f1"] * 2.5 + self.X["f2"] * 0.5 + np.random.normal(0, 1, n)
        self.y_clf = (self.y_reg > self.y_reg.median()).astype(int)

    def test_outlier_detection_iqr(self):
        s = pd.Series([10.0, 12.0, 11.0, 10.5, 11.5, 100.0, -50.0])
        mask, lb, ub = detect_outliers_iqr(s)
        self.assertTrue(mask.iloc[5])  # 100 is outlier
        self.assertTrue(mask.iloc[6])  # -50 is outlier
        self.assertFalse(mask.iloc[0])

    def test_pca_reduction(self):
        X_pca, exp_var = compute_pca_reduction(self.X, n_components=2)
        self.assertEqual(X_pca.shape, (100, 2))
        self.assertEqual(len(exp_var), 2)
        self.assertGreater(exp_var.sum(), 0.3)

    def test_mutual_info_feature_selection(self):
        top_k = select_features_mutual_info(self.X, self.y_reg, top_k=2)
        self.assertEqual(len(top_k), 2)
        self.assertIn("f1", top_k)

    def test_train_syllabus_classifiers(self):
        fitted = train_syllabus_classifiers(self.X, self.y_clf)
        expected = ["LogisticRegression", "KNN", "DecisionTree", "SVM", "NaiveBayes", "Perceptron"]
        for name in expected:
            self.assertIn(name, fitted)
            preds = fitted[name].predict(self.X)
            self.assertEqual(len(preds), 100)

    def test_stacking_forecaster(self):
        stacker = build_stacking_forecaster()
        stacker.fit(self.X, self.y_reg)
        preds = stacker.predict(self.X)
        self.assertEqual(len(preds), 100)
        self.assertFalse(np.isnan(preds).any())

    def test_grid_search_tuning(self):
        res = run_grid_search_tuning(self.X, self.y_reg)
        self.assertIn("best_param", res)
        self.assertIn("best_mae", res)
        self.assertGreater(res["best_mae"], 0.0)

    def test_train_syllabus_regressors(self):
        fitted = train_syllabus_regressors(self.X, self.y_reg)
        expected = ["LinearRegression", "Polynomial_d2", "Ridge", "Lasso", "SVR", "RANSAC", "DecisionTree", "RandomForest"]
        for name in expected:
            self.assertIn(name, fitted)
            preds = fitted[name].predict(self.X)
            self.assertEqual(len(preds), 100)

    def test_learning_curve(self):
        from sklearn.linear_model import Ridge
        res = compute_model_learning_curve(Ridge(alpha=10.0), self.X, self.y_reg)
        self.assertIn("train_sizes", res)
        self.assertIn("train_mae", res)
        self.assertIn("test_mae", res)
        self.assertEqual(len(res["train_sizes"]), 5)


if __name__ == "__main__":
    unittest.main()

