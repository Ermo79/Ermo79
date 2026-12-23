"""Audio primitives. Everything internal is 48 kHz mono float32."""
from __future__ import annotations

import functools
import os
import shutil
import subprocess
from pathlib import Path

import numpy as np
import soundfile as sf

SR = 48000


@functools.cache
def ffmpeg_exe() -> str:
    if custom := os.environ.get("LVS_FFMPEG"):
        return custom
    if found := shutil.which("ffmpeg"):
        return found
    import imageio_ffmpeg            # bundled binary, so nobody installs FFmpeg by hand
    return imageio_ffmpeg.get_ffmpeg_exe()


def run_ffmpeg(args: list[str], stdin: bytes | None = None) -> bytes:
    from .engines import _no_window
    p = subprocess.run([ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y", *map(str, args)],
                       input=stdin, stdin=None if stdin is not None else subprocess.DEVNULL,
                       capture_output=True, **_no_window())
    if p.returncode:
        raise RuntimeError("FFmpeg: " + p.stderr.decode(errors="replace")[-800:])
    return p.stdout


def load(path: Path, sr: int = SR, filters: str = "") -> np.ndarray:
    if not filters and str(path).lower().endswith(".wav"):      # our own files: skip a process
        x, rate = sf.read(path, dtype="float32", always_2d=True)
        if rate == sr:
            return x.mean(1)
    args = ["-i", path] + (["-af", filters] if filters else [])
    raw = run_ffmpeg([*args, "-ac", "1", "-ar", sr, "-f", "f32le", "-"])
    return np.frombuffer(raw, np.float32).copy()


def voice_filters(depth: float = 0, rate: float = 1) -> str:
    """Deepen a voice (pitch and resonance together, like a larger speaker) and/or change
    its pace, without changing the performance."""
    k = 2 ** (-depth / 12)
    shift = [f"aresample={SR}", f"asetrate={round(SR * k)}", f"aresample={SR}"] if abs(depth) > .01 else []
    tempo = rate / k if shift else rate
    return ",".join(shift + ([f"atempo={tempo:.4f}"] if abs(tempo - 1) > .005 else []))


def save_wav(path: Path, x: np.ndarray, sr: int = SR) -> None:
    tmp = Path(path).with_suffix(".part.wav")
    sf.write(tmp, x, sr, subtype="PCM_24")
    os.replace(tmp, path)


def save_mp3(src_wav: Path, dst: Path, kbps: int = 192, tags: dict | None = None) -> None:
    meta = [a for k, v in (tags or {}).items() if v for a in ("-metadata", f"{k}={v}")]
    tmp = Path(dst).with_suffix(".part.mp3")
    run_ffmpeg(["-i", src_wav, "-c:a", "libmp3lame", "-b:a", f"{kbps}k", "-id3v2_version", "3", *meta, tmp])
    os.replace(tmp, dst)


def _k_weight(x: np.ndarray, sr: int) -> np.ndarray:
    """BS.1770 K-weighting, applied in the frequency domain."""
    n = 1 << int(np.ceil(np.log2(len(x) + sr // 5)))
    return np.fft.irfft(np.fft.rfft(x, n) * _k_response(n, sr), n)[:len(x)]


@functools.lru_cache(maxsize=12)
def _k_response(n: int, sr: int) -> np.ndarray:
    z = np.exp(-2j * np.pi * np.fft.rfftfreq(n))

    def biquad(b, a):
        return (b[0] + b[1] * z + b[2] * z * z) / (1 + a[1] * z + a[2] * z * z)
    f0, g, q = 1681.974450955533, 3.999843853973347, .7071752369554196
    k, vh = np.tan(np.pi * f0 / sr), 10 ** (g / 20)
    vb = vh ** .4996667741545416
    a0 = 1 + k / q + k * k
    shelf = biquad([(vh + vb * k / q + k * k) / a0, 2 * (k * k - vh) / a0, (vh - vb * k / q + k * k) / a0],
                   [1, 2 * (k * k - 1) / a0, (1 - k / q + k * k) / a0])
    f0, q = 38.13547087602444, .5003270373238773
    k = np.tan(np.pi * f0 / sr)
    a0 = 1 + k / q + k * k
    high = biquad([1, -2, 1], [1, 2 * (k * k - 1) / a0, (1 - k / q + k * k) / a0])
    return shelf * high


def loudness(x: np.ndarray, sr: int = SR) -> float:
    """Integrated loudness (LUFS) with absolute and relative gating."""
    if len(x) == 0 or not np.any(x):
        return -70.0
    # Sections sized so each fits a 2**22 FFT: bounded memory, and fast.
    powers, step, block = [], sr // 10, int(sr * .4)
    section = (1 << 22) - sr // 5
    for s in range(0, len(x), section):
        y = np.concatenate([[0], np.cumsum(_k_weight(x[s:s + section].astype(np.float64), sr) ** 2)])
        if len(y) <= block:
            powers.append(np.array([y[-1] / max(1, len(y) - 1)]))
        else:
            i = np.arange(0, len(y) - block, step)
            powers.append((y[i + block] - y[i]) / block)
    p = np.concatenate(powers)
    lk = -.691 + 10 * np.log10(np.maximum(p, 1e-12))
    p, lk = p[lk > -70], lk[lk > -70]
    if not len(p):
        return -70.0
    gate = -.691 + 10 * np.log10(p.mean()) - 10
    return float(-.691 + 10 * np.log10(p[lk > gate].mean()))


def limit(x: np.ndarray, ceiling_db: float, sr: int = SR) -> np.ndarray:
    """Transparent look-ahead limiter; returns input untouched if peaks already fit."""
    ceil = 10 ** (ceiling_db / 20)
    hop = sr // 1000
    n = int(np.ceil(len(x) / hop))
    peaks = np.abs(np.pad(x, (0, n * hop - len(x)))).reshape(n, hop).max(1)
    need = np.minimum(1, ceil / np.maximum(peaks, 1e-9))
    if need.min() >= 1:
        return x
    r = 6                      # ms of look-ahead either side, then smoothing within it
    pad = np.pad(need, 2 * r, mode="edge")
    low = np.lib.stride_tricks.sliding_window_view(pad, 2 * r + 1).min(1)
    smooth = np.convolve(low, np.ones(2 * r + 1) / (2 * r + 1), "valid")
    gain = np.interp(np.arange(len(x)), (np.arange(n) + .5) * hop, smooth)
    return np.clip(x * gain, -ceil, ceil).astype(np.float32)


def envelope_db(x: np.ndarray, sr: int = SR, hop: float = .01) -> np.ndarray:
    h = int(sr * hop)
    n = len(x) // h
    return 20 * np.log10(np.sqrt((x[:n * h].reshape(n, h) ** 2).mean(1)) + 1e-7) if n else np.array([-140.])


def speech_bounds(x: np.ndarray, sr: int = SR, pad: float = .06) -> tuple[int, int]:
    """Where sound starts and ends, so pauses are controlled by the director alone."""
    env = envelope_db(x, sr)
    on = np.flatnonzero(env > max(env.max() - 45, -65))
    if not len(on):
        return 0, len(x)
    return max(0, int((on[0] * .01 - pad) * sr)), min(len(x), int((on[-1] * .01 + .01 + pad) * sr))


def silences(x: np.ndarray, sr: int = SR, min_len: float = .2) -> list[tuple[float, float]]:
    env = envelope_db(x, sr)
    quiet = env < max(env.max() - 38, -60)
    edges = np.flatnonzero(np.diff(np.concatenate([[0], quiet.astype(int), [0]])))
    return [(a * .01, b * .01) for a, b in edges.reshape(-1, 2) if (b - a) * .01 >= min_len]


def fade_edges(x: np.ndarray, sr: int = SR, ms: float = 8) -> np.ndarray:
    n = min(int(sr * ms / 1000), len(x) // 2)
    if n:
        ramp = np.sin(np.linspace(0, np.pi / 2, n)) ** 2
        x = x.copy()
        x[:n] *= ramp
        x[-n:] *= ramp[::-1]
    return x


def peaks(x: np.ndarray, per_second: int = 100, sr: int = SR) -> np.ndarray:
    h = sr // per_second
    n = len(x) // h
    return np.abs(x[:n * h].reshape(n, h)).max(1) if n else np.zeros(1)
