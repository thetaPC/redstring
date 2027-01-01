"""Tests for the draft tool: finding quotes, timing, checking a draft, and the files it writes."""

import json
from pathlib import Path

import pytest

from redstring_pipeline.draft import (
    Settings,
    build_cues,
    build_evidence,
    check_draft,
    format_cues,
    format_json,
    layout,
    merge_pictures,
    merge_timing,
    unquoted,
)
from redstring_pipeline.project import EPISODES_DIR
from redstring_pipeline.quotes import Transcript, Word
from redstring_pipeline.timing import Check, anchors, to_main


def transcript_of(text: str, start: float = 0.0, step: float = 1.0) -> Transcript:
    """Makes a transcript with one word per ``step`` seconds."""
    return Transcript([Word(word, start + index * step) for index, word in enumerate(text.split())])


#: Limits for the tests, independent of the real config.
SETTINGS = Settings(
    min_quote_words=3,
    after_pin_sec=2,
    max_copied_words=4,
    label_max=20,
    title_max=40,
    caption_max=200,
    types=["photo", "document", "map", "clipping", "note", "location", "person"],
)

#: An episode in which a letter, a house and a family come up, in that order.
EPISODE = transcript_of(
    "welcome back everyone. the first letter arrived in June. "
    "the house on Boulevard was old. the family bought the house on Boulevard. "
    "the letter scared the family badly. anyway that is the story."
)


def item(item_id: str, quote: str, **extra: object) -> dict:
    """Makes a draft item."""
    return {"id": item_id, "type": "note", "title": item_id.title(), "quote": quote, **extra}


def draft(**parts: object) -> dict:
    """Makes a draft with three items and start and end check phrases."""
    base = {
        "items": [
            item("letter", "the first letter arrived"),
            item("house", "the house on Boulevard was"),
            item("family", "the family bought"),
        ],
        "strings": [],
        "focus": [],
        "checks": [
            {"where": "start", "quote": "welcome back everyone"},
            {"where": "end", "quote": "that is the story"},
        ],
    }
    return {**base, **parts}


class TestQuotes:
    """Finding quotes in the transcript."""

    def test_ignores_case_and_punctuation(self):
        """Quotes match however the model spaced or punctuated the words."""
        transcript = Transcript(
            [Word("The", 1), Word("ex", 2), Word("-mayor,", 3), Word("said", 4)]
        )
        assert transcript.find("the ex-mayor said") == [1]

    def test_matches_only_at_the_start_of_a_word(self):
        """A quote inside another word isn't a match."""
        assert transcript_of("a bandstand stand here").find("stand here") == [2]

    def test_after_skips_earlier_matches(self):
        """Matches before ``after`` are ignored."""
        transcript = transcript_of("the house then the house")
        assert transcript.find("the house") == [0, 3]
        assert transcript.find("the house", after=1) == [3]

    def test_copied_run_skips_quoted_evidence(self):
        """Words in double quotes may come from the transcript; the rest may not."""
        transcript = transcript_of("my grandfather watched the house in the twenties")
        assert (
            transcript.copied_run(unquoted('"my grandfather watched the house" he wrote'), 4)
            is None
        )
        assert transcript.copied_run(["he said grandfather watched the house"], 4) == (
            "grandfather watched the house"
        )


class TestTiming:
    """Moving transcript times onto the main version."""

    #: Our copy is 60 s ahead until an ad, 90 s ahead after it, and drifts 1 s by the end.
    CHECKS = [
        Check("start", "", 100, {"spotify": 40.0}),
        Check("after-ad", "", 2000, {"spotify": 1910.0}, after_ad=True),
        Check("end", "", 4000, {"spotify": 3911.0}),
    ]

    def test_before_the_first_phrase_uses_its_offset(self):
        """Times before the first check phrase move by its offset."""
        assert to_main(50, self.CHECKS, "spotify") == -10.0

    def test_steps_at_the_ad(self):
        """Up to a phrase after an ad, the earlier offset holds: the ad comes just before it."""
        assert to_main(1990, self.CHECKS, "spotify") == 1930.0
        assert to_main(2000, self.CHECKS, "spotify") == 1910.0

    def test_drift_between_phrases_without_an_ad(self):
        """Between two phrases with no ad, the offset changes evenly."""
        assert to_main(3000, self.CHECKS, "spotify") == 2910.5

    def test_without_checks_times_stay(self):
        """With no checked times the transcript time is used as it is."""
        assert to_main(12.34, [Check("start", "", 5, {"spotify": None})], "spotify") == 12.3

    def test_anchors_pair_the_versions(self):
        """Anchors come from phrases timed in both players."""
        checks = [
            Check("start", "", 100, {"spotify": 40.0, "youtube": 41.0}),
            Check("end", "", 4000, {"spotify": 3911.0, "youtube": None}),
        ]
        assert anchors(checks, "spotify", "youtube") == [{"main": 40.0, "source": 41.0}]

    def test_merge_keeps_filled_in_times(self):
        """Checking again keeps the times a person wrote in, as long as the quote is the same."""
        saved = {"checks": [{"quote": "welcome back", "spotify": 3.5, "youtube": 4.0}]}
        merged = merge_timing(
            [Check("start", "welcome back", 60, {}), Check("end", "the end", 900, {})],
            ["spotify", "youtube"],
            saved,
        )
        assert [check.players for check in merged] == [
            {"spotify": 3.5, "youtube": 4.0},
            {"spotify": None, "youtube": None},
        ]


