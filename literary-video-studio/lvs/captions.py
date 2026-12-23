"""Reusable synchronisation exports. The text always comes from the manuscript."""
from __future__ import annotations

import json
from pathlib import Path

from .manuscript import sentence_spans
from .model import Chapter
from .production import Narration
from .store import atomic_write


def units(ch: Chapter, nar: Narration, level: str) -> list[dict]:
    """level: sentence | paragraph"""
    out = []
    for pi, p in enumerate(ch.paragraphs):
        words = [w for w in nar.words if w.para == pi]
        for a, b in sentence_spans(p.text) if level == "sentence" else [(0, len(p.text))]:
            ws = [w for w in words if a <= w.start < b]
            if ws:
                out.append({"paragraph": pi, "start_char": a, "end_char": b, "text": p.text[a:b].strip(),
                            "start": round(ws[0].t0, 3), "end": round(ws[-1].t1, 3)})
    return out


def _cues(ch: Chapter, nar: Narration, max_chars=84) -> list[tuple[float, float, str]]:
    cues = []
    for pi, p in enumerate(ch.paragraphs):
        words = [w for w in nar.words if w.para == pi]
        for a, b in sentence_spans(p.text):
            run = []
            for w in [w for w in words if a <= w.start < b]:
                if run and w.end - run[0].start > max_chars:
                    cues.append((run[0].t0, run[-1].t1, p.text[run[0].start:run[-1].end]))
                    run = []
                run.append(w)
            if run:
                cues.append((run[0].t0, run[-1].t1, p.text[run[0].start:max(b, run[-1].end)].strip()))
    return cues


def _wrap(t: str, width=42) -> str:
    if len(t) <= width:
        return t
    spaces = [i for i, c in enumerate(t) if c == " "]
    if not spaces:
        return t
    cut = min(spaces, key=lambda i: abs(i - len(t) / 2))
    return t[:cut] + "\n" + t[cut + 1:]


def _stamp(t: float, sep: str) -> str:
    ms = max(0, round(t * 1000))
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d}{sep}{ms % 1000:03d}"


def export(ch: Chapter, nar: Narration, base: Path, offset: float = 0.0) -> list[Path]:
    """Write base.json, base.srt and base.vtt. ``offset`` accounts for the title card."""
    cues = [(a + offset, b + offset, _wrap(t)) for a, b, t in _cues(ch, nar)]
    srt = "\n".join(f"{i}\n{_stamp(a, ',')} --> {_stamp(b, ',')}\n{t}\n" for i, (a, b, t) in enumerate(cues, 1))
    esc = lambda t: t.replace("&", "&amp;").replace("<", "&lt;")
    vtt = "WEBVTT\n\n" + "\n".join(f"{_stamp(a, '.')} --> {_stamp(b, '.')}\n{esc(t)}\n" for a, b, t in cues)
    data = {"chapter": ch.title, "offset": offset, "duration": round(nar.duration, 3),
            "words": [{"paragraph": w.para, "start_char": w.start, "end_char": w.end,
                       "text": ch.paragraphs[w.para].text[w.start:w.end], "start": round(w.t0 + offset, 3),
                       "end": round(w.t1 + offset, 3), "confidence": w.conf, "edited": w.edited} for w in nar.words]}
    for level in ("sentence", "paragraph"):
        data[level + "s"] = [{**u, "start": round(u["start"] + offset, 3), "end": round(u["end"] + offset, 3)}
                             for u in units(ch, nar, level)]
    base = Path(base)
    out = []
    for ext, body in ((".json", json.dumps(data, ensure_ascii=False, indent=1)), (".srt", srt), (".vtt", vtt)):
        path = base.with_name(base.name + ext)
        atomic_write(path, body)
        out.append(path)
    return out
