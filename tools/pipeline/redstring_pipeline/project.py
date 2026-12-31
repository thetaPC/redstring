"""Where things are in the repository, and the shared settings in redstring.config.json."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

#: The repository root: four levels up from this file
#: (tools/pipeline/redstring_pipeline/project.py).
REPO_ROOT = Path(__file__).resolve().parents[3]
#: One folder per episode.
EPISODES_DIR = REPO_ROOT / "episodes"
#: Git-ignored scratch space. Audio and transcripts live here and never leave it.
WORK_DIR = REPO_ROOT / ".work"
#: The shared limits and settings file.
CONFIG_PATH = REPO_ROOT / "redstring.config.json"


def load_config() -> dict[str, Any]:
    """Reads redstring.config.json.

    Returns:
        The parsed config.
    """
    return json.loads(CONFIG_PATH.read_text(encoding="utf-8"))


@dataclass(frozen=True)
class EpisodeInfo:
    """The parts of an episode's episode.json the tools need."""

    #: The episode's folder name.
    slug: str
    #: The episode's title, used to find it in the podcast feed.
    title: str
    #: Publication date, ISO yyyy-mm-dd.
    published_at: str
    #: Length of the main version in seconds: the version cue times are measured on.
    duration_sec: float


def load_episode(slug: str) -> EpisodeInfo:
    """Reads an episode's episode.json.

    Args:
        slug: The episode's folder name under episodes/.

    Returns:
        The episode's title, date and length.

    Raises:
        SystemExit: If the episode doesn't exist.
    """
    path = EPISODES_DIR / slug / "episode.json"
    if not path.exists():
        raise SystemExit(f"No episode called {slug!r}: {path} doesn't exist.")
    data = json.loads(path.read_text(encoding="utf-8"))
    return EpisodeInfo(
        slug=data["slug"],
        title=data["title"],
        published_at=data["publishedAt"],
        duration_sec=float(data["durationSec"]),
    )


def work_dir(slug: str) -> Path:
    """Returns (and creates) the episode's scratch folder, .work/<slug>/.

    Args:
        slug: The episode's folder name.
    """
    path = WORK_DIR / slug
    path.mkdir(parents=True, exist_ok=True)
    return path


def format_clock(seconds: float) -> str:
    """Formats seconds as m:ss, or h:mm:ss for an hour or more, like the app does.

    Args:
        seconds: A time in seconds. Fractions are dropped.

    Returns:
        The formatted time, e.g. ``"12:34"`` or ``"1:02:05"``.
    """
    whole = max(0, int(seconds))
    hours, rest = divmod(whole, 3600)
    minutes, secs = divmod(rest, 60)
    return f"{hours}:{minutes:02d}:{secs:02d}" if hours else f"{minutes}:{secs:02d}"
