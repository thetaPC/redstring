"""Finds quotes in a word-timed transcript, to time a draft's cues.

A draft says when each item comes up by quoting the words the hosts say there, not by
giving a time: the transcript's word timings give the time. Matching ignores case, spaces
and punctuation (the speech-to-text model writes "ex -mayor" where a person writes
"ex-mayor"), but a match must start at the start of a word.

The same matching checks that a caption doesn't copy the transcript: captions are our own
words.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Word:
    """One word of the transcript."""

    #: The word as the model wrote it.
    text: str
    #: When it starts, in seconds into the audio file.
    start: float


def load_words(path: Path) -> list[Word]:
    """Reads every word of a transcript.json, in order.

    Args:
        path: The transcript.json that ``redstring-transcribe`` wrote.

    Returns:
        The words with their start times.
    """
    data = json.loads(path.read_text(encoding="utf-8"))
    return [
        Word(text=word["word"], start=float(word["start"]))
        for segment in data["segments"]
        for word in segment.get("words", [])
    ]


def normalize(text: str) -> str:
    """Lowercases text and keeps only letters and digits, for matching.

    Args:
        text: Any text.

    Returns:
        The text with case, spaces and punctuation gone.
    """
    return re.sub(r"[^0-9a-z]", "", text.lower())


def count_words(text: str) -> int:
    """Counts the words in a quote, as a person would.

    Args:
        text: The quote.

    Returns:
        How many words it has that contain a letter or digit.
    """
    return sum(1 for word in text.split() if normalize(word))


class Transcript:
    """A transcript's words, searchable by quote."""

    def __init__(self, words: list[Word]) -> None:
        """Builds the search text: every word normalized and joined, with where each starts.

        Args:
            words: The transcript's words, in order.
        """
        #: The words, in order.
        self.words = words
        #: Where each word starts in ``text``, by word index (only words with letters or digits).
        self._starts: dict[int, int] = {}
        pieces: list[str] = []
        length = 0
        for index, word in enumerate(words):
            piece = normalize(word.text)
            if not piece:
                continue
            self._starts[length] = index
            pieces.append(piece)
            length += len(piece)
        #: Every word normalized and joined, with nothing between them.
        self.text = "".join(pieces)

    def find(self, quote: str, after: float = 0.0) -> list[float]:
        """Finds every place a quote is said, at or after a time.

        Args:
            quote: The words to look for.
            after: Ignore matches that start before this, in seconds into the audio file.

        Returns:
            The start time of each match, in order. Empty if the quote isn't there.
        """
        target = normalize(quote)
        times: list[float] = []
        if not target:
            return times
        position = self.text.find(target)
        while position != -1:
            index = self._starts.get(position)
            at_word_start = index is not None
            if at_word_start and self.words[index].start >= after:
                times.append(self.words[index].start)
            position = self.text.find(target, position + 1)
        return times

    def copied_run(self, parts: list[str], run_words: int) -> str | None:
        """Finds the first run of words in a text that also appears in the transcript.

        Args:
            parts: The text, in pieces; a run never spans two pieces.
            run_words: How many words in a row count as copied.

        Returns:
            The first copied run, as written, or ``None`` if there isn't one.
        """
        for part in parts:
            words = [word for word in part.split() if normalize(word)]
            for first in range(len(words) - run_words + 1):
                run = " ".join(words[first : first + run_words])
                if self.find(run):
                    return run
        return None
