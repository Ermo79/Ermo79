# Read Aloud MP3

A free phone web app: paste a link (or any text) and get an MP3 of it read by a natural-sounding neural voice.

- **Voice:** [Kokoro-82M](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) (Apache 2.0), run in the browser with [kokoro-js](https://www.npmjs.com/package/kokoro-js). No account, no API key, no usage limit.
- **Links:** article text is pulled out with the free [Jina Reader](https://jina.ai/reader) (`r.jina.ai`). If a site blocks it, paste the text instead.
- **MP3:** encoded on the phone with [lamejs](https://github.com/zhuker/lamejs) (64 kbps mono).

The app lives in [`docs/`](docs/). It is a static site, so GitHub Pages can host it (Settings → Pages → deploy from branch, folder `/docs`). Open the page on your phone and use **Add to Home Screen** to install it like an app.

The first run downloads the voice model (about 90 MB) once; the browser keeps it for next time.
