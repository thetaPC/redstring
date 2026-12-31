"""Downloads an episode's audio from the podcast's public RSS feed, for transcribing.

This is the same file any podcast app downloads. It goes to ``.work/<slug>/`` (git-ignored)
and is used only to transcribe the episode for tagging: never commit it, re-upload it or
share it. Downloading from YouTube or Spotify is not supported; their terms forbid it.

Usage::

    uv run redstring-fetch lake-city-quiet-pills

The episode is found in the feed by its title in episode.json (``--title`` to override,
``--guid`` to pick an exact feed entry).
"""

from __future__ import annotations

import argparse
import difflib
import json
import sys
import urllib.request
import xml.etree.ElementTree as ET
from dataclasses import asdict, dataclass
from email.utils import parsedate_to_datetime
from pathlib import Path

from .project import format_clock, load_config, load_episode, work_dir

#: XML namespace of the iTunes podcast tags (``<itunes:duration>`` and friends).
ITUNES_NS = "{http://www.itunes.com/dtds/podcast-1.0.dtd}"

#: File extension for each audio type a feed may give.
EXTENSIONS = {"audio/mpeg": ".mp3", "audio/mp4": ".m4a", "audio/x-m4a": ".m4a"}


@dataclass(frozen=True)
class FeedEpisode:
    """One ``<item>`` in a podcast feed."""

    #: The episode's title in the feed.
    title: str
    #: The feed's unique ID for the episode.
    guid: str
    #: Publication date, ISO yyyy-mm-dd, or "" if the feed doesn't give one.
    published_at: str
    #: Length the feed states, in seconds, or ``None``. Ads inserted at download time can
    #: make the real file longer.
    duration_sec: float | None
    #: Address of the audio file.
    url: str
    #: The audio's MIME type, e.g. ``audio/mpeg``.
    mime_type: str


def parse_duration(text: str | None) -> float | None:
    """Parses an ``<itunes:duration>``: plain seconds, ``mm:ss`` or ``hh:mm:ss``.

    Args:
        text: The tag's text, or ``None`` if the tag is missing.

    Returns:
        Seconds, or ``None`` if missing or unreadable.
    """
    if not text:
        return None
    try:
        seconds = 0.0
        for part in text.strip().split(":"):
            seconds = seconds * 60 + float(part)
        return seconds
    except ValueError:
        return None


def parse_feed(xml: bytes) -> list[FeedEpisode]:
    """Reads the episodes in a podcast RSS feed.

    Args:
        xml: The feed's contents.

    Returns:
        Every item that has an audio enclosure, in feed order.
    """
    episodes = []
    for item in ET.fromstring(xml).iter("item"):
        enclosure = item.find("enclosure")
        if enclosure is None or not enclosure.get("url"):
            continue
        published = ""
        if pub_date := item.findtext("pubDate"):
            try:
                published = parsedate_to_datetime(pub_date).date().isoformat()
            except (TypeError, ValueError):
                published = ""
        episodes.append(
            FeedEpisode(
                title=(item.findtext("title") or "").strip(),
                guid=(item.findtext("guid") or "").strip(),
                published_at=published,
                duration_sec=parse_duration(item.findtext(f"{ITUNES_NS}duration")),
                url=enclosure.get("url", ""),
                mime_type=enclosure.get("type", "audio/mpeg"),
            )
        )
    return episodes


