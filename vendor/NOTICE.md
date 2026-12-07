# Third-party code and models used for read-aloud

These files are included unchanged (the Kokoro model is split into parts of 14 MB or less, byte for byte) so the app can generate speech offline, in the browser.

| Folder | Project | Version | Licence |
|---|---|---|---|
| `vendor/ort/` | [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (`onnxruntime-web`, WebAssembly build) | 1.20.1 | MIT — Copyright (c) Microsoft Corporation |
| `vendor/piper/piper_phonemize.js`, `.wasm` | [piper-phonemize](https://github.com/rhasspy/piper-phonemize), WebAssembly build from `@diffusionstudio/piper-wasm` 1.0.0 | 1.0.0 | MIT — Copyright (c) 2023 Michael Hansen |
| `vendor/ort/ort.wasm.min.mjs` | ONNX Runtime Web, ES module build | 1.20.1 | MIT — Copyright (c) Microsoft Corporation |
| `vendor/kokoro/model.part*.bin` (+ `model.json`) | [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) v1.0, int8 ONNX export from [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0) (`kokoro-v1.0.int8.onnx`, SHA-256 in `model.json`) | 1.0 | Apache-2.0 — Copyright hexgrad |
| `vendor/ryan/model.part*.bin`, `ryan.onnx.json` | Piper voice "Ryan" (en-US, medium), from the [Piper v0.0.2 release](https://github.com/rhasspy/piper/releases/tag/v0.0.2), split into parts unchanged; trained on the [RyanSpeech](https://www.kaggle.com/datasets/roholazandie/ryanspeech) dataset | 2023 | **CC BY-NC-SA 4.0 — non-commercial use only.** Replace this voice before any commercial use of the app. |
| `vendor/kokoro/am_michael.bin` | Kokoro voice "am_michael", from the `kokoro-js` npm package | 1.2.1 | Apache-2.0 |
| `vendor/kokoro/phonemizer.js` | [phonemizer](https://github.com/xenova/phonemizer) (espeak-ng compiled to WebAssembly, with its data) | 1.2.1 | Apache-2.0 wrapper; embedded eSpeak NG is GPL-3.0-or-later |
| `js/core/kokoro.js` (text normalisation and phoneme fixes) | adapted from [kokoro-js](https://github.com/hexgrad/kokoro) | 1.2.1 | Apache-2.0 — Copyright Joshua Lochner, hexgrad |
| `vendor/piper/piper_phonemize.data` | [eSpeak NG](https://github.com/espeak-ng/espeak-ng) pronunciation data, packaged inside the phonemizer | — | GPL-3.0-or-later |

eSpeak NG is licensed under the GNU General Public License v3. Its data is loaded as a separate file and is
used only to turn text into phonemes. Its source is available at https://github.com/espeak-ng/espeak-ng.

The training notebook (`training/train_my_voice.ipynb`) downloads and runs [Piper](https://github.com/OHF-Voice/piper1-gpl)
(GPL-3.0) in your own Google Colab session; Piper is not included in this repository.

The Apache License 2.0 text is at https://www.apache.org/licenses/LICENSE-2.0.

## MIT licence text (ONNX Runtime Web, piper-phonemize)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the Software without restriction, including without limitation
the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of
the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
