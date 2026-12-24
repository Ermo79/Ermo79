import json
import os
import subprocess
import time

import numpy as np
import pytest
from PySide6.QtGui import QColor, QImage

from lvs import audio, production, render
from lvs.composer import Composer, pchip
from lvs.model import to_dict
from lvs.store import Store


def test_round_trip_and_backups(store):
    s = store.project.chapters[0].segments[1]
    s.direction.presets, s.direction.pause_after = ["Deadpan"], 1.5
    store.save()
    assert to_dict(Store.open(store.folder).project) == to_dict(store.project)
    assert list((store.folder / "backups").iterdir())


def test_recovery(store):
    assert not Store.has_recovery(store.folder)
    store.project.title = "Changed"
    store.autosave()
    os.utime(store.folder / "autosave.json", (time.time() + 5,) * 2)
    assert Store.has_recovery(store.folder)
    assert Store.open(store.folder, recover=True).project.title == "Changed"
    store.save()
    assert not Store.has_recovery(store.folder)


def test_sources_are_copied_never_overwritten(store, tmp_path):
    f = tmp_path / "art.png"
    f.write_bytes(b"one")
    a = store.adopt(f, "artwork")
    f.write_bytes(b"two")
    b = store.adopt(f, "artwork")
    assert a != b and store.path(a).read_bytes() == b"one"


def test_scrolling_never_goes_backwards():
    x, y = np.array([0, 1, 2, 5, 6.]), np.array([0, 3, 3, 4, 9.])
    assert (np.diff(pchip(x, y, np.linspace(0, 6, 500))) >= -1e-9).all()


@pytest.fixture
def comp(app, performed, tmp_path):
    img = QImage(400, 300, QImage.Format.Format_RGB888)      # 4:3 on purpose
    img.fill(QColor("#804020"))
    img.save(str(tmp_path / "a.png"))
    r = performed.project.render
    r.title_card, r.end_card, r.fade, r.preset = 1, 1, .4, "ultrafast"
    ch = performed.project.chapters[0]
    return Composer(performed.project, ch, production.assemble(performed, ch), tmp_path / "a.png", 640, 360, 30)


def test_artwork_is_not_cropped_or_distorted(comp):
    art = (np.abs(comp.stage.astype(int) - [0x80, 0x40, 0x20]).max(2) < 3)
    cols = np.flatnonzero(art.any(0))
    assert cols[-1] - cols[0] + 1 == 480 and art[:, cols].any(1).all()


def test_only_the_reading_area_changes(comp):
    a, b = comp.frame(comp.narration_at + 2).astype(int), comp.frame(comp.narration_at + 5).astype(int)
    diff = np.abs(a - b).max(2)
    h, w = comp.base.shape[:2]
    inside = diff[comp.y:comp.y + h, comp.x:comp.x + w].copy()
    diff[comp.y:comp.y + h, comp.x:comp.x + w] = 0
    assert inside.max() > 60 and diff.max() == 0


def test_spoken_line_sits_on_the_reading_line(comp):
    sc = comp.scroll
    for i in range(3, len(sc.t0) - 3):
        t = (sc.t0[i] + sc.t1[i]) / 2
        ln = next(l for l in sc.lines if i in l.words)
        assert abs(ln.top + ln.height / 2 - sc.offset(t)) < 3 * ln.height


def test_render_and_join(comp, tmp_path):
    a = render.render(comp, comp.nar.path, tmp_path / "a.mp4", end=2.5)
    j = render.join([a, a], tmp_path / "j.mp4")
    info = subprocess.run([audio.ffmpeg_exe(), "-hide_banner", "-i", str(j)], capture_output=True, text=True).stderr
    assert "h264" in info and "aac" in info and "640x360" in info and "30 fps" in info and "00:00:05.0" in info
    assert not list(tmp_path.glob("*.part*"))


def test_audio_starts_where_the_picture_expects(comp, tmp_path):
    f = render.render(comp, comp.nar.path, tmp_path / "s.mp4", end=comp.narration_at + 2)
    x = audio.load(f)
    a, _ = audio.speech_bounds(x, pad=0)
    assert a / audio.SR == pytest.approx(comp.narration_at + audio.speech_bounds(audio.load(comp.nar.path), pad=0)[0] / audio.SR, abs=.05)


def test_cancel_leaves_nothing_behind(comp, tmp_path):
    with pytest.raises(render.Cancelled):
        render.render(comp, comp.nar.path, tmp_path / "x.mp4", cancelled=lambda: True)
    assert not list(tmp_path.glob("x*"))


