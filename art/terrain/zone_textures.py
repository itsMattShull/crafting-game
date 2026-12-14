"""Generates tileable PBR texture sets for the later zones (art thread: terrain).
Usage: python3 zone_textures.py <outroot> [size] [zone ...]   -> <outroot>/<zone>/<layer>_{albedo,normal,orm}.png
Same five layer slots as the Dust Basin so the terrain shader needs no changes: dust (flat ruined ground), clay (cracked
ground), rock (steep faces), grass (restored cover), soil (damp/dark).
Per material: <name>_albedo.png, <name>_normal.png (OpenGL +Y), <name>_orm.png (R=AO, G=roughness, B=height).
All noise is spectral (FFT) so every map tiles perfectly."""
import sys, os
import numpy as np
from PIL import Image

root = sys.argv[1]; N = int(sys.argv[2]) if len(sys.argv) > 2 else 512
only = sys.argv[3:]
out = root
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

def warped_voronoi(cells, seed, warp):
    return voronoi(cells, seed)

def save(name, albedo, h, rough, strength, aok=0.5):
    ao = ao_from_h(h, aok)
    albedo = albedo * (0.75 + 0.25 * ao[..., None])
    Image.fromarray((np.clip(albedo, 0, 1) ** (1/2.2) * 255).astype(np.uint8) if False else (np.clip(albedo, 0, 1) * 255).astype(np.uint8)).save(f'{out}/{name}_albedo.png')
    Image.fromarray((normal_map(h, strength) * 255).astype(np.uint8)).save(f'{out}/{name}_normal.png')
    orm = np.stack([ao, np.clip(rough, 0, 1), norm01(h)], -1)
    Image.fromarray((orm * 255).astype(np.uint8)).save(f'{out}/{name}_orm.png')
    print('wrote', name)


# ---- shared recipes -------------------------------------------------------------------------------------------
def sandy(c_lo, c_hi, c_dark, ripple=14, seed=0, grit=0.0, rough=0.93):
    rip = np.sin((np.arange(N)[None, :] / N * ripple + noise(3, 0, 0.02, seed + 1) * 0.25) * 2 * np.pi) * 0.5 + 0.5
    rip = rip ** 1.5
    h = rip * 0.5 + 0.12 * n01(noise(2.5, 0, 0.1, seed + 3)) + (0.025 + grit) * noise(0.5, 0.05, 0.5, seed + 2)
    mott = n01(noise(2.2, 0, 0.06, seed + 4)); fine = n01(noise(0.8, 0.1, 0.5, seed + 5))
    a = lerp(lerp(c_lo, c_hi, mott), c_dark, (1 - rip) * 0.35) * (0.9 + 0.2 * fine[..., None])
    return a, h, rough - 0.05 * rip, 1.4, 0.5

def cracked(c_lo, c_hi, c_crack, cells=6, seed=0, gate=(0.3, 0.55), glow=None, rough=0.9):
    d1, d2 = voronoi(cells, seed + 11); e1, e2 = voronoi(cells * 2 + 3, seed + 111)
    edge_big = d2 - d1 + noise(2.2, 0, 0.05, seed + 17) * 0.012
    edge_small = (e2 - e1) + noise(2.0, 0, 0.06, seed + 18) * 0.006
    big = 1 - smooth(edge_big, 0.0, 0.018 + 0.012 * n01(noise(2.0, 0, 0.05, seed + 19)))
    small = 1 - smooth(edge_small, 0.0, 0.01)
    gb = smooth(n01(noise(2.0, 0, 0.07, seed + 20)), *gate); gs = smooth(n01(noise(2.0, 0, 0.08, seed + 21)), 0.5, 0.7)
    crack = np.clip(big * (0.35 + 0.65 * gb) + small * 0.8 * gs, 0, 1)
    plate = smooth(edge_big, 0.01, 0.22) * (1 - 0.4 * small * gs)
    h = plate * 0.25 + 0.1 * n01(noise(2.2, 0.01, 0.2, seed + 13)) - crack * 0.35 + 0.035 * noise(0.6, 0.1, 0.5, seed + 14)
    tone = n01(noise(2.0, 0, 0.1, seed + 15)) * 0.6 + n01(noise(1.0, 0, 0.3, seed + 22)) * 0.4
    a = lerp(c_lo, c_hi, tone)
    a = lerp(a, c_crack, crack * 0.8) * (0.9 + 0.2 * n01(noise(0.7, 0.1, 0.5, seed + 16))[..., None])
    if glow is not None:  # ember light deep in the cracks
        a = a + glow * (smooth(crack, 0.55, 1.0) * n01(noise(2.0, 0, 0.1, seed + 30)))[..., None]
    return a, h, rough - 0.1 * plate, 1.3, 0.7