def find_episode(
    episodes: list[FeedEpisode], *, title: str, guid: str | None = None
) -> FeedEpisode:
    """Picks one episode out of a feed.

    Titles are compared ignoring case and surrounding spaces, and must match exactly, so a
    bonus episode such as "Revisiting <title>" isn't picked by mistake.

    Args:
        episodes: The feed's episodes.
        title: The episode's title.
        guid: The feed's ID for the episode; when given, it decides instead of the title.

    Returns:
        The matching episode.

    Raises:
        LookupError: If nothing matches, or several episodes share the title. The message
            suggests close titles.
    """
    if guid:
        matches = [episode for episode in episodes if episode.guid == guid]
    else:
        wanted = title.strip().casefold()
        matches = [episode for episode in episodes if episode.title.casefold() == wanted]
    if len(matches) == 1:
        return matches[0]
    if len(matches) > 1:
        guids = ", ".join(episode.guid for episode in matches)
        raise LookupError(f"Several episodes are called {title!r}; pick one with --guid: {guids}")
    close = difflib.get_close_matches(title, [episode.title for episode in episodes], n=5)
    hint = "".join(f"\n  - {name}" for name in close) or " (no close titles either)"
    raise LookupError(f"No episode called {title!r} in the feed. Close titles:{hint}")


def download(url: str, destination: Path, user_agent: str) -> None:
    """Downloads a file, showing progress, without leaving a partial file behind on failure.

    Args:
        url: What to download.
        destination: Where to save it.
        user_agent: The User-Agent header to send.
    """
    partial = destination.with_suffix(destination.suffix + ".part")
    request = urllib.request.Request(url, headers={"User-Agent": user_agent})
    try:
        with urllib.request.urlopen(request, timeout=60) as response, partial.open("wb") as out:
            total = int(response.headers.get("Content-Length") or 0)
            done = 0
            while chunk := response.read(1 << 16):
                out.write(chunk)
                done += len(chunk)
                if total:
                    print(f"\r  {done * 100 // total:3d}%  {done >> 20} MB", end="", flush=True)
        print()
        partial.replace(destination)
    finally:
        partial.unlink(missing_ok=True)


def main(argv: list[str] | None = None) -> int:
    """Command-line entry point: ``redstring-fetch <slug>``.

    Args:
        argv: Arguments, without the program name. Defaults to the real command line.

    Returns:
        The exit code.
    """
    config = load_config()["fetch"]
    parser = argparse.ArgumentParser(
        prog="redstring-fetch",
        description="Download an episode's audio from the podcast's RSS feed into "
        ".work/<slug>/, to transcribe it. Never commit or re-upload it.",
    )
    parser.add_argument("slug", help="the episode's folder name under episodes/")
    parser.add_argument("--title", help="title to look for in the feed (default: episode.json)")
    parser.add_argument("--guid", help="the feed's ID for the episode, to pick it exactly")
    parser.add_argument("--feed", default=config["feedUrl"], help="RSS feed URL")
    parser.add_argument("--force", action="store_true", help="download again even if present")
    args = parser.parse_args(argv)

    episode = load_episode(args.slug)
    out_dir = work_dir(args.slug)

    print(f"Reading the feed: {args.feed}")
    request = urllib.request.Request(args.feed, headers={"User-Agent": config["userAgent"]})
    with urllib.request.urlopen(request, timeout=60) as response:
        feed = parse_feed(response.read())

    try:
        found = find_episode(feed, title=args.title or episode.title, guid=args.guid)
    except LookupError as error:
        print(error, file=sys.stderr)
        return 1
    print(f"Found: {found.title} ({found.published_at})")

    if found.published_at and found.published_at != episode.published_at:
        print(
            f"Note: the feed says it was published {found.published_at}, but episode.json "
            f"says {episode.published_at}. One of them may need fixing.",
        )

    audio = out_dir / f"audio{EXTENSIONS.get(found.mime_type, '.mp3')}"
    if audio.exists() and not args.force:
        print(f"Already downloaded: {audio} (use --force to download again)")
    else:
        print(f"Downloading to {audio}")
        download(found.url, audio, config["userAgent"])

    (out_dir / "audio.json").write_text(
        json.dumps({"file": audio.name, "feed": args.feed, **asdict(found)}, indent=2) + "\n",
        encoding="utf-8",
    )
    if found.duration_sec:
        print(f"The feed says it's {format_clock(found.duration_sec)} long.")
    print(f"Next: uv run redstring-transcribe {args.slug}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
