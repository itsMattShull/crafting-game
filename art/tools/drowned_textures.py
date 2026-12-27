"""Drowned City ground texture sets (tileable, spectral noise). Usage:
  python3 drowned_textures.py <out_dir> [size]
Layers in the order render/drowned-ground.ts reads them: cobble, concrete, silt, moss, rock, earth.
<name>_albedo.png, <name>_normal.png (OpenGL +Y), <name>_orm.png (R=AO, G=roughness, B=height).
Helpers as in the Frost Spine script."""
import os
import sys

import numpy as np
from PIL import Image

out = sys.argv[1]
N = int(sys.argv[2]) if len(sys.argv) > 2 else 512
os.makedirs(out, exist_ok=True)
fx = np.fft.fftfreq(N)[:, None].astype(np.float32)
fy = np.fft.fftfreq(N)[None, :].astype(np.float32)
fr = np.sqrt(fx**2 + fy**2)
fr[0, 0] = 1
ys = (np.arange(N, dtype=np.float32) / N)[:, None]
xs = (np.arange(N, dtype=np.float32) / N)[None, :]


def noise(beta, lo, hi, seed, stretch=(1.0, 1.0)):
    """Zero-mean unit-variance noise; stretch > 1 along an axis (y, x) lengthens features that way."""
    r = np.random.default_rng(seed)
    f = np.sqrt((fx * stretch[0]) ** 2 + (fy * stretch[1]) ** 2)
    f[0, 0] = 1
    s = np.fft.fft2(r.standard_normal((N, N))) / f ** (beta / 2)
    s[(fr < lo) | (fr > hi)] = 0
    s[0, 0] = 0
    a = np.real(np.fft.ifft2(s)).astype(np.float32)
    a -= a.mean()
    return a / (a.std() + 1e-9)


def n01(a):
    return np.clip(a * 0.2 + 0.5, 0, 1)


def norm01(a):
    return (a - a.min()) / (a.max() - a.min() + 1e-9)


