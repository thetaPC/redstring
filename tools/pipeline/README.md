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

## 3. Draft the board

An AI drafts the board from the transcript; the tool checks the draft and writes it out.
Every cue is written `reviewed: false`, and the episode's status becomes `drafted`: a person
reviews the whole board before it's shown.

```sh
uv run redstring-draft prompt <slug>
```

Writes `.work/<slug>/draft-prompt.md`: what to put on the board and the rules (case
evidence only, captions in our own words, flag what the hosts call unverified…), the
format of `draft.json`, then the readable transcript. Give it to an AI and save its answer
as `.work/<slug>/draft.json`.

The draft never gives times. For each item it quotes the words the hosts say when it comes
up, and the tool finds them in `transcript.json`'s word timings. That keeps times exact and
lets the tool catch made-up quotes.

```sh
uv run redstring-draft check <slug>
```

Finds every quote and reports, also in `.work/<slug>/draft-report.md`:

- **problems** that stop `write`: quotes not found, too short or said more than once (add
  `after` with words said shortly before), bad or repeated IDs, unknown types, labels over
  `cues.connectLabelMaxLength`, strings to items that don't exist, captions that copy more
  than `draft.maxCopiedCaptionWords` words of the transcript in a row;
- things **worth a look**, such as a string quoted before its card is pinned;
- the items the hosts call **unverified**, with their times;
- the **check phrases**: one near the start, one just after each ad break, one near the
  end.

### Times in the feed's copy vs the board

The podcast host inserts ads when the file is downloaded, so the feed's copy is usually
longer than the Spotify version the board is timed on, and its times run ahead. `check`
writes `.work/<slug>/timing.json` with each check phrase's time in our copy and a `null` for
each official player. Play each version on the dev server (the "Playing on" switch), note
when each phrase is said ("copy t"), and fill them in. Running `check` again keeps them.

```sh
uv run redstring-draft write <slug>
```

Checks again, then moves every time onto the main version (the first source): before a
phrase marked `after-ad`, times keep the earlier phrase's offset (the ad is just before
it); between other phrases the offset changes evenly. Writes in `episodes/<slug>/`:

- `evidence.json`: one stub per item, laid out in rows in the order they're pinned. Items
  already on the board keep their picture and place.
- `cues.json`: pins, then strings and focus moments `draft.connectAfterPinSec` after their
  cards.
- `typed-cards.json` and `maps.json` for items with a `card` or `map` (then run
  `npm run cards -- <slug>` and `npm run map -- <slug>`).
- the other versions' `anchors` in `episode.json`, from the same check phrases.

It refuses to replace a board that's there without `--force`. `--cues-only` keeps
`evidence.json`, `typed-cards.json` and `maps.json` and writes only the cues.
`--transcript-times` writes transcript times as they are, before the phrases are checked.

## 4. Judge the prompt

```sh
uv run redstring-draft eval <slug>
uv run redstring-draft eval <slug> --draft .work/<slug>/another-draft.json
```

Compares a draft with the episode's hand-tagged board (its `cues.json`) and writes
`.work/<slug>/eval-report.md`. Use it on an episode someone already tagged by hand, to see how
well the prompt works before trusting it on a new one.

- A drafted card matches a hand-tagged card with the same ID, or else one pinned at most
  `draft.evalWindowSec` apart: same type first, then the closest in time. A string matches
  when both its cards match the ends of a hand-tagged string.
- **Precision**: the share of the draft's cards (or strings) that are on the hand-tagged
  board. **Recall**: the share of the hand-tagged board's that the draft has. **Error**:
  how far apart matched times are, mean and median.
- It lists the cards and strings only one board has, the matches farthest apart in time,
  and matches by time between different types (worth a look: they may not be the same
  thing).

Fill in `timing.json` first: until then the draft's times are our copy's, ahead of the
board's by the ads.

## Development

```sh
npm run ci:py    # ruff lint + format check + pytest (CI runs this too)
```
