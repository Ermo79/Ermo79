import soundfile as sf
from chatterbox.tts import ChatterboxTTS
from lvs_worker import local_model, seed_all, serve, torch_device

FILES = ["ve.safetensors", "t3_cfg.safetensors", "s3gen.safetensors", "tokenizer.json", "conds.pt"]
model = None


def speak(r):
    global model
    if model is None:
        model = ChatterboxTTS.from_local(local_model("ResembleAI/chatterbox", allow_patterns=FILES), device=torch_device())
    seed_all(r.get("seed", 7))
    x = r.get("expressiveness", .5)
    # Authors' advice: dramatic speech wants higher exaggeration and lower cfg_weight.
    wav = model.generate(r["text"], audio_prompt_path=r.get("ref_audio") or None,
                         exaggeration=.25 + x * .75, cfg_weight=.65 - x * .35)
    sf.write(r["out"], wav.squeeze().cpu().numpy(), model.sr)
    return {"rate_applied": False}


serve(speak)
