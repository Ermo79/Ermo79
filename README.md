# PCP — Project Control Protocol app

An installable web app (PWA) that puts the Project Control Protocol (PCP v1.6.1) and the Master Index Documentation Protocol (MIDP v1.0.0) into practice. It runs in any modern browser on desktop and mobile and works offline. Your data stays on your device.

## What it does

- **Projects, pieces and components**: permanent 10-character base-36 Piece IDs, a title and alias check before registering, and renames that keep the Piece ID.
- **Versions**: `[PieceID]v[MMM]-[mmm]` IDs that can't be changed or reused. Manuscripts are preserved verbatim with a fingerprint. Identical resubmissions are detected, source lineage and chronology are tracked separately, and latest, chronological, highest allocated and canonical are kept as independent designations. Only the author can designate canonical.
- **Records**: the PCP classification labels and verification tags, enforced (for example, `[ESTABLISHED]` requires Direct or Author verification). Superseded records are kept.
- **Questions and conflicts**: kept separate from questions for the author, with a resolution log.
- **Registry**: the protocol hierarchy with append-only version histories, the modality registry, and each modality's form registry. The initial registry is seeded from PCP Part XIV.
- **Master Index snapshots**: unique and never overwritten. Their IDs use a provisional format until the snapshot ID convention is approved.
- **Read aloud**: a **Listen** button on each version, and on each piece for its canonical or latest version. It uses the most natural voice installed on the device and offers speed and voice choices, play/pause and skip. The paragraph being read is highlighted, and you can tap a paragraph to jump to it. The text never leaves the device and the manuscript is never changed.
- **Built-in voice**: Listen reads with **Michael**, a natural American male voice (Kokoro-82M), generated on the device. It works the same on every phone and computer, needs no setup, and works offline after the first use. The first time, the app loads the 92 MB voice. On slower or lower-memory devices (such as many Chromebooks) the app uses **Ryan**, a lighter built-in voice, instead, and it switches to Ryan automatically if Michael can't keep up. Ryan's voice is licensed for non-commercial use only (see vendor/NOTICE.md). You can still pick one of the device's own voices in the player. **More → My voice → Check the voice** tests each step on the device you're using.
- **My voice**: record your own voice in the app's recording studio (sentences from your manuscripts plus ~100 phonetically varied ones), download the training set, train it free in Google Colab with `training/train_my_voice.ipynb`, then add the voice files back in the app. Listen then reads in your voice, offline, generated on the device by [Piper](https://github.com/OHF-Voice/piper1-gpl). See [training/README.md](training/README.md). Third-party engine files and their licences: [vendor/NOTICE.md](vendor/NOTICE.md).
- **Integrity checks, an audit log and exports**: consolidated version documents with the 11 required sections, continuity briefs, the Master Index in Markdown, and a full JSON backup.

## Run it

```
npm start      # http://localhost:8080
npm test       # core protocol rules
```

There's no build step. Recording needs the microphone, which browsers allow only on HTTPS or `localhost`. To use it on your phone, host the folder on any static host with HTTPS (for example GitHub Pages), open it, and choose "Add to Home Screen" or "Install".

## Data

Data is stored in IndexedDB on each device, and the app keeps 14 daily safety copies. To move your data between devices, use **Settings → Download full backup** on one device and **Import backup** on the other.
