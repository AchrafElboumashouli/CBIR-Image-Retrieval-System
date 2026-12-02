r"""Feature normalisation (``zscore_block``).

1. Component-wise z-score using database statistics (mean_i, std_i):
       z_i = (x_i - mean_i) / std_i        (std_i < 1e-8 -> std_i = 1)
2. Block balancing: every descriptor block b is divided by sqrt(dim_b), so the
   *total* contribution of a block to the squared distance is comparable
   whatever its dimensionality (a 128-bin histogram cannot dominate a
   10-bin LBP histogram automatically).

The statistics are fitted once at indexing time and saved in
``normalization.npz``; queries MUST use the very same transformation.
"""
from __future__ import annotations

from pathlib import Path

import numpy as np

from .config import FeatureConfig

EPS_STD = 1e-8


class FeatureNormalizer:
    def __init__(self, mean: np.ndarray, std: np.ndarray, scale: np.ndarray, mode: str = "zscore_block"):
        self.mean, self.std, self.scale, self.mode = mean, std, scale, mode

    @classmethod
    def fit(cls, raw: np.ndarray, config: FeatureConfig) -> "FeatureNormalizer":
        if raw.ndim != 2 or raw.shape[1] != config.dim:
            raise ValueError(f"raw matrix must be (N,{config.dim}), got {raw.shape}")
        mean = raw.mean(axis=0)
        std = raw.std(axis=0)
        std = np.where(std < EPS_STD, 1.0, std)
        scale = np.ones(config.dim)
        if config.normalization == "zscore_block":
            for b in config.block_layout():
                scale[b["start"]:b["end"]] = 1.0 / np.sqrt(b["dim"])
        elif config.normalization == "none":
            mean, std = np.zeros(config.dim), np.ones(config.dim)
        else:
            raise ValueError(f"Unknown normalization: {config.normalization}")
        return cls(mean, std, scale, config.normalization)

    def transform(self, x: np.ndarray) -> np.ndarray:
        return ((x - self.mean) / self.std * self.scale).astype(np.float32)

    def save(self, path: str | Path) -> None:
        np.savez(path, mean=self.mean, std=self.std, scale=self.scale, mode=np.array(self.mode))

    @classmethod
    def load(cls, path: str | Path) -> "FeatureNormalizer":
        z = np.load(path, allow_pickle=False)
        return cls(z["mean"], z["std"], z["scale"], str(z["mode"]))
