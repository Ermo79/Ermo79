"""The six workspaces."""
from __future__ import annotations

import shutil
import time
from pathlib import Path

from PySide6.QtCore import Qt, QTimer, QUrl
from PySide6.QtGui import QColor, QDesktopServices, QFont, QTextCharFormat, QTextCursor
from PySide6.QtWidgets import (QAbstractItemView, QButtonGroup, QCheckBox, QColorDialog, QComboBox, QDialog, QDialogButtonBox,
                               QDoubleSpinBox, QFileDialog, QFontComboBox, QFormLayout, QGridLayout, QGroupBox, QHBoxLayout,
                               QHeaderView, QInputDialog, QLabel, QLineEdit, QListWidget, QListWidgetItem, QMessageBox,
                               QPlainTextEdit, QPushButton, QScrollArea, QSlider, QSpinBox, QTableWidget, QTableWidgetItem,
                               QTextEdit, QVBoxLayout, QWidget)

from .. import align, audio, captions, directions, hardware, manuscript, production, render
from ..composer import Composer, u16
from ..model import Direction, Template, VoiceProfile, from_dict, to_dict
from ..store import Store, safe_name, unique
from .core import Studio, Timeline

DOCS = "Manuscripts (*.docx *.txt *.md)"
IMAGES = "Images (*.png *.jpg *.jpeg *.webp *.bmp *.tif *.tiff)"
SOUND = "Audio (*.wav *.mp3 *.m4a *.flac *.ogg)"


def button(text, fn, primary=False, tip=""):
    b = QPushButton(text)
    b.clicked.connect(lambda *_: fn())
    if primary:
        b.setObjectName("primary")
    b.setToolTip(tip)
    return b


def label(text="", name="hint"):
    w = QLabel(text)
    w.setObjectName(name)
    w.setWordWrap(True)
    return w


def row(*items):
    box = QHBoxLayout()
    for i in items:
        box.addStretch() if i is None else box.addWidget(i)
    return box


def spin(lo, hi, step, decimals=2, suffix=""):
    s = QDoubleSpinBox()
    s.setRange(lo, hi), s.setSingleStep(step), s.setDecimals(decimals), s.setSuffix(suffix)
    s.setKeyboardTracking(False)
    s.wheelEvent = lambda e: e.ignore()          # scrolling a panel must not change values
    return s


class Page(QWidget):
    title = ""

    def __init__(self, studio: Studio):
        super().__init__()
        self.setObjectName("page")
        self.st, self._loading = studio, False
        self.lay = QVBoxLayout(self)
        self.lay.setContentsMargins(18, 14, 18, 14)
        self.build()

    def column(self, width=0) -> QVBoxLayout:
        """A scrollable column."""
        area, inner = QScrollArea(), QWidget()
        area.setWidgetResizable(True)
        area.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        col = QVBoxLayout(inner)
        col.setContentsMargins(0, 0, 10, 0)
        area.setWidget(inner)
        if width:
            area.setFixedWidth(width)
        self._area = area
        return col

    def ready(self) -> bool:
        return not self._loading and self.st.store is not None and self.st.chapter is not None

    def refresh(self):
        pass


# ------------------------------------------------------------------ Project
class ProjectPage(Page):
    title = "Project"

    def build(self):
        self.lay.addWidget(label("Project Manager", "h1"))
        self.lay.addLayout(row(button("New from manuscript…", self.new_file, True),
                               button("New from pasted text…", self.new_paste), button("Open project…", self.open), None))
        self.lay.addWidget(label("Word documents, plain text and Markdown. From Google Docs, use File > Download > Microsoft Word."))
        body = QHBoxLayout()
        self.lay.addLayout(body, 1)
        g = QGroupBox("This production")
        f = QFormLayout(g)
        self.fields = {}
        for key, name in (("title", "Title"), ("subtitle", "Subtitle"), ("author", "Author")):
            e = QLineEdit()
            e.editingFinished.connect(self.store_fields)
            f.addRow(name, e)
            self.fields[key] = e
        self.where = label()
        f.addRow("Saved in", self.where)
        self.chapters = QTableWidget(0, 4)
        self.chapters.setHorizontalHeaderLabels(["Chapter", "Words", "Performed", "Locked"])
        self.chapters.horizontalHeader().setSectionResizeMode(0, QHeaderView.Stretch)
        self.chapters.verticalHeader().hide()
        self.chapters.setSelectionBehavior(QAbstractItemView.SelectRows)
        self.chapters.setEditTriggers(QAbstractItemView.NoEditTriggers)
        self.chapters.cellClicked.connect(lambda r, _: self.st.select(r))
        f.addRow(self.chapters)
        body.addWidget(g, 3)
        h = QGroupBox("This computer")
        v = QVBoxLayout(h)
        self.hw = label("Not inspected yet.")
        self.hw.setTextInteractionFlags(Qt.TextSelectableByMouse)
        v.addWidget(self.hw)
        v.addWidget(button("Inspect hardware", self.inspect, tip="Reads specifications only. Nothing is sent anywhere."))
        v.addStretch()
        body.addWidget(h, 2)

    def inspect(self):
        self.st.tasks.run(hardware.report, self.hw.setText)

    def _confirm_leave(self) -> bool:
        if self.st.tasks.running:
            self.st.tasks.failed.emit("Please wait for the current task to finish, or cancel it.")
            return False
        if not self.st.dirty:
            return True
        a = QMessageBox.question(self, "Unsaved changes", "Save the current project first?",
                                 QMessageBox.Save | QMessageBox.Discard | QMessageBox.Cancel)
        if a == QMessageBox.Save:
            self.st.save()
        elif a == QMessageBox.Discard:                # do not offer discarded work as "recovery"
            (self.st.store.folder / "autosave.json").unlink(missing_ok=True)
        return a != QMessageBox.Cancel

    def _create(self, project, source: Path | None, text: str = ""):
        parent = QFileDialog.getExistingDirectory(self, "Where should the project folder be kept?", str(Path.home()))
        if not parent:
            return
        store = Store.create(Path(parent), project)
        if source:
            project.source = store.adopt(source, "source")
        else:
            (store.folder / "source" / "pasted.txt").write_text(text, encoding="utf-8")
            project.source = "source/pasted.txt"
        store.save()
        self.st.open(store)

    def new_file(self):
        if not self._confirm_leave():
            return
        path, _ = QFileDialog.getOpenFileName(self, "Choose a manuscript", str(Path.home()), DOCS)
        if path:
            try:
                self._create(manuscript.import_file(Path(path)), Path(path))
            except Exception as e:
                QMessageBox.warning(self, "The manuscript could not be imported", str(e))

    def new_paste(self):
        if not self._confirm_leave():
            return
        d = QDialog(self)
        d.setWindowTitle("Paste your text")
        d.resize(760, 560)
        v, e = QVBoxLayout(d), QPlainTextEdit()
        v.addWidget(e)
        b = QDialogButtonBox(QDialogButtonBox.Ok | QDialogButtonBox.Cancel)
        b.accepted.connect(d.accept), b.rejected.connect(d.reject)
        v.addWidget(b)
        if d.exec() and e.toPlainText().strip():
            self._create(manuscript.import_text(e.toPlainText()), None, e.toPlainText())

    def open(self, path=""):
        if not self._confirm_leave():
            return
        path = path or QFileDialog.getExistingDirectory(self, "Choose a .lvsproj project folder", str(Path.home()))
        if not path:
            return
        recover = Store.has_recovery(Path(path)) and QMessageBox.question(
            self, "Recover unsaved work?", "The last session ended before saving. Restore the autosaved version?") == QMessageBox.Yes
        try:
            store = Store.open(Path(path), recover)
        except Exception as e:
            QMessageBox.warning(self, "The project could not be opened", f"{e}\n\nEarlier versions are kept in the project's “backups” folder.")
            return
        self.st.open(store)
        self.st.dirty = recover

    def store_fields(self):
        if self.st.store:
            changed = False
            for k, e in self.fields.items():
                changed |= getattr(self.st.project, k) != e.text()
                setattr(self.st.project, k, e.text())
            if changed:
                self.st.touch()

    def refresh(self):
        if not self.st.store:
            return
        for k, e in self.fields.items():
            if not e.hasFocus():
                e.setText(getattr(self.st.project, k))
        self.where.setText(str(self.st.store.folder))
        self.chapters.setRowCount(len(self.st.project.chapters))
        for r, c in enumerate(self.st.project.chapters):
            segs = production.spoken_segments(c)
            done = sum(production.status(self.st.store, c, s) in ("ready", "locked") for s in segs)
            vals = [c.title, f"{sum(len(p.text.split()) for p in c.paragraphs):,}",
                    "Imported" if c.audio_source == "imported" else f"{done} of {len(segs)}", str(sum(s.locked for s in segs))]
            for k, t in enumerate(vals):
                self.chapters.setItem(r, k, QTableWidgetItem(t))
            if c is self.st.chapter:
                self.chapters.selectRow(r)


