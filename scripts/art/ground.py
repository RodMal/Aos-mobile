"""Draws src/ui/board/art/ground.webp: scorched earth for the 60" x 44" table (GH225).

Made from noise by this script, so the picture is the project's own and has no licence to carry.
Needs numpy and Pillow: python3 scripts/art/ground.py
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

W, H = 1200, 880
rng = np.random.default_rng(225)


def noise(cells_x: int) -> np.ndarray:
    """Smooth value noise with `cells_x` cells across the table, 0..1."""
    cells_y = max(2, round(cells_x * H / W))
    grid = Image.fromarray((rng.random((cells_y + 1, cells_x + 1)) * 255).astype("uint8"))
    return np.asarray(grid.resize((W, H), Image.Resampling.BICUBIC), dtype=float) / 255


def fbm(start: int, octaves: int) -> np.ndarray:
    out, amp, total = np.zeros((H, W)), 1.0, 0.0
    for o in range(octaves):
        out += amp * noise(start * 2**o)
        total += amp
        amp *= 0.55
    return out / total


base = fbm(5, 6)
ash = fbm(9, 5)
grit = rng.random((H, W))

earth = np.array([66, 59, 48], dtype=float)
soot = np.array([38, 36, 34], dtype=float)
dust = np.array([116, 103, 80], dtype=float)

t = np.clip((base - 0.32) / 0.36, 0, 1)[..., None]
img = soot * (1 - t) + earth * t
d = np.clip((ash - 0.52) / 0.2, 0, 1)[..., None]
img = img * (1 - 0.42 * d) + dust * 0.42 * d

# Light from the top left on the bumps.
bump = fbm(26, 4)
gy, gx = np.gradient(bump)
img += (np.clip((-gx - gy) * 420, -9, 9))[..., None]

# Cracks: where two noise fields cross their middle.
crack = np.abs(fbm(8, 4) - 0.5)
line = np.clip(1 - crack / 0.006, 0, 1) * np.clip((noise(6) - 0.45) / 0.2, 0, 1)
img = img * (1 - 0.5 * line[..., None])

# Pebbles: a small dark shadow under a light dot.
for _ in range(900):
    x, y, r = rng.integers(3, W - 4), rng.integers(3, H - 4), rng.choice([1, 1, 1, 2])
    img[y : y + r + 1, x : x + r + 1] *= 0.72
    img[y - r + 1 : y + 1, x - r + 1 : x + 1] += rng.uniform(10, 26)

img += (grit[..., None] - 0.5) * 7

# Darker towards the edge of the table.
yy, xx = np.mgrid[0:H, 0:W]
edge = np.minimum.reduce([xx, yy, W - 1 - xx, H - 1 - yy]) / 130
img *= (0.72 + 0.28 * np.clip(edge, 0, 1) ** 0.7)[..., None]

out = Path(__file__).resolve().parents[2] / "src/ui/board/art/ground.webp"
Image.fromarray(np.clip(img, 0, 255).astype("uint8")).filter(
    ImageFilter.GaussianBlur(0.5)
).save(out, quality=70, method=6)
print(out, out.stat().st_size, "bytes")
