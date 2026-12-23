# Speech engines

## Comparison

| Engine | Direction it accepts | Voice consistency | Licence | Status here |
|---|---|---|---|---|
| **Qwen3-TTS 1.7B CustomVoice** | Written instructions | Fixed built-in voices | Apache-2.0 | Working; tested on processor only |
| **Qwen3-TTS 1.7B VoiceDesign** | Written instructions and a voice description | Can drift between passages | Apache-2.0 | Working; tested on processor only |
| **IndexTTS2** | Eight emotions, or a description of the emotion | Cloned from one recording | bilibili custom licence | Adapter written, **not yet run** |
| **Chatterbox** | One expressiveness dial | Built-in or cloned | MIT, with inaudible watermark | Working; tested on processor only |
| **Kokoro** | Speed only | Fixed voices | Apache-2.0 | Working |
| **Draft (eSpeak NG)** | Speed only | Fixed | GPL-3.0 program | Tested |

Speed on the development machine (4 recent server cores with bfloat16 support, no graphics card), per second of speech:
Kokoro about 0.3 s, Qwen3-TTS about 3 to 4 s, Chatterbox roughly 8 to 15 s. At that rate an 11-minute chapter takes Qwen about 40 minutes.
Older processors will be much slower and an NVIDIA card should be much faster; neither has been measured.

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

## Installation notes

The installer asks `uv` for the PyTorch build that matches the graphics card. On a network that blocks pytorch.org, set the
environment variable `LVS_TORCH_BACKEND=none` to use the ordinary package. Models download on first use (Qwen about 4.5 GB each,
Chatterbox about 3.2 GB) and engines then load from disk. Qwen has been confirmed to run with internet access switched off.

## Adding or replacing an engine

Make a folder in `lvs/engines/`, or in the user data folder (`%LOCALAPPDATA%\LiteraryVideoStudio\engines` on Windows,
`~/.local/share/LiteraryVideoStudio/engines` elsewhere), with two files. No application code changes.

`engine.json`: `name`, `summary`, `license`, `hardware`, `python` (version for its private environment),
`requirements` (pip packages), `voices` (`[id, label]` pairs) and `supports`, any of
`instruct`, `emotion`, `expressiveness`, `rate`, `reference`, `description`. The interface uses `supports` to warn when an
engine cannot act on a direction.

`worker.py`: define `speak(request)`, write a WAV to `request["out"]`, and call `serve(speak)` from `lvs_worker`.
`lvs/engines/kokoro/worker.py` is a complete example in about twenty lines.
