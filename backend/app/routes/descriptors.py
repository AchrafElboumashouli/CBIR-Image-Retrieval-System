from flask import request
from flask_jwt_extended import jwt_required
from flask_restful import Resource

from app.routes.images import get_readable
from app.services import image_service as svc
from app.utils.errors import fail


class DescriptorExtract(Resource):
    """POST {image_ids: [..]} (max 100): compute and store descriptors."""
    method_decorators = [jwt_required()]

    def post(self):
        ids = (request.get_json(silent=True) or {}).get("image_ids")
        if not isinstance(ids, list) or not ids or len(ids) > 100:
            fail(400, "image_ids must be a non-empty list (max 100)")
        out = []
        for i in ids:
            try:
                im = get_readable(int(i))
                r = svc.extract_descriptors(im)
                out.append({"image_id": im.id, "ok": True, "dimension": r["config"].dim, "normalized": r["normalized"]})
            except Exception as exc:  # noqa: BLE001
                out.append({"image_id": i, "ok": False, "error": getattr(exc, "data", {}).get("message", str(exc))})
        return {"results": out}


class ImageDescriptors(Resource):
    method_decorators = [jwt_required()]

    def get(self, image_id):
        return svc.descriptor_view(get_readable(image_id))
