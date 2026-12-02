"""Retrieval metrics. ``rel`` is a boolean list in rank order (top-K)."""
from __future__ import annotations

import numpy as np


def precision_at_k(rel) -> float:
    rel = np.asarray(rel, dtype=bool)
    return float(rel.sum() / len(rel)) if len(rel) else 0.0


def recall_at_k(rel, total_relevant: int) -> float:
    return float(np.sum(rel) / total_relevant) if total_relevant > 0 else 0.0


def f1_score(p: float, r: float) -> float:
    return 0.0 if p + r == 0 else 2 * p * r / (p + r)


def average_precision_at_k(rel, total_relevant: int) -> float:
    """Average Precision over the supplied ranking.

    For MAP, pass the complete ranked corpus (excluding the query itself), not only
    the first K results. The denominator is the total number of relevant corpus
    images for the query.
    """
    rel = np.asarray(rel, dtype=bool)
    if len(rel) == 0 or total_relevant <= 0:
        return 0.0
    cum = np.cumsum(rel)
    prec = cum / (np.arange(len(rel)) + 1)
    return float((prec * rel).sum() / total_relevant)
