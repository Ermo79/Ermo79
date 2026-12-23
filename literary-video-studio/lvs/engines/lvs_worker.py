"""Shared loop for engine workers. Standard library only: runs in every environment.

speak(request) receives: text, out (WAV path), voice, ref_audio, ref_text, description,
seed, instruct, emotion (8 floats or null), expressiveness (0..1), rate.
Return {"rate_applied": bool} so the application knows whether to time-stretch.
"""
import json
import sys
import traceback


def serve(speak):
    for line in sys.stdin:
        try:
            reply = {"ok": True, **(speak(json.loads(line)) or {})}
        except Exception as e:
            traceback.print_exc()
            reply = {"ok": False, "error": f"{type(e).__name__}: {e}"}
        sys.stdout.write("\n@@" + json.dumps(reply) + "\n")
        sys.stdout.flush()


def torch_device():
    import torch
    if torch.cuda.is_available():
        return "cuda"
    if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        return "mps"
    return "cpu"


def seed_all(seed):
    import torch
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def local_model(repo, **kw):
    """Folder of a downloaded model. Contacts the internet only if it is not here yet."""
    from huggingface_hub import snapshot_download
    try:
        return snapshot_download(repo, local_files_only=True, **kw)
    except Exception:
        return snapshot_download(repo, **kw)
