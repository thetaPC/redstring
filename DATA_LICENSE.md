# Data license

redstring has three kinds of content, and each is licensed differently.

## 1. Code: MIT

Everything that is source code (the app in `app/`, the tools in `tools/`, the
schemas in `schema/`, and the CI workflows) is licensed under the MIT License.
See [LICENSE](LICENSE).

## 2. Data written by contributors: CC BY 4.0

The data that contributors write themselves is licensed under the
[Creative Commons Attribution 4.0 International License (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
This covers, inside `episodes/<slug>/`:

- `episode.json`
- `cues.json`: timestamps, actions and labels
- `evidence.json`: the fields we wrote ourselves (`id`, `title`, `caption`,
  `alt`, `board`, `tags`)

Attribute it as: "redstring contributors, CC BY 4.0", with a link to this
repository.

## 3. Images: each keeps its own license

Images in `episodes/<slug>/img/` are **not** covered by the MIT or CC BY 4.0
licenses above. Each image keeps the license it was published under. That
license is recorded next to the image's entry in `evidence.json`:

- `credit`: who made or holds the image
- `license`: the license it is under (for example `CC BY-SA 4.0` or `Public domain`)
- `sourceUrl`: where we got it

CI rejects any image entry that is missing one of these fields.

## What is never in this repository

- Audio or video from the podcast, or any re-upload of it. Episodes play only
  through the official Spotify and YouTube embeds.
- Transcripts. The tagging tools make them on a contributor's own machine, in the
  git-ignored `.work/` folder. They are never committed or published; a contributor may
  send one to an AI service to help draft cues.
- The show's logo, artwork, or the hosts' likenesses.
