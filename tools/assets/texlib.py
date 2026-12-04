"""Deterministic, tileable texture building blocks (numpy only).

Every generator takes an explicit seed and wraps at the borders, so baked maps tile without seams.
Arrays are float32 in 0..1 unless noted; colours are sRGB 0..1 triples.
"""
import numpy as np


def rng(seed):
    return np.random.default_rng(seed)


def _freqs(h, w):
    fy = np.fft.fftfreq(h)[:, None]
    fx = np.fft.fftfreq(w)[None, :]
    return fx, fy


def norm01(a):
    a = a - a.min()
    m = a.max()
    return (a / m if m > 0 else a).astype(np.float32)


def spectral(size, seed, beta=2.0, fmin=1.0, fmax=None, stretch=(1.0, 1.0)):
    """Tileable fractal noise with power spectrum ~ 1/f^beta between fmin and fmax (cycles per tile).
    stretch=(sx, sy): features become sy/sx times longer along y than along x (e.g. (1, 12) gives vertical grain)."""
    h, w = (size, size) if np.isscalar(size) else size
    fx, fy = _freqs(h, w)
    f = np.sqrt((fx * w * stretch[0]) ** 2 + (fy * h * stretch[1]) ** 2) / np.sqrt(stretch[0] * stretch[1])
    amp = np.where(f >= fmin, 1.0 / np.maximum(f, 1e-6) ** (beta / 2), 0.0)
    if fmax:
        amp *= np.clip((fmax * 1.25 - f) / (fmax * 0.25), 0, 1)
    noise = rng(seed).standard_normal((h, w))
    out = np.real(np.fft.ifft2(np.fft.fft2(noise) * amp))
    return norm01(out)


def gauss_blur(a, sigma):
    """Wrap-around Gaussian blur via FFT (keeps tiling)."""
    h, w = a.shape[:2]
    fx, fy = _freqs(h, w)
    k = np.exp(-2 * (np.pi * sigma) ** 2 * (fx ** 2 + fy ** 2))
    if a.ndim == 2:
        return np.real(np.fft.ifft2(np.fft.fft2(a) * k)).astype(np.float32)
    return np.stack([gauss_blur(a[..., c], sigma) for c in range(a.shape[2])], -1)


def voronoi(size, n, seed, jitter=1.0, aspect=(1.0, 1.0)):
    """Tileable Voronoi on a jittered grid of about n cells. Returns (F1, F2, cell_id), distances in pixels."""
    h, w = (size, size) if np.isscalar(size) else size
    g = max(1, int(round(np.sqrt(n))))
    gx, gy = max(1, int(round(g * aspect[0]))), max(1, int(round(g * aspect[1])))
    r = rng(seed)
    cx = (np.arange(gx)[None, :] + 0.5 + (r.random((gy, gx)) - 0.5) * jitter) * (w / gx)
    cy = (np.arange(gy)[:, None] + 0.5 + (r.random((gy, gx)) - 0.5) * jitter) * (h / gy)
    pts = np.stack([cx.ravel(), cy.ravel()], 1).astype(np.float32)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    f1 = np.full((h, w), 1e9, np.float32)
    f2 = np.full((h, w), 1e9, np.float32)
    cid = np.zeros((h, w), np.int32)
    for i, (px, py) in enumerate(pts):
        dx = np.abs(xx - px)
        dx = np.minimum(dx, w - dx)
        dy = np.abs(yy - py)
        dy = np.minimum(dy, h - dy)
        d = np.sqrt(dx * dx + dy * dy)
        closer = d < f1
        f2 = np.where(closer, f1, np.minimum(f2, d))
        cid = np.where(closer, i, cid)
        f1 = np.where(closer, d, f1)
    return f1, f2, cid


def cell_values(cid, seed):
    vals = rng(seed).random(cid.max() + 1).astype(np.float32)
    return vals[cid]


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def ramp(t, stops):
    """Colour ramp: stops = [(pos, (r, g, b)), ...] with sRGB 0..1 colours. t: HxW array."""
    pos = np.array([p for p, _ in stops], np.float32)
    cols = np.array([c for _, c in stops], np.float32)
    out = np.empty(t.shape + (3,), np.float32)
    for c in range(3):
        out[..., c] = np.interp(t, pos, cols[:, c])
    return out


def hexrgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def normal_from_height(hm, strength=2.0):
    """Tangent-space normal map (OpenGL convention, +Y up) from a wrapping height map."""
    dx = (np.roll(hm, -1, 1) - np.roll(hm, 1, 1)) * 0.5
    dy = (np.roll(hm, -1, 0) - np.roll(hm, 1, 0)) * 0.5
    nx, ny, nz = -dx * strength, dy * strength, np.ones_like(hm)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    return np.stack([nx / l, ny / l, nz / l], -1) * 0.5 + 0.5


def srgb_to_lin(c):
    c = np.asarray(c, np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(c):
    c = np.clip(np.asarray(c, np.float32), 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def grade(rgb, gain=(1, 1, 1), contrast=1.0, pivot=None, chroma=1.0, tone=0.0):
    """Colour correction in linear light: scale by gain, stretch contrast around the mean (or pivot),
    then scale the red-green / yellow-blue deviation from the mean colour (chroma: scalar or (a, b)) and
    tie yellow-blue to luminance (tone > 0: brighter is warmer), keeping each pixel's luminance."""
    lin = srgb_to_lin(rgb) * np.array(gain, np.float32)
    if contrast != 1.0:
        m = lin.reshape(-1, 3).mean(0) if pivot is None else np.array(pivot, np.float32)
        lin = m + (lin - m) * contrast
    ca, cb = (chroma, chroma) if np.isscalar(chroma) else chroma
    if (ca, cb) != (1.0, 1.0) or tone:
        # opponent axes: Y luminance, A red-green, B yellow-blue
        opp = lin @ _OPP.T
        m = opp.reshape(-1, 3).mean(0)
        opp[..., 1] = m[1] + (opp[..., 1] - m[1]) * ca
        opp[..., 2] = m[2] + (opp[..., 2] - m[2]) * cb + tone * (opp[..., 0] - m[0])
        lin = opp @ _OPP_INV.T
    # soft knee above 0.85 so near-white albedos keep their detail instead of clipping flat
    k = 0.85
    lin = np.where(lin > k, k + (1 - k) * np.tanh((lin - k) / (1 - k)), lin)
    return lin_to_srgb(np.maximum(lin, 0))


_OPP = np.array([[0.2126, 0.7152, 0.0722], [1.0, -1.0, 0.0], [0.5, 0.5, -1.0]], np.float32)
_OPP_INV = np.linalg.inv(_OPP).astype(np.float32)