# ------------------------------------------------------------------ Direction
class DirectPage(Page):
    title = "Manuscript"

    def build(self):
        self.ids: list[str] = []
        body = QHBoxLayout()
        self.lay.addLayout(body)
        left = QVBoxLayout()
        body.addLayout(left, 1)
        left.addWidget(label("Manuscript and performance", "h1"))
        self.hint = label("Click a passage, or drag across any words, then direct it on the right. The manuscript itself cannot be changed here.")
        left.addWidget(self.hint)
        self.text = QTextEdit(readOnly=True)
        self.text.setTextInteractionFlags(Qt.TextSelectableByMouse | Qt.TextSelectableByKeyboard)
        self.text.selectionChanged.connect(self.picked)
        self.text.cursorPositionChanged.connect(self.picked)
        left.addWidget(self.text, 1)
        self.legend = label("Underline: gold = directed, dotted = suggestion waiting.   Background: green = locked, blue = performed, amber = changed since performed.")
        left.addWidget(self.legend)
        left.addLayout(row(button("Suggest directions", self.suggest, tip="Experimental. Simple transparent rules; nothing is applied until you accept."),
                           button("Accept suggestions", self.accept, tip="For the selected passage, or the whole chapter if nothing is selected"),
                           button("Dismiss", self.dismiss), None, button("Undo", self.st.undo)))
        col = self.column(400)
        body.addWidget(self._area)
        g = QGroupBox("Performance direction")
        v = QVBoxLayout(g)
        self.which = label("No passage selected")
        v.addWidget(self.which)
        grid, self.chips = QGridLayout(), {}
        grid.setSpacing(5)
        for i, name in enumerate(directions.PRESETS):
            b = QPushButton(name, checkable=True)
            b.setStyleSheet("padding: 5px 2px; font-size: 12px;")
            b.setToolTip(directions.PRESETS[name][0])
            b.clicked.connect(self.edited)
            grid.addWidget(b, i // 3, i % 3)
            self.chips[name] = b
        v.addLayout(grid)
        self.note = QPlainTextEdit(placeholderText="In your own words, e.g. Deliver this line with understated irritation and blunt emphasis.")
        self.note.setFixedHeight(74)
        self._note_timer = QTimer(singleShot=True, interval=700)
        self._note_timer.timeout.connect(self.edited)
        self.note.textChanged.connect(lambda: None if self._loading else self._note_timer.start())
        v.addWidget(self.note)
        f = QFormLayout()
        self.intensity = QSlider(Qt.Horizontal, minimum=0, maximum=100)
        self.intensity.wheelEvent = lambda e: e.ignore()
        self.intensity.sliderReleased.connect(self.edited)
        self.intensity.actionTriggered.connect(lambda *_: QTimer.singleShot(0, lambda: None if self.intensity.isSliderDown() else self.edited()))
        f.addRow("Intensity", self.intensity)
        self.rate = spin(.5, 1.6, .05, 2, " ×")
        self.before = spin(0, 15, .1, 2, " s")
        self.after = spin(-.05, 15, .1, 2, " s")
        self.after.setSpecialValueText("Automatic")
        self.gain = spin(-12, 12, .5, 1, " dB")
        for name, w in (("Speech rate", self.rate), ("Pause before", self.before), ("Pause after", self.after), ("Volume", self.gain)):
            w.valueChanged.connect(self.edited)
            f.addRow(name, w)
        self.emph = QLineEdit(placeholderText="Words to stress, separated by commas")
        self.emph.editingFinished.connect(self.edited)
        f.addRow("Emphasis", self.emph)
        self.speaker = QComboBox()
        self.speaker.activated.connect(self.edited)
        f.addRow("Voice", self.speaker)
        v.addLayout(f)
        self.warn = label("", "warn")
        v.addWidget(self.warn)
        v.addLayout(row(button("Split dialogue", self.split_dialogue, tip="Separate quotations from narration in this paragraph, so characters can have their own voices"),
                        button("Join with next", self.join_next), button("Clear", self.clear)))
        col.addWidget(g)
        g = QGroupBox("Performances")
        v = QVBoxLayout(g)
        v.addLayout(row(button("Perform", self.perform, True, "Generate this passage as directed"),
                        button("Another take", lambda: self.perform(True), tip="Same direction, different delivery")))
        self.takes = QListWidget()
        self.takes.setMinimumHeight(110)
        self.takes.itemClicked.connect(self.choose_take)
        v.addWidget(self.takes)
        v.addWidget(label("Click a take to use and hear it. Earlier takes are always kept."))
        self.lock = QCheckBox("Approved: lock this performance")
        self.lock.clicked.connect(self.toggle_lock)
        v.addWidget(self.lock)
        col.addWidget(g)
        col.addStretch()

    # selection -> passages
    def _where(self, pos) -> tuple[int, int]:
        b = self.text.document().findBlock(pos)
        para, text = b.blockNumber(), b.text()
        units, off = pos - b.position(), 0
        while off < len(text) and u16(text, off) < units:
            off += 1
        return para, off

    def picked(self):
        if not self.ready():
            return
        c, ch = self.text.textCursor(), self.st.chapter
        pa, a = self._where(c.selectionStart())
        pb, b = self._where(c.selectionEnd())
        self.ranges = [(p, a if p == pa else 0, b if p == pb else len(ch.paragraphs[p].text)) for p in range(pa, pb + 1)] if c.hasSelection() else []
        self.ids = [s.id for s in ch.segments if (pa, a) < (s.para, s.end) and (s.para, s.start) <= (pb, b if not c.hasSelection() else max(0, b - 1))]
        if not c.hasSelection() and len(self.ids) != 1:
            self.ids = [s.id for s in ch.segments if s.para == pa and s.start <= a <= s.end][:1]
        self.load()

    def segs(self):
        return [s for s in self.st.chapter.segments if s.id in self.ids] if self.st.chapter else []

    def isolate(self):
        """Turn a partial selection into its own passages before the first edit."""
        if self.ranges:
            out = [s for p, a, b in self.ranges if b > a for s in self.st.chapter.isolate(p, a, b)]
            self.ids, self.ranges = [s.id for s in out], []

    def load(self):
        self._loading = True
        segs = self.segs()
        self.speaker.clear()
        if self.st.store:
            self.speaker.addItems([v.name for v in self.st.project.voices])
        if segs:
            d, t = segs[0].direction, " ".join(self.st.chapter.seg_text(s).strip() for s in segs)
            if self.ranges:
                t = " ".join(self.st.chapter.paragraphs[p].text[a:b] for p, a, b in self.ranges)
            self.which.setText(f"“{t[:110]}{'…' if len(t) > 110 else ''}”" + (f"  ({len(segs)} passages)" if len(segs) > 1 else ""))
            for n, b in self.chips.items():
                b.setChecked(n in d.presets)
            self.note.setPlainText(d.note)
            self.intensity.setValue(round(d.intensity * 100))
            self.rate.setValue(d.rate), self.before.setValue(d.pause_before)
            self.after.setValue(-.05 if d.pause_after is None else d.pause_after)
            self.gain.setValue(d.gain_db), self.emph.setText(", ".join(d.emphasis))
            self.speaker.setCurrentText(segs[0].speaker)
            self.lock.setChecked(all(s.locked for s in segs))
            engine = self.st.pool.engines.get(self.st.project.voice(segs[0].speaker).engine)
            missed = directions.ignored_controls(d, engine.supports) if engine else []
            self.warn.setText(f"{engine.name} cannot act on: {', '.join(missed)}. Choose another engine in Voice Studio to hear it." if missed else "")
        else:
            self.which.setText("No passage selected")
            self.warn.setText("")
        self.takes.clear()
        for t in segs[0].takes if len(segs) == 1 else []:
            it = QListWidgetItem(("● " if t.id == segs[0].active else "○ ") + f"{t.label}  ·  {t.voice}  ·  {t.duration:.1f} s" + ("  ⚠" if t.issues else ""))
            it.setData(Qt.UserRole, t.id)
            it.setToolTip(f"{t.engine}, {t.created}\n" + "\n".join(t.issues))
            self.takes.addItem(it)
        self._loading = False

    def edited(self, *_):
        if not self.ready() or not self.ids:
            return
        self._note_timer.stop()
        if any(s.locked for s in self.segs()):
            self.warn.setText("This performance is locked. Unlock it to change its direction.")
            return self.load_keep_warning()
        after = self.after.value()
        new = Direction([n for n, b in self.chips.items() if b.isChecked()], self.note.toPlainText(), self.intensity.value() / 100,
                        round(self.rate.value(), 3), round(self.before.value(), 3), None if after < 0 else round(after, 3),
                        [w.strip() for w in self.emph.text().split(",") if w.strip()], self.gain.value())
        if all(s.direction == new and s.speaker == self.speaker.currentText() for s in self.segs()):
            return
        self.st.remember()
        self.isolate()
        segs = self.segs()
        for i, s in enumerate(segs):
            s.direction = from_dict(Direction, to_dict(new))
            if i:
                s.direction.pause_before = 0.0          # pauses frame the whole selection
            if i < len(segs) - 1:
                s.direction.pause_after = None
            s.speaker, s.suggestion = self.speaker.currentText(), []
        self.st.touch()

    def load_keep_warning(self):
        t = self.warn.text()
        self.load()
        self.warn.setText(t)

    def clear(self):
        if self.ready() and self.ids and not any(s.locked for s in self.segs()):
            self.st.remember()
            for s in self.segs():
                s.direction = Direction()
            self.st.touch()

    def split_dialogue(self):
        if self.ready() and self.ids:
            self.st.remember()
            for p in {s.para for s in self.segs()}:
                manuscript.split_dialogue(self.st.chapter, p)
            self.st.touch()

    def join_next(self):
        if self.ready() and self.ids:
            self.st.remember()
            if not self.st.chapter.merge_next(self.ids[-1]):
                self.warn.setText("Only unlocked passages within one paragraph can be joined.")
            else:
                self.st.touch()

    def suggest(self):
        if self.ready():
            ch, n = self.st.chapter, 0
            for i, s in enumerate(ch.segments):
                if not s.locked and s.direction == Direction() and ch.paragraphs[s.para].kind == "body":
                    nxt = ch.segments[i + 1] if i + 1 < len(ch.segments) else None
                    s.suggestion = directions.suggest(ch.seg_text(s), ch.seg_text(nxt) if nxt and nxt.para == s.para else "")
                    n += bool(s.suggestion)
            self.hint.setText(f"{n} suggestions are waiting. Click a dotted passage to read its suggestion. Nothing changes until you accept.")
            self.st.touch()

    def _suggested(self):
        chosen = [s for s in self.segs() if s.suggestion]
        return chosen or [s for s in self.st.chapter.segments if s.suggestion]

    def accept(self):
        if self.ready() and (todo := self._suggested()):
            if len(todo) > 1 and QMessageBox.question(self, "Accept suggestions", f"Apply {len(todo)} suggested directions?") != QMessageBox.Yes:
                return
            self.st.remember()
            for s in todo:
                s.direction.presets, s.suggestion = s.suggestion, []
            self.st.touch()

    def dismiss(self):
        if self.ready():
            for s in self._suggested():
                s.suggestion = []
            self.st.touch()

    def perform(self, another=False):
        if not self.ready() or not self.ids:
            return
        if self.ranges:
            self.st.remember()
            self.isolate()
            self.st.touch()
        todo = [s for s in self.segs() if not s.locked]
        if not todo:
            self.warn.setText("This performance is locked.")
            return
        perform(self.st, self.st.chapter, todo, variation=another, play=len(todo) == 1)

    def choose_take(self, item):
        s = self.segs()[0]
        tid = item.data(Qt.UserRole)
        if not s.locked and s.active != tid:
            s.active = tid
            self.st.touch()
        take = next(t for t in s.takes if t.id == tid)
        self.st.play_file(self.st.store.path(take.file))

    def toggle_lock(self, on):
        if self.ready():
            for s in self.segs():
                s.locked = bool(on and s.take)
            if on and not all(s.take for s in self.segs()):
                self.warn.setText("Perform a passage before locking it.")
                return self.load_keep_warning()
            self.st.touch()

    def show_segment(self, seg_id):
        ch = self.st.chapter
        s = ch.segments[ch.index_of(seg_id)]
        b = self.text.document().findBlockByNumber(s.para)
        c = QTextCursor(self.text.document())
        c.setPosition(b.position() + u16(ch.paragraphs[s.para].text, s.start) + 1)
        self.text.setTextCursor(c)
        self.text.ensureCursorVisible()

    def refresh(self):
        ch = self.st.chapter
        if not ch:
            return
        self._loading = True
        fresh = getattr(self, "_shown", None) != ch.id
        if fresh:
            self.text.clear()
            cur = QTextCursor(self.text.document())
            for i, p in enumerate(ch.paragraphs):
                fmt = QTextCharFormat()
                fmt.setFont(QFont("EB Garamond", 21 if p.kind == "heading" else 15))
                bf = cur.blockFormat()
                bf.setBottomMargin(14), bf.setLineHeight(130, 1)
                cur.insertText(p.text, fmt) if i == 0 else (cur.insertBlock(), cur.insertText(p.text, fmt))
                cur.setBlockFormat(bf)
            self._shown, self.ids, self.ranges = ch.id, [], []
        marks = []
        tint = {"locked": "#263d25", "ready": "#1d2c38", "changed": "#4a3712"}
        for s in ch.segments:
            state = production.status(self.st.store, ch, s)
            b, text = self.text.document().findBlockByNumber(s.para), ch.paragraphs[s.para].text
            sel = QTextEdit.ExtraSelection()
            c = QTextCursor(b)
            c.setPosition(b.position() + u16(text, s.start))
            c.setPosition(b.position() + u16(text, s.start) + len(ch.seg_text(s).rstrip()), QTextCursor.KeepAnchor)
            sel.cursor = c
            if s.id in self.ids:
                sel.format.setBackground(QColor("#6b4f1f"))
            elif state in tint:
                sel.format.setBackground(QColor(tint[state]))
            if s.suggestion or s.direction.performance_key() != Direction().performance_key():
                sel.format.setUnderlineStyle(QTextCharFormat.DotLine if s.suggestion else QTextCharFormat.SingleUnderline)
                sel.format.setUnderlineColor(QColor("#D9A94B"))
            marks.append(sel)
        self.text.setExtraSelections(marks)
        self._loading = False
        self.load()
        if self.segs() and self.segs()[0].suggestion:
            self.warn.setText("Suggested: " + ", ".join(self.segs()[0].suggestion))


def perform(st: Studio, ch, segs, variation=False, play=False):
    """Generate passages one at a time; each is kept as soon as it is finished."""
    store, tasks = st.store, st.tasks

    def job():
        last, problems = None, []
        for n, s in enumerate(segs):
            if tasks.cancelled():
                break
            tasks.progress.emit(n / len(segs), f"Performing passage {n + 1} of {len(segs)}")
            same = sum(t.key == production.segment_key(store, ch, s) for t in s.takes)
            try:
                last = production.generate_take(store, st.pool, ch, s, same if variation else 0)
            except Exception as e:
                problems.append(str(e))
                if len(problems) >= 3 or len(segs) == 1:
                    raise
                continue
            tasks.ui(lambda i=s.id, t=last: st.record_take(ch, i, t))
        return last, problems

    def done(result):
        last, problems = result
        if problems:
            tasks.failed.emit(f"{len(problems)} passages could not be performed. First problem: {problems[0]}")
        if play and last:
            st.play_file(store.path(last.file))
    tasks.run(job, done)


# ------------------------------------------------------------------ Voices
class VoicePage(Page):
    title = "Voice Studio"

    def build(self):
        self.lay.addWidget(label("Voice Studio", "h1"))
        body = QHBoxLayout()
        self.lay.addLayout(body)
        col = self.column()
        body.addWidget(self._area, 1)
        g = QGroupBox("Cast")
        v = QVBoxLayout(g)
        self.cast = QListWidget()
        self.cast.setMaximumHeight(130)
        self.cast.currentRowChanged.connect(lambda *_: self.load())
        v.addWidget(self.cast)
        v.addLayout(row(button("Add character voice…", self.add), button("Remove", self.remove), None))
        f = QFormLayout()
        self.engine, self.voice = QComboBox(), QComboBox()
        for e in self.st.pool.engines.values():
            self.engine.addItem(e.name, e.id)
        self.engine.activated.connect(self.engine_changed)
        self.voice.activated.connect(self.store_voice)
        f.addRow("Speech engine", self.engine)
        f.addRow("Voice", self.voice)
        self.desc = QPlainTextEdit(placeholderText="Used by engines that design a voice, e.g. A dry, erudite American man in his forties with a warm baritone.")
        self.desc.setFixedHeight(62)
        self._t = QTimer(singleShot=True, interval=700)
        self._t.timeout.connect(self.store_voice)
        self.desc.textChanged.connect(lambda: None if self._loading else self._t.start())
        f.addRow("Description", self.desc)
        self.ref = label("None")
        f.addRow("Reference recording", self.ref)
        f.addRow("", button("Choose recording…", self.pick_ref, tip="10 to 20 clean seconds. Use only your own voice or one you have permission to use."))
        self.seed = QSpinBox(maximum=99999)
        self.seed.setKeyboardTracking(False)
        self.seed.valueChanged.connect(self.store_voice)
        f.addRow("Consistency seed", self.seed)
        self.depth = spin(-6, 6, .5, 1, " semitones")
        self.depth.setToolTip("Positive numbers make the voice deeper without changing its performance. 1 to 3 sounds most natural.")
        self.depth.valueChanged.connect(self.store_voice)
        f.addRow("Voice depth", self.depth)
        v.addLayout(f)
        self.about = label()
        v.addWidget(self.about)
        self.install = button("Install this engine", self.install_engine, tip="Free download, roughly 2 to 15 GB including the model")
        v.addWidget(self.install)
        col.addWidget(g)
        g = QGroupBox("Perform the chapter")
        v = QVBoxLayout(g)
        self.state = label()
        v.addWidget(self.state)
        v.addLayout(row(button("Perform what is missing or changed", self.perform_all, True), None))
        v.addWidget(label("Locked and up-to-date passages are never regenerated. You can cancel at any time and resume later."))
        col.addWidget(g)
        col.addStretch()

        col = self.column()
        body.addWidget(self._area, 1)
        g = QGroupBox("Audition sheet")
        v = QVBoxLayout(g)
        v.addWidget(label("Hear one line from several engines and directions, side by side. Auditions do not affect the production."))
        self.line = QPlainTextEdit("Well. That went splendidly.")
        self.line.setFixedHeight(64)
        v.addWidget(self.line)
        self.how = QLineEdit("Dry understatement, barely hiding irritation, with a short comedic pause.")
        v.addWidget(self.how)
        self.tone = QComboBox()
        self.tone.addItems(["No preset", *directions.PRESETS])
        v.addWidget(self.tone)
        self.use = QListWidget()
        v.addWidget(self.use)
        v.addLayout(row(button("Audition ticked engines", self.audition, True), None))
        self.results = QListWidget()
        self.results.setMinimumHeight(180)
        self.results.itemClicked.connect(lambda i: self.st.play_file(Path(i.data(Qt.UserRole))))
        v.addWidget(self.results)
        col.addWidget(g)
        self.fill_engines()

    def fill_engines(self):
        self.use.clear()
        for e in self.st.pool.engines.values():
            it = QListWidgetItem(e.name + ("" if e.installed else "  (not installed)"))
            it.setData(Qt.UserRole, e.id)
            it.setFlags(Qt.ItemIsUserCheckable | Qt.ItemIsEnabled if e.installed else Qt.NoItemFlags)
            it.setCheckState(Qt.Checked if e.installed else Qt.Unchecked)
            self.use.addItem(it)

    def current(self) -> VoiceProfile | None:
        vs = self.st.project.voices if self.st.store else []
        return vs[self.cast.currentRow()] if 0 <= self.cast.currentRow() < len(vs) else None

    def add(self):
        if not self.st.store:
            return
        name, ok = QInputDialog.getText(self, "Add a character voice", "Character name")
        if ok and name.strip() and name.strip() not in [v.name for v in self.st.project.voices]:
            base = to_dict(self.st.project.voices[0])
            self.st.project.voices.append(from_dict(VoiceProfile, {**base, "name": name.strip()}))
            self.st.touch()
            self.cast.setCurrentRow(len(self.st.project.voices) - 1)

    def remove(self):
        v = self.current()
        if v and self.cast.currentRow() > 0:
            used = sum(s.speaker == v.name for c in self.st.project.chapters for s in c.segments)
            if QMessageBox.question(self, "Remove voice", f"Remove {v.name}? {used} passages will return to {self.st.project.voices[0].name}.") == QMessageBox.Yes:
                for c in self.st.project.chapters:
                    for s in c.segments:
                        if s.speaker == v.name:
                            s.speaker = self.st.project.voices[0].name
                self.st.project.voices.remove(v)
                self.st.touch()

    def engine_changed(self):
        self._fill_voices()
        self.store_voice()

    def _fill_voices(self):
        self.voice.clear()
        for vid, name in self.st.pool.engines[self.engine.currentData()].voices:
            self.voice.addItem(name, vid)

    def store_voice(self, *_):
        v = self.current()
        if self._loading or not v:
            return
        v.engine, v.voice = self.engine.currentData(), self.voice.currentData() or ""
        v.description, v.seed, v.depth = self.desc.toPlainText(), self.seed.value(), self.depth.value()
        self.st.touch()

    def pick_ref(self):
        v = self.current()
        path = v and QFileDialog.getOpenFileName(self, "Reference recording", str(Path.home()), SOUND)[0]
        if path:
            try:
                x = audio.load(Path(path))
                dst = unique(self.st.store.folder / "voices" / (safe_name(v.name) + ".wav"))
                audio.save_wav(dst, x[:audio.SR * 30])
            except Exception as e:
                self.st.tasks.failed.emit(str(e))
                return
            v.ref_audio = dst.relative_to(self.st.store.folder).as_posix()
            self.st.touch()

    def install_engine(self):
        e = self.st.pool.engines[self.engine.currentData()]
        note = f"\n\n{e.license_note}" if e.license_note else ""
        if QMessageBox.question(self, f"Install {e.name}", f"Licence: {e.license}{note}\n\nHardware: {e.hardware}\n\nThis is a free download. "
                                "The voice model itself downloads the first time you use it. Continue?") == QMessageBox.Yes:
            self.st.tasks.run(lambda: e.install(lambda l: self.st.tasks.progress.emit(-1, l[-110:])), lambda _: (self.fill_engines(), self.load()))

    def perform_all(self):
        if self.st.chapter:
            todo = [s for s in production.spoken_segments(self.st.chapter)
                    if production.status(self.st.store, self.st.chapter, s) in ("empty", "changed")]
            if todo:
                perform(self.st, self.st.chapter, todo)

    def audition(self):
        if not self.st.store or not self.line.toPlainText().strip():
            return
        picks = [self.use.item(i).data(Qt.UserRole) for i in range(self.use.count()) if self.use.item(i).checkState() == Qt.Checked]
        cur, text, folder = self.current() or self.st.project.voices[0], self.line.toPlainText().strip(), self.st.store.folder / "cache"
        d = Direction([] if self.tone.currentIndex() == 0 else [self.tone.currentText()], self.how.text(), .7)
        pool, tasks = self.st.pool, self.st.tasks

        def job():
            for n, eid in enumerate(picks):
                if tasks.cancelled():
                    break
                e = pool.get(eid)
                voice = cur.voice if cur.engine == eid and cur.voice else e.voices[0][0]
                tasks.progress.emit(n / len(picks), f"Auditioning {e.name}")
                out, t0 = folder / f"audition-{int(time.time() * 1000)}.wav", time.time()
                try:
                    pool.speak(eid, text=text, out=str(out.resolve()), voice=voice, description=cur.description, seed=cur.seed,
                               ref_audio=str(self.st.store.path(cur.ref_audio).resolve()) if cur.ref_audio else "", ref_text=cur.ref_text,
                               **directions.compile_request(d))
                    x = audio.load(out, filters=audio.voice_filters(cur.depth))
                    audio.save_wav(out, audio.limit(x * 10 ** ((-18 - audio.loudness(x)) / 20), -1.5))   # fair comparison
                    msg = f"{e.name} · {voice} · {len(x) / audio.SR:.1f} s of audio in {time.time() - t0:.0f} s"
                except Exception as ex:
                    msg, out = f"{e.name}: {str(ex)[:160]}", None
                tasks.ui(lambda m=msg, o=out: self.add_result(m, o))
        tasks.run(job)

    def add_result(self, msg, out):
        it = QListWidgetItem(("▶  " if out else "⚠  ") + msg)
        it.setData(Qt.UserRole, str(out or ""))
        if not out:
            it.setFlags(Qt.ItemIsEnabled)
        it.setToolTip(f"{self.tone.currentText()}: {self.how.text()}")
        self.results.insertItem(0, it)

    def load(self):
        v = self.current()
        if not v:
            return
        self._loading = True
        self.engine.setCurrentIndex(max(0, self.engine.findData(v.engine)))
        self._fill_voices()
        self.voice.setCurrentIndex(max(0, self.voice.findData(v.voice)))
        if self.desc.toPlainText() != v.description:
            self.desc.setPlainText(v.description)
        self.seed.setValue(v.seed), self.depth.setValue(v.depth)
        self.ref.setText(Path(v.ref_audio).name if v.ref_audio else "None")
        e = self.st.pool.engines[self.engine.currentData()]
        self.about.setText(f"{e.summary}\nLicence: {e.license}. {e.license_note}\nHardware: {e.hardware}\nStatus: {e.status}")
        self.install.setVisible(not e.installed)
        self._loading = False

    def refresh(self):
        if not self.st.store:
            return
        self._loading = True
        r = max(0, self.cast.currentRow())
        names = [v.name for v in self.st.project.voices]
        if names != [self.cast.item(i).text() for i in range(self.cast.count())]:
            self.cast.clear()
            self.cast.addItems(names)
            self.cast.setCurrentRow(min(r, len(names) - 1))
        self._loading = False
        self.load()
        ch = self.st.chapter
        states = [production.status(self.st.store, ch, s) for s in production.spoken_segments(ch)]
        self.state.setText(f"{ch.title}: {states.count('locked')} locked, {states.count('ready')} performed, "
                           f"{states.count('changed')} changed since performed, {states.count('empty')} not performed.")


# ------------------------------------------------------------------ Sync
class SyncPage(Page):
    title = "Synchronization"

    def build(self):
        self.lay.addWidget(label("Synchronization Editor", "h1"))
        self.source = QComboBox()
        self.source.addItem("Use generated narration", "generated")
        self.source.addItem("Use imported narration", "imported")
        self.source.activated.connect(self.set_source)
        self.lay.addLayout(row(self.source, button("Import narration (MP3, WAV)…", self.import_audio),
                               button("Align again", self.realign, tip="Discards manual timing edits for this chapter"),
                               button("Check with Whisper", self.verify, tip="Listens to every passage and reports omissions, repeats and misreadings. The first use downloads a small speech model."), None))
        self.wave = Timeline(self.st, editable=True)
        self.wave.word_moved.connect(self.refresh)
        self.lay.addWidget(self.wave, 2)
        self.lay.addWidget(label("Drag a word's line to correct when it starts. Red lines are uncertain, gold ones you have edited. Scroll to move, Ctrl+scroll to zoom."))
        self.table = QTableWidget(0, 3)
        self.table.setHorizontalHeaderLabels(["Time", "Passage", "To review"])
        self.table.verticalHeader().hide()
        self.table.setColumnWidth(1, 330)
        self.table.horizontalHeader().setSectionResizeMode(2, QHeaderView.Stretch)
        self.table.setSelectionBehavior(QAbstractItemView.SelectRows)
        self.table.setEditTriggers(QAbstractItemView.NoEditTriggers)
        self.table.cellClicked.connect(self.jump)
        self.lay.addWidget(self.table, 2)
        self.sum = label()
        self.lay.addWidget(self.sum)

    def set_source(self):
        if self.ready():
            want = self.source.currentData()
            if want == "imported" and not self.st.chapter.imported:
                self.st.tasks.failed.emit("Import a recording first.")
            else:
                self.st.pause()
                self.st.chapter.audio_source = want
            self.st.touch()

    def import_audio(self):
        if not self.st.chapter:
            return
        path, _ = QFileDialog.getOpenFileName(self, "Recorded narration for this chapter", str(Path.home()), SOUND)
        if path:
            st, ch = self.st, self.st.chapter

            def done(im):
                ch.imported, ch.audio_source = im, "imported"
                st.touch()
            st.tasks.run(lambda: production.import_narration(st.store, ch, Path(path), st.tasks.progress.emit), done)

    def realign(self):
        if not self.st.chapter:
            return
        st, ch = self.st, self.st.chapter
        if ch.audio_source == "imported":
            def job():
                return align.align_recording(st.store.path(ch.imported.file), ch, st.tasks.progress.emit)

            def done(r):
                ch.imported.words, ch.imported.issues = r
                st.touch()
        else:
            work = [(from_dict(type(s.take), to_dict(s.take)), ch.seg_text(s)) for s in ch.segments if s.take]

            def job():
                for n, (t, text) in enumerate(work):
                    st.tasks.progress.emit(n / len(work), "Aligning")
                    production.align_take(st.store, t, text)
                return {t.id: t for t, _ in work}

            def done(new):
                for s in ch.segments:
                    s.takes = [new.get(t.id, t) for t in s.takes]
                st.touch()
        st.tasks.run(job, done)

    def verify(self):
        if not self.st.chapter:
            return
        if not align.whisper_available():
            self.st.tasks.failed.emit("Whisper is an optional part. Run the install script again and answer yes when it offers Whisper.")
            return
        st, ch = self.st, self.st.chapter
        if ch.audio_source == "imported":
            def job():
                heard = align.transcribe(st.store.path(ch.imported.file))
                text = " ".join(t for *_, t in align.chapter_sentences(ch))
                return align.compare(text, heard)

            def done(found):
                ch.imported.issues = [i for i in ch.imported.issues if not i.startswith("0:00 Whisper")] + ["0:00 Whisper: " + f for f in found]
                st.touch()
        else:
            work = [(s.id, from_dict(type(s.take), to_dict(s.take)), ch.seg_text(s)) for s in ch.segments if s.take]

            def job():
                for n, (_, t, text) in enumerate(work):
                    if st.tasks.cancelled():
                        return {}
                    st.tasks.progress.emit(n / len(work), "Listening to the narration")
                    production.verify_take(st.store, t, text)
                return {t.id: t.issues for _, t, _ in work}

            def done(new):
                for s in ch.segments:
                    if s.take and s.take.id in new:
                        s.take.issues = new[s.take.id]
                st.touch()
        st.tasks.run(job, done)

    def jump(self, r, _):
        self.st.seek(self.table.item(r, 0).data(Qt.UserRole) - .3)
        self.wave.left = max(0, self.st.t - 2)
        self.wave.span = min(self.wave.span, 12)
        self.wave.update()

    def refresh(self):
        ch = self.st.chapter
        if not ch:
            return
        self.wave.reload()
        self.source.setCurrentIndex(self.source.findData(ch.audio_source))
        nar, off = self.wave.nar, self.st.composer().narration_at
        rows = []
        if ch.audio_source == "imported" and ch.imported:
            for i in ch.imported.issues:
                stamp, rest = i.split(" ", 1)
                m, s = stamp.split(":")
                a, _, b = rest.partition("”: ")
                rows.append((int(m) * 60 + int(s) + off, a.strip("“") if b else "", b or rest))
        else:
            segs = {s.id: s for s in ch.segments}
            for c in nar.clips:
                rows += [(c.t0 + off, ch.seg_text(segs[c.seg_id]).strip(), i) for i in segs[c.seg_id].take.issues]
        self.table.setRowCount(len(rows))
        for r, (t, a, b) in enumerate(rows):
            it = QTableWidgetItem(f"{int(t) // 60}:{int(t) % 60:02d}")
            it.setData(Qt.UserRole, t)
            self.table.setItem(r, 0, it), self.table.setItem(r, 1, QTableWidgetItem(a[:80])), self.table.setItem(r, 2, QTableWidgetItem(b))
        self.sum.setText(f"{len(nar.words):,} words timed, {len(rows)} items to review, {nar.missing} passages not performed yet.")


# ------------------------------------------------------------------ Composition
class ComposePage(Page):
    title = "Composition"

    def build(self):
        self.lay.addWidget(label("Composition Editor", "h1"))
        self.lay.addWidget(label("Drag the gold frame in the preview to put the scrolling text anywhere; drag its corner to resize it. Each chapter keeps its own position."))
        col = self.column()
        self.lay.addWidget(self._area, 1)
        g = QGroupBox("Illustration")
        v = QVBoxLayout(g)
        self.art = label("None")
        v.addWidget(self.art)
        self.fit = QCheckBox("Allow cropping to fill the frame (off: the whole illustration is always shown, undistorted)")
        self.fit.clicked.connect(self.changed)
        v.addLayout(row(button("Choose illustration…", self.pick, True), button("Remove", self.unpick), None))
        v.addWidget(self.fit)
        col.addWidget(g)
        g = QGroupBox("Text position in this chapter")
        v = QVBoxLayout(g)
        v.addLayout(row(button("Left", lambda: self.place("left")), button("Center", lambda: self.place("center")),
                        button("Right", lambda: self.place("right")), button("Use template position", lambda: self.place("")), None))
        self.pos = label()
        v.addWidget(self.pos)
        f, self.box = QFormLayout(), {}
        for key, name in (("x", "From left"), ("y", "From top"), ("w", "Width"), ("h", "Height")):
            s = spin(0 if key in "xy" else 10, 90 if key in "xy" else 100, 1, 1, " %")
            s.valueChanged.connect(self.moved)
            f.addRow(name, s)
            self.box[key] = s
        v.addLayout(f)
        col.addWidget(g)
        g = QGroupBox("Layout template")
        v = QVBoxLayout(g)
        self.tpl = QComboBox()
        self.tpl.activated.connect(self.choose)
        v.addLayout(row(self.tpl, button("Save as new…", self.copy), button("Delete", self.delete), None))
        v.addWidget(label("Type and style changes apply to every chapter that uses this template. The text position above belongs to one chapter."))
        f, self.w = QFormLayout(), {}
        self.font_box = QFontComboBox()
        self.font_box.currentFontChanged.connect(self.changed)
        f.addRow("Typeface", self.font_box)
        self.weight = QComboBox()
        for name, n in (("Regular", 400), ("Semi-bold", 600), ("Bold", 700), ("Extra bold", 800)):
            self.weight.addItem(name, n)
        self.weight.activated.connect(self.changed)
        f.addRow("Boldness", self.weight)
        self.align = QComboBox()
        self.align.addItems(["left", "center", "right", "justify"])
        self.align.activated.connect(self.changed)
        self.hl = QComboBox()
        self.hl.addItems(["none", "word", "sentence", "paragraph"])
        self.hl.activated.connect(self.changed)
        self.hl_style = QComboBox()
        for name, key in (("Color the letters", "color"), ("Box behind", "box"), ("Color and box", "both")):
            self.hl_style.addItem(name, key)
        self.hl_style.activated.connect(self.changed)
        specs = [("font_size", "Type size", 12, 140, 1, 0, " px"), ("outline", "Letter outline", 0, 12, .5, 1, " px"), ("line_spacing", "Line spacing", .9, 3, .05, 2, ""),
                 ("para_spacing", "Paragraph spacing", 0, 4, .05, 2, " lines"), ("margin", "Margins", 0, 300, 2, 0, " px"),
                 ("shadow", "Text shadow", 0, 1, .05, 2, ""), ("shadow_blur", "Shadow softness", 0, 40, 1, 0, " px"),
                 ("panel_opacity", "Panel behind text", 0, 1, .05, 2, ""), ("fade_top", "Top fade", 0, .6, .01, 2, ""),
                 ("fade_bottom", "Bottom fade", 0, .6, .01, 2, ""), ("read_line", "Position of the spoken line", .05, .9, .05, 2, ""),
                 ("box_opacity", "Highlight box strength", 0, 1, .05, 2, ""), ("dim_past", "Dim narrated text", 0, .95, .05, 2, ""), ("smoothing", "Scroll smoothing", 0, 3, .1, 1, " s")]
        for key, name, lo, hi, step, dec, suf in specs:
            s = spin(lo, hi, step, dec, suf)
            s.valueChanged.connect(self.changed)
            f.addRow(name, s)
            self.w[key] = s
        self.w["read_line"].setToolTip("Lower values show more upcoming text")
        f.insertRow(3, "Alignment", self.align)
        f.insertRow(4, "Highlight", self.hl)
        f.insertRow(5, "Highlight style", self.hl_style)
        self.colors = {}
        for key, name in (("color", "Text colour"), ("outline_color", "Outline colour"), ("highlight_color", "Highlight colour"), ("box_color", "Highlight box colour"), ("panel_color", "Panel colour")):
            b = button("", lambda k=key: self.pick_color(k))
            f.addRow(name, b)
            self.colors[key] = b
        v.addLayout(f)
        col.addWidget(g)
        col.addStretch()

    def template(self) -> Template:
        return self.st.project.template(self.st.chapter.template)

    def place(self, side):
        if self.ready():
            t = self.st.project.layout(self.st.chapter)
            x = {"left": .06, "center": (1 - t.w) / 2, "right": .94 - t.w}.get(side)
            self.st.chapter.area = None if x is None else [min(max(0.0, x), 1 - t.w), t.y, t.w, t.h]
            self.st.touch()

    def moved(self, *_):
        if self.ready():
            x, y, w, h = (self.box[k].value() / 100 for k in "xywh")
            self.st.chapter.area = [x, y, min(w, 1 - x), min(h, 1 - y)]
            self.st.touch()

    def pick(self):
        if self.st.chapter:
            path, _ = QFileDialog.getOpenFileName(self, "Chapter illustration", str(Path.home()), IMAGES)
            if path:
                self.st.chapter.artwork = self.st.store.adopt(Path(path), "artwork")
                self.st.touch()

    def unpick(self):
        if self.st.chapter:
            self.st.chapter.artwork = ""
            self.st.touch()

    def choose(self):
        if self.ready():
            self.st.chapter.template, self.st.chapter.area = self.tpl.currentText(), None
            self.st.touch()

    def copy(self):
        if self.ready():
            name, ok = QInputDialog.getText(self, "New template", "Name")
            if ok and name.strip() and name.strip() not in [t.name for t in self.st.project.templates]:
                self.st.project.templates.append(from_dict(Template, {**to_dict(self.st.project.layout(self.st.chapter)), "name": name.strip()}))
                self.st.chapter.template, self.st.chapter.area = name.strip(), None
                self.st.touch()

    def delete(self):
        if self.ready() and len(self.st.project.templates) > 1:
            t = self.template()
            used = [c for c in self.st.project.chapters if c.template == t.name]
            others = [x for x in self.st.project.templates if x is not t]
            if QMessageBox.question(self, "Delete template", f"Delete “{t.name}”? {len(used)} chapters will use “{others[0].name}”.") == QMessageBox.Yes:
                for c in used:
                    c.template = others[0].name
                self.st.project.templates = others
                self.st.touch()

    def pick_color(self, key):
        if self.ready():
            c = QColorDialog.getColor(QColor(getattr(self.template(), key)), self)
            if c.isValid():
                setattr(self.template(), key, c.name())
                self.st.touch()

    def changed(self, *_):
        if not self.ready():
            return
        t = self.template()
        for k, s in self.w.items():
            setattr(t, k, s.value())
        t.font, t.align, t.highlight = self.font_box.currentFont().family(), self.align.currentText(), self.hl.currentText()
        t.weight, t.highlight_style = self.weight.currentData(), self.hl_style.currentData()
        t.art_fit = "cover" if self.fit.isChecked() else "contain"
        self.st.touch()

    def refresh(self):
        if not self.st.chapter:
            return
        self._loading = True
        t = self.template()
        self.art.setText(Path(self.st.chapter.artwork).name if self.st.chapter.artwork else "No illustration for this chapter yet.")
        self.tpl.clear()
        self.tpl.addItems([x.name for x in self.st.project.templates])
        self.tpl.setCurrentText(t.name)
        for k, s in self.w.items():
            s.setValue(getattr(t, k))
        where = self.st.project.layout(self.st.chapter)
        for k, s in self.box.items():
            s.setValue(getattr(where, k) * 100)
        self.pos.setText("Positioned just for this chapter." if self.st.chapter.area else f"Following the template “{t.name}”.")
        self.font_box.setCurrentFont(QFont(t.font))
        self.weight.setCurrentIndex(max(0, self.weight.findData(t.weight)))
        self.align.setCurrentText(t.align), self.hl.setCurrentText(t.highlight)
        self.hl_style.setCurrentIndex(max(0, self.hl_style.findData(t.highlight_style)))
        self.fit.setChecked(t.art_fit == "cover")
        for k, b in self.colors.items():
            c = QColor(getattr(t, k))
            b.setText(c.name())
            b.setStyleSheet(f"background: {c.name()}; color: {'#111' if c.lightness() > 120 else '#eee'};")
        self._loading = False


# ------------------------------------------------------------------ Export
class ExportPage(Page):
    title = "Export"

    def build(self):
        self.lay.addWidget(label("Export Studio", "h1"))
        col = self.column()
        self.lay.addWidget(self._area, 1)
        g = QGroupBox("Video settings")
        f = QFormLayout(g)
        self.size = QComboBox()
        for n, w, h in (("1920 × 1080 (default)", 1920, 1080), ("3840 × 2160 (4K, slower)", 3840, 2160), ("1280 × 720 (quick proof)", 1280, 720)):
            self.size.addItem(n, (w, h))
        self.fps = QComboBox()
        self.fps.addItems(["24", "30", "60"])
        self.quality = QComboBox()
        for n, crf, preset in (("High (recommended)", 18, "medium"), ("Highest, larger files", 14, "slow"), ("Quick proof", 24, "veryfast")):
            self.quality.addItem(n, (crf, preset))
        self.logo = label()
        f.addRow("Opening and closing logo", self.logo)
        f.addRow("", row(button("Choose logo…", self.pick_logo), button("Use words instead", self.no_logo), None))
        for name, w in (("Resolution", self.size), ("Frames per second", self.fps), ("Quality", self.quality)):
            w.activated.connect(self.changed)
            f.addRow(name, w)
        self.w = {}
        for key, name, lo, hi, step, dec, suf in (("title_card", "Opening card", 0, 30, .5, 1, " s"), ("end_card", "Closing card", 0, 60, .5, 1, " s"),
                                                  ("logo_size", "Logo size", .2, 1, .05, 2, ""), ("scroll_in", "Text scrolls in over", 0, 20, .5, 1, " s"), ("scroll_out", "Text scrolls away over", 0, 20, .5, 1, " s"),
                                                  ("fade", "Transitions", 0, 5, .1, 1, " s"), ("lead_in", "Pause before narration", 0, 20, .1, 1, " s"),
                                                  ("tail", "Hold after narration", 0, 30, .5, 1, " s"), ("para_gap", "Pause between paragraphs", 0, 5, .05, 2, " s"),
                                                  ("sentence_gap", "Pause between passages", 0, 3, .05, 2, " s"), ("lufs", "Loudness", -30, -9, .5, 1, " LUFS"),
                                                  ("leveling", "Even out passages", 0, 1, .1, 1, "")):
            s = spin(lo, hi, step, dec, suf)
            s.valueChanged.connect(self.changed)
            f.addRow(name, s)
            self.w[key] = s
        self.read_title = QCheckBox("Narrate and scroll this chapter's title")
        self.read_title.clicked.connect(self.changed)
        f.addRow(self.read_title)
        col.addWidget(g)
        g = QGroupBox("Export")
        v = QVBoxLayout(g)
        self.list = QListWidget()
        self.list.setMinimumHeight(170)
        v.addWidget(self.list)
        self.one = QCheckBox("Also join the ticked chapters into one video")
        v.addWidget(self.one)
        v.addLayout(row(button("Render video", self.video, True), button("30-second proof", self.proof, tip="Renders from the current preview position"), None))
        v.addLayout(row(button("WAV master", lambda: self.sound("wav")), button("MP3 audiobook", lambda: self.sound("mp3")),
                        button("Individual passages", lambda: self.sound("parts")), button("Captions and timing data", self.caps, tip="SRT, WebVTT and JSON"), None))
        v.addWidget(button("Open exports folder", self.folder))
        v.addWidget(label("Exports never replace earlier files. Projects stay fully editable after exporting."))
        col.addWidget(g)
        col.addStretch()

    def changed(self, *_):
        if not self.ready():
            return
        r = self.st.project.render
        r.width, r.height = self.size.currentData()
        r.fps = int(self.fps.currentText())
        r.crf, r.preset = self.quality.currentData()
        for k, s in self.w.items():
            setattr(r, k, s.value())
        self.st.chapter.read_title = self.read_title.isChecked()
        self.st.touch()

    def refresh(self):
        if not self.st.chapter:
            return
        self._loading = True
        r = self.st.project.render
        self.logo.setText(Path(self.st.project.logo).name if self.st.project.logo else "None: the title and author are shown as words")
        self.size.setCurrentIndex(max(0, self.size.findText(f"{r.width} ×", Qt.MatchStartsWith)))
        self.fps.setCurrentText(str(r.fps))
        self.quality.setCurrentIndex({18: 0, 14: 1, 24: 2}.get(r.crf, 0))
        for k, s in self.w.items():
            s.setValue(getattr(r, k))
        self.read_title.setChecked(self.st.chapter.read_title)
        old = {self.list.item(i).data(Qt.UserRole): self.list.item(i).checkState() for i in range(self.list.count())}
        self.list.clear()
        for c in self.st.project.chapters:
            nar = production.timeline(self.st.store, c)
            stale = sum(production.status(self.st.store, c, s) == "changed" for s in c.segments) if c.audio_source == "generated" else 0
            notes = ["no narration"] if not nar.clips else ([f"{nar.missing} passages missing"] if nar.missing else []) + \
                ([f"{stale} changed since performed"] if stale else []) + ([] if c.artwork else ["no illustration"])
            it = QListWidgetItem(c.title + ("   (" + ", ".join(notes) + ")" if notes else "   (ready)"))
            it.setData(Qt.UserRole, c.id)
            it.setFlags(Qt.ItemIsUserCheckable | Qt.ItemIsEnabled)
            it.setCheckState(old.get(c.id, Qt.Checked if c is self.st.chapter else Qt.Unchecked))
            self.list.addItem(it)
        self._loading = False

    def pick_logo(self):
        if self.st.store:
            path, _ = QFileDialog.getOpenFileName(self, "Logo", str(Path.home()), IMAGES)
            if path:
                self.st.project.logo = self.st.store.adopt(Path(path), "artwork")
                self.st.touch()

    def no_logo(self):
        if self.st.store:
            self.st.project.logo = ""
            self.st.touch()

    def ticked(self):
        ids = [self.list.item(i).data(Qt.UserRole) for i in range(self.list.count()) if self.list.item(i).checkState() == Qt.Checked]
        chapters = [c for c in self.st.project.chapters if c.id in ids]
        empty = [c.title for c in chapters if not production.timeline(self.st.store, c).clips]
        if empty or not chapters:
            self.st.tasks.failed.emit(("No narration yet for: " + ", ".join(empty)) if empty else "Tick at least one chapter.")
            return []
        gaps = [f"{c.title}: {n} passages" for c in chapters if (n := production.timeline(self.st.store, c).missing)]
        if gaps and QMessageBox.question(self, "Some passages have not been performed", "They would be silently absent from the narration:\n\n" +
                                         "\n".join(gaps) + "\n\nExport anyway?") != QMessageBox.Yes:
            return []
        return chapters

    def out(self, ch, ext) -> Path:
        return unique(self.st.store.folder / "exports" / (safe_name(ch.title) + ext))

    def _run(self, job, what):
        self.st.pause()
        self.st.player.setSource(QUrl())
        self.st._master_key = ""
        self.st.tasks.run(job, lambda paths: QMessageBox.information(self, what, "Saved in the exports folder:\n\n" + "\n".join(p.name for p in paths)))

    def tags(self, ch):
        p = self.st.project
        return {"title": f"{p.title}: {ch.title}", "artist": p.author, "album": p.title}

    def video(self, clip=None):
        chapters = [self.st.chapter] if clip else self.ticked()
        if not chapters:
            return
        st, tasks, joined = self.st, self.st.tasks, self.one.isChecked() and len(chapters) > 1 and not clip

        def job():
            out = []
            for n, ch in enumerate(chapters):
                prog = lambda f, m="", n=n: tasks.progress.emit((n + f) / len(chapters), f"{chapters[n].title}: {m}")
                nar = production.assemble(st.store, ch, lambda f, m="": prog(f * .05, m))
                comp = Composer(st.project, ch, nar, st.store.path(ch.artwork) if ch.artwork else None,
                                logo=st.store.path(st.project.logo) if st.project.logo else None)
                dst = self.out(ch, " (proof).mp4" if clip else ".mp4")
                render.render(comp, nar.path, dst, lambda f, m="": prog(.05 + .95 * f, m), tasks.cancelled,
                              *(clip or (0, None)), tags=self.tags(ch))
                out.append(dst)
            if joined:
                out.append(render.join(out, unique(st.store.folder / "exports" / f"{safe_name(st.project.title)}.mp4")))
            return out
        self._run(job, "Video finished")

    def proof(self):
        if self.st.chapter and self.st.narration().clips:
            self.video((self.st.t, self.st.t + 30))
        else:
            self.st.tasks.failed.emit("There is no narration to render yet.")

    def sound(self, kind):
        chapters = self.ticked()
        if not chapters:
            return
        st = self.st

        def job():
            out = []
            for n, ch in enumerate(chapters):
                if kind == "parts":
                    folder = unique(st.store.folder / "exports" / (safe_name(ch.title) + " passages"))
                    folder.mkdir()
                    for i, s in enumerate(production.spoken_segments(ch), 1):
                        if s.take:
                            shutil.copy2(st.store.path(s.take.file), folder / f"{i:03d} {safe_name(ch.seg_text(s))[:40].strip()}.wav")
                    out.append(folder)
                    continue
                nar = production.assemble(st.store, ch, lambda f, m="": st.tasks.progress.emit((n + f) / len(chapters), m))
                dst = self.out(ch, "." + kind)
                shutil.copy2(nar.path, dst) if kind == "wav" else audio.save_mp3(nar.path, dst, tags=self.tags(ch))
                out.append(dst)
            return out
        self._run(job, "Audio finished")

    def caps(self):
        out = []
        r = self.st.project.render if self.st.store else None
        for ch in self.ticked():
            base = self.out(ch, ".json").with_suffix("")
            out += captions.export(ch, production.timeline(self.st.store, ch), base, r.narration_at)
        if out:
            QMessageBox.information(self, "Timing data saved", "\n".join(p.name for p in out))

    def folder(self):
        if self.st.store:
            QDesktopServices.openUrl(QUrl.fromLocalFile(str(self.st.store.folder / "exports")))


PAGES = [ProjectPage, DirectPage, VoicePage, SyncPage, ComposePage, ExportPage]
