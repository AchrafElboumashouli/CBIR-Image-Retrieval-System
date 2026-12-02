"""Offline indexing of an image dataset (GHIM-10K or any folder of images).

Outputs (in ``out_dir``): metadata.csv, image_features.npy (normalised),
image_features_raw.npy, image_ids.npy, category_labels.csv,
feature_configuration.json, normalization.npz, indexing_report.json, corrupted.csv
"""
from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import time
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd
from PIL import Image

from app.descriptors.config import FeatureConfig
from app.descriptors.extractor import extract_raw_from_path
from app.descriptors.normalization import FeatureNormalizer
from app.retrieval.index import FILES

log = logging.getLogger(__name__)
EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".tif", ".tiff", ".webp"}


def _natural(s: str):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", s)]


def discover(root: Path) -> list[Path]:
    files = [p for p in root.rglob("*") if p.is_file() and p.suffix.lower() in EXTS]
    return sorted(files, key=lambda p: _natural(str(p.relative_to(root))))


def infer_labels(root: Path, files: list[Path], images_per_class: int = 500, strategy: str = "auto"):
    """Return (labels, names, source). Sub-folders win; otherwise numeric file names / images_per_class.

    The numeric strategy is an ASSUMPTION about the dataset layout (GHIM-10K is usually described
    as 20 classes x 500 images numbered 0..9999): always check the printed ``label_source``.
    """
    rel_parent = [p.relative_to(root).parent.as_posix() for p in files]
    folders = sorted(set(rel_parent))
    if strategy in ("auto", "folder") and len(folders) >= 2 and "." not in folders:
        idx = {f: i for i, f in enumerate(folders)}
        return [idx[f] for f in rel_parent], {i: Path(f).name for f, i in idx.items()}, "folder"
    if strategy == "numeric" and all(p.stem.isdigit() for p in files):
        labels = [int(p.stem) // images_per_class for p in files]
        return labels, {l: f"class_{l:02d}" for l in sorted(set(labels))}, f"numeric_filename//{images_per_class} (EXPLICIT ASSUMPTION: verify dataset documentation)"
    return [-1] * len(files), {}, "none"


def _inspect(p: Path):
    try:
        with Image.open(p) as im:
            fmt, (w, h) = im.format, im.size
            im.verify()
        with Image.open(p) as im:
            im.load()
        md5 = hashlib.md5(p.read_bytes()).hexdigest()
        return dict(width=w, height=h, format=fmt, file_size=p.stat().st_size, md5=md5, ok=True)
    except Exception as exc:  # noqa: BLE001
        return dict(ok=False, error=str(exc)[:200])


def build_index(dataset_dir: str | Path, out_dir: str | Path, config: FeatureConfig | None = None,
                workers: int | None = None, label_strategy: str = "auto", images_per_class: int = 500,
                limit: int | None = None) -> dict:
    t0 = time.time()
    root, out = Path(dataset_dir).resolve(), Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    config = config or FeatureConfig()
    files = discover(root)
    if limit:
        files = files[:limit]
    if not files:
        raise FileNotFoundError(f"No image found under {root}")
    labels, names, label_source = infer_labels(root, files, images_per_class, label_strategy)
    log.info("%d files found, label source: %s", len(files), label_source)

    workers = workers if workers is not None else max(1, (os.cpu_count() or 2) - 1)
    infos = [_inspect(p) for p in files]
    first_seen: dict[str, int] = {}
    rows, corrupted = [], []
    for i, (p, info, lab) in enumerate(zip(files, infos, labels)):
        rel = p.relative_to(root).as_posix()
        if not info["ok"]:
            corrupted.append(dict(image_id=i, path=rel, error=info["error"]))
            continue
        dup = first_seen.setdefault(info["md5"], i)
        rows.append(dict(image_id=i, rel_path=rel, filename=p.name, width=info["width"], height=info["height"],
                         format=info["format"], file_size=info["file_size"], md5=info["md5"],
                         duplicate_of=(dup if dup != i else ""), label=lab,
                         label_name=names.get(lab, "") if lab >= 0 else ""))
    meta = pd.DataFrame(rows)
    args = [(str(root / r), config.to_dict()) for r in meta["rel_path"]]
    if workers <= 1:
        vecs = [extract_raw_from_path(a) for a in args]
    else:
        with ProcessPoolExecutor(workers) as ex:
            vecs = list(ex.map(extract_raw_from_path, args, chunksize=32))
    failed = [i for i, v in enumerate(vecs) if v is None]
    for i in failed:
        corrupted.append(dict(image_id=int(meta.iloc[i]["image_id"]), path=meta.iloc[i]["rel_path"], error="feature extraction failed"))
    keep = [i for i, v in enumerate(vecs) if v is not None]
    meta = meta.iloc[keep].reset_index(drop=True)
    raw = np.stack([vecs[i] for i in keep]).astype(np.float32)
    ids = meta["image_id"].to_numpy(dtype=np.int64)

    normalizer = FeatureNormalizer.fit(raw.astype(np.float64), config)
    feats = normalizer.transform(raw.astype(np.float64))
    if not np.all(np.isfinite(feats)):
        raise ValueError("Non-finite values after normalisation")

    np.save(out / FILES["raw"], raw)
    np.save(out / FILES["features"], feats)
    np.save(out / FILES["ids"], ids)
    normalizer.save(out / FILES["normalizer"])
    config.save(out / FILES["config"])
    meta.to_csv(out / FILES["metadata"], index=False)
    meta[["image_id", "label", "label_name"]].to_csv(out / FILES["labels"], index=False)
    pd.DataFrame(corrupted, columns=["image_id", "path", "error"]).to_csv(out / "corrupted.csv", index=False)

    report = dict(
        dataset_dir=str(root), n_files_found=len(files), n_indexed=int(len(ids)), n_corrupted=len(corrupted),
        n_duplicates=int((meta["duplicate_of"].astype(str) != "").sum()),
        formats=dict(Counter(meta["format"])), width_min=int(meta["width"].min()), width_max=int(meta["width"].max()),
        height_min=int(meta["height"].min()), height_max=int(meta["height"].max()),
        n_categories=int(len(set(meta["label"])) - (1 if -1 in set(meta["label"]) else 0)),
        images_per_category={str(names.get(int(k), k)): int(v) for k, v in Counter(meta["label"]).items()},
        label_source=label_source, feature_dim=config.dim, blocks=config.block_layout(),
        normalization=config.normalization, elapsed_seconds=round(time.time() - t0, 2), workers=workers,
    )
    (out / FILES["report"]).write_text(json.dumps(report, indent=2))
    log.info("Index built: %s", report)
    return report
