"""Dominant colours with K-Means (scikit-learn)."""
from __future__ import annotations

import cv2
import numpy as np
from sklearn.cluster import KMeans


def dominant_colors(
    img_rgb: np.ndarray, k: int = 5, side: int = 64, random_state: int = 0
) -> tuple[np.ndarray, np.ndarray]:
    """Return (centers[k,3] in [0,1], proportions[k]) sorted by decreasing proportion.

    Images with fewer than k distinct colours are padded with zero-proportion
    copies of the last centre so the output shape is always fixed.
    """
    small = cv2.resize(img_rgb, (side, side), interpolation=cv2.INTER_AREA)
    pix = small.reshape(-1, 3).astype(np.float64) / 255.0
    n_unique = len(np.unique(pix, axis=0))
    kk = max(1, min(k, n_unique))
    km = KMeans(n_clusters=kk, n_init=3, random_state=random_state).fit(pix)
    counts = np.bincount(km.labels_, minlength=kk).astype(np.float64)
    props = counts / counts.sum()
    order = np.argsort(-props, kind="stable")
    centers, props = km.cluster_centers_[order], props[order]
    if kk < k:
        pad = k - kk
        centers = np.vstack([centers, np.repeat(centers[-1:], pad, axis=0)])
        props = np.concatenate([props, np.zeros(pad)])
    return np.clip(centers, 0, 1), props


def dominant_vector(img_rgb: np.ndarray, k: int = 5, side: int = 64, random_state: int = 0) -> np.ndarray:
    centers, props = dominant_colors(img_rgb, k, side, random_state)
    return np.hstack([centers, props[:, None]]).ravel()
