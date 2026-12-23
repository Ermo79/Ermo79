"""Project folders: atomic saves, autosave, rolling backups, protected sources.

    My Book.lvsproj/
        project.json      the project
        autosave.json     newer than project.json only after an interruption
        backups/          last 20 explicit saves
        source/           untouched copies of imported manuscripts
        artwork/ audio/takes/ audio/imported/ audio/chapters/ exports/ cache/
"""
from __future__ import annotations

import json
import os
import re
import shutil
import time
from pathlib import Path

from .model import Project, SCHEMA_VERSION, from_dict, to_dict

SUFFIX = ".lvsproj"
SUBDIRS = ("source", "artwork", "audio/takes", "audio/imported", "audio/chapters",
           "exports", "cache", "backups", "voices")


def safe_name(name: str) -> str:
    return re.sub(r"[^\w\- ]+", "", name).strip()[:80] or "Untitled"


def unique(path: Path) -> Path:
    """Never overwrite: 'a.png' becomes 'a (2).png'."""
    n, out = 2, path
    while out.exists():
        out = path.with_name(f"{path.stem} ({n}){path.suffix}")
        n += 1
    return out


def atomic_write(path: Path, text: str) -> None:
    tmp = path.with_name(path.name + ".tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(text)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


class Store:
    def __init__(self, folder: Path, project: Project):
        self.folder, self.project = Path(folder), project
        for d in SUBDIRS:
            (self.folder / d).mkdir(parents=True, exist_ok=True)

    @classmethod
    def create(cls, parent: Path, project: Project) -> "Store":
        folder = unique(Path(parent) / (safe_name(project.title) + SUFFIX))
        store = cls(folder, project)
        store.save()
        return store

    @staticmethod
    def has_recovery(folder: Path) -> bool:
        a, p = Path(folder) / "autosave.json", Path(folder) / "project.json"
        return a.exists() and (not p.exists() or a.stat().st_mtime > p.stat().st_mtime)

    @classmethod
    def open(cls, folder: Path, recover: bool = False) -> "Store":
        folder = Path(folder)
        name = "autosave.json" if recover else "project.json"
        data = json.loads((folder / name).read_text(encoding="utf-8"))
        if data.get("schema", 1) > SCHEMA_VERSION:
            raise ValueError("This project was saved by a newer version of the application.")
        return cls(folder, from_dict(Project, data))

    def _json(self) -> str:
        return json.dumps(to_dict(self.project), ensure_ascii=False, indent=1)

    def save(self) -> None:
        main = self.folder / "project.json"
        if main.exists():
            stamp = time.strftime("%Y%m%d-%H%M%S")
            shutil.copy2(main, self.folder / "backups" / f"project-{stamp}.json")
            for old in sorted((self.folder / "backups").glob("project-*.json"))[:-20]:
                old.unlink()
        atomic_write(main, self._json())
        (self.folder / "autosave.json").unlink(missing_ok=True)

    def autosave(self) -> None:
        atomic_write(self.folder / "autosave.json", self._json())

    def path(self, rel: str) -> Path:
        return self.folder / rel

    def adopt(self, src: Path, subdir: str) -> str:
        """Copy an outside file in, leaving the original untouched."""
        dst = unique(self.folder / subdir / Path(src).name)
        shutil.copy2(src, dst)
        return dst.relative_to(self.folder).as_posix()
