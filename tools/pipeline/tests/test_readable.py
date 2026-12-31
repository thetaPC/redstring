"""Tests for the readable transcript: paragraphs, timestamps and the length warning."""

from redstring_pipeline.project import format_clock
from redstring_pipeline.readable import Paragraph, Segment, render_markdown, to_paragraphs
from redstring_pipeline.transcribe import length_note


def test_new_paragraph_after_a_pause():
    """A pause of at least the gap starts a new paragraph; shorter ones don't."""
    segments = [Segment(0, 4, "Hello."), Segment(4.5, 8, "Welcome."), Segment(10, 12, "Today:")]
    assert to_paragraphs(segments, gap_sec=1.5, max_sec=40) == [
        Paragraph(0, "Hello. Welcome."),
        Paragraph(10, "Today:"),
    ]


def test_new_paragraph_when_one_runs_long():
    """Without pauses, paragraphs are still cut so timestamps stay frequent."""
    segments = [Segment(t, t + 10, f"s{t}") for t in range(0, 60, 10)]
    assert [p.start for p in to_paragraphs(segments, gap_sec=1.5, max_sec=25)] == [0, 30]


def test_drops_empty_segments():
    """Silence the model returned as empty text doesn't make empty paragraphs."""
    assert to_paragraphs([Segment(0, 1, "  "), Segment(5, 6, "Hi")], 1.5, 40) == [
        Paragraph(5, "Hi")
    ]


def test_markdown_has_times_in_both_forms():
    """Each paragraph shows m:ss for reading and seconds for cue times."""
    text = render_markdown("The Case", ["A note."], [Paragraph(754.25, "Look at this.")])
    assert text.startswith("# The Case: transcript\n\n> A note.\n")
    assert "**[12:34 · 754.2]** Look at this." in text


def test_length_note():
    """Only a difference beyond the tolerance is explained."""
    assert length_note(3104, 3103.3, 2) is None
    assert "2:14 (134.7 s) longer" in length_note(3238, 3103.3, 2)
    assert "shorter" in length_note(3000, 3103.3, 2)


def test_format_clock():
    """Same format as the app."""
    assert [format_clock(s) for s in (0, 75.9, 3725)] == ["0:00", "1:15", "1:02:05"]
