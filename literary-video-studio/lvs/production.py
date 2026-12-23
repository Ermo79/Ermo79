"""Generating takes and assembling chapters."""
from __future__ import annotations

import re
import time
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from . import align, audio
from .directions import compile_request
from .engines import EnginePool
from .model import (Chapter, ImportedNarration, Segment, Take, WordTime, new_id, performance_hash)
from .store import Store


def segment_key(store: Store, ch: Chapter, s: Segment) -> str:
    return performance_hash(ch.seg_text(s).strip(), s.direction, store.project.voice(s.speaker))


def status(store: Store, ch: Chapter, s: Segment) -> str:
    """locked | ready | changed (audio predates an edit) | empty"""
    if s.locked:
        return "locked"
    if not s.take:
        return "empty"
    return "ready" if s.take.key == segment_key(store, ch, s) else "changed"


def generate_take(store: Store, pool: EnginePool, ch: Chapter, s: Segment, variation: int = 0) -> Take:
    """Produce one performance. Does not touch the segment, so it is thread-safe."""
    raw, v = ch.seg_text(s), store.project.voice(s.speaker)
    text = raw.strip()
    engine = pool.get(v.engine)
    take_id = new_id()
    out = store.path(f"audio/takes/{take_id}.wav")
    tmp = store.path(f"cache/{take_id}.raw.wav")
    voice = v.voice or (engine.voices[0][0] if engine.voices else "")
    try:
        reply = pool.speak(v.engine, text=text, out=str(tmp.resolve()), voice=voice, description=v.description,
                           ref_audio=str(store.path(v.ref_audio).resolve()) if v.ref_audio else "",
                           ref_text=v.ref_text, seed=v.seed + variation * 101, **compile_request(s.direction))
        stretch = s.direction.rate if not reply.get("rate_applied") and abs(s.direction.rate - 1) > .01 else 0
        x = audio.load(tmp, filters=f"atempo={stretch:.3f}" if stretch else "")
    finally:
        tmp.unlink(missing_ok=True)
    if len(x) < audio.SR * .05 or np.abs(x).max() < 1e-4:
        raise RuntimeError("The engine returned silence for this passage.")
    a, b = audio.speech_bounds(x)
    x = audio.fade_edges(x[a:b])
    audio.save_wav(out, x)
    take = Take(take_id, f"audio/takes/{take_id}.wav", len(x) / audio.SR, v.engine, voice,
                segment_key(store, ch, s), time.strftime("%Y-%m-%d %H:%M"),
                ", ".join(s.direction.presets) or s.direction.note[:40] or "Undirected")
    align_take(store, take, raw)
    return take


def align_take(store: Store, take: Take, raw_text: str) -> None:
    path = store.path(take.file)
    take.words, take.issues = align.align_known_text(audio.load(path, align.SR16), raw_text)
    take.aligner = "pocketsphinx"
    x = audio.load(path)
    for a, b in audio.silences(x, min_len=1.2):
        take.issues.append(f"Silence of {b - a:.1f} s at {a:.1f} s")
    chars = len(re.sub(r"\s", "", raw_text))
    pace = chars / take.duration
    if chars > 25 and not 6 < pace < 28:
        take.issues.append("Much " + ("faster" if pace > 28 else "slower") +
                           " than normal speech: possible " + ("omission" if pace > 28 else "repetition or stray sound"))


def verify_take(store: Store, take: Take, raw_text: str, size="base.en") -> list[str]:
    """Second opinion from Whisper; adds to the take's issues."""
    found = align.compare(raw_text, align.transcribe(store.path(take.file), size))
    take.issues = [i for i in take.issues if not i.startswith(("Possibly", "Page says"))] + found
    return found


def import_narration(store: Store, ch: Chapter, src: Path, progress=lambda f, m="": None) -> ImportedNarration:
    rel = store.adopt(Path(src), "audio/imported")
    dur = len(audio.load(store.path(rel), 8000)) / 8000
    words, issues = align.align_recording(store.path(rel), ch, progress)
    return ImportedNarration(rel, dur, words, "pocketsphinx", issues)


