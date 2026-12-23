"""Main window."""
from __future__ import annotations

import sys
from pathlib import Path

from PySide6.QtCore import QSettings, Qt
from PySide6.QtGui import QAction, QKeySequence
from PySide6.QtWidgets import (QApplication, QComboBox, QDockWidget, QHBoxLayout, QLabel, QListWidget, QMainWindow, QMessageBox,
                               QProgressBar, QPushButton, QStackedWidget, QVBoxLayout, QWidget)

from ..composer import load_fonts
from .core import STYLE, Preview, Studio, Timeline
from .pages import PAGES, DirectPage, ComposePage


class Window(QMainWindow):
    def __init__(self):
        super().__init__()
        self.st = Studio()
        self.resize(1560, 940)
        self.setWindowTitle("Literary Video Studio")
        central = QWidget()
        h = QHBoxLayout(central)
        h.setContentsMargins(0, 0, 0, 0)
        h.setSpacing(0)
        self.setCentralWidget(central)
        self.nav, self.stack = QListWidget(objectName="nav"), QStackedWidget()
        self.nav.setFixedWidth(148)
        self.pages = [P(self.st) for P in PAGES]
        for p in self.pages:
            self.nav.addItem(p.title)
            self.stack.addWidget(p)
        h.addWidget(self.nav)
        h.addWidget(self.stack, 1)

        self.preview = Preview(self.st)
        dock = QDockWidget("Preview", self)
        dock.setWidget(self.preview)
        dock.setFeatures(QDockWidget.DockWidgetMovable | QDockWidget.DockWidgetFloatable)
        self.addDockWidget(Qt.RightDockWidgetArea, dock)

        bottom = QWidget()
        v = QVBoxLayout(bottom)
        v.setContentsMargins(12, 6, 12, 6)
        bar = QHBoxLayout()
        self.play = QPushButton("Play")
        self.play.setFixedWidth(84)
        self.play.clicked.connect(self.st.toggle)
        rewind = QPushButton("To start")
        rewind.clicked.connect(lambda: self.st.seek(0))
        self.clock = QLabel("0:00 / 0:00")
        self.chapters = QComboBox()
        self.chapters.setMinimumWidth(320)
        self.chapters.activated.connect(self.st.select)
        for w in (self.play, rewind, self.clock):
            bar.addWidget(w)
        bar.addStretch()
        bar.addWidget(QLabel("Chapter"))
        bar.addWidget(self.chapters)
        v.addLayout(bar)
        self.timeline = Timeline(self.st)
        v.addWidget(self.timeline)
        dock2 = QDockWidget("Timeline", self)
        dock2.setFeatures(QDockWidget.DockWidgetMovable | QDockWidget.DockWidgetFloatable)
        dock2.setWidget(bottom)
        self.addDockWidget(Qt.BottomDockWidgetArea, dock2)
        self.setCorner(Qt.BottomRightCorner, Qt.BottomDockWidgetArea)
        self.resizeDocks([dock], [560], Qt.Horizontal)

        self.msg, self.bar, self.stop = QLabel(""), QProgressBar(maximum=1000), QPushButton("Cancel")
        self.bar.setFixedWidth(240)
        self.stop.clicked.connect(self.st.tasks.cancel)
        self.statusBar().addWidget(self.msg, 1)
        self.statusBar().addPermanentWidget(self.bar)
        self.statusBar().addPermanentWidget(self.stop)
        self._busy(False)

        m = self.menuBar().addMenu("File")
        project = self.pages[0]
        for name, key, fn in (("New from manuscript…", QKeySequence.New, project.new_file), ("Open project…", QKeySequence.Open, project.open),
                              ("Save", QKeySequence.Save, self.st.save), ("Quit", QKeySequence.Quit, self.close)):
            a = QAction(name, self, shortcut=key)
            a.triggered.connect(lambda _=False, f=fn: f())
            m.addAction(a)
        m = self.menuBar().addMenu("Edit")
        a = QAction("Undo direction change", self, shortcut=QKeySequence.Undo)
        a.triggered.connect(self.st.undo)
        m.addAction(a)
        a = QAction("Play or pause", self, shortcut="Ctrl+Space")
        a.triggered.connect(self.st.toggle)
        m.addAction(a)

        s = self.st
        s.tasks.busy.connect(self._busy)
        s.tasks.progress.connect(self._progress)
        s.tasks.failed.connect(self._failed)
        s.project_changed.connect(self._project)
        s.chapter_changed.connect(self._refresh)
        s.edited.connect(self._refresh)
        s.saved.connect(lambda: (self._title(), self.msg.setText("Saved")))
        s.time_changed.connect(self._time)
        s.playing_changed.connect(lambda on: self.play.setText("Pause" if on else "Play"))
        self.preview.area_changed.connect(self.pages[4].refresh)
        self.timeline.passage_clicked.connect(self._show)
        self.nav.currentRowChanged.connect(self._go)
        self.nav.setCurrentRow(0)

    def _go(self, i):
        self.stack.setCurrentIndex(i)
        self.preview.editing = isinstance(self.pages[i], ComposePage)
        self.pages[i].refresh()
        self.preview.refresh()

    def _show(self, seg_id):
        page = self.stack.currentWidget()
        if isinstance(page, DirectPage):
            page.show_segment(seg_id)

    def _title(self):
        if self.st.store:
            self.setWindowTitle(f"{'• ' if self.st.dirty else ''}{self.st.project.title}: Literary Video Studio")

    def _project(self):
        self.chapters.clear()
        self.chapters.addItems([c.title for c in self.st.project.chapters])
        QSettings("LiteraryVideoStudio", "LVS").setValue("last", str(self.st.store.folder))

    def _refresh(self):
        self._title()
        if self.st.chapter:
            self.chapters.setCurrentIndex(self.st.project.chapters.index(self.st.chapter))
        self.stack.currentWidget().refresh()
        self._time(self.st.t)

    def _time(self, t):
        c = self.st.composer() if self.st.chapter else None
        f = lambda x: f"{int(x) // 60}:{int(x) % 60:02d}"
        self.clock.setText(f"{f(t)} / {f(c.duration if c else 0)}")

    def _busy(self, on):
        self.bar.setVisible(on)
        self.stop.setVisible(on)
        if not on:
            self.msg.setText("")

    def _progress(self, f, m):
        self.bar.setMaximum(0 if f < 0 else 1000)
        self.bar.setValue(int(max(0, f) * 1000))
        if m:
            self.msg.setText(m)

    def _failed(self, m):
        box = QMessageBox(QMessageBox.Information, "Literary Video Studio", m.split("\n")[0][:400], parent=self)
        if "\n" in m:
            box.setDetailedText(m)
        box.exec()

    def closeEvent(self, e):
        if self.st.tasks.running:
            if QMessageBox.question(self, "Work in progress", "Stop the current task and quit? Finished passages are kept.") != QMessageBox.Yes:
                return e.ignore()
            self.st.tasks.cancel()
        if not self.pages[0]._confirm_leave() if not self.st.tasks.running else False:
            return e.ignore()
        if self.st.tasks.running and self.st.store and self.st.dirty:
            self.st.save()
        self.st.pause()
        self.st.pool.close()
        e.accept()


def main():
    app = QApplication(sys.argv)
    app.setStyle("Fusion")
    app.setStyleSheet(STYLE)
    load_fonts()
    w = Window()
    w.show()
    if len(sys.argv) > 1 and Path(sys.argv[1]).is_dir():
        w.pages[0].open(sys.argv[1])
    sys.exit(app.exec())
