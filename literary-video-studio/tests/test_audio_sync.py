import json

import numpy as np
import pytest

from lvs import align, audio, captions, production
from lvs.model import Direction


def test_loudness_reference():
    t = np.arange(audio.SR * 5) / audio.SR            # BS.1770: 0 dBFS 997 Hz mono = -3.01 LUFS
    assert audio.loudness(np.sin(2 * np.pi * 997 * t).astype(np.float32)) == pytest.approx(-3.01, abs=.1)


def test_limiter():
    x = np.random.default_rng(1).normal(0, .3, audio.SR).astype(np.float32)
    assert np.abs(audio.limit(x, -1.5)).max() <= 10 ** (-1.5 / 20) + 1e-6


def test_numbers_and_titles():
    assert align.spoken_tokens("1,250") == "one thousand two hundred fifty".split()
    assert align.spoken_tokens("1999") == "nineteen ninety nine".split()
    assert align.spoken_tokens("Mr.") == ["mister"] and align.spoken_tokens("white-glove") == ["white", "glove"]


def test_every_word_is_timed_in_order(performed):
    ch = performed.project.chapters[0]
    nar = production.timeline(performed, ch)
    assert len(nar.words) == sum(len(align.display_words(p.text)) for p in ch.paragraphs)
    assert all(a.t0 <= b.t0 and a.t0 < a.t1 for a, b in zip(nar.words, nar.words[1:]))
    assert all(s.take.aligner == "pocketsphinx" and not any("failed" in i for i in s.take.issues) for s in ch.segments)


def test_master(performed):
    nar = production.assemble(performed, performed.project.chapters[0])
    x = audio.load(nar.path)
    assert abs(audio.loudness(x) + 16) < 1 and np.abs(x).max() <= 10 ** (-1.5 / 20) + 1e-3


def test_pauses_move_later_words_without_regenerating(performed):
    ch = performed.project.chapters[0]
    s, key = ch.segments[1], production.segment_key(performed, ch, ch.segments[1])
    before = production.timeline(performed, ch).words[-1].t0
    s.direction.pause_after = production.auto_pause(performed, ch, s, ch.segments[2]) + 2
    assert production.timeline(performed, ch).words[-1].t0 == pytest.approx(before + 2)
    assert production.segment_key(performed, ch, s) == key
    s.direction = Direction(["Amused"])
    assert production.status(performed, ch, s) == "changed"
    s.direction = Direction()


def test_imported_recording_matches_known_timing(performed, tmp_path):
    ch = performed.project.chapters[0]
    nar = production.assemble(performed, ch)
    audio.save_mp3(nar.path, tmp_path / "old.mp3")
    im = production.import_narration(performed, ch, tmp_path / "old.mp3")
    truth = {(w.para, w.start): w.t0 for w in nar.words}
    err = [abs(w.t0 - truth[w.para, w.start]) for w in im.words]
    assert len(err) == len(truth) and np.median(err) < .08


def test_compare_reports_differences():
    heard = [(w, 0, 0) for w in "the cat cat sat on a rug".split()]
    out = " ".join(align.compare("The cat sat quietly on a mat.", heard))
    assert "omitted: “quietly”" in out and "repeated: “cat”" in out and "“mat”" in out
    assert align.compare("It's 12 o’clock.", [("It's", 0, 0), ("twelve", 0, 0), ("o'clock", 0, 0)]) == []


def test_captions(performed, tmp_path):
    ch = performed.project.chapters[0]
    nar = production.timeline(performed, ch)
    j, srt, vtt = captions.export(ch, nar, tmp_path / "Chapter 1. Steam", offset=5)
    data = json.loads(j.read_text(encoding="utf-8"))
    assert data["words"][0]["text"] == "Chapter" and data["words"][0]["start"] >= 5
    assert "“You're late,” said the teapot." in srt.read_text(encoding="utf-8").replace("\n", " ")
    assert vtt.read_text().startswith("WEBVTT") and srt.name == "Chapter 1. Steam.srt"


def test_whisper_inventions_are_ignored():
    assert align.is_ghost(" Yes.", .14, -.94, .37)
    assert align.is_ghost(" I'll see you in the next one.", .3, -.3, 0)
    assert not align.is_ghost(" and the dining table was set for twelve.", 2.7, -.22, 0)
    assert not align.is_ghost(" Nine.", .4, -.9, .02)          # a real stray sound is still reported


def test_voice_depth_lowers_pitch_but_keeps_length(tmp_path):
    t = np.arange(audio.SR * 2) / audio.SR
    audio.save_wav(tmp_path / "a.wav", (.3 * np.sin(2 * np.pi * 200 * t)).astype(np.float32))
    y = audio.load(tmp_path / "a.wav", filters=audio.voice_filters(2))
    peak = np.argmax(np.abs(np.fft.rfft(y[:audio.SR]))) * 1.0
    assert peak == pytest.approx(200 * 2 ** (-2 / 12), abs=3) and len(y) == pytest.approx(audio.SR * 2, rel=.02)
