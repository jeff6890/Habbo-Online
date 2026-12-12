import type { FacingDir, GridPos, LoftProp } from './types';

// Exact room dimensions matching the reference image:
// 12 tiles along the back-left wall (rows 0..11)
// 8 tiles along the back-right wall (cols 0..7)
// 1 recessed doorway entryway tile at (col = -1, row = 3)
export const ROOM_COLS = 8;
export const ROOM_ROWS = 12;
export const DOOR_ROW = 3;

// Generous bounds for mouse-driven room expansion
export const MIN_EXPAND_COL = -10;
export const MAX_EXPAND_COL = 22;
export const MIN_EXPAND_ROW = -10;
export const MAX_EXPAND_ROW = 24;

// Classic 2:1 pixel-art isometric tile dimensions (in world pixels)
export const TILE_W = 64;
export const TILE_H = 32;
export const FLOOR_THICKNESS = 8;
export const WALL_HEIGHT = 114;
export const WALL_THICKNESS = 8;

// Exact palette sampled from the reference image
export const PALETTE = {
  bg: 0x000000,
  floorFill: 0x99986c,
  floorGrid: 0x8f8e64,
  floorSideLeft: 0x85845d,
  floorSideRight: 0x706f4f,
  floorCornerDark: 0x69684a,
  wallLeftFace: 0x92959f,
  wallRightFace: 0xb7bac7,
  wallTopCap: 0x71737b,
  wallEndLeft: 0xbcbfcd,
  wallEndRight: 0x9699a4,
  wallLine: 0x6b6d75,
  doorDark: 0x000000,
  hoverFill: 0xffffff,
  hoverStroke: 0xffffff,
  buildAddFill: 0x7be08a,
  buildAddStroke: 0xd4ffda,
  buildRemoveFill: 0xe06c6c,
  buildRemoveStroke: 0xffc4c4,
} as const;

export const DEFAULT_LOFT_PROPS: LoftProp[] = [
  { id: 'table', col: 3, row: 5, kind: 'table' },
  { id: 'plant', col: 1, row: 1, kind: 'plant' },
  { id: 'lamp', col: 6, row: 3, kind: 'lamp' },
];

export function tileKey(col: number, row: number): string {
  return `${col},${row}`;
}

export function parseTileKey(key: string): GridPos {
  const comma = key.indexOf(',');
  return {
    col: Number(key.slice(0, comma)),
    row: Number(key.slice(comma + 1)),
  };
}

export function createDefaultFloorTiles(): Set<string> {
  const tiles = new Set<string>();
  tiles.add(tileKey(-1, DOOR_ROW));
  for (let r = 0; r < ROOM_ROWS; r++) {
    for (let c = 0; c < ROOM_COLS; c++) {
      tiles.add(tileKey(c, r));
    }
  }
  return tiles;
}

export function isInsideRoom(col: number, row: number, floorTiles?: ReadonlySet<string>): boolean {
  if (floorTiles) {
    return floorTiles.has(tileKey(col, row));
  }
  if (col === -1 && row === DOOR_ROW) return true;
  return col >= 0 && col < ROOM_COLS && row >= 0 && row < ROOM_ROWS;
}

export function isWalkable(
  col: number,
  row: number,
  blocked: ReadonlySet<string>,
  floorTiles?: ReadonlySet<string>
): boolean {
  if (!isInsideRoom(col, row, floorTiles)) return false;
  return !blocked.has(tileKey(col, row));
}

export function isExpandableTile(col: number, row: number, floorTiles: ReadonlySet<string>): boolean {
  if (col < MIN_EXPAND_COL || col > MAX_EXPAND_COL || row < MIN_EXPAND_ROW || row > MAX_EXPAND_ROW) {
    return false;
  }
  if (floorTiles.has(tileKey(col, row))) return false;
  return (
    floorTiles.has(tileKey(col + 1, row)) ||
    floorTiles.has(tileKey(col - 1, row)) ||
    floorTiles.has(tileKey(col, row + 1)) ||
    floorTiles.has(tileKey(col, row - 1))
  );
}

/**
 * Converts grid coordinates (col, row) to world pixel coordinates of the tile CENTER.
 * Increasing col moves down-right (+X, +Y).
 * Increasing row moves down-left (-X, +Y).
 */
export function isoToWorld(col: number, row: number, originX = 0, originY = 0): { x: number; y: number } {
  return {
    x: originX + (col - row) * (TILE_W / 2),
    y: originY + (col + row) * (TILE_H / 2),
  };
}

/**
 * Converts world pixel coordinates to integer isometric tile coordinates.
 * (originX, originY) is the CENTER of tile (0, 0).
 */
export function worldToIso(wx: number, wy: number, originX = 0, originY = 0): GridPos {
  const dx = wx - originX;
  const dy = wy - originY;
  const colF = (dx / (TILE_W / 2) + dy / (TILE_H / 2)) / 2;
  const rowF = (dy / (TILE_H / 2) - dx / (TILE_W / 2)) / 2;
  return {
    col: Math.round(colF),
    row: Math.round(rowF),
  };
}

/**
 * Returns the 4 diamond vertices (top, right, bottom, left) of tile (col, row).
 */
export function tileDiamond(col: number, row: number, originX = 0, originY = 0): [number, number][] {
  const { x, y } = isoToWorld(col, row, originX, originY);
  const hw = TILE_W / 2;
  const hh = TILE_H / 2;
  return [
    [x, y - hh],
    [x + hw, y],
    [x, y + hh],
    [x - hw, y],
  ];
}

/**
 * Maps a delta (dc, dr) between adjacent grid tiles to an 8-way isometric FacingDir.
 */
export function deltaToFacing(dc: number, dr: number): FacingDir {
  const sc = Math.sign(dc);
  const sr = Math.sign(dr);
  if (sc > 0 && sr === 0) return 0; // SE (down-right)
  if (sc > 0 && sr > 0) return 1;   // S  (down)
  if (sc === 0 && sr > 0) return 2; // SW (down-left)
  if (sc < 0 && sr > 0) return 3;   // W  (left)
  if (sc < 0 && sr === 0) return 4; // NW (up-left)
  if (sc < 0 && sr < 0) return 5;   // N  (up)
  if (sc === 0 && sr < 0) return 6; // NE (up-right)
  if (sc > 0 && sr < 0) return 7;   // E  (right)
  return 0;
}
