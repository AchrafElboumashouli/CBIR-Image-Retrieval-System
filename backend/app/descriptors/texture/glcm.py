r"""GLCM texture descriptors (scikit-image).

Parameters: ``levels`` grey levels, pixel ``distances``, ``angles`` (degrees),
symmetric + normalised matrices. For each property p in
(contrast, correlation, energy, homogeneity) the (distance, angle) grid is
flattened, then the four property blocks are concatenated:

    vector = [p0(d0,a0..an), p0(d1,a0..an), ..., p3(...)]    -> 4 * |D| * |A|

Properties (P_ij normalised co-occurrence):
    contrast = sum P_ij (i-j)^2        energy = sqrt(sum P_ij^2)
    homogeneity = sum P_ij / (1+(i-j)^2)
    correlation = sum P_ij (i-mu_i)(j-mu_j) / (sigma_i sigma_j)
"""
from __future__ import annotations

import cv2
import numpy as np
from skimage.feature import graycomatrix, graycoprops

PROPS = ("contrast", "correlation", "energy", "homogeneity")


def quantize_gray(img_rgb: np.ndarray, levels: int) -> np.ndarray:
    gray = cv2.cvtColor(img_rgb, cv2.COLOR_RGB2GRAY)
    return (gray.astype(np.uint16) * levels // 256).astype(np.uint8)


def glcm_matrix(img_rgb, levels=16, distances=(1, 2), angles_deg=(0, 45, 90, 135)) -> np.ndarray:
    q = quantize_gray(img_rgb, levels)
    return graycomatrix(
        q, distances=list(distances), angles=np.deg2rad(angles_deg),
        levels=levels, symmetric=True, normed=True,
    )


def glcm_features(img_rgb, levels=16, distances=(1, 2), angles_deg=(0, 45, 90, 135)) -> np.ndarray:
    m = glcm_matrix(img_rgb, levels, distances, angles_deg)
    parts = [np.nan_to_num(graycoprops(m, p)).ravel() for p in PROPS]
    return np.concatenate(parts).astype(np.float64)
