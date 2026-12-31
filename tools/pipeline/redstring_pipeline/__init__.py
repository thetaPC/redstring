"""Local tools that help tag redstring episodes.

They run on a contributor's own machine and write only to ``.work/<slug>/``, which is
git-ignored: audio and transcripts must never be committed or re-uploaded.

- :mod:`redstring_pipeline.fetch` downloads an episode's audio from the podcast's public
  RSS feed.
- :mod:`redstring_pipeline.transcribe` turns it into a word-timed transcript and a
  readable one.
"""
