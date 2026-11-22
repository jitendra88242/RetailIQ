"""
RetailIQ Data Validation Module.

Performs schema verification, duplicate detection, boundary checks,
and domain-specific integrity checks for the Rossmann retail dataset.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Tuple
import pandas as pd

REQUIRED_TRAIN_COLUMNS = [
    "Store",
    "DayOfWeek",
    "Date",
    "Sales",
    "Customers",
    "Open",
    "Promo",
    "StateHoliday",
    "SchoolHoliday",
]

REQUIRED_STORE_COLUMNS = [
    "Store",
    "StoreType",
    "Assortment",
    "CompetitionDistance",
    "CompetitionOpenSinceMonth",
    "CompetitionOpenSinceYear",
    "Promo2",
    "Promo2SinceWeek",
    "Promo2SinceYear",
    "PromoInterval",
]


@dataclass
class ValidationReport:
    """Summary of data integrity, schema consistency, and domain validations."""

    is_valid: bool
    total_train_rows: int
    total_store_rows: int
    unique_stores_train: int
    unique_stores_metadata: int
    date_min: str
    date_max: str
    total_days: int
    duplicate_store_date_count: int
    closed_store_days: int
    zero_sales_closed_days: int
    open_zero_sales_days: int
    missing_train_values: Dict[str, int] = field(default_factory=dict)
    missing_store_values: Dict[str, int] = field(default_factory=dict)
    anomalies: List[str] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "is_valid": self.is_valid,
            "total_train_rows": self.total_train_rows,
            "total_store_rows": self.total_store_rows,
            "unique_stores_train": self.unique_stores_train,
            "unique_stores_metadata": self.unique_stores_metadata,
            "date_range": f"{self.date_min} to {self.date_max}",
            "total_days": self.total_days,
            "duplicate_store_date_count": self.duplicate_store_date_count,
            "closed_store_days": self.closed_store_days,
            "closed_days_with_zero_sales": self.zero_sales_closed_days,
            "open_days_with_zero_sales": self.open_zero_sales_days,
            "missing_train_values": self.missing_train_values,
            "missing_store_values": self.missing_store_values,
            "anomalies": self.anomalies,
        }

    def summary_markdown(self) -> str:
        status_badge = "✅ VALID" if self.is_valid else "❌ FAILED"
        lines = [
            f"# RetailIQ Dataset Ingestion & Validation Report",
            f"**Status:** {status_badge}",
            f"- **Train Records:** {self.total_train_rows:,}",
            f"- **Stores (Train):** {self.unique_stores_train:,} | **Stores (Metadata):** {self.unique_store_count_text()}",
            f"- **Timeline:** {self.date_min} to {self.date_max} ({self.total_days} calendar days)",
            f"- **Duplicates (Store, Date):** {self.duplicate_store_date_count}",
            f"- **Store Closures (Open = 0):** {self.closed_store_days:,} days (all have zero sales: {self.closed_store_days == self.zero_sales_closed_days})",
            f"- **Open Stores with Zero Sales:** {self.open_zero_sales_days:,} days",
            f"\n### Missing Values (Train)",
        ]
        for col, count in self.missing_train_values.items():
            if count > 0:
                lines.append(f"- `{col}`: {count:,} missing")
        if not any(v > 0 for v in self.missing_train_values.values()):
            lines.append("- None (Complete train dataset)")

        lines.append("\n### Missing Values (Store Metadata)")
        for col, count in self.missing_store_values.items():
            if count > 0:
                lines.append(f"- `{col}`: {count:,} missing ({count/self.total_store_rows*100:.1f}%)")

        if self.anomalies:
            lines.append("\n### Detected Anomalies / Warnings")
            for a in self.anomalies:
                lines.append(f"- ⚠️ {a}")
        else:
            lines.append("\n### Anomalies")
            lines.append("- No critical integrity violations detected.")

        return "\n".join(lines)

    def unique_store_count_text(self) -> str:
        return f"{self.unique_stores_metadata:,}"


def validate_raw_data(
    train_df: pd.DataFrame,
    store_df: pd.DataFrame,
) -> ValidationReport:
    """
    Validate train and store DataFrames against integrity rules.
    """
    anomalies: List[str] = []
    is_valid = True

    # 1. Schema check
    missing_train_cols = [c for c in REQUIRED_TRAIN_COLUMNS if c not in train_df.columns]
    if missing_train_cols:
        anomalies.append(f"Missing required columns in train_df: {missing_train_cols}")
        is_valid = False

    missing_store_cols = [c for c in REQUIRED_STORE_COLUMNS if c not in store_df.columns]
    if missing_store_cols:
        anomalies.append(f"Missing required columns in store_df: {missing_store_cols}")
        is_valid = False

    # 2. Duplicate detection
    duplicates = train_df.duplicated(subset=["Store", "Date"]).sum()
    if duplicates > 0:
        anomalies.append(f"Found {duplicates} duplicate (Store, Date) observations in train dataset.")
        is_valid = False

    # 3. Date boundary & format check
    if not pd.api.types.is_datetime64_any_dtype(train_df["Date"]):
        try:
            dates = pd.to_datetime(train_df["Date"])
        except Exception as e:
            anomalies.append(f"Failed to parse 'Date' column as datetime: {e}")
            is_valid = False
            dates = pd.Series([])
    else:
        dates = train_df["Date"]

    date_min = str(dates.min().date()) if not dates.empty else "N/A"
    date_max = str(dates.max().date()) if not dates.empty else "N/A"
    total_days = (dates.max() - dates.min()).days + 1 if not dates.empty else 0

    # 4. Rossmann Domain Rules:
    # Closed days (Open == 0)
    closed_mask = train_df["Open"] == 0
    closed_days = int(closed_mask.sum())
    zero_sales_closed = int((train_df.loc[closed_mask, "Sales"] == 0).sum())

    if closed_days != zero_sales_closed:
        invalid_closed_sales = closed_days - zero_sales_closed
        anomalies.append(
            f"Found {invalid_closed_sales} records where Open == 0 but Sales != 0."
        )

    # Open days with zero sales
    open_mask = train_df["Open"] == 1
    open_zero_sales = int((train_df.loc[open_mask, "Sales"] == 0).sum())
    if open_zero_sales > 0:
        anomalies.append(
            f"Note: {open_zero_sales} records have Open == 1 but Sales == 0 (e.g. store inventory day, zero sales recorded)."
        )

    # Negative sales check
    negative_sales = (train_df["Sales"] < 0).sum()
    if negative_sales > 0:
        anomalies.append(f"Found {negative_sales} negative Sales entries.")
        is_valid = False

    # 5. Missing values
    missing_train = train_df[REQUIRED_TRAIN_COLUMNS].isnull().sum().to_dict()
    missing_store = store_df[REQUIRED_STORE_COLUMNS].isnull().sum().to_dict()

    # 6. Store matching
    train_stores = set(train_df["Store"].unique())
    meta_stores = set(store_df["Store"].unique())
    missing_in_meta = train_stores - meta_stores
    if missing_in_meta:
        anomalies.append(f"{len(missing_in_meta)} stores in train_df have no metadata in store_df.")
        is_valid = False

    report = ValidationReport(
        is_valid=is_valid,
        total_train_rows=len(train_df),
        total_store_rows=len(store_df),
        unique_stores_train=len(train_stores),
        unique_stores_metadata=len(meta_stores),
        date_min=date_min,
        date_max=date_max,
        total_days=total_days,
        duplicate_store_date_count=int(duplicates),
        closed_store_days=closed_days,
        zero_sales_closed_days=zero_sales_closed,
        open_zero_sales_days=open_zero_sales,
        missing_train_values=missing_train,
        missing_store_values=missing_store,
        anomalies=anomalies,
    )
    return report