def test_video_loudness_matches_the_setting(comp, tmp_path):
    f = render.render(comp, comp.nar.path, tmp_path / "l.mp4")
    log = subprocess.run([audio.ffmpeg_exe(), "-hide_banner", "-i", str(f), "-vn", "-af", "ebur128", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    assert float(log.rsplit("I:", 1)[1].split()[0]) == pytest.approx(comp.r.lufs, abs=1)


def test_letters_have_a_dark_outline(comp):
    masks, rim, _, _ = comp.scroll._tile(1)
    ring = (rim[0] > .9) & (masks[0] < .05)
    assert ring.sum() > .3 * (masks[0] > .5).sum() and (rim[0] >= masks[0] - .05).all()
    flat = np.full((comp.scroll.h, comp.scroll.w, 3), 160, np.float32)
    comp.scroll.tpl.shadow = 0
    comp.scroll._cache.clear()
    out = comp.scroll.draw(flat, 2)
    assert out.min() < 25 and out.max() > 220


def test_box_sits_behind_only_the_spoken_word(comp):
    sc = comp.scroll
    li = next(k for k, ln in enumerate(sc.lines) if len(ln.words) > 3)
    i, (xa, xb) = sc.lines[li].words[1], sc.lines[li].spans[1]
    t = float(sc.t0[i] + sc.t1[i]) / 2
    flat = np.full((sc.h, sc.w, 3), 90, np.float32)
    plain = sc.draw(flat, t)
    sc.tpl.highlight, sc.tpl.highlight_style, sc.tpl.box_color, sc.tpl.box_opacity = "word", "box", "#00FF00", 1
    changed = np.abs(sc.draw(flat, t) - plain).max(2) > 40
    cols = np.flatnonzero(changed.any(0))
    a, b = xa + sc.margin, xb + sc.margin
    slack = .2 * sc.lines[li].layout.font().pixelSize() + 2
    neighbour = max(0, sc.lines[li].spans[1][0] - sc.lines[li].spans[0][1])
    assert changed.any() and cols[0] >= a - slack - neighbour and cols[-1] <= b + slack + neighbour
    sc.tpl.highlight_style = "color"
    assert not np.allclose(sc.draw(flat, t), plain)


def test_text_scrolls_in_before_and_away_after_the_narration(comp):
    def ink(t):
        s = comp.scroll
        return np.abs(comp._stage_at(t)[comp.y:comp.y + s.h, comp.x:comp.x + s.w].astype(int) - comp.base).max(2) > 30
    assert not ink(comp.start).any()                                    # nothing there yet
    assert ink(comp.start + comp.r.scroll_in * .7).any()
    settled, first = ink(comp.start + comp.r.scroll_in + .05), ink(comp.narration_at - .05)
    assert first.any() and (settled == first).mean() > .999             # in place before the first word
    assert ink(comp.leave).any() and not ink(comp.stop - .01).any()     # all gone before the closing card
    travel = [comp._travel(t) for t in np.arange(comp.leave, comp.stop, 1 / 30)]
    assert (np.diff(travel) <= 0).all()


def test_logo_cards_are_the_whole_logo_on_black(app, performed, tmp_path):
    img = QImage(300, 200, QImage.Format.Format_RGB888)
    img.fill(QColor("#806020"))
    img.save(str(tmp_path / "logo.png"))
    ch = performed.project.chapters[0]
    c = Composer(performed.project, ch, production.assemble(performed, ch), None, 640, 360, 30, logo=tmp_path / "logo.png")
    f = c.frame(c.start - c.r.fade - .1)
    assert (f[:, :50] == 0).all() and (f[:, -50:] == 0).all() and np.abs(f[5:-5, 100:540].astype(int) - [128, 96, 32]).max() < 3
    assert (c.frame(c.duration - c.r.fade - .1) == f).all()


def test_cut_out_logo_follows_the_size_setting(app, performed, tmp_path):
    img = QImage(300, 200, QImage.Format.Format_ARGB32)
    img.fill(0)
    for x in range(10, 290):
        for y in range(10, 190):
            img.setPixelColor(x, y, QColor("#C09030"))
    img.save(str(tmp_path / "logo.png"))
    ch, heights = performed.project.chapters[0], []
    for size in (.5, 1):
        performed.project.render.logo_size = size
        c = Composer(performed.project, ch, production.assemble(performed, ch), None, 640, 360, 30, logo=tmp_path / "logo.png")
        heights.append((c.title.max(2) > 90).any(1).sum())
    assert heights[0] == pytest.approx(162, abs=3) and heights[1] == pytest.approx(324, abs=3)
