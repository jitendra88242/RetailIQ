import pandas as pd
import numpy as np

# Load processed features sample
df = pd.read_csv("data/processed/train_features_sample.csv")
print("Processed columns:", df.columns.tolist()[:15])
print("Processed shape:", df.shape)

if "Date" in df.columns:
    df["Date"] = pd.to_datetime(df["Date"])

# Check promo uplift on open days (Open == 1)
open_df = df[df["Open"] == 1]
promo_open = open_df[open_df["Promo"] == 1]["Sales"].mean()
non_promo_open = open_df[open_df["Promo"] == 0]["Sales"].mean()
uplift_open = ((promo_open - non_promo_open) / non_promo_open) * 100

print(f"Open Days - Non-Promo Mean Sales: {non_promo_open:.2f}")
print(f"Open Days - Promo Mean Sales: {promo_open:.2f}")
print(f"Open Days - Promo Uplift: +{uplift_open:.2f}%")

# Check all days (including closed/zeros)
promo_all = df[df["Promo"] == 1]["Sales"].mean()
non_promo_all = df[df["Promo"] == 0]["Sales"].mean()
uplift_all = ((promo_all - non_promo_all) / non_promo_all) * 100
print(f"All Days - Non-Promo Mean Sales: {non_promo_all:.2f}")
print(f"All Days - Promo Mean Sales: {promo_all:.2f}")
print(f"All Days - Promo Uplift: +{uplift_all:.2f}%")

# Check promo uplift by store
for store, grp in open_df.groupby("Store"):
    p = grp[grp["Promo"] == 1]["Sales"].mean()
    np_ = grp[grp["Promo"] == 0]["Sales"].mean()
    up = ((p - np_) / np_) * 100
    print(f"Store {store}: Non-Promo={np_:.1f}, Promo={p:.1f}, Uplift=+{up:.1f}%")

# Check the 42-day test set
max_date = df["Date"].max()
test_start = max_date - pd.Timedelta(days=41)
test_df = df[(df["Date"] >= test_start) & (df["Date"] <= max_date)]
print(f"\n42-day Test period: {test_start.date()} to {max_date.date()} ({test_df['Date'].nunique()} unique dates)")
print(f"Total rows in test set: {len(test_df)}")
print(f"Open rows in test set (Open == 1): {(test_df['Open'] == 1).sum()}")
print(f"Closed rows in test set (Open == 0): {(test_df['Open'] == 0).sum()}")

# Check open days per store in test period
print("\nOpen days per store in 42-day test period:")
print(test_df[test_df["Open"] == 1].groupby("Store")["Date"].count())

