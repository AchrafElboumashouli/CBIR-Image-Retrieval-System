"""RGB and HSV colour histograms (fixed-length, L1-normalised)."""
from __future__ import annotations

import cv2
import numpy as np


def rgb_histogram(img_rgb: np.ndarray, bins: int = 8) -> np.ndarray:
    """Per-channel histogram, each channel normalised to sum 1. Length 3*bins."""
    parts = []
    for c in range(3):
        h, _ = np.histogram(img_rgb[..., c], bins=bins, range=(0, 256))
        parts.append(h / max(h.sum(), 1))
    return np.concatenate(parts).astype(np.float64)


def hsv_histogram(img_rgb: np.ndarray, bins: tuple[int, int, int] = (8, 4, 4)) -> np.ndarray:
    """Joint H,S,V histogram (OpenCV ranges H:0-180, S,V:0-256), sum 1."""
    hsv = cv2.cvtColor(img_rgb, cv2.COLOR_RGB2HSV)
    h, _ = np.histogramdd(
        hsv.reshape(-1, 3), bins=bins, range=((0, 180), (0, 256), (0, 256))
    )
    h = h.ravel()
    return (h / max(h.sum(), 1)).astype(np.float64)
