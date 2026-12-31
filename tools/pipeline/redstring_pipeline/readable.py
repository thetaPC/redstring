"""Turns a word-timed transcript into a readable one, for scanning an episode by eye.

Reading is much faster than listening, so this is how a person checks a draft for
evidence it missed. Each paragraph starts with its time, as m:ss and in seconds (the
seconds can go straight into a cue's ``t``, once converted to the main version's timing).
"""

from __future__ import annotations

from dataclasses import dataclass

from .project import format_clock


@dataclass(frozen=True)
class Segment:
    """One stretch of speech, as the speech-to-text model split it."""

    #: Start, in seconds into the audio file.
    start: float
    #: End, in seconds into the audio file.
    end: float
    #: What was said.
    text: str


@dataclass(frozen=True)
class Paragraph:
    """Consecutive segments shown together."""

    #: Start of the first segment, in seconds.
    start: float
    #: The segments' text, joined.
    text: str


def to_paragraphs(segments: list[Segment], gap_sec: float, max_sec: float) -> list[Paragraph]:
    """Groups segments into paragraphs.

    A new paragraph starts after a pause of at least ``gap_sec``, or once a paragraph has
    run for ``max_sec``, so there's a timestamp at least that often.

    Args:
        segments: The transcript's segments, in order.
        gap_sec: Pause that starts a new paragraph, in seconds.
        max_sec: Longest a paragraph may run before a new one starts, in seconds.

    Returns:
        The paragraphs, in order. Segments with no text are dropped.
    """
    paragraphs: list[Paragraph] = []
    start = 0.0
    texts: list[str] = []
    previous_end = None
    for segment in segments:
        text = segment.text.strip()
        if not text:
            continue
        new_paragraph = previous_end is None or (
            segment.start - previous_end >= gap_sec or segment.start - start >= max_sec
        )
        if new_paragraph:
            if texts:
                paragraphs.append(Paragraph(start, " ".join(texts)))
            start, texts = segment.start, []
        texts.append(text)
        previous_end = segment.end
    if texts:
        paragraphs.append(Paragraph(start, " ".join(texts)))
    return paragraphs


def render_markdown(title: str, header_notes: list[str], paragraphs: list[Paragraph]) -> str:
    """Formats a readable transcript as Markdown.

    Args:
        title: The episode's title.
        header_notes: Lines to show under the title (where the times come from, warnings).
        paragraphs: The transcript's paragraphs.

    Returns:
        The Markdown text.
    """
    lines = [f"# {title}: transcript", ""]
    lines += [f"> {note}" for note in header_notes]
    lines.append("")
    for paragraph in paragraphs:
        stamp = f"**[{format_clock(paragraph.start)} · {paragraph.start:.1f}]**"
        lines += [f"{stamp} {paragraph.text}", ""]
    return "\n".join(lines)
