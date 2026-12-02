"""CBIR search sessions with Re-weighting Type-1 relevance feedback (DB-backed)."""
from __future__ import annotations

import numpy as np
from flask import current_app

from app.descriptors.extractor import FeatureExtractor
from app.extensions import db
from app.models import FeatureWeight, Image, RelevanceFeedback, SearchResult, SearchSession
from app.relevance_feedback.iteration import run_iteration
from app.relevance_feedback.reweighting_type1 import FeedbackPolicy
from app.retrieval.engine import search
from app.retrieval.index import FeatureIndex, get_index
from app.services import image_service
from app.utils.errors import fail

ALLOWED_POLICY_KEYS = ()  # application sessions always use the article-aligned Type-1 policy


def load_index() -> FeatureIndex:
    try:
        return get_index(current_app.config["FEATURES_DIR"])
    except FileNotFoundError as exc:
        fail(503, f"Feature index not available ({exc}). Build it with scripts/build_index.py")
    except ValueError as exc:
        fail(500, f"Feature index is inconsistent: {exc}")


def resolve_query(image: Image, idx: FeatureIndex) -> tuple[np.ndarray, int | None]:
    """Normalised query vector + id to exclude from results (the query itself, when indexed)."""
    if image.is_dataset and image.index_id is not None and idx.row_of(image.index_id) is not None:
        return idx.vector(image.index_id), int(image.index_id)
    raw = FeatureExtractor(idx.config).extract_raw(image_service.resolve_path(image))
    exclude = None
    if image.content_hash and "md5" in idx.metadata.columns:        # identical file already in the index
        same = idx.metadata.index[idx.metadata["md5"] == image.content_hash]
        exclude = int(same[0]) if len(same) else None
    return idx.normalizer.transform(raw), exclude


def _images_by_index_id(index_ids) -> dict[int, Image]:
    rows = Image.query.filter(Image.index_id.in_([int(i) for i in index_ids])).all()
    got = {r.index_id: r for r in rows}
    missing = [int(i) for i in index_ids if int(i) not in got]
    if missing:
        fail(503, "Indexed images are not registered in the gallery database. Run `flask import-dataset`.")
    return got


def _store_results(session_id: int, iteration: int, out) -> None:
    imgs = _images_by_index_id(out.ids)
    db.session.bulk_insert_mappings(SearchResult, [
        dict(session_id=session_id, image_id=imgs[int(i)].id, rank=r + 1, distance=float(d), iteration=iteration)
        for r, (i, d) in enumerate(zip(out.ids, out.distances))])


def _store_weights(session_id: int, iteration: int, w, s_nr=None, s_rel=None) -> None:
    db.session.bulk_insert_mappings(FeatureWeight, [
        dict(session_id=session_id, iteration=iteration, feature_index=i, weight=float(w[i]),
             sigma_retrieved=None if s_nr is None else float(s_nr[i]),
             sigma_relevant=None if s_rel is None else float(s_rel[i])) for i in range(len(w))])


def create_session(user_id: int, image: Image, top_k: int, policy_overrides: dict | None = None) -> SearchSession:
    idx = load_index()
    vec, exclude = resolve_query(image, idx)
    policy = FeedbackPolicy.from_dict({k: v for k, v in (policy_overrides or {}).items() if k in ALLOWED_POLICY_KEYS})
    out = search(idx, vec, None, top_k, exclude_id=exclude)             # equal weights w_i = 1
    sess = SearchSession(user_id=user_id, query_image_id=image.id, top_k=top_k, current_iteration=0,
                         policy={**policy.to_dict(), "exclude_id": exclude},
                         iterations_meta=[dict(iteration=0, time_ms=out.elapsed_ms, method="baseline (w_i = 1)",
                                               n_relevant=None, updated=True, warning=None)])
    db.session.add(sess)
    db.session.flush()
    vp = current_app.config["DATA_DIR"] / "features" / "sessions"
    vp.mkdir(parents=True, exist_ok=True)
    np.save(vp / f"{sess.id}.npy", vec)
    sess.query_vector_path = f"features/sessions/{sess.id}.npy"
    _store_results(sess.id, 0, out)
    _store_weights(sess.id, 0, np.ones(idx.dim))
    db.session.commit()
    try:
        from app.services.evaluation_service import save_search_evaluation
        save_search_evaluation(sess)
    except Exception:
        db.session.rollback()
        current_app.logger.exception("Could not save initial evaluation snapshot for search session %s", sess.id)
    return sess


def load_weights(session_id: int, iteration: int) -> np.ndarray:
    rows = (FeatureWeight.query.filter_by(session_id=session_id, iteration=iteration)
            .order_by(FeatureWeight.feature_index).all())
    return np.array([r.weight for r in rows], dtype=np.float64)


def results_view(sess: SearchSession, iteration: int | None = None) -> list[dict]:
    idx = load_index()
    it = sess.current_iteration if iteration is None else iteration
    rows = SearchResult.query.filter_by(session_id=sess.id, iteration=it).order_by(SearchResult.rank).all()
    if not rows:
        fail(404, f"No results for iteration {it}")
    imgs = {i.id: i for i in Image.query.filter(Image.id.in_([r.image_id for r in rows])).all()}
    fb = {f.image_id: f.relevance for f in RelevanceFeedback.query.filter_by(session_id=sess.id, iteration=it).all()}
    out = []
    for r in rows:
        im = imgs[r.image_id]
        lab = idx.label_of(im.index_id) if im.index_id is not None else -1
        out.append({"rank": r.rank, "distance": r.distance, "iteration": it, "relevance": fb.get(im.id, "unmarked"),
                    "category": idx.label_names.get(lab) if lab >= 0 else None,
                    "image": image_service.serialize(im, with_categories=False)})
    return out


