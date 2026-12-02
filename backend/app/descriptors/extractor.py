"""Orchestrates the five descriptor families into the final feature vector."""
from __future__ import annotations

from collections import OrderedDict
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from .color.dominant import dominant_vector
from .color.histogram import hsv_histogram, rgb_histogram
from .color.moments import color_moments
from .config import FeatureConfig
from .texture.glcm import glcm_features
from .texture.lbp import lbp_histogram


def load_rgb(path_or_array) -> np.ndarray:
    """Load an image as uint8 RGB (handles grayscale / palette / alpha)."""
    if isinstance(path_or_array, np.ndarray):
        return path_or_array
    with Image.open(path_or_array) as im:
        return np.asarray(im.convert("RGB"), dtype=np.uint8)


class FeatureExtractor:
    """F(I) = [H_RGB, H_HSV, M, D, GLCM, LBP] (raw, un-normalised)."""

    def __init__(self, config: FeatureConfig | None = None):
        self.config = config or FeatureConfig()

    def preprocess(self, img_rgb: np.ndarray) -> np.ndarray:
        w, h = self.config.resize
        return cv2.resize(img_rgb, (w, h), interpolation=cv2.INTER_AREA)

    def extract_blocks(self, image) -> "OrderedDict[str, np.ndarray]":
        c = self.config
        img = self.preprocess(load_rgb(image))
        blocks: "OrderedDict[str, np.ndarray]" = OrderedDict()
        blocks["rgb_histogram"] = rgb_histogram(img, c.rgb_bins)
        blocks["hsv_histogram"] = hsv_histogram(img, c.hsv_bins)
        blocks["color_moments"] = color_moments(img, c.moments_spaces)
        blocks["dominant_colors"] = dominant_vector(img, c.dominant_k, c.dominant_resize, c.random_state)
        blocks["glcm"] = glcm_features(img, c.glcm_levels, c.glcm_distances, c.glcm_angles_deg)
        blocks["lbp"] = lbp_histogram(img, c.lbp_points, c.lbp_radius)
        return blocks

    def extract_raw(self, image) -> np.ndarray:
        vec = np.concatenate(list(self.extract_blocks(image).values()))
        if vec.shape[0] != self.config.dim or not np.all(np.isfinite(vec)):
            raise ValueError("Invalid feature vector (wrong dimension or non-finite values)")
        return vec


def extract_raw_from_path(args: tuple[str, dict]) -> np.ndarray | None:
    """Picklable worker for multiprocessing: returns None on failure."""
    path, cfg = args
    try:
        return FeatureExtractor(FeatureConfig.from_dict(cfg)).extract_raw(Path(path))
    except Exception:  # noqa: BLE001 - corrupted file => reported by the caller
        return None
