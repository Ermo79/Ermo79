import os
import sys
from pathlib import Path

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
sys.path.insert(0, str(Path(__file__).parent.parent))

import pytest

STORY = """The Reluctant Teapot

By A. N. Author

Chapter 1: Steam

Mr. Pell looked at the teapot. The teapot, he felt, looked back.

“You're late,” said the teapot. “I have been boiling for an hour!”

He sighed. “Kettles boil. You merely wait.”

* * *

Chapter 2: Leaves

Nobody spoke for 12 minutes.
"""


@pytest.fixture(scope="session")
def app():
    from PySide6.QtWidgets import QApplication
    return QApplication.instance() or QApplication([])


@pytest.fixture
def store(tmp_path):
    from lvs import manuscript
    from lvs.store import Store
    return Store.create(tmp_path, manuscript.import_text(STORY))


@pytest.fixture(scope="session")
def performed(tmp_path_factory):
    """Chapter 1 really spoken by the draft voice."""
    from lvs import manuscript, production
    from lvs.engines import EnginePool
    from lvs.store import Store
    st, pool = Store.create(tmp_path_factory.mktemp("p"), manuscript.import_text(STORY)), EnginePool()
    ch = st.project.chapters[0]
    for s in ch.segments:
        t = production.generate_take(st, pool, ch, s)
        s.takes.append(t)
        s.active = t.id
    pool.close()
    return st
