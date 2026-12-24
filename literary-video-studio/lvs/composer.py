"""Draws video frames. The on-screen preview and the final render share this code,
so what is approved is what is published.

Scrolling text is slow, and drawing glyphs at whole pixels makes slow motion judder.
Each line is therefore rasterised at 4x vertical resolution and stored in four
quarter-pixel phases, which keeps movement smooth without softening the letters.
"""
from __future__ import annotations

import threading
from collections import OrderedDict
from pathlib import Path

import numpy as np
from PySide6.QtCore import QPointF, QRectF, Qt
from PySide6.QtGui import (QColor, QFont, QFontDatabase, QImage, QPainter, QPainterPath, QPen, QTextCharFormat, QTextLayout, QTextOption)

from .manuscript import sentence_spans
from .model import Chapter, Project, RenderSettings, Template
from .production import Narration

PHASES = 4
_fonts_loaded = False


def load_fonts():
    global _fonts_loaded
    if not _fonts_loaded:
        for f in (Path(__file__).parent / "assets" / "fonts").glob("*.ttf"):
            QFontDatabase.addApplicationFont(str(f))
        _fonts_loaded = True


def image_array(img: QImage) -> np.ndarray:
    """H x W x 3 uint8 copy."""
    img = img.convertToFormat(QImage.Format.Format_RGB888)
    a = np.frombuffer(img.constBits(), np.uint8).reshape(img.height(), img.bytesPerLine())
    return a[:, :img.width() * 3].reshape(img.height(), img.width(), 3).copy()


def u16(text: str, i: int) -> int:
    """Python counts characters, Qt counts UTF-16 units; they differ after an emoji."""
    return i + sum(ord(c) > 0xFFFF for c in text[:i])


def rgb(c: str) -> np.ndarray:
    q = QColor(c)
    return np.array([q.red(), q.green(), q.blue()], np.float32)


def pchip(x: np.ndarray, y: np.ndarray, q: np.ndarray) -> np.ndarray:
    """Monotone cubic interpolation: smooth, and never scrolls backwards."""
    h, d = np.diff(x), np.diff(y) / np.diff(x)
    m = np.zeros(len(x))
    ok = d[:-1] * d[1:] > 0
    w1, w2 = 2 * h[1:] + h[:-1], h[1:] + 2 * h[:-1]
    with np.errstate(divide="ignore", invalid="ignore"):
        m[1:-1] = np.where(ok, (w1 + w2) / (w1 / d[:-1] + w2 / d[1:]), 0)
    i = np.clip(np.searchsorted(x, q, "right") - 1, 0, len(h) - 1)
    t = np.clip((q - x[i]) / h[i], 0, 1)
    return (y[i] * (1 + 2 * t) * (1 - t) ** 2 + h[i] * m[i] * t * (1 - t) ** 2
            + y[i + 1] * t * t * (3 - 2 * t) + h[i] * m[i + 1] * t * t * (t - 1))


def _blur(a: np.ndarray, r: int) -> np.ndarray:
    if r < 1:
        return a
    for axis in (0, 1):
        for _ in range(2):
            pad = np.pad(a, [(r + 1, r) if i == axis else (0, 0) for i in (0, 1)])
            c = np.cumsum(pad, axis=axis, dtype=np.float32)
            n = c.shape[axis]
            a = (np.take(c, range(2 * r + 1, n), axis) - np.take(c, range(0, n - 2 * r - 1), axis)) / (2 * r + 1)
    return a


class Line:
    __slots__ = ("para", "top", "height", "layout", "index", "words", "spans", "x0")


