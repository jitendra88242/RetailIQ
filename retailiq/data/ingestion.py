"""
RetailIQ Data Ingestion Module.

Handles loading of raw Rossmann retail datasets with strict type enforcement,
date parsing, and store metadata merging while preserving raw data integrity.
"""

from __future__ import annotations

from pathlib import Path
from typing import Optional, Union
import pandas as pd

TRAIN_DTYPES = {
    "Store": "int64",
    "DayOfWeek": "int64",
    "Sales": "float64",
    "Customers": "float64",
    "Open": "float64",  # allow float in case of missing values
    "Promo": "int64",
    "StateHoliday": "str",
    "SchoolHoliday": "int64",
}

STORE_DTYPES = {
    "Store": "int64",
    "StoreType": "str",
    "Assortment": "str",
    "CompetitionDistance": "float64",
    "CompetitionOpenSinceMonth": "float64",
    "CompetitionOpenSinceYear": "float64",
    "Promo2": "int64",
    "Promo2SinceWeek": "float64",
    "Promo2SinceYear": "float64",
    "PromoInterval": "str",
}


def load_train_data(
    filepath: Union[str, Path] = "data/raw/train.csv",
    nrows: Optional[int] = None,
) -> pd.DataFrame:
    """
    Load raw historical training transactions.
    
    Parses 'Date' into datetime64[ns] and enforces clean string representation
    for categorical columns such as 'StateHoliday'.
    """
    path = Path(filepath)
    if not path.exists():
        raise FileNotFoundError(f"Train data file not found at: {path}")

    df = pd.read_csv(
        path,
        parse_dates=["Date"],
        dtype={"StateHoliday": str},
        nrows=nrows,
        low_memory=False,
    )

    # Standardize StateHoliday: unify '0' and 0 to string '0'
    df["StateHoliday"] = df["StateHoliday"].astype(str).str.strip().replace({"0.0": "0", "nan": "0"})
    
    # Sort chronologically by Store and Date
    df = df.sort_values(["Store", "Date"]).reset_index(drop=True)
    return df


def load_store_data(
    filepath: Union[str, Path] = "data/raw/store.csv",
) -> pd.DataFrame:
    """
    Load store metadata describing format, assortment, competition, and promotions.
    """
    path = Path(filepath)
    if not path.exists():
        raise FileNotFoundError(f"Store data file not found at: {path}")

    df = pd.read_csv(
        path,
        dtype={"Store": int, "StoreType": str, "Assortment": str, "PromoInterval": str},
    )
    return df


def merge_train_store(
    train_df: pd.DataFrame,
    store_df: pd.DataFrame,
) -> pd.DataFrame:
    """
    Join historical store transactions with store metadata on 'Store' ID.
    Performs a left merge to preserve all transactions.
    """
    if "Store" not in train_df.columns:
        raise KeyError("train_df must contain 'Store' column.")
    if "Store" not in store_df.columns:
        raise KeyError("store_df must contain 'Store' column.")

    merged = pd.merge(train_df, store_df, on="Store", how="left")
    return merged

