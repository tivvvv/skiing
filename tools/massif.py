"""Pack a south-facing window from the N45 E006 Copernicus GLO-30 COG.

One-time asset preparation only. Pass the GeoTIFF as the first argument.
The game needs neither Python nor a network connection. See assets/ART.md.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image


def skyline(z, dx, dy):
    # Tangent to the horizon along the light direction. Several samples per
    # octave preserve both the narrow couloirs and the shadows of whole peaks.
    tangent = np.full_like(z, -3.0)
    for t in np.unique(np.geomspace(1, 340, 92).round().astype(int)):
        sx, sy = round(dx * t), round(dy * t)
        distance = np.hypot(sx, sy) * 25
        zy = np.clip(np.arange(z.shape[0]) + sy, 0, z.shape[0]-1)
        zx = np.clip(np.arange(z.shape[1]) + sx, 0, z.shape[1]-1)
        tangent = np.maximum(tangent, (z[zy[:, None], zx] - z) / distance)
    return np.arctan(tangent)


def make_asset(src):
    # 25 m local grid, +x west and +s south. Resampling adds no survey detail.
    u, v = np.meshgrid(np.arange(0, 25601, 25), np.arange(0, 22401, 25))
    x = (6.999 - u / 77650 - 6) * 3600
    y = (46 - 45.990 + v / 111150) * 3600
    ix, iy = x.astype(int), y.astype(int)
    fx, fy = x - ix, y - iy
    data = np.asarray(Image.open(src))
    assert data.shape == (3600, 3600)
    z = ((data[iy, ix] * (1-fx) + data[iy, ix+1] * fx) * (1-fy) +
         (data[iy+1, ix] * (1-fx) + data[iy+1, ix+1] * fx) * fy).astype('f')
    assert z.min() > 0 and z.max() > 4700
    print(z.shape, z.min(), z.max())
    # Millimetre detail is procedural in the shader. Keep elevations in 1/4 m
    # units and two channels for the morning and evening horizon slopes.
    result = np.empty((*z.shape, 4), np.uint8)
    result[..., :2] = np.rint(z * 4).astype('<u2').view('u1').reshape(*z.shape, 2)
    for i, direction in enumerate([(-.91, .42), (-.43, .90)]):
        result[..., 2+i] = np.clip(88 + 120 * skyline(z, *direction), 0, 255)
    result.tofile(Path(__file__).resolve().parents[1] / 'assets' / 'massif.bin')


if __name__ == '__main__':
    make_asset(sys.argv[1])
