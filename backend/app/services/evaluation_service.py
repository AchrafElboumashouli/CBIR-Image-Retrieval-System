from __future__ import annotations

from datetime import datetime, timezone

import numpy as np
from flask import current_app

from app.evaluation.metrics import average_precision_at_k, f1_score, precision_at_k, recall_at_k
from app.extensions import db
from app.models import EvaluationRecord, Image, RelevanceFeedback, SearchResult, SearchSession
from app.services import image_service
from app.retrieval.index import get_index
from app.utils.errors import fail


def _session_snapshot(session: SearchSession) -> dict:
    idx = get_index(current_app.config["FEATURES_DIR"])
    query_image = db.session.get(Image, session.query_image_id)
    query_filename = query_image.filename if query_image else f"Query image for session {session.id}"
    query_index_id = query_image.index_id if query_image else None
    if query_index_id is None:
        query_index_id = (session.policy or {}).get("exclude_id")

    query_label = None
    if query_index_id is not None:
        try:
            query_label = int(idx.label_of(int(query_index_id)))
        except (KeyError, IndexError, TypeError, ValueError):
            query_label = None
        if query_label is not None and query_label < 0:
            query_label = None

    total_relevant = 0
    if query_label is not None:
        total_relevant = int((idx.labels == query_label).sum())
        if query_index_id is not None and int(query_index_id) in set(int(x) for x in idx.ids):
            total_relevant = max(0, total_relevant - 1)

    summary, by_category = [], []
    category_name = idx.label_names.get(query_label, str(query_label)) if query_label is not None else "Current query"
    for meta in (session.iterations_meta or []):
        iteration = int(meta["iteration"])
        rows = (SearchResult.query.filter_by(session_id=session.id, iteration=iteration)
                .order_by(SearchResult.rank).all())
        if not rows:
            continue
        image_ids = [row.image_id for row in rows]
        images = {im.id: im for im in Image.query.filter(Image.id.in_(image_ids)).all()}
        feedback = RelevanceFeedback.query.filter_by(session_id=session.id, iteration=iteration).all()
        feedback_by_image = {f.image_id: f.relevance for f in feedback}
        rel_flags, judged_flags = [], []
        for row in rows:
            image = images.get(row.image_id)
            result_label = None
            if image is not None and image.index_id is not None:
                try:
                    result_label = int(idx.label_of(int(image.index_id)))
                except (KeyError, IndexError, TypeError, ValueError):
                    result_label = None
                if result_label is not None and result_label < 0:
                    result_label = None
            if query_label is not None:
                rel_flags.append(result_label is not None and result_label == query_label)
            else:
                judgement = feedback_by_image.get(row.image_id)
                if judgement in ("relevant", "non_relevant"):
                    judged_flags.append(judgement == "relevant")

        if query_label is not None:
            precision = precision_at_k(rel_flags)
            recall = recall_at_k(rel_flags, total_relevant)
            f1 = f1_score(precision, recall)
            ap = average_precision_at_k(rel_flags, total_relevant)
            evaluated, relevant = len(rel_flags), int(sum(rel_flags))
            source = "dataset_ground_truth"
        elif judged_flags:
            precision, recall, f1, ap = precision_at_k(judged_flags), None, None, None
            evaluated, relevant = len(judged_flags), int(sum(judged_flags))
            source = "explicit_user_judgements"
        else:
            precision = recall = f1 = ap = None
            evaluated = relevant = 0
            source = "ground_truth_unavailable"

        elapsed = float(meta.get("time_ms", 0.0))
        summary.append({
            "iteration": iteration, "method": meta.get("method", "AI Search"),
            "precision_mean": precision, "precision_std": 0.0 if precision is not None else None,
            "recall_mean": recall, "recall_std": 0.0 if recall is not None else None,
            "f1_mean": f1, "f1_std": 0.0 if f1 is not None else None,
            "MAP": ap, "AP_std": 0.0 if ap is not None else None,
            "search_time_ms_mean": elapsed, "iteration_total_time_ms_mean": elapsed,
            "evaluated": evaluated, "relevant_retrieved": relevant, "metrics_source": source,
        })
        if query_label is not None:
            by_category.append({
                "category": int(query_label), "category_name": category_name, "iteration": iteration,
                "precision": precision, "recall": recall, "f1": f1, "average_precision": ap,
            })

    params = {
        "n_queries": 1, "top_k": session.top_k, "iterations": max(0, len(summary) - 1),
        "feedback_type": (
            "Real search results evaluated against dataset category labels" if query_label is not None
            else "Actual AI Search results and explicit user judgements; corpus ground truth unavailable"
        ),
    }
    note = None if query_label is not None else (
        "This query has no matching labelled dataset category. Precision is calculated only from images "
        "explicitly marked relevant or non-relevant. Recall, F1 and Average Precision require complete "
        "ground truth and are therefore not reported."
    )
    return {
        "session_id": session.id, "query_filename": query_filename, "top_k": session.top_k,
        "current_iteration": session.current_iteration, "iterations": session.iterations_meta or [],
        "ground_truth": {"category": category_name, "source": "indexed dataset category labels"} if query_label is not None else None,
        "evaluation_available": any(x["precision_mean"] is not None for x in summary),
        "evaluation_note": note,
        "result": {"params": params, "summary": summary, "by_category": by_category, "weight_families": []},
    }


