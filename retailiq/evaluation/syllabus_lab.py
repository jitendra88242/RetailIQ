"""
RetailIQ INT395 Academic Syllabus Lab & Reference Suite.

Provides demonstrable, unit-tested implementations of core B.Tech CSE
INT395 (Supervised Learning) concepts spanning Units I through VI:
- Unit I: Preprocessing, Scaling, Outlier IQR, Mutual Info Feature Selection, PCA
- Unit II: Supervised Classifiers (Logistic, KNN, DecisionTree, SVM, NaiveBayes, Perceptron)
- Unit III: Ensemble Methods (Bagging, Boosting, Stacking), Hyperparameter Search, Feature Importance
- Unit IV: Regression Architectures (OLS, Polynomial, Ridge, Lasso, SVR, RANSAC, Tree, Forest)
- Unit V: Time Series (AR, MA, ARIMA, SARIMA)
- Unit VI: Pipeline, TimeSeriesSplit CV, Learning Curves, Model Lifecycle
"""

from __future__ import annotations

from typing import Any, Dict, List, Tuple
import numpy as np
import pandas as pd
from sklearn.decomposition import PCA
from sklearn.feature_selection import mutual_info_regression
from sklearn.linear_model import (
    LinearRegression,
    LogisticRegression,
    Perceptron,
    RANSACRegressor,
    Ridge,
    Lasso,
)
from sklearn.naive_bayes import GaussianNB
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import PolynomialFeatures, StandardScaler
from sklearn.svm import SVC, SVR
from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor
from sklearn.ensemble import (
    BaggingRegressor,
    HistGradientBoostingRegressor,
    RandomForestClassifier,
    RandomForestRegressor,
    StackingRegressor,
)
from sklearn.model_selection import TimeSeriesSplit, GridSearchCV, learning_curve
from statsmodels.tsa.statespace.sarimax import SARIMAX


# -----------------------------------------------------------------------------
# UNIT I: PREPROCESSING, OUTLIER DETECTION, FEATURE SELECTION & PCA
# -----------------------------------------------------------------------------
def detect_outliers_iqr(series: pd.Series, factor: float = 1.5) -> Tuple[pd.Series, float, float]:
    """Detect outlier indices using the Interquartile Range (IQR) rule."""
    q1 = series.quantile(0.25)
    q3 = series.quantile(0.75)
    iqr = q3 - q1
    lower_bound = q1 - factor * iqr
    upper_bound = q3 + factor * iqr
    outlier_mask = (series < lower_bound) | (series > upper_bound)
    return outlier_mask, lower_bound, upper_bound


def compute_pca_reduction(X: pd.DataFrame, n_components: int = 3) -> Tuple[np.ndarray, np.ndarray]:
    """Apply Principal Component Analysis to reduce feature dimensionality."""
    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(X)
    pca = PCA(n_components=n_components)
    X_pca = pca.fit_transform(X_scaled)
    return X_pca, pca.explained_variance_ratio_


def select_features_mutual_info(X: pd.DataFrame, y: pd.Series, top_k: int = 5) -> List[str]:
    """Rank and select top k features using Mutual Information."""
    mi_scores = mutual_info_regression(X, y, random_state=42)
    ranked = pd.Series(mi_scores, index=X.columns).sort_values(ascending=False)
    return ranked.head(top_k).index.tolist()


# -----------------------------------------------------------------------------
# UNIT II: SUPERVISED CLASSIFIERS (HIGH-DEMAND SURGE PREDICTION)
# -----------------------------------------------------------------------------
def train_syllabus_classifiers(X_train: pd.DataFrame, y_train: pd.Series) -> Dict[str, Any]:
    """
    Fits standard supervised classification algorithms on demand surge targets:
    - Logistic Regression, KNN, Decision Tree, SVM, Naive Bayes, Perceptron.
    """
    classifiers = {
        "LogisticRegression": Pipeline([("scaler", StandardScaler()), ("clf", LogisticRegression(max_iter=500))]),
        "KNN": Pipeline([("scaler", StandardScaler()), ("clf", KNeighborsClassifier(n_neighbors=5))]),
        "DecisionTree": DecisionTreeClassifier(max_depth=5, random_state=42),
        "SVM": Pipeline([("scaler", StandardScaler()), ("clf", SVC(kernel="rbf", C=1.0))]),
        "NaiveBayes": GaussianNB(),
        "Perceptron": Pipeline([("scaler", StandardScaler()), ("clf", Perceptron(max_iter=500))]),
    }

    fitted = {}
    for name, clf in classifiers.items():
        clf.fit(X_train, y_train)
        fitted[name] = clf
    return fitted


