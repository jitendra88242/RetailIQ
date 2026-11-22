"""
RetailIQ Supervised Machine Learning Forecasting Models.

Implements Ridge Regression, Decision Trees, Random Forests, and
HistGradientBoosting regressors for global and store-level demand forecasting.
"""

from __future__ import annotations

import time
from typing import Any, Dict, List, Optional
import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor, RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeRegressor

from retailiq.evaluation.metrics import calculate_metrics
from retailiq.features.engineer import get_feature_column_names


class ModelWrapper:
    """Encapsulates a scikit-learn model, feature metadata, and evaluation diagnostics."""

    def __init__(
        self,
        name: str,
        estimator: Any,
        features: Optional[List[str]] = None,
    ) -> None:
        self.name = name
        self.estimator = estimator
        self.features = features or get_feature_column_names()
        self.is_fitted: bool = False
        self.training_time_seconds: float = 0.0
        self.training_date_range: str = ""
        self.validation_metrics: Dict[str, float] = {}

    def fit(
        self,
        X_train: pd.DataFrame,
        y_train: pd.Series | np.ndarray,
        train_dates: Optional[pd.Series] = None,
    ) -> "ModelWrapper":
        """Fit estimator on training features."""
        X_sub = X_train[self.features].copy()
        
        # Record training dates
        if train_dates is not None and not train_dates.empty:
            self.training_date_range = f"{train_dates.min().date()} to {train_dates.max().date()}"

        start_time = time.time()
        self.estimator.fit(X_sub, y_train)
        self.training_time_seconds = round(time.time() - start_time, 2)
        self.is_fitted = True
        return self

    def predict(self, X: pd.DataFrame) -> np.ndarray:
        """Generate point predictions clamped to non-negative sales."""
        if not self.is_fitted:
            raise RuntimeError(f"Model '{self.name}' must be fitted before predict.")
        X_sub = X[self.features].copy()
        preds = self.estimator.predict(X_sub)
        return np.clip(preds, 0.0, None)

    def evaluate(
        self,
        X_val: pd.DataFrame,
        y_val: pd.Series | np.ndarray,
    ) -> Dict[str, Any]:
        """Compute comprehensive evaluation metrics on validation observations."""
        preds = self.predict(X_val)
        y_true = np.asarray(y_val, dtype=float)
        metrics = calculate_metrics(y_true, preds)
        metrics["Model"] = self.name
        metrics["Train_Time_s"] = self.training_time_seconds
        metrics["Sample_Count"] = len(y_true)
        self.validation_metrics = metrics
        return metrics

    def get_feature_importances(self) -> pd.DataFrame:
        """Extract feature importances or linear coefficients."""
        if not self.is_fitted:
            return pd.DataFrame(columns=["feature", "importance"])

        est = self.estimator
        # Unwrap pipeline if present
        if isinstance(est, Pipeline):
            est = est.named_steps.get("regressor", est.steps[-1][1])

        if hasattr(est, "feature_importances_"):
            importances = est.feature_importances_
        elif hasattr(est, "coef_"):
            importances = np.abs(est.coef_)
        else:
            return pd.DataFrame(columns=["feature", "importance"])

        df = pd.DataFrame({
            "feature": self.features,
            "importance": importances,
        }).sort_values("importance", ascending=False).reset_index(drop=True)
        return df


def build_ridge_model(features: Optional[List[str]] = None, alpha: float = 10.0) -> ModelWrapper:
    """Construct Ridge Regression model with standard feature scaling."""
    pipe = Pipeline([
        ("scaler", StandardScaler()),
        ("regressor", Ridge(alpha=alpha, random_state=42)),
    ])
    return ModelWrapper("Ridge Regression", pipe, features=features)


def build_decision_tree_model(features: Optional[List[str]] = None, max_depth: int = 12) -> ModelWrapper:
    """Construct Decision Tree Regressor."""
    tree = DecisionTreeRegressor(max_depth=max_depth, min_samples_leaf=20, random_state=42)
    return ModelWrapper("Decision Tree", tree, features=features)


def build_random_forest_model(
    features: Optional[List[str]] = None,
    n_estimators: int = 50,
    max_depth: int = 15,
) -> ModelWrapper:
    """Construct Random Forest Regressor."""
    rf = RandomForestRegressor(
        n_estimators=n_estimators,
        max_depth=max_depth,
        min_samples_leaf=10,
        n_jobs=-1,
        random_state=42,
    )
    return ModelWrapper("Random Forest", rf, features=features)


def build_hist_gradient_boosting_model(
    features: Optional[List[str]] = None,
    max_iter: int = 80,
    max_depth: int = 10,
) -> ModelWrapper:
    """Construct HistGradientBoosting Regressor (Fast, robust gradient boosting)."""
    hgb = HistGradientBoostingRegressor(
        max_iter=max_iter,
        max_depth=max_depth,
        min_samples_leaf=20,
        random_state=42,
    )
    return ModelWrapper("HistGradientBoosting", hgb, features=features)


def build_tuned_hist_gradient_boosting_model(
    features: Optional[List[str]] = None,
    max_iter: int = 80,
    learning_rate: float = 0.1,
    l2_regularization: float = 0.5,
    max_depth: int = 10,
    min_samples_leaf: int = 20,
) -> ModelWrapper:
    """Construct Tuned HistGradientBoosting Regressor (L2 regularized for multi-step rollout)."""
    hgb = HistGradientBoostingRegressor(
        max_iter=max_iter,
        learning_rate=learning_rate,
        l2_regularization=l2_regularization,
        max_depth=max_depth,
        min_samples_leaf=min_samples_leaf,
        random_state=42,
    )
    return ModelWrapper("HistGradientBoosting (Tuned)", hgb, features=features)


