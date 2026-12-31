# propose (not built yet)

Drafts `episodes/<slug>/cues.json` for a person to review, using files that
`redstring-transcribe` (see [tools/pipeline](../pipeline/README.md)) and your own local
tools left in `.work/<slug>/`:

- `transcript.json`: word-timestamped transcript (required)
- `scenes.json`: scene cuts from your local copy of the video (optional; the most precise
  timing signal)
- `chapters.txt`: the episode's YouTube chapters, pasted in (optional)

What it will do:

1. Find "show moments" in the transcript with phrase patterns ("let me show you",
   "take a look", …). The patterns live in `redstring.config.json` → `propose`, so anyone
   can extend them.
2. Snap each moment to the nearest scene cut within the configured window.
3. Draft `connect` cues where the hosts link two items ("matches", "same as", …).
4. Write every cue with `reviewed: false`, plus stub `evidence.json` entries
   (no `src`, `license: "TODO"`). The validator accepts those only while the episode's
   `status` is `drafted`.

`propose --eval` will compare a draft against a hand-tagged episode and report precision,
recall and mean timing error.

The transcript may be sent to an AI service to draft cues and evidence titles; it is never
committed or published.
