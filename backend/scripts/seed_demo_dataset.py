#!/usr/bin/env python
"""Create a tiny SYNTHETIC dataset (3 classes) to smoke-test the whole stack without GHIM-10K.
Never use its numbers in a report: it is trivially separable."""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from tests.synthetic import make_dataset  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--out", default="../data/dataset_demo")
ap.add_argument("--per-class", type=int, default=30)
a = ap.parse_args()
print("Created", make_dataset(Path(a.out), a.per_class))
