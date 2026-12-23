import soundfile as sf
import torch
from qwen_tts import Qwen3TTSModel
from lvs_worker import local_model, seed_all, serve, torch_device

DESIGN = __file__.replace("\\", "/").split("/")[-2] == "qwen3_design"
model = None


def load():
    global model
    if model is None:
        device = torch_device()
        # bfloat16 halves memory; plain CPUs without support still accept it, slower.
        dtype = torch.bfloat16 if device != "mps" else torch.float32
        kind = "VoiceDesign" if DESIGN else "CustomVoice"
        model = Qwen3TTSModel.from_pretrained(local_model(f"Qwen/Qwen3-TTS-12Hz-1.7B-{kind}"),
                                              device_map="cuda:0" if device == "cuda" else device, dtype=dtype)
    return model


def speak(r):
    m = load()
    seed_all(r.get("seed", 7))
    # Generous ceiling (12.5 frames/s) that still stops a runaway generation.
    limit = min(2048, 120 + int(len(r["text"]) * 2.2))
    instruct = r.get("instruct", "")
    if DESIGN:
        full = " ".join(x for x in (r.get("description") or "A warm, articulate American male narrator.", instruct) if x)
        wavs, sr = m.generate_voice_design(text=r["text"], language="English", instruct=full, max_new_tokens=limit)
    else:
        wavs, sr = m.generate_custom_voice(text=r["text"], language="English", speaker=r.get("voice") or "Ryan",
                                           instruct=instruct, max_new_tokens=limit)
    sf.write(r["out"], wavs[0], sr)
    return {"rate_applied": False}


serve(speak)
