/** Tests for the map tile arithmetic in tiles.ts. */
import { describe, expect, it } from 'vitest';
import { osmLink, tilesFor, TILE_SIZE, worldPixel } from './tiles.ts';

describe('worldPixel', () => {
  it('puts 0°, 0° in the middle of the world map', () => {
    expect(worldPixel(0, 0, 0)).toEqual({ x: 128, y: 128 });
    expect(worldPixel(0, 0, 2)).toEqual({ x: 512, y: 512 });
  });

  it('puts the north-west of the map at the top left', () => {
    const corner = worldPixel(85.0511, -180, 1);

    expect(corner.x).toBe(0);
    expect(corner.y).toBeCloseTo(0, 0);
  });
});

describe('tilesFor', () => {
  it('covers the whole picture, and nothing outside it', () => {
    const tiles = tilesFor(39.0973, -94.2477, 13, 900, 1000);

    for (const tile of tiles) {
      expect(tile.left).toBeLessThan(900);
      expect(tile.top).toBeLessThan(1000);
      expect(tile.left + TILE_SIZE).toBeGreaterThan(0);
      expect(tile.top + TILE_SIZE).toBeGreaterThan(0);
    }

    const columns = new Set(tiles.map((t) => t.x)).size;
    const rows = new Set(tiles.map((t) => t.y)).size;

    expect(tiles).toHaveLength(columns * rows);
    expect(columns * TILE_SIZE).toBeGreaterThanOrEqual(900);
    expect(rows * TILE_SIZE).toBeGreaterThanOrEqual(1000);
  });

  it('centers the place in the picture', () => {
    const [first] = tilesFor(10, 20, 12, 600, 400);
    const place = worldPixel(10, 20, 12);

    expect(first!.x * TILE_SIZE - first!.left).toBeCloseTo(place.x - 300, 0);
    expect(first!.y * TILE_SIZE - first!.top).toBeCloseTo(place.y - 200, 0);
  });
});

describe('osmLink', () => {
  it('links to the place with a marker', () => {
    expect(osmLink(39.79, -77.2, 16)).toBe(
      'https://www.openstreetmap.org/?mlat=39.79&mlon=-77.2#map=16/39.79/-77.2',
    );
  });
});
