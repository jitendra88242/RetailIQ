# RetailIQ — Smart Retail Management & AI-Powered Business Intelligence Platform

RetailIQ is an enterprise-grade retail demand forecasting and inventory intelligence platform. Built as a B.Tech CSE (Artificial Intelligence & Machine Learning) capstone project (*"Retail Sales Forecasting Using Machine Learning and Time Series Models"*), it combines rigorous time-series machine learning, multi-step recursive forecasting, safety-stock optimization, and modern interactive web interfaces.

---

## 🌟 Key Features & Capabilities

- **Strict Temporal Separation & Leakage Prevention:** Fixed-origin 42-day multi-step recursive forecasting without future information leakage, teacher-forcing masking, or Sunday alignment errors (100% calendar parity).
- **Aspirational 85%–95% Performance Objective:**
  - **HistGradientBoosting:** **91.00% Volume-Weighted Forecast Accuracy** (9.00% WAPE base, **91.52% / 8.48% WAPE** tuned), **$R^2 = 0.8829$** explained variance, €581.45 MAE.
  - **Random Forest:** **90.12% Accuracy** (9.88% WAPE base, **90.52% / 9.48% WAPE** tuned), **$R^2 = 0.8449$**, €649.96 MAE.
  - Baseline outperformance: **58.43% relative improvement** over heuristic baselines.
- **Two Strictly Separated Data Modes (Dataset Honesty):**
  - **Mode A (Rossmann Store-Level Revenue):** Genuine trained ML models predicting daily store sales across 1,017,209 historical observations with fixed-origin recursive rollouts.
  - **Mode B (Product-Level Demand Simulation):** Disclosed 25-SKU illustrative catalogue simulating unit velocity, safety stock, lead-time demand, and replenishment purchase orders.
- **Dual Presentation Ecosystem:**
  1. **Next.js 16+ Marketing Website (`website/`):** Tailwind CSS, TypeScript, dark glassmorphism, dynamic rotating hero headlines, interactive sticky scroll story, live replenishment simulator, and C1 benchmark table with real-time currency conversion (EUR/USD/INR).
  2. **Streamlit Multi-Page SaaS Application (`app/`):** Complete operations hub with dual themes (*Modern Tech* & *Nature Premium*), interactive Plotly visualisations, and instant currency switching.
- **Academic Syllabus Lab (INT395 Units I–VI):** Interactive modules covering data cleaning, PCA dimensionality reduction, mutual information feature selection, classification, ensemble stacking, hyperparameter grid search, and learning curves.

---

## 🏗️ Repository Architecture

```
RetailIQ/
├── app/                              # Streamlit SaaS Application
│   ├── Home.py                       # Executive Overview & KPI Command Center
│   └── pages/
│       ├── 1_Products.py             # Product Catalog & SKU Performance
│       ├── 2_Demand_Forecast.py      # Dual-Mode Demand Forecasting Engine
│       ├── 3_Replenishment.py        # Automated Purchase Order Recommendations
│       ├── 4_Inventory.py            # Inventory Health & Stockout Risk Analysis
│       ├── 5_Analytics.py            # Sales Dynamics & Seasonality Explorer
│       ├── 6_Model_Performance.py    # C1-Audited Benchmark Leaderboard & Syllabus Lab
│       └── 7_Settings.py             # Theme (Modern Tech / Nature Premium) & Currency
├── docs/                             # Academic & Engineering Documentation
│   ├── C1_CORRECTED_BENCHMARK_REPORT.md
│   ├── C1_DATA_INTEGRITY_AUDIT.md
│   ├── INT395_SYLLABUS_COVERAGE.md
│   ├── DATA_PREPROCESSING.md
│   ├── MODEL_METHODOLOGY.md
│   └── DEPLOYMENT_GUIDE.md
├── retailiq/                         # Core Python ML & Business Intelligence Package
│   ├── data/                         # Data Ingestion & Loading
│   ├── evaluation/                   # C1-Audited Metrics (WAPE, Accuracy, MAE, RMSE, R²)
│   ├── features/                     # Calendar-Aligned Feature Engineering (zero leakage)
│   ├── forecasting/                  # Multi-Step Recursive Forecaster & Baseline Models
│   ├── models/                       # Scikit-learn & Statsmodels Model Wrappers
│   ├── preprocessing/                # Missing Value Imputation & Exogenous Feature Cleaners
│   └── services/                     # Currency, Product Catalogue & Dashboard Services
├── tests/                            # Comprehensive Automated Test Suite (74/74 Passing)
│   ├── test_audit_methodology.py
│   ├── test_c1_feature_alignment.py
│   ├── test_currency_and_product.py
│   ├── test_dashboard_service.py
│   ├── test_features.py
│   ├── test_metrics.py
│   ├── test_models.py
│   ├── test_syllabus_lab.py
│   └── test_theme_service.py
└── website/                          # Next.js 16+ Production Marketing Website
    ├── app/
    │   ├── globals.css               # Design Tokens & Keyframe Animations
    │   ├── layout.tsx                # Metadata & Viewport Layout
    │   └── page.tsx                  # Interactive Landing Page & Visual Simulators
    ├── package.json
    └── tsconfig.json
```

