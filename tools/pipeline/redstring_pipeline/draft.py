"""Checks an AI's draft of a board against the transcript, then writes the episode files.

Three steps, each its own command:

1. ``redstring-draft prompt <slug>`` writes ``.work/<slug>/draft-prompt.md``: what to draft,
   the rules, the format of draft.json, then the readable transcript. Give it to an AI
   (the transcript may be sent to one), which writes ``.work/<slug>/draft.json``.
2. ``redstring-draft check <slug>`` finds every quote in the transcript and reports what's
   wrong, which items the hosts call unverified, and the check phrases. It writes
   ``.work/<slug>/timing.json`` for a person to fill in: when each check phrase is said in
   each official player.
3. ``redstring-draft write <slug>`` moves the times onto the main version and writes
   evidence.json, cues.json, typed-cards.json, maps.json and the other versions' anchors.

Every cue is written ``reviewed: false``: a person reviews the board before it's shown.
Nothing here is committed but what ``write`` puts in episodes/<slug>/.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import zlib
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from .evaluate import Card, String, evaluate, render
from .project import EPISODES_DIR, REPO_ROOT, format_clock, load_config, work_dir
from .quotes import Transcript, count_words, load_words
from .timing import Check, anchors, to_main

#: The evidence types, from schema/evidence.schema.json.
EVIDENCE_SCHEMA = REPO_ROOT / "schema" / "evidence.schema.json"
#: An evidence ID: kebab-case.
ID_PATTERN = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
#: Types that may have typed text drawn as their picture (``card`` in the draft).
CARD_TYPES = {"document", "clipping", "note", "person"}
#: Types that may have a still map as their picture (``map`` in the draft).
MAP_TYPES = {"map", "location"}
#: Where a check phrase may be.
CHECK_PLACES = ("start", "after-ad", "end")
#: Line width of episode.json, as the rest of the repo's JSON is formatted.
PRINT_WIDTH = 100


@dataclass
class Settings:
    """The limits the draft is checked against, from the config and the schemas."""

    #: Fewest words in a quote.
    min_quote_words: int
    #: Seconds between the later card's pin and its string (or focus).
    after_pin_sec: float
    #: Most words in a row a caption may copy from the transcript.
    max_copied_words: int
    #: Longest string label.
    label_max: int
    #: Longest title.
    title_max: int
    #: Longest caption.
    caption_max: int
    #: The evidence types.
    types: list[str]

    @classmethod
    def load(cls) -> Settings:
        """Reads the settings from redstring.config.json and the evidence schema.

        Returns:
            The settings.
        """
        config = load_config()
        draft = config["draft"]
        schema = json.loads(EVIDENCE_SCHEMA.read_text(encoding="utf-8"))
        properties = schema["$defs"]["Evidence"]["properties"]
        return cls(
            min_quote_words=draft["minQuoteWords"],
            after_pin_sec=draft["connectAfterPinSec"],
            max_copied_words=draft["maxCopiedCaptionWords"],
            label_max=config["cues"]["connectLabelMaxLength"],
            title_max=properties["title"]["maxLength"],
            caption_max=properties["caption"]["maxLength"],
            types=schema["$defs"]["EvidenceType"]["enum"],
        )


@dataclass
class Checked:
    """What ``check`` found: the problems, and the draft's moments with transcript times."""

    #: Mistakes that stop ``write``, each naming the part of the draft it's in.
    problems: list[str] = field(default_factory=list)
    #: Things worth a look that don't stop ``write``.
    warnings: list[str] = field(default_factory=list)
    #: Every item's ID, timed or not.
    ids: set[str] = field(default_factory=set)
    #: When each item comes up, by ID, in transcript seconds.
    pins: dict[str, float] = field(default_factory=dict)
    #: Each string: (from, to, label, transcript seconds).
    strings: list[tuple[str, str, str, float]] = field(default_factory=list)
    #: Each focus: (evidence, transcript seconds).
    focus: list[tuple[str, float]] = field(default_factory=list)
    #: The check phrases, with transcript times and no player times yet.
    checks: list[Check] = field(default_factory=list)
    #: The items the hosts call unverified: (ID, transcript seconds, why).
    unverified: list[tuple[str, float, str]] = field(default_factory=list)


def _text(entry: dict[str, Any], key: str) -> str:
    """Reads a string field, or an empty string if it's missing or not a string."""
    value = entry.get(key)
    return value.strip() if isinstance(value, str) else ""


def _list(draft: dict[str, Any], key: str) -> list[dict[str, Any]]:
    """Reads a list of objects from the draft, skipping anything that isn't an object."""
    value = draft.get(key, [])
    if not isinstance(value, list):
        return []
    return [entry for entry in value if isinstance(entry, dict)]


