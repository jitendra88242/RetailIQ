"""
RetailIQ Data Cleaner and Preprocessor.

Performs domain-aware cleaning, missing value imputation, promo timeline parsing,
and competition age calculation without future leakage.
"""

from __future__ import annotations

from typing import Dict, Optional, Tuple
import numpy as np
import pandas as pd

MONTH_MAP = {
    1: "Jan", 2: "Feb", 3: "Mar", 4: "Apr", 5: "May", 6: "Jun",
    7: "Jul", 8: "Aug", 9: "Sep", 10: "Oct", 11: "Nov", 12: "Dec"
}


class DataCleaner:
    """
    Cleans merged Rossmann store transaction datasets.
    Stateful imputation fitted strictly on training data or store metadata.
    """

    def __init__(self) -> None:
        self.median_competition_distance: float = 2325.0
        self.is_fitted: bool = False

    def fit(self, df: pd.DataFrame) -> "DataCleaner":
        """Compute training-set statistics for imputation."""
        if "CompetitionDistance" in df.columns:
            median_val = df["CompetitionDistance"].dropna().median()
            if not np.isnan(median_val):
                self.median_competition_distance = float(median_val)
        self.is_fitted = True
        return self

    def transform(
        self,
        df: pd.DataFrame,
        filter_closed: bool = False,
    ) -> pd.DataFrame:
        """
        Clean and impute dataset features.
        
        Args:
            df: Merged train and store dataset.
            filter_closed: If True, exclude days when Open == 0 (useful for demand forecasting).
        """
        clean = df.copy()

        # 1. Filter closed days if requested
        if filter_closed and "Open" in clean.columns:
            clean = clean[clean["Open"] == 1].copy()

        # 2. Impute CompetitionDistance
        if "CompetitionDistance" in clean.columns:
            clean["CompetitionDistance"] = clean["CompetitionDistance"].fillna(
                self.median_competition_distance
            )

        # 3. Clean StateHoliday
        if "StateHoliday" in clean.columns:
            clean["StateHoliday"] = (
                clean["StateHoliday"]
                .astype(str)
                .str.strip()
                .replace({"0.0": "0", "nan": "0"})
            )
            clean["is_state_holiday"] = (clean["StateHoliday"] != "0").astype(int)

        # 4. Standardize Date and extract calendar anchors
        if "Date" in clean.columns:
            if not pd.api.types.is_datetime64_any_dtype(clean["Date"]):
                clean["Date"] = pd.to_datetime(clean["Date"])
            
            clean["Year"] = clean["Date"].dt.year
            clean["Month"] = clean["Date"].dt.month
            clean["Day"] = clean["Date"].dt.day
            clean["DayOfWeek"] = clean["Date"].dt.day_of_week + 1  # 1 = Monday, 7 = Sunday
            clean["WeekOfYear"] = clean["Date"].dt.isocalendar().week.astype(int)
            clean["IsWeekend"] = clean["DayOfWeek"].isin([6, 7]).astype(int)

        # 5. Compute Competition Age and Active Flag (leakage-safe)
        if all(c in clean.columns for c in ["Year", "Month", "CompetitionOpenSinceYear", "CompetitionOpenSinceMonth"]):
            has_comp_date = (
                clean["CompetitionOpenSinceYear"].notnull()
                & clean["CompetitionOpenSinceMonth"].notnull()
            )
            
            comp_age = 12 * (clean["Year"] - clean["CompetitionOpenSinceYear"]) + (
                clean["Month"] - clean["CompetitionOpenSinceMonth"]
            )
            # Competition age in months (0 if no competitor or opened in the future)
            clean["competition_age_months"] = np.where(has_comp_date & (comp_age > 0), comp_age, 0.0)
            clean["has_active_competition"] = (clean["competition_age_months"] > 0).astype(int)

        # Fill raw metadata nulls for clean downstream representation
        for c in ["CompetitionOpenSinceMonth", "CompetitionOpenSinceYear", "Promo2SinceWeek", "Promo2SinceYear"]:
            if c in clean.columns:
                clean[c] = clean[c].fillna(0)
        if "PromoInterval" in clean.columns:
            clean["PromoInterval"] = clean["PromoInterval"].fillna("")

        # 6. Promo2 Participation & Active Month Flag
        if all(c in clean.columns for c in ["Promo2", "Promo2SinceYear", "Promo2SinceWeek", "PromoInterval", "Date"]):
            clean["is_promo2_active"] = clean.apply(self._check_promo2_active, axis=1)

        # 7. Categorical Encoding (StoreType, Assortment)
        store_type_map = {"a": 1, "b": 2, "c": 3, "d": 4}
        assortment_map = {"a": 1, "b": 2, "c": 3}
        if "StoreType" in clean.columns:
            clean["StoreType_code"] = clean["StoreType"].map(store_type_map).fillna(0).astype(int)
        if "Assortment" in clean.columns:
            clean["Assortment_code"] = clean["Assortment"].map(assortment_map).fillna(0).astype(int)

        return clean

    def fit_transform(self, df: pd.DataFrame, filter_closed: bool = False) -> pd.DataFrame:
        """Fit on training data and transform."""
        return self.fit(df).transform(df, filter_closed=filter_closed)

    @staticmethod
    def _check_promo2_active(row: pd.Series) -> int:
        """Determine whether Promo2 is active for the current date."""
        if row.get("Promo2", 0) != 1:
            return 0
        if pd.isnull(row.get("Promo2SinceYear")) or pd.isnull(row.get("Promo2SinceWeek")):
            return 0
        
        current_date = row["Date"]
        since_year = int(row["Promo2SinceYear"])
        since_week = int(row["Promo2SinceWeek"])

        # Check if current date is past Promo2 start week
        current_year = current_date.year
        current_week = current_date.isocalendar()[1]
        if (current_year < since_year) or (current_year == since_year and current_week < since_week):
            return 0

        # Check if current month is in PromoInterval (e.g., 'Jan,Apr,Jul,Oct')
        interval = str(row.get("PromoInterval", ""))
        if not interval or interval == "nan":
            return 1

        current_month_name = MONTH_MAP.get(current_date.month, "")
        return 1 if current_month_name in interval.split(",") else 0

    def ensure_complete_daily_calendar(self, df: pd.DataFrame) -> pd.DataFrame:
        """
        Guarantees a continuous daily calendar grid (freq='D') for every store
        while strictly preserving observation provenance and data integrity.
        
        Distinguishes:
        - Confirmed Open ('confirmed_open', is_missing=0): Row present in raw data with Open == 1.
        - Confirmed Closed ('confirmed_closed', is_missing=0): Row present in raw data with Open == 0
          (e.g., legally mandated Sunday closures or German state holidays with verified Sales=0.0).
        - Unknown Missing ('unknown_missing', is_missing=1): Date absent from raw dataset
          (e.g., unrecorded intervals like Store 20 during H2 2014). Sales, Customers, and Open
          remain unobserved (NaN) to prevent fabricating zero-sales ground truth.
        """
        if "Store" not in df.columns or "Date" not in df.columns:
            raise KeyError("DataFrame must contain 'Store' and 'Date' columns.")

        clean = df.copy()
        if not pd.api.types.is_datetime64_any_dtype(clean["Date"]):
            clean["Date"] = pd.to_datetime(clean["Date"])

        min_date = clean["Date"].min()
        max_date = clean["Date"].max()

        reindexed_groups = []
        static_cols = [
            "StoreType", "Assortment", "CompetitionDistance", "CompetitionOpenSinceMonth",
            "CompetitionOpenSinceYear", "Promo2", "Promo2SinceWeek", "Promo2SinceYear",
            "PromoInterval", "StoreType_code", "Assortment_code", "competition_age_months",
            "has_active_competition", "is_promo2_active"
        ]

        for store_id, group in clean.groupby("Store"):
            group = group.sort_values("Date").drop_duplicates("Date").set_index("Date")
            raw_dates = set(group.index)

            full_idx = pd.date_range(min_date, max_date, freq="D", name="Date")
            reindexed = group.reindex(full_idx)
            reindexed["Store"] = store_id

            # Track observation provenance
            is_present = reindexed.index.isin(raw_dates)
            reindexed["is_missing"] = (~is_present).astype(int)

            # Assign observation status
            is_open_raw = reindexed["Open"].fillna(-1).astype(int)
            observation_status = np.where(
                is_present,
                np.where(is_open_raw == 1, "confirmed_open", "confirmed_closed"),
                "unknown_missing"
            )
            reindexed["observation_status"] = observation_status

            # For confirmed closures (present in raw data with Open == 0):
            mask_confirmed_closed = (reindexed["observation_status"] == "confirmed_closed")
            reindexed.loc[mask_confirmed_closed, "Sales"] = 0.0
            reindexed.loc[mask_confirmed_closed, "Customers"] = 0.0
            reindexed.loc[mask_confirmed_closed, "Open"] = 0

            # For unrecorded/missing intervals (absent from raw data):
            # Sales, Customers, and Open remain NaN to prevent fabricating zero-sales values.
            mask_missing = (reindexed["observation_status"] == "unknown_missing")
            reindexed.loc[mask_missing, "Sales"] = np.nan
            reindexed.loc[mask_missing, "Customers"] = np.nan
            reindexed.loc[mask_missing, "Open"] = np.nan
            reindexed.loc[mask_missing, "Promo"] = 0

            if "Promo" in reindexed.columns:
                reindexed["Promo"] = reindexed["Promo"].fillna(0).astype(int)
            if "SchoolHoliday" in reindexed.columns:
                reindexed["SchoolHoliday"] = reindexed["SchoolHoliday"].fillna(0).astype(int)
            if "is_state_holiday" in reindexed.columns:
                reindexed["is_state_holiday"] = reindexed["is_state_holiday"].fillna(0).astype(int)
            if "StateHoliday" in reindexed.columns:
                reindexed["StateHoliday"] = reindexed["StateHoliday"].fillna("0").astype(str)

            for sc in static_cols:
                if sc in reindexed.columns:
                    reindexed[sc] = reindexed[sc].ffill().bfill()

            reindexed["DayOfWeek"] = reindexed.index.day_of_week + 1
            reindexed["Year"] = reindexed.index.year
            reindexed["Month"] = reindexed.index.month
            reindexed["Day"] = reindexed.index.day
            reindexed["WeekOfYear"] = reindexed.index.isocalendar().week.astype(int)
            reindexed["IsWeekend"] = reindexed["DayOfWeek"].isin([6, 7]).astype(int)

            reindexed_groups.append(reindexed.reset_index())

        result = pd.concat(reindexed_groups, ignore_index=True)
        return result.sort_values(["Store", "Date"]).reset_index(drop=True)

