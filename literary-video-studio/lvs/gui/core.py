"""Application state, background work, and shared widgets."""
from __future__ import annotations

import json
import threading
import traceback
from pathlib import Path

import numpy as np
from PySide6.QtCore import QElapsedTimer, QObject, QRectF, Qt, QTimer, QUrl, Signal
from PySide6.QtGui import QColor, QImage, QPainter, QPen
from PySide6.QtMultimedia import QAudioOutput, QMediaPlayer
from PySide6.QtWidgets import QWidget

from .. import audio, production
from ..composer import Composer
from ..engines import EnginePool
from ..model import Chapter, Segment, from_dict, to_dict
from ..render import Cancelled
from ..store import Store

ASSETS = (Path(__file__).parent.parent / "assets").as_posix()
INK, PANEL, EDGE = "#17120f", "#211a16", "#3a2f27"
IVORY, MUTED, GOLD, RED = "#F1E6D0", "#A89A86", "#D9A94B", "#C8493A"

STYLE = f"""
* {{ font-size: 13px; color: {IVORY}; }}
QMainWindow, QDialog, QMessageBox {{ background: {INK}; }}
QWidget#page, QScrollArea, QScrollArea > QWidget > QWidget {{ background: {INK}; border: 0; }}
QLabel {{ background: transparent; }}
QLabel#h1 {{ font-size: 21px; font-weight: 600; }}
QLabel#hint {{ color: {MUTED}; }}
QLabel#warn {{ color: #E9B44C; }}
QGroupBox {{ background: {PANEL}; border: 1px solid {EDGE}; border-radius: 8px; margin-top: 20px; padding: 10px; }}
QGroupBox::title {{ subcontrol-origin: margin; left: 4px; color: {GOLD}; font-weight: 600; }}
QPushButton, QToolButton {{ background: #33291f; border: 1px solid #54432f; border-radius: 6px; padding: 6px 12px; }}
QPushButton:hover, QToolButton:hover {{ background: #443626; }}
QPushButton:disabled {{ color: #6d6256; border-color: {EDGE}; background: {PANEL}; }}
QPushButton:checked {{ background: {GOLD}; color: #1b1409; border-color: {GOLD}; }}
QPushButton#primary {{ background: {GOLD}; color: #1b1409; border-color: {GOLD}; font-weight: 600; }}
QPushButton#primary:hover {{ background: #e8bd66; }}
QPushButton#primary:disabled {{ background: #5c4a28; color: #1b1409; }}
QPushButton:focus, QLineEdit:focus, QPlainTextEdit:focus, QComboBox:focus, QAbstractSpinBox:focus {{ border: 1px solid {GOLD}; }}
QLineEdit, QPlainTextEdit, QTextEdit, QComboBox, QAbstractSpinBox, QListWidget, QTableWidget {{
  background: #120d0b; border: 1px solid {EDGE}; border-radius: 6px; padding: 5px; selection-background-color: #6b4f1f; }}
QComboBox QAbstractItemView {{ background: {PANEL}; selection-background-color: #6b4f1f; }}
QListWidget#nav {{ background: {PANEL}; border: 0; border-right: 1px solid {EDGE}; border-radius: 0; padding: 8px 0; }}
QListWidget#nav::item {{ padding: 12px 14px; }}
QListWidget#nav::item:selected {{ background: #33291f; border-left: 3px solid {GOLD}; color: {GOLD}; }}
QHeaderView::section {{ background: {PANEL}; border: 0; padding: 6px; color: {MUTED}; }}
QDockWidget {{ color: {MUTED}; }} QDockWidget::title {{ background: {PANEL}; padding: 6px 10px; }}
QDockWidget > QWidget {{ background: {INK}; }}
QStatusBar, QMenuBar, QMenu, QToolBar {{ background: {PANEL}; border: 0; }}
QMenu::item:selected, QMenuBar::item:selected {{ background: #443626; }}
QProgressBar {{ background: #120d0b; border: 1px solid {EDGE}; border-radius: 4px; text-align: center; }}
QProgressBar::chunk {{ background: #7a5c25; }}
QSlider::groove:horizontal {{ height: 4px; background: {EDGE}; border-radius: 2px; }}
QSlider::handle:horizontal {{ width: 14px; margin: -6px 0; background: {GOLD}; border-radius: 7px; }}
QScrollBar {{ background: transparent; border: 0; }}
QScrollBar:vertical {{ width: 10px; }} QScrollBar:horizontal {{ height: 10px; }}
QScrollBar::handle {{ background: #54432f; border-radius: 4px; margin: 1px; }}
QScrollBar::handle:vertical {{ min-height: 30px; }} QScrollBar::handle:horizontal {{ min-width: 30px; }}
QScrollBar::add-line, QScrollBar::sub-line {{ width: 0; height: 0; }}
QScrollBar::add-page, QScrollBar::sub-page {{ background: transparent; }}
QAbstractSpinBox::up-button, QAbstractSpinBox::down-button {{ width: 22px; background: #2b221a; border: 0; }}
QAbstractSpinBox::up-arrow {{ image: url({ASSETS}/up.svg); }}
QAbstractSpinBox::down-arrow, QComboBox::down-arrow {{ image: url({ASSETS}/down.svg); }}
QComboBox::drop-down {{ width: 22px; border: 0; }}
QCheckBox::indicator, QListWidget::indicator {{ width: 14px; height: 14px; border: 1px solid #7a664a; border-radius: 3px; background: #120d0b; }}
QCheckBox::indicator:checked, QListWidget::indicator:checked {{ background: {GOLD}; image: url({ASSETS}/check.svg); }}
QToolTip {{ background: {PANEL}; color: {IVORY}; border: 1px solid {EDGE}; }}
"""


