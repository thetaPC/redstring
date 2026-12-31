"""Transcribes an episode's audio with word-level timestamps.

Reads the audio ``redstring-fetch`` saved in ``.work/<slug>/`` (or any file you give with
``--audio``) and writes, next to it:

- ``transcript.json``: every segment and word with its start and end time, for the tools
  that draft cues;
- ``transcript.md``: a readable version with a timestamp on each paragraph, for a person to
  scan for evidence the draft missed.

Both stay in ``.work/`` (git-ignored). Never commit them: transcripts are the show's words.

Speech-to-text runs on your machine. On Apple Silicon Macs it uses mlx-whisper on the GPU;
elsewhere faster-whisper. The model is downloaded once and cached.

Usage::

    uv run redstring-transcribe lake-city-quiet-pills
"""

from __future__ import annotations

import argparse
import json
import platform
import sys
import time
from pathlib import Path
from typing import TYPE_CHECKING, Any

from .project import format_clock, load_config, load_episode, work_dir
from .readable import Segment, render_markdown, to_paragraphs

if TYPE_CHECKING:
    import numpy as np

#: Whisper models expect 16 kHz mono audio.
SAMPLE_RATE = 16_000


def default_engine() -> str:
    """Picks the speech-to-text engine for this machine.

    Returns:
        ``"mlx"`` on Apple Silicon Macs (GPU), otherwise ``"faster-whisper"``.
    """
    on_apple_silicon = platform.system() == "Darwin" and platform.machine() == "arm64"
    return "mlx" if on_apple_silicon else "faster-whisper"


def find_audio(folder: Path) -> Path:
    """Finds the audio file ``redstring-fetch`` saved.

    Args:
        folder: The episode's .work folder.

    Returns:
        The audio file's path.

    Raises:
        SystemExit: If there's no audio file.
    """
    for candidate in sorted(folder.glob("audio.*")):
        if candidate.suffix in {".mp3", ".m4a", ".wav"}:
            return candidate
    raise SystemExit(
        f"No audio in {folder}. Run `uv run redstring-fetch {folder.name}` first, "
        "or pass --audio with a file you already have."
    )


def load_audio(path: Path) -> np.ndarray:
    """Decodes an audio file to 16 kHz mono samples.

    Args:
        path: The audio file.

    Returns:
        The samples, as 32-bit floats between -1 and 1.
    """
    import av
    import numpy as np

    chunks = []
    with av.open(str(path)) as container:
        resampler = av.AudioResampler(format="flt", layout="mono", rate=SAMPLE_RATE)
        for frame in container.decode(audio=0):
            chunks += [out.to_ndarray().reshape(-1) for out in resampler.resample(frame)]
        chunks += [out.to_ndarray().reshape(-1) for out in resampler.resample(None)]
    return np.concatenate(chunks).astype(np.float32)


def run_mlx(audio: np.ndarray, model: str, language: str) -> list[dict[str, Any]]:
    """Transcribes with mlx-whisper (Apple Silicon GPU).

    Args:
        audio: 16 kHz mono samples.
        model: The model's Hugging Face name.
        language: The spoken language's ISO 639-1 code.

    Returns:
        Segments as plain dicts: start, end, text and words (each with start, end, word).
    """
    import mlx_whisper

    result = mlx_whisper.transcribe(
        audio,
        path_or_hf_repo=model,
        language=language,
        word_timestamps=True,
        verbose=False,
    )
    return [
        {
            "start": segment["start"],
            "end": segment["end"],
            "text": segment["text"].strip(),
            "words": [
                {"start": word["start"], "end": word["end"], "word": word["word"].strip()}
                for word in segment.get("words", [])
            ],
        }
        for segment in result["segments"]
    ]