class Scroller:
    """The manuscript laid out in a reading area, and its motion over time."""

    def __init__(self, ch: Chapter, nar: Narration, tpl: Template, w: int, h: int, scale: float, fps: int):
        load_fonts()
        self.tpl, self.w, self.h, self.scale, self.fps = tpl, w, h, scale, fps
        self.margin = tpl.margin * scale
        self.width = max(40.0, w - 2 * self.margin)
        self.lines: list[Line] = []
        self._cache: OrderedDict = OrderedDict()
        self._lock = threading.Lock()
        by_para: dict[int, list] = {}
        for i, word in enumerate(nar.words):
            by_para.setdefault(word.para, []).append((i, word))
        self.t0 = np.array([x.t0 for x in nar.words], np.float32)
        self.t1 = np.array([x.t1 for x in nar.words], np.float32)
        self.sent, self.para = np.zeros(len(self.t0), int), np.array([x.para for x in nar.words], int)
        self._layout(ch, by_para)
        self._motion(nar)

    def _font(self, heading=False) -> QFont:
        f = QFont(self.tpl.font)
        f.setPixelSize(max(6, round(self.tpl.font_size * self.scale * (1.22 if heading else 1))))
        f.setHintingPreference(QFont.HintingPreference.PreferNoHinting)
        f.setStyleStrategy(QFont.StyleStrategy.PreferAntialias)
        f.setWeight(QFont.Weight(min(800, self.tpl.weight + (100 if heading else 0))))
        return f

    def _layout(self, ch, by_para):
        step = self.tpl.font_size * self.scale * self.tpl.line_spacing
        align = {"left": Qt.AlignLeft, "center": Qt.AlignHCenter, "right": Qt.AlignRight,
                 "justify": Qt.AlignJustify}[self.tpl.align]
        y, sentence_id = 0.0, 0
        for pi, p in enumerate(ch.paragraphs):
            if pi == 0 and not ch.read_title or not p.text:
                continue
            heading = p.kind == "heading"
            lay = QTextLayout(p.text, self._font(heading))
            opt = QTextOption(Qt.AlignHCenter if p.kind == "break" else align)
            opt.setWrapMode(QTextOption.WrapMode.WrapAtWordBoundaryOrAnywhere)
            lay.setTextOption(opt)
            formats = []
            for a, b in p.italics:
                r = QTextLayout.FormatRange()
                r.start, r.length = u16(p.text, a), u16(p.text, b) - u16(p.text, a)
                fmt = QTextCharFormat()
                fmt.setFontItalic(True)
                r.format = fmt
                formats.append(r)
            lay.setFormats(formats)
            lay.beginLayout()
            made = []
            while (tl := lay.createLine()).isValid():
                tl.setLineWidth(self.width)
                tl.setPosition(QPointF(0, 0))
                made.append(tl)
            lay.endLayout()
            words = by_para.get(pi, [])
            at = {i: (u16(p.text, wd.start), u16(p.text, wd.end)) for i, wd in words}
            for a, b in sentence_spans(p.text):
                for i, wd in words:
                    if a <= wd.start < b:
                        self.sent[i] = sentence_id
                sentence_id += 1
            for k, tl in enumerate(made):
                ln = Line()
                s, e = tl.textStart(), tl.textStart() + tl.textLength()
                ln.para, ln.top, ln.height, ln.layout, ln.index = pi, y, step * (1.12 if heading else 1), lay, k
                # A hyphenated word can span two lines; keep the part on this one.
                here = [(i, max(a, s), min(b, e)) for i, (a, b) in at.items() if a < e and b > s]
                ln.words = np.array([i for i, *_ in here], int)
                ln.spans = [(tl.cursorToX(a)[0], tl.cursorToX(b)[0]) for _, a, b in here]
                self.lines.append(ln)
                y += ln.height
            y += self.tpl.para_spacing * step
        self.total = y
        self.tops = np.array([l.top for l in self.lines])

    def _motion(self, nar):
        ts, ys = [], []
        for ln in self.lines:
            if len(ln.words):
                a, b = self.t0[ln.words[0]], self.t1[ln.words[-1]]
                if not ts or a > ts[-1] + .02:
                    ts.append(float(a)), ys.append(ln.top)
                if b > ts[-1] + .02:
                    ts.append(float(b)), ys.append(ln.top + ln.height)
        rate = max(self.fps, 30)
        q = np.arange(0, max(nar.duration, .1) + 1, 1 / rate)
        if len(ts) < 2:
            self.curve, self.rate = np.zeros(len(q)), rate
            return
        x, y = np.array(ts), np.maximum.accumulate(np.array(ys))
        curve = np.where(q < x[0], y[0], np.where(q > x[-1], y[-1], pchip(x, y, q)))
        sigma = self.tpl.smoothing * rate / 2
        if sigma >= 1:
            r = int(sigma * 3)
            k = np.exp(-.5 * (np.arange(-r, r + 1) / sigma) ** 2)
            curve = np.convolve(np.pad(curve, r, mode="edge"), k / k.sum(), "valid")
        self.curve, self.rate = curve, rate

    def offset(self, t: float) -> float:
        """Document position (pixels) of the reading line at time t."""
        return float(np.interp(t * self.rate, np.arange(len(self.curve)), self.curve))

    def _tile(self, li: int):
        with self._lock:                 # frames are drawn from several threads
            return self._make_tile(li)

    def _make_tile(self, li: int):
        """(glyph masks[phase], outline masks[phase] or None, shadow, pad) for a line."""
        if li in self._cache:
            self._cache.move_to_end(li)
            return self._cache[li]
        ln = self.lines[li]
        tl = ln.layout.lineAt(ln.index)
        pad = int(np.ceil(max(self.tpl.font_size * .5, self.tpl.shadow_blur * 3) * self.scale)) + 2
        hh = int(np.ceil(ln.height)) + 2 * pad
        masks = self._phases(ln, tl, hh, pad, 0)
        rim = self._phases(ln, tl, hh, pad, self.tpl.outline * self.scale) if self.tpl.outline > 0 else None
        shadow = None
        if self.tpl.shadow > 0:
            d = max(1, round(1.5 * self.scale))
            blurred = _blur((rim or masks)[0], max(0, round(self.tpl.shadow_blur * self.scale / 2)))
            soft = np.clip(blurred * 1.9, 0, 1) * self.tpl.shadow
            shadow = np.zeros_like(soft)
            shadow[d:, d:] = soft[:-d, :-d]
        self._cache[li] = (masks, rim, shadow, pad)
        if len(self._cache) > 60:
            self._cache.popitem(last=False)
        return self._cache[li]

    def _phases(self, ln, tl, hh, pad, outline) -> list[np.ndarray]:
        """Coverage of the letters (grown by ``outline`` pixels) at each quarter-pixel."""
        img = QImage(self.w, hh * PHASES, QImage.Format.Format_ARGB32_Premultiplied)
        img.fill(0)
        qp = QPainter(img)
        qp.setRenderHints(QPainter.RenderHint.Antialiasing | QPainter.RenderHint.TextAntialiasing)
        qp.scale(1, PHASES)
        qp.setPen(QColor("white"))
        at = QPointF(self.margin, pad + (ln.height - tl.height()) / 2)
        if outline:
            path = QPainterPath()
            for run in tl.glyphRuns():
                font = run.rawFont()
                for g, pos in zip(run.glyphIndexes(), run.positions()):
                    path.addPath(font.pathForGlyph(g).translated(pos + at))
            qp.setBrush(QColor("white"))
            qp.setPen(QPen(QColor("white"), 2 * outline, Qt.SolidLine, Qt.RoundCap, Qt.RoundJoin))
            qp.drawPath(path)
        else:
            tl.draw(qp, at)
        qp.end()
        a = np.frombuffer(img.constBits(), np.uint8).reshape(hh * PHASES, img.bytesPerLine() // 4, 4)[:, :self.w, 3]
        fine = np.pad(a.astype(np.float32) / 255, ((PHASES, 0), (0, 0)))
        # phase k: the line shifted down by k quarter-pixels
        return [fine[PHASES - k:][:hh * PHASES].reshape(hh, PHASES, self.w).mean(1) for k in range(PHASES)]

    def _activity(self, t: float) -> tuple[np.ndarray, np.ndarray]:
        """Per word: highlight 0..1 and already-spoken 0..1, both eased."""
        ease = .14
        def window(a, b):
            return np.clip((t - a) / ease + .5, 0, 1) * np.clip((b - t) / ease + .5, 0, 1)
        mode, n = self.tpl.highlight, len(self.t0)
        past = np.clip((t - self.t1) / .5, 0, 1)
        if not n or mode == "none":
            return np.zeros(n, np.float32), past
        if mode == "word":
            return window(self.t0, np.maximum(self.t1, self.t0 + .12)), past
        group = self.sent if mode == "sentence" else self.para
        cur = group[max(0, np.searchsorted(self.t0, t + .07, "right") - 1)]
        idx = np.flatnonzero(group == cur)
        act = np.zeros(n, np.float32)
        nxt = self.t0[idx[-1] + 1] if idx[-1] + 1 < n else self.t1[-1] + .5
        act[idx] = window(self.t0[idx[0]], nxt)
        return act, np.where(group == cur, 0, past)

    def _boxes(self, area, li, y, active):
        """Rounded boxes behind the highlighted words of one line, at sub-pixel positions."""
        ln, tpl = self.lines[li], self.tpl
        if not len(ln.words):
            return
        tl = ln.layout.lineAt(ln.index)
        em = ln.layout.font().pixelSize()
        base = y + (ln.height - tl.height()) / 2 + tl.ascent()
        top, bottom, side, r = base - .86 * em, base + .34 * em, .13 * em, .16 * em
        items = [(xa, xb, active[i]) for i, (xa, xb) in zip(ln.words, ln.spans)]
        if tpl.highlight != "word":             # one box per line, not one per word
            on = [x for x in items if x[2] > 0]
            items = [(on[0][0], on[-1][1], max(x[2] for x in on))] if on else []
        color = rgb(tpl.box_color)
        for xa, xb, a in items:
            if a <= 0:
                continue
            x0, x1 = self.margin + xa - side, self.margin + xb + side
            r0, r1 = max(0, int(top) - 1), min(self.h, int(bottom) + 3)
            c0, c1 = max(0, int(x0) - 1), min(self.w, int(x1) + 3)
            if r1 <= r0 or c1 <= c0:
                continue
            dy = np.abs(np.arange(r0, r1) + .5 - (top + bottom) / 2) - ((bottom - top) / 2 - r)
            dx = np.abs(np.arange(c0, c1) + .5 - (x0 + x1) / 2) - ((x1 - x0) / 2 - r)
            dy, dx = dy[:, None], dx[None]
            dist = np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) + np.minimum(np.maximum(dx, dy), 0) - r
            cover = (np.clip(.5 - dist, 0, 1) * tpl.box_opacity * a).astype(np.float32)[..., None]
            region = area[r0:r1, c0:c1]
            region += (color - region) * cover

    def draw(self, area: np.ndarray, t: float, travel: float = 0) -> np.ndarray:
        """Composite text over ``area`` (float32 H x W x 3) and return it."""
        base, area = area, area.copy()
        tpl, h = self.tpl, self.h
        shift = h * tpl.read_line - self.offset(t) + travel
        color = rgb(tpl.color)
        hot = color if tpl.highlight_style == "box" else rgb(tpl.highlight_color)
        active, past = self._activity(t)
        first = max(0, np.searchsorted(self.tops, -shift - 4 * tpl.font_size * self.scale) - 1)
        visible = []
        for li in range(first, len(self.lines)):
            y = self.lines[li].top + shift
            if y > h + 60 * self.scale:
                break
            masks, rim, shadow, pad = self._tile(li)
            q = int(np.floor((y - pad) * PHASES + .5))
            top, phase = divmod(q, PHASES)
            s0, s1 = max(0, -top), min(masks[0].shape[0], h - top)
            if s1 > s0:
                visible.append((li, masks[phase], rim and rim[phase], shadow, top, s0, s1))
        for _, _, _, shadow, top, s0, s1 in visible:    # all shadows under all letters
            if shadow is not None:
                area[top + s0:top + s1] *= (1 - shadow[s0:s1])[..., None]
        if tpl.highlight != "none" and tpl.highlight_style != "color":
            for li, _, _, _, _, _, _ in visible:
                self._boxes(area, li, self.lines[li].top + shift, active)
        edge = rgb(tpl.outline_color)
        for _, _, rim, _, top, s0, s1 in visible:
            if rim is not None:
                region = area[top + s0:top + s1]
                region += (edge - region) * rim[s0:s1][..., None]
        for li, mask, _, _, top, s0, s1 in visible:
            ln = self.lines[li]
            col = np.broadcast_to(color, (self.w, 3)).copy()
            op = np.ones(self.w, np.float32)
            for n, (i, (xa, xb)) in enumerate(zip(ln.words, ln.spans)):
                a = 0 if n == 0 else int(self.margin + xa - 1)
                b = self.w if n == len(ln.words) - 1 else int(self.margin + ln.spans[n + 1][0] - 1)
                op[a:b] = 1 - tpl.dim_past * past[i]
                if active[i] > 0:
                    col[a:b] = color + (hot - color) * active[i]
                    op[a:b] = np.maximum(op[a:b], active[i])
            m = (mask[s0:s1] * op)[..., None]
            region = area[top + s0:top + s1]
            region += (col - region) * m
        yy = (np.arange(h) + .5) / h
        fade = np.ones(h, np.float32)
        if tpl.fade_top > 0:
            fade *= np.clip(yy / tpl.fade_top, 0, 1)
        if tpl.fade_bottom > 0:
            fade *= np.clip((1 - yy) / tpl.fade_bottom, 0, 1)
        fade = (fade * fade * (3 - 2 * fade))[:, None, None]
        return base + (area - base) * fade


