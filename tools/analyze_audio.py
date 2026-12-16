"""Measure rendered WAVs (we cannot listen): peak, RMS, clipping, DC, spectral centroid / rolloff, loop-seam jump, plus a spectrogram sheet.
  python tools/analyze_audio.py <wavdir> <out.png> id1 id2 ...   (ids = WAV basenames; prints a table and writes the sheet next to out.png)"""
import sys, wave, os, json
import numpy as np
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt

def load(p):
    w = wave.open(p); n = w.getnframes(); sr = w.getframerate(); ch = w.getnchannels()
    x = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float64) / 32768.0
    return (x.reshape(-1, ch).mean(axis=1) if ch > 1 else x), sr

def metrics(x, sr):
    pk = np.max(np.abs(x)); rms = np.sqrt(np.mean(x ** 2))
    N = 1 << int(np.ceil(np.log2(len(x))))
    S = np.abs(np.fft.rfft(x * np.hanning(len(x)), N)) ** 2; f = np.fft.rfftfreq(N, 1 / sr)
    cent = float((f * S).sum() / S.sum()); cum = np.cumsum(S) / S.sum()
    roll95 = float(f[np.searchsorted(cum, 0.95)]); roll50 = float(f[np.searchsorted(cum, 0.5)])
    hi = float(S[f > 5000].sum() / S.sum())
    # A-weighted spectrum (what the ear actually weights): centroid and share of energy per band
    f2 = np.maximum(f, 1.0) ** 2; ra = (12194 ** 2 * f2 ** 2) / ((f2 + 20.6 ** 2) * np.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2)); SA = S * ra ** 2
    bands = [(20, 200), (200, 800), (800, 2500), (2500, 6000), (6000, 22000)]
    bandpct = [round(100 * float(SA[(f >= a) & (f < b)].sum() / SA.sum()), 1) for a, b in bands]
    # frame-based loud-part centroid (frames within 12 dB of the loudest)
    fr = 2048; hop = 1024; e = []; cs = []
    for i in range(0, max(1, len(x) - fr), hop):
        seg = x[i:i + fr] * np.hanning(len(x[i:i + fr])); P = np.abs(np.fft.rfft(seg)) ** 2; ff = np.fft.rfftfreq(len(seg), 1 / sr)
        e.append(P.sum()); cs.append((ff * P).sum() / max(P.sum(), 1e-12))
    e = np.array(e); cs = np.array(cs); m = e > e.max() * 10 ** (-12 / 10)
    return dict(dur=len(x) / sr, peak_dbfs=20 * np.log10(max(pk, 1e-9)), rms_dbfs=20 * np.log10(max(rms, 1e-9)), clipped=int((np.abs(x) >= 0.999).sum()),
                dc=float(x.mean()), centroid_hz=cent, loud_centroid_hz=float(cs[m].mean()), roll50_hz=roll50, roll95_hz=roll95, energy_above_5k_pct=100 * hi, a_weighted_centroid_hz=float((f * SA).sum() / SA.sum()), a_weighted_band_pct={'20-200': bandpct[0], '200-800': bandpct[1], '800-2.5k': bandpct[2], '2.5k-6k': bandpct[3], '6k+': bandpct[4]})

if __name__ == "__main__":
    d, out, ids = sys.argv[1], sys.argv[2], sys.argv[3:]
    rows = {}; fig, axs = plt.subplots(len(ids), 2, figsize=(11, 2.1 * len(ids)), gridspec_kw={"width_ratios": [1, 2.2]})
    axs = np.atleast_2d(axs)
    for r, i in enumerate(ids):
        x, sr = load(os.path.join(d, i + ".wav")); rows[i] = metrics(x, sr)
        if i == "dig":
            n = int(0.02 * sr); rows[i]["loop_seam_jump"] = float(abs(x[0] - x[-1])); rows[i]["seam_rms_last20ms"] = float(np.sqrt(np.mean(x[-n:] ** 2))); rows[i]["seam_rms_first20ms"] = float(np.sqrt(np.mean(x[:n] ** 2)))
        t = np.arange(len(x)) / sr
        axs[r, 0].plot(t, x, lw=0.4, color="#7a4a1c"); axs[r, 0].set_ylim(-1, 1); axs[r, 0].set_title(i, fontsize=9, loc="left"); axs[r, 0].set_xlim(0, t[-1])
        axs[r, 1].specgram(x, NFFT=1024, Fs=sr, noverlap=896, cmap="magma", vmin=-110, vmax=-20); axs[r, 1].set_ylim(0, 8000); axs[r, 1].set_ylabel("Hz")
    axs[-1, 0].set_xlabel("s"); axs[-1, 1].set_xlabel("s"); plt.tight_layout(); plt.savefig(out, dpi=110)
    print(json.dumps(rows, indent=1, default=float))
