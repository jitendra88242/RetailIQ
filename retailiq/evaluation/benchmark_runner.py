"""
RetailIQ Benchmark Runner and Model Retraining Pipeline.

Executes dual-mode benchmark (Rolling 1-Step and Fixed-Origin Multi-Step)
on the corrected calendar-aligned dataset, persists machine-readable JSON results,
updates docs/forecasting_benchmark_report.md, and serializes the fitted production model.
"""

from __future__ import annotations

import json
from pathlib import Path
import sys

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import pandas as pd
from retailiq.evaluation.validator import ChronologicalValidator
from retailiq.forecasting.persistence import save_forecaster
from retailiq.forecasting.models import build_hist_gradient_boosting_model


def run_and_save_benchmarks():
    data_path = Path("data/processed/train_features_sample.csv")
    if not data_path.exists():
        raise FileNotFoundError(f"Missing processed data at {data_path}")

    print(f"Loading {data_path}...")
    df = pd.read_csv(data_path)
    df["Date"] = pd.to_datetime(df["Date"])

    validator = ChronologicalValidator(val_days=42)
    print("Running full dual-mode benchmark (Fixed-Origin Multi-Step and Rolling 1-Step)...")
    combined_df = validator.run_benchmark(df)

    print("\nBENCHMARK LEADERBOARD:")
    print(combined_df[["Evaluation_Mode", "Model", "Type", "MAE", "RMSE", "WAPE", "R2", "Sample_Count"]])

    # Save machine-readable results JSON
    results_json_path = Path("docs/forecasting_benchmark_results.json")
    results_json_path.parent.mkdir(parents=True, exist_ok=True)
    records = combined_df.to_dict(orient="records")
    with open(results_json_path, "w", encoding="utf-8") as f:
        json.dump({
            "audit_status": "CORRECTED_CALENDAR_ALIGNED",
            "val_holdout_days": 42,
            "cohort_stores": [2, 3, 11, 14, 15, 17, 18, 20, 21, 24],
            "open_evaluation_samples": 370,
            "superseded_provisional_benchmark": {
                "note": "Superseded: Computed on row-shifted dataset with 0% calendar lag parity and stale iloc[0] fallbacks.",
                "fixed_origin_rf_wape": 10.35,
                "fixed_origin_rf_mae": 709.28,
                "fixed_origin_hgb_wape": 10.97,
                "fixed_origin_hgb_mae": 751.73,
            },
            "benchmark_results": records,
        }, f, indent=2)
    print(f"\nSaved machine-readable benchmark results to {results_json_path}")

    # Generate and save markdown report
    report_md = validator.generate_report_markdown(combined_df)
    
    # Prepend explicit supersession notice
    header = (
        "# RetailIQ Forecasting Benchmark & Audit Report\n\n"
        "> [!IMPORTANT]\n"
        "> **C1 Feature Alignment Correction Status:**\n"
        "> The benchmarks below were computed using the **corrected calendar-aligned feature pipeline** "
        ">(100% calendar parity across lags 1, 7, 14, 21, 28). All previous benchmarks reported prior to "
        ">the C1 audit are **SUPERSEDED** because they were evaluated on row-shifted datasets where closed Sundays "
        ">had been removed, causing an 8-day phase shift and 2013-stale fallbacks on Mondays.\n\n"
    )
    # Strip any redundant header line in report_md
    lines = report_md.split("\n")
    if lines and lines[0].startswith("# "):
        lines = lines[1:]
    if lines and lines[0].startswith("## "):
        lines = lines[1:]

    full_report = header + "\n".join(lines)
    report_path = Path("docs/forecasting_benchmark_report.md")
    with open(report_path, "w", encoding="utf-8") as f:
        f.write(full_report)
    print(f"Updated benchmark report at {report_path}")

    # Retrain and save production HistGradientBoosting model
    print("\nRetraining and serializing production HistGradientBoosting model...")
    train_df, val_df = validator.split(df)
    train_fit = train_df[train_df["Open"] == 1].dropna().copy()
    val_eval = val_df[val_df["Open"] == 1].copy()

    hgb_model = build_hist_gradient_boosting_model()
    hgb_model.fit(train_fit, train_fit["Sales"], train_dates=train_fit["Date"])
    val_metrics = hgb_model.evaluate(val_eval, val_eval["Sales"])
    hgb_model.validation_metrics = val_metrics

    model_path, meta_path = save_forecaster(hgb_model, models_dir="models")
    print(f"Serialized model to {model_path} and {meta_path}")
    print(f"HGB Rolling 1-Step Validation Metrics: {val_metrics}")

    return combined_df


if __name__ == "__main__":
    run_and_save_benchmarks()

