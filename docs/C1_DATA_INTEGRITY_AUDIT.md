# RetailIQ — C1 Data Integrity Audit & Store 20 Observation Policy

**Audit Date:** November 13, 2026  
**Auditor:** RetailIQ Autonomous ML Engineering & Quality Architecture Team  
**Dataset Scope:** Official Rossmann Store Sales (`data/raw/train.csv`, `data/raw/store.csv`)  
**Audited Cohort:** 10 Stores (`[2, 3, 11, 14, 15, 17, 18, 20, 21, 24]`)  
**Target Calendar Span:** `2013-01-01` to `2015-07-31` (942 consecutive calendar days)  
**Status:** **AUDITED — DATA INTEGRITY & UNCERTAINTY POLICY RATIFIED**

---

## 1. Executive Summary & Audit Mandate

This empirical audit investigates the raw transaction coverage of the Rossmann store sales dataset to establish an academically defensible, statistically honest policy for calendar reconstruction and missing observation handling.

Prior to this correction, the C1 calendar reconstruction had inserted 184 rows for Store 20 between `2014-07-01` and `2014-12-31` with `Sales = 0.0` and `Open = 0`, attributing the gap to a physical refurbishment closure and citing `Promo2SinceYear=2014` and `Promo2SinceWeek=40` as corroboration.

An independent audit review correctly established that:
1. `Promo2SinceYear` and `Promo2SinceWeek` describe the launch date of a continuous marketing and coupon initiative. **They do not establish or corroborate a physical store refurbishment closure.**
2. The absence of rows in the raw dataset cannot be treated as definitive proof of store closure or zero sales.
3. In raw `data/raw/train.csv`, when stores were closed (such as on Sundays and state holidays), Rossmann explicitly recorded rows with `Open = 0, Sales = 0, Customers = 0`.
4. The 184 missing days for Store 20 have **zero rows** in `data/raw/train.csv`.
5. Independent authoritative evidence does not exist to establish that Store 20 was physically closed.
6. Therefore, claiming that Store 20 was closed for refurbishment is scientifically unjustified. The 184 observations must be classified as **unknown / missing**, and zero-sales values must not be fabricated as ground truth.

---

## 2. Forensic Investigation of the Raw Rossmann Dataset

### 2.1 Cohort Coverage Across 942 Consecutive Calendar Days
We inspected all 1,017,209 rows of `data/raw/train.csv` and cross-referenced the 10 cohort stores against the complete 942-day calendar span (`2013-01-01` to `2015-07-31`):

| Store ID | Raw Records | Calendar Span | Missing Dates | Confirmed Open (`Open=1`) | Confirmed Closed (`Open=0`) | Observation Status |
| :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **Store 2** | 942 | 2013-01-01 to 2015-07-31 | **0** | 784 | 158 | **100% Observed Raw Calendar** |
| **Store 3** | 942 | 2013-01-01 to 2015-07-31 | **0** | 779 | 163 | **100% Observed Raw Calendar** |
| **Store 11** | 942 | 2013-01-01 to 2015-07-31 | **0** | 784 | 158 | **100% Observed Raw Calendar** |
| **Store 14** | 942 | 2013-01-01 to 2015-07-31 | **0** | 779 | 163 | **100% Observed Raw Calendar** |
| **Store 15** | 942 | 2013-01-01 to 2015-07-31 | **0** | 784 | 158 | **100% Observed Raw Calendar** |
| **Store 17** | 942 | 2013-01-01 to 2015-07-31 | **0** | 782 | 160 | **100% Observed Raw Calendar** |
| **Store 18** | 942 | 2013-01-01 to 2015-07-31 | **0** | 782 | 160 | **100% Observed Raw Calendar** |
| **Store 20** | 758 | 2013-01-01 to 2015-07-31 | **184** | 619 | 139 | **184 Unrecorded Calendar Dates (H2 2014)** |
| **Store 21** | 942 | 2013-01-01 to 2015-07-31 | **0** | 777 | 165 | **100% Observed Raw Calendar** |
| **Store 24** | 942 | 2013-01-01 to 2015-07-31 | **0** | 779 | 163 | **100% Observed Raw Calendar** |
| **Cohort Total** | **9,236** | **942 Days** | **184** | **7,649** | **1,587** | **99.02% Raw Daily Coverage** |

