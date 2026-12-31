"""Tests for comparing a drafted board with a hand-tagged one."""

import pytest

from redstring_pipeline.evaluate import Card, String, evaluate, match_cards, render

#: A hand-tagged board: a letter, a house, a family.
TAGGED = [
    Card("first-letter", "document", "First letter", 100),
    Card("house", "location", "The house", 200),
    Card("broaddus-family", "person", "The Broaddus family", 300),
]


class TestMatchCards:
    """Pairing drafted cards with hand-tagged ones."""

    def test_same_id_wins_even_far_apart(self):
        """A card with the same ID matches whatever the time."""
        pairs = match_cards([Card("house", "location", "House", 900)], TAGGED, window_sec=60)
        assert pairs["house"].id == "house"

    def test_other_ids_match_by_time_within_the_window(self):
        """Without the same ID, the closest card in the window matches; others don't."""
        drafted = [Card("letter", "document", "Letter", 110), Card("dog", "note", "Dog", 600)]
        pairs = match_cards(drafted, TAGGED, window_sec=60)
        assert {draft_id: card.id for draft_id, card in pairs.items()} == {"letter": "first-letter"}

    def test_same_type_beats_closer_time(self):
        """Between two cards in the window, the one of the same type wins."""
        drafted = [Card("family", "person", "Family", 240)]
        assert match_cards(drafted, TAGGED, window_sec=100)["family"].id == "broaddus-family"

    def test_each_card_matches_once(self):
        """Two drafted cards can't both match one hand-tagged card."""
        drafted = [Card("a", "document", "A", 105), Card("b", "document", "B", 101)]
        pairs = match_cards(drafted, TAGGED, window_sec=60)
        assert {draft_id: card.id for draft_id, card in pairs.items()} == {"b": "first-letter"}


class TestEvaluate:
    """Scores and lists."""

    #: The draft: the letter and the family under other IDs, an extra card, no house.
    DRAFTED = [
        Card("letter", "document", "Letter", 104),
        Card("family", "person", "Family", 290),
        Card("tangent", "note", "A tangent", 700),
    ]

    def test_scores_cards(self):
        """Precision, recall and timing errors of the cards."""
        result = evaluate(self.DRAFTED, [], TAGGED, [], window_sec=60)
        assert (result.cards.matched, result.cards.drafted, result.cards.tagged) == (2, 3, 3)
        assert result.cards.precision == pytest.approx(2 / 3)
        assert result.cards.recall == pytest.approx(2 / 3)
        assert sorted(result.cards.errors) == [-10.0, 4.0]
        assert [card.id for card in result.missed_cards] == ["house"]
        assert [card.id for card in result.extra_cards] == ["tangent"]
        assert result.worst[0][0].id == "family"

    def test_lists_matches_of_different_types(self):
        """A match by time between different types is listed: it may not be the same thing."""
        drafted = [Card("post", "document", "A post", 295)]
        result = evaluate(drafted, [], TAGGED, [], window_sec=60)
        assert [(draft.id, tagged.id) for draft, tagged in result.loose] == [
            ("post", "broaddus-family")
        ]

    def test_strings_match_through_their_cards(self):
        """A string matches when its cards match the ends of a hand-tagged string."""
        tagged_strings = [
            String("first-letter", "broaddus-family", "in their mailbox", 310),
            String("house", "broaddus-family", "bought it", 320),
        ]
        drafted_strings = [
            String("family", "letter", "mailbox", 305),
            String("letter", "tangent", "aside", 710),
        ]
        result = evaluate(self.DRAFTED, drafted_strings, TAGGED, tagged_strings, window_sec=60)
        assert result.strings.errors == [-5.0]
        assert [string.label for string in result.missed_strings] == ["bought it"]
        assert [string.label for string in result.extra_strings] == ["aside"]

    def test_report_lists_what_to_look_at(self):
        """The report has the table, then the misses and extras."""
        result = evaluate(self.DRAFTED, [], TAGGED, [], window_sec=60)
        text = render(result, "case", {}, ["A note."])
        assert "> A note." in text
        assert "| Cards | 3 | 3 | 2 | 67% | 67% | 7.0 s | 7.0 s |" in text
        assert "- 3:20 The house (location, `house`)" in text
        assert "## Cards only the draft has" in text
        assert "| Strings | 0 | 0 | 0 | 0% | 0% | – | – |" in text
