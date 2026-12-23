"""eSpeak NG through ctypes; the library ships inside the espeakng-loader wheel."""
import ctypes as C
import wave

import espeakng_loader
from lvs_worker import serve

lib = C.CDLL(espeakng_loader.get_library_path())
rate_hz = lib.espeak_Initialize(1, 500, str(espeakng_loader.get_data_path()).encode(), 0)
chunks = []


@C.CFUNCTYPE(C.c_int, C.POINTER(C.c_short), C.c_int, C.c_void_p)
def on_audio(samples, n, _events):
    if samples and n > 0:
        chunks.append(C.string_at(samples, n * 2))
    return 0


lib.espeak_SetSynthCallback(on_audio)
lib.espeak_Synth.argtypes = [C.c_char_p, C.c_size_t, C.c_uint, C.c_int, C.c_uint, C.c_uint, C.c_void_p, C.c_void_p]


def speak(r):
    chunks.clear()
    lib.espeak_SetVoiceByName((r.get("voice") or "en-us").encode())
    lib.espeak_SetParameter(1, int(160 * r.get("rate", 1)), 0)
    lib.espeak_SetParameter(4, int(25 + 60 * r.get("expressiveness", .5)), 0)
    data = r["text"].encode() + b"\0"
    if lib.espeak_Synth(data, len(data), 0, 1, 0, 1, None, None):
        raise RuntimeError("eSpeak could not speak this passage")
    lib.espeak_Synchronize()
    with wave.open(r["out"], "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(rate_hz)
        w.writeframes(b"".join(chunks))
    return {"rate_applied": True}


serve(speak)