class Tasks(QObject):
    """One background job at a time. Jobs must not modify the project; they hand
    results to callbacks, which run on the interface thread."""
    progress = Signal(float, str)
    busy = Signal(bool)
    failed = Signal(str)
    _call = Signal(object)

    def __init__(self):
        super().__init__()
        self.running, self._stop = False, threading.Event()
        self._call.connect(lambda f: f())

    def cancelled(self) -> bool:
        return self._stop.is_set()

    def cancel(self):
        self._stop.set()

    def ui(self, fn):
        self._call.emit(fn)

    def run(self, job, done=None) -> bool:
        if self.running:
            self.failed.emit("Please wait for the current task to finish, or cancel it.")
            return False
        self.running = True
        self._stop.clear()
        self.busy.emit(True)

        def finish(result=None, error=None):
            self.running = False
            self.busy.emit(False)
            if error:
                self.failed.emit(error)
            elif done:
                done(result)

        def body():
            try:
                r = job()
                self.ui(lambda: finish(r))
            except Cancelled:
                self.ui(finish_quietly)
            except Exception as e:
                traceback.print_exc()
                msg = str(e) or type(e).__name__
                self.ui(lambda: finish(error=msg))

        def finish_quietly():
            self.running = False
            self.busy.emit(False)
        threading.Thread(target=body, daemon=True).start()
        return True


