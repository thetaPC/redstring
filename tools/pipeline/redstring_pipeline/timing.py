"""Moves transcript times onto the board's timing, from a few phrases checked by hand.

The podcast host stitches ads into the feed's copy when it's downloaded, so a time in the
transcript is usually ahead of the same moment on Spotify (the main version the board is
timed on). A person notes when a few phrases are said in each official player: one near the
start, one just after each ad break, one near the end.

Between two checked phrases the difference between the copies either jumps (there's an ad
in our copy that Spotify doesn't have, just before the later phrase) or drifts a little
(the two files run at very slightly different speeds). So a time just before a phrase
marked as coming after an ad keeps the earlier phrase's difference, and a time between two
phrases with no ad between them gets a difference in between theirs, in proportion.

The same checks give the other versions' anchors: where each phrase is in the main version
and in, say, the YouTube video.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Check:
    """One phrase, with when it's said in the transcript and in each official player."""

    #: Where it is: "start", "after-mid-roll" or "end".
    where: str
    #: The words, as quoted.
    quote: str
    #: When it's said in the transcript, in seconds into the audio file.
    transcript: float
    #: When it's said in each official player, by source kind (``spotify``, ``youtube``), in
    #: seconds. ``None`` until a person fills it in.
    players: dict[str, float | None]
    #: True if an ad break in our copy comes just before it.
    after_ad: bool = False


def to_main(t: float, checks: list[Check], main: str) -> float:
    """Converts a transcript time to the main version's time.

    Args:
        t: Seconds into the transcript's audio file.
        checks: The checked phrases. Those without a time in the main player are ignored.
        main: The main version's source kind, e.g. ``spotify``.

    Returns:
        The same moment in the main version, in seconds (to 0.1 s). With no checked
        phrases, the time is unchanged.
    """
    known = sorted(
        (check.transcript, check.players[main] - check.transcript, check.after_ad)
        for check in checks
        if check.players.get(main) is not None
    )
    if not known:
        return round(t, 1)
    first_time, first_offset, _ = known[0]
    if t <= first_time:
        return round(t + first_offset, 1)
    for (start, start_offset, _), (end, end_offset, end_after_ad) in zip(
        known, known[1:], strict=False
    ):
        if t >= end:
            continue
        if end_after_ad:
            return round(t + start_offset, 1)
        share = (t - start) / (end - start)
        return round(t + start_offset + share * (end_offset - start_offset), 1)
    return round(t + known[-1][1], 1)


def anchors(checks: list[Check], main: str, other: str) -> list[dict[str, float]]:
    """The anchors that line another version up with the main one.

    Args:
        checks: The checked phrases.
        main: The main version's source kind.
        other: The other version's source kind.

    Returns:
        One ``{"main": …, "source": …}`` per phrase timed in both players, sorted by time.
    """
    pairs = [
        {"main": check.players[main], "source": check.players[other]}
        for check in checks
        if check.players.get(main) is not None and check.players.get(other) is not None
    ]
    return sorted(pairs, key=lambda pair: pair["main"])