def save_search_evaluation(session: SearchSession) -> EvaluationRecord:
    snapshot = _session_snapshot(session)
    record = EvaluationRecord.query.filter_by(user_id=session.user_id, session_id=session.id).first()
    if record is not None and record.is_deleted:
        return record
    if record is None:
        record = EvaluationRecord(
            user_id=session.user_id, session_id=session.id,
            title=f"{snapshot['query_filename']} · Search #{session.id}",
            query_filename=snapshot["query_filename"], snapshot=snapshot,
        )
        db.session.add(record)
    else:
        record.query_filename = snapshot["query_filename"]
        record.title = f"{snapshot['query_filename']} · Search #{session.id}"
        record.snapshot = snapshot
    db.session.commit()
    return record


def _record_payload(record: EvaluationRecord) -> dict:
    return {
        "id": record.id, "session_id": record.session_id, "title": record.title,
        "query_filename": record.query_filename, "created_at": record.created_at.isoformat(),
        "updated_at": record.updated_at.isoformat(), **(record.snapshot or {}),
    }


def history(user_id: int) -> dict:
    # Backfill sessions created before this feature was installed, when still present.
    for session in SearchSession.query.filter_by(user_id=user_id).order_by(SearchSession.created_at.asc()).all():
        try:
            save_search_evaluation(session)
        except Exception:
            db.session.rollback()
            current_app.logger.exception("Could not backfill evaluation for search session %s", session.id)

    records = (EvaluationRecord.query.filter_by(user_id=user_id, is_deleted=False)
               .order_by(EvaluationRecord.updated_at.desc(), EvaluationRecord.id.desc()).all())
    payloads = [_record_payload(record) for record in records]
    latest_metrics = []
    for item in payloads:
        rows = item.get("result", {}).get("summary", [])
        if rows:
            latest_metrics.append(rows[-1])
    def mean(key):
        values = [float(row[key]) for row in latest_metrics if row.get(key) is not None]
        return float(np.mean(values)) if values else None
    aggregate = {
        "evaluation_count": len(payloads),
        "precision_mean": mean("precision_mean"),
        "recall_mean": mean("recall_mean"),
        "f1_mean": mean("f1_mean"),
        "AP_at_k_mean": mean("MAP"),
        "search_time_ms_mean": mean("search_time_ms_mean"),
        "metrics_count": sum(
            1 for row in latest_metrics
            if any(row.get(key) is not None for key in ("precision_mean", "recall_mean", "f1_mean", "MAP"))
        ),
    }
    return {"evaluations": payloads, "aggregate": aggregate}


def get_record(user_id: int, record_id: int) -> dict:
    record = EvaluationRecord.query.filter_by(id=record_id, user_id=user_id, is_deleted=False).first()
    if record is None:
        fail(404, "Saved evaluation not found")
    return _record_payload(record)


def get_by_session(user_id: int, session_id: int) -> dict:
    record = EvaluationRecord.query.filter_by(user_id=user_id, session_id=session_id).first()
    if record is not None:
        if record.is_deleted:
            fail(404, "Saved evaluation was deleted")
        return _record_payload(record)
    session = SearchSession.query.filter_by(id=session_id, user_id=user_id).first()
    if session is None:
        fail(404, "Saved evaluation not found. This search session has no saved evaluation snapshot.")
    return _record_payload(save_search_evaluation(session))


def run(params: dict) -> dict:
    from datetime import datetime, timezone
    from flask import current_app
    from app.evaluation.runner import run_experiment
    from app.relevance_feedback.reweighting_type1 import FeedbackPolicy
    from app.services.search_service import load_index
    idx = load_index()
    if not idx.has_labels:
        fail(400, "The index has no category labels: offline evaluation is impossible")
    top_k = int(params.get("top_k", 20))
    per_cat = int(params.get("queries_per_category", 5))
    iters = int(params.get("iterations", 3))
    if not (1 <= top_k <= 200 and 1 <= per_cat <= 50 and 1 <= iters <= 10):
        fail(400, "top_k in [1,200], queries_per_category in [1,50], iterations in [1,10]")
    name = "run_" + datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    out = current_app.config["EVALUATION_DIR"] / name
    res = run_experiment(idx, top_k, per_cat, iters, int(params.get("seed", 42)), FeedbackPolicy(), out)
    res["run"] = name
    return res


def list_runs() -> list[str]:
    d = current_app.config["EVALUATION_DIR"]
    return sorted([p.name for p in d.glob("run_*") if (p / "summary.json").exists()]) if d.exists() else []


def get(run: str | None) -> dict:
    import json
    runs = list_runs()
    if not runs:
        return {"runs": [], "result": None}
    name = run or runs[-1]
    if name not in runs:
        fail(404, "Unknown evaluation run")
    res = json.loads((current_app.config["EVALUATION_DIR"] / name / "summary.json").read_text())
    return {"runs": runs, "run": name, "result": res}