def _time_quote(
    where: str,
    entry: dict[str, Any],
    transcript: Transcript,
    settings: Settings,
    result: Checked,
) -> float | None:
    """Finds when an entry's quote is said.

    Without ``after``, the quote must be said exactly once. With ``after`` (earlier words,
    themselves said somewhere), the quote's first time after them counts.

    Args:
        where: Names the entry in messages, e.g. ``item "first-letter"``.
        entry: The draft entry, with ``quote`` and maybe ``after``.
        transcript: The searchable transcript.
        settings: The limits.
        result: Where problems go.

    Returns:
        The quote's time in transcript seconds, or ``None`` if there's a problem.
    """
    quote = _text(entry, "quote")
    after = _text(entry, "after")
    if not quote:
        result.problems.append(f"{where}: no quote")
        return None
    if count_words(quote) < settings.min_quote_words:
        result.problems.append(
            f"{where}: quote is shorter than {settings.min_quote_words} words: {quote!r}"
        )
        return None
    if after:
        after_times = transcript.find(after)
        if not after_times:
            result.problems.append(f"{where}: 'after' words not found: {after!r}")
            return None
        times = transcript.find(quote, after=after_times[0])
        if not times:
            result.problems.append(f"{where}: quote not found after {after!r}: {quote!r}")
            return None
        return times[0]
    times = transcript.find(quote)
    if not times:
        result.problems.append(f"{where}: quote not found: {quote!r}")
        return None
    if len(times) > 1:
        said_at = ", ".join(format_clock(time) for time in times)
        result.problems.append(
            f"{where}: quote is said {len(times)} times ({said_at}); make it longer or add "
            f"'after': {quote!r}"
        )
        return None
    return times[0]


def unquoted(text: str) -> list[str]:
    """Splits a caption into the parts outside double quotes.

    Words in double quotes quote the evidence itself (a letter, a sign), which is allowed;
    the rest must be our own words.

    Args:
        text: A caption.

    Returns:
        The parts outside quotes, in order.
    """
    return re.split(r'"[^"]*"', text)


def _check_items(
    draft: dict[str, Any], transcript: Transcript, settings: Settings, result: Checked
) -> None:
    """Checks the items: IDs, types, titles, captions, cards, maps and quotes."""
    for index, item in enumerate(_list(draft, "items"), start=1):
        item_id = _text(item, "id")
        where = f'item "{item_id}"' if item_id else f"item {index}"
        item_type = _text(item, "type")
        title = _text(item, "title")
        caption = _text(item, "caption")
        if not ID_PATTERN.match(item_id):
            result.problems.append(f"{where}: id must be kebab-case (lowercase, digits, -)")
        elif item_id in result.ids:
            result.problems.append(f"{where}: id used twice")
        result.ids.add(item_id)
        if item_type not in settings.types:
            result.problems.append(f"{where}: type must be one of {', '.join(settings.types)}")
        if not title or len(title) > settings.title_max:
            result.problems.append(f"{where}: title must be 1 to {settings.title_max} characters")
        if len(caption) > settings.caption_max:
            result.problems.append(f"{where}: caption is over {settings.caption_max} characters")
        copied = transcript.copied_run(unquoted(caption), settings.max_copied_words + 1)
        if copied:
            result.problems.append(
                f"{where}: caption copies the transcript ({copied!r}); use our own words"
            )
        _check_picture(where, item, item_type, result)
        time = _time_quote(where, item, transcript, settings, result)
        if time is None or not item_id:
            continue
        result.pins.setdefault(item_id, time)
        why = _text(item, "unverified")
        if why:
            result.unverified.append((item_id, time, why))


def _check_picture(where: str, item: dict[str, Any], item_type: str, result: Checked) -> None:
    """Checks an item's typed ``card`` or still ``map``, if it has one."""
    card = item.get("card")
    place = item.get("map")
    if card is not None:
        body = card.get("body") if isinstance(card, dict) else None
        body_ok = isinstance(body, list) and all(isinstance(line, str) for line in body)
        card_ok = isinstance(card, dict) and _text(card, "heading") and _text(card, "alt")
        if item_type not in CARD_TYPES:
            result.problems.append(f"{where}: only {', '.join(sorted(CARD_TYPES))} have a card")
        elif not (card_ok and body_ok):
            result.problems.append(f"{where}: card needs heading, body (list of lines) and alt")
    if place is not None:
        numbers_ok = isinstance(place, dict) and all(
            isinstance(place.get(key), int | float) for key in ("lat", "lon")
        )
        zoom_ok = isinstance(place, dict) and isinstance(place.get("zoom"), int)
        if item_type not in MAP_TYPES:
            result.problems.append(f"{where}: only {', '.join(sorted(MAP_TYPES))} have a map")
        elif not (numbers_ok and zoom_ok and _text(place, "alt")):
            result.problems.append(f"{where}: map needs lat, lon, a whole-number zoom and alt")
    if card is not None and place is not None:
        result.problems.append(f"{where}: has both a card and a map; pick one")


