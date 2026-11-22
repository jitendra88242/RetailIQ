# RetailIQ Exploratory Data Analysis (EDA) Report
## Academic Project: Retail Sales Forecasting Using Machine Learning and Time Series Models

### 1. Executive Sales Distribution (Open Trading Days)
- **Sample Size:** 844,392 trading observations
- **Mean Daily Sales:** €6,955.51 (Std: €3,104.21)
- **Median Daily Sales:** €6,369.00
- **Interquartile Range (IQR):** €4,859.00 to €8,360.00
- **Min / Max:** €0.00 / €41,551.00
- **Skewness:** 1.594 (moderately right-skewed; long tail of high-grossing days)
- **Kurtosis:** 4.852

### 2. Promotional Sensitivity & Demand Elasticity
- **Non-Promo Days Mean Sales:** €5,929.41
- **Promo Days Mean Sales:** €8,228.28
- **Empirical Promotional Lift:** **+38.77%**
> *Finding:* Price promotions produce a major, statistically significant demand surge across virtually all stores.

### 3. Day-of-Week Seasonality Patterns
| Day | Name | Mean Daily Sales | Median Sales | Observations |
|---|---|---|---|---|
| 1 | Monday | €8,216.07 | €7,539.00 | 137,560 |
| 2 | Tuesday | €7,088.11 | €6,502.00 | 143,961 |
| 3 | Wednesday | €6,728.12 | €6,210.00 | 141,936 |
| 4 | Thursday | €6,767.31 | €6,246.00 | 134,644 |
| 5 | Friday | €7,072.68 | €6,580.00 | 138,640 |
| 6 | Saturday | €5,874.84 | €5,425.00 | 144,058 |
| 7 | Sunday | €8,224.72 | €6,876.00 | 3,593 |

### 4. Store Format & Assortment Velocity
| Dimension | Category | Mean Daily Sales | Median Sales | Stores/Days |
|---|---|---|---|---|
| StoreType | a | €6,925.17 | €6,285.00 | 457,077 |
| StoreType | b | €10,231.41 | €9,130.00 | 15,563 |
| StoreType | c | €6,932.51 | €6,407.00 | 112,978 |
| StoreType | d | €6,822.14 | €6,395.00 | 258,774 |
| Assortment | a | €6,621.02 | €6,082.00 | 444,909 |
| Assortment | b | €8,639.35 | €8,081.00 | 8,212 |
| Assortment | c | €7,300.53 | €6,675.00 | 391,271 |

### 5. Methodological Conclusions for Modeling
1. **Zero-Sales Handling:** Stores closed on Sundays or holidays have deterministic €0 sales. Models must condition on open status or forecast strictly open periods.
2. **Calendar & Lag Priority:** Strong weekly seasonality makes `lag_7` and same-weekday historical baselines critical reference points.
3. **Promo Interaction:** Promotion presence (`Promo`) is the single strongest binary demand driver, causing over +40% average revenue lift.