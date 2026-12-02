"""Operation registry with parameter schemas (also exposed to the UI)."""
from __future__ import annotations

from typing import Any, Callable

import numpy as np

from . import operations as ops


def P(name, type_, default, label=None, min=None, max=None, options=None):
    return {"name": name, "type": type_, "default": default, "label": label or name,
            "min": min, "max": max, "options": options}


REGISTRY: dict[str, dict[str, Any]] = {
    # colour spaces
    "to_gray": {"label": "Niveaux de gris", "group": "Espaces couleur", "fn": ops.to_gray, "params": []},
    "channel_view": {"label": "Visualiser un canal", "group": "Espaces couleur", "fn": ops.channel_view,
                     "params": [P("channel", "choice", "R", "Canal", options=list("RGBHSV"))]},
    "rgb_to_hsv": {"label": "RGB → HSV", "group": "Espaces couleur", "fn": ops.rgb_to_hsv, "params": []},
    # point transformations
    "brightness": {"label": "Luminosité", "group": "Transformations ponctuelles", "fn": ops.brightness,
                   "params": [P("delta", "int", 30, "Delta", -255, 255)]},
    "contrast": {"label": "Contraste", "group": "Transformations ponctuelles", "fn": ops.contrast,
                 "params": [P("factor", "float", 1.5, "Facteur", 0.0, 5.0)]},
    "stretch": {"label": "Étirement de dynamique", "group": "Transformations ponctuelles", "fn": ops.stretch,
                "params": [P("low_percent", "float", 1.0, "Percentile bas", 0, 49),
                           P("high_percent", "float", 99.0, "Percentile haut", 51, 100)]},
    "hist_equalization": {"label": "Égalisation d'histogramme", "group": "Transformations ponctuelles",
                          "fn": ops.hist_equalization,
                          "params": [P("mode", "choice", "luminance", "Mode", options=["luminance", "gray"])]},
    "gamma": {"label": "Correction gamma", "group": "Transformations ponctuelles", "fn": ops.gamma,
              "params": [P("gamma", "float", 0.7, "Gamma", 0.1, 5.0)]},
    "threshold": {"label": "Seuillage manuel", "group": "Transformations ponctuelles", "fn": ops.threshold,
                  "params": [P("value", "int", 128, "Seuil", 0, 255)]},
    "otsu": {"label": "Seuillage d'Otsu", "group": "Transformations ponctuelles", "fn": ops.otsu, "params": []},
    # local filtering
    "mean_filter": {"label": "Filtre moyenneur", "group": "Filtrage spatial", "fn": ops.mean_filter,
                    "params": [P("kernel_size", "int", 3, "Taille du noyau", 3, 31)]},
    "gaussian_filter": {"label": "Filtre gaussien", "group": "Filtrage spatial", "fn": ops.gaussian_filter,
                        "params": [P("kernel_size", "int", 5, "Taille du noyau", 3, 31),
                                   P("sigma", "float", 1.0, "Sigma", 0.1, 20.0)]},
    "median_filter": {"label": "Filtre médian", "group": "Filtrage spatial", "fn": ops.median_filter,
                      "params": [P("kernel_size", "int", 3, "Taille du noyau", 3, 31)]},
    "sobel": {"label": "Contours de Sobel", "group": "Filtrage spatial", "fn": ops.sobel, "params": []},
    "prewitt": {"label": "Contours de Prewitt", "group": "Filtrage spatial", "fn": ops.prewitt, "params": []},
    "laplacian": {"label": "Laplacien", "group": "Filtrage spatial", "fn": ops.laplacian, "params": []},
    "edge_enhancement": {"label": "Rehaussement de contours", "group": "Filtrage spatial",
                         "fn": ops.edge_enhancement, "params": [P("amount", "float", 1.0, "Intensité", 0.0, 5.0)]},
    # geometric (complementary)
    "resize": {"label": "Redimensionnement", "group": "Géométrie (complémentaire)", "fn": ops.resize,
               "params": [P("width", "int", 256, "Largeur", 1, 4096), P("height", "int", 256, "Hauteur", 1, 4096),
                          P("interpolation", "choice", "linear", "Interpolation", options=list(ops._INTERP))]},
    "crop": {"label": "Recadrage", "group": "Géométrie (complémentaire)", "fn": ops.crop,
             "params": [P("x", "int", 0, "x", 0, 8192), P("y", "int", 0, "y", 0, 8192),
                        P("width", "int", 100, "Largeur", 1, 8192), P("height", "int", 100, "Hauteur", 1, 8192)]},
    "rotate": {"label": "Rotation", "group": "Géométrie (complémentaire)", "fn": ops.rotate,
               "params": [P("angle", "float", 45.0, "Angle (°)", -360, 360), P("expand", "bool", True, "Agrandir le canevas")]},
}


class OperationError(ValueError):
    pass


def schema() -> list[dict[str, Any]]:
    return [{"key": k, "label": v["label"], "group": v["group"], "params": v["params"]} for k, v in REGISTRY.items()]


def _coerce(spec: dict, value: Any) -> Any:
    t = spec["type"]
    try:
        if t == "int":
            value = int(value)
        elif t == "float":
            value = float(value)
        elif t == "bool":
            value = value if isinstance(value, bool) else str(value).lower() in ("1", "true", "yes")
        elif t == "choice":
            value = str(value)
            if value not in spec["options"]:
                raise OperationError(f"{spec['name']} must be one of {spec['options']}")
    except (TypeError, ValueError) as exc:
        if isinstance(exc, OperationError):
            raise
        raise OperationError(f"Invalid value for {spec['name']}") from exc
    if t in ("int", "float"):
        if spec["min"] is not None and value < spec["min"] or spec["max"] is not None and value > spec["max"]:
            raise OperationError(f"{spec['name']} must be in [{spec['min']}, {spec['max']}]")
    return value


def apply_operation(name: str, img_rgb: np.ndarray, params: dict | None = None) -> tuple[np.ndarray, dict]:
    if name not in REGISTRY:
        raise OperationError(f"Unknown operation: {name}")
    entry = REGISTRY[name]
    params = params or {}
    clean = {s["name"]: _coerce(s, params.get(s["name"], s["default"])) for s in entry["params"]}
    try:
        out, info = entry["fn"](img_rgb, **clean)
    except OperationError:
        raise
    except ValueError as exc:
        raise OperationError(str(exc)) from exc
    info = {**info, "params": clean}
    return np.ascontiguousarray(out), info


def gray_histogram(img_rgb: np.ndarray, normalized: bool = True) -> list[float]:
    """256-bin luminance histogram; ``normalized`` -> probabilities (sum 1)."""
    import cv2
    g = cv2.cvtColor(img_rgb, cv2.COLOR_RGB2GRAY)
    h = np.bincount(g.ravel(), minlength=256).astype(np.float64)
    return (h / h.sum() if normalized else h).tolist()
