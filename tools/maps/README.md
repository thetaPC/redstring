# Map tool

Makes still maps (snapshots) of places from OpenStreetMap, for location cards. The site never embeds a live map. It only shows the picture.

```sh
npm run map -- <episode slug>
```

## maps.json

`episodes/<slug>/maps.json` lists the maps to make:

```json
{
  "maps": [
    {
      "id": "ammo-plant",
      "lat": 39.0973446,
      "lon": -94.2477448,
      "zoom": 13,
      "alt": "Street map of Independence, Missouri, with a red pin on the plant"
    }
  ]
}
```

- `id`: the location item the map is for.
- `lat`, `lon`: the place, in degrees. To find them, right-click the place on [openstreetmap.org](https://www.openstreetmap.org) and choose "Show address".
- `zoom`: about 13 for a town or a large site, 16 for a street.
- `alt`: what the map shows, for screen readers.

## What it does

1. Downloads the map tiles the picture needs (20 to 25), one at a time, with a User-Agent naming the project. That's what OpenStreetMap's [tile policy](https://operations.osmfoundation.org/policies/tiles/) asks. `maps.maxTiles` in the config caps it, so it can never become a bulk download.
2. Stitches them, adds a red pin (our own drawing) on the place, and puts "© OpenStreetMap contributors" in the corner.
3. Writes `episodes/<slug>/img/<id>.webp`.
4. Fills in the item's `src`, `alt`, `credit` ("© OpenStreetMap contributors"), `license` (`ODbL-1.0`) and `sourceUrl` (the place on openstreetmap.org).

An item that already has a different image is left alone. Run the tool only when a map is added or changed, not on every build.
