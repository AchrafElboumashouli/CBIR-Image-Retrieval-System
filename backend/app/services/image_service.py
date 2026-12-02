"""Image storage, serialization, access control, thumbnails, descriptor extraction."""
from __future__ import annotations

import hashlib
import shutil
from pathlib import Path

import numpy as np
from flask import current_app
from PIL import Image as PILImage

from app.descriptors.extractor import FeatureExtractor, load_rgb
from app.extensions import db
from app.models import Category, Image, ImageCategory, ImageDescriptor, SearchSession
from app.retrieval.index import get_index
from app.utils.security import safe_join, storage_name, validate_upload


def upload_dir(user_id: int) -> Path:
    d = current_app.config["DATA_DIR"] / "uploads" / str(user_id)
    d.mkdir(parents=True, exist_ok=True)
    return d


def resolve_path(image: Image) -> Path:
    root = current_app.config["DATASET_ROOT"] if image.is_dataset else current_app.config["DATA_DIR"]
    return safe_join(root, image.file_path)


def can_read(user_id: int, image: Image) -> bool:
    return image.is_dataset or image.user_id == user_id


def can_write(user_id: int, image: Image) -> bool:
    return (not image.is_dataset) and image.user_id == user_id


def serialize(image: Image, with_categories: bool = True) -> dict:
    d = {
        "id": image.id, "filename": image.filename, "width": image.width, "height": image.height,
        "format": image.format, "file_size": image.file_size, "created_at": image.created_at.isoformat(),
        "parent_id": image.parent_id, "operation": image.operation, "operation_params": image.operation_params,
        "is_dataset": image.is_dataset, "index_id": image.index_id,
        "url": f"/api/images/{image.id}/file", "thumb_url": f"/api/images/{image.id}/file?thumb=1",
    }
    if with_categories:
        d["categories"] = [{"id": c.id, "name": c.name} for c in image.categories]
    return d


def save_array(user_id: int, arr: np.ndarray, filename: str, parent_id: int | None = None,
               operation: str | None = None, params: dict | None = None, category_ids: list[int] | None = None) -> Image:
    """Persist an RGB array as a new PNG image (originals are never overwritten)."""
    name = storage_name("png")
    path = upload_dir(user_id) / name
    PILImage.fromarray(arr).save(path, format="PNG")
    return _register(user_id, path, filename, "PNG", parent_id, operation, params, category_ids)


def save_upload(user_id: int, file_storage, category_ids: list[int] | None = None) -> Image:
    name, ext = validate_upload(file_storage)
    path = upload_dir(user_id) / storage_name(ext)
    file_storage.save(path)
    with PILImage.open(path) as im:
        fmt = im.format or ext.upper()
    return _register(user_id, path, name, fmt, None, None, None, category_ids)


def _register(user_id, path: Path, filename, fmt, parent_id, operation, params, category_ids) -> Image:
    with PILImage.open(path) as im:
        w, h = im.size
    image = Image(
        user_id=user_id, filename=filename[:255], file_path=path.relative_to(current_app.config["DATA_DIR"]).as_posix(),
        width=w, height=h, format=fmt, file_size=path.stat().st_size, parent_id=parent_id, operation=operation,
        operation_params=params, content_hash=hashlib.md5(path.read_bytes()).hexdigest(),
    )
    db.session.add(image)
    db.session.flush()
    for cid in category_ids or []:
        cat = db.session.get(Category, cid)
        if cat and cat.user_id == user_id:
            db.session.add(ImageCategory(image_id=image.id, category_id=cid))
    db.session.commit()
    try:
        extract_descriptors(image)          # descriptors are (re)computed for every new image
    except Exception:  # noqa: BLE001 - never fail an upload because of descriptors
        current_app.logger.exception("Descriptor extraction failed for image %s", image.id)
    return image


def thumbnail_path(image: Image, size: int = 256) -> Path:
    out = current_app.config["DATA_DIR"] / "processed" / "thumbs" / f"{image.id}_{size}.jpg"
    if not out.exists():
        out.parent.mkdir(parents=True, exist_ok=True)
        with PILImage.open(resolve_path(image)) as im:
            im = im.convert("RGB")
            im.thumbnail((size, size))
            im.save(out, "JPEG", quality=85)
    return out


def delete_image(image: Image) -> None:
    """Single-image deletion shares the same cleanup guarantees as batch deletion."""
    delete_images([image])


def delete_images(images: list[Image]) -> None:
    """Delete a validated batch atomically in the database, then clean its owned files."""
    if not images:
        return
    ids = [int(image.id) for image in images]
    paths = {image.id: resolve_path(image) for image in images}
    data_dir = current_app.config["DATA_DIR"]
    session_rows = SearchSession.query.filter(SearchSession.query_image_id.in_(ids)).all()
    session_paths = [data_dir / session.query_vector_path for session in session_rows if session.query_vector_path]

    try:
        ImageDescriptor.query.filter(ImageDescriptor.image_id.in_(ids)).delete(synchronize_session=False)
        ImageCategory.query.filter(ImageCategory.image_id.in_(ids)).delete(synchronize_session=False)
        for image in images:
            db.session.delete(image)
        db.session.commit()
    except Exception:
        db.session.rollback()
        raise

    for session_path in session_paths:
        try:
            session_path.unlink(missing_ok=True)
        except OSError:
            current_app.logger.warning("Could not remove query vector %s", session_path)
    for image_id, path in paths.items():
        try:
            path.unlink(missing_ok=True)
            shutil.rmtree(data_dir / "features" / "images" / str(image_id), ignore_errors=True)
            for thumb in (data_dir / "processed" / "thumbs").glob(f"{image_id}_*.jpg"):
                thumb.unlink(missing_ok=True)
        except OSError:
            current_app.logger.warning("Could not completely clean files for image %s", image_id)


