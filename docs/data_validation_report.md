# RetailIQ Dataset Ingestion & Validation Report
**Status:** ✅ VALID
- **Train Records:** 1,017,209
- **Stores (Train):** 1,115 | **Stores (Metadata):** 1,115
- **Timeline:** 2013-01-01 to 2015-07-31 (942 calendar days)
- **Duplicates (Store, Date):** 0
- **Store Closures (Open = 0):** 172,817 days (all have zero sales: True)
- **Open Stores with Zero Sales:** 54 days

### Missing Values (Train)
- None (Complete train dataset)

### Missing Values (Store Metadata)
- `CompetitionDistance`: 3 missing (0.3%)
- `CompetitionOpenSinceMonth`: 354 missing (31.7%)
- `CompetitionOpenSinceYear`: 354 missing (31.7%)
- `Promo2SinceWeek`: 544 missing (48.8%)
- `Promo2SinceYear`: 544 missing (48.8%)
- `PromoInterval`: 544 missing (48.8%)

### Detected Anomalies / Warnings
- ⚠️ Note: 54 records have Open == 1 but Sales == 0 (e.g. store inventory day, zero sales recorded).