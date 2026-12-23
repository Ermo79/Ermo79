# Technical assessment

## Hardware

The author's computer has **not been inspected yet**; development took place on a rented Linux machine with no graphics card.
Run the installer or press Project > Inspect hardware. The engine recommendation depends on that result, above all on
whether there is an NVIDIA card and how much memory it has.

## Decisions

| Decision | Reason |
|---|---|
| Python and Qt (PySide6, LGPL) | The speech models are Python. Qt supplies the interface, typography and playback in one free toolkit on every system. |
| Each engine in its own process and environment | The engines need conflicting Python and library versions. Separation also frees their memory on switching and stops a crash from taking the project with it. |
| Manuscript stored once; directions stored as positions | Directions cannot reach the page or the narration. Tests confirm the text is unchanged after editing. |
| Short passages, each with its own takes | One line can be redone without touching the rest. Changing a pause regenerates nothing. |
| PocketSphinx for timing | Small, offline, BSD licence, model included. Montreal Forced Aligner needs a separate Conda installation; WhisperX brings a multi-gigabyte PyTorch installation into the main application. |
| Whisper only as a second opinion | It can hear mistakes but would replace the author's words with its own guesses. |
| One frame-drawing module for preview and export | The approved picture is the published picture. |
| FFmpeg with libx264 | Free, and bundled through `imageio-ffmpeg` when the computer has none. |

## Measurements (4 processor cores, no graphics card, draft voice)

| Test | Result |
|---|---|
| Real eight-chapter manuscript from Google Docs | Every paragraph identical to the source |
| Word timing against known truth, 918 words | Median error 14 ms; 99% within 150 ms |
| 11-minute recording aligned as one imported file, against passage-by-passage timing | Median difference 4 ms, 95% within 31 ms, worst 1.2 s |
| Loudness meter | Agrees with FFmpeg's to 0.1 LUFS |
| 90-second 1080p video with Qwen narration | Rendered in 58 to 91 s while other work was running; -16.1 LUFS against a -16 target |

Timing was measured with a very regular synthetic voice. Expressive or human narration will be harder to align; the nine Qwen passages
in the proof of concept aligned without a flag, but there was no known truth to measure them against.

## Licences of the application's parts

PySide6: LGPL-3.0. NumPy, SoundFile, PocketSphinx: BSD. python-docx, faster-whisper: MIT. FFmpeg build: GPL, run as a separate program.
eSpeak NG: GPL-3.0, run as a separate process. EB Garamond: SIL Open Font License, `lvs/assets/fonts/OFL.txt`.
None of these restrict publishing or monetising the videos. The application itself has no licence chosen yet.