# ------------------------------------------------------------------ descriptors
def _index_or_none():
    try:
        return get_index(current_app.config["FEATURES_DIR"])
    except (FileNotFoundError, ValueError):
        return None


def active_extractor() -> tuple[FeatureExtractor, object | None]:
    """Use the INDEX configuration when an index exists (never diverge from indexing)."""
    idx = _index_or_none()
    return (FeatureExtractor(idx.config), idx) if idx else (FeatureExtractor(), None)


def extract_descriptors(image: Image) -> dict:
    """Compute, store (.npy per descriptor) and return descriptor blocks of an image."""
    extractor, idx = active_extractor()
    blocks = extractor.extract_blocks(resolve_path(image))
    out_dir = current_app.config["DATA_DIR"] / "features" / "images" / str(image.id)
    out_dir.mkdir(parents=True, exist_ok=True)
    cfg = extractor.config.to_dict()
    raw = np.concatenate(list(blocks.values()))
    items = dict(blocks)
    items["final_vector_raw"] = raw
    if idx is not None:
        items["final_vector"] = idx.normalizer.transform(raw)
    for dtype, arr in items.items():
        p = out_dir / f"{dtype}.npy"
        np.save(p, arr)
        rel = p.relative_to(current_app.config["DATA_DIR"]).as_posix()
        row = ImageDescriptor.query.filter_by(image_id=image.id, descriptor_type=dtype).first()
        if row is None:
            db.session.add(ImageDescriptor(image_id=image.id, descriptor_type=dtype, feature_path=rel, configuration=cfg))
        else:
            row.feature_path, row.configuration = rel, cfg
    db.session.commit()
    return {"blocks": blocks, "raw": raw, "config": extractor.config, "normalized": idx is not None}


def descriptor_view(image: Image) -> dict:
    """JSON-ready data for the Feature Extraction Viewer."""
    from app.descriptors.color.dominant import dominant_colors
    from app.descriptors.texture.glcm import PROPS
    from app.descriptors.texture.lbp import lbp_histogram  # noqa: F401

    res = extract_descriptors(image)
    cfg, b = res["config"], res["blocks"]
    img = FeatureExtractor(cfg).preprocess(load_rgb(resolve_path(image)))
    centers, props = dominant_colors(img, cfg.dominant_k, cfg.dominant_resize, cfg.random_state)
    hexes = ["#%02x%02x%02x" % tuple(int(round(c * 255)) for c in col) for col in centers]
    nd, na = len(cfg.glcm_distances), len(cfg.glcm_angles_deg)
    glcm = b["glcm"].reshape(len(PROPS), nd, na)
    moments = b["color_moments"].reshape(len(cfg.moments_spaces), 3, 3)
    rgb = b["rgb_histogram"].reshape(3, cfg.rgb_bins)
    return {
        "image_id": image.id,
        "config": cfg.to_dict(),
        "dimension": cfg.dim,
        "blocks": cfg.block_layout(),
        "normalized": res["normalized"],
        "rgb_histogram": {"bins": cfg.rgb_bins, "R": rgb[0].tolist(), "G": rgb[1].tolist(), "B": rgb[2].tolist()},
        "hsv_histogram": {"bins": list(cfg.hsv_bins), "values": b["hsv_histogram"].tolist(),
                          "marginals": _hsv_marginals(b["hsv_histogram"], cfg.hsv_bins)},
        "color_moments": [{"space": sp.upper(), "channel": ("RGB" if sp == "rgb" else "HSV")[c],
                           "mean": float(moments[s, c, 0]), "std": float(moments[s, c, 1]), "skewness": float(moments[s, c, 2])}
                          for s, sp in enumerate(cfg.moments_spaces) for c in range(3)],
        "dominant_colors": [{"hex": h, "rgb": [int(round(v * 255)) for v in c], "proportion": float(p)}
                            for h, c, p in zip(hexes, centers, props)],
        "glcm": [{"property": p, "distance": int(d), "angle": int(a), "value": float(glcm[i, j, k])}
                 for i, p in enumerate(PROPS) for j, d in enumerate(cfg.glcm_distances) for k, a in enumerate(cfg.glcm_angles_deg)],
        "lbp_histogram": b["lbp"].tolist(),
        "final_vector_preview": res["raw"][:16].tolist(),
    }


def _hsv_marginals(h: np.ndarray, bins) -> dict:
    cube = h.reshape(bins)
    return {"H": cube.sum((1, 2)).tolist(), "S": cube.sum((0, 2)).tolist(), "V": cube.sum((0, 1)).tolist()}
