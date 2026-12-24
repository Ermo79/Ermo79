"""Project data model.

The manuscript lives in ``Chapter.paragraphs`` and is never edited by the
application. Everything creative (directions, voices, takes) hangs off
``Segment`` objects, which only hold *character ranges* into a paragraph.
Performance directions therefore cannot leak into the published text.
"""
from __future__ import annotations

import dataclasses
import hashlib
import json
import types
import typing
import uuid
from dataclasses import dataclass, field

SCHEMA_VERSION = 1


def new_id() -> str:
    return uuid.uuid4().hex[:12]


@dataclass
class Paragraph:
    text: str
    kind: str = "body"  # heading | body | break
    italics: list[list[int]] = field(default_factory=list)


@dataclass
class Direction:
    presets: list[str] = field(default_factory=list)
    note: str = ""                    # free natural-language direction
    intensity: float = 0.5            # 0 restrained .. 1 theatrical
    rate: float = 1.0                 # speech-rate multiplier
    pause_before: float = 0.0
    pause_after: float | None = None  # None = automatic
    emphasis: list[str] = field(default_factory=list)
    gain_db: float = 0.0

    def performance_key(self) -> dict:
        """Only the parts that change the generated audio (pauses/gain do not)."""
        return {"presets": self.presets, "note": self.note, "intensity": self.intensity,
                "rate": self.rate, "emphasis": self.emphasis}


@dataclass
class WordTime:
    start: int        # char offsets, relative to the owner's text
    end: int
    t0: float
    t1: float
    para: int = 0
    conf: float = 1.0
    edited: bool = False


@dataclass
class Take:
    id: str
    file: str                 # relative to project folder
    duration: float
    engine: str
    voice: str
    key: str                  # hash of everything that produced the audio
    created: str = ""
    label: str = ""
    words: list[WordTime] = field(default_factory=list)
    aligner: str = ""
    issues: list[str] = field(default_factory=list)


@dataclass
class Segment:
    id: str
    para: int
    start: int
    end: int
    speaker: str = "Narrator"
    direction: Direction = field(default_factory=Direction)
    takes: list[Take] = field(default_factory=list)
    active: str = ""
    locked: bool = False
    suggestion: list[str] = field(default_factory=list)

    @property
    def take(self) -> Take | None:
        return next((t for t in self.takes if t.id == self.active), None)


@dataclass
class ImportedNarration:
    file: str
    duration: float
    words: list[WordTime] = field(default_factory=list)
    aligner: str = ""
    issues: list[str] = field(default_factory=list)


@dataclass
class Chapter:
    id: str
    title: str
    paragraphs: list[Paragraph] = field(default_factory=list)
    segments: list[Segment] = field(default_factory=list)
    read_title: bool = True
    artwork: str = ""
    template: str = "Text right"
    area: list[float] | None = None   # this chapter's own text box [x, y, w, h]; None = the template's
    audio_source: str = "generated"   # generated | imported
    imported: ImportedNarration | None = None

    def seg_text(self, s: Segment) -> str:
        return self.paragraphs[s.para].text[s.start:s.end]

    def fingerprint(self) -> str:
        return hashlib.sha256("\n".join(p.text for p in self.paragraphs).encode()).hexdigest()

    def index_of(self, seg_id: str) -> int:
        return next(i for i, s in enumerate(self.segments) if s.id == seg_id)

    # ---- segment surgery: ranges only, text is untouched -------------------
    def split(self, seg_id: str, offset: int) -> bool:
        """Split at an absolute paragraph offset. Locked segments refuse."""
        i = self.index_of(seg_id)
        s = self.segments[i]
        if s.locked or not s.start < offset < s.end:
            return False
        if not (self.paragraphs[s.para].text[s.start:offset].strip()
                and self.paragraphs[s.para].text[offset:s.end].strip()):
            return False
        right = Segment(new_id(), s.para, offset, s.end, s.speaker,
                        dataclasses.replace(s.direction, pause_before=0.0))
        s.end = offset
        s.direction = dataclasses.replace(s.direction, pause_after=None)
        s.active = ""             # old takes stay on disk and in the list, but
        self.segments.insert(i + 1, right)  # no longer match the shorter text
        return True

    def merge_next(self, seg_id: str) -> bool:
        i = self.index_of(seg_id)
        if i + 1 >= len(self.segments):
            return False
        a, b = self.segments[i], self.segments[i + 1]
        if a.locked or b.locked or a.para != b.para:
            return False
        a.end = b.end
        a.active = ""
        del self.segments[i + 1]
        return True

    def isolate(self, para: int, start: int, end: int) -> list[Segment]:
        """Make segment borders match a selection; return covered segments."""
        text = self.paragraphs[para].text
        while start < end and text[start].isspace():
            start += 1
        while end < len(text) and text[end].isspace():
            end += 1              # trailing space belongs to the left segment
        for cut in (start, end):
            for s in list(self.segments):
                if s.para == para and s.start < cut < s.end:
                    self.split(s.id, cut)
        return [s for s in self.segments
                if s.para == para and s.start < end and s.end > start]


