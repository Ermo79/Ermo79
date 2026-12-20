# Third-party files

| File | Project | Licence |
|---|---|---|
| `vendor/kokoro/model.part*.bin.wasm` | Kokoro-82M v1.0, int8 ONNX export (`kokoro-v1.0.int8.onnx`, from kokoro-onnx), split into parts byte for byte | Apache-2.0 |
| `vendor/kokoro/voices/*.bin.wasm` | The 28 English Kokoro voices (from kokoro-js 1.2.1) | Apache-2.0 |
| `vendor/kokoro/phonemizer.js` | phonemizer 1.2.1 (espeak-ng compiled to WebAssembly) | Apache-2.0 wrapper; embedded eSpeak NG is GPL-3.0-or-later (source: https://github.com/espeak-ng/espeak-ng) |
| `vendor/ort/` | ONNX Runtime Web 1.20.1 | MIT, Copyright (c) Microsoft Corporation |
| `js/kokoro.js` | text preparation adapted from kokoro-js 1.2.1 | Apache-2.0, Copyright Joshua Lochner, hexgrad |
| `vendor/lame.min.js` | lamejs 1.2.1 (MP3 encoder) | LGPL-3.0 (see vendor/LICENSE-lamejs.txt) |

The `.wasm` ending on the model parts only lets the host serve them; their bytes are unchanged.
