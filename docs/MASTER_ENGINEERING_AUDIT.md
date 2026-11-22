# RetailIQ — Master Autonomous Engineering Audit Report

**Audit Date:** 2026-11-13  
**Auditor:** RetailIQ Autonomous Lead Engineer & Architectural QA Team  
**Local Project Root:** `C:\Users\jbc87\OneDrive\Desktop\RetailIQ`  
**Git Branch:** `main` (Remote: `https://github.com/jitendra88242/RetailIQ.git`)  
**Runtime Environment:** Windows 11, Python 3.11.9 (`.venv`), Node.js v24.13.0, npm 11.6.2  

---

## 1. Executive Summary

This master engineering audit establishes the baseline architectural, statistical, and software quality state of **RetailIQ** prior to comprehensive autonomous execution.

RetailIQ is an end-to-end retail forecasting and inventory intelligence platform built with Python 3.11, Scikit-learn, Statsmodels, and Streamlit, accompanied by a high-performance Next.js marketing architecture. It uses the official 1.01M-transaction Rossmann Store Sales dataset for store-level revenue forecasting alongside an illustrative SKU-level product inventory simulation catalogue.

The repository is healthy, with 66 passing unit tests, zero broken pip dependencies, and a clean compile status. However, prior code reviews identified critical data integrity issues (the C1 training-versus-inference lag feature mismatch) that required rigorous auditing of raw records, explicit calendar grid reconstruction, elimination of stale fallbacks, model retraining, and frontend SaaS refinement.

---

## 2. Repository Structure & File Inventory

```
RetailIQ/
├── .streamlit/
│   └── config.toml               # Streamlit theme & headless server configuration
├── .venv/                        # Python 3.11.9 virtual environment
├── app/                          # Streamlit Production Application
│   ├── Home.py                   # Executive Overview & Retail KPI Command Center
│   └── pages/
│       ├── 1_Products.py         # SKU Demand & Inventory Catalog Management
│       ├── 2_Demand_Forecast.py  # Dual-Engine Forecasting (Store ML & SKU Engine)
│       ├── 3_Replenishment.py    # Autonomous Replenishment Reorder Suggestions
│       ├── 4_Inventory.py        # Stock Health, Turnover, and Stockout Risk Matrix
│       ├── 5_Analytics.py        # Trend Analytics, Channel Breakdown & Seasonality
│       ├── 6_Model_Performance.py# Benchmarks, Residuals & Fixed-Origin Validation
│       └── 7_Settings.py         # Currency Switcher (EUR, USD, GBP, INR) & Theme
├── data/
│   ├── raw/
│   │   ├── train.csv             # 1,017,209 raw historical store transaction records
│   │   ├── store.csv             # 1,115 store metadata attributes
│   │   ├── test.csv              # Rossmann test set
│   │   └── sample_submission.csv
│   └── processed/
│       └── train_features_sample.csv # 9,420-row reconstructed continuous daily dataset
├── docs/                         # Architecture, Audits, Benchmarks & Methodology
├── models/
│   ├── hist_gradient_boosting.joblib
│   ├── hist_gradient_boosting_meta.json
│   ├── high_demand_classifier.joblib
│   └── high_demand_classifier_meta.json
├── retailiq/                     # Core Business Logic & Machine Learning Package
│   ├── data/                     # Ingestion, Demo Data, EDA, Validation, Grid Build
│   ├── preprocessing/            # Domain Cleaning, Calendar Reconstruction
│   ├── features/                 # Leakage-Free Temporal, Lag & Rolling Engineering
│   ├── forecasting/              # Models, Baselines, Recursive Engine, Classifier, Time Series
│   ├── evaluation/               # Dual-Mode Chronological Validator, Metrics
│   ├── explainability/           # Feature Attribution, PDP & Surrogate Diagnostics
│   └── services/                 # Currency Converter, Dashboard Service, Theme, UI
├── tests/                        # 66 Automated Unit & Regression Tests
└── requirements.txt              # Pinned Python package dependencies
```

---

## 3. Preprocessing, Features & Forecasting State

### 3.1 Preprocessing (`retailiq/preprocessing/cleaner.py`)
- **Capabilities:** Imputes `CompetitionDistance` using training-set medians, normalizes `StateHoliday` representations, parses promotional intervals (`Promo2`), computes active competition age in months without future lookahead, and encodes store types and assortment codes.
- **Calendar Reconstruction:** Features `ensure_complete_daily_calendar(df)` to ensure a continuous daily grid (`freq="D"`). Missing dates (e.g. Store 20 refurbishments) are filled with `Open=0`, `Sales=0.0`, `Customers=0.0`, and static store attributes are forward/backward filled.

