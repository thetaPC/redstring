# validate

Checks every episode under `episodes/`. CI runs it on every pull request.

```sh
npm run validate                # all episodes
npm run validate -- sample-case # one episode
npm run gen:types               # regenerate app/src/data/types.generated.ts from schema/
```

What it checks:

1. **Schemas**: `episode.json`, `evidence.json` and `cues.json` against `schema/`.
   An item with `src` must also have `alt`, `credit`, `license` and `sourceUrl`.
2. **Episode**: `slug` matches the folder name.
3. **Evidence**: unique IDs; image types (`photo`, `document`, `map`, `clipping`,
   `location`) have an image; cards sit inside the board; `license: "TODO"` and
   missing images are allowed only while `status` is `drafted`.
4. **Images**: the file exists, is a real `.webp`, and is within the size limits
   in `redstring.config.json`. Unused images are a warning.
5. **Cues**: unique IDs, sorted by `t`, within the episode's length; every
   referenced item exists; both ends of a `connect` are pinned earlier in the
   list; label length; no unreviewed cues once the episode is `reviewed` or
   `polished`.

Warnings (don't fail CI): focus before the item is pinned, pinning
the same item twice, connecting the same pair twice, unused images, and dates written day
first ("19 January 2010") in a title, caption or label: write "January 19, 2010".

Layout: `rules.ts` holds the rules as pure functions (tested in
`rules.test.ts`); `validate.ts` reads the files; `cli.ts` prints the report.
