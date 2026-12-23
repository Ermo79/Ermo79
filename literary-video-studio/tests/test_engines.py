import json

import pytest

from lvs import directions as d
from lvs.engines import EngineError, EnginePool, discover
from lvs.model import Direction

E = """import sys, json, wave
from lvs_worker import serve
def speak(r):
    if r["text"] == "boom": raise ValueError("no")
    if r["text"] == "die": sys.exit(3)
    print("library chatter")
    json.dump(r, open(r["out"] + ".json", "w"))
serve(speak)
"""


@pytest.fixture
def pool(tmp_path, monkeypatch):
    monkeypatch.setenv("LVS_DATA_DIR", str(tmp_path))
    f = tmp_path / "engines" / "fake"
    f.mkdir(parents=True)
    (f / "engine.json").write_text(json.dumps({"name": "Fake", "supports": ["instruct"]}))
    (f / "worker.py").write_text(E)
    p = EnginePool()
    yield p
    p.close()


def test_bundled_manifests_are_complete():
    found = discover()
    assert {"draft", "kokoro", "qwen3", "qwen3_design", "chatterbox", "indextts2"} <= set(found)
    for e in found.values():
        assert e.name and e.license and e.hardware and e.voices and (e.folder / "worker.py").exists()


def test_direction_is_never_in_the_spoken_text(pool, tmp_path):
    x = Direction(["Sarcastic"], note="Sneer, then pause", emphasis=["lovely"])
    pool.speak("fake", text="How lovely.", out=str(tmp_path / "o"), **d.compile_request(x))
    got = json.loads((tmp_path / "o.json").read_text())
    assert got["text"] == "How lovely."
    assert "Sneer, then pause." in got["instruct"] and "sarcastic" in got["instruct"] and "'lovely'" in got["instruct"]


def test_errors_and_crashes_are_reported_and_recovered(pool, tmp_path):
    out = str(tmp_path / "o")
    with pytest.raises(EngineError, match="ValueError: no"):
        pool.speak("fake", text="boom", out=out)
    with pytest.raises(EngineError, match="stopped unexpectedly"):
        pool.speak("fake", text="die", out=out)
    assert pool.speak("fake", text="fine", out=out)["ok"]


def test_engine_that_is_slow_to_exit_is_replaced(pool, tmp_path):
    out = str(tmp_path / "o")
    f = tmp_path / "engines" / "fake" / "worker.py"
    f.write_text(E.replace("sys.exit(3)", "(__import__('os').close(1), __import__('time').sleep(30))"))
    with pytest.raises(EngineError, match="stopped unexpectedly"):
        pool.speak("fake", text="die", out=out)
    assert pool.speak("fake", text="fine", out=out)["ok"]


def test_uninstalled_engine_explains_itself(pool):
    with pytest.raises(EngineError, match="not installed"):
        pool.speak("kokoro", text="x", out="x")


def test_every_preset_compiles():
    for name in d.PRESETS:
        for k in (0, .5, 1):
            r = d.compile_request(Direction([name], intensity=k))
            assert r["instruct"] and len(r["emotion"]) == 8 and 0 <= r["expressiveness"] <= 1 and sum(r["emotion"]) <= .81
    assert d.compile_request(Direction())["instruct"] == ""


def test_ignored_controls():
    assert d.ignored_controls(Direction(["Amused"], note="x"), ["rate"]) == ["written direction", "emotion presets"]
