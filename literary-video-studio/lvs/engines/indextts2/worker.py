from huggingface_hub import snapshot_download
from lvs_worker import seed_all, serve, torch_device

tts = None


def speak(r):
    global tts
    if not r.get("ref_audio"):
        raise ValueError("IndexTTS2 needs a reference recording of the voice. Add one in Voice Studio.")
    if tts is None:
        from indextts.infer_v2 import IndexTTS2
        d = snapshot_download("IndexTeam/IndexTTS-2")
        tts = IndexTTS2(cfg_path=f"{d}/config.yaml", model_dir=d, use_fp16=torch_device() == "cuda",
                        use_cuda_kernel=False, use_deepspeed=False)
    seed_all(r.get("seed", 7))
    kw = {}
    if r.get("emotion"):
        kw = {"emo_vector": r["emotion"]}
    elif r.get("instruct"):
        kw = {"use_emo_text": True, "emo_text": r["instruct"], "emo_alpha": .6}
    tts.infer(spk_audio_prompt=r["ref_audio"], text=r["text"], output_path=r["out"], use_random=False, **kw)
    return {"rate_applied": False}


serve(speak)
