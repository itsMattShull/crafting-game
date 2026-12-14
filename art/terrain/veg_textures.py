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

def leaf(im, cx, cy, ang, L, W, col):
    """Shaded leaf: gradient base->tip, edge darkening, side veins, pale midrib, mottling, slightly serrated edge."""
    L = int(L); W = int(W) + 2
    if L < 8: return
    u = (np.arange(L)[None, :] / L) * np.ones((2 * W, 1))
    v = ((np.arange(2 * W)[:, None] - W) / W) * np.ones((1, L))
    wid = np.sin(np.pi * np.clip(u, 0, 1)) ** 0.8 * (1 - 0.25 * u)
    ser = 1 + 0.02 * np.sin(u * L / (6 * S) * 2 * np.pi) * (u > 0.15)  # tiny teeth
    inside = np.abs(v) < wid * ser
    edge = np.clip(1 - (np.abs(v) / (wid * ser + 1e-6)), 0, 1)
    base = np.array(col, dtype=np.float32)
    shade = (0.78 + 0.34 * u) * (0.72 + 0.28 * edge ** 0.6)  # darker at the stem and rim
    # lighter on one side of the midrib, like a real leaf catching light
    shade *= 1.0 + 0.16 * np.sign(v) * (1 - np.abs(v))
    # side veins sweeping toward the tip
    vein_phase = (u * 9.0 - np.abs(v) * 1.5) % 1.0
    vein = np.exp(-((vein_phase - 0.5) / 0.045) ** 2) * (np.abs(v) < wid * 0.92) * (u > 0.08)
    shade *= 1 - 0.20 * vein
    rib = np.exp(-(v * W / (1.1 * S)) ** 2) * (u > 0.02) * (u < 0.97)
    rgb = base[None, None, :] * shade[..., None]
    rgb = rgb + (np.array([40, 46, 12], dtype=np.float32) * rib[..., None])
    mott = np.random.default_rng(int(cx * 7 + cy * 13) & 0xffff).standard_normal((2 * W // 6 + 2, L // 6 + 2))
    mott = np.array(Image.fromarray(((mott * 40 + 128).clip(0, 255)).astype(np.uint8)).resize((L, 2 * W), Image.BICUBIC), dtype=np.float32)
    rgb *= (0.93 + 0.14 * (mott / 255.0 - 0.5) * 2 + 0.0)[..., None]
    rgba = np.zeros((2 * W, L, 4), dtype=np.uint8)
    rgba[..., :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    rgba[..., 3] = (inside * 255).astype(np.uint8)
    patch = Image.fromarray(rgba, 'RGBA')
    # rotate about the patch centre, then place so the leaf base (patch left-middle) lands on (cx, cy)
    rot = patch.rotate(-math.degrees(ang), resample=Image.BICUBIC, expand=True)
    mx, my = cx + (L / 2) * math.cos(ang), cy + (L / 2) * math.sin(ang)
    _clip_paste(im, rot, int(mx - rot.width / 2), int(my - rot.height / 2))

def _clip_paste(im, patch, x, y):
    layer = Image.new('RGBA', im.size, (0, 0, 0, 0))
    layer.paste(patch, (x, y))
    im.alpha_composite(layer)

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
        leaf(im, base_pt[0], base_pt[1], ang, L, L * wratio, greens(random.choice(bases), 14))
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
