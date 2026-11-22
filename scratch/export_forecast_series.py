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

# Load trained HGB model and run recursive forecast
model = load_forecaster('hist_gradient_boosting')
rec_forecaster = RecursiveMultiStepForecaster(model)
preds_df = rec_forecaster.forecast_horizon(history_df, future_df)

# Merge future actuals with predictions
future_merged = pd.merge(
    future_df[['Store', 'Date', 'Sales', 'Open', 'Promo', 'DayOfWeek']],
    preds_df[['Store', 'Date', 'predicted_sales']],
    on=['Store', 'Date'],
    how='left'
)

# Extract 42-day pre-cutoff history for each store
hist_window_df = history_df[history_df['Date'] > (cutoff - pd.Timedelta(days=42))].copy()

cohort_stores = [2, 3, 11, 14, 15, 17, 18, 20, 21, 24]
export_data = {
    'cutoff_date': cutoff.strftime('%Y-%m-%d'),
    'validation_start': (cutoff + pd.Timedelta(days=1)).strftime('%Y-%m-%d'),
    'validation_end': max_date.strftime('%Y-%m-%d'),
    'history_start': (cutoff - pd.Timedelta(days=41)).strftime('%Y-%m-%d'),
    'model_name': 'HistGradientBoosting (Fixed-Origin Recursive)',
    'stores': {}
}

DOW_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

for s in cohort_stores:
    s_hist = hist_window_df[hist_window_df['Store'] == s].sort_values('Date')
    s_future = future_merged[future_merged['Store'] == s].sort_values('Date')

    hist_points = []
    for _, r in s_hist.iterrows():
        d = r['Date']
        dow = DOW_NAMES[int(r['DayOfWeek']) - 1] if 1 <= r['DayOfWeek'] <= 7 else ''
        hist_points.append({
            'date': d.strftime('%Y-%m-%d'),
            'label': d.strftime('%b %d'),
            'dow': dow,
            'actualSalesEUR': int(round(r['Sales'])),
            'open': int(r['Open']),
            'promo': int(r['Promo']),
            'isSunday': bool(dow == 'Sun'),
        })

    future_points = []
    for _, r in s_future.iterrows():
        d = r['Date']
        dow = DOW_NAMES[int(r['DayOfWeek']) - 1] if 1 <= r['DayOfWeek'] <= 7 else ''
        # If store closed, predicted sales is 0
        pred_val = 0 if int(r['Open']) == 0 else int(round(r['predicted_sales']))
        future_points.append({
            'date': d.strftime('%Y-%m-%d'),
            'label': d.strftime('%b %d'),
            'dow': dow,
            'actualSalesEUR': int(round(r['Sales'])),
            'predictedSalesEUR': pred_val,
            'open': int(r['Open']),
            'promo': int(r['Promo']),
            'isSunday': bool(dow == 'Sun'),
        })

    export_data['stores'][str(s)] = {
        'storeId': s,
        'history': hist_points,
        'forecast': future_points,
    }

out_path = Path('website/app/dashboard/cohort_forecast_data.json')
with open(out_path, 'w', encoding='utf-8') as f:
    json.dump(export_data, f, indent=2)

print(f'Successfully generated cohort forecast data at {out_path}')
print(f'Total stores: {len(export_data["stores"])}')
for s in [24, 2]:
    print(f'Store {s}: {len(export_data["stores"][str(s)]["history"])} history days, {len(export_data["stores"][str(s)]["forecast"])} forecast days')

