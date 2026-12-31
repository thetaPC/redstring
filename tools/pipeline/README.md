# Tagging tools

Python tools that help tag an episode. They run on your own machine and write only to
`.work/<slug>/`, which is git-ignored.

> **Never commit, re-upload or share anything in `.work/`.** The audio is the show's, and
> so are the words in a transcript. Only what we write ourselves (cue times, short labels,
> board positions) goes in the repository. CI rejects audio and transcript files.

## Setup

You need [uv](https://docs.astral.sh/uv/). It installs the right Python (3.11+) by itself.

```sh
uv sync --extra transcribe
```

The `transcribe` extra installs speech-to-text: mlx-whisper on Apple Silicon Macs (runs on
the GPU), faster-whisper everywhere else. The first run downloads the model (about 1.5 GB)
and caches it.

## 1. Fetch the audio

```sh
uv run redstring-fetch <slug>
```

Finds the episode in the podcast's public RSS feed (`fetch.feedUrl` in
`redstring.config.json`) by its title in `episode.json` and downloads it to
`.work/<slug>/audio.mp3`: the same file a podcast app downloads. Options: `--title` to
search for a different title, `--guid` to pick an exact feed entry, `--force` to download
again. It also warns if the feed's publication date doesn't match `episode.json`.

It never downloads from YouTube or Spotify; their terms forbid it. If you already have the
audio, skip this step and pass `--audio` to `redstring-transcribe`.

## 2. Transcribe

```sh
uv run redstring-transcribe <slug>
```

Writes, in `.work/<slug>/`:

- `transcript.json`: every segment and word with start and end times, for drafting cues.
- `transcript.md`: the readable version. Every paragraph starts with its time as m:ss
  and in seconds, e.g. **[12:34 · 754.2]**. Read it to find evidence the draft missed:
  it's much faster than listening.

On an M1 Max, a 54-minute episode takes a few minutes. Options: `--engine` (`mlx` or
`faster-whisper`), `--model`, `--audio`.

### Times in the feed's copy vs the board

The podcast host inserts ads when the file is downloaded, so the feed's copy is usually
longer than the Spotify version the board is timed on, and its times run ahead. The tool
says by how much. Before transcript times go into `cues.json`, convert them to the
board's timing: note the time of a few phrases in the transcript and in the Spotify player
(near the start, just after the mid-roll ad, near the end), and shift each cue by the
difference before it.

## Development

```sh
npm run ci:py    # ruff lint + format check + pytest (CI runs this too)
```
