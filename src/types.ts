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

export type AvatarAction = '' | 'wav' | 'sit' | 'sit_wav' | 'lay' | 'jump' | 'dance' | 'dance2' | 'dance3' | 'dance4';
export type ChatMode = 'say' | 'shout' | 'whisper';
export type RoomCategory = 'Chat' | 'Games' | 'Build' | 'Event';
export type FloorplanTool = 'tile' | 'wall-left' | 'wall-right' | 'door';
export type FloorplanAction = 'add' | 'delete';

export interface CustomWallsConfig {
  addLeft: string[];
  removeLeft: string[];
  addRight: string[];
  removeRight: string[];
}

export interface LoftProp {
  id: string;
  col: number;
  row: number;
  kind: 'table' | 'plant' | 'lamp';
}

export interface ChatMessageData {
  id: number;
  clientMsgId?: string;
  senderId?: string;
  sender: string;
  text: string;
  mode?: ChatMode;
  whisperTo?: string;
  habboUsername?: string;
  habboFigure?: string;
  avatarColors?: AvatarColors;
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

export interface AccountUser {
  id: string;
  username: string; // Case-preserved
  motto: string;
  habboUsername: string;
  habboFigure: string;
  avatarColors: AvatarColors;
  credits: number;
  respectsReceived: number;
  rank?: 'owner' | 'user';
  createdAt: number;
}

export interface PlacedFurni {
  id: string;
  roomId: string;
  ownerId: string;
  classname: string;
  revision: number;
  name: string;
  col: number;
  row: number;
  z: number;
  dir: number; // Habbo dir: 0, 2, 4, 6
  state: number;
  xdim: number;
  ydim: number;
  canSit: boolean;
  canLay: boolean;
  canStand: boolean;
  height: number;
}

export interface InventoryFurniItem {
  id: string;
  classname: string;
  revision: number;
  name: string;
  xdim: number;
  ydim: number;
  canSit: boolean;
  canLay: boolean;
  canStand: boolean;
  height: number;
  quantity: number;
}

export interface FurniCatalogItem {
  id: number;
  classname: string;
  revision: number;
  category: string;
  furniline: string;
  name: string;
  description: string;
  xdim: number;
  ydim: number;
  canSit: boolean;
  canLay: boolean;
  canStand: boolean;
  height: number;
  rare: boolean;
  isWall: boolean;
  iconUrl: string;
}

export interface FurniSpriteFrameInfo {
  anchorX: number;
  anchorY: number;
  width: number;
  height: number;
  hasFrontLayer?: boolean;
  hasGlowLayer?: boolean;
  depthBands?: number[];
}

export interface FurniAnimMeta {
  frameCount: number;
  frameMs: number;
  loop: boolean;
  transitionTo?: number;
}

export interface FurniSpriteMeta {
  classname: string;
  revision: number;
  directions: number[];
  stateCount: number;
  frames: Record<string, FurniSpriteFrameInfo>;
  animations?: Record<string, FurniAnimMeta>;
  transitions?: Record<string, number>;
  item?: {
    height?: number;
    canStand?: boolean;
    canSit?: boolean;
    canLay?: boolean;
  } | null;
}

export interface RoomRightEntry {
  roomId: string;
  accountId: string;
  username: string;
  grantedAt: number;
}

export interface NavigatorRoom {
  id: string;
  ownerId: string;
  ownerUsername: string;
  name: string;
  description: string;
  category: RoomCategory;
  accessMode: 'open' | 'locked';
  maxUsers: number;
  onlineCount: number;
  wallColor: string;
  floorColor: string;
  furniCount: number;
}

export interface FriendEntry {
  friendshipId: string;
  accountId: string;
  username: string;
  motto: string;
  habboFigure: string;
  habboUsername: string;
  status: 'pending' | 'accepted';
  direction: 'incoming' | 'outgoing' | 'accepted';
  online: boolean;
  currentRoomId: string | null;
  currentRoomName: string | null;
}

export interface RemotePlayerState {
  id: string;
  accountId: string | null;
  nickname: string; // Case-preserved
  motto: string;
  respectsReceived: number;
  col: number;
  row: number;
  facing: FacingDir;
  action: AvatarAction;
  avatarColors: AvatarColors;
  habboUsername: string;
  habboFigure: string;
  typing: boolean;
  hasRights?: boolean;
  isOwner?: boolean;
  isHotelOwner?: boolean;
  isBot?: boolean;
  botFreeWalk?: boolean;
}

export interface RoomInitPayload {
  selfId: string;
  roomId: string;
  roomName: string;
  roomDescription: string;
  roomCategory: RoomCategory;
  ownerId: string;
  ownerUsername: string;
  isOwner: boolean;
  hasRights: boolean;
  wallColor: string;
  floorColor: string;
  accessMode: 'open' | 'locked';
  maxUsers: number;
  rightsList: RoomRightEntry[];
  players: RemotePlayerState[];
  floorTiles: string[];
  doorTile?: GridPos | null;
  customWalls?: CustomWallsConfig;
  furni: PlacedFurni[];
  propsEnabled: boolean;
  chatHistory: ChatMessageData[];
  totalOnline: number;
}

export type ServerRealtimeEvent =
  | { type: 'init'; payload: RoomInitPayload }
  | { type: 'error'; message: string }
  | { type: 'kicked'; reason: string; fallbackRoomId: string }
  | { type: 'player:joined'; player: RemotePlayerState }
  | { type: 'player:left'; id: string }
  | { type: 'player:moved'; id: string; col: number; row: number; facing: FacingDir }
  | { type: 'player:updated'; player: RemotePlayerState }
  | { type: 'player:action'; id: string; action: AvatarAction }
  | { type: 'player:typing'; id: string; typing: boolean }
  | { type: 'chat:message'; message: ChatMessageData }
  | { type: 'room:tile_added'; col: number; row: number }
  | { type: 'room:tile_removed'; col: number; row: number }
  | { type: 'room:floorplan'; floorTiles: string[]; customWalls: CustomWallsConfig; doorTile: GridPos | null }
  | { type: 'room:props'; enabled: boolean }
  | { type: 'room:settings'; name: string; description: string; category: RoomCategory; wallColor: string; floorColor: string; accessMode: 'open' | 'locked'; maxUsers: number }
  | { type: 'room:rights'; rightsList: RoomRightEntry[] }
  | { type: 'furni:placed'; item: PlacedFurni }
  | { type: 'furni:updated'; item: PlacedFurni }
  | { type: 'furni:removed'; id: string }
  | { type: 'stats:online'; totalOnline: number }
  | { type: 'pong'; ts: number };

export type ClientRealtimeEvent =
  | {
      type: 'join';
      roomId: string;
      authToken?: string;
      nickname: string;
      col: number;
      row: number;
      facing: FacingDir;
      avatarColors: AvatarColors;
      habboUsername: string;
      habboFigure: string;
    }
  | { type: 'move'; col: number; row: number; facing: FacingDir }
  | { type: 'chat'; text: string; mode?: ChatMode; whisperToId?: string; clientMsgId: string }
  | { type: 'typing'; typing: boolean }
  | { type: 'action'; action: AvatarAction }
  | {
      type: 'profile';
      nickname: string;
      motto?: string;
      avatarColors: AvatarColors;
      habboUsername: string;
      habboFigure: string;
    }
  | { type: 'tile:add'; col: number; row: number }
  | { type: 'tile:remove'; col: number; row: number }
  | { type: 'floorplan:sync'; floorTiles: string[]; customWalls: CustomWallsConfig; doorTile: GridPos | null }
  | { type: 'props:set'; enabled: boolean }
  | {
      type: 'furni:place';
      classname: string;
      revision: number;
      col: number;
      row: number;
      dir: number;
    }
  | { type: 'furni:move'; id: string; col: number; row: number; dir: number }
  | { type: 'furni:state'; id: string; state?: number }
  | { type: 'furni:pickup'; id: string }
  | { type: 'room:rights_grant'; accountId: string }
  | { type: 'room:rights_revoke'; accountId: string }
  | { type: 'room:kick'; targetId: string }
  | {
      type: 'bot:update';
      botId: string;
      freeWalk?: boolean;
      habboFigure?: string;
      habboUsername?: string;
    }
  | { type: 'ping'; ts: number };

export interface HabboColorEntry {
  id: string;
  index: number;
  club: number;
  selectable: boolean;
  hex: string;
}

export interface HabboSetEntry {
  id: string;
  name?: string;
  gender: 'M' | 'F' | 'U';
  club: number;
  colorable: boolean;
  colorCount: number;
  partSig?: string;
}

export interface HabboSetTypeEntry {
  type: string;
  paletteId: string;
  mandatoryM: boolean;
  mandatoryF: boolean;
  sets: HabboSetEntry[];
}

export interface HabboFigureDataResponse {
  palettes: Record<string, HabboColorEntry[]>;
  setTypes: HabboSetTypeEntry[];
}

export interface GameStateSnapshot {
  screen: ScreenState;
  score: number;
  lives: number;
  roomId: string;
  roomName: string;
  hasRights: boolean;
  isOwner: boolean;
  player: {
    col: number;
    row: number;
    facing: FacingDir;
    action: AvatarAction;
    moving: boolean;
    pathLength: number;
    nickname: string;
    habboUsername: string;
    habboFigure: string;
  };
  avatarColors: AvatarColors;
  hoveredTile: GridPos | null;
  propsEnabled: boolean;
  buildMode: boolean;
  tileCount: number;
  furniCount: number;
  onlineCount: number;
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
  setHabboFigure(figure: string): Promise<boolean>;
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
