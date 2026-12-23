import soundfile as sf
from chatterbox.tts import ChatterboxTTS
from lvs_worker import seed_all, serve, torch_device

model = None


def speak(r):
    global model
    if model is None:
        model = ChatterboxTTS.from_pretrained(device=torch_device())
    seed_all(r.get("seed", 7))
    x = r.get("expressiveness", .5)
    # Authors' advice: dramatic speech wants higher exaggeration and lower cfg_weight.
    wav = model.generate(r["text"], audio_prompt_path=r.get("ref_audio") or None,
                         exaggeration=.25 + x * .75, cfg_weight=.65 - x * .35)
    sf.write(r["out"], wav.squeeze().cpu().numpy(), model.sr)
    return {"rate_applied": False}


serve(speak)