def _check_strings(
    draft: dict[str, Any], transcript: Transcript, settings: Settings, result: Checked
) -> None:
    """Checks the strings: both ends exist, labels fit, quotes are found."""
    pairs: set[frozenset[str]] = set()
    for index, string in enumerate(_list(draft, "strings"), start=1):
        start = _text(string, "from")
        end = _text(string, "to")
        label = _text(string, "label")
        where = f"string {index} ({start} → {end})"
        pair = frozenset((start, end))
        missing = [end_id for end_id in (start, end) if end_id not in result.ids]
        if missing:
            result.problems.append(f"{where}: no item called {', '.join(missing)}")
        if start == end:
            result.problems.append(f"{where}: joins an item to itself")
        if pair in pairs:
            result.problems.append(f"{where}: these two items are already joined")
        pairs.add(pair)
        if not label or len(label) > settings.label_max:
            result.problems.append(f"{where}: label must be 1 to {settings.label_max} characters")
        time = _time_quote(where, string, transcript, settings, result)
        untimed = any(end_id not in result.pins for end_id in (start, end))
        if time is None or untimed:
            continue
        later_pin = max(result.pins[start], result.pins[end])
        if time < later_pin:
            result.warnings.append(
                f"{where}: quote ({format_clock(time)}) comes before a card is pinned "
                f"({format_clock(later_pin)}); the string goes up just after it"
            )
        result.strings.append((start, end, label, time))


def _check_focus(
    draft: dict[str, Any], transcript: Transcript, settings: Settings, result: Checked
) -> None:
    """Checks the focus moments: the item exists and the quote is found after its pin."""
    for index, moment in enumerate(_list(draft, "focus"), start=1):
        evidence = _text(moment, "evidence")
        where = f"focus {index} ({evidence})"
        if evidence not in result.ids:
            result.problems.append(f"{where}: no item called {evidence!r}")
        time = _time_quote(where, moment, transcript, settings, result)
        if time is None or evidence not in result.pins:
            continue
        if time <= result.pins[evidence]:
            result.warnings.append(f"{where}: quote comes before the item is pinned")
        result.focus.append((evidence, time))


def _check_phrases(
    draft: dict[str, Any], transcript: Transcript, settings: Settings, result: Checked
) -> None:
    """Checks the check phrases: one at the start, one at the end, each found once."""
    places = []
    for index, phrase in enumerate(_list(draft, "checks"), start=1):
        place = _text(phrase, "where")
        where = f"check {index} ({place})"
        places.append(place)
        if place not in CHECK_PLACES:
            result.problems.append(f"{where}: 'where' must be one of {', '.join(CHECK_PLACES)}")
        time = _time_quote(where, phrase, transcript, settings, result)
        if time is None:
            continue
        result.checks.append(
            Check(
                where=place,
                quote=_text(phrase, "quote"),
                transcript=time,
                players={},
                after_ad=place == "after-ad",
            )
        )
    for needed in ("start", "end"):
        if needed not in places:
            result.problems.append(f"checks: no {needed!r} phrase")
    result.checks.sort(key=lambda check: check.transcript)


def check_draft(draft: dict[str, Any], transcript: Transcript, settings: Settings) -> Checked:
    """Checks a draft against the transcript.

    Args:
        draft: The parsed draft.json.
        transcript: The episode's transcript.
        settings: The limits.

    Returns:
        The problems and warnings, and every moment with its transcript time.
    """
    result = Checked()
    if not _list(draft, "items"):
        result.problems.append("draft: no items")
    _check_items(draft, transcript, settings, result)
    _check_strings(draft, transcript, settings, result)
    _check_focus(draft, transcript, settings, result)
    _check_phrases(draft, transcript, settings, result)
    return result


def merge_timing(checks: list[Check], kinds: list[str], saved: dict[str, Any]) -> list[Check]:
    """Gives each check phrase the player times already written in timing.json.

    A phrase keeps its times as long as its quote is unchanged, so running ``check`` again
    never loses what a person filled in.

    Args:
        checks: The check phrases just found.
        kinds: The episode's source kinds, main first.
        saved: The parsed timing.json, or an empty dict.

    Returns:
        The phrases with every kind's time (``None`` where unknown).
    """
    known = {
        entry.get("quote"): entry for entry in saved.get("checks", []) if isinstance(entry, dict)
    }
    merged = []
    for check in checks:
        entry = known.get(check.quote, {})
        players = {kind: entry.get(kind) for kind in kinds}
        merged.append(
            Check(
                where=check.where,
                quote=check.quote,
                transcript=check.transcript,
                players=players,
                after_ad=check.after_ad,
            )
        )
    return merged


def timing_file(checks: list[Check], kinds: list[str]) -> dict[str, Any]:
    """Builds timing.json.

    Args:
        checks: The check phrases with what's known of their player times.
        kinds: The episode's source kinds, main first.

    Returns:
        The file's content.
    """
    return {
        "$comment": (
            "When each phrase is said in each official player, in seconds (the dev server's "
            "'copy t' button). Fill in every null, then run redstring-draft write. 'transcript' "
            "is when it's said in our downloaded copy."
        ),
        "main": kinds[0] if kinds else None,
        "checks": [
            {
                "where": check.where,
                "quote": check.quote,
                "transcript": round(check.transcript, 1),
                **{kind: check.players.get(kind) for kind in kinds},
            }
            for check in checks
        ],
    }


