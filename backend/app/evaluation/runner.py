"""Offline evaluation with explicitly SIMULATED relevance feedback.

The category labels are used only to simulate relevance judgments and compute
metrics. Retrieval itself uses image feature vectors only.
"""
from __future__ import annotations

import json
import time
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

from app.relevance_feedback.iteration import run_iteration
from app.relevance_feedback.reweighting_type1 import FeedbackPolicy
from app.retrieval.engine import search
from app.retrieval.index import FeatureIndex

from .metrics import average_precision_at_k, f1_score, precision_at_k, recall_at_k


def select_queries(index: FeatureIndex, per_category: int, seed: int) -> list[int]:
    """Balanced random sample: ``per_category`` queries from every labelled category."""
    rng = np.random.default_rng(seed)
    chosen: list[int] = []
    for lab in sorted(set(index.labels[index.labels >= 0].tolist())):
        ids = index.ids[index.labels == lab]
        n = min(per_category, len(ids))
        chosen += sorted(rng.choice(ids, size=n, replace=False).tolist())
    return chosen


def run_experiment(index: FeatureIndex, top_k: int = 20, queries_per_category: int = 5, iterations: int = 3,
                   seed: int = 42, policy: FeedbackPolicy | None = None, out_dir: str | Path | None = None) -> dict:
    if not index.has_labels:
        raise ValueError("The index has no category labels: offline evaluation impossible")
    if top_k < 1 or iterations < 0 or queries_per_category < 1:
        raise ValueError("top_k and queries_per_category must be positive; iterations must be non-negative")
    policy = policy or FeedbackPolicy()
    if policy.query_mode != "relevant_mean" or policy.include_query_as_relevant:
        raise ValueError("The reference Type-1 experiment requires query_mode='relevant_mean' and include_query_as_relevant=False")

    queries = select_queries(index, queries_per_category, seed)
    cat_size = {int(l): int((index.labels == l).sum()) for l in set(index.labels.tolist()) if l >= 0}
    rows, weights_log, weight_history_lengths, feedback_log = [], [], [], []
    for qid in queries:
        qlab = index.label_of(qid)
        total_rel = cat_size[qlab] - 1  # query itself excluded from the corpus ranking
        qvec = index.vector(qid).astype(np.float32, copy=True)
        weights = np.ones(index.dim, dtype=np.float64)
        full = search(index, qvec, weights, len(index), exclude_id=qid)
        weight_history = [weights.copy()]
        pending_times = dict(weight_update_time_ms=0.0, query_update_time_ms=0.0,
                             iteration_total_time_ms=full.elapsed_ms)

        for iteration in range(iterations + 1):
            ranked_ids = full.ids
            ranked_labels = np.array([index.label_of(int(i)) for i in ranked_ids])
            full_relevant = ranked_labels == qlab
            top_relevant = full_relevant[:top_k]
            p = precision_at_k(top_relevant)
            r = recall_at_k(top_relevant, total_rel)
            ap = average_precision_at_k(full_relevant, total_rel)
            rows.append(dict(
                query_id=qid, category=qlab, category_name=index.label_names.get(qlab, str(qlab)),
                iteration=iteration, method="baseline" if iteration == 0 else "reweighting_type1",
                precision=p, recall=r, f1=f1_score(p, r), average_precision=ap,
                search_time_ms=full.elapsed_ms, n_relevant_fed=None, **pending_times,
            ))
            if iteration == iterations:
                break

            # Simulated judgments are restricted to the Top-K actually shown to a user.
            retrieved_ids = ranked_ids[:top_k].tolist()
            relevant_ids = [int(image_id) for image_id, is_rel in zip(retrieved_ids, top_relevant) if is_rel]
            feedback_log.append(dict(query_id=qid, iteration=iteration, retrieved=retrieved_ids,
                                     relevant=relevant_ids, feedback_type="SIMULATED_FROM_CATEGORY_LABELS"))

            t0 = time.perf_counter()
            updated = run_iteration(index, qvec, retrieved_ids, relevant_ids, weights, len(index), qid, policy)
            elapsed_total = (time.perf_counter() - t0) * 1000.0
            if not updated.type1.updated or updated.search is None:
                # No fabricated feedback: keep the previous ranking and record the reason.
                rows[-1]["feedback_warning"] = updated.type1.warning
                break
            qvec = updated.query_vec.copy()
            weights = updated.type1.weights.copy()
            full = updated.search
            rows[-1]["n_relevant_fed"] = len(relevant_ids)
            pending_times = dict(weight_update_time_ms=updated.weight_update_ms,
                                 query_update_time_ms=updated.query_update_ms,
                                 iteration_total_time_ms=updated.weight_update_ms + updated.query_update_ms + full.elapsed_ms)
            weight_history.append(weights.copy())

        # Pad only the storage tensor; retain true lengths so stopped sessions do not
        # contaminate later-iteration family-weight averages.
        weight_history_lengths.append(len(weight_history))
        while len(weight_history) < iterations + 1:
            weight_history.append(weight_history[-1].copy())
        weights_log.append(np.stack(weight_history[:iterations + 1]))

    df = pd.DataFrame(rows)
    metrics = ["precision", "recall", "f1", "average_precision", "search_time_ms",
               "weight_update_time_ms", "query_update_time_ms", "iteration_total_time_ms"]
    summary = df.groupby("iteration")[metrics].agg(["mean", "std"])
    summary.columns = [f"{a}_{b}" for a, b in summary.columns]
    summary = summary.reset_index().rename(columns={"average_precision_mean": "MAP", "average_precision_std": "AP_std"})
    by_cat = df.groupby(["category", "category_name", "iteration"])[["precision", "recall", "f1", "average_precision"]].mean().reset_index()
    weight_tensor = np.stack(weights_log)
    family_rows = []
    for iteration in sorted(df["iteration"].unique().tolist()):
        active_weights = [weight_tensor[i, int(iteration), :] for i, length in enumerate(weight_history_lengths)
                          if length > int(iteration)]
        if not active_weights:
            continue
        mean_weights = np.stack(active_weights).mean(axis=0)
        global_mean = float(mean_weights.mean()) or 1.0
        for block in index.config.block_layout():
            block_mean = float(mean_weights[block["start"]:block["end"]].mean())
            family_rows.append(dict(iteration=iteration, family=block["name"],
                                    mean_weight=block_mean, relative_importance=block_mean / global_mean))
    params = dict(top_k=top_k, queries_per_category=queries_per_category, iterations=iterations, seed=seed,
                  policy=policy.to_dict(), n_queries=len(queries), n_indexed=len(index),
                  feature_dim=index.dim, feature_config=index.config.to_dict(),
                  feedback_type="SIMULATED (ground-truth categories; only Top-K results are judged)",
                  average_precision_scope="full ranked corpus excluding query",
                  created_at=datetime.now(timezone.utc).isoformat(), query_ids=queries)
    result = dict(params=params, summary=json.loads(summary.to_json(orient="records")),
                  by_category=json.loads(by_cat.to_json(orient="records")), weight_families=family_rows)
    if out_dir:
        out = Path(out_dir); out.mkdir(parents=True, exist_ok=True)
        df.to_csv(out / "per_query.csv", index=False)
        summary.to_csv(out / "summary_by_iteration.csv", index=False)
        by_cat.to_csv(out / "by_category.csv", index=False)
        pd.DataFrame(family_rows).to_csv(out / "weight_families.csv", index=False)
        np.savez_compressed(out / "weights.npz", query_ids=np.array(queries), weights=np.stack(weights_log),
                            history_lengths=np.array(weight_history_lengths, dtype=np.int64))
        (out / "feedback_log.json").write_text(json.dumps(feedback_log, indent=2))
        (out / "params.json").write_text(json.dumps(params, indent=2))
        (out / "summary.json").write_text(json.dumps(result, indent=2))
    return result