def run_faster_whisper(audio: np.ndarray, model: str, language: str) -> list[dict[str, Any]]:
    """Transcribes with faster-whisper (CPU, or an NVIDIA GPU if there is one).

    Args:
        audio: 16 kHz mono samples.
        model: The model's name, e.g. ``large-v3-turbo``.
        language: The spoken language's ISO 639-1 code.

    Returns:
        Segments as plain dicts: start, end, text and words (each with start, end, word).
    """
    from faster_whisper import WhisperModel

    whisper = WhisperModel(model, device="auto", compute_type="auto")
    pieces, _info = whisper.transcribe(audio, language=language, word_timestamps=True)
    total = len(audio) / SAMPLE_RATE
    segments = []
    for piece in pieces:
        print(f"\r  {format_clock(piece.end)} / {format_clock(total)}", end="", flush=True)
        segments.append(
            {
                "start": piece.start,
                "end": piece.end,
                "text": piece.text.strip(),
                "words": [
                    {"start": word.start, "end": word.end, "word": word.word.strip()}
                    for word in piece.words or []
                ],
            }
        )
    print()
    return segments


def length_note(audio_sec: float, main_sec: float, tolerance_sec: float) -> str | None:
    """Explains a difference in length between the audio file and the board's main version.

    Podcast hosts often insert ads when a file is downloaded, so the downloaded file can run
    longer than the version the board is timed on, and its times run ahead of the board's.

    Args:
        audio_sec: Length of the transcribed file, in seconds.
        main_sec: Length of the episode's main version (episode.json ``durationSec``).
        tolerance_sec: Differences up to this are ignored.

    Returns:
        A sentence for the transcript's header, or ``None`` if the lengths match.
    """
    difference = audio_sec - main_sec
    if abs(difference) <= tolerance_sec:
        return None
    longer = "longer" if difference > 0 else "shorter"
    return (
        f"This file is {format_clock(abs(difference))} ({abs(difference):.1f} s) {longer} than "
        "the version the board is timed on, probably because of ads added at download. "
        "Times here can differ from the board's by up to that much."
    )


def main(argv: list[str] | None = None) -> int:
    """Command-line entry point: ``redstring-transcribe <slug>``.

    Args:
        argv: Arguments, without the program name. Defaults to the real command line.

    Returns:
        The exit code.
    """
    config = load_config()
    settings = config["transcribe"]
    parser = argparse.ArgumentParser(
        prog="redstring-transcribe",
        description="Transcribe an episode's audio into .work/<slug>/ (never commit it).",
    )
    parser.add_argument("slug", help="the episode's folder name under episodes/")
    parser.add_argument("--audio", type=Path, help="audio file (default: from redstring-fetch)")
    parser.add_argument(
        "--engine", choices=["mlx", "faster-whisper"], default=default_engine(), help="engine"
    )
    parser.add_argument("--model", help="model name (default: from redstring.config.json)")
    args = parser.parse_args(argv)

    episode = load_episode(args.slug)
    folder = work_dir(args.slug)
    audio_path = args.audio or find_audio(folder)
    model = args.model or (
        settings["mlxModel"] if args.engine == "mlx" else settings["fasterWhisperModel"]
    )

    print(f"Decoding {audio_path}")
    audio = load_audio(audio_path)
    audio_sec = len(audio) / SAMPLE_RATE
    print(f"Transcribing {format_clock(audio_sec)} of audio with {args.engine} ({model})")
    started = time.monotonic()
    run = run_mlx if args.engine == "mlx" else run_faster_whisper
    segments = run(audio, model, settings["language"])
    print(f"Done in {format_clock(time.monotonic() - started)}.")

    transcript = {
        "slug": args.slug,
        "audio": {"file": audio_path.name, "durationSec": round(audio_sec, 2)},
        "engine": args.engine,
        "model": model,
        "language": settings["language"],
        "segments": segments,
    }
    (folder / "transcript.json").write_text(json.dumps(transcript) + "\n", encoding="utf-8")

    notes = [
        f"Times are positions in `{audio_path.name}` (m:ss · seconds).",
        "Made on your machine for tagging. Never commit or share this file.",
    ]
    if note := length_note(
        audio_sec, episode.duration_sec, config["player"]["durationToleranceSec"]
    ):
        notes.append(note)
        print(note)
    paragraphs = to_paragraphs(
        [Segment(s["start"], s["end"], s["text"]) for s in segments],
        settings["paragraphGapSec"],
        settings["paragraphMaxSec"],
    )
    readable = folder / "transcript.md"
    readable.write_text(render_markdown(episode.title, notes, paragraphs), encoding="utf-8")
    print(f"Wrote {folder / 'transcript.json'}\nWrote {readable} (the one to read)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
