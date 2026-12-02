"""Initial CBIR engine: rank database images by weighted distance to a query."""
from __future__ import annotations

import time
from dataclasses import dataclass

import numpy as np

from .distance import weighted_euclidean
from .index import FeatureIndex


@dataclass
class SearchOutput:
    ids: np.ndarray          # image ids sorted by ascending distance
    distances: np.ndarray
    elapsed_ms: float


def search(index: FeatureIndex, query_vec: np.ndarray, weights: np.ndarray | None = None,
           top_k: int = 20, exclude_id: int | None = None) -> SearchOutput:
    """Top-K nearest images (ascending distance). ``exclude_id`` removes the query itself."""
    if top_k < 1:
        raise ValueError("top_k must be >= 1")
    t0 = time.perf_counter()
    d = weighted_euclidean(query_vec, index.features, weights)
    if exclude_id is not None:
        r = index.row_of(exclude_id)
        if r is not None:
            d[r] = np.inf
    k = min(top_k, int(np.isfinite(d).sum()))
    part = np.argpartition(d, k - 1)[:k] if k < len(d) else np.arange(len(d))
    order = part[np.lexsort((index.ids[part], d[part]))]      # ties broken by id => deterministic
    elapsed = (time.perf_counter() - t0) * 1000.0
    return SearchOutput(index.ids[order], d[order], elapsed)
