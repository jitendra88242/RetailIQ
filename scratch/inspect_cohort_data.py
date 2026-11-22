import pandas as pd
import json

df = pd.read_csv('data/processed/train_features_sample.csv')
df['Date'] = pd.to_datetime(df['Date'])
max_date = df['Date'].max()
cutoff = max_date - pd.Timedelta(days=42)
val_df = df[df['Date'] > cutoff]
hist_df = df[(df['Date'] <= cutoff) & (df['Date'] > cutoff - pd.Timedelta(days=42))]

print('Max date:', max_date.strftime('%Y-%m-%d'))
print('Cutoff date:', cutoff.strftime('%Y-%m-%d'))
print('Validation date range:', val_df['Date'].min().strftime('%Y-%m-%d'), 'to', val_df['Date'].max().strftime('%Y-%m-%d'))
print('Historical date range:', hist_df['Date'].min().strftime('%Y-%m-%d'), 'to', hist_df['Date'].max().strftime('%Y-%m-%d'))

stores = [2, 3, 11, 14, 15, 17, 18, 20, 21, 24]
store_summaries = {}
for s in stores:
    s_val = val_df[val_df['Store'] == s].sort_values('Date')
    s_hist = hist_df[hist_df['Store'] == s].sort_values('Date')
    store_summaries[s] = {
        'hist_mean': round(float(s_hist[s_hist['Open'] == 1]['Sales'].mean()), 1),
        'val_mean': round(float(s_val[s_val['Open'] == 1]['Sales'].mean()), 1),
        'hist_days': len(s_hist),
        'val_days': len(s_val),
    }

print(json.dumps(store_summaries, indent=2))

