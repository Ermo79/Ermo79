import docx

from lvs import manuscript as m
from tests.conftest import STORY


def texts(p):
    return [x.text for c in p.chapters for x in c.paragraphs]


def test_structure_and_verbatim_text():
    p = m.import_text(STORY)
    assert (p.title, p.author) == ("The Reluctant Teapot", "A. N. Author")
    assert [c.title for c in p.chapters] == ["Chapter 1: Steam", "Chapter 2: Leaves"]
    assert texts(p) == [l for l in STORY.split("\n") if l.strip()][2:]
    assert p.chapters[0].paragraphs[4].kind == "break"
    assert [c.template for c in p.chapters] == ["Text right", "Text left"]


def test_docx_keeps_italics_and_odd_punctuation(tmp_path):
    d = docx.Document()
    d.add_heading("Chapter 1", 1)
    q = d.add_paragraph("I was ")
    q.add_run("quite").italic = True
    q.add_run(" sure—wasn’t I…?!")
    d.save(tmp_path / "a.docx")
    para = m.import_file(tmp_path / "a.docx").chapters[0].paragraphs[1]
    assert para.text == "I was quite sure—wasn’t I…?!"
    assert [para.text[a:b] for a, b in para.italics] == ["quite"]


def test_markdown_escapes():
    b = m.markdown_blocks("“Stop\\!” he *whispered* to snake_case_man.")[0]
    assert b.text == "“Stop!” he whispered to snake_case_man."
    assert b.text[slice(*b.italics[0])] == "whispered"


def test_hard_wrapped_text_is_unwrapped():
    line = "words that run on to the edge of the page and then keep going"
    assert m.text_blocks(f"{line}\n{line}\n\n{line}")[0].text == f"{line} {line}"


def test_sentences():
    t = "Mr. Pell nodded. “What?” she asked. “Yes!” He left… Then rain."
    assert [t[a:b].strip() for a, b in m.sentence_spans(t)] == [
        "Mr. Pell nodded.", "“What?” she asked.", "“Yes!”", "He left…", "Then rain."]


def test_short_work_without_chapters():
    p = m.import_text("An Essay\n\nBy Me Too\n\nOnly paragraph.")
    assert (p.title, p.author, len(p.chapters)) == ("An Essay", "Me Too", 1)


def test_segments_cover_text_through_any_surgery(store):
    ch = store.project.chapters[0]
    print_before = ch.fingerprint()

    def covered():
        for i, p in enumerate(ch.paragraphs):
            segs = [s for s in ch.segments if s.para == i]
            if p.kind != "break":
                assert "".join(ch.seg_text(s) for s in segs) == p.text
    covered()
    t = ch.paragraphs[1].text
    a = t.index("The teapot,")
    sel = ch.isolate(1, a, a + 11)
    assert [ch.seg_text(s).strip() for s in sel] == ["The teapot,"]
    covered()
    m.split_dialogue(ch, 2)
    assert "said the teapot." in [ch.seg_text(s).strip() for s in ch.segments]
    covered()
    while ch.merge_next(next(s.id for s in ch.segments if s.para == 2)):
        pass
    covered()
    assert ch.fingerprint() == print_before


def test_locked_passages_resist(store):
    ch = store.project.chapters[0]
    s = ch.segments[1]
    s.locked = True
    assert not ch.split(s.id, 8) and not ch.merge_next(s.id)
