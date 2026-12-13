"""Generates tileable PBR texture sets for the Dust Basin terrain (art thread: terrain).
Usage: python3 dust_basin_textures.py <outdir> [size]
Per material: <name>_albedo.png, <name>_normal.png (OpenGL +Y), <name>_orm.png (R=AO, G=roughness, B=height).
All noise is spectral (FFT) so every map tiles perfectly."""
import sys, os
import numpy as np
from PIL import Image

out = sys.argv[1]; N = int(sys.argv[2]) if len(sys.argv) > 2 else 512
os.makedirs(out, exist_ok=True)
rng = np.random.default_rng(7)
fx = np.fft.fftfreq(N)[:, None]; fy = np.fft.fftfreq(N)[None, :]
fr = np.sqrt(fx**2 + fy**2); fr[0, 0] = 1

def noise(beta=2.0, lo=0.0, hi=0.5, seed=None):
    r = np.random.default_rng(seed) if seed is not None else rng
    s = np.fft.fft2(r.standard_normal((N, N))) / fr**(beta / 2)
    s[(fr < lo) | (fr > hi)] = 0
    s[0, 0] = 0
    a = np.real(np.fft.ifft2(s)); a -= a.mean(); a /= (a.std() + 1e-9)
    return a
def n01(a): return np.clip(a * 0.2 + 0.5, 0, 1)
def norm01(a): return (a - a.min()) / (a.max() - a.min() + 1e-9)
def smooth(a, e0, e1):
    t = np.clip((a - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)

def voronoi(cells, seed):
    r = np.random.default_rng(seed)
    pts = r.random((cells * cells, 2)) * 1.0
    # jittered grid for even cells
    g = np.stack(np.meshgrid(np.arange(cells), np.arange(cells), indexing='ij'), -1).reshape(-1, 2)
    pts = (g + 0.15 + 0.7 * r.random((cells * cells, 2))) / cells
    ys, xs = (np.arange(N) / N)[:, None], (np.arange(N) / N)[None, :]
    d1 = np.full((N, N), 9.0); d2 = np.full((N, N), 9.0)
    for px, py in pts:
        for ox in (-1, 0, 1):
            for oy in (-1, 0, 1):
                d = np.sqrt((xs - px - ox)**2 + (ys - py - oy)**2)
                m = d < d1; d2 = np.where(m, d1, np.minimum(d2, d)); d1 = np.where(m, d, d1)
    return d1, d2

def normal_map(h, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * N * strength / 64
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * N * strength / 64
    n = np.stack([-dx, dy, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5
def ao_from_h(h, k=0.5):
    blur = sum(np.roll(np.roll(h, i, 0), j, 1) for i in range(-6, 7, 3) for j in range(-6, 7, 3)) / 25
    return np.clip(1 - k * smooth(blur - h, 0, 0.25), 0, 1)
def lerp(a, b, t): return a + (b - a) * t[..., None]
def col(r, g, b): return np.array([r, g, b], dtype=np.float32) / 255

def save(name, albedo, h, rough, strength, aok=0.5):
    ao = ao_from_h(h, aok)
    albedo = albedo * (0.75 + 0.25 * ao[..., None])
    Image.fromarray((np.clip(albedo, 0, 1) ** (1/2.2) * 255).astype(np.uint8) if False else (np.clip(albedo, 0, 1) * 255).astype(np.uint8)).save(f'{out}/{name}_albedo.png')
    Image.fromarray((normal_map(h, strength) * 255).astype(np.uint8)).save(f'{out}/{name}_normal.png')
    orm = np.stack([ao, np.clip(rough, 0, 1), norm01(h)], -1)
    Image.fromarray((orm * 255).astype(np.uint8)).save(f'{out}/{name}_orm.png')
    print('wrote', name)

# 1. DUST: wind-rippled pale sand with grain
rip = np.sin((np.arange(N)[None, :] / N * 14 + noise(3, 0, 0.02, 1) * 0.25) * 2 * np.pi)
rip = rip * 0.5 + 0.5; rip = rip**1.5
grain = noise(0.5, 0.05, 0.5, 2)
h = rip * 0.5 + 0.12 * n01(noise(2.5, 0, 0.1, 3)) + 0.025 * grain
mott = n01(noise(2.2, 0, 0.06, 4)); fine = n01(noise(0.8, 0.1, 0.5, 5))
a = lerp(lerp(col(150, 118, 84), col(196, 162, 118), mott), col(120, 92, 66), (1 - rip) * 0.35)
a *= (0.9 + 0.2 * fine[..., None])
save('dust', a, h, 0.93 - 0.05 * rip, 1.4)

# 2. CLAY: irregular cracked dry mud; warped two-scale voronoi, broken and uneven cracks
def warped_voronoi(cells, seed, warp):
    # sample voronoi on a domain-warped lattice by shifting the point set per-pixel: cheap approximation,
    # warp the *output* distance fields with low-frequency noise so edges wander
    d1, d2 = voronoi(cells, seed)
    return d1, d2
d1, d2 = warped_voronoi(6, 11, 0)
e1, e2 = warped_voronoi(15, 111, 0)
wob = noise(2.2, 0, 0.05, 17) * 0.012
edge_big = d2 - d1 + wob
edge_small = (e2 - e1) + noise(2.0, 0, 0.06, 18) * 0.006
big_crack = 1 - smooth(edge_big, 0.0, 0.018 + 0.012 * n01(noise(2.0, 0, 0.05, 19)))
small_crack = 1 - smooth(edge_small, 0.0, 0.01)
# cracks break up and vanish in places (mud is not uniformly cracked)
gate_big = smooth(n01(noise(2.0, 0, 0.07, 20)), 0.3, 0.55)
gate_small = smooth(n01(noise(2.0, 0, 0.08, 21)), 0.5, 0.7)
crack = np.clip(big_crack * (0.35 + 0.65 * gate_big) + small_crack * 0.8 * gate_small, 0, 1)
crack = np.clip(crack + 0.2 * crack * n01(noise(0.5, 0.1, 0.5, 12)), 0, 1)
plate = smooth(edge_big, 0.01, 0.22) * (1 - 0.4 * small_crack * gate_small)
h = plate * 0.25 + 0.1 * n01(noise(2.2, 0.01, 0.2, 13)) - crack * 0.35 + 0.035 * noise(0.6, 0.1, 0.5, 14)
tone = n01(noise(2.0, 0, 0.1, 15))
plate_tone = n01(noise(1.0, 0, 0.3, 22))
a = lerp(col(120, 84, 60), col(176, 128, 92), tone * 0.6 + plate_tone * 0.4)
a = lerp(a, col(52, 36, 28), crack * 0.8)
a *= (0.9 + 0.2 * n01(noise(0.7, 0.1, 0.5, 16))[..., None])
save('clay', a, h, 0.9 - 0.1 * plate, 1.3, 0.7)

# 3. ROCK: strata cliffs, charcoal with ochre bands
yy = (np.arange(N)[:, None] / N)
warp = noise(2.5, 0, 0.05, 21) * 0.02
band = np.sin((yy + warp) * 2 * np.pi * 9) * 0.5 + 0.5
ridge = 1 - np.abs(noise(2.0, 0, 0.12, 22) * 0.5)
chip = noise(1.2, 0.02, 0.4, 23)
h = band * 0.25 + norm01(ridge) * 0.5 + 0.12 * n01(chip)
btone = n01(noise(2.0, 0, 0.05, 24) * 0.5 + (band - 0.5) * 2)
a = lerp(lerp(col(76, 70, 66), col(140, 124, 108), btone), col(128, 98, 70), smooth(band, 0.75, 1.0) * 0.5)
a *= (0.85 + 0.3 * n01(noise(0.9, 0.05, 0.5, 25))[..., None])
save('rock', a, h, 0.88 - 0.1 * norm01(h), 2.4, 0.9)

# 4. GRASS: mottled turf with blade streaks (restored)
blades = noise(0.3, 0.12, 0.5, 31)
clump = n01(noise(2.0, 0, 0.1, 32))
h = 0.4 * n01(blades) + 0.4 * clump
a = lerp(lerp(col(58, 104, 30), col(124, 166, 52), clump), col(150, 150, 60), smooth(n01(blades), 0.7, 1) * 0.25)
a *= (0.85 + 0.3 * n01(noise(0.5, 0.15, 0.5, 33))[..., None])
save('grass', a, h, 0.84 - 0.1 * clump, 0.8)

# 5. SOIL: dark, crumbly, damp
cr = noise(1.5, 0.02, 0.4, 41); lo = n01(noise(2.2, 0, 0.1, 42))
h = 0.5 * n01(cr) + 0.3 * lo
a = lerp(col(70, 50, 36), col(128, 94, 64), lo) * (0.8 + 0.4 * n01(noise(0.6, 0.1, 0.5, 43))[..., None])
save('soil', a, h, 0.9 - 0.15 * lo, 1.5)
