# Third-party code used by the personal voice ("My voice")

These files are included unchanged so the app can generate speech offline, in the browser.

| Folder | Project | Version | Licence |
|---|---|---|---|
| `vendor/ort/` | [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (`onnxruntime-web`, WebAssembly build) | 1.20.1 | MIT — Copyright (c) Microsoft Corporation |
| `vendor/piper/piper_phonemize.js`, `.wasm` | [piper-phonemize](https://github.com/rhasspy/piper-phonemize), WebAssembly build from `@diffusionstudio/piper-wasm` 1.0.0 | 1.0.0 | MIT — Copyright (c) 2023 Michael Hansen |
| `vendor/piper/piper_phonemize.data` | [eSpeak NG](https://github.com/espeak-ng/espeak-ng) pronunciation data, packaged inside the phonemizer | — | GPL-3.0-or-later |

eSpeak NG is licensed under the GNU General Public License v3. Its data is loaded as a separate file and is
used only to turn text into phonemes. Its source is available at https://github.com/espeak-ng/espeak-ng.

The training notebook (`training/train_my_voice.ipynb`) downloads and runs [Piper](https://github.com/OHF-Voice/piper1-gpl)
(GPL-3.0) in your own Google Colab session; Piper is not included in this repository.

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
