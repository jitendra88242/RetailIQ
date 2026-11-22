"""
RetailIQ High-Demand Classification Module.

Predicts whether a store will experience a high-demand surge (defined strictly
using training data percentile thresholds) using classification models.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score, roc_auc_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeClassifier

from retailiq.features.engineer import get_feature_column_names


class HighDemandClassifier:
    """
    Fits and evaluates classification models for peak demand prediction.
    Threshold for 'high demand' is calculated strictly on training data.
    """

    def __init__(
        self,
        name: str,
        estimator: Any,
        percentile_threshold: float = 75.0,
        features: Optional[List[str]] = None,
    ) -> None:
        self.name = name
        self.estimator = estimator
        self.percentile = percentile_threshold
        self.features = features or get_feature_column_names()
        self.threshold_value: float = 0.0
        self.is_fitted: bool = False

    def fit(
        self,
        X_train: pd.DataFrame,
        y_sales_train: pd.Series | np.ndarray,
    ) -> "HighDemandClassifier":
        """Compute threshold from training sales only and fit estimator."""
        self.threshold_value = float(np.percentile(y_sales_train, self.percentile))
        y_binary = (y_sales_train >= self.threshold_value).astype(int)

        X_sub = X_train[self.features]
        self.estimator.fit(X_sub, y_binary)
        self.is_fitted = True
        return self

    def predict(self, X: pd.DataFrame) -> np.ndarray:
        if not self.is_fitted:
            raise RuntimeError("Classifier must be fitted before predict.")
        return self.estimator.predict(X[self.features])

    def predict_proba(self, X: pd.DataFrame) -> np.ndarray:
        if not self.is_fitted:
            raise RuntimeError("Classifier must be fitted before predict_proba.")
        return self.estimator.predict_proba(X[self.features])[:, 1]

    def evaluate(
        self,
        X_val: pd.DataFrame,
        y_sales_val: pd.Series | np.ndarray,
    ) -> Dict[str, Any]:
        """Evaluate classification metrics against validation set."""
        y_binary = (np.asarray(y_sales_val) >= self.threshold_value).astype(int)
        y_pred = self.predict(X_val)
        y_proba = self.predict_proba(X_val)

        acc = float(accuracy_score(y_binary, y_pred))
        prec = float(precision_score(y_binary, y_pred, zero_division=0))
        rec = float(recall_score(y_binary, y_pred, zero_division=0))
        f1 = float(f1_score(y_binary, y_pred, zero_division=0))
        
        try:
            auc = float(roc_auc_score(y_binary, y_proba))
        except ValueError:
            auc = 0.5

        return {
            "Model": self.name,
            "Accuracy": round(acc, 4),
            "Precision": round(prec, 4),
            "Recall": round(rec, 4),
            "F1": round(f1, 4),
            "ROC_AUC": round(auc, 4),
            "High_Demand_Threshold_€": round(self.threshold_value, 2),
        }


def build_logistic_classifier(features: Optional[List[str]] = None) -> HighDemandClassifier:
    pipe = Pipeline([
        ("scaler", StandardScaler()),
        ("classifier", LogisticRegression(max_iter=500, random_state=42)),
    ])
    return HighDemandClassifier("Logistic Regression", pipe, features=features)


def build_rf_classifier(features: Optional[List[str]] = None) -> HighDemandClassifier:
    rf = RandomForestClassifier(n_estimators=40, max_depth=12, min_samples_leaf=15, n_jobs=-1, random_state=42)
    return HighDemandClassifier("Random Forest Classifier", rf, features=features)

