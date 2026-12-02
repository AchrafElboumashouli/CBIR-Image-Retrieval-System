"""Offline feature index: loading and access (NumPy files + metadata)."""
from __future__ import annotations

import json
import threading
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd

from app.descriptors.config import FeatureConfig
from app.descriptors.normalization import FeatureNormalizer

FILES = {
    "features": "image_features.npy",          # normalised, float32 (N, D)
    "raw": "image_features_raw.npy",           # raw (N, D) float32
    "ids": "image_ids.npy",                    # int64 (N,)
    "metadata": "metadata.csv",
    "labels": "category_labels.csv",
    "config": "feature_configuration.json",
    "normalizer": "normalization.npz",
    "report": "indexing_report.json",
}


@dataclass
class FeatureIndex:
    directory: Path
    config: FeatureConfig
    normalizer: FeatureNormalizer
    features: np.ndarray            # (N, D) normalised
    ids: np.ndarray                 # (N,) stable image ids (metadata.csv image_id)
    labels: np.ndarray              # (N,) int, -1 when unknown
    label_names: dict[int, str]
    metadata: pd.DataFrame          # indexed by image_id

    def __len__(self) -> int:
        return len(self.ids)

    @property
    def dim(self) -> int:
        return self.features.shape[1]

    @property
    def has_labels(self) -> bool:
        return bool(np.any(self.labels >= 0))

    def row_of(self, image_id: int) -> int | None:
        r = self._row.get(int(image_id))
        return r

    def vector(self, image_id: int) -> np.ndarray:
        r = self.row_of(image_id)
        if r is None:
            raise KeyError(f"image id {image_id} not in index")
        return self.features[r]

    def label_of(self, image_id: int) -> int:
        r = self.row_of(image_id)
        return -1 if r is None else int(self.labels[r])

    def __post_init__(self):
        self._row = {int(i): r for r, i in enumerate(self.ids)}

    @classmethod
    def load(cls, directory: str | Path) -> "FeatureIndex":
        d = Path(directory)
        missing = [f for f in ("features", "ids", "metadata", "config", "normalizer") if not (d / FILES[f]).exists()]
        if missing:
            raise FileNotFoundError(f"Index incomplete in {d}: missing {[FILES[m] for m in missing]}")
        config = FeatureConfig.load(d / FILES["config"])
        features = np.load(d / FILES["features"])
        ids = np.load(d / FILES["ids"])
        if features.shape != (len(ids), config.dim):
            raise ValueError(f"Inconsistent index: features {features.shape}, ids {len(ids)}, dim {config.dim}")
        if not np.all(np.isfinite(features)):
            raise ValueError("Index contains non-finite values")
        meta = pd.read_csv(d / FILES["metadata"]).set_index("image_id", drop=False)
        labels = np.full(len(ids), -1, dtype=np.int64)
        names: dict[int, str] = {}
        lp = d / FILES["labels"]
        if lp.exists():
            ldf = pd.read_csv(lp).set_index("image_id")
            lab = ldf["label"].reindex(ids).fillna(-1).astype(np.int64).to_numpy()
            labels = lab
            names = {int(r.label): str(r.label_name) for r in ldf.drop_duplicates("label").itertuples() if r.label >= 0}
        return cls(d, config, FeatureNormalizer.load(d / FILES["normalizer"]), features, ids, labels, names, meta)

    def report(self) -> dict:
        p = self.directory / FILES["report"]
        return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}


_lock = threading.Lock()
_cache: dict[str, FeatureIndex] = {}


def get_index(directory: str | Path, reload: bool = False) -> FeatureIndex:
    key = str(Path(directory).resolve())
    with _lock:
        if reload or key not in _cache:
            _cache[key] = FeatureIndex.load(directory)
        return _cache[key]


def clear_cache() -> None:
    with _lock:
        _cache.clear()
