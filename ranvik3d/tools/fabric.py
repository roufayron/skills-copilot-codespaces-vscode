# Bakes tiling material textures for clothing: albedo (greyscale, tinted in the shader) + normal map.
# Output: public/assets/char/cloth/<name>_a.webp, <name>_n.webp  (512x512, seamless)
import numpy as np, os
from PIL import Image
N = 512
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'char', 'cloth')
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)
yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)

def tnoise(freq, seed=0):
    # seamless value noise via random fourier-ish sum of tiling sines
    r = np.random.default_rng(seed); out = np.zeros((N, N), np.float32)
    for _ in range(24):
        kx, ky = r.integers(-freq, freq + 1, 2)
        if kx == 0 and ky == 0: continue
        out += np.sin(2 * np.pi * (kx * xx + ky * yy) / N + r.uniform(0, 6.28)) / np.hypot(kx, ky)
    return (out - out.min()) / (out.max() - out.min())

def fbm(base, seed):
    return sum(tnoise(base * 2 ** i, seed + i) * 0.5 ** i for i in range(5)) / 1.94

def blur(a, r=1):
    o = a.copy()
    for _ in range(r):
        o = (np.roll(o, 1, 0) + np.roll(o, -1, 0) + np.roll(o, 1, 1) + np.roll(o, -1, 1) + 4 * o) / 8
    return o

