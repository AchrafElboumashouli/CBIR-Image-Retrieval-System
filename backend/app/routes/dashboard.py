from flask_jwt_extended import get_jwt_identity, jwt_required
from flask_restful import Resource
from sqlalchemy import or_

from app.models import Category, Image, SearchSession
from app.retrieval.index import get_index
from flask import current_app


class Dashboard(Resource):
    method_decorators = [jwt_required()]

    def get(self):
        u = int(get_jwt_identity())
        try:
            report = get_index(current_app.config["FEATURES_DIR"]).report()
        except (FileNotFoundError, ValueError):
            report = None
        recent_imgs = Image.query.filter_by(user_id=u).order_by(Image.id.desc()).limit(5).all()
        recent_search = SearchSession.query.filter_by(user_id=u).order_by(SearchSession.id.desc()).limit(5).all()
        return {
            "total_images": Image.query.filter(or_(Image.user_id == u, Image.is_dataset.is_(True))).count(),
            "my_images": Image.query.filter_by(user_id=u).count(),
            "total_categories": Category.query.filter(or_(Category.user_id == u, Category.user_id.is_(None))).count(),
            "searches": SearchSession.query.filter_by(user_id=u).count(),
            "recent_activity": (
                [{"type": "upload" if not i.operation else "transform", "label": i.filename, "id": i.id,
                  "at": i.created_at.isoformat()} for i in recent_imgs]
                + [{"type": "search", "label": f"Search #{s.id} (iteration {s.current_iteration})", "id": s.id,
                    "at": s.created_at.isoformat()} for s in recent_search]),
            "dataset": report,
            "index_available": report is not None,
        }
