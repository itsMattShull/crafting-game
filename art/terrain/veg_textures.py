"""Terrain thread: foliage atlas + bark textures for the vegetation kit.
Usage: python3 veg_textures.py <outdir>. Writes leaf_atlas.png (2x2 cells, RGBA, 1024px), bark_albedo.png, bark_normal.png (tileable 512)."""
import sys, os, math, random
import numpy as np
from PIL import Image, ImageDraw
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
random.seed(5)
S = 4  # supersample
CELL = 512

def new_cell():
    return Image.new('RGBA', (CELL * S, CELL * S), (70, 100, 40, 0))

def leaf(d, cx, cy, ang, L, W, col):
    # pointed ellipse polygon with midrib
    pts = []
    n = 14
    for i in range(n + 1):
        t = i / n
        w = W * math.sin(math.pi * t) ** 0.8 * (1 - 0.25 * t)
        pts.append((t * L, w))
    for i in range(n, -1, -1):
        t = i / n
        w = W * math.sin(math.pi * t) ** 0.8 * (1 - 0.25 * t)
        pts.append((t * L, -w))
    ca, sa = math.cos(ang), math.sin(ang)
    poly = [(cx + x * ca - y * sa, cy + x * sa + y * ca) for x, y in pts]
    d.polygon(poly, fill=col + (255,))
    # lighter half + midrib
    lt = tuple(min(255, int(c * 1.25)) for c in col)
    half = [(cx + x * ca - y * sa, cy + x * sa + y * ca) for x, y in pts[:n + 1]]
    d.polygon(half + [(cx + L * ca, cy + L * sa), (cx, cy)], fill=lt + (255,))
    dk = tuple(int(c * 0.6) for c in col)
    d.line([(cx, cy), (cx + L * 0.95 * ca, cy + L * 0.95 * sa)], fill=dk + (255,), width=max(2, int(S * 1.2)))

def greens(base, var):
    return tuple(max(0, min(255, int(c + random.uniform(-var, var)))) for c in base)

def cluster(cell, n, lmin, lmax, wratio, bases, spread=0.42, twig=True):
    im = new_cell(); d = ImageDraw.Draw(im)
    W0 = CELL * S
    cx, cy = W0 / 2, W0 * 0.92
    if twig:
        # curved central twig with side twigs
        tw = [(cx, cy)]
        for i in range(1, 12):
            tw.append((cx + math.sin(i * 0.4) * 30 * S, cy - i * W0 * 0.075))
        d.line(tw, fill=(60, 44, 30, 255), width=5 * S)
    for i in range(n):
        t = random.random()
        base_pt = (cx + math.sin(t * 12 * 0.4) * 30 * S, cy - t * W0 * 0.82)
        ang = -math.pi / 2 + random.uniform(-1.25, 1.25)
        if random.random() < 0.5: ang += random.choice((-0.5, 0.5))
        L = random.uniform(lmin, lmax) * S * (1 - 0.25 * t)
        leaf(d, base_pt[0], base_pt[1], ang, L, L * wratio, greens(random.choice(bases), 14))
    return im

def pine_bough():
    im = new_cell(); d = ImageDraw.Draw(im); W0 = CELL * S
    cx, cy = W0 / 2, W0 * 0.95
    stem = [(cx, cy)]
    for i in range(1, 20): stem.append((cx + math.sin(i * 0.25) * 12 * S, cy - i * W0 * 0.045))
    d.line(stem, fill=(70, 48, 32, 255), width=5 * S)
    for i in range(1, 19):
        sx, sy = stem[i]
        for side in (-1, 1):
            for k in range(11):
                a = -math.pi / 2 + side * random.uniform(0.7, 1.25) + random.uniform(-0.15, 0.15)
                L = (78 - i * 2.6) * S * random.uniform(0.75, 1.2)
                col = random.choice(((22, 62, 30), (30, 74, 36), (18, 54, 28), (44, 92, 44)))
                ox, oy = sx + side * random.uniform(0, 5) * S, sy - random.uniform(0, 14) * S
                d.line([(ox, oy), (ox + math.cos(a) * L, oy + math.sin(a) * L)], fill=col + (255,), width=int(3.4 * S))
    return im

def dry_cluster():
    return cluster(0, 30, 50, 80, 0.38, [(120, 92, 44), (146, 112, 50), (96, 70, 36)])

cells = [
    cluster(0, 26, 85, 135, 0.36, [(48, 104, 36), (62, 122, 40), (38, 88, 32), (84, 140, 46)]),
    cluster(1, 46, 46, 78, 0.42, [(58, 116, 40), (76, 134, 44), (44, 98, 36), (100, 150, 50)]),
    pine_bough(),
    dry_cluster(),
]
atlas = Image.new('RGBA', (CELL * 2, CELL * 2), (70, 100, 40, 0))
for idx, c in enumerate(cells):
    c = c.resize((CELL, CELL), Image.LANCZOS)
    atlas.paste(c, ((idx % 2) * CELL, (idx // 2) * CELL))
atlas.resize((1024, 1024), Image.LANCZOS).save(f'{out}/leaf_atlas.png') if False else atlas.save(f'{out}/leaf_atlas.png')

# bark: tileable vertical ridged noise
N = 512
rng = np.random.default_rng(3)
fx = np.fft.fftfreq(N)[:, None]; fy = np.fft.fftfreq(N)[None, :]
def tnoise(beta, sx, sy, lo=0.0, hi=0.5):
    fr = np.sqrt((fx * sx) ** 2 + (fy * sy) ** 2); fr[0, 0] = 1
    s = np.fft.fft2(rng.standard_normal((N, N))) / fr ** (beta / 2)
    f = np.sqrt(fx ** 2 + fy ** 2); s[(f < lo) | (f > hi)] = 0; s[0, 0] = 0
    a = np.real(np.fft.ifft2(s)); a -= a.mean(); return a / (a.std() + 1e-9)
# stretch: low frequency along y (axis 0 = vertical), high across x
r1 = tnoise(1.6, 1.0, 0.12)
r2 = tnoise(1.3, 1.0, 0.2)
ridge = 1 - np.abs(np.tanh(r1 * 0.9)); ridge = ridge ** 2
h = ridge * 0.7 + 0.2 * np.clip(r2 * 0.3 + 0.5, 0, 1) + 0.1 * np.clip(tnoise(2.2, 1, 1) * 0.2 + 0.5, 0, 1)
h = (h - h.min()) / (h.max() - h.min())
dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * N * 0.05
dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * N * 0.05
nrm = np.stack([-dx, dy, np.ones_like(h)], -1); nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
Image.fromarray(((nrm * 0.5 + 0.5) * 255).astype(np.uint8)).save(f'{out}/bark_normal.png')
dark = np.array([60, 46, 36]) / 255; light = np.array([170, 148, 120]) / 255
alb = dark + (light - dark) * (h ** 1.3)[..., None]
alb *= (0.85 + 0.3 * np.clip(tnoise(1.2, 1, 1) * 0.25 + 0.5, 0, 1))[..., None]
Image.fromarray((np.clip(alb, 0, 1) * 255).astype(np.uint8)).save(f'{out}/bark_albedo.png')
print('ok')