class Studio(QObject):
    """The open project and everything pages need to share."""
    project_changed = Signal()
    chapter_changed = Signal()
    edited = Signal()              # narration, direction or layout changed
    saved = Signal()
    time_changed = Signal(float)   # position in the finished video
    playing_changed = Signal(bool)

    def __init__(self):
        super().__init__()
        self.store: Store | None = None
        self.chapter: Chapter | None = None
        self.pool, self.tasks = EnginePool(), Tasks()
        self.dirty = False
        self._undo: list = []
        self._composer: Composer | None = None
        self._master_key = ""
        self.t, self.playing = 0.0, False
        self.player, self.out = QMediaPlayer(), QAudioOutput()
        self.player.setAudioOutput(self.out)
        self.clip_player, self.clip_out = QMediaPlayer(), QAudioOutput()
        self.clip_player.setAudioOutput(self.clip_out)
        self._clock, self._from = QElapsedTimer(), 0.0
        self._tick = QTimer(interval=33, timerType=Qt.PreciseTimer)
        self._tick.timeout.connect(self._advance)
        self._auto = QTimer(interval=30000)
        self._auto.timeout.connect(self._autosave)
        self._auto.start()

    # ---- project
    @property
    def project(self):
        return self.store.project

    def open(self, store: Store):
        self.pause()
        self.store, self.dirty, self._undo = store, False, []
        self.chapter = store.project.chapters[0] if store.project.chapters else None
        self._reset()
        self.project_changed.emit()
        self.chapter_changed.emit()

    def select(self, i: int):
        if self.store and 0 <= i < len(self.project.chapters) and self.project.chapters[i] is not self.chapter:
            self.pause()
            self.chapter = self.project.chapters[i]
            self._reset()
            self.chapter_changed.emit()

    def _reset(self):
        self.t, self._composer, self._master_key = 0.0, None, ""

    def save(self):
        if self.store:
            self.store.save()
            self.dirty = False
            self.saved.emit()

    def _autosave(self):
        if self.store and self.dirty:
            self.store.autosave()

    def remember(self):
        """Snapshot before a direction or segmentation edit."""
        self._undo.append((self.chapter.id, json.dumps([to_dict(s) for s in self.chapter.segments])))
        del self._undo[:-60]

    def undo(self):
        if not self._undo or self.tasks.running:
            return
        cid, data = self._undo.pop()
        ch = next(c for c in self.project.chapters if c.id == cid)
        before = {s.id: s for s in ch.segments}
        ch.segments = [from_dict(Segment, d) for d in json.loads(data)]
        for s in ch.segments:            # undo changes directions, never performances
            now = before.get(s.id)
            if now:
                s.takes = now.takes
                if (now.start, now.end) == (s.start, s.end):
                    s.active, s.locked = now.active, now.locked
        self.touch()
        self.chapter_changed.emit()

    def touch(self):
        self.dirty, self._composer = True, None
        self.edited.emit()

    # ---- composition
    def artwork(self) -> Path | None:
        return self.store.path(self.chapter.artwork) if self.chapter and self.chapter.artwork else None

    def narration(self):
        return production.timeline(self.store, self.chapter)

    def composer(self) -> Composer | None:
        if self._composer is None and self.store and self.chapter:
            self._composer = Composer(self.project, self.chapter, self.narration(), self.artwork(), 960, 540, 30,
                                      logo=self.store.path(self.project.logo) if self.project.logo else None)
        return self._composer

    # ---- playback
    def master_key(self) -> str:
        ch, r = self.chapter, self.project.render
        return json.dumps([ch.id, ch.audio_source, ch.imported.file if ch.imported else "", r.lufs, r.peak_db, r.leveling,
                           r.sentence_gap, r.para_gap, ch.read_title,
                           [[s.active, s.direction.pause_before, s.direction.pause_after, s.direction.gain_db,
                             "Whispered" in s.direction.presets] for s in ch.segments]])

    def with_master(self, then):
        """Make sure the assembled narration is current, then call ``then(path)``."""
        key, path = self.master_key(), self.store.path(f"audio/chapters/{self.chapter.id}.wav")
        if key == self._master_key and path.exists():
            return then(path)
        store, ch = self.store, self.chapter

        def done(nar):
            self._master_key = key
            then(nar.path)
        self.player.setSource(QUrl())          # Windows cannot replace a file that is open
        self.tasks.run(lambda: production.assemble(store, ch, self.tasks.progress.emit), done)

    def toggle(self):
        self.pause() if self.playing else self.play()

    def play(self):
        if not self.chapter or not self.narration().clips:
            self.tasks.failed.emit("There is no narration to play yet. Perform the chapter, or import a recording.")
            return

        def go(path):
            if self.player.source().toLocalFile() != str(path):
                self.player.setSource(QUrl.fromLocalFile(str(path)))
            if self.t >= self.composer().duration - .1:
                self.t = 0.0
            self.playing = True
            self._start_clock()
            self._tick.start()
            self.playing_changed.emit(True)
        self.with_master(go)

    def _start_clock(self):
        self._from = self.t
        self._clock.start()
        at = self.t - self.composer().narration_at
        if at >= 0:
            self.player.setPosition(int(at * 1000))
            self.player.play()
        else:
            self.player.pause()

    def pause(self):
        self.player.pause()
        self._tick.stop()
        if self.playing:
            self.playing = False
            self.playing_changed.emit(False)

    def _advance(self):
        c = self.composer()
        self.t = self._from + self._clock.elapsed() / 1000
        at = self.t - c.narration_at
        if 0 <= at < c.nar.duration:
            if self.player.playbackState() != QMediaPlayer.PlaybackState.PlayingState:
                self.player.setPosition(int(at * 1000))
                self.player.play()
            else:                                    # follow the sound card, gently
                drift = self.player.position() / 1000 - at
                if self.player.position() > 0 and abs(drift) > .06:
                    self._from += drift * (1 if abs(drift) > .5 else .15)
        if self.t >= c.duration:
            self.t = c.duration
            self.pause()
        self.time_changed.emit(self.t)

    def seek(self, t: float):
        c = self.composer()
        self.t = float(np.clip(t, 0, c.duration if c else 0))
        if self.playing:
            self._start_clock()
        self.time_changed.emit(self.t)

    def play_file(self, path: Path):
        self.pause()
        self.clip_player.setSource(QUrl())
        self.clip_player.setSource(QUrl.fromLocalFile(str(path)))
        self.clip_player.play()

    def record_take(self, ch: Chapter, seg_id: str, take):
        """Attach a finished performance, unless its passage was edited away meanwhile."""
        s = next((s for s in ch.segments if s.id == seg_id), None)
        if s and not s.locked:
            s.takes.append(take)
            s.active = take.id
            self.touch()


