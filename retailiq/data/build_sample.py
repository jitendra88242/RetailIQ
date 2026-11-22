"""
Rebuilds processed feature dataset for the 10 audited Rossmann stores
with complete daily calendar continuity and 100% lag parity.
"""

from __future__ import annotations

from pathlib import Path
import sys

# Ensure project root is in sys.path
PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import pandas as pd

from retailiq.data.ingestion import load_train_data, load_store_data, merge_train_store
from retailiq.preprocessing.cleaner import DataCleaner
from retailiq.features.engineer import FeatureEngineer


def rebuild_processed_dataset(
    train_path: str = "data/raw/train.csv",
    store_path: str = "data/raw/store.csv",
    output_path: str = "data/processed/train_features_sample.csv",
    cohort_stores: list[int] | None = None,
) -> pd.DataFrame:
    if cohort_stores is None:
        cohort_stores = [2, 3, 11, 14, 15, 17, 18, 20, 21, 24]

    print(f"Loading raw train data from {train_path}...")
    train_raw = load_train_data(train_path)
    cohort_train = train_raw[train_raw["Store"].isin(cohort_stores)].copy()

    print(f"Loading raw store metadata from {store_path}...")
    store_raw = load_store_data(store_path)

    print("Merging store metadata...")
    merged = merge_train_store(cohort_train, store_raw)

    print("Cleaning data (filter_closed=False to retain closed days)...")
    cleaner = DataCleaner()
    cleaner.fit(merged)
    cleaned = cleaner.transform(merged, filter_closed=False)

    print("Ensuring complete continuous daily calendar per store (freq='D')...")
    complete_df = cleaner.ensure_complete_daily_calendar(cleaned)

    print("Generating calendar, lag, and rolling features...")
    fe = FeatureEngineer(lag_days=[1, 7, 14, 21, 28], rolling_windows=[7, 14, 28])
    featured_df = fe.create_features(complete_df)

    out_file = Path(output_path)
    out_file.parent.mkdir(parents=True, exist_ok=True)
    featured_df.to_csv(out_file, index=False)
    print(f"Saved rebuilt dataset with {len(featured_df)} rows to {out_file}")

    return featured_df


if __name__ == "__main__":
    rebuild_processed_dataset()