### 2.2 Boundary Records Around Store 20 Missing Interval
Inspecting the exact raw records immediately preceding and succeeding the missing window:
- **Last Pre-Gap Records:**
  - `2014-06-27` (Friday): Open=1, Sales=7,149, Customers=873, Promo=0.
  - `2014-06-28` (Saturday): Open=1, Sales=5,572, Customers=697, Promo=0.
  - `2014-06-29` (Sunday): Open=0, Sales=0, Customers=0 (Confirmed standard Sunday closure).
  - `2014-06-30` (Monday): Open=1, Sales=9,229, Customers=1,054, Promo=1.
- **Missing Span:** Exactly 184 consecutive calendar days (`2014-07-01` through `2014-12-31`). Zero records exist in `train.csv`.
- **First Post-Gap Records:**
  - `2015-01-01` (Thursday, New Year's Day): Open=0, Sales=0, Customers=0, StateHoliday='a'.
  - `2015-01-02` (Friday): Open=1, Sales=6,078, Customers=790, Promo=0.
  - `2015-01-03` (Saturday): Open=1, Sales=4,602, Customers=635, Promo=0.
  - `2015-01-04` (Sunday): Open=0, Sales=0, Customers=0.
  - `2015-01-05` (Monday): Open=1, Sales=11,203, Customers=1,234, Promo=1.

### 2.3 Macro-Level Dataset Findings Across All 1,115 Stores
A complete census of all 1,115 stores in `data/raw/train.csv` revealed a striking systemic pattern:
- **934 stores** have exactly 942 daily records (complete 100% daily coverage).
- **180 stores** have exactly 758 daily records.
- **1 store** has 941 daily records.
- **All 180 stores with 758 records share the identical missing date window: July 1, 2014 to December 31, 2014.**

In the official Kaggle competition background text, organizers provided a single generic clue:
> *"Note that some stores in the dataset were temporarily closed for refurbishment."*

However, neither the dataset documentation, nor competition administrators, nor the supplementary metadata identify which specific stores among the 180 were closed for refurbishment, which were unmonitored, which experienced data ingestion cutoffs, or which experienced POS telemetry failure.

**Conclusion:** Treating absence of records as proof of closure is scientifically unfounded. For Store 20, physical store closure is **not independently established**.

---

## 3. Strict Classification & Data Integrity Policy

To preserve academic defensibility and statistical integrity, RetailIQ implements a rigorous observation provenance policy:

### 3.1 Observation Provenance Categories
1. **Confirmed Open (`confirmed_open`, `is_missing = 0`):**
   - The date exists in the raw dataset with `Open == 1`.
   - Sales and customer counts are verified empirical actuals.
2. **Confirmed Closed (`confirmed_closed`, `is_missing = 0`):**
   - The date exists in the raw dataset with `Open == 0`.
   - Occurs on legally mandated German Sunday closures (*Ladenschlussgesetz*) and statutory public holidays.
   - Sales are empirically confirmed to be €0.0, and Customers are confirmed to be 0.
3. **Unknown / Missing (`unknown_missing`, `is_missing = 1`):**
   - The date is completely absent from the raw dataset (the 184 days for Store 20).
   - Sales, Customers, and Open status are **strictly unobserved**.
   - **Ground-truth sales and customer counts must remain `NaN` (unobserved). Fabricating €0.0 sales or assuming physical closure is strictly prohibited.**

### 3.2 Preserving Calendar Continuity Separately from Observation Status
- A complete 9,420-row dataframe (10 stores $\times$ 942 days) is retained to preserve daily calendar structure (`freq = 'D'`).
- Temporal features (`DayOfWeek`, `Month`, `is_month_start`, cyclical sines/cosines) are computed across the full calendar grid.
- Lag features (`sales_lag_1`, `sales_lag_7`, etc.) are computed via historical shifting over the continuous calendar. Because unobserved dates hold `Sales = NaN`, shifting unobserved dates produces `NaN` for any downstream observation that references the unrecorded period, rather than silently propagating artificial €0.0 sales.

---

## 4. Defensible Training & Evaluation Policy

### 4.1 Training Policy (Supervised Model Fitting)
- Supervised models must only learn from genuine, fully observed retail dynamics.
- Training records are selected via:
  $$\text{train\_fit} = \text{train\_df}[(\text{train\_df}[\text{'Open'}] == 1) \ \& \ (\text{train\_df}[\text{'is\_missing'}] == 0)].\text{dropna}()$$
- Any observation where sales were unobserved (`is_missing == 1`), or where autoregressive lag features look back into the unrecorded 2014 window (producing `NaN` lags), is cleanly dropped by `.dropna()`.
- Result: Supervised models are trained on **7,027 pristine, fully observed rows** with zero fabricated targets or corrupted autoregressive inputs.

### 4.2 Evaluation Policy (Holdout Benchmark Integrity)
- The fixed-origin benchmark holdout is the final 42 chronological days: **`2015-06-19` to `2015-07-31`**.
- Store 20 resumed full, daily observed trading on **`2015-01-01`** — over **5.5 months (169 days)** prior to the start of the validation period.
- Across all 10 cohort stores throughout the entire 42-day validation window:
  - Total validation rows: **430** (10 stores $\times$ 43 dates, including 6 Sundays).
  - Open trading days evaluated: **370** (10 stores $\times$ 37 open days).
  - Missing validation rows: **0** (`is_missing == 0` for all 430 rows).
  - Maximum lag lookback at validation origin ($L = 28$): Queries date `2015-05-22`, which is fully observed and non-NaN.
- **Therefore, the 2014 unrecorded gap has zero mathematical or operational impact on the 42-day validation holdout or reported benchmark metrics.**

---

## 5. Recalculated Benchmark Results

Models were retrained on the verified clean training set and evaluated under the identical 42-day fixed-origin recursive multi-step forecasting benchmark ($H = 42$, 370 open-day evaluation samples):

| Model | Evaluation Mode | Forecast Accuracy ($100 - \text{WAPE}$) | WAPE (%) | MAE (€) | RMSE (€) | $R^2$ Score | Mean Bias (€) |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **HistGradientBoosting (Tuned)** | Fixed-Origin Recursive | **91.54%** | **8.46%** | **€579.94** | **€791.44** | **0.8882** | +€116.64 |
| **HistGradientBoosting (Base)** | Fixed-Origin Recursive | **91.16%** | **8.84%** | **€606.30** | **€863.68** | **0.8669** | +€150.94 |
| **Random Forest** | Fixed-Origin Recursive | **89.44%** | **10.56%** | **€724.17** | **€1,067.63** | **0.7966** | +€236.03 |
| **Ridge Regression** | Fixed-Origin Recursive | **88.70%** | **11.30%** | **€774.80** | **€1,011.35** | **0.8175** | +€229.18 |
| **Decision Tree** | Fixed-Origin Recursive | **87.70%** | **12.30%** | **€843.42** | **€1,207.26** | **0.7399** | +€50.83 |
| *Baseline: Same Weekday (Lag 7)* | Fixed-Origin Heuristic | *78.36%* | *21.64%* | *€1,483.53* | *€2,012.53* | *0.2772* | +€526.92 |
| *Baseline: Moving Average (7D)* | Fixed-Origin Heuristic | *77.07%* | *22.93%* | *€1,571.96* | *€1,960.15* | *0.3144* | +€329.04 |
| *Baseline: Previous Day (Lag 1)* | Fixed-Origin Heuristic | *76.59%* | *23.41%* | *€1,604.76* | *€2,022.85* | *0.2698* | +€369.94 |

*Finding: Removing corrupt January 2015 rows (which previously calculated lags against fabricated zero sales) improved Base HGB performance from 9.00% to 8.84% WAPE, while Tuned HGB achieves 8.46% WAPE (91.54% accuracy), €579.94 MAE, and 0.8882 $R^2$.*