class Preview(QWidget):
    """The finished frame. In the Composition Editor the reading area can be dragged."""
    area_changed = Signal()

    def __init__(self, studio: Studio):
        super().__init__()
        self.st, self.editing, self._drag, self._img = studio, False, None, None
        self.setMinimumSize(384, 216)
        self.setMouseTracking(True)
        for sig in (studio.time_changed, studio.edited, studio.chapter_changed, studio.project_changed):
            sig.connect(lambda *_: self.refresh())

    def refresh(self):
        self._img = None
        self.update()

    def _rect(self) -> QRectF:
        w = min(self.width(), self.height() * 16 / 9)
        r = self.st.project.render if self.st.store else None
        h = w * (r.height / r.width if r else 9 / 16)
        return QRectF((self.width() - w) / 2, (self.height() - h) / 2, w, h)

    def _area(self) -> QRectF:
        r, t = self._rect(), self.st.project.layout(self.st.chapter)
        return QRectF(r.x() + t.x * r.width(), r.y() + t.y * r.height(), t.w * r.width(), t.h * r.height())

    def paintEvent(self, _):
        p = QPainter(self)
        p.fillRect(self.rect(), QColor("#0b0807"))
        if not self.st.chapter:
            p.setPen(QColor(MUTED))
            p.drawText(self.rect(), Qt.AlignCenter, "Open or create a project to see its preview")
            return
        try:
            if self._img is None:
                c = self.st.composer()
                t = self.st.t
                if self.editing and not self.st.playing and t < c.start + .01:
                    t = c.narration_at               # show the stage, not the title card
                self._arr = np.ascontiguousarray(c.frame(t))
                self._img = QImage(self._arr.data, c.w, c.h, c.w * 3, QImage.Format.Format_RGB888)
            p.setRenderHint(QPainter.RenderHint.SmoothPixmapTransform)
            p.drawImage(self._rect(), self._img)
        except Exception as e:
            p.setPen(QColor(RED))
            p.drawText(self.rect(), Qt.AlignCenter | Qt.TextWordWrap, str(e))
            return
        if self.editing:
            p.setPen(QPen(QColor(GOLD), 1.5, Qt.DashLine))
            a = self._area()
            p.drawRect(a)
            p.fillRect(QRectF(a.right() - 6, a.bottom() - 6, 12, 12), QColor(GOLD))

    def mousePressEvent(self, e):
        if self.editing and self.st.chapter:
            a, pos = self._area(), e.position()
            t = self.st.project.layout(self.st.chapter)
            if (pos - a.bottomRight()).manhattanLength() < 24:
                self._drag = ("size", pos, t.x, t.y, t.w, t.h)
            elif a.contains(pos):
                self._drag = ("move", pos, t.x, t.y, t.w, t.h)

    def mouseMoveEvent(self, e):
        if not self._drag:
            return
        mode, start, x, y, w, h = self._drag
        r = self._rect()
        dx, dy = (e.position().x() - start.x()) / r.width(), (e.position().y() - start.y()) / r.height()
        if mode == "move":
            x, y = float(np.clip(x + dx, 0, 1 - w)), float(np.clip(y + dy, 0, 1 - h))
        else:
            w, h = float(np.clip(w + dx, .1, 1 - x)), float(np.clip(h + dy, .1, 1 - y))
        self.st.chapter.area = [x, y, w, h]          # this chapter only
        self.st.touch()
        self.area_changed.emit()

    def mouseReleaseEvent(self, _):
        self._drag = None


