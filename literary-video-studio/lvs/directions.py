"""Performance directions, and their translation into what each engine understands.

A direction travels to an engine through a separate channel (an instruction, an
emotion vector, numeric controls). It is never concatenated with the spoken text.
"""
from __future__ import annotations

import re

from .model import Direction

# name: (natural-language instruction, IndexTTS2 emotion vector, liveliness -1..1)
# vector order: happy, angry, sad, afraid, disgusted, melancholic, surprised, calm
PRESETS: dict[str, tuple[str, list[float], float]] = {
    "Conversational": ("relaxed and conversational, as if chatting with a friend", [.1, 0, 0, 0, 0, 0, 0, .4], 0),
    "Sarcastic": ("dry and sarcastic, with exaggerated mock sincerity and drawn-out stressed words", [.15, .1, 0, 0, .4, 0, 0, 0], .3),
    "Amused": ("amused, with a smile in the voice and laughter held just below the surface", [.6, 0, 0, 0, 0, 0, .1, 0], .3),
    "Exasperated": ("exasperated, at the end of one's patience, with an audible sigh of frustration", [0, .5, 0, 0, .3, 0, 0, 0], .5),
    "Confused": ("confused and hesitant, with a questioning, uncertain rise in pitch", [0, 0, 0, .15, 0, 0, .5, 0], .1),
    "Dramatic": ("dramatic, with wide dynamic range and weighty emphasis", [0, .2, .1, .2, 0, 0, .3, 0], .7),
    "Suspenseful": ("suspenseful, hushed and tense, building slowly", [0, 0, 0, .5, 0, .1, 0, .1], -.1),
    "Condescending": ("condescending, slow and over-patient, looking down on the listener", [0, .1, 0, 0, .5, 0, 0, .1], .1),
    "Excited": ("excited, fast and bright, with high energy", [.8, 0, 0, 0, 0, 0, .3, 0], .8),
    "Melancholy": ("melancholy, soft, slow and wistful", [0, 0, .3, 0, 0, .7, 0, 0], -.3),
    "Incredulous": ("incredulous, in open disbelief, pitch rising sharply", [0, .1, 0, 0, .1, 0, .8, 0], .5),
    "Deadpan": ("completely deadpan, flat and matter-of-fact, showing no awareness of being funny", [0, 0, 0, 0, 0, 0, 0, .8], -.6),
    "Whispered": ("whispered, breathy and close to the microphone", [0, 0, 0, .2, 0, 0, 0, .3], -.5),
    "Emphatic": ("emphatic and forceful, landing firmly on the key words", [0, .4, 0, 0, 0, 0, .1, 0], .5),
    "Theatrical": ("grandly theatrical, projecting to the back row like a stage performer", [.4, .1, 0, 0, 0, 0, .3, 0], .9),
}


def _degree(x: float) -> str:
    return ("very subtly" if x < .2 else "with restraint" if x < .4 else
            "clearly" if x < .65 else "strongly" if x < .85 else "to a theatrical extreme")


def to_instruction(d: Direction) -> str:
    """Natural-language instruction for engines that accept one."""
    parts = []
    if d.presets:
        parts.append("Speak " + "; also ".join(PRESETS[p][0] for p in d.presets if p in PRESETS) +
                     f". Express this {_degree(d.intensity)}.")
    if d.note.strip():
        parts.append(d.note.strip().rstrip(".") + ".")
    if d.emphasis:
        parts.append("Stress the words " + ", ".join(f"'{w}'" for w in d.emphasis) + ".")
    if abs(d.rate - 1) > .04:
        parts.append(f"Speak {'faster' if d.rate > 1 else 'slower'} than usual.")
    return " ".join(parts)


def to_emotion_vector(d: Direction) -> list[float] | None:
    known = [PRESETS[p][1] for p in d.presets if p in PRESETS]
    if not known:
        return None
    vec = [sum(col) / len(known) for col in zip(*known)]
    k = .4 + 1.2 * d.intensity
    vec = [min(1.0, v * k) for v in vec]
    total = sum(vec)
    return [round(v * min(1, .8 / total) if total else 0, 3) for v in vec]


def to_expressiveness(d: Direction) -> float:
    """0..1 liveliness for engines with a single expressiveness control."""
    known = [PRESETS[p][2] for p in d.presets if p in PRESETS]
    base = sum(known) / len(known) if known else 0
    return round(max(0., min(1., .5 + base * .5 * (.4 + 1.2 * d.intensity) + (0 if known else (d.intensity - .5) * .5))), 3)


def compile_request(d: Direction) -> dict:
    return {"instruct": to_instruction(d), "emotion": to_emotion_vector(d),
            "expressiveness": to_expressiveness(d), "rate": d.rate}


def ignored_controls(d: Direction, supports: list[str]) -> list[str]:
    """Tell the director plainly what the chosen engine cannot act on."""
    out = []
    if d.note.strip() and "instruct" not in supports:
        out.append("written direction")
    if d.presets and not {"instruct", "emotion", "expressiveness"} & set(supports):
        out.append("emotion presets")
    if d.emphasis and "instruct" not in supports:
        out.append("word emphasis")
    return out


# ---- suggestions: transparent rules, always subject to approval --------------
_CUES = [
    (r"\b(whisper|murmur|mutter|under (his|her|my|their) breath|hiss)", "Whispered"),
    (r"\b(shout|yell|bark|bellow|snap|demand|roar)", "Emphatic"),
    (r"\b(declar|announc|proclaim|triumphant|ladies and gentlemen)", "Theatrical"),
    (r"\b(sigh|groan|for heaven's sake|good lord|honestly)", "Exasperated"),
    (r"\b(laugh|chuckl|giggl|grin|smil|beam)", "Amused"),
    (r"\b(perplex|puzzl|confus|bewilder|frown)", "Confused"),
    (r"\b(gasp|incredul|disbelie|stunned|you can't be serious)", "Incredulous"),
    (r"\b(exclaim|cried|cheer|squeal|thrill)", "Excited"),
    (r"\b(darling|my dear|clearly you|you clearly)", "Condescending"),
    (r"\b(naturally|perfectly respectable|remarkably|as it turned out|technically|respectfully)", "Deadpan"),
    (r"\b(dimmed?|darkness|silence fell|shadow|somewhere behind|slowly turned)", "Suspenseful"),
    (r"\b(grief|wept|tears|funeral|lonely|wistful)", "Melancholy"),
]


def suggest(text: str, following: str = "") -> list[str]:
    """Up to two presets, from the passage and the attribution that follows it."""
    found = []
    probe = (text + " " + following[:60]).lower()
    for pattern, name in _CUES:
        if re.search(pattern, probe) and name not in found:
            found.append(name)
    if not found:
        if re.search(r"[?!]{2,}|\?”?\s*$", text) and len(text) < 40:
            found.append("Incredulous")
        elif text.rstrip(" ”").endswith("!"):
            found.append("Excited")
    return found[:2]
