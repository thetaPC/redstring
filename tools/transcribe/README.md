# transcribe (not built yet)

Turns an audio file **you already have on your own machine** into a transcript with
word-level timestamps, written to `.work/<slug>/transcript.json`.

- It never downloads anything. You supply the file.
- Everything it writes goes to `.work/`, which is git-ignored. Transcripts must never be
  committed: only the derived cues and short labels we write ourselves go in the repo
  (see [DATA_LICENSE.md](../../DATA_LICENSE.md)).
- Planned engine: faster-whisper or WhisperX (Python 3.11+, managed with `uv`).
