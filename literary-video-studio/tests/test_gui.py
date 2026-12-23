import time

import pytest
from PySide6.QtGui import QTextCursor

from lvs.store import Store


@pytest.fixture
def win(app, store, monkeypatch):
    from lvs.gui import app as A
    w = A.Window()
    monkeypatch.setattr(w, "_failed", lambda m: pytest.fail(m))
    w.st.open(store)
    yield w
    w.st.pause()
    w.st.pool.close()


def pump(app, w=None, s=.05):
    end = time.time() + (30 if w else s)
    while time.time() < end and (not w or w.st.tasks.running):
        app.processEvents()
        time.sleep(.005)
    app.processEvents()


def test_direct_perform_lock_undo(app, win):
    win.nav.setCurrentRow(1)
    page, st = win.pages[1], win.st
    fp = st.chapter.fingerprint()
    i = page.text.toPlainText().index("Kettles boil.")
    c = page.text.textCursor()
    c.setPosition(i)
    c.setPosition(i + 13, QTextCursor.KeepAnchor)
    page.text.setTextCursor(c)
    page.chips["Deadpan"].click()
    seg = page.segs()[0]
    assert st.chapter.seg_text(seg).strip() == "Kettles boil." and seg.direction.presets == ["Deadpan"]
    page.perform()
    pump(app, win)
    page.perform(True)
    pump(app, win)
    assert len(seg.takes) == 2 and seg.active == seg.takes[1].id
    page.lock.click()
    page.chips["Amused"].click()                      # refused while locked
    assert seg.locked and seg.direction.presets == ["Deadpan"]
    st.undo()
    assert all(s.direction.presets == [] for s in st.chapter.segments)
    assert st.chapter.fingerprint() == fp


def test_every_page_opens_and_saves(app, win):
    for i in range(len(win.pages)):
        win.nav.setCurrentRow(i)
        pump(app)
    before = win.st.project.templates[0].font_size
    win.nav.setCurrentRow(4)
    win.pages[4].w["font_size"].setValue(before + 4)
    win.st.save()
    assert Store.open(win.st.store.folder).project.templates[0].font_size == before + 4


def test_text_box_moves_in_one_chapter_only(app, win):
    from PySide6.QtCore import QPoint, Qt
    from PySide6.QtTest import QTest
    win.show()
    win.nav.setCurrentRow(4)
    pump(app)
    st, page, pv = win.st, win.pages[4], win.preview
    one, two = st.project.chapters
    before, tpl = st.project.layout(two), st.project.template(one.template).x
    start = pv._area().center().toPoint()
    QTest.mousePress(pv, Qt.LeftButton, pos=start)
    QTest.mouseMove(pv, start - QPoint(round(pv._rect().width() * .3), 0))
    QTest.mouseRelease(pv, Qt.LeftButton, pos=start)
    assert one.area[0] == pytest.approx(tpl - .3, abs=.01)
    assert st.composer().x == pytest.approx(one.area[0] * 960, abs=1)        # the video follows
    assert st.project.template(one.template).x == tpl and st.project.layout(two) == before
    page.place("right")
    assert one.area[0] + one.area[2] == pytest.approx(.94)
    page.box["x"].setValue(20)
    assert one.area[0] == pytest.approx(.2)
    st.save()
    assert Store.open(st.store.folder).project.chapters[0].area == one.area
    page.place("")
    assert one.area is None
