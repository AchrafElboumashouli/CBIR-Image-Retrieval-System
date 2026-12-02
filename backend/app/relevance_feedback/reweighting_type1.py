r"""Re-weighting Type-1 (Renuka Devi SM, IJARCCE 5(11), 2016, eq. (5)).

    w_i^(k+1) = (eps + sigma_Nr,i^k) / (eps + sigma_rel,i^k),     eps = 0.0001

* sigma_Nr,i^k  : std of component i over the N_r images retrieved at iteration k (D_k)
* sigma_rel,i^k : std of component i over the relevant images R_k of iteration k
* one weight per feature component (no family-level substitution)
* weights are recomputed from (D_k, R_k) at each iteration (not cumulative)
* non-relevant images are NOT used by Type-1 (they are only stored)

Implementation policies NOT specified by the article (documented in docs/):
* std is the population std (ddof = 0), so a single sample gives sigma = 0;
* the application does not count the original query as an implicit relevant sample;
* when fewer than ``min_relevant`` relevant samples are available the weights are
  left unchanged and a warning is returned (no relevant sample is ever fabricated).
"""
from __future__ import annotations

from dataclasses import asdict, dataclass
import math

import numpy as np

EPSILON = 0.0001


@dataclass
class FeedbackPolicy:
    epsilon: float = EPSILON
    min_relevant: int = 1                  # at least one explicitly relevant result
    include_query_as_relevant: bool = False
    accumulate_relevant: bool = False      # False = article-literal (R_k of iteration k only)
    query_mode: str = "relevant_mean"      # mean of the explicitly relevant vectors (Table 1)
    ddof: int = 0

    def __post_init__(self) -> None:
        if not math.isfinite(self.epsilon) or self.epsilon <= 0:
            raise ValueError("epsilon must be a finite positive number")
        if isinstance(self.min_relevant, bool) or not isinstance(self.min_relevant, int) or self.min_relevant < 1:
            raise ValueError("min_relevant must be an integer >= 1")
        if isinstance(self.ddof, bool) or not isinstance(self.ddof, int) or self.ddof < 0:
            raise ValueError("ddof must be a non-negative integer")
        if self.query_mode not in {"relevant_mean", "original"}:
            raise ValueError("query_mode must be 'relevant_mean' or 'original'")

    def to_dict(self) -> dict:
        return asdict(self)

    @classmethod
    def from_dict(cls, d: dict | None) -> "FeedbackPolicy":
        d = d or {}
        return cls(**{k: d[k] for k in cls.__dataclass_fields__ if k in d})


@dataclass
class Type1Result:
    weights: np.ndarray
    sigma_retrieved: np.ndarray
    sigma_relevant: np.ndarray | None
    n_retrieved: int
    n_relevant: int
    updated: bool
    warning: str | None = None


def _check(name: str, m: np.ndarray) -> np.ndarray:
    m = np.asarray(m, dtype=np.float64)
    if m.ndim != 2:
        raise ValueError(f"{name} must be a 2-D array (n_samples, n_features)")
    if m.shape[1] == 0:
        raise ValueError(f"{name} must contain at least one feature")
    if not np.all(np.isfinite(m)):
        raise ValueError(f"{name} contains invalid (non-finite) feature values")
    return m


def type1_weights(
    retrieved: np.ndarray,
    relevant: np.ndarray,
    epsilon: float = EPSILON,
    ddof: int = 0,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Return (weights, retrieved std, relevant std) from equation (5)."""
    retrieved, relevant = _check("retrieved", retrieved), _check("relevant", relevant)
    if not np.isfinite(epsilon) or epsilon <= 0:
        raise ValueError("epsilon must be a finite positive number")
    if isinstance(ddof, bool) or not isinstance(ddof, int) or ddof < 0:
        raise ValueError("ddof must be a non-negative integer")
    if retrieved.shape[0] == 0 or relevant.shape[0] == 0:
        raise ValueError("retrieved and relevant sets must be non-empty")
    if retrieved.shape[1] != relevant.shape[1]:
        raise ValueError("retrieved and relevant have different dimensions")
    if retrieved.shape[0] <= ddof or relevant.shape[0] <= ddof:
        raise ValueError("each sample set must contain more rows than ddof")
    s_nr = retrieved.std(axis=0, ddof=ddof)
    s_rel = relevant.std(axis=0, ddof=ddof)
    return (epsilon + s_nr) / (epsilon + s_rel), s_nr, s_rel


def update_weights(retrieved: np.ndarray, relevant: np.ndarray, previous_weights: np.ndarray,
                   policy: FeedbackPolicy | None = None) -> Type1Result:
    """Apply Type-1 with robust handling of insufficient feedback.

    ``relevant`` must already contain every relevant sample to use (including the
    query when ``policy.include_query_as_relevant``) - the caller builds it.
    """
    policy = policy or FeedbackPolicy()
    retrieved = _check("retrieved", retrieved)
    relevant_input = np.asarray(relevant)
    if relevant_input.size or relevant_input.ndim == 2:
        relevant = _check("relevant", relevant_input)
    elif relevant_input.ndim == 1 and relevant_input.size == 0:
        relevant = np.empty((0, retrieved.shape[1]))
    else:
        raise ValueError("relevant must be a 2-D feature matrix")
    if relevant.shape[1] != retrieved.shape[1]:
        raise ValueError("retrieved and relevant have different dimensions")
    previous_weights = np.asarray(previous_weights, dtype=np.float64)
    if (previous_weights.shape != (retrieved.shape[1],)
            or not np.all(np.isfinite(previous_weights))
            or np.any(previous_weights < 0)
            or previous_weights.sum() <= 0):
        raise ValueError("previous_weights must be finite, non-negative, positive-sum, and match the feature dimension")
    n_nr, n_rel = retrieved.shape[0], relevant.shape[0]
    s_nr = retrieved.std(axis=0) if n_nr else np.zeros(retrieved.shape[1])
    if n_nr == 0:
        return Type1Result(previous_weights, s_nr, None, 0, n_rel, False, "No retrieved images: weights unchanged.")
    if n_nr <= policy.ddof:
        raise ValueError("retrieved sample count must be greater than ddof")
    if n_rel == 0:
        return Type1Result(previous_weights, s_nr, None, n_nr, 0, False,
                           "No relevant image: weights unchanged (mark at least one relevant image).")
    if n_rel < policy.min_relevant:
        s_rel = relevant.std(axis=0)
        return Type1Result(previous_weights, s_nr, s_rel, n_nr, n_rel, False,
                           f"Only {n_rel} relevant sample(s) (minimum {policy.min_relevant}; the query counts as one when "
                           "enabled): the standard deviation is not meaningful, weights unchanged. "
                           f"Mark at least {policy.min_relevant} relevant image(s).")
    w, s_nr, s_rel = type1_weights(retrieved, relevant, policy.epsilon, policy.ddof)
    return Type1Result(w, s_nr, s_rel, n_nr, n_rel, True, None)
