"""Feature configuration: single source of truth shared by indexing and querying.

The configuration is serialised next to the index (``feature_configuration.json``)
so that the *same* parameters are used offline (indexing) and online (queries).
"""
from __future__ import annotations

import json
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

GLCM_PROPERTIES = ("contrast", "correlation", "energy", "homogeneity")


@dataclass
class FeatureConfig:
    """Parameters of the five descriptor families.

    Final vector layout (default dims in brackets)::

        F(I) = [H_RGB(24), H_HSV(128), M(18), D(20), GLCM(32), LBP(10)]  -> 232
    """

    resize: tuple[int, int] = (256, 256)          # (width, height) before extraction
    rgb_bins: int = 8                             # bins per channel
    hsv_bins: tuple[int, int, int] = (8, 4, 4)    # joint H,S,V bins
    moments_spaces: tuple[str, ...] = ("rgb", "hsv")
    dominant_k: int = 5
    dominant_resize: int = 64                     # side of the image given to K-Means
    glcm_levels: int = 16
    glcm_distances: tuple[int, ...] = (1, 2)
    glcm_angles_deg: tuple[int, ...] = (0, 45, 90, 135)
    lbp_points: int = 8
    lbp_radius: int = 1
    normalization: str = "zscore_block"           # see descriptors/normalization.py
    random_state: int = 0
    version: str = "1.0"

    # ------------------------------------------------------------------ layout
    def block_dims(self) -> dict[str, int]:
        h, s, v = self.hsv_bins
        return {
            "rgb_histogram": 3 * self.rgb_bins,
            "hsv_histogram": h * s * v,
            "color_moments": 3 * 3 * len(self.moments_spaces),
            "dominant_colors": 4 * self.dominant_k,
            "glcm": len(GLCM_PROPERTIES) * len(self.glcm_distances) * len(self.glcm_angles_deg),
            "lbp": self.lbp_points + 2,
        }

    def block_layout(self) -> list[dict[str, Any]]:
        """Ordered mapping descriptor -> [start, end) slice in the final vector."""
        out, start = [], 0
        for name, dim in self.block_dims().items():
            out.append({"name": name, "start": start, "end": start + dim, "dim": dim})
            start += dim
        return out

    @property
    def dim(self) -> int:
        return sum(self.block_dims().values())

    def component_names(self) -> list[str]:
        names: list[str] = []
        for ch in "RGB":
            names += [f"rgb_hist_{ch}_{i}" for i in range(self.rgb_bins)]
        h, s, v = self.hsv_bins
        names += [f"hsv_hist_h{a}_s{b}_v{c}" for a in range(h) for b in range(s) for c in range(v)]
        for sp in self.moments_spaces:
            chans = "RGB" if sp == "rgb" else "HSV"
            for ch in chans:
                names += [f"moment_{sp}_{ch}_{m}" for m in ("mean", "std", "skew")]
        for k in range(self.dominant_k):
            names += [f"dominant_{k}_{c}" for c in ("r", "g", "b", "prop")]
        for p in GLCM_PROPERTIES:
            for d in self.glcm_distances:
                for a in self.glcm_angles_deg:
                    names.append(f"glcm_{p}_d{d}_a{a}")
        names += [f"lbp_{i}" for i in range(self.lbp_points + 2)]
        assert len(names) == self.dim
        return names

    # ------------------------------------------------------------ persistence
    def to_dict(self) -> dict[str, Any]:
        d = asdict(self)
        d["dim"] = self.dim
        d["blocks"] = self.block_layout()
        return d

    @classmethod
    def from_dict(cls, d: dict[str, Any]) -> "FeatureConfig":
        keys = cls.__dataclass_fields__.keys()
        kw = {k: d[k] for k in keys if k in d}
        for k in ("resize", "hsv_bins", "moments_spaces", "glcm_distances", "glcm_angles_deg"):
            if k in kw:
                kw[k] = tuple(kw[k])
        return cls(**kw)

    def save(self, path: str | Path) -> None:
        Path(path).write_text(json.dumps(self.to_dict(), indent=2), encoding="utf-8")

    @classmethod
    def load(cls, path: str | Path) -> "FeatureConfig":
        return cls.from_dict(json.loads(Path(path).read_text(encoding="utf-8")))
