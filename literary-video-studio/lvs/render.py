"""Video rendering through FFmpeg, and joining finished chapters."""
from __future__ import annotations

import os
import subprocess
import tempfile
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from . import audio
from .composer import Composer
from .engines import _no_window


class Cancelled(Exception):
    pass


def _frames(comp: Composer, f0: int, f1: int):
    """Draw a few frames ahead on other cores, yielding them in order."""
    workers = max(1, min(4, (os.cpu_count() or 2) // 2))
    with ThreadPoolExecutor(workers) as pool:
        ahead: deque = deque()
        try:
            for n in range(f0, f1):
                ahead.append((n, pool.submit(comp.frame, n / comp.fps)))
                if len(ahead) > workers * 2:
                    k, fut = ahead.popleft()
                    yield k, fut.result()
            while ahead:
                k, fut = ahead.popleft()
                yield k, fut.result()
        finally:
            for _, fut in ahead:
                fut.cancel()


def render(comp: Composer, narration: Path, dst: Path, progress=lambda f, m="": None,
           cancelled=lambda: False, start: float = 0, end: float | None = None, tags: dict | None = None) -> Path:
    """Render to a temporary file and move it into place only when complete, so an
    interruption can never leave a broken file under the final name."""
    r, dst = comp.r, Path(dst)
    f0 = round(start * comp.fps)
    f1 = comp.frames if end is None else min(comp.frames, round(end * comp.fps))
    tmp = dst.with_name(dst.stem + ".part.mp4")
    log = tempfile.TemporaryFile()
    delay = round(comp.narration_at * 1000)
    meta = [a for k, v in (tags or {}).items() if v for a in ("-metadata", f"{k}={v}")]
    cmd = [audio.ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y",
           "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{comp.w}x{comp.h}", "-r", str(comp.fps), "-i", "-",
           "-i", str(narration),
           "-filter_complex",
           # explicit BT.709, otherwise the artwork's colours shift in players
           f"[0:v]scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v];"
           f"[1:a]aresample=48000,adelay={delay}:all=1,apad,atrim={f0 / comp.fps:.4f}:{f1 / comp.fps:.4f},asetpts=PTS-STARTPTS,"
           # The same sound in two channels measures 3 dB louder; compensate to hit the target.
           f"pan=stereo|c0=0.7071*c0|c1=0.7071*c0[a]",
           "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", r.preset, "-crf", str(r.crf), "-profile:v", "high",
           "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
           "-c:a", "aac", "-b:a", f"{r.audio_kbps}k", "-ar", "48000", "-movflags", "+faststart", *meta,
           "-frames:v", str(f1 - f0), "-t", f"{(f1 - f0) / comp.fps:.4f}", str(tmp)]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=log, **_no_window())
    try:
        for n, frame in _frames(comp, f0, f1):
            if cancelled():
                raise Cancelled
            p.stdin.write(frame.data)
            if n % 15 == 0:
                progress((n - f0) / (f1 - f0), f"Rendering {n / comp.fps:.0f} of {f1 / comp.fps:.0f} s")
        p.stdin.close()
        if p.wait():
            raise OSError
    except OSError:
        p.wait()
        log.seek(0)
        tmp.unlink(missing_ok=True)
        raise RuntimeError("FFmpeg: " + log.read().decode(errors="replace")[-800:]) from None
    except BaseException:
        p.kill()
        p.wait()
        tmp.unlink(missing_ok=True)
        raise
    finally:
        log.close()
    os.replace(tmp, dst)
    progress(1, "Video ready")
    return dst


def join(videos: list[Path], dst: Path) -> Path:
    """Join chapters rendered with identical settings, without re-encoding."""
    with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False, encoding="utf-8") as f:
        for v in videos:
            f.write("file '" + Path(v).resolve().as_posix().replace("'", "'\\''") + "'\n")
    tmp = Path(dst).with_suffix(".part.mp4")
    try:
        audio.run_ffmpeg(["-f", "concat", "-safe", "0", "-i", f.name, "-c", "copy", "-movflags", "+faststart", tmp])
        os.replace(tmp, dst)
    finally:
        os.unlink(f.name)
    return Path(dst)
