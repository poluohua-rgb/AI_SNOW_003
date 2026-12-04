#!/usr/bin/env python3
"""Frame scores for the recreation against the reference.

File NNNN (1-based) is t = (N-1)/30 s in both directories.
Gap-analysis frame fN is file N+1.

    python3 tools/fidelity/score.py [--ref out/ref] [--ours out/frames] [--out fidelity/runs/NAME.json]
                                    [--stride 1] [--max-frames 1110]

Reference JPEGs in /tmp/ref/frames are accepted when out/ref PNGs are absent.
Writes a JSON report. Prints a short tier summary.
"""
import argparse, json, os, sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SHOTS = json.loads((ROOT / 'fidelity' / 'shots.json').read_text())

def load_gray(path, size=(180, 225)):
    im = Image.open(path).convert('RGB')
    small = im.resize(size, Image.BILINEAR)
    arr = np.asarray(small).astype(np.float32)
    y = 0.2126 * arr[:, :, 0] + 0.7152 * arr[:, :, 1] + 0.0722 * arr[:, :, 2]
    return y, arr

def frame_path(directory, n, exts):
    for ext in exts:
        p = directory / f'{n:04d}.{ext}'
        if p.exists():
            return p
    return None

def ssim_global(a, b):
    C1 = (0.01 * 255) ** 2
    C2 = (0.03 * 255) ** 2
    mu_a, mu_b = a.mean(), b.mean()
    va, vb = a.var(), b.var()
    cov = ((a - mu_a) * (b - mu_b)).mean()
    return float((2 * mu_a * mu_b + C1) * (2 * cov + C2) / ((mu_a ** 2 + mu_b ** 2 + C1) * (va + vb + C2)))

def delta_e(a, b):
    # Cheap RGB Euclidean mean, scaled roughly toward Lab (not true CIEDE2000).
    return float(np.mean(np.sqrt(((a - b) ** 2).sum(axis=2))))

def mad(a, b):
    return float(np.mean(np.abs(a - b)))

def runs_above(mask):
    out = []
    start = None
    for i, v in enumerate(mask):
        if v and start is None:
            start = i
        elif not v and start is not None:
            out.append((start, i - 1))
            start = None
    if start is not None:
        out.append((start, len(mask) - 1))
    return out

def motion_windows(mad_list, f0, f1, thresh):
    """mad_list[i] is the change arriving at gap frame i (file i+1 vs file i)."""
    region = np.array([mad_list[i] if 0 <= i < len(mad_list) else 0 for i in range(f0, f1 + 1)])
    if len(region) == 0:
        return []
    med = float(np.median(region))
    cut = max(thresh, med * 2.2)
    mask = region > cut
    # drop one-frame blips
    windows = [(f0 + a, f0 + b) for a, b in runs_above(mask) if b - a >= 2]
    return windows