def build_cues(checked: Checked, convert: Any, after_pin_sec: float) -> list[dict[str, Any]]:
    """Builds cues.json from the checked draft.

    Args:
        checked: The checked draft.
        convert: Turns a transcript time into the main version's time.
        after_pin_sec: Seconds between the later card's pin and a string or focus.

    Returns:
        The cues sorted by time (pins first at the same time), IDs c01, c02, ….
    """
    pins = {item_id: convert(time) for item_id, time in checked.pins.items()}
    moments: list[tuple[float, int, dict[str, Any]]] = []
    for item_id, time in pins.items():
        moments.append((time, 0, {"action": "pin", "evidence": item_id}))
    for start, end, label, time in checked.strings:
        later_pin = max(pins[start], pins[end]) + after_pin_sec
        cue = {"action": "connect", "from": start, "to": end, "label": label}
        moments.append((round(max(convert(time), later_pin), 1), 1, cue))
    for evidence, time in checked.focus:
        after_pin = pins[evidence] + after_pin_sec
        cue = {"action": "focus", "evidence": evidence}
        moments.append((round(max(convert(time), after_pin), 1), 2, cue))
    moments.sort(key=lambda moment: (moment[0], moment[1]))
    digits = max(2, len(str(len(moments))))
    return [
        {"id": f"c{number:0{digits}d}", "t": time, **cue, "reviewed": False}
        for number, (time, _, cue) in enumerate(moments, start=1)
    ]


def layout(
    item_ids: list[str],
    types: dict[str, str],
    card_sizes: dict[str, dict[str, int]],
    board_width: int,
    draft_settings: dict[str, Any],
) -> dict[str, dict[str, int]]:
    """Places new cards in rows across the board, in the order given.

    Args:
        item_ids: The items, in pin order.
        types: Each item's type, by ID.
        card_sizes: The config's card sizes by type.
        board_width: The board's width.
        draft_settings: The config's draft section (margin, gaps, tilt).

    Returns:
        Each item's ``board`` (x, y, rotate), by ID. The tilt comes from the ID, so the
        same draft always lays out the same way.
    """
    margin = draft_settings["layoutMargin"]
    gap_x = draft_settings["layoutGapX"]
    gap_y = draft_settings["layoutGapY"]
    max_tilt = draft_settings["maxTiltDegrees"]
    x = margin
    y = margin
    row_height = 0
    placed = {}
    for item_id in item_ids:
        size = card_sizes[types[item_id]]
        overflows = x > margin and x + size["width"] > board_width - margin
        if overflows:
            x = margin
            y += row_height + gap_y
            row_height = 0
        tilt = zlib.crc32(item_id.encode()) % (2 * max_tilt + 1) - max_tilt
        placed[item_id] = {"x": x, "y": y, "rotate": tilt}
        x += size["width"] + gap_x
        row_height = max(row_height, size["height"])
    return placed


#: Fields of an evidence entry already on the board that a new draft keeps: the picture
#: and where a person put the card.
KEPT_FIELDS = ("alt", "src", "credit", "license", "sourceUrl", "photoStyle", "board")


