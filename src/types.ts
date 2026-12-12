export type ScreenState = 'title' | 'playing' | 'gameover';

export interface GridPos {
  col: number;
  row: number;
}

/**
 * 8 isometric facing directions:
 * 0: SE (down-right, +col)
 * 1: S  (straight down, +col, +row)
 * 2: SW (down-left, +row)
 * 3: W  (left, -col, +row)
 * 4: NW (up-left, -col)
 * 5: N  (straight up, -col, -row)
 * 6: NE (up-right, -row)
 * 7: E  (right, +col, -row)
 */
export type FacingDir = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface LoftProp {
  id: string;
  col: number;
  row: number;
  kind: 'table' | 'plant' | 'lamp';
}

export interface ChatMessageData {
  id: number;
  sender: string;
  text: string;
  createdAt: number;
  durationMs: number;
}

export type AvatarColorPart = 'hair' | 'scarf' | 'shirt' | 'pants' | 'shoes';

export interface AvatarColors {
  hair: string;
  scarf: string;
  shirt: string;
  pants: string;
  shoes: string;
}

export interface GameStateSnapshot {
  screen: ScreenState;
  score: number;
  lives: number;
  player: {
    col: number;
    row: number;
    facing: FacingDir;
    moving: boolean;
    pathLength: number;
    nickname: string;
    habboUsername: string;
  };
  avatarColors: AvatarColors;
  hoveredTile: GridPos | null;
  propsEnabled: boolean;
  buildMode: boolean;
  tileCount: number;
  muted: boolean;
  chatCount: number;
  lastMessage: string;
}

export interface GameHandle {
  state: GameStateSnapshot;
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  start(): void;
  walkTo(col: number, row: number): boolean;
  setFacing(dir: FacingDir): void;
  sendChat(text: string): void;
  setPropsEnabled(enabled: boolean): void;
  setBuildMode(enabled: boolean): void;
  addTile(col: number, row: number): boolean;
  removeTile(col: number, row: number): boolean;
  setAvatarColors(colors: Partial<AvatarColors>): void;
  resetAvatarColors(): void;
  setHabboUsername(username: string): Promise<boolean>;
  clearHabboUsername(): void;
}

declare global {
  interface Window {
    game?: GameHandle;
    pillowfort?: {
      storage?: {
        get?<T = unknown>(key: string, defaultValue?: T): Promise<T | null>;
        set?<T>(key: string, value: T): Promise<T>;
        getItem?(key: string): Promise<string | null> | string | null;
        setItem?(key: string, value: string): Promise<void> | void;
      };
      gamepad?: {
        setControls?(config: unknown): void;
      };
      multiplayer?: unknown;
    };
  }
}