class TestCheck:
    """Checking a draft."""

    def test_a_good_draft_has_no_problems(self):
        """Every quote is found once, and each item gets its time."""
        result = check_draft(draft(), EPISODE, SETTINGS)
        assert result.problems == []
        assert result.pins == {"letter": 3, "house": 9, "family": 15}
        assert [check.where for check in result.checks] == ["start", "end"]

    def test_reports_bad_ids_types_and_titles(self):
        """IDs must be kebab-case and unique, types known, titles short."""
        items = [
            item("Letter", "the first letter arrived"),
            item("house", "the house on Boulevard was", type="vase"),
            item("house", "the family bought", title="x" * 41),
        ]
        problems = check_draft(draft(items=items), EPISODE, SETTINGS).problems
        assert any('item "Letter": id must be kebab-case' in problem for problem in problems)
        assert any("type must be one of" in problem for problem in problems)
        assert any("id used twice" in problem for problem in problems)
        assert any("title must be 1 to 40" in problem for problem in problems)

    @pytest.mark.parametrize(
        ("quote", "message"),
        [
            ("the letter", "shorter than 3 words"),
            ("the dog barked loudly", "quote not found"),
            ("the house on Boulevard", "said 2 times"),
        ],
    )
    def test_reports_quotes_that_cant_time_an_item(self, quote, message):
        """A quote must be long enough and said exactly once."""
        items = [item("letter", quote)]
        problems = check_draft(draft(items=items), EPISODE, SETTINGS).problems
        assert any(message in problem for problem in problems)

    def test_after_picks_the_later_match(self):
        """``after`` times a repeated quote by the words said before it."""
        items = [item("house", "the house on Boulevard", after="the family bought")]
        result = check_draft(draft(items=items), EPISODE, SETTINGS)
        assert result.problems == []
        assert result.pins == {"house": 18}

    def test_caption_in_our_own_words(self):
        """A caption may not copy more than the limit of words in a row."""
        copied = item(
            "letter", "the first letter arrived", caption="The first letter arrived in June."
        )
        problems = check_draft(draft(items=[copied]), EPISODE, SETTINGS).problems
        assert any("caption copies the transcript" in problem for problem in problems)

    def test_strings(self):
        """Strings need two known items and a short label; one bad quote is one problem."""
        strings = [
            {"from": "family", "to": "house", "label": "bought it", "quote": "the family bought"},
            {"from": "letter", "to": "ghost", "label": "haunts", "quote": "the letter scared"},
            {"from": "letter", "to": "family", "label": "x" * 21, "quote": "the letter scared"},
        ]
        items = draft()["items"][:2] + [item("family", "the family is missing")]
        result = check_draft(draft(items=items, strings=strings), EPISODE, SETTINGS)
        assert result.problems == [
            "item \"family\": quote not found: 'the family is missing'",
            "string 2 (letter → ghost): no item called ghost",
            "string 3 (letter → family): label must be 1 to 20 characters",
        ]

    def test_warns_when_a_string_comes_before_its_card(self):
        """A string quoted before its later card is pinned still works, with a warning."""
        strings = [
            {"from": "letter", "to": "family", "label": "x", "quote": "the house on Boulevard was"}
        ]
        result = check_draft(draft(strings=strings), EPISODE, SETTINGS)
        assert result.problems == []
        assert "comes before a card is pinned" in result.warnings[0]

    def test_needs_start_and_end_phrases(self):
        """A draft needs a check phrase at the start and one at the end."""
        problems = check_draft(draft(checks=[]), EPISODE, SETTINGS).problems
        assert "checks: no 'start' phrase" in problems
        assert "checks: no 'end' phrase" in problems

    def test_lists_unverified_items(self):
        """Items the hosts call unverified are listed with their times."""
        items = [item("letter", "the first letter arrived", unverified="only a rumor")]
        result = check_draft(draft(items=items), EPISODE, SETTINGS)
        assert result.unverified == [("letter", 3, "only a rumor")]

    def test_card_and_map_fields(self):
        """Cards and maps go on the right types and have what the tools need."""
        items = [
            item("letter", "the first letter arrived", card={"heading": "June", "body": "x"}),
            item("house", "the house on Boulevard was", map={"lat": 1, "lon": 2, "zoom": 13}),
        ]
        problems = check_draft(draft(items=items), EPISODE, SETTINGS).problems
        assert 'item "letter": card needs heading, body (list of lines) and alt' in problems
        assert any('item "house": only location, map have a map' in p for p in problems)


