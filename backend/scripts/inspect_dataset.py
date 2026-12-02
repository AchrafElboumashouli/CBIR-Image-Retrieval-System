#!/usr/bin/env python
"""Phase-1 helper: inspect a downloaded dataset (structure, formats, sizes, corrupted files, duplicates)
WITHOUT extracting features. Prints REAL statistics only."""
import argparse
import json
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.indexing.builder import _inspect, discover, infer_labels  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--dataset", required=True)
ap.add_argument("--images-per-class", type=int, default=500)
ap.add_argument("--label-strategy", choices=["auto", "folder", "numeric"], default="auto",
                help="numeric is an explicit assumption and must be verified against dataset documentation")
a = ap.parse_args()
root = Path(a.dataset).resolve()
files = discover(root)
infos = [_inspect(p) for p in files]
good = [i for i in infos if i["ok"]]
labels, names, src = infer_labels(root, files, a.images_per_class, a.label_strategy)
md5 = Counter(i["md5"] for i in good)
print(json.dumps({
    "root": str(root), "n_images": len(files), "n_corrupted": len(infos) - len(good),
    "formats": dict(Counter(i["format"] for i in good)),
    "sizes(WxH)": {f"{w}x{h}": c for (w, h), c in Counter((i["width"], i["height"]) for i in good).most_common(5)},
    "n_duplicate_files": sum(c - 1 for c in md5.values() if c > 1),
    "label_source": src, "n_categories": len(names),
    "images_per_category": dict(Counter(names.get(l, str(l)) for l in labels)),
    "first_files": [p.relative_to(root).as_posix() for p in files[:5]],
}, indent=2))
