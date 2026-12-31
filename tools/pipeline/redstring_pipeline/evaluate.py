"""Compares a drafted board with a hand-tagged one: what the draft found, missed and added.

Used to judge the draft prompt: draft an episode someone already tagged by hand, then see
how many of the hand-tagged cards the draft has (recall), how many of the draft's cards
are on the hand-tagged board (precision), and how far apart their times are.

A drafted card matches a hand-tagged card with the same ID, or else one pinned within a
window of it (the draft's IDs are its own). Each card matches at most one other: same ID
first, then same type, then the closest in time. A string matches when both its cards
match the two cards of a hand-tagged string.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from statistics import mean, median

from .project import format_clock


@dataclass(frozen=True)
class Card:
    """A card on a board, when it's pinned."""

    #: The evidence ID.
    id: str
    #: The evidence type.
    type: str
    #: The title, for the report.
    title: str
    #: When it's pinned, in seconds on the main version.
    t: float


@dataclass(frozen=True)
class String:
    """A string on a board, when it goes up."""

    #: One end's evidence ID.
    start: str
    #: The other end's evidence ID.
    end: str
    #: The label, for the report.
    label: str
    #: When it goes up, in seconds on the main version.
    t: float


@dataclass
class Score:
    """How well one kind of thing (cards or strings) matches."""

    #: How many the draft has.
    drafted: int = 0
    #: How many the hand-tagged board has.
    tagged: int = 0
    #: How far apart each match's times are, in seconds (draft minus hand-tagged).
    errors: list[float] = field(default_factory=list)

    @property
    def matched(self) -> int:
        """How many matched."""
        return len(self.errors)

    @property
    def precision(self) -> float:
        """The share of the draft's that are on the hand-tagged board."""
        return self.matched / self.drafted if self.drafted else 0.0

    @property
    def recall(self) -> float:
        """The share of the hand-tagged board's that the draft has."""
        return self.matched / self.tagged if self.tagged else 0.0


@dataclass
class Evaluation:
    """The comparison, with what to look at."""

    #: How the cards match.
    cards: Score
    #: How the strings match.
    strings: Score
    #: Each drafted card's hand-tagged match, by drafted ID.
    pairs: dict[str, Card]
    #: Hand-tagged cards the draft doesn't have.
    missed_cards: list[Card]
    #: Drafted cards the hand-tagged board doesn't have.
    extra_cards: list[Card]
    #: Hand-tagged strings the draft doesn't have.
    missed_strings: list[String]
    #: Drafted strings the hand-tagged board doesn't have.
    extra_strings: list[String]
    #: Matched cards, farthest apart in time first: (drafted, hand-tagged).
    worst: list[tuple[Card, Card]]
    #: Cards with different IDs and types, matched by time alone, so maybe not the same
    #: thing: (drafted, hand-tagged).
    loose: list[tuple[Card, Card]]


def match_cards(drafted: list[Card], tagged: list[Card], window_sec: float) -> dict[str, Card]:
    """Pairs drafted cards with hand-tagged ones, each at most once.

    Args:
        drafted: The draft's cards.
        tagged: The hand-tagged board's cards.
        window_sec: Cards with different IDs match only if pinned this close together.

    Returns:
        Each matched drafted card's hand-tagged card, by drafted ID.
    """
    candidates = []
    for draft_card in drafted:
        for tagged_card in tagged:
            same_id = draft_card.id == tagged_card.id
            gap = abs(draft_card.t - tagged_card.t)
            if not same_id and gap > window_sec:
                continue
            rank = (not same_id, draft_card.type != tagged_card.type, gap)
            candidates.append((rank, draft_card, tagged_card))
    candidates.sort(key=lambda candidate: candidate[0])
    pairs: dict[str, Card] = {}
    taken: set[str] = set()
    for _, draft_card, tagged_card in candidates:
        if draft_card.id in pairs or tagged_card.id in taken:
            continue
        pairs[draft_card.id] = tagged_card
        taken.add(tagged_card.id)
    return pairs