def smooth(a, e0, e1):
    t = np.clip((a - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def voronoi(cells, seed, warp=0.0):
    r = np.random.default_rng(seed)
    g = np.stack(np.meshgrid(np.arange(cells), np.arange(cells), indexing='ij'), -1).reshape(-1, 2)
    pts = (g + 0.1 + 0.8 * r.random((cells * cells, 2))) / cells
    u = xs + warp * noise(2.6, 0, 0.05, seed + 1)
    v = ys + warp * noise(2.6, 0, 0.05, seed + 2)
    u %= 1.0
    v %= 1.0
    d1 = np.full((N, N), 9.0, np.float32)
    d2 = np.full((N, N), 9.0, np.float32)
    ident = np.zeros((N, N), np.float32)
    shade = r.random(cells * cells)
    for k, (px, py) in enumerate(pts):
        dx = np.abs(u - px)
        dx = np.minimum(dx, 1 - dx)
        dy = np.abs(v - py)
        dy = np.minimum(dy, 1 - dy)
        d = np.sqrt(dx * dx + dy * dy)
        m = d < d1
        d2 = np.where(m, d1, np.minimum(d2, d))
        d1 = np.where(m, d, d1)
        ident = np.where(m, shade[k], ident)
    return d1, d2, ident


def normal_map(h, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * N * strength / 64
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * N * strength / 64
    n = np.stack([-dx, dy, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


def ao_from_h(h, k):
    blur = sum(np.roll(np.roll(h, i, 0), j, 1) for i in range(-8, 9, 4) for j in range(-8, 9, 4)) / 25
    return np.clip(1 - k * smooth(blur - h, 0, 0.25), 0, 1)


def lerp(a, b, t):
    return a + (b - a) * t[..., None]


def C(r, g, b):
    return np.array([r, g, b], np.float32) / 255


def save(name, albedo, h, rough, strength, aok):
    ao = ao_from_h(h, aok)
    albedo = albedo * (0.8 + 0.2 * ao[..., None])
    Image.fromarray((np.clip(albedo, 0, 1) * 255).astype(np.uint8)).save(f'{out}/{name}_albedo.png')
    Image.fromarray((normal_map(h, strength) * 255).astype(np.uint8)).save(f'{out}/{name}_normal.png')
    orm = np.stack([ao, np.clip(rough * np.ones_like(h), 0, 1), norm01(h)], -1)
    Image.fromarray((orm * 255).astype(np.uint8)).save(f'{out}/{name}_orm.png')
    print('wrote', name)


def cracks(cells, seed, width, warp=0.012, gate=(0.45, 0.7)):
    d1, d2, ident = voronoi(cells, seed, warp)
    line = 1 - smooth(d2 - d1 + noise(1.6, 0.02, 0.3, seed + 3) * 0.003, 0.0, width)
    return line * smooth(n01(noise(2.0, 0, 0.08, seed + 4)), *gate), ident


def cobble():
    # old street setts laid in staggered courses, worn round, with gaps full of grit
    rows, cols = 14, 9
    warp = noise(2.6, 0, 0.04, 61) * 0.012
    v = (ys + warp) % 1.0
    row = np.floor(v * rows)
    u = (xs + (row % 2) * 0.5 / cols + noise(2.6, 0, 0.04, 62) * 0.012) % 1.0
    col = np.floor(u * cols)
    fu = u * cols - col
    fv = v * rows - row
    du = np.minimum(fu, 1 - fu) / cols
    dv = np.minimum(fv, 1 - fv) / rows
    edge = np.minimum(du, dv) + noise(1.4, 0.03, 0.3, 63) * 0.0022
    stone = smooth(edge, 0.0028, 0.0085)
    r = np.random.default_rng(64)
    tab = r.random((rows, cols, 2)).astype(np.float32)
    ri = row.astype(int) % rows
    ci = col.astype(int) % cols
    ident = tab[ri, ci, 0]
    ident2 = tab[ri, ci, 1]
    dome = smooth(edge, 0.002, 0.028)
    grit = noise(0.5, 0.12, 0.5, 65)
    a = lerp(C(70, 66, 60), C(110, 102, 90), n01(noise(1.5, 0.02, 0.4, 66)))
    s = lerp(C(96, 98, 100), C(148, 142, 132), ident)
    s = lerp(s, C(140, 108, 90), smooth(ident2, 0.72, 0.95))
    s = lerp(s, C(84, 92, 100), smooth(1 - ident2, 0.8, 0.97))
    s = s * (0.86 + 0.28 * n01(noise(1.0, 0.05, 0.5, 67)))[..., None]
    a = a + (s - a) * stone[..., None]
    a = a * (0.92 + 0.16 * n01(noise(2.4, 0, 0.03, 68)))[..., None]
    h = stone * (0.25 + 0.18 * dome + 0.08 * ident) + 0.02 * grit
    crack, _ = cracks(5, 69, 0.005, gate=(0.55, 0.75))
    h -= 0.2 * crack
    a = lerp(a, C(40, 38, 36), crack * 0.8)
    save('cobble', a, h, 0.8 - 0.16 * stone * ident, 2.2, 0.75)


def concrete():
    # poured slabs: expansion joints, hairline cracks, old oil stains and patches of lighter repair
    n = 2
    du = np.minimum((xs * n) % 1, 1 - (xs * n) % 1) / n
    dv = np.minimum((ys * n) % 1, 1 - (ys * n) % 1) / n
    joint = 1 - smooth(np.minimum(du, dv), 0.0015, 0.0045)
    tone = n01(noise(2.6, 0, 0.05, 71))
    a = lerp(C(132, 128, 118), C(166, 160, 146), tone)
    pits = smooth(noise(0.4, 0.1, 0.45, 72), 1.7, 2.6)
    a = a * (0.9 + 0.2 * n01(noise(0.7, 0.08, 0.5, 73)))[..., None]
    a = lerp(a, C(78, 70, 60), smooth(n01(noise(2.2, 0.01, 0.1, 74)), 0.72, 0.9) * 0.4)  # stains
    a = lerp(a, C(176, 172, 160), smooth(n01(noise(2.6, 0.005, 0.05, 75)), 0.7, 0.74) * 0.5)  # repairs
    crack, _ = cracks(4, 76, 0.004, 0.02, (0.45, 0.65))
    a = lerp(a, C(64, 58, 52), np.clip(crack * 0.75 + joint * 0.5 + pits * 0.5, 0, 1))
    h = 0.2 + 0.02 * noise(1.0, 0.05, 0.5, 77) - 0.06 * joint - 0.06 * crack - 0.04 * pits
    save('concrete', a, h, 0.82 - 0.18 * smooth(tone, 0.6, 0.9), 1.6, 0.5)


def silt():
    # the drowned city floor: rippled grey-brown mud, broken shell, dead weed and small rubble
    ripple = noise(2.6, 0.01, 0.09, 81, (3.0, 1.0))
    ripple = 1 - np.abs(ripple * 0.6)
    tone = n01(noise(2.4, 0, 0.06, 82))
    a = lerp(C(84, 76, 60), C(128, 116, 92), tone)
    a = lerp(a, C(150, 140, 114), smooth(norm01(ripple), 0.7, 0.95) * 0.5)
    a = a * (0.88 + 0.24 * n01(noise(0.5, 0.15, 0.5, 83)))[..., None]
    weed = smooth(n01(noise(1.6, 0.02, 0.2, 84, (1.0, 2.5))), 0.68, 0.86)
    a = lerp(a, C(46, 58, 34), weed * 0.75)
    h = 0.18 * norm01(ripple) + 0.05 * n01(noise(1.4, 0.03, 0.3, 85)) + 0.03 * weed
    cover = np.zeros((N, N), np.float32)
    for cells, seed, size, amount, col in ((13, 86, 0.02, 0.09, C(122, 116, 104)), (34, 89, 0.007, 0.12, C(172, 162, 140))):
        d1, _, ident = voronoi(cells, seed, 0.02)
        keep = (ident > 1 - amount).astype(np.float32)
        dome = np.sqrt(np.clip(1 - (d1 / (size * (0.6 + ident))) ** 2, 0, 1)) * keep
        m = smooth(dome, 0.0, 0.3) * (1 - cover)
        a = a + (col * (0.75 + 0.4 * ((ident * 5.3) % 1))[..., None] - a) * m[..., None]
        h = h + dome * size * 6
        cover = np.clip(cover + m, 0, 1)
    crack, _ = cracks(7, 91, 0.006, 0.02, (0.5, 0.75))
    a = lerp(a, C(52, 46, 36), crack * 0.6)
    save('silt', a, h - 0.05 * crack, 0.55 + 0.35 * tone, 1.8, 0.55)


def moss():
    # healed ground: moss cushions, clover mats and short sedge over dark soil (no tall tufts: those are grown)
    d1, d2, ident = voronoi(12, 101, 0.08)
    cushion = smooth(0.08 - d1, -0.02, 0.055)
    leaf1, _, li = voronoi(46, 102, 0.02)
    clover = smooth(0.012 - leaf1, -0.004, 0.006) * smooth(n01(noise(2.0, 0, 0.1, 103)), 0.55, 0.75)
    blades = noise(0.5, 0.14, 0.5, 104)
    clump = n01(noise(2.0, 0, 0.1, 105))
    a = lerp(C(58, 48, 32), C(70, 86, 40), clump)
    m = lerp(C(58, 94, 36), C(116, 140, 52), ident)
    a = a + (m - a) * (cushion * smooth(clump, 0.25, 0.5))[..., None]
    a = lerp(a, C(96, 150, 56), clover * (0.6 + 0.4 * li))
    a = lerp(a, C(150, 156, 84), smooth(n01(blades), 0.7, 0.92) * 0.5)
    a = a * (0.8 + 0.4 * n01(noise(0.5, 0.15, 0.5, 106)))[..., None]
    h = 0.3 * cushion + 0.1 * n01(blades) + 0.15 * clump + 0.08 * clover
    save('moss', a, h, 0.9 - 0.1 * cushion, 1.4, 0.7)


def rock():
    # pale coastal sandstone: flat bedding, big joints, rust streaks and lichen
    warp = noise(2.8, 0, 0.04, 111) * 0.03
    band = np.sin((ys + warp) * 2 * np.pi * 9 + noise(2.6, 0, 0.03, 112) * 1.2) * 0.5 + 0.5
    d1, d2, ident = voronoi(5, 113, 0.014)
    crack = (1 - smooth(d2 - d1, 0.0, 0.012)) * smooth(n01(noise(2.0, 0, 0.08, 114)), 0.3, 0.6)
    chip = noise(1.3, 0.02, 0.45, 115)
    h = 0.18 * ident + 0.32 * band ** 3 + 0.09 * n01(chip) - 0.2 * crack + 0.3 * d1
    tone = n01(noise(2.0, 0, 0.06, 116)) * 0.6 + ident * 0.4
    a = lerp(C(112, 100, 84), C(170, 154, 128), np.clip(tone * 0.7 + band * 0.35, 0, 1))
    a = lerp(a, C(150, 98, 66), smooth(n01(noise(2.0, 0, 0.05, 117)), 0.62, 0.82) * 0.55)
    lichen = smooth(noise(1.0, 0.04, 0.25, 118), 1.4, 2.1)
    a = lerp(a, C(174, 168, 110), lichen * 0.55)
    a = a * (0.82 + 0.36 * n01(noise(0.8, 0.08, 0.5, 119)))[..., None]
    a = lerp(a, C(54, 48, 42), crack * 0.6)
    save('rock', a, h, 0.86 - 0.08 * ident, 2.4, 0.85)


def earth():
    # dry ground above the old waterline: salt-bleached soil, pebbles and dead stalks
    tone = n01(noise(2.2, 0, 0.08, 121))
    a = lerp(C(116, 100, 76), C(162, 144, 112), tone)
    a = a * (0.86 + 0.28 * n01(noise(0.6, 0.12, 0.5, 122)))[..., None]
    straw = smooth(noise(0.8, 0.08, 0.4, 123, (1.0, 4.0)), 1.2, 2.2) + smooth(noise(0.8, 0.08, 0.4, 124, (4.0, 1.0)), 1.3, 2.3)
    a = lerp(a, C(188, 170, 122), np.clip(straw, 0, 1) * 0.6)
    salt = smooth(n01(noise(2.0, 0, 0.1, 125)), 0.68, 0.86)
    a = lerp(a, C(196, 190, 174), salt * 0.45)
    h = 0.1 * n01(noise(1.8, 0.02, 0.4, 126)) + 0.03 * np.clip(straw, 0, 1)
    cover = np.zeros((N, N), np.float32)
    for cells, seed, size, amount in ((15, 127, 0.022, 0.3), (38, 130, 0.01, 0.5)):
        d1, _, ident = voronoi(cells, seed, 0.012)
        keep = (ident > 1 - amount).astype(np.float32)
        dome = np.sqrt(np.clip(1 - (d1 / (size * (0.7 + 0.6 * ((ident * 7.31) % 1)))) ** 2, 0, 1)) * keep
        m = smooth(dome, 0.0, 0.25) * (1 - cover)
        stone = lerp(C(108, 100, 88), C(170, 160, 142), (ident * 3.7) % 1)
        a = a + (stone - a) * m[..., None]
        h = h + dome * size * 8 * (1 - cover)
        cover = np.clip(cover + m, 0, 1)
    save('earth', a, h, 0.9, 1.9, 0.7)


for f in (cobble, concrete, silt, moss, rock, earth):
    f()
