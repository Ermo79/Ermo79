"""Manuscript import. Reads text; never rewrites it."""
from __future__ import annotations

import re
from pathlib import Path

from .model import Chapter, Paragraph, Project, Segment, new_id

CHAPTER_RE = re.compile(
    r"^\s*(chapter\b|prologue\b|epilogue\b|interlude\b|foreword\b|afterword\b|"
    r"introduction\s*$|act\s+[ivxlc\d]+\b|part\s+([ivxlc\d]+|one|two|three|four|five)\b)", re.I)
BREAK_RE = re.compile(r"^\s*([*#~•⁂-]\s*){1,7}$")
BYLINE_RE = re.compile(r"^\s*by\s+(.{2,80})$", re.I)
ABBREV = re.compile(r"\b(Mr|Mrs|Ms|Dr|St|Jr|Sr|Prof|Gen|Col|Lt|Capt|Rev|Hon|vs|etc|No|[A-Z])\.$")
SENT_END = re.compile(r"[.!?…]+[”’\"')\]]*(?=\s)")


class Block:
    """One paragraph from any source format, before chapter detection."""
    def __init__(self, text, level=None, italics=None):
        self.text, self.level, self.italics = text, level, italics or []


def read_blocks(path: Path) -> list[Block]:
    path = Path(path)
    ext = path.suffix.lower()
    if ext == ".docx":
        return _docx_blocks(path)
    raw = path.read_bytes()
    for enc in ("utf-8-sig", "utf-16") if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else ("utf-8-sig", "cp1252"):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    else:
        raise ValueError("The file's text encoding could not be recognised. Save it as UTF-8.")
    if ext in (".md", ".markdown"):
        return markdown_blocks(text)
    if ext in (".txt", ""):
        return text_blocks(text)
    raise ValueError(f"Unsupported manuscript format: {ext}. Use .docx, .txt or .md.")


def _docx_blocks(path: Path) -> list[Block]:
    import docx
    out = []
    for p in docx.Document(str(path)).paragraphs:
        style = (p.style.name or "").lower() if p.style else ""
        level = 0 if style == "title" else -1 if style == "subtitle" else None
        if m := re.match(r"heading (\d)", style):
            level = int(m[1])
        text, italics = "", []
        for item in p.iter_inner_content():
            for r in getattr(item, "runs", [item]):      # hyperlinks contain runs
                if r.text and r.italic:
                    italics.append([len(text), len(text) + len(r.text)])
                text += r.text
        # Shift+Enter breaks separate lines; each becomes its own block.
        pos = 0
        for line in text.split("\n"):
            its = [[max(a, pos) - pos, min(b, pos + len(line)) - pos] for a, b in italics
                   if a < pos + len(line) and b > pos]
            out.append(Block(line, level, its))
            pos += len(line) + 1
    return out


def text_blocks(text: str) -> list[Block]:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    lines = text.split("\n")
    filled = [l for l in lines if l.strip()]
    blank_ratio = 1 - len(filled) / max(1, len(lines))
    # Hard-wrapped text uses blank lines between paragraphs; otherwise every line is one.
    wrapped = blank_ratio > 0.05 and filled and max(map(len, filled)) <= 100 and \
        sum(len(l) > 50 for l in filled) > len(filled) * 0.5
    chunks = [re.sub(r"\s*\n\s*", " ", c) for c in re.split(r"\n\s*\n", text)] if wrapped else lines
    return [Block(c) for c in chunks]


def markdown_blocks(text: str) -> list[Block]:
    out = []
    for line in text.replace("\r\n", "\n").split("\n"):
        level = None
        if m := re.match(r"^(#{1,6})\s+(.*)", line):
            level, line = len(m[1]), m[2]
        plain, italics, start, i = "", [], None, 0
        while i < len(line):
            c = line[i]
            if c == "\\" and i + 1 < len(line) and not line[i + 1].isalnum():
                plain += line[i + 1]
                i += 2
            elif c in "*_" and not BREAK_RE.match(line) and (
                    c == "*" or not (plain[-1:].isalnum() and line[i + 1:i + 2].isalnum())):
                n = 2 if line[i:i + 2] == c * 2 else 1
                if n == 1:
                    if start is None:
                        start = len(plain)
                    else:
                        italics.append([start, len(plain)])
                        start = None
                i += n
            else:
                plain += c
                i += 1
        out.append(Block(plain, level, italics))
    return out


def _clean(b: Block) -> Block:
    """Trim outer whitespace only; inner text is preserved exactly."""
    lead = len(b.text) - len(b.text.lstrip())
    text = b.text.strip()
    its = [[max(0, a - lead), min(len(text), e - lead)] for a, e in b.italics]
    return Block(text, b.level, [i for i in its if i[0] < i[1]])