class Composer:
    """Complete frames for one chapter: title card, performance, credits."""

    def __init__(self, project: Project, ch: Chapter, nar: Narration, artwork: Path | None,
                 width: int | None = None, height: int | None = None, fps: int | None = None, logo: Path | None = None):
        load_fonts()
        r: RenderSettings = project.render
        self.r, self.nar = r, nar
        self.w, self.h, self.fps = width or r.width, height or r.height, fps or r.fps
        self.scale = self.h / 1080
        tpl = self.tpl = project.layout(ch)
        self.stage = self._artwork(artwork, tpl)
        self.x, self.y = round(np.clip(tpl.x, 0, .95) * self.w), round(np.clip(tpl.y, 0, .95) * self.h)
        aw = max(40, min(self.w - self.x, round(tpl.w * self.w)))
        ah = max(40, min(self.h - self.y, round(tpl.h * self.h)))
        self.scroll = Scroller(ch, nar, tpl, aw, ah, self.scale, self.fps)
        if tpl.panel_opacity > 0:
            panel = self.stage[self.y:self.y + ah, self.x:self.x + aw]
            panel[:] = (panel * (1 - tpl.panel_opacity) + rgb(tpl.panel_color) * tpl.panel_opacity).round()
        self.base = self.stage[self.y:self.y + ah, self.x:self.x + aw].astype(np.float32)
        self.title = self._card([(project.title, 84, True), (project.subtitle, 38, False), ("", 30, False),
                                 (ch.title, 54, False), (f"By {project.author}" if project.author else "", 36, False)]) if r.title_card else None
        self.credits = self._card([(project.title, 60, True), (ch.title, 40, False), ("", 30, False),
                                   (f"Written by {project.author}" if project.author else "", 40, False)]) if r.end_card else None
        if logo:
            card = self._logo(logo)
            self.title, self.credits = card if r.title_card else None, card if r.end_card else None
        self.start = r.title_card                    # when the artwork is on screen
        self.narration_at = r.narration_at
        self.leave = self.narration_at + nar.duration + r.tail     # when the last lines start to go
        self.stop = self.leave + r.scroll_out
        self.duration = self.stop + r.end_card
        self.frames = int(np.ceil(self.duration * self.fps))

    def _artwork(self, path, tpl) -> np.ndarray:
        img = QImage(self.w, self.h, QImage.Format.Format_RGB888)
        img.fill(QColor("#120b0a"))
        art = QImage(str(path)) if path else QImage()
        if path and art.isNull():
            raise ValueError(f"The artwork could not be read: {Path(path).name}")
        if not art.isNull():
            mode = Qt.KeepAspectRatioByExpanding if tpl.art_fit == "cover" else Qt.KeepAspectRatio
            size = art.size().scaled(self.w, self.h, mode)
            # A size within a pixel or two of the frame is rounding, not a different shape.
            if abs(size.width() - self.w) <= 2 and abs(size.height() - self.h) <= 2:
                size.setWidth(self.w), size.setHeight(self.h)
            art = art.scaled(size, Qt.IgnoreAspectRatio, Qt.SmoothTransformation)
            qp = QPainter(img)
            qp.drawImage((self.w - art.width()) // 2, (self.h - art.height()) // 2, art)
            qp.end()
        return image_array(img)

    def _logo(self, path) -> np.ndarray:
        """The whole logo on black. A glow that runs to the picture's side edges melts into
        the black over the outermost few percent, so no edge shows."""
        art = QImage(str(path))
        if art.isNull():
            raise ValueError(f"The logo could not be read: {Path(path).name}")
        img = QImage(self.w, self.h, QImage.Format.Format_RGB888)
        img.fill(QColor("black"))
        # A cut-out logo gets some air around it; a full picture fills the frame.
        px = art.convertToFormat(QImage.Format.Format_RGBA8888)
        alpha = np.frombuffer(px.constBits(), np.uint8).reshape(px.height(), px.bytesPerLine() // 4, 4)[:, :px.width(), 3]
        cutout = max(alpha[0].max(), alpha[-1].max(), alpha[:, 0].max(), alpha[:, -1].max()) < 40
        room = self.r.logo_size if cutout else 1
        art = art.scaled(round(self.w * room), round(self.h * room), Qt.KeepAspectRatio, Qt.SmoothTransformation)
        x, y = (self.w - art.width()) // 2, (self.h - art.height()) // 2
        qp = QPainter(img)
        qp.drawImage(x, y, art)
        qp.end()
        out = image_array(img).astype(np.float32)
        for gap, size, axis in ((x, art.width(), 1), (y, art.height(), 0)):
            if gap > 0 and not cutout:
                n = max(1, round(size * .05))
                k = np.clip((np.arange(size) + .5) / n, 0, 1)
                k = np.minimum(k, k[::-1])
                k = k * k * (3 - 2 * k)
                view = out[:, gap:gap + size] if axis else out[gap:gap + size]
                view *= k[None, :, None] if axis else k[:, None, None]
        return (out + .5).astype(np.uint8)

    def _travel(self, t: float) -> float:
        """Pixels the text sits below (+) or above (-) its place while entering or leaving."""
        s, r = self.scroll, self.r
        if r.scroll_in > 0 and t < self.start + r.scroll_in:
            k = np.clip((t - self.start) / r.scroll_in, 0, 1)
            below = s.h * (1 - self.tpl.read_line) + s.offset(0) + 8 * self.scale
            return float(below * (1 - k * k * (3 - 2 * k)))
        if r.scroll_out > 0 and t > self.leave:
            k = np.clip((t - self.leave) / r.scroll_out, 0, 1)
            above = s.h * self.tpl.read_line + s.total - s.offset(self.nar.duration) + 8 * self.scale
            return float(-above * k * k * (3 - 2 * k))
        return 0.0

    def _card(self, lines) -> np.ndarray:
        img = QImage(self.w, self.h, QImage.Format.Format_RGB888)
        img.fill(QColor("#120b0a"))
        qp = QPainter(img)
        qp.setRenderHints(QPainter.RenderHint.Antialiasing | QPainter.RenderHint.TextAntialiasing)
        qp.setPen(QColor(self.tpl.color))
        blocks = []
        for text, size, bold in lines:
            f = QFont(self.tpl.font)
            f.setPixelSize(max(6, round(size * self.scale)))
            f.setWeight(QFont.Weight.DemiBold if bold else QFont.Weight.Normal)
            qp.setFont(f)
            box = qp.boundingRect(QRectF(0, 0, self.w * .8, self.h), Qt.AlignHCenter | Qt.TextWordWrap, text)
            blocks.append((text, f, box.height() if text else size * self.scale))
        y = (self.h - sum(b[2] for b in blocks)) / 2
        for text, f, hh in blocks:
            if text:
                qp.setFont(f)
                qp.drawText(QRectF(self.w * .1, y, self.w * .8, hh + 4), Qt.AlignHCenter | Qt.TextWordWrap, text)
            y += hh
        qp.end()
        return image_array(img)

    def _stage_at(self, t: float) -> np.ndarray:
        area = self.scroll.draw(self.base, t - self.narration_at, self._travel(t))
        out = self.stage.copy()
        h, w = area.shape[:2]
        out[self.y:self.y + h, self.x:self.x + w] = np.clip(area + .5, 0, 255).astype(np.uint8)
        return out

    def frame(self, t: float) -> np.ndarray:
        """H x W x 3 uint8 at time t of the finished video."""
        fade = max(.001, self.r.fade)
        black = np.zeros((), np.float32)

        def mix(a, b, k):
            k = np.clip(k, 0, 1)
            k = k * k * (3 - 2 * k)
            return np.clip(a * (1 - k) + b * k + .5, 0, 255).astype(np.uint8)
        if t < self.start:
            if self.start - t < fade:
                return mix(self.title.astype(np.float32), self._stage_at(t), 1 - (self.start - t) / fade)
            return self.title if t >= fade else mix(black, self.title, t / fade)
        if t < fade and self.title is None:
            return mix(black, self._stage_at(t), t / fade)
        if t < self.stop - (0 if self.credits is not None else fade):
            return self._stage_at(t)
        if self.credits is None:
            return mix(black, self._stage_at(t), (self.duration - t) / fade)
        if t - self.stop < fade:
            return mix(self._stage_at(t).astype(np.float32), self.credits, (t - self.stop) / fade)
        return self.credits if self.duration - t > fade else mix(black, self.credits, (self.duration - t) / fade)
