r"""Weighted (normalised) Euclidean distance, eq. (3) of Renuka Devi (2016):

    Dist(X, Y) = sqrt( sum_i w_i (x_i - y_i)^2 / sum_i w_i )

With w_i = 1 for all i this is the normalised Euclidean distance of eq. (1).
The square root is monotone, so rankings are identical with or without it;
``sqrt=False`` returns the squared form; the default returns the article form.
"""
from __future__ import annotations

import numpy as np


def weighted_euclidean(query: np.ndarray, matrix: np.ndarray, weights: np.ndarray | None = None,
                       sqrt: bool = True) -> np.ndarray:
    q = np.asarray(query, dtype=np.float64)
    m = np.asarray(matrix, dtype=np.float64)
    if q.ndim != 1:
        raise ValueError("query must be a 1-D feature vector")
    if m.ndim == 1:
        m = m[None, :]
    if m.ndim != 2:
        raise ValueError("matrix must be a 2-D feature matrix")
    if q.size == 0 or not np.all(np.isfinite(q)) or not np.all(np.isfinite(m)):
        raise ValueError("query and matrix must contain finite feature values")
    w = np.ones(q.shape[0]) if weights is None else np.asarray(weights, dtype=np.float64)
    if w.shape != q.shape or m.shape[1] != q.shape[0]:
        raise ValueError("query, matrix and weights dimensions do not match")
    if np.any(w < 0) or w.sum() <= 0 or not np.all(np.isfinite(w)):
        raise ValueError("weights must be finite, non-negative with a positive sum")
    d = ((m - q) ** 2) @ w / w.sum()
    return np.sqrt(d) if sqrt else d
