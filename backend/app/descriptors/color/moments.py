r"""Colour moments (Stricker & Orengo).

For each channel c with N pixels p_j:

    mean      mu    = (1/N) sum_j p_j
    std       sigma = sqrt( (1/N) sum_j (p_j - mu)^2 )
    skewness  s     = cbrt( (1/N) sum_j (p_j - mu)^3 )

Channels are scaled to [0, 1] (hue divided by 179). Output order, per colour
space: for each channel -> (mean, std, skewness).
"""
from __future__ import annotations

import cv2
import numpy as np


def _channel_moments(x: np.ndarray) -> list[float]:
    x = x.astype(np.float64).ravel()
    mu = x.mean()
    sigma = x.std()
    third = np.mean((x - mu) ** 3)
    return [mu, sigma, float(np.cbrt(third))]


def color_moments(img_rgb: np.ndarray, spaces: tuple[str, ...] = ("rgb", "hsv")) -> np.ndarray:
    out: list[float] = []
    for sp in spaces:
        if sp == "rgb":
            arr = img_rgb.astype(np.float64) / 255.0
        elif sp == "hsv":
            hsv = cv2.cvtColor(img_rgb, cv2.COLOR_RGB2HSV).astype(np.float64)
            arr = hsv / np.array([179.0, 255.0, 255.0])
        else:
            raise ValueError(f"Unknown colour space: {sp}")
        for c in range(3):
            out += _channel_moments(arr[..., c])
    return np.asarray(out, dtype=np.float64)