def normal(h, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    n = np.stack([-dx, dy, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return ((n * 0.5 + 0.5) * 255).astype(np.uint8)

def save(name, albedo, height, strength):
    # R = albedo, G = height (0..1), B = albedo
    a = np.clip(albedo, 0, 1); h = (height - height.min()) / (np.ptp(height) or 1)
    img = (np.stack([a, h, a], -1) * 255).astype(np.uint8)
    Image.fromarray(img, 'RGB').save(f'{OUT}/{name}.webp', quality=90)
    print(name, os.path.getsize(f'{OUT}/{name}.webp') // 1024)

def weave(threads, twill=False, fuzz=0.0, seed=0):
    # over/under threads; each thread slightly irregular in width and brightness
    t = N / threads
    u = xx / t; v = yy / t
    iu, iv = np.floor(u), np.floor(v); fu, fv = u - iu, v - iv
    r = np.random.default_rng(seed)
    jitter_u = r.uniform(-0.12, 0.12, threads + 1)[iu.astype(int) % threads]
    jitter_v = r.uniform(-0.12, 0.12, threads + 1)[iv.astype(int) % threads]
    br_u = r.uniform(0.82, 1.0, threads + 1)[iu.astype(int) % threads]
    br_v = r.uniform(0.82, 1.0, threads + 1)[iv.astype(int) % threads]
    warp_on_top = ((iu + iv) % 2 == 0) if not twill else (((iu + iv) % 4) < 2)
    # thread profiles (round)
    pu = np.sqrt(np.clip(1 - ((fu - 0.5 - jitter_u * 0.3) * 2.2) ** 2, 0, 1))
    pv = np.sqrt(np.clip(1 - ((fv - 0.5 - jitter_v * 0.3) * 2.2) ** 2, 0, 1))
    # along-thread arching
    au = np.sin(np.pi * fv) ; av = np.sin(np.pi * fu)
    h_warp = pu * (0.6 + 0.4 * au); h_weft = pv * (0.6 + 0.4 * av)
    h = np.where(warp_on_top, h_warp + 0.15, h_weft + 0.15)
    col = np.where(warp_on_top, br_u, br_v) * (0.55 + 0.45 * np.where(warp_on_top, pu, pv))
    slub = fbm(3, seed + 9)
    col *= 0.85 + 0.3 * slub
    if fuzz:
        f = tnoise(90, seed + 3)
        h = h * (1 - fuzz) + f * fuzz
        col = col * (1 - fuzz * 0.6) + (0.7 + 0.3 * f) * fuzz * 0.6
    return col, h

# linen: plain weave, fine
c, h = weave(64, seed=1); save('linen', c * 0.95, h, 2.5)
# wool: twill, fuzzy
c, h = weave(48, twill=True, fuzz=0.35, seed=2); save('wool', c * 0.92, blur(h, 1), 2.2)
# velvet: almost smooth pile with soft mottling
v = fbm(4, 5); save('velvet', 0.75 + 0.25 * v, blur(tnoise(120, 6), 2), 1.2)
# padded (gambeson): diamond quilting over linen
c, h = weave(80, seed=4)
q = 6; du = (xx + yy) / N * q; dv = (xx - yy) / N * q
seam = np.minimum(np.abs(du - np.round(du)), np.abs(dv - np.round(dv)))
puff = np.clip(seam * 4, 0, 1) ** 0.5
h2 = puff * 3 + h * 0.3; c2 = c * (0.7 + 0.3 * puff)
save('padded', c2, blur(h2, 1), 4.0)
# leather: pebbled grain + creases + wear
g = tnoise(140, 11); g2 = tnoise(70, 12); cr = fbm(6, 13)
crease = np.clip(1 - np.abs(cr - 0.5) * 18, 0, 1)
hl = g * 0.6 + g2 * 0.3 - crease * 0.25
cl = 0.72 + 0.1 * g2 + 0.15 * fbm(2, 14) - crease * 0.05
save('leather', cl, blur(hl, 1), 3.0)
# mail: 4-in-1 rings, rows offset; height of torus cross-sections
rows, R = 16, None
t = N / rows
u = xx / t; v = yy / (t * 0.75)
iv = np.floor(v); u2 = u + 0.5 * (iv % 2)
cu, cv = u2 - np.floor(u2) - 0.5, v - iv - 0.5
r = np.sqrt(cu ** 2 + (cv * 0.85) ** 2)
ring = np.clip(1 - np.abs(r - 0.33) / 0.11, 0, 1)
# neighbouring row rings overlap
v2 = v + 0.5; iv2 = np.floor(v2); u3 = u + 0.5 * ((iv2 + 1) % 2)
cu2, cv2 = u3 - np.floor(u3) - 0.5, v2 - iv2 - 0.5
r2 = np.sqrt(cu2 ** 2 + (cv2 * 0.85) ** 2)
ring2 = np.clip(1 - np.abs(r2 - 0.33) / 0.11, 0, 1)
hm = np.maximum(np.sqrt(ring), np.sqrt(ring2) * 0.85)
cm = 0.15 + 0.85 * hm * (0.8 + 0.2 * tnoise(40, 21))
save('mail', cm, hm, 5.0)
# plate: hammered, brushed metal with scratches
ham = blur(tnoise(60, 31), 2); brush = blur(np.repeat(tnoise(256, 32)[:, :1], N, 1).T, 0)
scr = (tnoise(200, 33) > 0.93).astype(np.float32)
hp = ham * 0.8 + brush * 0.1 - scr * 0.1
cp = 0.78 + 0.12 * ham + 0.06 * brush - 0.25 * scr - 0.15 * fbm(3, 34)
save('plate', cp, hp, 2.0)
# fur: long directional strands (vertical)
f = np.zeros((N, N), np.float32)
r = np.random.default_rng(41)
for _ in range(2600):
    x0, y0, L, w = r.uniform(0, N), r.uniform(0, N), r.uniform(20, 70), r.uniform(0.6, 1.6)
    ys = (np.arange(int(L)) + y0).astype(int) % N
    xs = (x0 + np.sin(np.arange(int(L)) / 9 + x0) * 2).astype(int) % N
    f[ys, xs] = np.maximum(f[ys, xs], r.uniform(0.5, 1.0) * np.linspace(1, 0.3, len(ys)))
f = blur(f, 1)
save('fur', 0.35 + 0.65 * f, blur(f, 1) * 2 + tnoise(30, 42) * 0.5, 3.0)