def build_project(blocks: list[Block], fallback_title="Untitled") -> Project:
    blocks = [_clean(b) for b in blocks if b.text.strip()]
    named = [bool(CHAPTER_RE.match(b.text)) and len(b.text) < 120 for b in blocks]
    if not any(named):       # no "Chapter N": fall back to the most frequent heading level
        levels = [b.level for b in blocks if b.level and b.level > 0]
        if levels:
            top = max(sorted(set(levels)), key=levels.count)
            named = [b.level == top for b in blocks]
    project = Project(title=fallback_title)
    first = next((i for i, n in enumerate(named) if n), None)
    front = blocks[:first] if first is not None else []
    body_front = []
    for i, b in enumerate(front):
        if m := BYLINE_RE.match(b.text):
            project.author = m[1].strip()
        elif i == 0:
            project.title = b.text
        elif i <= 2 and not project.subtitle and len(b.text) < 160:
            project.subtitle = b.text
        else:
            body_front.append(b)
    if first is None:                        # a single short story or essay
        body = list(blocks)
        title = fallback_title
        if body and (body[0].level is not None or len(body[0].text) < 80):
            title = body.pop(0).text
        if body and (m := BYLINE_RE.match(body[0].text)):
            project.author = m[1].strip()
            body.pop(0)
        project.title = title
        project.chapters = [_chapter(title, body)]
        return project
    if body_front:
        project.chapters.append(_chapter("Front matter", body_front))
    cur_title, cur = None, []
    for b, is_ch in zip(blocks[first:], named[first:]):
        if is_ch:
            if cur_title is not None:
                project.chapters.append(_chapter(cur_title, cur))
            cur_title, cur = b.text, []
        else:
            cur.append(b)
    project.chapters.append(_chapter(cur_title, cur))
    for i, ch in enumerate(project.chapters):   # alternating composition by default
        ch.template = ("Text right", "Text left")[i % 2]
    return project


def _chapter(title: str, blocks: list[Block]) -> Chapter:
    paras = [Paragraph(title, "heading")]
    for b in blocks:
        kind = "break" if BREAK_RE.match(b.text) else "heading" if b.level and b.level > 0 else "body"
        paras.append(Paragraph(b.text, kind, b.italics))
    ch = Chapter(new_id(), title, paras)
    ch.segments = default_segments(ch)
    return ch


def import_file(path: Path) -> Project:
    return build_project(read_blocks(path), Path(path).stem)


def import_text(text: str) -> Project:
    return build_project(text_blocks(text))


# ---- segmentation -----------------------------------------------------------
def sentence_spans(text: str) -> list[tuple[int, int]]:
    """Contiguous spans covering the text; trailing space stays with its sentence."""
    spans, start = [], 0
    for m in SENT_END.finditer(text):
        if ABBREV.search(text[start:m.end()]):
            continue
        end = m.end()
        while end < len(text) and text[end].isspace():
            end += 1
        if end < len(text) and text[end].islower():   # “What?” she said
            continue
        spans.append((start, end))
        start = end
    if start < len(text):
        spans.append((start, len(text)))
    return spans


def quote_spans(text: str) -> list[tuple[int, int]]:
    spans, start = [], None
    straight = "“" not in text
    for i, c in enumerate(text):
        if start is None and (c == "“" or straight and c == '"'):
            start = i
        elif start is not None and (c == "”" or straight and c == '"'):
            spans.append((start, i + 1))
            start = None
    if start is not None:            # quotation continuing into the next paragraph
        spans.append((start, len(text)))
    return spans


def default_segments(ch: Chapter, max_chars: int = 260) -> list[Segment]:
    """Whole paragraphs where possible (better prosody), long ones cut at sentences."""
    out = []
    for pi, p in enumerate(ch.paragraphs):
        if p.kind == "break" or not re.search(r"\w", p.text):
            continue
        start = end = 0
        for a, b in sentence_spans(p.text):
            if end > start and b - start > max_chars:
                out.append(Segment(new_id(), pi, start, end))
                start = a
            end = b
        out.append(Segment(new_id(), pi, start, end))
    return out


def split_dialogue(ch: Chapter, para: int) -> int:
    """Separate quoted speech from narration so characters can have their own voices."""
    text, n = ch.paragraphs[para].text, 0
    for a, b in quote_spans(text):
        while b < len(text) and text[b].isspace():
            b += 1
        for cut in (a, b):
            for s in list(ch.segments):
                if s.para == para and s.start < cut < s.end:
                    n += ch.split(s.id, cut)
    return n


def is_dialogue(ch: Chapter, s: Segment) -> bool:
    return any(a <= s.start and s.end <= b + 1 + (len(ch.seg_text(s)) - len(ch.seg_text(s).rstrip()))
               for a, b in quote_spans(ch.paragraphs[s.para].text))
