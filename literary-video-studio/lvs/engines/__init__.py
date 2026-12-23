"""Speech engines as plug-ins.

An engine is a folder holding ``engine.json`` and ``worker.py``. Each runs in its own
Python environment as a separate process and talks JSON lines over stdin/stdout, so
engines with conflicting dependencies coexist and one can be replaced or upgraded
without touching the application. Folders dropped in ``<data dir>/engines`` are
discovered too. See docs/ENGINES.md.
"""
from __future__ import annotations

import json
import os
import queue
import shutil
import subprocess
import sys
import threading
from dataclasses import dataclass, field
from pathlib import Path

BUILTIN = Path(__file__).parent


def data_dir() -> Path:
    if custom := os.environ.get("LVS_DATA_DIR"):
        return Path(custom)
    base = os.environ.get("LOCALAPPDATA") if os.name == "nt" else None
    return Path(base or Path.home() / ".local" / "share") / "LiteraryVideoStudio"


class EngineError(RuntimeError):
    pass


@dataclass
class Engine:
    id: str
    folder: Path
    name: str = ""
    status: str = "experimental"
    summary: str = ""
    license: str = ""
    license_note: str = ""
    hardware: str = ""
    python: str = ""                  # "" = use the application's own Python
    requirements: list[str] = field(default_factory=list)
    supports: list[str] = field(default_factory=list)
    voices: list[list[str]] = field(default_factory=list)   # [id, label]
    needs_reference: bool = False

    @property
    def env(self) -> Path:
        return data_dir() / "environments" / self.id

    @property
    def python_exe(self) -> Path:
        if not self.python:
            return Path(sys.executable)
        return self.env / ("Scripts/python.exe" if os.name == "nt" else "bin/python")

    @property
    def installed(self) -> bool:
        return not self.python or (self.env / "installed.ok").exists()

    def install(self, log=print) -> None:
        """Create the private environment with uv, which also supplies the right Python."""
        uv = shutil.which("uv") or shutil.which("uv", path=str(Path(sys.executable).parent))
        if not uv:
            raise EngineError("The 'uv' installer is missing. Run the application's install script again.")
        backend = os.environ.get("LVS_TORCH_BACKEND", "auto")     # "none" = plain PyPI package
        torch = [] if backend == "none" else ["--torch-backend", backend]
        for cmd in ([uv, "venv", "--clear", "--python", self.python, str(self.env)],
                    # "auto" picks the PyTorch build matching the graphics card; the ordinary
                    # Windows package would silently run on the processor.
                    [uv, "pip", "install", *torch, "--python", str(self.python_exe), *self.requirements]):
            proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                                    encoding="utf-8", errors="replace", **_no_window())
            tail = []
            for line in proc.stdout:
                log(line.rstrip())
                tail = (tail + [line])[-12:]
            if proc.wait():
                raise EngineError(f"Installing {self.name} failed:\n" + "".join(tail))
        (self.env / "installed.ok").write_text("ok")


def _no_window() -> dict:
    return {"creationflags": subprocess.CREATE_NO_WINDOW} if os.name == "nt" else {}


def discover() -> dict[str, Engine]:
    found = {}
    for root in (BUILTIN, data_dir() / "engines"):
        for manifest in sorted(root.glob("*/engine.json")):
            data = json.loads(manifest.read_text(encoding="utf-8"))
            fields = {k: v for k, v in data.items() if k in Engine.__dataclass_fields__}
            fields["id"] = manifest.parent.name
            found[fields["id"]] = Engine(folder=manifest.parent, **fields)
    return found


class Worker:
    """A running engine process."""

    def __init__(self, engine: Engine):
        if not engine.installed:
            raise EngineError(f"{engine.name} is not installed yet. Install it in Voice Studio.")
        self.engine, self._log = engine, []
        env = {**os.environ, "PYTHONUTF8": "1", "PYTHONPATH": str(BUILTIN)}
        self.proc = subprocess.Popen(
            [str(engine.python_exe), "-u", str(engine.folder / "worker.py")],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True, encoding="utf-8", errors="replace", env=env, **_no_window())
        self._out: queue.Queue = queue.Queue()
        threading.Thread(target=self._read_out, daemon=True).start()
        threading.Thread(target=self._read_err, daemon=True).start()
        self._lock = threading.Lock()
        self._dead = False

    def _read_out(self):
        for line in self.proc.stdout:
            if line.startswith("@@"):               # libraries may print; ignore the rest
                self._out.put(json.loads(line[2:]))
            else:
                self._log.append(line)
        self._out.put(None)

    def _read_err(self):
        for line in self.proc.stderr:
            self._log = (self._log + [line])[-60:]

    def call(self, **request) -> dict:
        with self._lock:
            try:
                self.proc.stdin.write(json.dumps(request, ensure_ascii=False) + "\n")
                self.proc.stdin.flush()
                reply = self._out.get()
            except OSError:
                reply = None
            if reply is None:
                self._dead = True       # its output closed; the process may take a moment to exit
                raise EngineError(f"{self.engine.name} stopped unexpectedly.\n" + "".join(self._log[-15:]))
            if not reply.get("ok"):
                raise EngineError(f"{self.engine.name}: {reply.get('error')}")
            return reply

    @property
    def alive(self) -> bool:
        return not self._dead and self.proc.poll() is None

    def close(self):
        if self.proc.poll() is None:
            self.proc.terminate()


class EnginePool:
    """Keeps one engine loaded; switching unloads the last so its memory is freed."""

    def __init__(self):
        self.engines = discover()
        self._worker: Worker | None = None
        self._lock = threading.Lock()

    def get(self, engine_id: str) -> Engine:
        if engine_id not in self.engines:
            raise EngineError(f"Unknown speech engine: {engine_id}")
        return self.engines[engine_id]

    def speak(self, engine_id: str, **request) -> dict:
        with self._lock:
            engine = self.get(engine_id)
            if self._worker and (self._worker.engine.id != engine_id or not self._worker.alive):
                self._worker.close()
                self._worker = None
            if not self._worker:
                self._worker = Worker(engine)
            return self._worker.call(op="speak", **request)

    def close(self):
        if self._worker:
            self._worker.close()
            self._worker = None
