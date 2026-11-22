"""
RetailIQ Model Serialization and Artifact Persistence.

Saves and loads fitted forecasting models and metadata using Joblib and JSON,
enforcing strict feature schema validation before inference.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
import joblib
import pandas as pd
from retailiq.forecasting.models import ModelWrapper

DEFAULT_MODELS_DIR = Path("models")


def save_forecaster(
    model_wrapper: ModelWrapper,
    models_dir: Path | str = DEFAULT_MODELS_DIR,
    model_id: Optional[str] = None,
) -> Tuple[Path, Path]:
    """
    Save fitted model pipeline and corresponding JSON metadata.
    
    Returns:
        Tuple of (model_file_path, metadata_file_path)
    """
    if not model_wrapper.is_fitted:
        raise ValueError(f"Cannot serialize unfitted model: {model_wrapper.name}")

    save_dir = Path(models_dir)
    save_dir.mkdir(parents=True, exist_ok=True)

    base_name = model_id or model_wrapper.name.lower().replace(" ", "_")
    model_path = save_dir / f"{base_name}.joblib"
    meta_path = save_dir / f"{base_name}_meta.json"

    # Save model pipeline
    joblib.dump(model_wrapper.estimator, model_path)

    # Save metadata
    metadata = {
        "name": model_wrapper.name,
        "features": model_wrapper.features,
        "feature_count": len(model_wrapper.features),
        "training_time_seconds": model_wrapper.training_time_seconds,
        "training_date_range": model_wrapper.training_date_range,
        "validation_metrics": model_wrapper.validation_metrics,
    }

    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(metadata, f, indent=2)

    return model_path, meta_path


def load_forecaster(
    model_id: str,
    models_dir: Path | str = DEFAULT_MODELS_DIR,
) -> ModelWrapper:
    """
    Load a serialized model and its feature metadata securely from models directory.
    """
    save_dir = Path(models_dir).resolve()
    base_name = model_id.lower().replace(" ", "_")
    model_path = (save_dir / f"{base_name}.joblib").resolve()
    meta_path = (save_dir / f"{base_name}_meta.json").resolve()

    # Fallback to normalized name without underscores if needed
    if not model_path.exists():
        alt_name = base_name.replace("_", "")
        alt_model_path = (save_dir / f"{alt_name}.joblib").resolve()
        alt_meta_path = (save_dir / f"{alt_name}_meta.json").resolve()
        if alt_model_path.exists() and alt_meta_path.exists():
            model_path = alt_model_path
            meta_path = alt_meta_path

    # Security check: Ensure file path stays within models_dir
    if not str(model_path).startswith(str(save_dir)):
        raise PermissionError(f"Attempted path traversal to {model_path}")

    if not model_path.exists():
        raise FileNotFoundError(f"Model file not found: {model_path}")
    if not meta_path.exists():
        raise FileNotFoundError(f"Model metadata not found: {meta_path}")

    estimator = joblib.load(model_path)
    with open(meta_path, "r", encoding="utf-8") as f:
        meta = json.load(f)

    wrapper = ModelWrapper(
        name=meta.get("name", base_name),
        estimator=estimator,
        features=meta.get("features", []),
    )
    wrapper.is_fitted = True
    wrapper.training_time_seconds = meta.get("training_time_seconds", 0.0)
    wrapper.training_date_range = meta.get("training_date_range", "")
    wrapper.validation_metrics = meta.get("validation_metrics", {})
    return wrapper


def validate_inference_features(
    df: pd.DataFrame,
    required_features: List[str],
) -> List[str]:
    """
    Verify that an input dataframe contains all required features for inference.
    Returns list of any missing features.
    """
    missing = [f for f in required_features if f not in df.columns]
    return missing