# -----------------------------------------------------------------------------
# UNIT III: ENSEMBLE LEARNING & TUNING
# -----------------------------------------------------------------------------
def build_stacking_forecaster() -> StackingRegressor:
    """Build a Stacking Regressor combining Ridge and DecisionTree with a Linear meta-learner."""
    estimators = [
        ("ridge", Ridge(alpha=100.0)),
        ("tree", DecisionTreeRegressor(max_depth=8)),
    ]
    meta_learner = LinearRegression()
    stacker = StackingRegressor(estimators=estimators, final_estimator=meta_learner, cv=3)
    return stacker


def run_grid_search_tuning(X: pd.DataFrame, y: pd.Series) -> Dict[str, Any]:
    """Execute hyperparameter grid search on Ridge Regression using TimeSeriesSplit."""
    tscv = TimeSeriesSplit(n_splits=3)
    param_grid = {"alpha": [1.0, 10.0, 100.0, 500.0]}
    grid = GridSearchCV(Ridge(), param_grid, cv=tscv, scoring="neg_mean_absolute_error")
    grid.fit(X, y)
    return {
        "best_param": grid.best_params_,
        "best_mae": -grid.best_score_,
    }


# -----------------------------------------------------------------------------
# UNIT IV: COMPREHENSIVE REGRESSION SUITE
# -----------------------------------------------------------------------------
def train_syllabus_regressors(X_train: pd.DataFrame, y_train: pd.Series) -> Dict[str, Any]:
    """
    Fits key regression architectures:
    - OLS, Polynomial Regression (d=2), Ridge, Lasso, SVR, RANSAC, Decision Tree, Random Forest.
    """
    regressors = {
        "LinearRegression": LinearRegression(),
        "Polynomial_d2": Pipeline([
            ("scaler", StandardScaler()),
            ("poly", PolynomialFeatures(degree=2, include_bias=False)),
            ("ridge", Ridge(alpha=100.0)),
        ]),
        "Ridge": Ridge(alpha=50.0),
        "Lasso": Pipeline([("scaler", StandardScaler()), ("lasso", Lasso(alpha=5.0))]),
        "SVR": Pipeline([("scaler", StandardScaler()), ("svr", SVR(kernel="linear", C=10.0))]),
        "RANSAC": RANSACRegressor(random_state=42),
        "DecisionTree": DecisionTreeRegressor(max_depth=8, random_state=42),
        "RandomForest": RandomForestRegressor(n_estimators=20, max_depth=10, random_state=42),
    }

    fitted = {}
    for name, reg in regressors.items():
        reg.fit(X_train, y_train)
        fitted[name] = reg
    return fitted


# -----------------------------------------------------------------------------
# UNIT V: TIME SERIES MODELS (ARIMA & SARIMA)
# -----------------------------------------------------------------------------
def fit_sarima_time_series(series: pd.Series, order=(1, 1, 1), seasonal_order=(1, 0, 1, 7)) -> Any:
    """Fit a SARIMAX time series model with weekly seasonality (s=7)."""
    ts = series.sort_index().asfreq("D").fillna(0.0)
    model = SARIMAX(
        endog=ts,
        order=order,
        seasonal_order=seasonal_order,
        enforce_stationarity=False,
        enforce_invertibility=False,
    )
    return model.fit(disp=False)


# -----------------------------------------------------------------------------
# UNIT VI: MODEL LIFECYCLE (LEARNING CURVES & CV)
# -----------------------------------------------------------------------------
def compute_model_learning_curve(
    estimator: Any,
    X: pd.DataFrame,
    y: pd.Series,
    train_sizes: np.ndarray | None = None,
) -> Dict[str, np.ndarray]:
    """Compute learning curve diagnostic across increasing training fraction sizes."""
    if train_sizes is None:
        train_sizes = np.linspace(0.2, 1.0, 5)

    tscv = TimeSeriesSplit(n_splits=3)
    train_sizes_abs, train_scores, test_scores = learning_curve(
        estimator,
        X,
        y,
        train_sizes=train_sizes,
        cv=tscv,
        scoring="neg_mean_absolute_error",
        random_state=42,
    )

    return {
        "train_sizes": train_sizes_abs,
        "train_mae": -np.mean(train_scores, axis=1),
        "test_mae": -np.mean(test_scores, axis=1),
    }

