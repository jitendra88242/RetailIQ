import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pandas as pd
import numpy as np
import json
from retailiq.forecasting.persistence import load_forecaster
from retailiq.forecasting.recursive import RecursiveMultiStepForecaster

df = pd.read_csv('data/processed/train_features_sample.csv')
df['Date'] = pd.to_datetime(df['Date'])
max_date = df['Date'].max()
cutoff = max_date - pd.Timedelta(days=42)

history_df = df[df['Date'] <= cutoff].copy()
future_df = df[df['Date'] > cutoff].copy()

# Load trained HGB model
model = load_forecaster('hist_gradient_boosting')
rec_forecaster = RecursiveMultiStepForecaster(model)
preds_df = rec_forecaster.forecast_horizon(history_df, future_df)

print('Predictions generated:', len(preds_df))
print(preds_df.head(10))