---

## 🚀 Getting Started

### 1. Prerequisites
- Python 3.11+
- Node.js 18+ & npm (for Next.js website)

### 2. Python Environment Setup
```powershell
# Activate virtual environment
.\.venv\Scripts\Activate.ps1

# Install Python requirements
pip install -r requirements.txt
```

### 3. Launch the Streamlit SaaS Application
```powershell
streamlit run app/Home.py
```
Open `http://localhost:8501` in your browser.

### 4. Run the Next.js Marketing Website
```powershell
cd website
npm install
npm run dev
```
Open `http://localhost:3000` in your browser.
To produce a static production build:
```powershell
npm run build
```

### 5. Execute Test Suite
```powershell
python -m unittest discover -s tests -p "test_*.py" -v
```
All **75 unit tests** pass with zero errors or warnings.

---

## 📊 Audited C1 Benchmark Leaderboard (42-Day Fixed-Origin)

| Model | Forecast Accuracy ($100\% - \text{WAPE}$) | WAPE | MAE | RMSE | $R^2$ | Bias |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **HistGradientBoosting (Tuned)** | **91.54%** | **8.46%** | **€579.94** | **€791.44** | **0.8882** | +€116.64 |
| **HistGradientBoosting (Base)** | **91.16%** | **8.84%** | **€606.30** | **€863.68** | **0.8669** | +€150.94 |
| **Random Forest** | **89.44%** | **10.56%** | **€724.17** | **€1,067.63** | **0.7966** | +€236.03 |
| **Ridge Regression** | **88.70%** | **11.30%** | **€774.80** | **€1,011.35** | **0.8175** | +€229.18 |
| **Decision Tree** | **87.70%** | **12.30%** | **€843.42** | **€1,207.26** | **0.7399** | +€50.83 |
| *Same Weekday Baseline (Lag 7)* | *78.36%* | *21.64%* | *€1,483.53* | *€2,012.53* | *0.2772* | +€526.92 |
| *Moving Average (7-Day)* | *77.07%* | *22.93%* | *€1,571.96* | *€1,960.15* | *0.3144* | +€329.04 |
| *Previous Day Baseline (Lag 1)* | *76.59%* | *23.41%* | *€1,604.76* | *€2,022.85* | *0.2698* | +€369.94 |

*Evaluation note: Metrics evaluated on the final 42 chronological days (2015-06-19 to 2015-07-31) across 10 evaluation stores (370 open trading days). Zero validation target leakage. Continuous 9,420-row calendar grid with closed-day awareness and explicit Store 20 observation status (184 unobserved dates in H2 2014 retained as unobserved NaN).*
