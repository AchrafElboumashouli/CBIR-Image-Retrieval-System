import base64
import io
import tempfile
import zipfile
from pathlib import Path

import cv2
from flask import current_app, request, send_file
from flask_jwt_extended import get_jwt_identity, jwt_required
from flask_restful import Resource
from sqlalchemy import or_

from app.descriptors.extractor import load_rgb
from app.extensions import db
from app.models import Category, Image, ImageCategory
from app.services import image_service as svc
from app.transformations.registry import OperationError, apply_operation, gray_histogram, schema
from app.utils.errors import fail
from app.utils.security import UploadError


def uid() -> int:
    return int(get_jwt_identity())


def get_readable(image_id: int) -> Image:
    im = db.session.get(Image, image_id)
    if im is None or not svc.can_read(uid(), im):
        fail(404, "Image not found")          # 404 (not 403) so ids of other users are not revealed
    return im


def get_writable(image_id: int) -> Image:
    im = get_readable(image_id)
    if not svc.can_write(uid(), im):
        fail(403, "This image is read-only")
    return im


def descendants(cat_id: int) -> list[int]:
    out, frontier = [cat_id], [cat_id]
    while frontier:
        kids = [c.id for c in Category.query.filter(Category.parent_id.in_(frontier)).all()]
        out += kids
        frontier = kids
    return out


