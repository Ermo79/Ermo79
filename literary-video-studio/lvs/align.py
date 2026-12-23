"""Timing the author's words against audio.

The manuscript is always the authority. An aligner only answers "when was this word
spoken?", and reports where the audio seems to disagree with the page.

* PocketSphinx (BSD): small, offline, bundled. Forced alignment to the known text.
* Whisper via faster-whisper (MIT, optional): recognises speech, which is then matched
  to the manuscript. Finds omitted, repeated and misread words.
"""
from __future__ import annotations

import difflib
import functools
import re
import threading

import numpy as np

from . import audio
from .manuscript import sentence_spans
from .model import WordTime

SR16 = 16000
WORD = re.compile(r"\S+")
_ONES = ("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen "
         "fifteen sixteen seventeen eighteen nineteen").split()
_TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split()


def number_words(n: int, year=False) -> str:
    if n < 20:
        return _ONES[n]
    if n < 100:
        return _TENS[n // 10] + (" " + _ONES[n % 10] if n % 10 else "")
    if n < 1000:
        return _ONES[n // 100] + " hundred" + (" " + number_words(n % 100) if n % 100 else "")
    if year and (1100 <= n < 2000 or 2010 <= n < 2100):
        rest = n % 100
        return number_words(n // 100) + " " + ("hundred" if not rest else ("oh " if rest < 10 else "") + number_words(rest))
    if n < 1_000_000:
        return number_words(n // 1000) + " thousand" + (" " + number_words(n % 1000) if n % 1000 else "")
    return " ".join(_ONES[int(c)] for c in str(n))


ABBR = {"mr": "mister", "mrs": "missus", "ms": "miz", "dr": "doctor", "st": "saint", "vs": "versus"}


def spoken_tokens(word: str) -> list[str]:
    w = word.lower().replace("’", "'").replace("‘", "'").replace("&", " and ").replace("%", " percent ")
    out = []
    for t in re.findall(r"\d[\d,]*|[^\W\d_]+(?:'[^\W\d_]+)*", w):
        if t[0].isdigit():
            out += number_words(int(t.replace(",", "")), "," not in t).split()
        else:
            out.append(ABBR.get(t, t) if re.search(rf"\b{re.escape(t)}\.", w) else t)
    return out


def display_words(text: str) -> list[tuple[int, int]]:
    return [m.span() for m in WORD.finditer(text) if re.search(r"\w", m.group())]


# ---- PocketSphinx -----------------------------------------------------------
@functools.cache
def _decoder():
    from pocketsphinx import Decoder
    # No pruning: with known text the graph is tiny, and default pruning loses the path
    # on expressive or synthetic voices.
    return Decoder(samprate=SR16, loglevel="FATAL", beam=0.0, pbeam=0.0, wbeam=0.0,
                   maxhmmpf=-1, maxwpf=-1, bestpath=False, fwdflat=False, lw=1.0)


_decoder_lock = threading.Lock()


_LETTERS = [("tion", "SH AH N"), ("sch", "SH"), ("tch", "CH"), ("igh", "AY"), ("ch", "CH"), ("sh", "SH"), ("th", "TH"),
            ("ph", "F"), ("ck", "K"), ("ng", "NG"), ("qu", "K W"), ("wh", "W"), ("ee", "IY"), ("ea", "IY"), ("oo", "UW"),
            ("ou", "AW"), ("ow", "OW"), ("ai", "EY"), ("ay", "EY"), ("oi", "OY"), ("oy", "OY"), ("au", "AO"), ("er", "ER"),
            ("ar", "AA R"), ("or", "AO R"), ("a", "AE"), ("b", "B"), ("c", "K"), ("d", "D"), ("e", "EH"), ("f", "F"),
            ("g", "G"), ("h", "HH"), ("i", "IH"), ("j", "JH"), ("k", "K"), ("l", "L"), ("m", "M"), ("n", "N"), ("o", "AA"),
            ("p", "P"), ("q", "K"), ("r", "R"), ("s", "S"), ("t", "T"), ("u", "AH"), ("v", "V"), ("w", "W"),
            ("x", "K S"), ("y", "IY"), ("z", "Z")]


def _guess_phones(word: str) -> str:
    """Rough letter-to-sound for names and coinages; enough to place them in time."""
    w, out = re.sub(r"(.)\1+", r"\1", re.sub(r"[^a-z]", "", word)), []
    if len(w) > 3 and w.endswith("e"):
        w = w[:-1]
    while w:
        for k, v in _LETTERS:
            if w.startswith(k):
                out.append(v)
                w = w[len(k):]
                break
    return " ".join(out)


def align_known_text(x16: np.ndarray, text: str) -> tuple[list[WordTime], list[str]]:
    """Force-align one passage. Falls back to proportional timing, and says so."""
    with _decoder_lock:
        return _align_known_text(x16, text)


def _align_known_text(x16, text):
    spans = display_words(text)
    if not spans:
        return [], []
    dur = len(x16) / SR16
    tokens, owner = [], []
    dec = _decoder()
    for i, (a, b) in enumerate(spans):
        for t in spoken_tokens(text[a:b]):
            if dec.lookup_word(t) is None:
                phones = _guess_phones(t)
                if not phones:
                    continue
                dec.add_word(t, phones, True)
            tokens.append(t)
            owner.append(i)
    try:
        pcm = (np.clip(x16, -1, 1) * 32767).astype(np.int16).tobytes()
        dec.set_align_text(" ".join(tokens))
        dec.start_utt()
        dec.process_raw(pcm, full_utt=True)
        dec.end_utt()
        segs = [s for s in dec.seg() if not s.word.startswith(("<", "[", "("))]
        if len(segs) != len(tokens):
            raise RuntimeError("incomplete")
        times = [(s.start_frame / 100, (s.end_frame + 1) / 100) for s in segs]
    except Exception:
        return proportional(text, 0, dur), ["Alignment failed; timing is estimated from word length."]
    words: list[WordTime] = []
    for (t0, t1), i in zip(times, owner):
        if words and words[-1].start == spans[i][0]:
            words[-1].t1 = t1
        else:
            words.append(WordTime(spans[i][0], spans[i][1], t0, t1))
    issues = []
    for w in words:
        n = max(2, len(re.sub(r"\W", "", text[w.start:w.end])))
        d = w.t1 - w.t0
        if n > 3 and d < .018 * n or d > .5 + .16 * n:
            w.conf = .3
    odd = [text[w.start:w.end] for w in words if w.conf < .5]
    if odd:
        issues.append("Unusual timing, listen to: " + ", ".join(odd[:6]))
    return words, issues


def proportional(text: str, t0: float, t1: float) -> list[WordTime]:
    spans = display_words(text)
    weights = np.array([len(text[a:b]) + 2 for a, b in spans], float)
    edges = t0 + (t1 - t0) * np.concatenate([[0], np.cumsum(weights) / weights.sum()])
    return [WordTime(a, b, float(edges[i]), float(edges[i + 1]), conf=.2) for i, (a, b) in enumerate(spans)]


# ---- long, previously recorded narration -------------------------------------
def _sentence_windows(x16, texts: list[tuple[int, int, str]]) -> list[tuple[float, float]]:
    """Dynamic programming: put each sentence boundary in the pause that best fits
    an even reading pace, before fine alignment inside each window."""
    dur = len(x16) / SR16
    sil = [(a, b) for a, b in audio.silences(x16, SR16, .12)]
    start = sil[0][1] if sil and sil[0][0] < .05 else 0.0
    stop = sil[-1][0] if sil and sil[-1][1] > dur - .05 else dur
    cuts = [(start, start)] + [(a, b) for a, b in sil if a > start and b < stop] + [(stop, stop)]
    n, m = len(texts), len(cuts)
    size = np.array([len(t) + 6 for *_, t in texts], float)
    speech = stop - start
    expect = size / size.sum() * speech
    if m < n + 1:
        e = start + np.concatenate([[0], np.cumsum(expect)])
        return [(e[i], e[i + 1]) for i in range(n)]
    A, B = np.array([c[0] for c in cuts]), np.array([c[1] for c in cuts])
    ideal = start + np.concatenate([[0], np.cumsum(expect)])
    cost, back = np.full((n + 1, m), np.inf), np.zeros((n + 1, m), int)
    cost[0, 0] = 0
    slack = max(20.0, speech * .06)
    for i in range(1, n + 1):
        lo, hi = np.searchsorted(A, [ideal[i] - slack, ideal[i] + slack])
        for j in range(max(i, lo), min(m - (n - i), hi + 1)):
            k0 = max(i - 1, np.searchsorted(A, A[j] - expect[i - 1] * 3 - 3))
            ks = np.arange(k0, j)
            if not len(ks):
                continue
            c = cost[i - 1, ks] + np.log(np.maximum(A[j] - B[ks], .05) / expect[i - 1]) ** 2 * np.sqrt(size[i - 1])
            b = int(np.argmin(c))
            cost[i, j], back[i, j] = c[b] - 1.5 * min(B[j] - A[j], 1.0), ks[b]
    if not np.isfinite(cost[n, m - 1]):
        return [(ideal[i], ideal[i + 1]) for i in range(n)]
    path = [m - 1]
    for i in range(n, 0, -1):
        path.append(back[i, path[-1]])
    path.reverse()
    return [(B[path[i]] if i else start, A[path[i + 1]]) for i in range(n)]


def chapter_sentences(chapter) -> list[tuple[int, int, str]]:
    return [(pi, a, p.text[a:b]) for pi, p in enumerate(chapter.paragraphs)
            if p.kind != "break" and (pi or chapter.read_title)
            for a, b in sentence_spans(p.text) if display_words(p.text[a:b])]


def align_recording(path, chapter, progress=lambda f, m="": None) -> tuple[list[WordTime], list[str]]:
    x = audio.load(path, SR16)
    sents = chapter_sentences(chapter)
    windows = _sentence_windows(x, sents)
    out, issues = [], []
    rates = [(b - a) / (len(t) + 6) for (a, b), (*_, t) in zip(windows, sents)]
    typical = float(np.median(rates))
    for n, ((a, b), (pi, off, text)) in enumerate(zip(windows, sents)):
        progress(n / len(sents), "Aligning sentences")
        a0 = max(0, a - .08)
        words, problems = align_known_text(x[int(a0 * SR16):int((b + .08) * SR16)], text)
        for w in words:
            w.para, w.start, w.end, w.t0, w.t1 = pi, w.start + off, w.end + off, w.t0 + a0, w.t1 + a0
        ratio = rates[n] / typical
        if len(text) > 25 and not .5 < ratio < 1.9:
            problems.append("Read much " + ("slower" if ratio > 1 else "faster") +
                            " than the rest: possible " + ("repeat or addition" if ratio > 1 else "omission"))
            for w in words:
                w.conf = min(w.conf, .4)
        issues += [f"{int(a) // 60}:{int(a) % 60:02d} “{text[:40].strip()}…”: {p}" for p in problems]
        out += words
    return out, issues


# ---- Whisper: independent check of what was actually said ---------------------
def whisper_available() -> bool:
    import importlib.util
    return importlib.util.find_spec("faster_whisper") is not None


@functools.cache
def _whisper(size: str):
    from faster_whisper import WhisperModel
    return WhisperModel(size, device="auto", compute_type="int8")


def transcribe(path, size="base.en") -> list[tuple[str, float, float]]:
    segments, _ = _whisper(size).transcribe(audio.load(path, SR16), language="en", word_timestamps=True, condition_on_previous_text=False)
    return [(w.word, w.start, w.end) for s in segments
            if not is_ghost(s.text, s.end - s.start, s.avg_logprob, s.no_speech_prob) for w in s.words]


def is_ghost(text: str, seconds: float, avg_logprob: float, no_speech: float) -> bool:
    """Whisper invents phrases such as "Yes." or "See you in the next one" in the silence
    after a passage: unsure of itself, or impossibly quick."""
    return (avg_logprob < -.7 and no_speech > .25) or len(text.strip()) > 35 * max(seconds, .01)


def compare(text: str, heard: list[tuple[str, float, float]]) -> list[str]:
    """Differences between page and performance, in plain language."""
    page = [(t, text[a:b]) for a, b in display_words(text) for t in spoken_tokens(text[a:b])]
    said = [t for w, *_ in heard for t in spoken_tokens(w)]
    a, issues = [t for t, _ in page], []
    for op, i0, i1, j0, j1 in difflib.SequenceMatcher(None, a, said, autojunk=False).get_opcodes():
        want, got = " ".join(a[i0:i1]), " ".join(said[j0:j1])
        if op == "equal" or want.replace(" ", "").replace("'", "") == got.replace(" ", "").replace("'", ""):
            continue
        if op == "delete":
            issues.append(f"Possibly omitted: “{want}”")
        elif op == "insert":
            prev = a[max(0, i0 - (j1 - j0)):i0]
            issues.append(f"Possibly {'repeated' if said[j0:j1] == prev else 'added'}: “{got}”")
        elif difflib.SequenceMatcher(None, want, got).ratio() < .75:
            issues.append(f"Page says “{want}”, sounds like “{got}”")
    return issues
