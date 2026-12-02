"""One relevance-feedback iteration (shared by the web service and the evaluator)."""
from __future__ import annotations

from dataclasses import dataclass
import time

import numpy as np

from app.retrieval.engine import SearchOutput, search
from app.retrieval.index import FeatureIndex

from .reweighting_type1 import FeedbackPolicy, Type1Result, update_weights


@dataclass
class IterationOutput:
    type1: Type1Result
    query_vec: np.ndarray
    search: SearchOutput | None       # None when the weights were not updated
    weight_update_ms: float = 0.0
    query_update_ms: float = 0.0


def run_iteration(index: FeatureIndex, query_vec: np.ndarray, retrieved_ids, relevant_ids,
                  previous_weights: np.ndarray, top_k: int, exclude_id: int | None,
                  policy: FeedbackPolicy | None = None) -> IterationOutput:
    """Compute Type-1 weights from D_k / R_k, then re-rank the whole database."""
    policy = policy or FeedbackPolicy()
    query_vec = np.asarray(query_vec, dtype=np.float32)
    if query_vec.ndim != 1 or query_vec.shape[0] != index.dim or not np.all(np.isfinite(query_vec)):
        raise ValueError("query_vec must be a finite 1-D vector matching the index dimension")
    if top_k < 1:
        raise ValueError("top_k must be >= 1")
    if len(set(retrieved_ids)) != len(retrieved_ids):
        raise ValueError("retrieved_ids must not contain duplicates")
    if len(set(relevant_ids)) != len(relevant_ids):
        raise ValueError("relevant_ids must not contain duplicates")
    rows = lambda ids: np.array([index.row_of(i) for i in ids], dtype=int)  # noqa: E731
    missing = [i for i in list(retrieved_ids) + list(relevant_ids) if index.row_of(i) is None]
    if missing:
        raise KeyError(f"Missing image vectors for ids: {missing[:5]}")
    if not set(relevant_ids).issubset(set(retrieved_ids)):
        raise ValueError("Every relevant image must belong to the retrieved set of the current iteration")
    retrieved = index.features[rows(retrieved_ids)] if len(retrieved_ids) else np.empty((0, index.dim))
    rel = index.features[rows(relevant_ids)] if len(relevant_ids) else np.empty((0, index.dim))
    if policy.include_query_as_relevant:
        # Kept only for backwards-compatible experiments; strict Type-1 default is False.
        rel = np.vstack([rel, query_vec[None, :]])
    t_weights = time.perf_counter()
    res = update_weights(retrieved, rel, previous_weights, policy)
    weight_update_ms = (time.perf_counter() - t_weights) * 1000.0
    if not res.updated:
        return IterationOutput(res, query_vec, None, weight_update_ms, 0.0)
    t_query = time.perf_counter()
    if policy.query_mode == "relevant_mean":
        q = rel.mean(axis=0).astype(np.float32)
    elif policy.query_mode == "original":
        q = query_vec
    else:
        raise ValueError(f"Unknown query_mode: {policy.query_mode}")
    query_update_ms = (time.perf_counter() - t_query) * 1000.0
    return IterationOutput(res, q, search(index, q, res.weights, top_k, exclude_id),
                           weight_update_ms, query_update_ms)
