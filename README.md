# redstring

An interactive corkboard that plays alongside a mystery podcast episode.

Each time the hosts show or discuss a piece of evidence (a photo, a map, a clipping, a
document), its card turns over on the board and gets joined to related items with red
string. By the end of the episode the whole case is laid out in front of you. You can
also explore a finished board without playing the episode.

redstring is a fan-made, non-commercial community project. It is not affiliated with or
endorsed by the podcast or its hosts.

> **Status:** early work in progress. The data format and validator are in place; the
> board and player are next. There is nothing to try yet.

## Principles

- **Episodes play only through official players** (the Spotify and YouTube embeds). The
  site never hosts or re-uploads the show's audio or video, so the creators keep every play
  and view. Where an episode is on both, listeners choose.
- **No transcripts, audio or video in this repository.** The tagging tools run on your own
  machine and keep their scratch files in a git-ignored `.work/` folder. To transcribe an
  episode, they download its audio from the podcast's public feed, as a podcast app would;
  that copy stays on your machine and is never committed or re-uploaded. Only data we write
  ourselves is committed: timestamps, short labels and board positions.
- **Every image has a recorded credit, license and source.** CI rejects an image without
  them.
- **The site is fully static** and hosted on GitHub Pages. There is no backend.

## How a board is described

Each episode is a folder of plain JSON under `episodes/<slug>/`:

| File            | What it holds                                                             |
| --------------- | ------------------------------------------------------------------------- |
| `episode.json`  | Title, where to play it (Spotify and/or YouTube), length, tagging status  |
| `evidence.json` | The items on the board: title, alt text, image, credit, license, position |
| `cues.json`     | Timestamped actions: `pin`, `connect` (red string) and `focus`            |
| `img/`          | Evidence images as `.webp`                                                |

The board at any moment is computed from the cues up to that moment, so seeking or
skipping around the episode always shows the right board.

The JSON schemas in `schema/` define the format, and `npm run validate` checks every
episode against them and against rules that span files (for example, a string can only
connect items that are already pinned).

## Development

You need Node.js 22.18 or newer.

```sh
npm install
npm run dev        # start the app locally
npm run validate   # check all episode data
npm run cards -- <slug>  # draw an episode's typed document cards (tools/cards/)
npm run map -- <slug>    # make still OpenStreetMap maps for location cards (tools/maps/)
npm test           # unit tests
npm run test:e2e     # tests in real browsers (see below)
npm run ci         # everything CI's `validate` check runs
```

`episodes/sample-case` is a made-up episode with placeholder art, so the app has something
to show before real episodes are tagged. It has no audio and runs on a simulated clock.

The dev server also lists episodes that aren't tagged yet (the published site hides them),
and shows our own timeline under the board (the published site uses only the official
player). The timeline has a tick wherever a card turns over (hover for the item, click to
jump there) and the current time in seconds: click it to copy the value for a cue's `t`.

### End-to-end tests

`tests/e2e/` drives the app with [Playwright](https://playwright.dev) in Chromium, Firefox and WebKit (the engine behind Safari). They cover what the unit tests' simulated browser can't: the Tab key, focus, clicks on the cork, and the camera. Download the browsers once, and again after a Playwright update:

```sh
npx playwright install chromium firefox webkit
npm run test:e2e
npm run test:e2e -- --project=webkit   # one browser
npm run test:e2e -- --ui               # pick tests and watch them run
npx playwright show-report tests/e2e/report   # open the last run's report
```

The tests start their own dev server and use the sample episode, so they need no network.

## Contributing

A contributing guide (how to claim an episode, the image licensing rules, and the review
checklist) is coming. Until then, feel free to open an issue. If something on a board is
wrong, open the item and use **Report a problem**: it starts an issue with the episode,
item and time filled in.

## License

- Code: [MIT](LICENSE)
- Episode data written by contributors: [CC BY 4.0](DATA_LICENSE.md)
- Images: each keeps its own license, recorded next to it in `evidence.json`
