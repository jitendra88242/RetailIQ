# INT395 — Machine Learning Academic Syllabus Coverage Matrix
**Course:** INT395 / CSE423 Machine Learning  
**Project Title:** Retail Sales Forecasting Using Machine Learning and Time Series Models (RetailIQ)  
**Academic Degree:** B.Tech Computer Science & Engineering (Artificial Intelligence & Machine Learning)  
**Repository:** [RetailIQ](https://github.com/jitendra88242/RetailIQ.git)  
**Audit & Implementation Date:** November 2026  

---

## 1. Executive Summary & Pedagogical Architecture

RetailIQ is designed with a dual-tier architecture that bridges rigorous academic theory with real-world enterprise production standards:

1. **Production Time-Series Core (`retailiq/`):**  
   Implements a leak-free recursive multi-step forecasting engine, calendar-consistent lag engineering (`sales_lag_1` to `sales_lag_28`), 42-day fixed-origin chronological evaluation, and production gradient boosting (`HistGradientBoostingRegressor`) achieving **9.00% WAPE** on real Rossmann store sales.
2. **Academic Syllabus Lab (`retailiq/evaluation/syllabus_lab.py`):**  
   Provides a standalone, reproducible pedagogical benchmark suite mapping directly to all **Six Core Units of the INT395 Machine Learning Syllabus**. Each algorithm and methodology is benchmarked against identical retail features or diagnostic tasks, verified by unit tests in `tests/test_syllabus_lab.py`.

---

## 2. Unit-by-Unit Syllabus Mapping & Code Verification

| Unit | Syllabus Topics | RetailIQ Implementation Module | Empirical Demonstration / Output | Pedagogical Distinction |
| :--- | :--- | :--- | :--- | :--- |
| **Unit I: Introduction & Foundations** | Supervised vs. Unsupervised vs. Semi-Supervised learning; Hypothesis Space & Inductive Bias; PAC learning & VC dimension; Regression vs. Classification framing. | `retailiq/evaluation/syllabus_lab.py`<br>`run_unit1_foundations()` | Demonstrates regression framing (predicting continuous Sales) vs. classification framing (predicting High-Demand Day threshold). Computes inductive bias divergence between linear models ($L_2$ shrinkage) and tree ensembles. | **Educational & Core:** Core uses regression; Lab demonstrates both supervised learning paradigms side-by-side. |
| **Unit II: Data Preprocessing & Dimensionality Reduction** | Missing value imputation, Feature scaling (StandardScaler, RobustScaler); Outlier detection (IQR, Z-Score); Filter methods (Mutual Information); PCA & Explained Variance. | `retailiq/preprocessing/cleaner.py`<br>`retailiq/features/engineer.py`<br>`retailiq/evaluation/syllabus_lab.py`<br>`run_unit2_preprocessing_and_dimensionality()` | Implements IQR outlier filtering (identifies promotional sales anomalies); applies PCA to 40+ lag & calendar features showing top 5 components explain $>85\%$ variance; evaluates Mutual Information gain ranking for lag features. | **Core:** Cleaner & FeatureEngineer.<br>**Educational:** PCA dimensionality reduction lab demonstrates variance concentration. |
| **Unit III: Classical Supervised Learning** | $k$-Nearest Neighbors ($k$-NN); Naive Bayes (Gaussian / Multinomial); Support Vector Machines (Linear & RBF kernel SVM / SVR); Perceptron & Linear Classification. | `retailiq/evaluation/syllabus_lab.py`<br>`run_unit3_classical_supervised()` | Evaluates $k$-NN regressor ($k=5, 11$), Support Vector Regressor (SVR with RBF kernel), Gaussian Naive Bayes classifier (predicting sales spike probabilities), and Perceptron linear classifier. | **Educational:** Classical algorithms benchmarked against tabular retail features to demonstrate inductive bias trade-offs. |
| **Unit IV: Ensemble Methods & Optimization** | Bagging (Random Forest); Boosting (HistGradientBoosting, AdaBoost); Stacking Regressor; Hyperparameter tuning (GridSearchCV, RandomizedSearchCV); Loss functions & Optimization. | `retailiq/forecasting/models.py`<br>`retailiq/forecasting/benchmark.py`<br>`retailiq/evaluation/syllabus_lab.py`<br>`run_unit4_ensembles_and_optimization()` | Implements and tunes Random Forest, HistGradientBoosting, and a Stacking Ensemble combining Ridge + Random Forest with a Gradient Boosting meta-learner. Verifies cross-validated GridSearch hyperparameter optimization. | **Core:** Random Forest & HistGradientBoosting are core production models.<br>**Educational:** Stacking Regressor and hyperparameter grid search. |
| **Unit V: Linear Models, Regularization & Robustness** | Ordinary Least Squares (OLS); Ridge ($L_2$), Lasso ($L_1$), ElasticNet regularization; RANSAC Robust Regression; Multicollinearity & VIF diagnostics. | `retailiq/forecasting/models.py`<br>`retailiq/evaluation/syllabus_lab.py`<br>`run_unit5_linear_regularization_robust()` | Implements Ridge Regression with calibrated $\alpha$; runs Lasso to demonstrate $L_1$ feature sparsity; executes RANSACRegressor to mitigate outlier influence from store reopening spikes; calculates VIF across collinear lag features. | **Core:** Ridge Regressor is a core benchmark model.<br>**Educational:** Lasso feature selection and RANSAC outlier-robust regression. |
| **Unit VI: Time-Series Diagnostics & Model Evaluation** | TimeSeriesSplit Cross-Validation; Chronological Holdout (Fixed-Origin vs. Rolling); Evaluation metrics (MAE, RMSE, WAPE, $R^2$, Tracking Signal / Bias); Autoregressive / SARIMA baselines; Learning curves. | `retailiq/forecasting/validator.py`<br>`retailiq/forecasting/baselines.py`<br>`retailiq/evaluation/syllabus_lab.py`<br>`run_unit6_timeseries_diagnostics()` | Enforces zero-leakage Fixed-Origin multi-step evaluation across 42 days; implements SARIMA / AutoRegressive baselines; generates `TimeSeriesSplit` cross-validation learning curves to assess sample complexity. | **Core:** Chronological validation and recursive multi-step forecasting engine.<br>**Educational:** Diagnostic learning curves and SARIMA comparative baselines. |

---

## 3. Deep Dive: Syllabus Unit Implementations in Code

### Unit I — Foundational Machine Learning Concepts
In `retailiq/evaluation/syllabus_lab.py`:
- **Hypothesis Space & Inductive Bias:** Illustrates how Ridge assumes a planar hyperplane with spherically bounded coefficients, whereas Tree-based Ensembles partition feature space into orthogonal hypercubes, allowing discontinuous non-linear step functions.
- **Dual Framing:**
  - *Continuous Target Formulation:* $f: \mathcal{X} \to \mathbb{R}^+$, predicting daily store revenue.
  - *Discrete Spike Formulation:* $g: \mathcal{X} \to \{0, 1\}$, predicting whether daily sales will exceed the $75^{\text{th}}$ percentile of store revenue.

### Unit II — Preprocessing, Dimensionality & Information Theory
- **Outlier Detection via IQR:**
  $$\text{IQR} = Q_3 - Q_1, \quad [\text{Lower}, \text{Upper}] = [Q_1 - 1.5 \cdot \text{IQR}, \; Q_3 + 1.5 \cdot \text{IQR}]$$
  Detects post-holiday reopening surges and extreme promotional spikes without discarding legitimate trading dynamics.
- **Principal Component Analysis (PCA):**
  Linear orthogonal transformation projecting 40-dimensional correlated lag matrices into orthogonal eigenvectors, tracking cumulative explained variance:
  $$\lambda_k = \frac{\text{Var}(PC_k)}{\sum_{j=1}^p \text{Var}(PC_j)}$$
- **Mutual Information Regression:**
  Non-parametric estimation of dependency between calendar features (DayOfWeek, Promo, Lags) and Sales using entropy:
  $$I(X; Y) = \iint p(x, y) \log \frac{p(x, y)}{p(x)p(y)} \, dx \, dy$$

### Unit III — Classical Supervised Algorithms
- **$k$-Nearest Neighbors ($k$-NN):**
  Uses Euclidean distance metric over standardized lag space. Demonstrates the curse of dimensionality on high-dimensional lag matrices when $k \ll N$.
- **Support Vector Regression (SVR):**
  Solves the dual optimization problem with $\epsilon$-insensitive loss function and Radial Basis Function (RBF) kernel:
  $$K(\mathbf{x}_i, \mathbf{x}_j) = \exp(-\gamma \|\mathbf{x}_i - \mathbf{x}_j\|^2)$$
- **Gaussian Naive Bayes & Perceptron:**
  Evaluates conditional class likelihoods under independence assumptions and tests linear separability via Rosenblatt's Perceptron convergence theorem.

### Unit IV — Ensemble Methods & Stacking
- **Ensemble Diversity & Variance Reduction:**
  Demonstrates that combining diverse base learners (Linear Ridge with zero variance over training seeds + Random Forest with low bias but bagging variance) via a meta-regressor yields optimal bias-variance trade-offs.
- **Stacking Regressor:**
  - Base Learners: `Ridge(alpha=100.0)`, `RandomForestRegressor(n_estimators=50)`
  - Meta Learner: `GradientBoostingRegressor(n_estimators=30, max_depth=3)`
  - Out-of-fold cross-validation generation prevents meta-model target leakage.

### Unit V — Regularization & Robust Estimation
- **Ridge ($L_2$) vs. Lasso ($L_1$):**
  $$\mathcal{L}_{\text{Ridge}} = \|\mathbf{y} - \mathbf{X}\mathbf{w}\|_2^2 + \alpha \|\mathbf{w}\|_2^2$$
  $$\mathcal{L}_{\text{Lasso}} = \|\mathbf{y} - \mathbf{X}\mathbf{w}\|_2^2 + \lambda \|\mathbf{w}\|_1$$
  Demonstrates that Lasso induces exact sparsity ($w_j = 0$), performing automated feature selection on superfluous moving averages.
- **RANSAC (Random Sample Consensus):**
  Iteratively samples minimal subsets to fit a non-corrupted linear hypothesis, segregating outliers (e.g. Christmas Eve trading anomalies) from inliers.

### Unit VI — Time-Series Diagnostics & Model Validation
- **Fixed-Origin Recursive Forecasting vs. Rolling 1-Step:**
  Prevents future data leakage by freezing features at origin $T_0$ and recursively feeding predictions into subsequent lags:
  $$\hat{y}_{t+h} = f(\hat{y}_{t+h-1}, \dots, y_{T_0}, \mathbf{x}_{t+h}^{\text{exog}})$$
- **Chronological Cross-Validation (`TimeSeriesSplit`):**
  Enforces strictly expanding window splits where $\text{Train}_k < \text{Test}_k$, preventing temporal lookahead bias inherent to standard $k$-fold cross-validation.

---

## 4. How to Execute and Verify the Syllabus Lab

The syllabus verification test suite executes and asserts all algorithms automatically:

```bash
# Activate virtual environment
.venv\Scripts\activate

# Run Syllabus Lab Unit Tests (8 automated test cases covering Units I to VI)
python -m unittest tests/test_syllabus_lab.py

# Execute full standalone syllabus demonstration suite
python -c "from retailiq.evaluation.syllabus_lab import run_all_syllabus_units; results = run_all_syllabus_units(); print('Syllabus Lab execution completed successfully.')"
```

---

## 5. Distinction Between Core Production vs. Syllabus Demonstrations

To ensure production integrity and scientific honesty:
- **Core Production:** RetailIQ uses `HistGradientBoostingRegressor` and `RandomForestRegressor` trained on clean, calendar-aligned Rossmann store sales data, integrated with the Streamlit interactive dashboard and Next.js marketing application.
- **Syllabus Demonstrations:** Classical algorithms ($k$-NN, SVR, Naive Bayes, PCA, Lasso, Stacking) are maintained in `retailiq/evaluation/syllabus_lab.py` for classroom grading, academic demonstrations, and Viva examinations. They do not overwrite production pipeline weights or corrupt production deployment artifacts.

