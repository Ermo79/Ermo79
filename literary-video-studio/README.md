# Literary Video Studio

A desktop application that turns a manuscript into a performed, illustrated video:
the author's text scrolls in time with directed narration over stationary artwork.
It runs on your own computer, needs no account, and has no paid parts.

## Install

**Windows:** double-click `Install (Windows).bat`, then `Start (Windows).bat`.
**macOS or Linux:** run `./install.sh`, then `./start.sh`.

The installer fetches a private copy of Python and the libraries into this folder, then
prints your hardware and which speech engines suit it. You do not need to install Python or FFmpeg.
The scripts have been tested on Linux; the Windows and macOS routes have not yet been run on a real machine.

## Making a chapter

1. **Project:** New from manuscript. Word, text and Markdown files work. From Google Docs, choose File > Download > Microsoft Word.
2. **Voice Studio:** install an engine, compare engines on the audition sheet, and choose the narrator.
3. **Manuscript:** click or drag across words, choose a direction, and press Perform. Lock the takes you approve.
4. **Voice Studio:** Perform what is missing or changed. Locked and unchanged passages are never regenerated.
5. **Synchronization:** review flagged passages; drag a word's line to correct its timing. A finished MP3 or WAV can be imported here instead of generating one.
6. **Composition:** choose the illustration and drag the text box where you want it, or press Left, Center or Right. Each chapter keeps its own position.
7. **Export:** render a 30-second proof, then the full chapter.

## What works today

| Area | Status |
|---|---|
| Import (.docx, .txt, .md, paste), chapters, italics, verbatim text | Implemented, tested |
| Directions, free-form notes, pauses, emphasis, character voices, takes, locking, undo | Implemented, tested |
| Word-level alignment, manual correction, imported recordings | Implemented, tested |
| Loudness, limiting, silence detection, WAV, MP3 and per-passage export | Implemented, tested |
| Synchronized scrolling, highlighting, templates, logo or worded opening and closing cards, text that scrolls in and away | Implemented, tested |
| H.264/AAC 1080p export, batch rendering, joining chapters | Implemented, tested |
| Autosave, recovery, backups, protected originals | Implemented, tested |
| Draft voice (eSpeak NG) | Implemented; for timing only, not publication |
| Kokoro, Qwen3-TTS, Chatterbox | Working on processor; graphics-card use not yet tested |
| IndexTTS2 | Adapter written, not yet run. See [docs/ENGINES.md](docs/ENGINES.md) |
| Whisper check for omitted or misread words | Experimental |
| Suggested directions | Experimental: simple visible rules, applied only when accepted |
| 4K export | Available, not yet performance-tested |
| Music and sound effects, crossfades between passages, signed installer | Not started |

## Your work stays private

Projects are ordinary folders ending in `.lvsproj`, saved wherever you choose. Imported files are copied in and
the originals are never changed. **This repository is public**, so `.gitignore` excludes projects, manuscripts, audio and video.
Keep it that way. The application contacts the internet only to install engines and download their models.

## For developers

```
lvs/model.py       project data; directions refer to text by position, never alter it
lvs/manuscript.py  import, chapters, sentences, passages
lvs/directions.py  directions translated for each kind of engine
lvs/engines/       one folder per engine, each a separate process and environment
lvs/align.py       word timing and page-versus-performance checks
lvs/production.py  takes, caching, chapter assembly
lvs/composer.py    layout, scrolling and frames, shared by preview and render
lvs/render.py      FFmpeg output
lvs/gui/           the interface
```

Run tests with `pip install pytest` and `python -m pytest`. Decisions and measurements are in [docs/ASSESSMENT.md](docs/ASSESSMENT.md).