def strata(c_lo, c_hi, c_band, bands=9, seed=0, rough=0.88, vertical=False):
    yy = (np.arange(N)[:, None] / N); warp = noise(2.5, 0, 0.05, seed + 21) * 0.02
    band = np.sin((yy + warp) * 2 * np.pi * bands) * 0.5 + 0.5
    ridge = 1 - np.abs(noise(2.0, 0, 0.12, seed + 22) * 0.5); chip = noise(1.2, 0.02, 0.4, seed + 23)
    h = band * 0.25 + norm01(ridge) * 0.5 + 0.12 * n01(chip)
    bt = n01(noise(2.0, 0, 0.05, seed + 24) * 0.5 + (band - 0.5) * 2)
    a = lerp(lerp(c_lo, c_hi, bt), c_band, smooth(band, 0.75, 1.0) * 0.5) * (0.85 + 0.3 * n01(noise(0.9, 0.05, 0.5, seed + 25))[..., None])
    return a, h, rough - 0.1 * norm01(h), 2.4, 0.9

def turf(c_dark, c_light, c_tip, seed=0, rough=0.84, tipamt=0.25):
    blades = noise(0.3, 0.12, 0.5, seed + 31); clump = n01(noise(2.0, 0, 0.1, seed + 32))
    h = 0.4 * n01(blades) + 0.4 * clump
    a = lerp(lerp(c_dark, c_light, clump), c_tip, smooth(n01(blades), 0.7, 1) * tipamt) * (0.85 + 0.3 * n01(noise(0.5, 0.15, 0.5, seed + 33))[..., None])
    return a, h, rough - 0.1 * clump, 0.8, 0.5

def crumb(c_dark, c_light, seed=0, rough=0.9):
    cr = noise(1.5, 0.02, 0.4, seed + 41); lo = n01(noise(2.2, 0, 0.1, seed + 42))
    h = 0.5 * n01(cr) + 0.3 * lo
    a = lerp(c_dark, c_light, lo) * (0.8 + 0.4 * n01(noise(0.6, 0.1, 0.5, seed + 43))[..., None])
    return a, h, rough - 0.15 * lo, 1.5, 0.5

def C(r, g, b): return col(r, g, b)

