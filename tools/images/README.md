# Image tool

Finds pictures for cards on [Wikimedia Commons](https://commons.wikimedia.org), and adds the one you pick. It only lists files under a license we accept, and it records the license and author from the file's page.

```sh
npm run images -- suggest <episode slug>
npm run images -- add <episode slug> <evidence id> "<File:Name.jpg>" --alt "…"
```

## suggest

Searches Commons for every card that still needs a picture: a `photo`, `document`, `map`, `clipping` or `location` with no `src`, that the [card tool](../cards/README.md) or [map tool](../maps/README.md) won't draw. It searches for the card's title. Then it writes `.work/<slug>/image-candidates.md`. Open its Markdown preview to see:

- a preview of each file we can use, with its size, description, license and credit;
- any restrictions the file page lists (a trademark, a person's likeness);
- the command that adds a file;
- the files left out, and why (for example `CC BY-NC 2.0 is not a free license we accept`).

Options:

- `--id <evidence id>`: search for one card, even one that has a picture already.
- `--query "<search>"`: search for something other than the title.

Accepted licenses: public domain, CC0, CC BY and CC BY-SA, any version. Non-commercial (NC) and no-derivatives (ND) licenses, fair use and anything else are left out. `images.search.resultsPerCard` in the config sets how many files it looks at per card.

## add

```sh
npm run images -- add lake-city-quiet-pills storm-lake "File:Greetings from Storm Lake, Iowa - Large Letter Postcard (7850160484).jpg" --alt "Old postcard: Greetings from Storm Lake, Iowa"
```

The file can be its title, its name without `File:`, or its Commons address.

1. Reads the file's page and refuses a license we don't accept.
2. Downloads a copy no bigger than `images.maxLongEdgePx` (Commons scales it), turns it upright, and saves it as `episodes/<slug>/img/<id>.webp`. It starts at `images.search.webpQuality` and lowers the quality a step at a time until the file fits `images.maxBytes`.
3. Fills in the item's `src`, `alt`, `credit` (the author, "via Wikimedia Commons"), `license` (e.g. `CC-BY-SA-4.0`, `Public domain`) and `sourceUrl` (the file's page).

Options:

- `--alt "…"`: what the picture shows, for screen readers. Needed unless the item has alt text already.
- `--credit "…"`: your own credit line, e.g. "Postcard by Curt Teich (1949), scan by Steve Shook". The author's name from Commons is often an uploader's handle.
- `--force`: replace a picture the item already has.

Before you commit, open the file's page and check the license and the author yourself. A CC BY-SA picture keeps its license on our resized copy. Never use a photo of a private home, or of a person who isn't a public figure.

Requests go one at a time, with a User-Agent naming the project, as Wikimedia's [User-Agent policy](https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy) asks.