class TestWrite:
    """The files the draft becomes."""

    def test_cues_follow_their_cards(self):
        """Strings and focus go up after both cards; cues are sorted and numbered."""
        strings = [
            {"from": "letter", "to": "family", "label": "scared", "quote": "the letter scared"}
        ]
        focus = [{"evidence": "house", "quote": "welcome back everyone"}]
        result = check_draft(draft(strings=strings, focus=focus), EPISODE, SETTINGS)
        cues = build_cues(result, lambda time: round(time + 0.5, 1), after_pin_sec=2)
        assert [(cue["id"], cue["t"], cue["action"]) for cue in cues] == [
            ("c01", 3.5, "pin"),
            ("c02", 9.5, "pin"),
            ("c03", 11.5, "focus"),
            ("c04", 15.5, "pin"),
            ("c05", 22.5, "connect"),
        ]
        assert all(cue["reviewed"] is False for cue in cues)

    def test_layout_fills_rows_in_order(self):
        """Cards go left to right, then on a new row; the same IDs always tilt the same way."""
        sizes = {"note": {"width": 100, "height": 50}, "person": {"width": 100, "height": 80}}
        settings = {"layoutMargin": 10, "layoutGapX": 20, "layoutGapY": 30, "maxTiltDegrees": 3}
        types = {"a": "note", "b": "person", "c": "note"}
        placed = layout(["a", "b", "c"], types, sizes, 250, settings)
        assert [(board["x"], board["y"]) for board in placed.values()] == [
            (10, 10),
            (130, 10),
            (10, 120),
        ]
        assert all(-3 <= board["rotate"] <= 3 for board in placed.values())
        assert placed == layout(["a", "b", "c"], types, sizes, 250, settings)

    def test_evidence_keeps_existing_pictures_and_places(self):
        """Drafting again keeps an item's picture and where a person put it."""
        items = [
            item(
                "letter",
                "",
                caption="Arrived in June.",
                card={"heading": "x", "alt": "Typed letter"},
            )
        ]
        existing = [
            {"id": "letter", "src": "img/letter.webp", "credit": "us", "board": {"x": 5, "y": 6}}
        ]
        built = build_evidence(items, {"letter": {"x": 1, "y": 2, "rotate": 0}}, existing)
        assert built == [
            {
                "id": "letter",
                "type": "note",
                "title": "Letter",
                "caption": "Arrived in June.",
                "alt": "Typed letter",
                "src": "img/letter.webp",
                "credit": "us",
                "board": {"x": 5, "y": 6},
            }
        ]

    def test_merge_pictures_replaces_by_id(self):
        """New cards replace those with the same ID and the rest stay."""
        merged = merge_pictures([{"id": "a", "v": 1}, {"id": "b", "v": 1}], [{"id": "b", "v": 2}])
        assert merged == [{"id": "a", "v": 1}, {"id": "b", "v": 2}]

    def test_cues_one_per_line(self):
        """cues.json has one cue per line."""
        text = format_cues([{"id": "c01", "t": 1.5}, {"id": "c02", "t": 3}])
        assert text == '[\n  { "id": "c01", "t": 1.5 },\n  { "id": "c02", "t": 3.0 }\n]\n'

    @pytest.mark.parametrize("slug", ["sample-case", "the-watcher-house", "lake-city-quiet-pills"])
    def test_cues_json_keeps_its_format(self, slug):
        """cues.json comes out exactly as the repo (and the editor's export) formats it."""
        path: Path = EPISODES_DIR / slug / "cues.json"
        text = path.read_text(encoding="utf-8")
        assert format_cues(json.loads(text)) == text

    @pytest.mark.parametrize("slug", ["sample-case", "the-watcher-house", "lake-city-quiet-pills"])
    def test_evidence_json_keeps_its_format(self, slug):
        """evidence.json comes out exactly as the repo (and the editor's export) formats it."""
        path: Path = EPISODES_DIR / slug / "evidence.json"
        text = path.read_text(encoding="utf-8")
        assert format_json(json.loads(text)) + "\n" == text

    @pytest.mark.parametrize("slug", ["the-watcher-house", "lake-city-quiet-pills"])
    def test_episode_json_keeps_its_format(self, slug):
        """episode.json comes out exactly as the repo formats it."""
        path: Path = EPISODES_DIR / slug / "episode.json"
        text = path.read_text(encoding="utf-8")
        assert format_json(json.loads(text)) + "\n" == text