class Timeline(QWidget):
    """Artwork, passages, waveform and words against time. Scroll to move, Ctrl+scroll to zoom."""
    word_moved = Signal()
    passage_clicked = Signal(str)

    def __init__(self, studio: Studio, editable=False):
        super().__init__()
        self.st, self.editable = studio, editable
        self.left, self.span, self._drag = 0.0, 30.0, None
        self._peaks, self._peak_key = {}, None
        self.setMinimumHeight(190 if editable else 120)
        self.setMouseTracking(editable)
        self.nar = None
        studio.edited.connect(self.reload)
        studio.chapter_changed.connect(self.reload)
        studio.time_changed.connect(self._follow)

    def reload(self):
        self.nar = self.st.narration() if self.st.chapter else None
        self.update()

    def _follow(self, t):
        if not self.left <= t <= self.left + self.span * (.9 if self.st.playing else 1):
            self.left = max(0, t - self.span * .1)
        self.update()

    def _x(self, t):
        return (t - self.left) / self.span * self.width()

    def _t(self, x):
        return self.left + x / self.width() * self.span

    def _file_peaks(self, rel):
        if rel not in self._peaks:
            try:
                self._peaks[rel] = audio.peaks(audio.load(self.st.store.path(rel), 8000), 100, 8000)
            except Exception:
                self._peaks[rel] = np.zeros(1)
        return self._peaks[rel]

    def paintEvent(self, _):
        p = QPainter(self)
        p.fillRect(self.rect(), QColor("#120d0b"))
        c = self.st.composer() if self.st.chapter else None
        if not c or not self.nar:
            return
        w, h = self.width(), self.height()
        step = next(s for s in (.5, 1, 2, 5, 10, 30, 60, 120, 300, 9999) if s / self.span * w > 60)
        p.setPen(QColor(MUTED))
        t = np.floor(self.left / step) * step
        while t < self.left + self.span:
            x = int(self._x(t))
            p.drawLine(x, 0, x, 5)
            p.drawText(x + 3, 13, f"{int(t) // 60}:{t % 60:04.1f}" if step < 1 else f"{int(t) // 60}:{int(t) % 60:02d}")
            t += step

        def bar(a, b, y, hh, color, label=""):
            r = QRectF(self._x(a), y, self._x(b) - self._x(a), hh)
            if r.right() < 0 or r.left() > w or b <= a:
                return
            p.fillRect(r.adjusted(.5, 0, -.5, 0), QColor(color))
            p.setPen(QColor(IVORY))
            p.drawText(r.adjusted(5, 0, -2, 0), Qt.AlignVCenter | Qt.AlignLeft, p.fontMetrics().elidedText(label, Qt.ElideRight, max(0, int(r.width() - 8))))
        bar(0, c.start, 18, 18, "#4b3a5c", "Title card")
        bar(c.start, c.stop, 18, 18, "#5c3422", "Artwork" if self.st.chapter.artwork else "No artwork yet")
        bar(c.stop, c.duration, 18, 18, "#4b3a5c", "Credits")
        off, segs = c.narration_at, {s.id: s for s in self.st.chapter.segments}
        top = 40
        wave_h = (h - top - 46) if self.editable else (h - top - 26)
        mid = top + 22 + wave_h / 2
        for clip in self.nar.clips:
            a, b = clip.t0 + off, clip.t1 + off
            if self._x(b) < 0 or self._x(a) > w:
                continue
            s = segs.get(clip.seg_id)
            rel = s.take.file if s else self.st.chapter.imported.file
            color = {"locked": "#3f5a3a", "changed": "#7a5a1e"}.get(production.status(self.st.store, self.st.chapter, s) if s else "", "#33424f")
            bar(a, b, top, 18, color, self.st.chapter.seg_text(s) if s else "Imported narration")
            pk = self._file_peaks(rel)
            x0, x1 = max(0, int(self._x(a))), min(w, int(self._x(b)))
            if x1 > x0:
                edges = ((np.arange(x0, x1 + 1) / w * self.span + self.left - a) * 100).astype(int).clip(0, len(pk) - 1)
                top_pk = max(pk.max(), 1e-4)
                p.setPen(QColor("#B79A62"))
                for k in range(x1 - x0):
                    v = pk[edges[k]:max(edges[k] + 1, edges[k + 1])].max() / top_pk * wave_h / 2
                    p.drawLine(x0 + k, int(mid - v), x0 + k, int(mid + v))
        if self.editable:
            for word in self.nar.words:
                xa, xb = self._x(word.t0 + off), self._x(word.t1 + off)
                if xb < 0 or xa > w or xb - xa < 3:
                    continue
                p.setPen(QColor(RED if word.conf < .5 else GOLD if word.edited else "#6d6256"))
                p.drawLine(int(xa), top + 22, int(xa), h)
                text = self.st.chapter.paragraphs[word.para].text[word.start:word.end]
                if xb - xa > p.fontMetrics().horizontalAdvance(text):
                    p.setPen(QColor(IVORY))
                    p.drawText(QRectF(xa + 3, h - 22, xb - xa + 20, 20), Qt.AlignVCenter, text)
        p.setPen(QPen(QColor(RED), 2))
        x = int(self._x(self.st.t))
        p.drawLine(x, 0, x, h)

    def _hit(self, x):
        if not self.editable or not self.nar:
            return None
        off = self.st.composer().narration_at
        best = min(range(len(self.nar.words)), key=lambda i: abs(self._x(self.nar.words[i].t0 + off) - x), default=None)
        return best if best is not None and abs(self._x(self.nar.words[best].t0 + off) - x) < 6 else None

    def mousePressEvent(self, e):
        if not self.nar:
            return
        hit = self._hit(e.position().x())
        if hit is not None and e.position().y() > 60:
            self._drag = hit
            return
        self.st.seek(self._t(e.position().x()))
        at = self.st.t - self.st.composer().narration_at
        for c in self.nar.clips:
            if c.seg_id and c.t0 <= at <= c.t1:
                self.passage_clicked.emit(c.seg_id)

    def mouseMoveEvent(self, e):
        if self._drag is None:
            if self.editable:
                self.setCursor(Qt.SizeHorCursor if self._hit(e.position().x()) is not None else Qt.ArrowCursor)
            elif e.buttons() & Qt.LeftButton:
                self.st.seek(self._t(e.position().x()))
            return
        i, ws = self._drag, self.nar.words
        t = self._t(e.position().x()) - self.st.composer().narration_at
        lo = ws[i - 1].t0 + .02 if i else 0
        new = float(np.clip(t, lo, ws[i].t1 - .02))
        if i and ws[i - 1].t1 > new:
            ws[i - 1].t1 = new
        ws[i].t0 = new
        self.update()

    def mouseReleaseEvent(self, _):
        if self._drag is not None:
            self._commit(self._drag)
            self._drag = None
            self.word_moved.emit()

    def _commit(self, i):
        """Write a dragged boundary back to the take (or imported recording) that owns it."""
        ch, word = self.st.chapter, self.nar.words[i]
        prev = self.nar.words[i - 1] if i else None
        if ch.audio_source == "imported":
            word.edited, word.conf = True, 1.0       # these are the stored objects
        else:
            for clip in self.nar.clips:
                s = ch.segments[ch.index_of(clip.seg_id)]
                for own in s.take.words:
                    if s.para == word.para and own.start + s.start == word.start:
                        own.t0, own.edited, own.conf = word.t0 - clip.t0, True, 1.0
                    elif prev and s.para == prev.para and own.start + s.start == prev.start:
                        own.t1 = prev.t1 - clip.t0
        self.st.touch()

    def wheelEvent(self, e):
        d = e.angleDelta().y() or e.angleDelta().x()
        if e.modifiers() & Qt.ControlModifier:
            at = self._t(e.position().x())
            self.span = float(np.clip(self.span * (.8 if d > 0 else 1.25), 1, 3600))
            self.left = max(0, at - e.position().x() / self.width() * self.span)
        else:
            self.left = max(0, self.left - d / 120 * self.span * .12)
        self.update()
