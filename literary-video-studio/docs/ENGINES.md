# Speech engines

## Comparison

| Engine | Direction it accepts | Voice consistency | Licence | Status here |
|---|---|---|---|---|
| **Qwen3-TTS 1.7B CustomVoice** | Written instructions | Fixed built-in voices | Apache-2.0 | Adapter written, not yet run |
| **Qwen3-TTS 1.7B VoiceDesign** | Written instructions and a voice description | Can drift between passages | Apache-2.0 | Adapter written, not yet run |
| **IndexTTS2** | Eight emotions, or a description of the emotion | Cloned from one recording | bilibili custom licence | Adapter written, not yet run |
| **Chatterbox** | One expressiveness dial | Built-in or cloned | MIT, with inaudible watermark | Adapter written, not yet run |
| **Kokoro** | Speed only | Fixed voices | Apache-2.0 | Adapter written, not yet run |
| **Draft (eSpeak NG)** | Speed only | Fixed | GPL-3.0 program | Tested |

Points that affect the choice:

- Qwen's 0.6B model does **not** follow instructions, according to its own feature table. Only the 1.7B models do.
- Qwen's cloning model (Base) is not listed as supporting instructions either. With Qwen you choose between a built-in
  voice you can direct and a cloned voice you cannot.
- Chatterbox's authors retired it in August 2026. It still works but will not be updated.
- IndexTTS2's licence allows free use, commercial use included, below 100 million monthly users and RMB 1 billion yearly
  revenue. It has other conditions, and some third-party articles describe it wrongly. Read the
  [licence](https://github.com/index-tts/index-tts/blob/main/LICENSE) before publishing. This is a summary, not legal advice.
- IndexTTS 2.5 was released in August 2026. The adapter targets version 2, which has the simpler documented interface.
- YouTube may require you to disclose realistic synthetic voices. Check its current policy when uploading.
- Clone only your own voice, or one whose owner has agreed.

## Adding or replacing an engine

Make a folder in `lvs/engines/`, or in the user data folder (`%LOCALAPPDATA%\LiteraryVideoStudio\engines` on Windows,
`~/.local/share/LiteraryVideoStudio/engines` elsewhere), with two files. No application code changes.

`engine.json`: `name`, `summary`, `license`, `hardware`, `python` (version for its private environment),
`requirements` (pip packages), `voices` (`[id, label]` pairs) and `supports`, any of
`instruct`, `emotion`, `expressiveness`, `rate`, `reference`, `description`. The interface uses `supports` to warn when an
engine cannot act on a direction.

`worker.py`: define `speak(request)`, write a WAV to `request["out"]`, and call `serve(speak)` from `lvs_worker`.
`lvs/engines/kokoro/worker.py` is a complete example in about twenty lines.