def evaluate(
    drafted_cards: list[Card],
    drafted_strings: list[String],
    tagged_cards: list[Card],
    tagged_strings: list[String],
    window_sec: float,
    worst_count: int = 5,
) -> Evaluation:
    """Compares a drafted board with a hand-tagged one.

    Args:
        drafted_cards: The draft's cards.
        drafted_strings: The draft's strings.
        tagged_cards: The hand-tagged board's cards.
        tagged_strings: The hand-tagged board's strings.
        window_sec: Cards with different IDs match only if pinned this close together.
        worst_count: How many of the farthest-apart matches to list.

    Returns:
        The scores and what to look at.
    """
    pairs = match_cards(drafted_cards, tagged_cards, window_sec)
    matched_ids = {card.id for card in pairs.values()}
    by_draft_id = {card.id: card for card in drafted_cards}
    cards = Score(
        drafted=len(drafted_cards),
        tagged=len(tagged_cards),
        errors=[round(by_draft_id[draft_id].t - card.t, 1) for draft_id, card in pairs.items()],
    )
    tagged_by_pair = {frozenset((string.start, string.end)): string for string in tagged_strings}
    strings = Score(drafted=len(drafted_strings), tagged=len(tagged_strings))
    found_pairs: set[frozenset[str]] = set()
    extra_strings = []
    for string in drafted_strings:
        start = pairs.get(string.start)
        end = pairs.get(string.end)
        pair = frozenset((start.id, end.id)) if start and end else None
        tagged_string = tagged_by_pair.get(pair) if pair else None
        if tagged_string is None or pair in found_pairs:
            extra_strings.append(string)
            continue
        found_pairs.add(pair)
        strings.errors.append(round(string.t - tagged_string.t, 1))
    worst = sorted(
        ((by_draft_id[draft_id], card) for draft_id, card in pairs.items()),
        key=lambda pair: -abs(pair[0].t - pair[1].t),
    )
    return Evaluation(
        cards=cards,
        strings=strings,
        pairs=pairs,
        missed_cards=[card for card in tagged_cards if card.id not in matched_ids],
        extra_cards=[card for card in drafted_cards if card.id not in pairs],
        missed_strings=[
            string for pair, string in tagged_by_pair.items() if pair not in found_pairs
        ],
        extra_strings=extra_strings,
        worst=worst[:worst_count],
        loose=[
            (by_draft_id[draft_id], card)
            for draft_id, card in pairs.items()
            if by_draft_id[draft_id].type != card.type and draft_id != card.id
        ],
    )


def _score_line(name: str, score: Score) -> str:
    """One line of the summary table."""
    if not score.errors:
        return f"| {name} | {score.drafted} | {score.tagged} | 0 | 0% | 0% | – | – |"
    errors = [abs(error) for error in score.errors]
    return (
        f"| {name} | {score.drafted} | {score.tagged} | {score.matched} "
        f"| {score.precision:.0%} | {score.recall:.0%} "
        f"| {mean(errors):.1f} s | {median(errors):.1f} s |"
    )


def _card(card: Card) -> str:
    """A card as a report line."""
    return f"{format_clock(card.t)} {card.title} ({card.type}, `{card.id}`)"


def _string(string: String, titles: dict[str, str]) -> str:
    """A string as a report line."""
    start = titles.get(string.start, string.start)
    end = titles.get(string.end, string.end)
    label = f": {string.label}" if string.label else ""
    return f"{format_clock(string.t)} {start} → {end}{label}"


def render(result: Evaluation, slug: str, titles: dict[str, str], notes: list[str]) -> str:
    """Writes the comparison as Markdown.

    Args:
        result: The comparison.
        slug: The episode.
        titles: Every card's title by ID, both boards', for naming string ends.
        notes: Anything to say first, e.g. that the times aren't on the main version yet.

    Returns:
        The report.
    """
    lines = [f"# Draft vs hand-tagged: {slug}", ""]
    lines += [f"> {note}" for note in notes] + ([""] if notes else [])
    lines += [
        "| | Drafted | Hand-tagged | Matched | Precision | Recall | Mean error | Median error |",
        "|---|---|---|---|---|---|---|---|",
        _score_line("Cards", result.cards),
        _score_line("Strings", result.strings),
    ]
    sections = [
        ("Cards the draft missed", [_card(card) for card in result.missed_cards]),
        ("Cards only the draft has", [_card(card) for card in result.extra_cards]),
        (
            "Matched by time, but of different types: the same thing?",
            [f"{_card(draft)} matched {_card(tagged)}" for draft, tagged in result.loose],
        ),
        (
            "Farthest apart in time (drafted vs hand-tagged)",
            [
                f"{draft.t - tagged.t:+.1f} s: {draft.title} at {format_clock(draft.t)}, "
                f"hand-tagged {tagged.title} at {format_clock(tagged.t)}"
                for draft, tagged in result.worst
                if abs(draft.t - tagged.t) >= 0.05
            ],
        ),
        (
            "Strings the draft missed",
            [_string(string, titles) for string in result.missed_strings],
        ),
        (
            "Strings only the draft has",
            [_string(string, titles) for string in result.extra_strings],
        ),
    ]
    for heading, entries in sections:
        if entries:
            lines += ["", f"## {heading}", ""] + [f"- {entry}" for entry in entries]
    return "\n".join(lines) + "\n"
