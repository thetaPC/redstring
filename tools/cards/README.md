# Card tool

Draws an episode's documents as typed sheets of paper, for items that have no image we're allowed to use. Screenshots of an original site or post belong to whoever wrote them and carry no license, so we retype the important lines instead.

```sh
npm run cards -- <episode slug>
```

## What it does

1. Reads `episodes/<slug>/typed-cards.json`.
2. Types each card on paper in the board's typewriter font (Special Elite). Every letter takes the same width, like a real typewriter. Each one sits a little off the line and is inked a little unevenly. The wobble is picked from each letter's position, so the same text always gives the same image.
3. Writes `episodes/<slug>/img/<id>.webp`.
4. Fills in the evidence item's `src`, `alt`, `credit`, `license` (`CC-BY-4.0`) and `sourceUrl` (a link to `typed-cards.json` on GitHub).

An item that already has a different image is skipped. After you edit the text, run the tool again.

## typed-cards.json

```json
{
  "cards": [
    {
      "id": "birthday-party",
      "heading": "Hidden note, January 12, 2010",
      "body": ["A birthday party for the old man on January 19.", "RSVP to Shade."],
      "alt": "Typed sheet inviting everyone to the old man's birthday party"
    }
  ]
}
```

- `id`: the evidence item the image is for.
- `heading`: the first line, underlined. Usually a date, or where the text was found.
- `body`: one entry per paragraph. Use short quotes as read on the episode, in quotation marks, or write your own summary. Never copy a long text.
- `alt`: what the card shows, for screen readers.

Every card says at its foot that it was retyped and isn't the original. If the text doesn't fit, the tool stops and says which card is too long. Page size, type size and WebP quality are under `typedCards` in `redstring.config.json`.

## Libraries

- [@resvg/resvg-js](https://github.com/thx/resvg-js) (MPL-2.0) draws the SVG.
- [sharp](https://sharp.pixelplumbing.com) (Apache-2.0) saves it as WebP.

resvg can't read the WOFF files that `@fontsource` ships, so `woff.ts` unpacks the font first. WOFF 1.0 is just zlib-compressed font tables.