def session_view(sess: SearchSession) -> dict:
    return {"session_id": sess.id, "query_image_id": sess.query_image_id, "top_k": sess.top_k,
            "current_iteration": sess.current_iteration, "method": "Re-weighting Type-1",
            "policy": {k: v for k, v in (sess.policy or {}).items() if k != "exclude_id"},
            "created_at": sess.created_at.isoformat(), "iterations": sess.iterations_meta or []}


def apply_feedback(sess: SearchSession, items: list[dict], iteration: int | None = None) -> dict:
    idx = load_index()
    k = sess.current_iteration
    if iteration is not None and int(iteration) != k:
        fail(409, f"Feedback must target the current iteration ({k}), got {iteration}")
    res_rows = SearchResult.query.filter_by(session_id=sess.id, iteration=k).order_by(SearchResult.rank).all()
    shown = {r.image_id for r in res_rows}
    clean: dict[int, str] = {}
    for it in items:
        try:
            iid, rel = int(it["image_id"]), str(it["relevance"])
        except (KeyError, TypeError, ValueError):
            fail(400, "Each feedback item needs image_id and relevance")
        if rel not in ("relevant", "non_relevant", "unmarked"):
            fail(400, f"Invalid relevance value: {rel}")
        if iid not in shown:
            fail(400, f"Image {iid} is not part of the results of iteration {k}")
        clean[iid] = rel                                                 # last value wins for repeated entries
    RelevanceFeedback.query.filter_by(session_id=sess.id, iteration=k).delete()   # re-submission replaces
    db.session.bulk_insert_mappings(RelevanceFeedback, [dict(session_id=sess.id, image_id=i, iteration=k, relevance=r)
                                                        for i, r in clean.items()])
    # Enforce the article-aligned policy even for sessions created by older app versions.
    policy = FeedbackPolicy()
    sess.policy = {**policy.to_dict(), "exclude_id": (sess.policy or {}).get("exclude_id")}
    rel_img_ids = {i for i, r in clean.items() if r == "relevant"}
    imgs = {i.id: i for i in Image.query.filter(Image.id.in_(list(shown | rel_img_ids))).all()}
    retrieved_ids = [imgs[r.image_id].index_id for r in res_rows]
    relevant_ids = [imgs[i].index_id for i in sorted(rel_img_ids)]
    qvec = np.load(current_app.config["DATA_DIR"] / sess.query_vector_path)
    prev_w = load_weights(sess.id, k)
    out = run_iteration(idx, qvec, retrieved_ids, relevant_ids, prev_w, sess.top_k,
                        (sess.policy or {}).get("exclude_id"), policy)
    t1 = out.type1
    meta = list(sess.iterations_meta or [])
    if not t1.updated:
        db.session.commit()
        try:
            from app.services.evaluation_service import save_search_evaluation
            save_search_evaluation(sess)
        except Exception:
            db.session.rollback()
            current_app.logger.exception("Could not refresh evaluation snapshot for search session %s", sess.id)
        return {**session_view(sess), "updated": False, "warning": t1.warning, "n_relevant": t1.n_relevant,
                "n_retrieved": t1.n_retrieved, "results": results_view(sess, k)}
    # The next feedback iteration must start from the query vector produced now.
    query_path = current_app.config["DATA_DIR"] / sess.query_vector_path
    np.save(query_path, out.query_vec)
    _store_results(sess.id, k + 1, out.search)
    _store_weights(sess.id, k + 1, t1.weights, t1.sigma_retrieved, t1.sigma_relevant)
    meta.append(dict(iteration=k + 1, time_ms=out.search.elapsed_ms, method="Re-weighting Type-1",
                     n_relevant=t1.n_relevant, n_retrieved=t1.n_retrieved, updated=True, warning=None))
    sess.iterations_meta, sess.current_iteration = meta, k + 1
    db.session.commit()
    try:
        from app.services.evaluation_service import save_search_evaluation
        save_search_evaluation(sess)
    except Exception:
        db.session.rollback()
        current_app.logger.exception("Could not refresh evaluation snapshot for search session %s", sess.id)
    return {**session_view(sess), "updated": True, "warning": None, "n_relevant": t1.n_relevant,
            "n_retrieved": t1.n_retrieved, "results": results_view(sess, k + 1)}


def weights_view(sess: SearchSession) -> dict:
    idx = load_index()
    cfg = idx.config
    blocks = cfg.block_layout()
    its = []
    for it in range(sess.current_iteration + 1):
        rows = (FeatureWeight.query.filter_by(session_id=sess.id, iteration=it)
                .order_by(FeatureWeight.feature_index).all())
        w = np.array([r.weight for r in rows])
        gm = float(w.mean()) if len(w) else 1.0
        # family-level view: arithmetic mean of the component weights of each descriptor, relative to the global mean
        fam = [{"name": b["name"], "mean_weight": float(w[b["start"]:b["end"]].mean()),
                "relative_importance": float(w[b["start"]:b["end"]].mean() / gm)} for b in blocks]
        its.append({"iteration": it, "weights": w.tolist(),
                    "sigma_retrieved": [r.sigma_retrieved for r in rows],
                    "sigma_relevant": [r.sigma_relevant for r in rows], "families": fam})
    return {"session_id": sess.id, "method": "Re-weighting Type-1", "epsilon": 0.0001,
            "feature_names": cfg.component_names(), "blocks": blocks, "iterations": its,
            "note": "w_i^(k+1) = (eps + sigma_Nr,i) / (eps + sigma_rel,i); families = mean of component weights"}


def get_session_or_404(user_id: int, session_id: int) -> SearchSession:
    s = db.session.get(SearchSession, session_id)
    if s is None or s.user_id != user_id:
        fail(404, "Search session not found")
    return s
