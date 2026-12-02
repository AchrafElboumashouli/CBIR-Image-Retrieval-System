"""Image-processing operations (OpenCV / NumPy).

Every operation has the signature ``op(img_rgb: uint8[H,W,3], **params) -> (img_rgb, info)``
and is registered in ``registry.py`` with its parameter schema.

Course alignment: the three course notes were not available when this module
was written. Operations are grouped by the master prompt (colour spaces, point
transformations, local filtering) and geometric operations are *complementary*.
"""
from __future__ import annotations

import cv2
import numpy as np

Info = dict


def _gray(img: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)


def _to_rgb(gray: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(gray, cv2.COLOR_GRAY2RGB)


def _norm8(x: np.ndarray) -> np.ndarray:
    x = np.abs(x.astype(np.float64))
    m = x.max()
    return (x / m * 255).astype(np.uint8) if m > 0 else np.zeros_like(x, dtype=np.uint8)


# ----------------------------------------------------------------- colour spaces
def to_gray(img, **_):
    return _to_rgb(_gray(img)), {}


def channel_view(img, channel="R", **_):
    """Show one channel (R,G,B or H,S,V) as a grey image."""
    if channel in "RGB":
        ch = img[..., "RGB".index(channel)]
    else:
        ch = cv2.cvtColor(img, cv2.COLOR_RGB2HSV)[..., "HSV".index(channel)]
        if channel == "H":
            ch = (ch.astype(np.uint16) * 255 // 179).astype(np.uint8)
    return _to_rgb(ch), {"channel": channel}


def rgb_to_hsv(img, **_):
    """HSV image displayed as false colours (H,S,V mapped to the three display channels)."""
    hsv = cv2.cvtColor(img, cv2.COLOR_RGB2HSV).copy()
    hsv[..., 0] = (hsv[..., 0].astype(np.uint16) * 255 // 179).astype(np.uint8)
    return hsv, {"note": "false-colour display: R=H, G=S, B=V"}


# ------------------------------------------------------------ point transformations
def brightness(img, delta=0, **_):
    """g = f + delta."""
    return np.clip(img.astype(np.int16) + int(delta), 0, 255).astype(np.uint8), {}


def contrast(img, factor=1.0, **_):
    """g = factor * (f - 128) + 128."""
    return np.clip((img.astype(np.float64) - 128.0) * factor + 128.0, 0, 255).astype(np.uint8), {}


def stretch(img, low_percent=0.0, high_percent=100.0, **_):
    """Dynamic range stretching: g = 255 (f - fmin)/(fmax - fmin), fmin/fmax from percentiles."""
    lo, hi = np.percentile(img, [low_percent, high_percent])
    if hi <= lo:
        return img.copy(), {"fmin": float(lo), "fmax": float(hi), "note": "flat image, unchanged"}
    out = np.clip((img.astype(np.float64) - lo) / (hi - lo) * 255.0, 0, 255).astype(np.uint8)
    return out, {"fmin": float(lo), "fmax": float(hi)}


def hist_equalization(img, mode="luminance", **_):
    """Histogram equalisation: g = 255 * CDF(f). 'luminance' equalises V of HSV (keeps hue)."""
    if mode == "gray":
        return _to_rgb(cv2.equalizeHist(_gray(img))), {}
    hsv = cv2.cvtColor(img, cv2.COLOR_RGB2HSV)
    hsv[..., 2] = cv2.equalizeHist(hsv[..., 2])
    return cv2.cvtColor(hsv, cv2.COLOR_HSV2RGB), {}


def gamma(img, gamma=1.0, **_):
    """g = 255 (f/255)^gamma."""
    lut = (255.0 * (np.arange(256) / 255.0) ** float(gamma)).clip(0, 255).astype(np.uint8)
    return cv2.LUT(img, lut), {}


def threshold(img, value=128, **_):
    _, b = cv2.threshold(_gray(img), int(value), 255, cv2.THRESH_BINARY)
    return _to_rgb(b), {"threshold": int(value)}


def otsu(img, **_):
    t, b = cv2.threshold(_gray(img), 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    return _to_rgb(b), {"threshold": float(t)}


# --------------------------------------------------------------- local filtering
def _odd(k: int) -> int:
    k = int(k)
    return k if k % 2 == 1 else k + 1


def mean_filter(img, kernel_size=3, **_):
    k = _odd(kernel_size)
    return cv2.blur(img, (k, k)), {"kernel_size": k}


def gaussian_filter(img, kernel_size=5, sigma=1.0, **_):
    k = _odd(kernel_size)
    return cv2.GaussianBlur(img, (k, k), float(sigma)), {"kernel_size": k}


def median_filter(img, kernel_size=3, **_):
    k = _odd(kernel_size)
    return cv2.medianBlur(img, k), {"kernel_size": k}


SOBEL_X = np.array([[-1, 0, 1], [-2, 0, 2], [-1, 0, 1]], dtype=np.float64)
SOBEL_Y = SOBEL_X.T
PREWITT_X = np.array([[-1, 0, 1], [-1, 0, 1], [-1, 0, 1]], dtype=np.float64)
PREWITT_Y = PREWITT_X.T
LAPLACIAN = np.array([[0, 1, 0], [1, -4, 1], [0, 1, 0]], dtype=np.float64)


def _gradient_magnitude(img, kx, ky):
    g = _gray(img).astype(np.float64)
    gx = cv2.filter2D(g, -1, kx, borderType=cv2.BORDER_REPLICATE)
    gy = cv2.filter2D(g, -1, ky, borderType=cv2.BORDER_REPLICATE)
    return _to_rgb(_norm8(np.hypot(gx, gy)))


def sobel(img, **_):
    return _gradient_magnitude(img, SOBEL_X, SOBEL_Y), {"kernels": "Sobel 3x3"}


def prewitt(img, **_):
    return _gradient_magnitude(img, PREWITT_X, PREWITT_Y), {"kernels": "Prewitt 3x3"}


def laplacian(img, **_):
    g = _gray(img).astype(np.float64)
    return _to_rgb(_norm8(cv2.filter2D(g, -1, LAPLACIAN, borderType=cv2.BORDER_REPLICATE))), {}


def edge_enhancement(img, amount=1.0, **_):
    """Sharpening: g = f - amount * Laplacian(f)."""
    f = img.astype(np.float64)
    lap = np.stack(
        [cv2.filter2D(f[..., c], -1, LAPLACIAN, borderType=cv2.BORDER_REPLICATE) for c in range(3)], -1
    )
    return np.clip(f - float(amount) * lap, 0, 255).astype(np.uint8), {}


# ------------------------------------------------- geometric (complementary)
_INTERP = {
    "nearest": cv2.INTER_NEAREST, "linear": cv2.INTER_LINEAR,
    "cubic": cv2.INTER_CUBIC, "area": cv2.INTER_AREA,
}


def resize(img, width=256, height=256, interpolation="linear", **_):
    return cv2.resize(img, (int(width), int(height)), interpolation=_INTERP[interpolation]), {}


def crop(img, x=0, y=0, width=100, height=100, **_):
    h, w = img.shape[:2]
    x, y, cw, ch = int(x), int(y), int(width), int(height)
    if x >= w or y >= h:
        raise ValueError("Crop origin is outside the image")
    x2, y2 = min(w, x + cw), min(h, y + ch)
    return img[y:y2, x:x2].copy(), {"box": [x, y, x2 - x, y2 - y]}


def rotate(img, angle=0.0, expand=True, **_):
    h, w = img.shape[:2]
    m = cv2.getRotationMatrix2D((w / 2, h / 2), float(angle), 1.0)
    if expand:
        cos, sin = abs(m[0, 0]), abs(m[0, 1])
        nw, nh = int(h * sin + w * cos), int(h * cos + w * sin)
        m[0, 2] += nw / 2 - w / 2
        m[1, 2] += nh / 2 - h / 2
    else:
        nw, nh = w, h
    return cv2.warpAffine(img, m, (nw, nh), borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0)), {}
