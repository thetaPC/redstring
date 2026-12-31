"""Tests for reading the podcast feed and picking the right episode out of it."""

import pytest

from redstring_pipeline.fetch import find_episode, parse_duration, parse_feed

#: A small feed: the episode, a bonus episode whose title contains it, and an item with no audio.
FEED = b"""<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" version="2.0">
  <channel>
    <item>
      <title>[Bonus Episode] Revisiting The Case - Commentary</title>
      <guid>bonus-1</guid>
      <pubDate>Mon, 22 Dec 2025 08:00:00 -0000</pubDate>
      <itunes:duration>4210</itunes:duration>
      <enclosure url="https://example.com/bonus.mp3" type="audio/mpeg" length="0"/>
    </item>
    <item>
      <title>The Case</title>
      <guid>main-1</guid>
      <pubDate>Mon, 20 Jul 2020 07:00:00 -0000</pubDate>
      <itunes:duration>53:58</itunes:duration>
      <enclosure url="https://example.com/case.mp3" type="audio/mpeg" length="0"/>
    </item>
    <item>
      <title>Announcement</title>
      <guid>text-only</guid>
    </item>
  </channel>
</rss>"""


def test_parses_items_with_audio():
    """Items without an enclosure are skipped; dates and lengths are converted."""
    episodes = parse_feed(FEED)
    assert [episode.guid for episode in episodes] == ["bonus-1", "main-1"]
    case = episodes[1]
    assert case.published_at == "2020-07-20"
    assert case.duration_sec == 3238
    assert case.url == "https://example.com/case.mp3"


@pytest.mark.parametrize(
    ("text", "seconds"),
    [("4210", 4210), ("53:58", 3238), ("1:02:05", 3725), ("", None), (None, None), ("x", None)],
)
def test_parse_duration(text, seconds):
    """Plain seconds, mm:ss and hh:mm:ss all work; anything else is None."""
    assert parse_duration(text) == seconds


def test_matches_the_exact_title_not_a_bonus_episode():
    """'The Case' must not pick '[Bonus Episode] Revisiting The Case'."""
    assert find_episode(parse_feed(FEED), title="  the case ").guid == "main-1"


def test_guid_picks_exactly():
    """A guid wins over the title."""
    assert find_episode(parse_feed(FEED), title="The Case", guid="bonus-1").guid == "bonus-1"


def test_suggests_close_titles_when_nothing_matches():
    """A typo gets a helpful error."""
    with pytest.raises(LookupError, match="Close titles:\n  - The Case"):
        find_episode(parse_feed(FEED), title="The Cases")