ZONES = {
    # flooded concrete city: silt, asphalt slabs, rebar concrete, reedy moss, black silt
    'drowned-city': lambda: {
        'dust': sandy(C(96, 88, 74), C(138, 128, 108), C(70, 64, 54), 9, 100, 0.04, 0.95),
        'clay': cracked(C(78, 78, 76), C(120, 118, 112), C(26, 26, 26), 4, 120, (0.45, 0.7)),
        'rock': strata(C(86, 84, 80), C(150, 146, 138), C(120, 70, 44), 14, 130),
        'grass': turf(C(24, 66, 50), C(66, 112, 70), C(120, 150, 80), 140),
        'soil': crumb(C(30, 28, 24), C(70, 62, 50), 150, 0.8)},
    # fused glass flats: white salt sand, salt-pan polygons, green-black glass strata, steppe grass, glassy dark sand
    'glass-flats': lambda: {
        'dust': sandy(C(188, 182, 170), C(232, 228, 216), C(150, 146, 134), 22, 200, 0.02, 0.8),
        'clay': cracked(C(205, 200, 188), C(240, 236, 226), C(120, 114, 100), 5, 220, (0.15, 0.4)),
        'rock': strata(C(38, 58, 54), C(92, 128, 116), C(150, 190, 170), 18, 230, 0.35),
        'grass': turf(C(92, 100, 66), C(150, 150, 96), C(190, 176, 120), 240, 0.88, 0.4),
        'soil': crumb(C(34, 38, 40), C(76, 84, 86), 250, 0.45)},
    # the rot: grey spore crust, pale fungal mat cracks, shelf-fungus bark, deep moss, black humus
    'the-rot': lambda: {
        'dust': sandy(C(86, 82, 70), C(130, 124, 106), C(56, 52, 44), 6, 300, 0.05, 0.96),
        'clay': cracked(C(168, 150, 120), C(206, 190, 158), C(60, 40, 40), 7, 320, (0.2, 0.45)),
        'rock': strata(C(44, 34, 30), C(98, 78, 62), C(168, 110, 70), 7, 330, 0.9),
        'grass': turf(C(20, 58, 28), C(52, 106, 44), C(150, 170, 60), 340, 0.8, 0.15),
        'soil': crumb(C(22, 18, 14), C(58, 44, 32), 350, 0.75)},
    # frost spine: snow, cracked ice plates, slate scree, alpine tundra, frozen gravel
    'frost-spine': lambda: {
        'dust': sandy(C(214, 224, 236), C(246, 250, 255), C(170, 186, 208), 11, 400, 0.04, 0.55),
        'clay': cracked(C(160, 190, 214), C(214, 232, 246), C(72, 100, 130), 6, 420, (0.25, 0.5), None, 0.3),
        'rock': strata(C(54, 58, 66), C(112, 118, 128), C(190, 200, 214), 12, 430),
        'grass': turf(C(78, 82, 52), C(126, 130, 78), C(176, 164, 110), 440, 0.86, 0.35),
        'soil': crumb(C(62, 62, 66), C(128, 130, 138), 450, 0.6)},
    # underdeep: cave silt, dried flowstone cracks, layered limestone, glowing moss, guano mud
    'underdeep': lambda: {
        'dust': sandy(C(74, 72, 70), C(112, 108, 102), C(44, 42, 42), 5, 500, 0.03, 0.94),
        'clay': cracked(C(130, 118, 100), C(176, 164, 140), C(40, 34, 32), 8, 520, (0.2, 0.5)),
        'rock': strata(C(70, 66, 62), C(146, 138, 124), C(200, 190, 168), 16, 530, 0.7),
        'grass': turf(C(16, 90, 82), C(40, 178, 150), C(150, 240, 200), 540, 0.7, 0.4),
        'soil': crumb(C(24, 20, 20), C(62, 52, 46), 550, 0.55)},
    # the scar: ash, scorched cracked crust with ember glow, black basalt, pioneer green on ash, charcoal
    'the-scar': lambda: {
        'dust': sandy(C(70, 68, 68), C(118, 116, 114), C(36, 35, 36), 16, 600, 0.04, 0.97),
        'clay': cracked(C(32, 28, 28), C(70, 62, 58), C(10, 8, 8), 5, 620, (0.1, 0.35), C(0.55, 0.14, 0.02), 0.85),
        'rock': strata(C(24, 24, 28), C(62, 62, 70), C(110, 60, 40), 10, 630, 0.5),
        'grass': turf(C(48, 70, 36), C(100, 126, 60), C(170, 170, 110), 640, 0.9, 0.2),
        'soil': crumb(C(14, 12, 12), C(42, 36, 34), 650, 0.85)},
}

for zone, fn in ZONES.items():
    if only and zone not in only: continue
    out = os.path.join(root, zone); os.makedirs(out, exist_ok=True)
    for layer, (a, h, rough, strength, aok) in fn().items():
        save(layer, a, h, rough, strength, aok)
    print('zone done', zone, flush=True)
