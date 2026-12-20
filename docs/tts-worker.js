// Runs the Kokoro neural voice model in the background so the page stays responsive.
import { KokoroTTS } from "./vendor/kokoro.web.js";

const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";
let tts = null;
let cancelled = false;

async function load(device) {
  if (tts) return;
  const progress = {};
  tts = await KokoroTTS.from_pretrained(MODEL_ID, {
    dtype: device === "webgpu" ? "fp32" : "q8",
    device,
    progress_callback: (p) => {
      if (p.status === "progress" && p.total) {
        progress[p.file] = [p.loaded, p.total];
        let loaded = 0, total = 0;
        for (const [l, t] of Object.values(progress)) { loaded += l; total += t; }
        postMessage({ type: "loading", loaded, total });
      }
    },
  });
}

self.onmessage = async ({ data }) => {
  if (data.type === "cancel") { cancelled = true; return; }
  if (data.type !== "speak") return;
  cancelled = false;
  try {
    let device = data.device;
    try {
      await load(device);
    } catch (e) {
      if (device !== "webgpu") throw e;
      tts = null; device = "wasm";
      postMessage({ type: "note", text: "Fast mode is not available on this phone, using standard mode." });
      await load(device);
    }
    postMessage({ type: "ready" });
    const chunks = data.chunks;
    for (let i = 0; i < chunks.length; i++) {
      if (cancelled) { postMessage({ type: "cancelled" }); return; }
      const audio = await tts.generate(chunks[i], { voice: data.voice, speed: data.speed });
      const pcm = new Float32Array(audio.audio);
      postMessage({ type: "chunk", index: i, count: chunks.length, rate: audio.sampling_rate, pcm }, [pcm.buffer]);
    }
    postMessage({ type: "done" });
  } catch (e) {
    postMessage({ type: "error", text: String(e?.message || e) });
  }
};
