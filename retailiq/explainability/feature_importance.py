"""
RetailIQ Model Explainability and Feature Importance.

Provides global feature attribution rankings, directional driver analysis,
and partial dependence diagnostics for tree and linear retail forecasting models.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional
import numpy as np
import pandas as pd
from retailiq.forecasting.models import ModelWrapper


def get_top_feature_importances(
    model: ModelWrapper,
    top_n: int = 15,
) -> pd.DataFrame:
    """
    Extract and normalize feature importance scores from fitted model.
    """
    df = model.get_feature_importances()
    if df.empty:
        return df

    # Normalize to percentages
    total = df["importance"].sum()
    if total > 0:
        df["importance_pct"] = (df["importance"] / total * 100.0).round(2)
    else:
        df["importance_pct"] = 0.0

    # Add human-friendly feature descriptions
    descriptions = {
        "Promo": "Store Active Promotion Flag",
        "sales_lag_7": "Sales from Same Weekday Prior Week",
        "sales_lag_1": "Sales from Previous Day",
        "sales_rolling_mean_7": "7-Day Historical Rolling Average",
        "sales_rolling_mean_14": "14-Day Historical Rolling Average",
        "sales_rolling_mean_28": "28-Day Historical Rolling Average",
        "DayOfWeek": "Day of the Week (1=Mon..7=Sun)",
        "CompetitionDistance": "Distance to Nearest Competitor (m)",
        "competition_age_months": "Competitor Operating Age (months)",
        "StoreType_code": "Store Format Classification",
        "Assortment_code": "Assortment Depth Level",
        "SchoolHoliday": "Regional School Holiday Flag",
        "is_state_holiday": "State Holiday Indicator",
        "is_promo2_active": "Continuous Promotion 2 Participation",
    }
    df["description"] = df["feature"].map(lambda f: descriptions.get(f, "Engineered Feature"))

    return df.head(top_n)


def compute_empirical_partial_dependence(
    model: ModelWrapper,
    X: pd.DataFrame,
    feature: str,
    grid_points: int = 10,
) -> pd.DataFrame:
    """
    Compute 1D empirical partial dependence for an arbitrary model and feature.
    """
    if feature not in X.columns or feature not in model.features:
        return pd.DataFrame(columns=[feature, "predicted_sales"])

    vals = np.linspace(X[feature].quantile(0.05), X[feature].quantile(0.95), grid_points)
    results = []

    X_copy = X[model.features].copy()
    sample_size = min(len(X_copy), 500)
    X_sub = X_copy.sample(sample_size, random_state=42)

    for val in vals:
        X_sub_val = X_sub.copy()
        X_sub_val[feature] = val
        preds = model.predict(X_sub_val)
        results.append({
            feature: val,
            "predicted_sales": float(np.mean(preds)),
        })

    return pd.DataFrame(results)

