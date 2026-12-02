from flask import request
from flask_jwt_extended import get_jwt_identity, jwt_required
from flask_restful import Resource

from app.routes.images import get_readable
from app.services import image_service as img_svc
from app.services import search_service as svc
from app.utils.errors import fail
from app.utils.security import UploadError


def uid() -> int:
    return int(get_jwt_identity())


class SimpleSearch(Resource):
    """POST JSON {image_id, top_k} or multipart (file 'query', top_k). Uploaded queries join the gallery."""
    method_decorators = [jwt_required()]

    def post(self):
        src = request.form if request.files else (request.get_json(silent=True) or {})
        try:
            top_k = int(src.get("top_k", 20))
        except (TypeError, ValueError):
            fail(400, "top_k must be an integer")
        if not 1 <= top_k <= 200:
            fail(400, "top_k must be in [1, 200]")
        policy = src.get("policy") if isinstance(src.get("policy"), dict) else None
        if "query" in request.files:
            try:
                image = img_svc.save_upload(uid(), request.files["query"])
            except UploadError as exc:
                fail(400, str(exc))
        elif src.get("image_id") is not None:
            image = get_readable(int(src["image_id"]))
        else:
            fail(400, "Provide image_id or upload a file in field 'query'")
        sess = svc.create_session(uid(), image, top_k, policy)
        return {**svc.session_view(sess), "query_image": img_svc.serialize(image, False),
                "execution_time_ms": sess.iterations_meta[0]["time_ms"], "results": svc.results_view(sess, 0)}, 201


class SearchResults(Resource):
    method_decorators = [jwt_required()]

    def get(self, session_id):
        s = svc.get_session_or_404(uid(), session_id)
        it = request.args.get("iteration")
        it = None if it is None else int(it)
        qi = img_svc.serialize(get_readable(s.query_image_id), False)
        return {**svc.session_view(s), "query_image": qi, "results": svc.results_view(s, it)}


class Feedback(Resource):
    """POST {session_id, iteration?, feedback: [{image_id, relevance}]} -> Re-weighting Type-1 iteration."""
    method_decorators = [jwt_required()]

    def post(self):
        d = request.get_json(silent=True) or {}
        if "session_id" not in d or not isinstance(d.get("feedback"), list):
            fail(400, "session_id and feedback (list) are required")
        s = svc.get_session_or_404(uid(), int(d["session_id"]))
        return svc.apply_feedback(s, d["feedback"], d.get("iteration"))


class Weights(Resource):
    method_decorators = [jwt_required()]

    def get(self, session_id):
        return svc.weights_view(svc.get_session_or_404(uid(), session_id))


class Iterations(Resource):
    method_decorators = [jwt_required()]

    def get(self, session_id):
        s = svc.get_session_or_404(uid(), session_id)
        from app.models import RelevanceFeedback
        fb = RelevanceFeedback.query.filter_by(session_id=s.id).all()
        summary = {}
        for f in fb:
            c = summary.setdefault(f.iteration, {"relevant": 0, "non_relevant": 0, "unmarked": 0})
            c[f.relevance] += 1
        return {**svc.session_view(s), "feedback_summary": summary}



class SearchEvaluation(Resource):
    """Return a durable evaluation snapshot for a search session."""
    method_decorators = [jwt_required()]

    def get(self, session_id):
        from app.services import evaluation_service
        return evaluation_service.get_by_session(uid(), session_id)


class EvaluationHistory(Resource):
    method_decorators = [jwt_required()]

    def get(self):
        from app.services import evaluation_service
        return evaluation_service.history(uid())


class SavedEvaluation(Resource):
    method_decorators = [jwt_required()]

    def get(self, evaluation_id):
        from app.services import evaluation_service
        return evaluation_service.get_record(uid(), evaluation_id)

    def delete(self, evaluation_id):
        from app.extensions import db
        from app.models import EvaluationRecord
        record = EvaluationRecord.query.filter_by(id=evaluation_id, user_id=uid(), is_deleted=False).first()
        if record is None:
            fail(404, "Saved evaluation not found")
        # Keep a tombstone so history backfill does not recreate a user-deleted item.
        record.is_deleted = True
        db.session.commit()
        return {"message": "Saved evaluation deleted", "id": evaluation_id}, 200