def build_evidence(
    items: list[dict[str, Any]],
    boards: dict[str, dict[str, int]],
    existing: list[dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    """Builds evidence.json: one stub per item, with no picture yet.

    The card and map tools add ``src``, ``credit``, ``license`` and ``sourceUrl`` for items
    with a ``card`` or ``map``; other pictures are found by hand. An item already on the
    board (same ID) keeps its picture and place, so drafting again loses no work.

    Args:
        items: The draft's items, in pin order.
        boards: Each item's place on the board.
        existing: The evidence entries already there, if any.

    Returns:
        The evidence entries.
    """
    before = {entry.get("id"): entry for entry in existing or []}
    entries = []
    for item in items:
        entry: dict[str, Any] = {"id": item["id"], "type": item["type"], "title": item["title"]}
        caption = _text(item, "caption")
        picture = item.get("card") or item.get("map")
        if caption:
            entry["caption"] = caption
        if isinstance(picture, dict):
            entry["alt"] = picture["alt"]
        entry["board"] = boards[item["id"]]
        tags = item.get("tags")
        if isinstance(tags, list) and tags:
            entry["tags"] = tags
        kept = {
            key: value for key, value in before.get(item["id"], {}).items() if key in KEPT_FIELDS
        }
        entries.append(_in_schema_order({**entry, **kept}))
    return entries


def _in_schema_order(entry: dict[str, Any]) -> dict[str, Any]:
    """Puts an evidence entry's fields in the order the repo's files use."""
    order = (
        "id",
        "type",
        "title",
        "caption",
        "alt",
        "src",
        "credit",
        "license",
        "sourceUrl",
        "photoStyle",
        "board",
    )
    first = {key: entry[key] for key in order if key in entry}
    return {**first, **{key: value for key, value in entry.items() if key not in first}}


def merge_pictures(existing: list[dict[str, Any]], new: list[dict[str, Any]]) -> list[Any]:
    """Merges new cards or maps into a typed-cards.json or maps.json list, by ID.

    Args:
        existing: The entries already in the file.
        new: The draft's entries.

    Returns:
        The existing entries with same-ID ones replaced, then the new ones.
    """
    new_ids = {entry["id"] for entry in new}
    return [entry for entry in existing if entry.get("id") not in new_ids] + new


def format_cues(cues: list[dict[str, Any]]) -> str:
    """Formats cues.json the way the repo keeps it, as the editor's export does too.

    One cue per line, spaced like the repo's other JSON (``{ "id": "c01", "t": 45.0, … }``),
    with times always written with a decimal.

    Args:
        cues: The cues.

    Returns:
        The file's text.
    """
    lines = [_cue_line(cue) for cue in cues]
    return "[\n" + ",\n".join(f"  {line}" for line in lines) + "\n]\n"


def _cue_line(cue: dict[str, Any]) -> str:
    """One cue on one line: ``{ "id": "c01", "t": 45.0, … }``."""
    fields = []
    for key, value in cue.items():
        written = float(value) if key == "t" else value
        fields.append(f"{json.dumps(key)}: {json.dumps(written, ensure_ascii=False)}")
    return "{ " + ", ".join(fields) + " }"


def format_json(value: Any, indent: int = 0, column: int | None = None) -> str:
    """Formats JSON like Prettier: on one line when it fits, spread out when it doesn't.

    Args:
        value: Any JSON value.
        indent: How far the value's lines are indented.
        column: Where on its line the value starts (after a key, say). Defaults to ``indent``.

    Returns:
        The formatted JSON.
    """
    start = indent if column is None else column
    flat = _flat(value)
    fits = start + len(flat) <= PRINT_WIDTH
    if fits or not isinstance(value, dict | list) or not value:
        return flat
    inner = indent + 2
    pad = " " * inner
    if isinstance(value, list):
        parts = [pad + format_json(entry, inner) for entry in value]
        return "[\n" + ",\n".join(parts) + "\n" + " " * indent + "]"
    parts = []
    for key, entry in value.items():
        prefix = f"{json.dumps(key)}: "
        parts.append(pad + prefix + format_json(entry, inner, inner + len(prefix)))
    return "{\n" + ",\n".join(parts) + "\n" + " " * indent + "}"


def _flat(value: Any) -> str:
    """Formats JSON on one line, with Prettier's spacing: ``{ "a": 1 }``, ``[1, 2]``."""
    if isinstance(value, dict):
        if not value:
            return "{}"
        parts = [f"{json.dumps(key)}: {_flat(entry)}" for key, entry in value.items()]
        return "{ " + ", ".join(parts) + " }"
    if isinstance(value, list):
        return "[" + ", ".join(_flat(entry) for entry in value) + "]"
    return json.dumps(value, ensure_ascii=False)


def report(checked: Checked, slug: str, kinds: list[str]) -> str:
    """Writes the check's report, for the terminal and draft-report.md.

    Args:
        checked: The checked draft.
        slug: The episode.
        kinds: The episode's source kinds, main first.

    Returns:
        The report in Markdown.
    """
    lines = [f"# Draft check: {slug}", ""]
    lines.append(
        f"{len(checked.ids)} items, {len(checked.strings)} strings, "
        f"{len(checked.focus)} focus moments, {len(checked.checks)} check phrases timed."
    )
    sections = [
        ("Problems (fix these in draft.json)", checked.problems),
        ("Worth a look", checked.warnings),
        (
            "Unverified: the hosts say these aren't confirmed",
            [
                f"{format_clock(time)} {item_id}: {why}"
                for item_id, time, why in sorted(checked.unverified, key=lambda item: item[1])
            ],
        ),
    ]
    for heading, entries in sections:
        if entries:
            lines += ["", f"## {heading}", ""] + [f"- {entry}" for entry in entries]
    if checked.checks:
        players = ", ".join(kinds) if kinds else "no official player (mock clock)"
        lines += [
            "",
            f"## Check phrases: note when each is said on {players}",
            "",
            f"Fill them in in .work/{slug}/timing.json.",
            "",
        ]
        lines += [
            f'- {check.where}, {format_clock(check.transcript)} in our copy: "{check.quote}"'
            for check in checked.checks
        ]
    return "\n".join(lines) + "\n"


PROMPT = """# Draft a corkboard for "{title}"

You're drafting a board for redstring, a corkboard that plays alongside a true-crime and
mystery podcast episode. As the hosts bring up a piece of evidence, its card is pinned to
the board, and red string joins cards the hosts link. A person reviews everything you
write before anyone sees it.

Read the transcript at the end, then write one JSON file (`draft.json`) in the format
below. Write only the JSON.

## What goes on the board

- **Case evidence only**: the people, places, documents, objects, events and theories of
  the case. Skip the hosts' tangents, jokes, trivia, other cases mentioned in passing,
  films and shows about the case, ads, and anything about the podcast itself.
- About 15 to 30 items for an hour-long episode. One item per thing: a person who comes up
  ten times is one card.
- **Never a private home's exact location**: map the town instead. No map pin or photo of
  a home the owners asked to keep private.

## Each item

- `id`: kebab-case, unique (`first-letter`, `derek-broaddus`).
- `type`: one of {types}. `note` = a fact or event as a typed card,
  `person` = someone in the case, `document` = a letter, report or record,
  `clipping` = a news article, `location` = a place, `map` = an area, `photo` = a picture
  of something.
- `title`: short and neutral, at most {title_max} characters.
- `caption`: one to three sentences in **our own words**, at most {caption_max}
  characters. Never copy the transcript: more than {max_copied} words in a row from it are refused,
  except inside double quotes when quoting the evidence itself (a letter's words, say).
  State facts as the episode presents them.
- `tags`: one or two short lowercase groups (`people`, `places`, `letters`, `suspects`…).
- `quote`: the exact words (at least {min_words}, best 6 to 12) from the transcript where
  the hosts start talking about the item: the moment its card should turn over. Copy them
  exactly as written there. They must be said only once in the episode; if they repeat,
  add `after`: a few exact words said shortly before them.
- `unverified`: only if the hosts say this is unconfirmed, a rumor or unproven: a short
  note why. Leave it out otherwise.
- `card` (document, clipping, note, person, optional): text to typeset as the card's
  picture when there's no real picture to use, for a letter read out on the episode, say:
  `{{"from": "…" (optional), "heading": "…", "body": ["line", "…"], "alt": "…"}}`. Short
  quotes as read on the episode, or our own summary.
- `map` (location, map, optional): `{{"lat": …, "lon": …, "zoom": 13, "alt": "Street map
  of …"}}`. Zoom about 13 for a town, 16 for a street. Only places you're sure of; a person
  checks every one.

## Strings

Join two items when the hosts link them (`"from"`, `"to"`, both item IDs). `label`: a few
words saying how they're linked, at most {label_max} characters (`bought it, 2014`,
`wrote to`). `quote`: the exact words where the hosts make the link (and `after` if they
repeat). A string goes up just after both its cards are pinned.

## Focus

Optional: when the hosts come back to an earlier item and talk about it at length,
`{{"evidence": "<item id>", "quote": "…"}}`.

## Check phrases

Pick phrases (exact words, said once) that a person will find in each official player to
line the timing up. Our downloaded copy has ads stitched in that the players don't, so:

- `"start"`: one near the start, once the episode proper has begun (after any ad at the top).
- `"after-ad"`: one just after each ad break in the middle: the first words when the
  episode resumes.
- `"end"`: one near the end, before any closing ad.

## Format

```json
{{
  "items": [
    {{"id": "…", "type": "…", "title": "…", "caption": "…", "tags": ["…"],
      "quote": "…", "after": "… (optional)", "unverified": "… (optional)",
      "card": {{…}} or "map": {{…}} (optional)}}
  ],
  "strings": [{{"from": "…", "to": "…", "label": "…", "quote": "…"}}],
  "focus": [{{"evidence": "…", "quote": "…"}}],
  "checks": [{{"where": "start", "quote": "…"}}, {{"where": "after-ad", "quote": "…"}},
    {{"where": "end", "quote": "…"}}]
}}
```

US English, straight quotes (' and "), dates like "January 19, 2010".

## Transcript

{transcript}
"""


def _read_json(path: Path, default: Any = None) -> Any:
    """Reads a JSON file, or returns ``default`` if it doesn't exist."""
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def _write_json(path: Path, value: Any) -> None:
    """Writes JSON with 2-space indent, like the repo's episode files."""
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def _episode(slug: str) -> dict[str, Any]:
    """Reads episode.json, or exits if the episode doesn't exist."""
    data = _read_json(EPISODES_DIR / slug / "episode.json")
    if data is None:
        raise SystemExit(f"No episode called {slug!r}.")
    return data


def _load_transcript(slug: str) -> Transcript:
    """Reads the episode's transcript, or exits saying how to make one."""
    path = work_dir(slug) / "transcript.json"
    if not path.exists():
        raise SystemExit(f"No transcript yet: run redstring-transcribe {slug} first.")
    return Transcript(load_words(path))


def _run_check(
    slug: str, draft_path: Path | None = None, quiet: bool = False
) -> tuple[Checked, list[str], dict[str, Any]]:
    """Checks the draft, writes timing.json and draft-report.md, and prints the report.

    Args:
        slug: The episode.
        draft_path: The draft to check. Defaults to .work/<slug>/draft.json.
        quiet: Don't print the report.

    Returns:
        The checked draft, the episode's source kinds (main first), and the draft.
    """
    folder = work_dir(slug)
    draft_path = draft_path or folder / "draft.json"
    if not draft_path.exists():
        raise SystemExit(f"No draft yet: write {draft_path} (see redstring-draft prompt).")
    try:
        draft = json.loads(draft_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as error:
        raise SystemExit(f"{draft_path} isn't valid JSON: {error}") from error
    if not isinstance(draft, dict):
        raise SystemExit(f"{draft_path} must hold one object with items, strings, focus, checks.")
    kinds = [source["kind"] for source in _episode(slug).get("sources", [])]
    checked = check_draft(draft, _load_transcript(slug), Settings.load())
    timing_path = folder / "timing.json"
    checked.checks = merge_timing(checked.checks, kinds, _read_json(timing_path, {}))
    if checked.checks:
        _write_json(timing_path, timing_file(checked.checks, kinds))
    text = report(checked, slug, kinds)
    (folder / "draft-report.md").write_text(text, encoding="utf-8")
    if not quiet:
        print(text, end="")
    return checked, kinds, draft


def run_prompt(slug: str) -> int:
    """Writes draft-prompt.md: the instructions, then the readable transcript."""
    episode = _episode(slug)
    settings = Settings.load()
    transcript_path = work_dir(slug) / "transcript.md"
    if not transcript_path.exists():
        raise SystemExit(f"No transcript yet: run redstring-transcribe {slug} first.")
    prompt = PROMPT.format(
        title=episode["title"],
        types=", ".join(settings.types),
        title_max=settings.title_max,
        caption_max=settings.caption_max,
        max_copied=settings.max_copied_words,
        min_words=settings.min_quote_words,
        label_max=settings.label_max,
        transcript=transcript_path.read_text(encoding="utf-8"),
    )
    path = work_dir(slug) / "draft-prompt.md"
    path.write_text(prompt, encoding="utf-8")
    print(f"Wrote {path.relative_to(REPO_ROOT)}. Have an AI write .work/{slug}/draft.json from it.")
    return 0


def run_check(slug: str) -> int:
    """Checks the draft. Returns 1 if there are problems."""
    checked, _, _ = _run_check(slug)
    return 1 if checked.problems else 0


def run_write(slug: str, force: bool, cues_only: bool, transcript_times: bool) -> int:
    """Checks the draft, then writes the episode's files.

    Args:
        slug: The episode.
        force: Replace a board that's already there.
        cues_only: Write cues.json only; keep evidence.json, typed-cards.json, maps.json.
        transcript_times: Use transcript times as they are, without the check phrases.

    Returns:
        0 on success, 1 if nothing was written.
    """
    checked, kinds, draft = _run_check(slug)
    folder = EPISODES_DIR / slug
    episode = _episode(slug)
    config = load_config()
    evidence_path = folder / "evidence.json"
    cues_path = folder / "cues.json"
    has_board = bool(_read_json(cues_path, [])) or (
        bool(_read_json(evidence_path, [])) and not cues_only
    )
    unknown = [check.where for check in checked.checks if kinds and check.players[kinds[0]] is None]
    if checked.problems:
        print("\nNothing written: fix the problems first.")
        return 1
    if has_board and not force:
        print(f"\nNothing written: {slug} already has a board. Add --force to replace it.")
        return 1
    if unknown and not transcript_times:
        print(
            f"\nNothing written: timing.json has no {kinds[0]} time for {', '.join(unknown)}. "
            "Fill them in, or add --transcript-times to write the times as they are."
        )
        return 1
    if cues_only:
        kept = {entry["id"] for entry in _read_json(evidence_path, [])}
        missing = [item_id for item_id in checked.pins if item_id not in kept]
        if missing:
            print(f"\nNothing written: evidence.json has no {', '.join(missing)}.")
            return 1

    def convert(time: float) -> float:
        """Moves a transcript time onto the main version."""
        if transcript_times or not kinds:
            return round(time, 1)
        return to_main(time, checked.checks, kinds[0])

    cues = build_cues(checked, convert, config["draft"]["connectAfterPinSec"])
    late = [cue["id"] for cue in cues if cue["t"] > episode["durationSec"]]
    if late:
        print(f"\nWarning: {', '.join(late)} come after the episode ends; check the timing.")
    cues_path.write_text(format_cues(cues), encoding="utf-8")
    written = ["cues.json"]
    if not cues_only:
        written += _write_board(folder, draft, checked, episode, config)
    written += _write_episode(folder / "episode.json", episode, checked.checks, kinds)
    print(f"\nWrote {', '.join(written)} in episodes/{slug}/. Every cue is reviewed: false.")
    print("Next: npm run cards and npm run map for the pictures, then npm run validate.")
    return 0


def run_eval(slug: str, draft_path: Path | None) -> int:
    """Compares the draft with the episode's hand-tagged board and writes eval-report.md.

    Args:
        slug: The episode. Its cues.json is the hand-tagged board.
        draft_path: The draft to compare. Defaults to .work/<slug>/draft.json.

    Returns:
        0 on success, 1 if the draft has problems or there's nothing to compare with.
    """
    checked, kinds, draft = _run_check(slug, draft_path, quiet=True)
    folder = EPISODES_DIR / slug
    config = load_config()
    tagged_cues = _read_json(folder / "cues.json", [])
    tagged_titles = {entry["id"]: entry for entry in _read_json(folder / "evidence.json", [])}
    unknown = [check.where for check in checked.checks if kinds and check.players[kinds[0]] is None]
    unreviewed = sum(1 for cue in tagged_cues if not cue.get("reviewed"))
    notes = []
    if checked.problems:
        print(f"The draft has {len(checked.problems)} problems: see redstring-draft check {slug}.")
        return 1
    if not any(cue["action"] == "pin" for cue in tagged_cues):
        print(f"Nothing to compare with: episodes/{slug}/cues.json has no pins.")
        return 1
    if unknown:
        notes.append(
            f"timing.json has no {kinds[0]} time for {', '.join(unknown)}, so the draft's times "
            "are our copy's and run ahead of the board's: fill it in for a fair timing error."
        )
    if unreviewed:
        notes.append(f"{unreviewed} hand-tagged cues aren't reviewed yet.")

    def convert(time: float) -> float:
        """Moves a transcript time onto the main version, if the phrases are timed."""
        if unknown or not kinds:
            return round(time, 1)
        return to_main(time, checked.checks, kinds[0])

    items = {_text(item, "id"): item for item in _list(draft, "items")}
    drafted = build_cues(checked, convert, config["draft"]["connectAfterPinSec"])
    drafted_cards, drafted_strings = _board(drafted, items)
    tagged_cards, tagged_strings = _board(tagged_cues, tagged_titles)
    result = evaluate(
        drafted_cards,
        drafted_strings,
        tagged_cards,
        tagged_strings,
        config["draft"]["evalWindowSec"],
    )
    titles = {card.id: card.title for card in tagged_cards + drafted_cards}
    text = render(result, slug, titles, notes)
    (work_dir(slug) / "eval-report.md").write_text(text, encoding="utf-8")
    print(text, end="")
    return 0


def _board(cues: list[dict[str, Any]], items: dict[str, dict[str, Any]]) -> tuple[list, list]:
    """Reads a board's cards and strings from its cues.

    Args:
        cues: The board's cues.
        items: Its evidence (or draft items) by ID, for types and titles.

    Returns:
        The cards (from pins) and strings (from connects).
    """
    cards = []
    strings = []
    for cue in cues:
        if cue["action"] == "pin":
            item = items.get(cue["evidence"], {})
            title = _text(item, "title") or cue["evidence"]
            cards.append(Card(cue["evidence"], _text(item, "type"), title, cue["t"]))
        if cue["action"] == "connect":
            strings.append(String(cue["from"], cue["to"], cue.get("label", ""), cue["t"]))
    return cards, strings


def _write_board(
    folder: Path,
    draft: dict[str, Any],
    checked: Checked,
    episode: dict[str, Any],
    config: dict[str, Any],
) -> list[str]:
    """Writes evidence.json, typed-cards.json and maps.json. Returns the files written."""
    by_id = {_text(item, "id"): item for item in _list(draft, "items")}
    order = sorted(checked.pins, key=lambda item_id: checked.pins[item_id])
    items = [by_id[item_id] for item_id in order]
    types = {item_id: by_id[item_id]["type"] for item_id in order}
    boards = layout(
        order, types, config["board"]["cardSizes"], episode["board"]["width"], config["draft"]
    )
    bottom = max(
        (boards[item_id]["y"] + config["board"]["cardSizes"][types[item_id]]["height"])
        for item_id in order
    )
    if bottom > episode["board"]["height"]:
        print(
            f"Warning: cards reach y = {bottom}, below the board; make episode.json's board taller."
        )
    existing = _read_json(folder / "evidence.json", [])
    _write_json(folder / "evidence.json", build_evidence(items, boards, existing))
    written = ["evidence.json"]
    cards = [{"id": item["id"], **item["card"]} for item in items if item.get("card")]
    maps = [{"id": item["id"], **item["map"]} for item in items if item.get("map")]
    for name, key, entries, comment in (
        ("typed-cards.json", "cards", cards, "Text for the card images (npm run cards)."),
        ("maps.json", "maps", maps, "Still maps for location cards (npm run map)."),
    ):
        if not entries:
            continue
        path = folder / name
        existing = _read_json(path, {"$comment": comment, key: []})
        existing[key] = merge_pictures(existing.get(key, []), entries)
        _write_json(path, existing)
        written.append(name)
    return written


def _write_episode(
    path: Path, episode: dict[str, Any], checks: list[Check], kinds: list[str]
) -> list[str]:
    """Adds the other versions' anchors and marks the episode drafted, if that changes it."""
    updated = json.loads(json.dumps(episode))
    if updated.get("status") == "untagged":
        updated["status"] = "drafted"
    for source in updated.get("sources", [])[1:]:
        found = anchors(checks, kinds[0], source["kind"])
        if found:
            source["anchors"] = found
    if updated == episode:
        return []
    path.write_text(format_json(updated) + "\n", encoding="utf-8")
    return ["episode.json"]


def main(argv: list[str] | None = None) -> int:
    """Runs redstring-draft.

    Args:
        argv: Command-line arguments, without the program name.

    Returns:
        The exit code.
    """
    parser = argparse.ArgumentParser(
        prog="redstring-draft",
        description="Check an AI's draft of a board against the transcript, then write it.",
    )
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("prompt", help="write the AI's instructions + transcript").add_argument(
        "slug"
    )
    commands.add_parser("check", help="check draft.json, write timing.json").add_argument("slug")
    write = commands.add_parser("write", help="write the episode's board files")
    write.add_argument("slug")
    write.add_argument("--force", action="store_true", help="replace a board that's there")
    write.add_argument("--cues-only", action="store_true", help="keep evidence, write cues")
    write.add_argument(
        "--transcript-times",
        action="store_true",
        help="use transcript times as they are (no check phrases)",
    )
    compare = commands.add_parser("eval", help="compare the draft with the hand-tagged board")
    compare.add_argument("slug")
    compare.add_argument("--draft", type=Path, help="the draft to compare (default draft.json)")
    args = parser.parse_args(argv)
    if args.command == "prompt":
        return run_prompt(args.slug)
    if args.command == "check":
        return run_check(args.slug)
    if args.command == "eval":
        return run_eval(args.slug, args.draft)
    return run_write(args.slug, args.force, args.cues_only, args.transcript_times)


if __name__ == "__main__":
    sys.exit(main())