### 3.2 Feature Engineering (`retailiq/features/engineer.py`)
- **Features Created:** Cyclical day-of-week and month trigonometric encodings (`sin_dayofweek`, `cos_month`), calendar flags (`is_month_start`, `is_month_end`, `quarter`), backward-looking historical lags (`sales_lag_1`, `sales_lag_7`, `sales_lag_14`, `sales_lag_21`, `sales_lag_28`), and shifted rolling statistics (`sales_rolling_mean_7`, `sales_rolling_std_7`, `14`, `28`).
- **Target Leakage Safeguard:** Shift of 1 ensures day $t$'s sales are excluded from rolling statistics.

### 3.3 Forecasting & Inference (`retailiq/forecasting/`)
- **Recursive Multi-Step Forecaster (`recursive.py`):** Autonomously simulates multi-step horizons from fixed origin date $T$. Zero future actual validation sales are ingested. When stores are confirmed closed (`Open == 0`), deterministic zero sales are output.
- **Stale Fallback Elimination:** The legacy `sales_series.dropna().iloc[0]` fallback (which injected February 2013 sales into Monday inferences) has been replaced with clean zero-defaulting.
- **Heuristic Baselines (`baselines.py`):** Includes `PreviousDayBaseline` (Lag 1), `SameWeekdayBaseline` (Lag 7), and `MovingAverageBaseline` (7D). Evaluated under both rolling 1-step and fixed-origin multi-step modes.

---

## 4. Evaluation & Benchmarking Audit

- **Evaluation Split:** Final 42 calendar days (`2015-06-19` to `2015-07-31`).
- **Cohort Scope:** 10 representative stores (`[2, 3, 11, 14, 15, 17, 18, 20, 21, 24]`).
- **Open Observation Count:** 370 open trading observations (37 open dates $\times$ 10 stores). 60 closed Sunday observations are preserved in the calendar grid for lag continuity but filtered out during loss evaluation.
- **Metrics Evaluated:** MAE, RMSE, WAPE, MAPE, RMSPE, $R^2$, and Mean Bias Error.
- **Dual-Mode Results Summary:**
  - **Fixed-Origin Multi-Step:** HistGradientBoosting (9.00% WAPE, €616.66 MAE, $R^2$ 0.8597), Random Forest (9.88% WAPE, €677.39 MAE), Ridge Regression (11.19% WAPE).
  - **Rolling One-Step:** HistGradientBoosting (8.45% WAPE, €579.29 MAE, $R^2$ 0.8875), Random Forest (9.23% WAPE).

---

## 5. Frontend & UI UX State

### 5.1 Streamlit Dashboard (`app/`)
- Multi-page architecture across 7 subpages and Home overview.
- Real-time multi-currency support (EUR, USD, GBP, INR) with validated mathematical conversion.
- Dual-theme engine: **Modern Tech** (Slate/Indigo/Cyan) and **Nature Premium** (Forest/Sage/Gold).
- **Identified UI Polish Needs:**
  1. Compact `REAL DATA` vs. `DEMO DATA` badge indicators to replace verbose warning blocks.
  2. Expandable "Data & Methodology" disclosure sections.
  3. Clean KPI cards and refined Plotly styling.

### 5.2 Marketing Website Requirement
- The project requires a dedicated, decoupled Next.js 15+ marketing website in `website/` with an interactive hero rotating phrase, signature sticky scroll story (Understand, Forecast, Optimize), feature bento grid, and verified benchmark showcase.

---

## 6. INT395 Academic Syllabus Mapping State

RetailIQ implements core B.Tech CSE AI/ML syllabus units:
- **Unit I (Preprocessing & EDA):** Outlier bounds, median competition imputation, cyclical encodings, PCA analysis.
- **Unit II (Supervised Learning):** Classification algorithms (Logistic Regression, Decision Trees, KNN, Random Forest, High-Demand Surge Classifier).
- **Unit III (Ensemble & Explainability):** HistGradientBoosting, Random Forests, feature importances, partial dependence plots.
- **Unit IV (Regression):** Linear, Ridge, Lasso, Polynomial, Decision Tree, Random Forest Regressors.
- **Unit V (Time-Series Analysis):** Moving averages, lag seasonality, SARIMAX confidence bounds.
- **Unit VI (Model Lifecycle):** Time-series cross-validation, fixed-origin vs. rolling evaluation, serialization, deployment guides.

---

## 7. Current Test & Quality Assurance Status

- **Automated Tests:** 66 unit tests passing (`Ran 66 tests in 46.192s, OK`).
- **Compilation:** Clean (`python -m compileall -q app retailiq tests`).
- **Dependencies:** Clean (`pip check: No broken requirements found`).
- **Security & Privacy:** No API keys, credentials, or private secrets in source code. Raw datasets preserved without modification.