# ---- assembly ----------------------------------------------------------------
@dataclass
class Clip:
    seg_id: str
    t0: float
    t1: float


@dataclass
class Narration:
    """An assembled chapter; times are relative to the start of the narration."""
    duration: float
    words: list[WordTime]
    clips: list[Clip]
    missing: int = 0
    path: Path | None = None


def spoken_segments(ch: Chapter) -> list[Segment]:
    return [s for s in ch.segments if s.para or ch.read_title]


def auto_pause(store: Store, ch: Chapter, a: Segment, b: Segment | None) -> float:
    if a.direction.pause_after is not None:
        return a.direction.pause_after
    if b is None:
        return 0.0
    r = store.project.render
    if b.para == a.para:
        return r.sentence_gap if re.search(r"[.!?…:][”\"’')]*\s*$", ch.seg_text(a)) else .12
    if ch.paragraphs[a.para].kind == "heading":
        return max(1.1, r.para_gap)
    if any(p.kind == "break" for p in ch.paragraphs[a.para:b.para]):
        return r.para_gap * 2.4
    return r.para_gap


def timeline(store: Store, ch: Chapter) -> Narration:
    """Timing only: instant, so the interface can update while pauses are adjusted."""
    if ch.audio_source == "imported" and ch.imported:
        im = ch.imported
        return Narration(im.duration, sorted(im.words, key=lambda w: (w.para, w.start)), [Clip("", 0, im.duration)])
    t, words, clips, missing = 0.0, [], [], 0
    segs = spoken_segments(ch)
    for i, s in enumerate(segs):
        t += s.direction.pause_before
        take = s.take
        if take:
            words += [WordTime(w.start + s.start, w.end + s.start, w.t0 + t, w.t1 + t, s.para, w.conf, w.edited)
                      for w in take.words]
            clips.append(Clip(s.id, t, t + take.duration))
            t += take.duration
            t += auto_pause(store, ch, s, segs[i + 1] if i + 1 < len(segs) else None)
        else:
            missing += 1
    return Narration(t, words, clips, missing)


def assemble(store: Store, ch: Chapter, progress=lambda f, m="": None) -> Narration:
    """Build the chapter master: levelled, normalised, limited. 24-bit 48 kHz WAV."""
    r = store.project.render
    nar = timeline(store, ch)
    if not nar.clips:
        raise RuntimeError("This chapter has no narration yet.")
    if ch.audio_source == "imported" and ch.imported:
        x = audio.load(store.path(ch.imported.file))
        nar.duration = len(x) / audio.SR
    else:
        x = np.zeros(int(nar.duration * audio.SR) + audio.SR // 10, np.float32)
        by_id, level = {s.id: s for s in ch.segments}, {}
        clips = []
        for n, c in enumerate(nar.clips):
            progress(.8 * n / len(nar.clips), "Assembling narration")
            y = audio.load(store.path(by_id[c.seg_id].take.file))
            clips.append(y)
            level[c.seg_id] = audio.loudness(y)
        target = float(np.median([v for v in level.values() if v > -60] or [-20]))
        for c, y in zip(nar.clips, clips):
            s = by_id[c.seg_id]
            # Partial levelling: evens out engine inconsistency but keeps whispers quieter.
            quiet = -5 if "Whispered" in s.direction.presets else 0
            gain = float(np.clip((target + quiet - level[c.seg_id]) * r.leveling, -10, 10)) + s.direction.gain_db
            i = round(c.t0 * audio.SR)
            y = y[:len(x) - i] * 10 ** (gain / 20)
            x[i:i + len(y)] += y
    progress(.85, "Normalising loudness")
    for _ in range(2):                       # second pass corrects what limiting removed
        x = audio.limit(x * 10 ** ((r.lufs - audio.loudness(x)) / 20), r.peak_db)
    nar.path = store.path(f"audio/chapters/{ch.id}.wav")
    audio.save_wav(nar.path, x)
    progress(1, "Narration ready")
    return nar