def window_err(ref_moves, got):
    """Match each reference move to the detected window with the closest start. Error in frames."""
    errs = []
    used = set()
    for m in ref_moves:
        best, bi = 999, None
        for i, (a, b) in enumerate(got):
            if i in used:
                continue
            e = abs(a - m['f0']) + 0.5 * abs(b - m['f1'])
            if e < best:
                best, bi = e, i
        if bi is None:
            errs.append({'move': m, 'err_start': None, 'missing': True})
        else:
            used.add(bi)
            a, b = got[bi]
            errs.append({'move': m, 'got': [a, b], 'err_start': a - m['f0'], 'err_end': b - m['f1']})
    return errs

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--ref', default='')
    ap.add_argument('--ours', default='out/frames')
    ap.add_argument('--out', default='')
    ap.add_argument('--stride', type=int, default=1)
    ap.add_argument('--max-frames', type=int, default=1110)
    ap.add_argument('--motion-thresh', type=float, default=6.0)
    args = ap.parse_args()

    ref_dir = Path(args.ref) if args.ref else None
    if ref_dir is None or not ref_dir.exists():
        for cand in (ROOT / 'out' / 'ref', Path('/tmp/ref/frames')):
            if cand.exists():
                ref_dir = cand
                break
    ours_dir = Path(args.ours)
    if not ours_dir.is_absolute():
        ours_dir = ROOT / ours_dir
    if ref_dir is None:
        sys.exit('no reference frames; run tools/fidelity/ref.sh')

    ref_exts = ('png', 'jpg')
    nmax = args.max_frames
    ssim_s, de_s, mad_pair = [], [], []
    ref_mad = [0.0]  # change arriving at frame i
    our_mad = [0.0]
    prev_r = prev_o = None
    counted = 0
    for n in range(1, nmax + 1):
        if (n - 1) % args.stride:
            # still need motion on every frame for timing; stride only thins SSIM
            pass
        rp = frame_path(ref_dir, n, ref_exts)
        op = frame_path(ours_dir, n, ('png', 'jpg'))
        if rp is None or op is None:
            break
        rg, rc = load_gray(rp)
        og, oc = load_gray(op)
        if prev_r is not None:
            ref_mad.append(mad(prev_r, rg))
            our_mad.append(mad(prev_o, og))
        else:
            pass
        if (n - 1) % args.stride == 0:
            ssim_s.append(ssim_global(rg, og))
            de_s.append(delta_e(rc, oc))
            mad_pair.append(mad(rg, og))
            counted += 1
        prev_r, prev_o = rg, og
        if n % 200 == 0:
            print(f'  frame file {n}', file=sys.stderr)

    ref_mad = np.array(ref_mad)
    our_mad = np.array(our_mad)
    # Hard cuts: a frame whose incoming change is far above its neighbours.
    def cuts(series, k=4.0, floor=18.0):
        out = []
        med = float(np.median(series))
        for i in range(2, len(series) - 2):
            local = np.median(series[max(0, i - 8):i + 9])
            if series[i] > floor and series[i] > k * max(local, 1.0) and series[i] > series[i - 1] * 1.8:
                out.append(int(i))
        return out

    ref_cuts = cuts(ref_mad)
    our_cuts = cuts(our_mad)
    # Declared reference hard cut, checked rather than trusted.
    declared = SHOTS['hardCuts']
    cut_check = [{'frame': c, 'ref_mad': round(float(ref_mad[c]), 2) if c < len(ref_mad) else None,
                  'our_mad': round(float(our_mad[c]), 2) if c < len(our_mad) else None} for c in declared]

    per_shot = []
    start_errs = []
    for sh in SHOTS['shots']:
        f0, f1 = sh['f0'], min(sh['f1'], len(ref_mad) - 1)
        # SSIM over files f+1
        idx = [i for i in range(f0, f1 + 1) if (i % args.stride) == 0]
        # ssim_s is stored only for stride frames, in order. Recompute index.
        rw = motion_windows(ref_mad, f0, f1, args.motion_thresh)
        ow = motion_windows(our_mad, f0, f1, args.motion_thresh)
        errs = window_err(sh.get('moves', []), ow)
        for e in errs:
            if e.get('err_start') is not None:
                start_errs.append(e['err_start'])
        # rhythm: correlation of motion curves, best lag -8..8
        a = ref_mad[f0:f1 + 1]
        b = our_mad[f0:f1 + 1]
        best_lag, best_c = 0, -2
        if len(a) > 8 and a.std() > 0.5 and b.std() > 0.5:
            for lag in range(-10, 11):
                if lag < 0:
                    aa, bb = a[-lag:], b[:len(b) + lag]
                elif lag > 0:
                    aa, bb = a[:len(a) - lag], b[lag:]
                else:
                    aa, bb = a, b
                if len(aa) < 8:
                    continue
                c = float(np.corrcoef(aa, bb)[0, 1])
                if c > best_c:
                    best_c, best_lag = c, lag
        hold_leak = []
        for h in sh.get('holds', []):
            sl = our_mad[h['f0']:h['f1'] + 1]
            if len(sl):
                hold_leak.append({'f0': h['f0'], 'f1': h['f1'], 'mean_mad': round(float(sl.mean()), 2),
                                  'max_mad': round(float(sl.max()), 2)})
        per_shot.append({
            'id': sh['id'], 'f0': f0, 'f1': f1,
            'ref_windows': rw, 'our_windows': ow, 'move_err': errs,
            'rhythm_lag': best_lag, 'rhythm_r': None if best_c < -1 else round(best_c, 3),
            'hold_motion': hold_leak,
        })

    # false hard cut inside S7: our motion spike near f372 that ref does not have
    s7 = next(s for s in per_shot if s['id'] == 'S7')
    summary = {
        'source': 'take of commit recorded by the caller',
        'frames': counted,
        'stride': args.stride,
        'ref_dir': str(ref_dir),
        'ours_dir': str(ours_dir),
        'guardrail': {
            'ssim_mean': round(float(np.mean(ssim_s)), 4),
            'ssim_min': round(float(np.min(ssim_s)), 4),
            'rgb_distance_mean': round(float(np.mean(de_s)), 2),
            'mad_mean': round(float(np.mean(mad_pair)), 2),
        },
        # file is the 1-based capture index; frame is the gap-analysis index (file - 1).
        'frames': [
            {'file': i * args.stride + 1, 'frame': i * args.stride, 'ssim': round(float(v), 4)}
            for i, v in enumerate(ssim_s)
        ],
        'tier1': {
            'ref_cuts_detected': ref_cuts,
            'our_cuts_detected': our_cuts,
            'declared_hard_cuts': cut_check,
            'cam_move_start_err_frames': {
                'median': None if not start_errs else round(float(np.median(start_errs)), 2),
                'mean_abs': None if not start_errs else round(float(np.mean(np.abs(start_errs))), 2),
                'max_abs': None if not start_errs else int(np.max(np.abs(start_errs))),
            },
            'rhythm_lag_median': round(float(np.median([s['rhythm_lag'] for s in per_shot])), 2),
        },
        'shots': per_shot,
        'ref_mad_top': sorted(
            [{'f': i, 'mad': round(float(v), 2)} for i, v in enumerate(ref_mad) if v > 12],
            key=lambda r: -r['mad'])[:25],
        'our_mad_top': sorted(
            [{'f': i, 'mad': round(float(v), 2)} for i, v in enumerate(our_mad) if v > 12],
            key=lambda r: -r['mad'])[:25],
        'layout': layout_report(),
    }
    text = json.dumps(summary, indent=2)
    if args.out:
        out = Path(args.out)
        if not out.is_absolute():
            out = ROOT / out
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(text)
        print(out)
    worst = sorted(summary['frames'], key=lambda r: r['ssim'])[:8]
    print('ssim', summary['guardrail']['ssim_mean'], 'rgb', summary['guardrail']['rgb_distance_mean'],
          'min', summary['guardrail']['ssim_min'], 'at', worst[0]['file'] if worst else None)
    print('worst frames', ' '.join(f"{r['file']}:{r['ssim']}" for r in worst))
    print('ref cuts', ref_cuts, 'our cuts', our_cuts)
    print('move start err mean|.|', summary['tier1']['cam_move_start_err_frames'])
    print('rhythm lag median', summary['tier1']['rhythm_lag_median'])
    for s in per_shot:
        bits = ', '.join(
            f"{e['move']['f0']}:{'miss' if e.get('missing') else e['err_start']}"
            for e in s['move_err'])
        print(f"  {s['id']} lag {s['rhythm_lag']:+d} r {s['rhythm_r']}  start {bits}  our {s['our_windows']}")
    lay = summary.get('layout') or {}
    for r in lay.get('checks', []):
        e = r['err']
        print(f"  layout {r['shot']} {r['id']} f{r['file']} "
              f"dCx {e.get('cx', '-')} dCy {e.get('cy', '-')} dH {e.get('h', '-')} dW {e.get('w', '-')}")

def layout_report():
    """On-screen position and size from the same camera the director uses."""
    import subprocess
    proc = subprocess.run(['node', 'tools/fidelity/project.mjs'], cwd=ROOT, capture_output=True, text=True)
    if proc.returncode != 0:
        print(proc.stderr, file=sys.stderr)
        return None
    return json.loads(proc.stdout)


if __name__ == '__main__':
    main()
