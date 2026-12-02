"""Local Binary Patterns (uniform, rotation-invariant) histogram."""
from __future__ import annotations

import cv2
import numpy as np
from skimage.feature import local_binary_pattern


def lbp_image(img_rgb: np.ndarray, points: int = 8, radius: int = 1) -> np.ndarray:
    gray = cv2.cvtColor(img_rgb, cv2.COLOR_RGB2GRAY)
    return local_binary_pattern(gray, points, radius, method="uniform")


def lbp_histogram(img_rgb: np.ndarray, points: int = 8, radius: int = 1) -> np.ndarray:
    """Normalised histogram with ``points + 2`` bins (uniform patterns)."""
    codes = lbp_image(img_rgb, points, radius)
    h, _ = np.histogram(codes, bins=points + 2, range=(0, points + 2))
    return (h / max(h.sum(), 1)).astype(np.float64)