class ImageList(Resource):
    method_decorators = [jwt_required()]

    def get(self):
        a = request.args
        page, per = max(int(a.get("page", 1)), 1), min(max(int(a.get("per_page", 24)), 1), 100)
        scope = a.get("scope", "all")
        q = Image.query
        if scope == "mine":
            q = q.filter(Image.user_id == uid())
        elif scope == "dataset":
            q = q.filter(Image.is_dataset.is_(True))
        else:
            q = q.filter(or_(Image.user_id == uid(), Image.is_dataset.is_(True)))
        if a.get("q"):
            q = q.filter(Image.filename.ilike(f"%{a['q'][:100]}%"))
        if a.get("category_id"):
            cids = descendants(int(a["category_id"]))
            q = q.filter(Image.id.in_(db.session.query(ImageCategory.image_id).filter(ImageCategory.category_id.in_(cids))))
        total = q.count()
        rows = q.order_by(Image.id.desc() if scope != "dataset" else Image.id).offset((page - 1) * per).limit(per).all()
        return {"items": [svc.serialize(i) for i in rows], "total": total, "page": page, "per_page": per,
                "pages": (total + per - 1) // per}


class ImageUpload(Resource):
    method_decorators = [jwt_required()]

    def post(self):
        files = request.files.getlist("files") + request.files.getlist("file")
        if not files:
            fail(400, "No file received (multipart field 'files')")
        # category_id remains supported for older clients. New clients may
        # submit repeated category_ids fields to assign one upload to many categories.
        raw_category_ids = request.form.getlist("category_ids")
        legacy_category_id = request.form.get("category_id")
        if legacy_category_id:
            raw_category_ids.append(legacy_category_id)
        cids = []
        for value in raw_category_ids:
            try:
                category_id = int(value)
            except (TypeError, ValueError):
                fail(400, "category_ids must contain valid category IDs")
            if category_id <= 0:
                fail(400, "category_ids must contain positive category IDs")
            if category_id not in cids:
                cids.append(category_id)
        if cids:
            owned = Category.query.filter(
                Category.id.in_(cids), Category.user_id == uid()
            ).all()
            if len(owned) != len(cids):
                fail(400, "Unknown category (or category does not belong to you)")
        ok, errors = [], []
        for f in files:
            try:
                ok.append(svc.serialize(svc.save_upload(uid(), f, cids)))
            except UploadError as exc:
                errors.append({"filename": f.filename, "error": str(exc)})
        return {"uploaded": ok, "errors": errors}, (201 if ok else 400)


class ImageDetail(Resource):
    method_decorators = [jwt_required()]

    def get(self, image_id):
        return svc.serialize(get_readable(image_id))

    def delete(self, image_id):
        svc.delete_image(get_writable(image_id))
        return "", 204


class ImageFile(Resource):
    method_decorators = [jwt_required()]

    def get(self, image_id):
        im = get_readable(image_id)
        try:
            if request.args.get("thumb"):
                return send_file(svc.thumbnail_path(im), mimetype="image/jpeg", max_age=3600)
            return send_file(svc.resolve_path(im), max_age=3600)
        except (PermissionError, FileNotFoundError):
            fail(404, "File not found")


class ImageDownload(Resource):
    method_decorators = [jwt_required()]

    def get(self, image_id):
        im = get_readable(image_id)
        try:
            return send_file(svc.resolve_path(im), as_attachment=True, download_name=im.filename)
        except (PermissionError, FileNotFoundError):
            fail(404, "File not found")


class ImageBulk(Resource):
    """DELETE /images/bulk for an all-or-nothing batch deletion."""
    methods = ["DELETE"]
    method_decorators = [jwt_required()]

    @staticmethod
    def _validated_ids():
        payload = request.get_json(silent=True) or {}
        ids = payload.get("image_ids")
        if not isinstance(ids, list) or not ids:
            fail(400, "image_ids must be a non-empty array")
        if any(isinstance(value, bool) or not isinstance(value, int) or value <= 0 for value in ids):
            fail(400, "image_ids must contain positive integers")
        if len(ids) != len(set(ids)):
            fail(400, "image_ids must not contain duplicates")
        return ids

    def delete(self):
        ids = self._validated_ids()
        images = Image.query.filter(Image.id.in_(ids)).all()
        found = {image.id: image for image in images}
        missing = [image_id for image_id in ids if image_id not in found]
        if missing:
            fail(404, "Some images were not found", missing_ids=missing)
        forbidden = [image_id for image_id in ids if not svc.can_write(uid(), found[image_id])]
        if forbidden:
            fail(403, "Some images are read-only or not owned by you", forbidden_ids=forbidden)
        svc.delete_images([found[image_id] for image_id in ids])
        return {"deleted_ids": ids, "deleted_count": len(ids)}, 200

    def post(self):
        ids = self._validated_ids()
        images = Image.query.filter(Image.id.in_(ids)).all()
        found = {image.id: image for image in images}
        missing = [image_id for image_id in ids if image_id not in found]
        if missing:
            fail(404, "Some images were not found", missing_ids=missing)

        archive = tempfile.TemporaryFile(mode="w+b")
        used_names: set[str] = set()
        try:
            with zipfile.ZipFile(archive, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
                for image_id in ids:
                    image = found[image_id]
                    path = svc.resolve_path(image)
                    if not svc.can_read(uid(), image) or not path.is_file():
                        fail(404, f"Image {image_id} not found")
                    original_name = Path(image.filename).name or f"image_{image_id}"
                    name = original_name
                    stem, suffix = Path(original_name).stem, Path(original_name).suffix
                    counter = 1
                    while name.casefold() in used_names:
                        name = f"{stem}_{counter}{suffix}"
                        counter += 1
                    used_names.add(name.casefold())
                    zf.write(path, arcname=name)
            archive.seek(0)
            response = send_file(archive, mimetype="application/zip", as_attachment=True,
                                 download_name="cbir_images.zip", max_age=0)
            response.call_on_close(archive.close)
            return response
        except Exception:
            archive.close()
            raise


class ImageBulkDownload(ImageBulk):
    methods = ["POST"]


class ImageCategories(Resource):
    """PUT {category_ids: [...]}: replace the categories of an own image (move / assign)."""
    method_decorators = [jwt_required()]

    def put(self, image_id):
        im = get_writable(image_id)
        ids = (request.get_json(silent=True) or {}).get("category_ids")
        if not isinstance(ids, list):
            fail(400, "category_ids must be a list")
        if any(isinstance(value, bool) or not isinstance(value, int) or value <= 0 for value in ids):
            fail(400, "category_ids must contain positive integers")
        if len(ids) != len(set(ids)):
            fail(400, "category_ids must not contain duplicates")
        cats = Category.query.filter(Category.id.in_(ids), Category.user_id == uid()).all()
        if len(cats) != len(ids):
            fail(400, "Unknown category (or not yours)")
        im.categories = cats
        db.session.commit()
        return svc.serialize(im)


class TransformationSchema(Resource):
    method_decorators = [jwt_required()]

    def get(self):
        return {"operations": schema()}


def _data_url(arr) -> str:
    ok, buf = cv2.imencode(".png", cv2.cvtColor(arr, cv2.COLOR_RGB2BGR))
    return "data:image/png;base64," + base64.b64encode(buf.tobytes()).decode()


class ImageTransform(Resource):
    """POST {operation, params, preview?: bool}. preview=true -> nothing saved; otherwise a NEW image
    (parent_id = source) is stored and its descriptors recomputed."""
    method_decorators = [jwt_required()]

    def post(self, image_id):
        im = get_readable(image_id)
        d = request.get_json(silent=True) or {}
        try:
            src = load_rgb(svc.resolve_path(im))
            requested_steps = d.get("operations")
            if requested_steps is None:
                requested_steps = [{"operation": d.get("operation", ""), "params": d.get("params")}]
            if not isinstance(requested_steps, list) or not requested_steps:
                fail(400, "operations must be a non-empty list")
            out = src
            applied = []
            for step in requested_steps:
                if not isinstance(step, dict):
                    fail(400, "Each operation step must be an object")
                key = step.get("operation", "")
                out, info = apply_operation(key, out, step.get("params"))
                applied.append({"operation": key, **info})
        except OperationError as exc:
            fail(400, str(exc))
        except (PermissionError, FileNotFoundError):
            fail(404, "File not found")
        hist = {"original": gray_histogram(src), "processed": gray_histogram(out)}
        pipeline_label = " + ".join(step["operation"] for step in applied)
        pipeline_params = {step["operation"]: step.get("params", {}) for step in applied}
        info = {"operations": applied, "operation": pipeline_label, "params": pipeline_params}
        if d.get("preview", False):
            return {"preview": True, "processed": _data_url(out), "info": info, "histograms": hist,
                    "width": out.shape[1], "height": out.shape[0]}
        stem = im.filename.rsplit(".", 1)[0]
        new = svc.save_array(uid(), out, f"{stem}_processed.png", parent_id=im.id,
                             operation=pipeline_label, params=pipeline_params,
                             category_ids=[c.id for c in im.categories if c.user_id == uid()])
        return {"preview": False, "image": svc.serialize(new), "info": info, "histograms": hist}, 201


class ProcessingHistory(Resource):
    method_decorators = [jwt_required()]

    def get(self, image_id):
        im = get_readable(image_id)
        chain, cur = [], im
        while cur is not None:
            chain.append(cur)
            cur = db.session.get(Image, cur.parent_id) if cur.parent_id else None
            if cur is not None and not svc.can_read(uid(), cur):
                break
        children = Image.query.filter_by(parent_id=im.id, user_id=uid()).order_by(Image.id).all()
        return {"lineage": [{**svc.serialize(c, False)} for c in reversed(chain)],
                "derived": [svc.serialize(c, False) for c in children]}
