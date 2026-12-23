"""Same worker as ../qwen3; it picks the model from this folder's name."""
import pathlib

here = pathlib.Path(__file__)
source = here.parent.parent / "qwen3" / "worker.py"
exec(compile(source.read_text(encoding="utf-8"), str(source), "exec"), {"__name__": "__main__", "__file__": str(here)})
