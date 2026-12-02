from flask import request
from flask_jwt_extended import get_jwt_identity, jwt_required
from flask_restful import Resource
from sqlalchemy import or_

from app.extensions import db
from app.models import Category, ImageCategory
from app.routes.images import descendants
from app.utils.errors import fail


def uid() -> int:
    return int(get_jwt_identity())


def _json(c: Category, counts: dict) -> dict:
    return {"id": c.id, "name": c.name, "parent_id": c.parent_id, "shared": c.user_id is None,
            "image_count": counts.get(c.id, 0)}


def _own(cat_id) -> Category:
    c = db.session.get(Category, cat_id)
    if c is None or (c.user_id is not None and c.user_id != uid()):
        fail(404, "Category not found")
    if c.user_id is None:
        fail(403, "Shared (dataset) categories are read-only")
    return c


def _clean_name(d) -> str:
    name = (d.get("name") or "").strip()
    if not 1 <= len(name) <= 128:
        fail(400, "Category name: 1-128 characters")
    return name


class CategoryList(Resource):
    method_decorators = [jwt_required()]

    def get(self):
        cats = Category.query.filter(or_(Category.user_id == uid(), Category.user_id.is_(None))).order_by(Category.name).all()

        # Match the gallery filter: a category count includes images assigned to
        # the category itself or any descendant. Use sets so an image assigned
        # to both a parent and child is counted only once.
        direct = {}
        for category_id, image_id in db.session.query(
            ImageCategory.category_id, ImageCategory.image_id
        ).all():
            direct.setdefault(category_id, set()).add(image_id)
        children = {}
        for category in cats:
            children.setdefault(category.parent_id, []).append(category.id)

        memo = {}
        def subtree_images(category_id):
            if category_id not in memo:
                image_ids = set(direct.get(category_id, set()))
                for child_id in children.get(category_id, []):
                    image_ids.update(subtree_images(child_id))
                memo[category_id] = image_ids
            return memo[category_id]

        counts = {category.id: len(subtree_images(category.id)) for category in cats}
        return {"items": [_json(c, counts) for c in cats]}

    def post(self):
        d = request.get_json(silent=True) or {}
        name, parent = _clean_name(d), d.get("parent_id")
        if parent is not None:
            _own(parent)
        if Category.query.filter_by(user_id=uid(), parent_id=parent, name=name).first():
            fail(409, "A category with this name already exists here")
        c = Category(name=name, parent_id=parent, user_id=uid())
        db.session.add(c)
        db.session.commit()
        return _json(c, {}), 201


class CategoryDetail(Resource):
    method_decorators = [jwt_required()]

    def patch(self, category_id):
        c = _own(category_id)
        d = request.get_json(silent=True) or {}
        if "name" in d:
            c.name = _clean_name(d)
        if "parent_id" in d:
            p = d["parent_id"]
            if p is not None:
                _own(p)
                if p in descendants(c.id):
                    fail(400, "A category cannot be moved inside itself")
            c.parent_id = p
        clash = Category.query.filter(Category.user_id == uid(), Category.parent_id == c.parent_id,
                                      Category.name == c.name, Category.id != c.id).first()
        if clash:
            db.session.rollback()
            fail(409, "A category with this name already exists here")
        db.session.commit()
        return _json(c, {})

    def delete(self, category_id):
        c = _own(category_id)
        ids = descendants(c.id)
        ImageCategory.query.filter(ImageCategory.category_id.in_(ids)).delete(synchronize_session=False)
        Category.query.filter(Category.id.in_(ids)).delete(synchronize_session=False)   # images are kept
        db.session.commit()
        return "", 204
