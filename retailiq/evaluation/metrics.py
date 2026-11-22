"""
RetailIQ Forecasting Evaluation Metrics.

Computes mathematically rigorous regression and retail demand forecasting metrics:
MAE, RMSE, WAPE, MAPE, RMSPE, R-Squared, and Forecast Bias.
"""

from __future__ import annotations

from typing import Any, Dict
import numpy as np
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score


def calculate_metrics(
    y_true: np.ndarray | list,
    y_pred: np.ndarray | list,
) -> Dict[str, float]:
    """
    Compute full suite of retail forecasting metrics.

    Args:
        y_true: Ground truth sales values.
        y_pred: Predicted sales values.

    Returns:
        Dictionary with MAE, RMSE, WAPE, MAPE, RMSPE, R2, Bias.
    """
    yt = np.asarray(y_true, dtype=float)
    yp = np.asarray(y_pred, dtype=float)

    if len(yt) == 0:
        return {}

    # Prevent negative sales predictions
    yp = np.clip(yp, a_min=0.0, a_max=None)

    # 1. Standard Regression Metrics
    mae = float(mean_absolute_error(yt, yp))
    rmse = float(np.sqrt(mean_squared_error(yt, yp)))
    r2 = float(r2_score(yt, yp)) if len(yt) > 1 and np.var(yt) > 0 else 0.0

    # 2. WAPE: Weighted Absolute Percentage Error (Sum(|e|) / Sum(y))
    sum_yt = np.sum(yt)
    wape = float(np.sum(np.abs(yt - yp)) / sum_yt * 100.0) if sum_yt > 0 else 0.0

    # 3. Forecast Accuracy (100 - WAPE): Standard volume-weighted retail demand accuracy
    accuracy = max(0.0, 100.0 - wape)

    # 4. MAPE & RMSPE (calculated strictly where y_true > 0 to prevent division by zero)
    non_zero_mask = yt > 0
    if np.any(non_zero_mask):
        yt_nz = yt[non_zero_mask]
        yp_nz = yp[non_zero_mask]
        pct_err = (yt_nz - yp_nz) / yt_nz
        mape = float(np.mean(np.abs(pct_err)) * 100.0)
        rmspe = float(np.sqrt(np.mean(np.square(pct_err))) * 100.0)
    else:
        mape = 0.0
        rmspe = 0.0

    # 4. Forecast Bias: Mean(y_pred - y_true)
    bias = float(np.mean(yp - yt))

    return {
        "MAE": round(mae, 2),
        "RMSE": round(rmse, 2),
        "WAPE": round(wape, 2),
        "Accuracy": round(accuracy, 2),
        "MAPE": round(mape, 2),
        "RMSPE": round(rmspe, 2),
        "R2": round(r2, 4),
        "Bias": round(bias, 2),
    }

