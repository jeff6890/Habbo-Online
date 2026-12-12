import { isWalkable, tileKey } from './iso';
import type { GridPos } from './types';

interface AStarNode {
  col: number;
  row: number;
  g: number;
  f: number;
  parent: AStarNode | null;
}

const NEIGHBORS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

function octileHeuristic(aCol: number, aRow: number, bCol: number, bRow: number): number {
  const dx = Math.abs(aCol - bCol);
  const dy = Math.abs(aRow - bRow);
  const minD = Math.min(dx, dy);
  const maxD = Math.max(dx, dy);
  return maxD + (Math.SQRT2 - 1) * minD;
}

/**
 * Computes the shortest path from `start` to `goal` using 8-directional A* pathfinding
 * with strict corner-cutting prevention (essential for doorway jambs and loft furniture).
 * Returns an array of tiles excluding `start` and including `goal`, or [] if unreachable.
 */
export function findPathAStar(
  start: GridPos,
  goal: GridPos,
  blocked: ReadonlySet<string>,
  floorTiles?: ReadonlySet<string>
): GridPos[] {
  if (start.col === goal.col && start.row === goal.row) return [];
  if (!isWalkable(goal.col, goal.row, blocked, floorTiles)) return [];

  const open: AStarNode[] = [];
  const openMap = new Map<string, AStarNode>();
  const closed = new Set<string>();

  const startNode: AStarNode = {
    col: start.col,
    row: start.row,
    g: 0,
    f: octileHeuristic(start.col, start.row, goal.col, goal.row),
    parent: null,
  };

  open.push(startNode);
  openMap.set(tileKey(start.col, start.row), startNode);

  while (open.length > 0) {
    // Find node with lowest f (tie-break by lowest h = f - g for clean straight paths)
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      const a = open[i];
      const b = open[bestIdx];
      if (a.f < b.f - 1e-6 || (Math.abs(a.f - b.f) <= 1e-6 && a.f - a.g < b.f - b.g)) {
        bestIdx = i;
      }
    }

    const current = open.splice(bestIdx, 1)[0];
    const currKey = tileKey(current.col, current.row);
    openMap.delete(currKey);

    if (current.col === goal.col && current.row === goal.row) {
      const path: GridPos[] = [];
      let node: AStarNode | null = current;
      while (node && !(node.col === start.col && node.row === start.row)) {
        path.push({ col: node.col, row: node.row });
        node = node.parent;
      }
      path.reverse();
      return path;
    }

    closed.add(currKey);

    for (const [dc, dr, stepCost] of NEIGHBORS) {
      const nc = current.col + dc;
      const nr = current.row + dr;
      const nKey = tileKey(nc, nr);

      if (closed.has(nKey)) continue;
      if (!isWalkable(nc, nr, blocked, floorTiles)) continue;

      // Prevent diagonal corner cutting around walls, doorway jambs, and props
      if (dc !== 0 && dr !== 0) {
        if (!isWalkable(current.col + dc, current.row, blocked, floorTiles)) continue;
        if (!isWalkable(current.col, current.row + dr, blocked, floorTiles)) continue;
      }

      const tentativeG = current.g + stepCost;
      const existing = openMap.get(nKey);
      if (existing) {
        if (tentativeG < existing.g) {
          existing.g = tentativeG;
          existing.f = tentativeG + octileHeuristic(nc, nr, goal.col, goal.row);
          existing.parent = current;
        }
      } else {
        const nextNode: AStarNode = {
          col: nc,
          row: nr,
          g: tentativeG,
          f: tentativeG + octileHeuristic(nc, nr, goal.col, goal.row),
          parent: current,
        };
        open.push(nextNode);
        openMap.set(nKey, nextNode);
      }
    }
  }

  return [];
}
