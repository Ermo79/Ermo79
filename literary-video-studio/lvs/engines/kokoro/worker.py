import numpy as np
import soundfile as sf
from kokoro import KPipeline
from lvs_worker import serve

pipes = {}


def speak(r):
    voice = r.get("voice") or "am_liam"
    lang = voice[0]
    if lang not in pipes:
        pipes[lang] = KPipeline(lang_code=lang, repo_id="hexgrad/Kokoro-82M")
    parts = [np.asarray(a) for _, _, a in pipes[lang](r["text"], voice=voice, speed=r.get("rate", 1))]
    sf.write(r["out"], np.concatenate(parts), 24000)
    return {"rate_applied": True}


serve(speak)
