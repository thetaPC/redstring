/**
 * Map tile arithmetic for the map tool: which OpenStreetMap tiles cover a picture centered
 * on a point, and where each one goes in the picture.
 *
 * OpenStreetMap's tiles use the "slippy map" scheme: at zoom z the world is a square of
 * 2^z × 2^z tiles, each 256 pixels, in the Web Mercator projection.
 * Reference: https://wiki.openstreetmap.org/wiki/Slippy_map_tilenames
 *
 * Pure functions only, so they can be tested without the network.
 */

/** Size of one map tile, in pixels. */
export const TILE_SIZE = 256;

/** A point on the world map at some zoom, in pixels from its top-left corner. */
export interface WorldPixel {
  /** Pixels from the left (west) edge. */
  x: number;
  /** Pixels from the top (north) edge. */
  y: number;
}

/** One tile to fetch, and where its top-left corner goes in the picture. */
export interface TilePlacement {
  /** Zoom level. */
  z: number;
  /** Tile column. */
  x: number;
  /** Tile row. */
  y: number;
  /** Where the tile's left edge goes in the picture, in pixels (can be negative). */
  left: number;
  /** Where the tile's top edge goes in the picture, in pixels (can be negative). */
  top: number;
}

/**
 * Where a place is on the world map at a zoom level.
 *
 * @param lat Latitude in degrees (north is positive).
 * @param lon Longitude in degrees (east is positive).
 * @param zoom Zoom level (0 shows the whole world on one tile).
 */
export function worldPixel(lat: number, lon: number, zoom: number): WorldPixel {
  const size = TILE_SIZE * 2 ** zoom;
  const latRad = (lat * Math.PI) / 180;

  return {
    x: ((lon + 180) / 360) * size,
    y: ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * size,
  };
}

/**
 * The tiles covering a picture centered on a place.
 *
 * @param lat Latitude of the center, in degrees.
 * @param lon Longitude of the center, in degrees.
 * @param zoom Zoom level.
 * @param width Picture width, in pixels.
 * @param height Picture height, in pixels.
 * @returns Every tile that shows in the picture, row by row.
 */
export function tilesFor(
  lat: number,
  lon: number,
  zoom: number,
  width: number,
  height: number,
): TilePlacement[] {
  const center = worldPixel(lat, lon, zoom);
  const left = center.x - width / 2;
  const top = center.y - height / 2;
  const tiles: TilePlacement[] = [];

  for (let y = Math.floor(top / TILE_SIZE); y * TILE_SIZE < top + height; y++) {
    for (let x = Math.floor(left / TILE_SIZE); x * TILE_SIZE < left + width; x++) {
      tiles.push({
        z: zoom,
        x,
        y,
        left: Math.round(x * TILE_SIZE - left),
        top: Math.round(y * TILE_SIZE - top),
      });
    }
  }

  return tiles;
}

/**
 * Link to the place on openstreetmap.org, with a marker on it: the map's `sourceUrl`.
 */
export function osmLink(lat: number, lon: number, zoom: number): string {
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=${zoom}/${lat}/${lon}`;
}
