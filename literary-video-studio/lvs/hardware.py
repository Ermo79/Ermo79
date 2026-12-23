"""Inspect the computer and recommend engines. Reads only; sends nothing anywhere."""
from __future__ import annotations

import json
import os
import platform
import shutil
import subprocess
import sys
from pathlib import Path


def _run(*cmd) -> str:
    try:
        flags = {"creationflags": subprocess.CREATE_NO_WINDOW} if os.name == "nt" else {}
        return subprocess.run(cmd, capture_output=True, text=True, timeout=20, **flags).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return ""


def inspect() -> dict:
    info = {"os": f"{platform.system()} {platform.release()}", "machine": platform.machine(),
            "cpu": platform.processor(), "cores": os.cpu_count(), "ram_gb": 0.0, "gpus": []}
    system = platform.system()
    try:
        import psutil
        info["ram_gb"] = round(psutil.virtual_memory().total / 2**30, 1)
        info["cores"] = psutil.cpu_count(logical=False) or info["cores"]
    except ImportError:
        pass
    if system == "Windows":
        info["cpu"] = _run("powershell", "-NoProfile", "-Command", "(Get-CimInstance Win32_Processor).Name") or info["cpu"]
        names = _run("powershell", "-NoProfile", "-Command", "(Get-CimInstance Win32_VideoController).Name").splitlines()
    elif system == "Darwin":
        info["cpu"] = _run("sysctl", "-n", "machdep.cpu.brand_string") or info["cpu"]
        names = [info["cpu"]] if platform.machine() == "arm64" else []
    else:
        names = [l.split(": ", 1)[-1] for l in _run("lspci").splitlines() if "VGA" in l or "3D controller" in l]
        for line in Path("/proc/cpuinfo").read_text().splitlines() if Path("/proc/cpuinfo").exists() else []:
            if line.startswith("model name"):
                info["cpu"] = line.split(": ", 1)[1]
                break
    info["gpus"] = [{"name": n.strip(), "vram_gb": 0} for n in names if n.strip()]
    nvidia = _run("nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader,nounits")
    if nvidia:
        cards = [l.rsplit(",", 1) for l in nvidia.splitlines() if "," in l]
        info["gpus"] = [{"name": a.strip(), "vram_gb": round(float(b) / 1024, 1)} for a, b in cards] or info["gpus"]
    disk = shutil.disk_usage(Path.home())
    info["disk_free_gb"], info["disk_total_gb"] = round(disk.free / 2**30), round(disk.total / 2**30)
    info["apple_silicon"] = system == "Darwin" and platform.machine() == "arm64"
    return info


def recommend(i: dict) -> list[str]:
    """Rules of thumb, not vendor specifications. The audition sheet gives the real answer."""
    vram = max([g["vram_gb"] for g in i["gpus"]] or [0])
    out = []
    if vram >= 8:
        out.append("Qwen3-TTS CustomVoice should fit on your graphics card: audition it first, then IndexTTS2.")
    elif vram >= 5.5:
        out.append("Qwen3-TTS CustomVoice may just fit on your graphics card. Chatterbox is the lighter alternative.")
    elif i["apple_silicon"] and i["ram_gb"] >= 15:
        out.append("Apple silicon can run Qwen3-TTS and Chatterbox, more slowly than an NVIDIA card. Audition both.")
    elif i["ram_gb"] >= 15:
        out.append("No large NVIDIA card found. Qwen3-TTS can run on the processor, slowly: plan overnight chapter runs and direct in short passages.")
    else:
        out.append("Memory is limited for the expressive engines. Start with Kokoro, then try Chatterbox on short passages.")
    if i["disk_free_gb"] < 30:
        out.append(f"Only {i['disk_free_gb']} GB is free. Allow roughly 10 to 15 GB per expressive engine.")
    out.append("4K export is practical on this computer." if (i["cores"] or 0) >= 8 and i["ram_gb"] >= 15
               else "1080p export is recommended; 4K will work but take much longer.")
    return out


def report() -> str:
    i = inspect()
    gpu = "; ".join(f"{g['name']}" + (f" ({g['vram_gb']} GB)" if g["vram_gb"] else "") for g in i["gpus"]) or "none found"
    return "\n".join([f"System:      {i['os']} ({i['machine']})", f"Processor:   {i['cpu']} ({i['cores']} cores)",
                      f"Memory:      {i['ram_gb']} GB", f"Graphics:    {gpu}",
                      f"Storage:     {i['disk_free_gb']} GB free of {i['disk_total_gb']} GB", ""] +
                     ["- " + r for r in recommend(i)])


if __name__ == "__main__":
    print(json.dumps(inspect(), indent=1) if "--json" in sys.argv else report())