@dataclass
class VoiceProfile:
    name: str
    engine: str = "draft"
    voice: str = ""
    description: str = ""     # personality / voice-design prompt
    ref_audio: str = ""       # relative path; for cloning engines
    ref_text: str = ""
    seed: int = 7
    depth: float = 0.0        # semitones; positive = deeper, larger-sounding voice


@dataclass
class Template:
    name: str
    # reading area, as fractions of the frame
    x: float = 0.54
    y: float = 0.10
    w: float = 0.40
    h: float = 0.66
    font: str = "EB Garamond"
    font_size: float = 40           # pixels at 1080p
    weight: int = 700               # 400 regular .. 800 extra bold
    color: str = "#F6EBD2"
    outline: float = 3              # pixels at 1080p around each letter; 0 = none
    outline_color: str = "#000000"
    line_spacing: float = 1.45
    para_spacing: float = 0.75      # in lines
    margin: float = 28              # pixels at 1080p
    align: str = "left"             # left | center | right | justify
    panel_color: str = "#000000"
    panel_opacity: float = 0.0
    shadow: float = 0.75
    shadow_blur: float = 5
    fade_top: float = 0.16
    fade_bottom: float = 0.20
    read_line: float = 0.40         # where the spoken line sits; lower = more upcoming text
    highlight: str = "none"         # none | word | sentence | paragraph
    highlight_style: str = "color"  # color | box | both
    highlight_color: str = "#FFD37A"
    box_color: str = "#A8740F"      # behind the spoken words
    box_opacity: float = 0.9
    dim_past: float = 0.25          # 0 = off
    smoothing: float = 0.6          # seconds
    art_fit: str = "contain"        # contain never crops or distorts


@dataclass
class RenderSettings:
    width: int = 1920
    height: int = 1080
    fps: int = 30
    crf: int = 18
    preset: str = "medium"
    audio_kbps: int = 256
    lufs: float = -16.0
    peak_db: float = -1.5
    leveling: float = 0.6           # how strongly passages are evened out
    title_card: float = 4.0         # seconds, 0 = off
    end_card: float = 5.0
    logo_size: float = 0.71         # share of the frame a cut-out logo may fill
    scroll_in: float = 3.0          # seconds for the text to rise into place before the narration
    scroll_out: float = 4.0         # seconds for the last lines to leave after it; 0 = stay put
    lead_in: float = 1.2
    tail: float = 2.0
    fade: float = 1.0
    sentence_gap: float = 0.25
    para_gap: float = 0.65

    @property
    def narration_at(self) -> float:
        """When the first word is spoken in the finished video."""
        return self.title_card + self.scroll_in + self.lead_in


@dataclass
class Project:
    title: str = "Untitled"
    subtitle: str = ""
    author: str = ""
    logo: str = ""                  # picture for the opening and closing cards, instead of words
    source: str = ""                # copy of the original file, never rewritten
    chapters: list[Chapter] = field(default_factory=list)
    voices: list[VoiceProfile] = field(default_factory=lambda: [VoiceProfile("Narrator")])
    templates: list[Template] = field(default_factory=lambda: default_templates())
    render: RenderSettings = field(default_factory=RenderSettings)
    schema: int = SCHEMA_VERSION

    def voice(self, name: str) -> VoiceProfile:
        return next((v for v in self.voices if v.name == name), self.voices[0])

    def template(self, name: str) -> Template:
        return next((t for t in self.templates if t.name == name), self.templates[0])

    def layout(self, ch: Chapter) -> Template:
        """The chapter's template, with the text box where this chapter wants it."""
        t = self.template(ch.template)
        if not ch.area:
            return t
        x, y, w, h = ch.area
        return dataclasses.replace(t, x=x, y=y, w=w, h=h)


def default_templates() -> list[Template]:
    return [Template("Text right"), Template("Text left", x=0.06)]


def performance_hash(text: str, d: Direction, v: VoiceProfile) -> str:
    blob = json.dumps([text, d.performance_key(), v.engine, v.voice, v.description,
                       v.ref_audio, v.ref_text, v.seed] + ([v.depth] if v.depth else []), sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(blob.encode()).hexdigest()[:20]


# ---- (de)serialisation ------------------------------------------------------
def to_dict(obj) -> dict:
    return dataclasses.asdict(obj)


def from_dict(tp, data):
    """Rebuild nested dataclasses; unknown keys are ignored for forward compatibility."""
    origin = typing.get_origin(tp)
    if data is None:
        return None
    if origin in (typing.Union, types.UnionType):
        return from_dict(next(a for a in typing.get_args(tp) if a is not type(None)), data)
    if origin is list:
        return [from_dict(typing.get_args(tp)[0], x) for x in data]
    if dataclasses.is_dataclass(tp):
        hints = typing.get_type_hints(tp)
        return tp(**{f.name: from_dict(hints[f.name], data[f.name])
                     for f in dataclasses.fields(tp) if f.name in data})
    return data
