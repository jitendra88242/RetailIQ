# RetailIQ Forecasting Benchmark & Audit Report

> [!IMPORTANT]
> **C1 Feature Alignment Correction Status:**
> The benchmarks below were computed using the **corrected calendar-aligned feature pipeline** >(100% calendar parity across lags 1, 7, 14, 21, 28). All previous benchmarks reported prior to >the C1 audit are **SUPERSEDED** because they were evaluated on row-shifted datasets where closed Sundays >had been removed, causing an 8-day phase shift and 2013-stale fallbacks on Mondays.


**Validation Period:** Final 42 Days Holdout (2015-06-19 to 2015-07-31)
**Validation Cohort Scope:** 10-store sample cohort (Stores 2, 3, 11, 14, 15, 17, 18, 20, 21, 24) across 37 trading dates (370 open-day observations). Not full 1,115 stores.
**Audit Scope:** Rigorous distinction between Fixed-Origin Multi-Step Forecasting and Rolling 1-Step-Ahead Evaluation.

---
### 1. Fixed-Origin Multi-Step Forecasting (Autonomous Horizon)
> *Methodology:* Fixed forecast origin $T$ (2015-06-18). Zero validation sales observations are available after $T$. Lags and rolling statistics are dynamically updated using model predictions.
| Model | Type | MAE (€) | RMSE (€) | WAPE (%) | RMSPE (%) | R² | Bias (€) | Samples |
|---|---|---|---|---|---|---|---|---|
| **HistGradientBoosting** | Supervised ML | €606.30 | €863.68 | 8.84% | 11.45% | 0.8669 | €150.94 | 370 |
| **Random Forest** | Supervised ML | €724.17 | €1,067.63 | 10.56% | 13.61% | 0.7966 | €236.03 | 370 |
| **Ridge Regression** | Supervised ML | €774.80 | €1,011.35 | 11.30% | 16.62% | 0.8175 | €229.18 | 370 |
| **Decision Tree** | Supervised ML | €843.42 | €1,207.26 | 12.30% | 16.54% | 0.7399 | €50.83 | 370 |
| **Baseline: Same Weekday (Lag 7)** | Heuristic Baseline | €1,483.53 | €2,012.53 | 21.64% | 33.32% | 0.2772 | €526.92 | 370 |
| **Baseline: Moving Average (7D)** | Heuristic Baseline | €1,571.96 | €1,960.15 | 22.93% | 36.74% | 0.3144 | €329.04 | 370 |
| **Baseline: Previous Day (Lag 1)** | Heuristic Baseline | €1,604.76 | €2,022.85 | 23.41% | 39.71% | 0.2698 | €369.94 | 370 |

---
### 2. Rolling One-Step-Ahead Evaluation (Daily Re-anchored)
> *Methodology:* Evaluates 1-day-ahead predictive power when ground-truth actuals from day $t-1$ are ingested daily.
| Model | Type | MAE (€) | RMSE (€) | WAPE (%) | RMSPE (%) | R² | Bias (€) | Samples |
|---|---|---|---|---|---|---|---|---|
| **HistGradientBoosting** | Supervised ML | €572.99 | €789.88 | 8.36% | 10.81% | 0.8887 | €58.24 | 370 |
| **Random Forest** | Supervised ML | €627.93 | €872.64 | 9.16% | 11.55% | 0.8641 | €90.58 | 370 |
| **Ridge Regression** | Supervised ML | €733.76 | €968.15 | 10.70% | 14.83% | 0.8327 | €105.70 | 370 |
| **Decision Tree** | Supervised ML | €760.93 | €1,026.53 | 11.10% | 13.85% | 0.8120 | €35.03 | 370 |
| **Baseline: Moving Average (7D)** | Heuristic Baseline | €1,709.29 | €2,378.47 | 24.94% | 30.80% | -0.0095 | €-1,027.77 | 370 |
| **Baseline: Same Weekday (Lag 7)** | Heuristic Baseline | €2,243.36 | €2,846.92 | 32.73% | 42.02% | -0.4463 | €-70.68 | 370 |
| **Baseline: Previous Day (Lag 1)** | Heuristic Baseline | €2,245.51 | €3,701.96 | 32.76% | 49.29% | -1.4455 | €-826.03 | 370 |

---
### 3. Academic Audit Conclusions
1. **Fixed-Origin Baseline Outperformance:** Under strict fixed-origin multi-step forecasting, top model `HistGradientBoosting` achieved **€606.30 MAE (WAPE 8.84%)** vs best heuristic baseline (`Baseline: Same Weekday (Lag 7)`) at **€1,483.53 MAE (WAPE 21.64%)** — representing a **59.13% error reduction**.
2. **Evaluation Mode Clarity:** Under 1-day **Rolling One-Step-Ahead** evaluation (where actual daily sales are ingested daily), top model `HistGradientBoosting` achieves **8.36% WAPE (€572.99 MAE)**. Under autonomous 42-day **Fixed-Origin Multi-Step** forecasting without any validation actuals, `HistGradientBoosting` is the top-performing model at **8.84% WAPE (€606.30 MAE)**, followed by `Random Forest` at **10.56% WAPE (€724.17 MAE)**.
3. **Cohort Sample Scope Disclosure:** Evaluation is conducted on a 10-store validation cohort comprising 370 open trading observations (37 open dates x 10 stores). Full 1,115-store evaluation is omitted to maintain fast, reproducible benchmarks.
4. **Zero-Leakage Verification:** Fixed-origin predictions were verified via target perturbation tests: corrupting validation sales produces zero variance in model predictions.