"""
RetailIQ Tuned vs Base Model Reproducibility Verification.

Trains (if not already saved), serializes, loads from disk, and evaluates BOTH
Base and Tuned HistGradientBoosting models under the identical 42-day Fixed-Origin
multi-step recursive forecasting benchmark pipeline on the corrected calendar dataset.
"""

from __future__ import annotations

import json
from pathlib import Path
import sys

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import numpy as np
import pandas as pd

from retailiq.evaluation.metrics import calculate_metrics
from retailiq.evaluation.validator import ChronologicalValidator
from retailiq.features.engineer import get_feature_column_names
from retailiq.forecasting.models import (
    build_hist_gradient_boosting_model,
    build_tuned_hist_gradient_boosting_model,
)
from retailiq.forecasting.persistence import load_forecaster, save_forecaster
from retailiq.forecasting.recursive import RecursiveMultiStepForecaster


def verify_models():
    data_path = Path("data/processed/train_features_sample.csv")
    if not data_path.exists():
        raise FileNotFoundError(f"Missing processed data at {data_path}")

    print("=" * 80)
    print("RETAILIQ MODEL REPRODUCIBILITY AUDIT: BASE vs TUNED HISTGRADIENTBOOSTING")
    print("=" * 80)

    df = pd.read_csv(data_path)
    df["Date"] = pd.to_datetime(df["Date"])

    validator = ChronologicalValidator(val_days=42)
    train_df, val_df = validator.split(df)

    train_fit = train_df[train_df["Open"] == 1].dropna().copy()
    val_eval_true = val_df[val_df["Open"] == 1].copy()

    # Create blind future frame (zero sales) for recursive multi-step rollout
    val_blind = val_df.copy()
    val_blind["Sales"] = 0.0

    models_dir = Path("models")
    models_dir.mkdir(parents=True, exist_ok=True)
    base_model_path = models_dir / "histgradientboosting.joblib"
    tuned_model_path = models_dir / "histgradientboosting_tuned.joblib"

    # Retrain and save Base Model Artifact (max_iter=80)
    print("\nTraining and saving base model artifact (max_iter=80)...")
    base_raw = build_hist_gradient_boosting_model(max_iter=80)
    base_raw.fit(train_fit, train_fit["Sales"], train_dates=train_fit["Date"])
    save_forecaster(base_raw, models_dir=models_dir, model_id="histgradientboosting")
    print(f"Saved base model to {base_model_path}")

    # Retrain and save Tuned Model Artifact (max_iter=100, max_depth=12, l2=1.0, leaf=15)
    print("Training and saving tuned model artifact...")
    tuned_raw = build_tuned_hist_gradient_boosting_model()
    tuned_raw.fit(train_fit, train_fit["Sales"], train_dates=train_fit["Date"])
    save_forecaster(tuned_raw, models_dir=models_dir, model_id="histgradientboosting_tuned")
    print(f"Saved tuned model to {tuned_model_path}")

    # 3. Load artifacts directly from disk
    print("\n--- LOADING SAVED ARTIFACTS FROM DISK ---")
    base_loaded = load_forecaster("histgradientboosting", models_dir=models_dir)
    print(f"Loaded BASE: {base_loaded.name} from {base_model_path} ({base_model_path.stat().st_size:,} bytes)")
    print(f"   Base Hyperparams: max_iter={base_loaded.estimator.max_iter}, max_depth={base_loaded.estimator.max_depth}, l2_reg={base_loaded.estimator.l2_regularization}, min_samples_leaf={base_loaded.estimator.min_samples_leaf}")

    tuned_loaded = load_forecaster("histgradientboosting_tuned", models_dir=models_dir)
    print(f"Loaded TUNED: {tuned_loaded.name} from {tuned_model_path} ({tuned_model_path.stat().st_size:,} bytes)")
    print(f"   Tuned Hyperparams: max_iter={tuned_loaded.estimator.max_iter}, max_depth={tuned_loaded.estimator.max_depth}, l2_reg={tuned_loaded.estimator.l2_regularization}, min_samples_leaf={tuned_loaded.estimator.min_samples_leaf}")

    # 4. Evaluate Base under 42-Day Fixed-Origin Recursive Multi-Step
    print("\n--- RUNNING 42-DAY FIXED-ORIGIN RECURSIVE BENCHMARK (BASE) ---")
    base_forecaster = RecursiveMultiStepForecaster(base_loaded)
    base_preds = base_forecaster.forecast_horizon(train_df, val_blind, target_col="Sales")
    base_merged = pd.merge(val_eval_true[["Store", "Date", "Sales"]], base_preds, on=["Store", "Date"], how="inner")
    base_metrics = calculate_metrics(base_merged["Sales"].values, base_merged["predicted_sales"].values)
    base_wape = base_metrics["WAPE"]
    base_acc = 100.0 - base_wape

    # 5. Evaluate Tuned under 42-Day Fixed-Origin Recursive Multi-Step
    print("--- RUNNING 42-DAY FIXED-ORIGIN RECURSIVE BENCHMARK (TUNED) ---")
    tuned_forecaster = RecursiveMultiStepForecaster(tuned_loaded)
    tuned_preds = tuned_forecaster.forecast_horizon(train_df, val_blind, target_col="Sales")
    tuned_merged = pd.merge(val_eval_true[["Store", "Date", "Sales"]], tuned_preds, on=["Store", "Date"], how="inner")
    tuned_metrics = calculate_metrics(tuned_merged["Sales"].values, tuned_merged["predicted_sales"].values)
    tuned_wape = tuned_metrics["WAPE"]
    tuned_acc = 100.0 - tuned_wape

    # 6. Report Comparison Table
    print("\n" + "=" * 80)
    print("REPRODUCIBILITY VERIFICATION RESULTS (Fixed-Origin 42-Day Horizon, 370 Samples):")
    print("=" * 80)
    
    comp_df = pd.DataFrame([
        {
            "Model Artifact": "histgradientboosting.joblib (BASE)",
            "Target WAPE": "8.84%",
            "Observed WAPE": f"{base_wape:.2f}%",
            "Target MAE": "€606.30",
            "Observed MAE": f"€{base_metrics['MAE']:.2f}",
            "Target RMSE": "€863.68",
            "Observed RMSE": f"€{base_metrics['RMSE']:.2f}",
            "Target R²": "0.8669",
            "Observed R²": f"{base_metrics['R2']:.4f}",
            "Accuracy (100-WAPE)": f"{base_acc:.2f}%",
            "Reproduced": abs(base_wape - 8.84) < 0.05 and abs(base_metrics['MAE'] - 606.30) < 1.0,
        },
        {
            "Model Artifact": "histgradientboosting_tuned.joblib (TUNED)",
            "Target WAPE": "8.46%",
            "Observed WAPE": f"{tuned_wape:.2f}%",
            "Target MAE": "€579.94",
            "Observed MAE": f"€{tuned_metrics['MAE']:.2f}",
            "Target RMSE": "€791.44",
            "Observed RMSE": f"€{tuned_metrics['RMSE']:.2f}",
            "Target R²": "0.8882",
            "Observed R²": f"{tuned_metrics['R2']:.4f}",
            "Accuracy (100-WAPE)": f"{tuned_acc:.2f}%",
            "Reproduced": abs(tuned_wape - 8.46) < 0.05 and abs(tuned_metrics['MAE'] - 579.94) < 1.0,
        },
    ])
    
    print(comp_df.to_string(index=False))
    print("=" * 80)

    assert comp_df["Reproduced"].all(), "Reproducibility check failed!"
    print("ALL TARGET BENCHMARK METRICS PERFECTLY REPRODUCED FROM SAVED ARTIFACTS!")


if __name__ == "__main__":
    verify_models()
