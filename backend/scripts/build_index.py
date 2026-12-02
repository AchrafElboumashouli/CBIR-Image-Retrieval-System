
#!/usr/bin/env python
"""Build (or rebuild) the offline feature index."""

import argparse
import json
import logging
import os
import sys
from pathlib import Path
from multiprocessing import freeze_support

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.descriptors.config import FeatureConfig
from app.indexing.builder import build_index


def main():
    ap = argparse.ArgumentParser(
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter
    )

    ap.add_argument("--dataset", required=True)

    default_out = os.getenv("FEATURES_DIR") or str(
        Path(os.getenv("DATA_DIR", Path(__file__).resolve().parents[2] / "data"))
        / "features"
    )

    ap.add_argument("--out", default=default_out)
    ap.add_argument("--workers", type=int, default=None)
    ap.add_argument(
        "--label-strategy",
        default="auto",
        choices=["auto", "folder", "numeric"]
    )
    ap.add_argument("--images-per-class", type=int, default=500)
    ap.add_argument("--config")
    ap.add_argument("--limit", type=int, default=None)

    a = ap.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(message)s")

    cfg = (
        FeatureConfig.from_dict(json.loads(Path(a.config).read_text()))
        if a.config
        else FeatureConfig()
    )

    rep = build_index(
        a.dataset,
        a.out,
        cfg,
        a.workers,
        a.label_strategy,
        a.images_per_class,
        a.limit
    )

    print(json.dumps({
        k: v for k, v in rep.items()
        if k not in ("blocks", "images_per_category")
    }, indent=2))

    print("images_per_category:", rep["images_per_category"])
    print("CHECK label_source above: it must match the real dataset layout.")


if __name__ == "__main__":
    freeze_support()
    main()
