import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface AvatarColors {
  hair: string;
  scarf: string;
  shirt: string;
  pants: string;
  shoes: string;
}

export type AccountRank = 'owner' | 'user';

export function isHotelOwnerUsername(usernameLower: string): boolean {
  return usernameLower.trim().toLowerCase() === 'playboy';
}

export interface StoredBotState {
  id: string;
  freeWalk: boolean;
  habboFigure: string;
  habboUsername: string;
  col: number;
  row: number;
  facing: number;
}

export interface StoredAccount {
  id: string;
  username: string; // Case-preserved as typed!
  usernameLower: string;
  passwordHash: string;
  motto: string;
  habboUsername: string;
  habboFigure: string;
  avatarColors: AvatarColors;
  credits: number;
  respectsReceived: number;
  rank?: AccountRank;
  createdAt: number;
}

export interface PublicAccount {
  id: string;
  username: string;
  motto: string;
  habboUsername: string;
  habboFigure: string;
  avatarColors: AvatarColors;
  credits: number;
  respectsReceived: number;
  rank: AccountRank;
  createdAt: number;
}

export type RoomCategory = 'Chat' | 'Games' | 'Build' | 'Event';
export const ROOM_CATEGORIES: readonly RoomCategory[] = ['Chat', 'Games', 'Build', 'Event'];

export function normalizeRoomCategory(val: unknown): RoomCategory {
  if (typeof val === 'string') {
    const found = ROOM_CATEGORIES.find((c) => c.toLowerCase() === val.trim().toLowerCase());
    if (found) return found;
  }
  return 'Chat';
}

export interface StoredCustomWalls {
  addLeft: string[];
  removeLeft: string[];
  addRight: string[];
  removeRight: string[];
}

export interface StoredRoom {
  id: string;
  ownerId: string;
  ownerUsername: string;
  name: string; // Case-preserved
  description: string;
  category: RoomCategory;
  floorTiles: string[];
  doorTile?: { col: number; row: number } | null;
  customWalls?: StoredCustomWalls;
  propsEnabled: boolean;
  wallColor: string;
  floorColor: string;
  accessMode: 'open' | 'locked';
  maxUsers: number;
  createdAt: number;
}

export interface StoredFurniItem {
  id: string;
  roomId: string;
  ownerId: string;
  classname: string;
  revision: number;
  name: string;
  col: number;
  row: number;
  z: number;
  dir: number;
  state: number;
  xdim: number;
  ydim: number;
  canSit: boolean;
  canLay: boolean;
  canStand: boolean;
  height: number;
  placedAt: number;
}

export interface StoredInventoryItem {
  id: string;
  accountId: string;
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

export interface StoredRoomRight {
  roomId: string;
  accountId: string;
  username: string;
  grantedAt: number;
}

export interface StoredFriendship {
  id: string;
  userA: string;
  userB: string;
  requestedBy: string;
  status: 'pending' | 'accepted';
  createdAt: number;
}

export const DEFAULT_AVATAR_COLORS: AvatarColors = {
  hair: '#413d4c',
  scarf: '#cccccc',
  shirt: '#3b3b3b',
  pants: '#4d4d4d',
  shoes: '#999999',
};

export function createDefaultFloorTilesList(cols = 8, rows = 12): string[] {
  const tiles: string[] = ['-1,3'];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      tiles.push(`${c},${r}`);
    }
  }
  return tiles;
}

export function toPublicAccount(acc: StoredAccount): PublicAccount {
  return {
    id: acc.id,
    username: acc.username,
    motto: acc.motto,
    habboUsername: acc.habboUsername,
    habboFigure: acc.habboFigure,
    avatarColors: acc.avatarColors,
    credits: acc.credits,
    respectsReceived: acc.respectsReceived,
    rank: acc.rank === 'owner' || isHotelOwnerUsername(acc.usernameLower) ? 'owner' : 'user',
    createdAt: acc.createdAt,
  };
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const derived = scryptSync(password, salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

interface DiskSnapshot {
  accounts: StoredAccount[];
  rooms: StoredRoom[];
  furni: StoredFurniItem[];
  inventory: StoredInventoryItem[];
  rights: StoredRoomRight[];
  friendships: StoredFriendship[];
  respectLogs: string[];
  bots?: Record<string, StoredBotState>;
}

export class LoftStore {
  private supabase: SupabaseClient | null = null;
  private diskPath: string;
  private memoryBots: Record<string, StoredBotState> = {};
  private cache: DiskSnapshot = {
    accounts: [],
    rooms: [],
    furni: [],
    inventory: [],
    rights: [],
    friendships: [],
    respectLogs: [],
    bots: {},
  };
  private initPromise: Promise<void> | null = null;

  constructor() {
    const url = process.env.SUPABASE_URL?.trim();
    const secretKey =
      process.env.SUPABASE_SECRET_KEY?.trim() ||
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    const pubKey =
      process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ||
      process.env.SUPABASE_ANON_KEY?.trim();

    if (url && secretKey) {
      if (secretKey.startsWith('sb_publishable_')) {
        console.warn(
          'Supabase warning: SUPABASE_SECRET_KEY appears to be a publishable key; server persistence requires an sb_secret_... key.'
        );
      } else {
        try {
          this.supabase = createClient(url, secretKey, {
            auth: { persistSession: false, autoRefreshToken: false },
          });
        } catch (err) {
          console.warn(
            'Supabase client initialization failed (falling back to local store):',
            err instanceof Error ? err.message : err
          );
          this.supabase = null;
        }
      }
    } else if (url && pubKey) {
      console.warn(
        'Supabase warning: SUPABASE_SECRET_KEY (sb_secret_...) is required for server-side database writes with RLS enabled.'
      );
    }

    const dataDir = resolve(process.cwd(), '.data');
    if (!existsSync(dataDir)) {
      mkdirSync(dataDir, { recursive: true });
    }
    this.diskPath = resolve(dataDir, 'loft-db.json');
  }

  private loadDiskSnapshot(): void {
    if (!existsSync(this.diskPath)) return;
    try {
      const raw = readFileSync(this.diskPath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<DiskSnapshot>;
      this.cache = {
        accounts: Array.isArray(parsed.accounts)
          ? parsed.accounts.map((a) => ({
              ...a,
              rank: a.rank === 'owner' || isHotelOwnerUsername(a.usernameLower) ? 'owner' : 'user',
            }))
          : [],
        rooms: Array.isArray(parsed.rooms)
          ? parsed.rooms.map((r) => ({ ...r, category: normalizeRoomCategory(r.category) }))
          : [],
        furni: Array.isArray(parsed.furni) ? parsed.furni : [],
        inventory: Array.isArray(parsed.inventory) ? parsed.inventory : [],
        rights: Array.isArray(parsed.rights) ? parsed.rights : [],
        friendships: Array.isArray(parsed.friendships) ? parsed.friendships : [],
        respectLogs: Array.isArray(parsed.respectLogs) ? parsed.respectLogs : [],
        bots: parsed.bots && typeof parsed.bots === 'object' ? parsed.bots : {},
      };
      this.memoryBots = { ...(this.cache.bots ?? {}) };
    } catch {
      // Start fresh on corrupt file
    }
  }

  public isSupabaseEnabled(): boolean {
    return this.supabase !== null;
  }

  public async init(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      if (this.supabase) {
        try {
          await this.ensurePublicLobbySeeded();
          return;
        } catch (err) {
          console.warn(
            'Supabase initialization/seeding failed (did you run supabase/schema.sql?); falling back to local store:',
            err instanceof Error ? err.message : err
          );
          this.supabase = null;
        }
      }

      this.loadDiskSnapshot();
      await this.ensurePublicLobbySeeded();
    })();
    return this.initPromise;
  }

  private saveDisk(): void {
    if (this.supabase) return;
    try {
      writeFileSync(this.diskPath, JSON.stringify(this.cache, null, 2), 'utf-8');
    } catch (err) {
      console.error('Failed to persist local loft store:', err);
    }
  }

  private async getRoomFurniRaw(roomId: string): Promise<StoredFurniItem[]> {
    if (this.supabase) {
      const { data, error } = await this.supabase
        .from('room_furni')
        .select('*')
        .eq('room_id', roomId)
        .order('placed_at', { ascending: true });
      if (error || !data) return [];
      return data.map((r) => this.mapFurniRow(r));
    }
    return this.cache.furni.filter((f) => f.roomId === roomId);
  }

  private async insertRoomFurniRaw(item: StoredFurniItem): Promise<void> {
    if (this.supabase) {
      const { error } = await this.supabase.from('room_furni').insert({
        id: item.id,
        room_id: item.roomId,
        owner_id: item.ownerId,
        classname: item.classname,
        revision: item.revision,
        name: item.name,
        col: item.col,
        row: item.row,
        z: item.z,
        dir: item.dir,
        state: item.state,
        xdim: item.xdim,
        ydim: item.ydim,
        can_sit: item.canSit,
        can_lay: item.canLay,
        can_stand: item.canStand,
        height: item.height,
        placed_at: item.placedAt,
      });
      if (error) throw new Error(error.message);
      return;
    }
    this.cache.furni.push(item);
    this.saveDisk();
  }

  private async updateRoomNameRaw(
    roomId: string,
    name: string,
    description: string,
    ownerUsername?: string
  ): Promise<void> {
    if (this.supabase) {
      const patch: Record<string, string> = { name, description };
      if (ownerUsername) patch.owner_username = ownerUsername;
      await this.supabase.from('rooms').update(patch).eq('id', roomId);
      return;
    }
    const r = this.cache.rooms.find((x) => x.id === roomId);
    if (r) {
      r.name = name;
      r.description = description;
      if (ownerUsername) r.ownerUsername = ownerUsername;
      this.saveDisk();
    }
  }

  private getFootprintKeys(col: number, row: number, xdim: number, ydim: number, dir: number): string[] {
    const rotated = dir === 2 || dir === 6;
    const w = rotated ? ydim : xdim;
    const h = rotated ? xdim : ydim;
    const out: string[] = [];
    for (let dx = 0; dx < w; dx++) {
      for (let dy = 0; dy < h; dy++) {
        out.push(`${col + dx},${row + dy}`);
      }
    }
    return out;
  }

  private async seedLobbyFurniIfMissing(systemId: string): Promise<void> {
    const existingFurni = await this.getRoomFurniRaw('loft-main');
    if (existingFurni.some((f) => f.id.startsWith('lobby-'))) return;

    const occupied = new Set<string>();
    for (const f of existingFurni) {
      if (f.canStand) continue;
      for (const k of this.getFootprintKeys(f.col, f.row, f.xdim, f.ydim, f.dir)) {
        occupied.add(k);
      }
    }

    const now = Date.now();
    const lobbyFurni: Array<Omit<StoredFurniItem, 'roomId' | 'ownerId' | 'z' | 'state' | 'placedAt'>> = [
      { id: 'lobby-doormat-1', classname: 'doormat_plain', revision: 48082, name: 'Doormat', col: 0, row: 3, dir: 0, xdim: 1, ydim: 1, canSit: false, canLay: false, canStand: true, height: 0 },
      { id: 'lobby-carpet-1', classname: 'hc_crpt', revision: 45508, name: 'Persian Carpet', col: 3, row: 3, dir: 0, xdim: 3, ydim: 5, canSit: false, canLay: false, canStand: true, height: 0 },
      { id: 'lobby-desk-1', classname: 'hc_dsk', revision: 45508, name: 'Study desk', col: 2, row: 0, dir: 0, xdim: 1, ydim: 2, canSit: false, canLay: false, canStand: false, height: 1 },
      { id: 'lobby-sofa-1', classname: 'club_sofa', revision: 45508, name: 'Club sofa', col: 3, row: 1, dir: 4, xdim: 2, ydim: 1, canSit: true, canLay: false, canStand: false, height: 1 },
      { id: 'lobby-sofa-2', classname: 'club_sofa', revision: 45508, name: 'Club sofa', col: 5, row: 1, dir: 4, xdim: 2, ydim: 1, canSit: true, canLay: false, canStand: false, height: 1 },
      { id: 'lobby-table-1', classname: 'table_polyfon_med', revision: 48082, name: 'Large Coffee Table', col: 4, row: 4, dir: 0, xdim: 2, ydim: 2, canSit: false, canLay: false, canStand: false, height: 0.7 },
      { id: 'lobby-throne-1', classname: 'throne', revision: 45512, name: 'Throne', col: 6, row: 4, dir: 6, xdim: 1, ydim: 1, canSit: true, canLay: false, canStand: false, height: 1 },
      { id: 'lobby-throne-2', classname: 'throne', revision: 45512, name: 'Throne', col: 6, row: 5, dir: 6, xdim: 1, ydim: 1, canSit: true, canLay: false, canStand: false, height: 1 },
      { id: 'lobby-sofa-3', classname: 'club_sofa', revision: 45508, name: 'Club sofa', col: 3, row: 9, dir: 0, xdim: 2, ydim: 1, canSit: true, canLay: false, canStand: false, height: 1 },
      { id: 'lobby-sofa-4', classname: 'sofa_polyfon', revision: 54450, name: 'Aquamarine Sofa', col: 5, row: 9, dir: 0, xdim: 2, ydim: 1, canSit: true, canLay: false, canStand: false, height: 1.2 },
      { id: 'lobby-bar-1', classname: 'bar_basic', revision: 45508, name: 'Pura Minibar', col: 0, row: 7, dir: 0, xdim: 1, ydim: 1, canSit: false, canLay: false, canStand: false, height: 1 },
      { id: 'lobby-bar-2', classname: 'bar_basic', revision: 45508, name: 'Pura Minibar', col: 0, row: 8, dir: 0, xdim: 1, ydim: 1, canSit: false, canLay: false, canStand: false, height: 1 },
      { id: 'lobby-stool-1', classname: 'barchair_silo', revision: 56746, name: 'Gray Bar Stool', col: 1, row: 7, dir: 2, xdim: 1, ydim: 1, canSit: true, canLay: false, canStand: false, height: 1.5 },
      { id: 'lobby-stool-2', classname: 'barchair_silo', revision: 56746, name: 'Gray Bar Stool', col: 1, row: 8, dir: 2, xdim: 1, ydim: 1, canSit: true, canLay: false, canStand: false, height: 1.5 },
      { id: 'lobby-plant-1', classname: 'plant_pineapple', revision: 48082, name: 'Pineapple Plant', col: 0, row: 0, dir: 0, xdim: 1, ydim: 1, canSit: false, canLay: false, canStand: false, height: 1 },
      { id: 'lobby-plant-2', classname: 'plant_pineapple', revision: 48082, name: 'Pineapple Plant', col: 7, row: 0, dir: 0, xdim: 1, ydim: 1, canSit: false, canLay: false, canStand: false, height: 1 },
      { id: 'lobby-plant-3', classname: 'plant_pineapple', revision: 48082, name: 'Pineapple Plant', col: 7, row: 11, dir: 0, xdim: 1, ydim: 1, canSit: false, canLay: false, canStand: false, height: 1 },
      { id: 'lobby-plant-4', classname: 'plant_pineapple', revision: 48082, name: 'Pineapple Plant', col: 0, row: 11, dir: 0, xdim: 1, ydim: 1, canSit: false, canLay: false, canStand: false, height: 1 },
      { id: 'lobby-bonsai-1', classname: 'plant_bonsai', revision: 48082, name: 'Bonsai Tree', col: 7, row: 3, dir: 0, xdim: 1, ydim: 1, canSit: false, canLay: false, canStand: false, height: 1 },
      { id: 'lobby-bonsai-2', classname: 'plant_bonsai', revision: 48082, name: 'Bonsai Tree', col: 0, row: 5, dir: 0, xdim: 1, ydim: 1, canSit: false, canLay: false, canStand: false, height: 1 },
      { id: 'lobby-lamp-1', classname: 'lamp_armas', revision: 49500, name: 'Table Lamp', col: 2, row: 10, dir: 0, xdim: 1, ydim: 1, canSit: false, canLay: false, canStand: false, height: 1.5625 },
      { id: 'lobby-lamp-2', classname: 'lamp_armas', revision: 49500, name: 'Table Lamp', col: 6, row: 10, dir: 0, xdim: 1, ydim: 1, canSit: false, canLay: false, canStand: false, height: 1.5625 },
      { id: 'lobby-lamp-3', classname: 'hc_lmp', revision: 45508, name: 'Oil lamp', col: 7, row: 1, dir: 0, xdim: 1, ydim: 1, canSit: false, canLay: false, canStand: false, height: 1 },
    ];

    for (let i = 0; i < lobbyFurni.length; i++) {
      const f = lobbyFurni[i];
      const keys = this.getFootprintKeys(f.col, f.row, f.xdim, f.ydim, f.dir);
      if (!f.canStand && keys.some((k) => occupied.has(k))) continue;
      await this.insertRoomFurniRaw({
        ...f,
        roomId: 'loft-main',
        ownerId: systemId,
        z: 0,
        state: 0,
        placedAt: now + i,
      });
      if (!f.canStand) {
        for (const k of keys) occupied.add(k);
      }
    }
  }

  private async ensurePublicLobbySeeded(): Promise<void> {
    const systemId = 'system-loft';
    let sysAcc = await this.getAccountRaw(systemId);
    if (!sysAcc) {
      sysAcc = {
        id: systemId,
        username: 'Frank',
        usernameLower: 'frank',
        passwordHash: '',
        motto: 'Welcome to Hubbo Hotel!',
        habboUsername: '',
        habboFigure: 'hr-165-45.hd-180-1.ch-255-66.lg-275-66.sh-305-62.ha-1002-66.fa-1201-62',
        avatarColors: { ...DEFAULT_AVATAR_COLORS },
        credits: 999999,
        respectsReceived: 0,
        createdAt: Date.now(),
      };
      await this.insertAccount(sysAcc);
    }

    const existingRoom = await this.getRoomRaw('loft-main');
    if (existingRoom) {
      if (existingRoom.name === 'Quiet Corner Loft' || existingRoom.ownerUsername === 'LoftHost') {
        await this.updateRoomNameRaw(
          'loft-main',
          'Hubbo Hotel Lobby',
          'Official welcome lobby of Hubbo Hotel. Meet Frank and make yourself at home!',
          'Frank'
        );
      }
      await this.seedLobbyFurniIfMissing(systemId);
      return;
    }

    await this.insertRoom({
      id: 'loft-main',
      ownerId: systemId,
      ownerUsername: 'Frank',
      name: 'Hubbo Hotel Lobby',
      description: 'Official welcome lobby of Hubbo Hotel. Meet Frank and make yourself at home!',
      category: 'Chat',
      floorTiles: createDefaultFloorTilesList(8, 12),
      propsEnabled: false,
      wallColor: '#b2b4bc',
      floorColor: '#99986c',
      accessMode: 'open',
      maxUsers: 50,
      createdAt: Date.now(),
    });
    await this.seedLobbyFurniIfMissing(systemId);
  }

  // --- Account Operations ---

  private async insertAccount(acc: StoredAccount): Promise<void> {
    if (this.supabase) {
      const { error } = await this.supabase.from('accounts').insert({
        id: acc.id,
        username: acc.username,
        username_lower: acc.usernameLower,
        password_hash: acc.passwordHash,
        motto: acc.motto,
        habbo_username: acc.habboUsername,
        habbo_figure: acc.habboFigure,
        avatar_colors: acc.avatarColors,
        credits: acc.credits,
        respects_received: acc.respectsReceived,
        created_at: acc.createdAt,
      });
      if (error) throw new Error(error.message);
      return;
    }
    this.cache.accounts.push(acc);
    this.saveDisk();
  }

  private mapAccountRow(row: Record<string, unknown>): StoredAccount {
    const usernameLower = String(row.username_lower);
    const rawRank = row.rank === 'owner' ? 'owner' : 'user';
    return {
      id: String(row.id),
      username: String(row.username),
      usernameLower,
      passwordHash: String(row.password_hash ?? ''),
      motto: String(row.motto ?? ''),
      habboUsername: String(row.habbo_username ?? ''),
      habboFigure: String(row.habbo_figure ?? ''),
      avatarColors: (row.avatar_colors as AvatarColors) ?? { ...DEFAULT_AVATAR_COLORS },
      credits: Number(row.credits ?? 5000),
      respectsReceived: Number(row.respects_received ?? 0),
      rank: rawRank === 'owner' || isHotelOwnerUsername(usernameLower) ? 'owner' : 'user',
      createdAt: Number(row.created_at ?? Date.now()),
    };
  }

  public getBotState(botId: string): StoredBotState | null {
    if (this.supabase) {
      return this.memoryBots[botId] ? { ...this.memoryBots[botId] } : null;
    }
    const found = this.cache.bots?.[botId];
    return found ? { ...found } : null;
  }

  public saveBotState(state: StoredBotState): void {
    this.memoryBots[state.id] = { ...state };
    if (this.supabase) return;
    if (!this.cache.bots) this.cache.bots = {};
    this.cache.bots[state.id] = { ...state };
    this.saveDisk();
  }

  private async getAccountRaw(id: string): Promise<StoredAccount | null> {
    if (this.supabase) {
      const { data, error } = await this.supabase
        .from('accounts')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (error || !data) return null;
      return this.mapAccountRow(data);
    }
    return this.cache.accounts.find((a) => a.id === id) ?? null;
  }

  public async getAccountById(id: string): Promise<StoredAccount | null> {
    await this.init();
    return this.getAccountRaw(id);
  }

  public async getAccountByUsername(username: string): Promise<StoredAccount | null> {
    await this.init();
    const lower = username.trim().toLowerCase();
    if (!lower) return null;
    if (this.supabase) {
      const { data, error } = await this.supabase
        .from('accounts')
        .select('*')
        .eq('username_lower', lower)
        .maybeSingle();
      if (error || !data) return null;
      return this.mapAccountRow(data);
    }
    return this.cache.accounts.find((a) => a.usernameLower === lower) ?? null;
  }

  public async createAccount(
    username: string,
    password: string,
    initialLook?: {
      habboUsername?: string;
      habboFigure?: string;
      avatarColors?: AvatarColors;
    }
  ): Promise<{ account: StoredAccount; starterRoom: StoredRoom }> {
    await this.init();
    const cleanName = username.trim();
    const existing = await this.getAccountByUsername(cleanName);
    if (existing) {
      throw new Error('Username is already taken');
    }

    const now = Date.now();
    const acc: StoredAccount = {
      id: randomUUID(),
      username: cleanName,
      usernameLower: cleanName.toLowerCase(),
      passwordHash: hashPassword(password),
      motto: 'New in the Loft',
      habboUsername: initialLook?.habboUsername ?? '',
      habboFigure:
        initialLook?.habboFigure || 'hr-100-61.hd-180-1.ch-210-66.lg-270-82.sh-290-80',
      avatarColors: initialLook?.avatarColors ?? { ...DEFAULT_AVATAR_COLORS },
      credits: 10000,
      respectsReceived: 0,
      createdAt: now,
    };
    await this.insertAccount(acc);

    // Create a personal room saved under this user's account
    const roomId = `room-${randomUUID().slice(0, 8)}`;
    const starterRoom: StoredRoom = {
      id: roomId,
      ownerId: acc.id,
      ownerUsername: acc.username,
      name: `${acc.username}'s Loft`,
      description: `Welcome to ${acc.username}'s room!`,
      category: 'Chat',
      floorTiles: createDefaultFloorTilesList(8, 12),
      propsEnabled: false,
      wallColor: '#b2b4bc',
      floorColor: '#99986c',
      accessMode: 'open',
      maxUsers: 25,
      createdAt: now,
    };
    await this.insertRoom(starterRoom);

    return { account: acc, starterRoom };
  }

  public async updateAccountProfile(
    accountId: string,
    patch: Partial<{
      motto: string;
      habboUsername: string;
      habboFigure: string;
      avatarColors: AvatarColors;
    }>
  ): Promise<StoredAccount | null> {
    await this.init();
    if (this.supabase) {
      const dbPatch: Record<string, unknown> = {};
      if (patch.motto !== undefined) dbPatch.motto = patch.motto;
      if (patch.habboUsername !== undefined) dbPatch.habbo_username = patch.habboUsername;
      if (patch.habboFigure !== undefined) dbPatch.habbo_figure = patch.habboFigure;
      if (patch.avatarColors !== undefined) dbPatch.avatar_colors = patch.avatarColors;
      const { data, error } = await this.supabase
        .from('accounts')
        .update(dbPatch)
        .eq('id', accountId)
        .select('*')
        .maybeSingle();
      if (error || !data) return null;
      return this.mapAccountRow(data);
    }
    const acc = this.cache.accounts.find((a) => a.id === accountId);
    if (!acc) return null;
    if (patch.motto !== undefined) acc.motto = patch.motto;
    if (patch.habboUsername !== undefined) acc.habboUsername = patch.habboUsername;
    if (patch.habboFigure !== undefined) acc.habboFigure = patch.habboFigure;
    if (patch.avatarColors !== undefined) acc.avatarColors = patch.avatarColors;
    this.saveDisk();
    return acc;
  }

  // --- Rooms ---

  private mapRoomRow(row: Record<string, unknown>): StoredRoom {
    return {
      id: String(row.id),
      ownerId: String(row.owner_id),
      ownerUsername: String(row.owner_username),
      name: String(row.name),
      description: String(row.description ?? ''),
      category: normalizeRoomCategory(row.category),
      floorTiles: Array.isArray(row.floor_tiles) ? (row.floor_tiles as string[]) : createDefaultFloorTilesList(),
      propsEnabled: Boolean(row.props_enabled),
      wallColor: String(row.wall_color ?? '#b2b4bc'),
      floorColor: String(row.floor_color ?? '#99986c'),
      accessMode: row.access_mode === 'locked' ? 'locked' : 'open',
      maxUsers: Number(row.max_users ?? 25),
      createdAt: Number(row.created_at ?? Date.now()),
    };
  }

  public async insertRoom(room: StoredRoom): Promise<void> {
    if (this.supabase) {
      const { error } = await this.supabase.from('rooms').insert({
        id: room.id,
        owner_id: room.ownerId,
        owner_username: room.ownerUsername,
        name: room.name,
        description: room.description,
        category: normalizeRoomCategory(room.category),
        floor_tiles: room.floorTiles,
        props_enabled: room.propsEnabled,
        wall_color: room.wallColor,
        floor_color: room.floorColor,
        access_mode: room.accessMode,
        max_users: room.maxUsers,
        created_at: room.createdAt,
      });
      if (error) throw new Error(error.message);
      return;
    }
    this.cache.rooms.push({
      ...room,
      category: normalizeRoomCategory(room.category),
    });
    this.saveDisk();
  }

  private async getRoomRaw(roomId: string): Promise<StoredRoom | null> {
    if (this.supabase) {
      const { data, error } = await this.supabase
        .from('rooms')
        .select('*')
        .eq('id', roomId)
        .maybeSingle();
      if (error || !data) return null;
      return this.mapRoomRow(data);
    }
    return this.cache.rooms.find((r) => r.id === roomId) ?? null;
  }

  public async getRoomById(roomId: string): Promise<StoredRoom | null> {
    await this.init();
    return this.getRoomRaw(roomId);
  }

  public async listAllRooms(): Promise<StoredRoom[]> {
    await this.init();
    if (this.supabase) {
      const { data, error } = await this.supabase
        .from('rooms')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(120);
      if (error || !data) return [];
      return data.map((r) => this.mapRoomRow(r));
    }
    return [...this.cache.rooms].sort((a, b) => b.createdAt - a.createdAt);
  }

  public async createUserRoom(
    owner: StoredAccount,
    input: {
      name: string;
      description?: string;
      category?: RoomCategory;
      cols?: number;
      rows?: number;
      accessMode?: 'open' | 'locked';
      maxUsers?: number;
    }
  ): Promise<StoredRoom> {
    await this.init();
    const cols = Math.min(14, Math.max(4, input.cols ?? 8));
    const rows = Math.min(16, Math.max(4, input.rows ?? 12));
    const room: StoredRoom = {
      id: `room-${randomUUID().slice(0, 8)}`,
      ownerId: owner.id,
      ownerUsername: owner.username,
      name: input.name.trim().slice(0, 36) || `${owner.username}'s Room`,
      description: (input.description ?? '').trim().slice(0, 120),
      category: normalizeRoomCategory(input.category),
      floorTiles: createDefaultFloorTilesList(cols, rows),
      propsEnabled: false,
      wallColor: '#b2b4bc',
      floorColor: '#99986c',
      accessMode: input.accessMode === 'locked' ? 'locked' : 'open',
      maxUsers: Math.min(50, Math.max(5, input.maxUsers ?? 25)),
      createdAt: Date.now(),
    };
    await this.insertRoom(room);
    return room;
  }

  public async updateRoom(
    roomId: string,
    patch: Partial<{
      name: string;
      description: string;
      category: RoomCategory;
      floorTiles: string[];
      doorTile: { col: number; row: number } | null;
      customWalls: StoredCustomWalls;
      propsEnabled: boolean;
      wallColor: string;
      floorColor: string;
      accessMode: 'open' | 'locked';
      maxUsers: number;
    }>
  ): Promise<StoredRoom | null> {
    await this.init();
    if (this.supabase) {
      const dbPatch: Record<string, unknown> = {};
      if (patch.name !== undefined) dbPatch.name = patch.name;
      if (patch.description !== undefined) dbPatch.description = patch.description;
      if (patch.category !== undefined) dbPatch.category = normalizeRoomCategory(patch.category);
      if (patch.floorTiles !== undefined) dbPatch.floor_tiles = patch.floorTiles;
      if (patch.propsEnabled !== undefined) dbPatch.props_enabled = patch.propsEnabled;
      if (patch.wallColor !== undefined) dbPatch.wall_color = patch.wallColor;
      if (patch.floorColor !== undefined) dbPatch.floor_color = patch.floorColor;
      if (patch.accessMode !== undefined) dbPatch.access_mode = patch.accessMode;
      if (patch.maxUsers !== undefined) dbPatch.max_users = patch.maxUsers;
      const { data, error } = await this.supabase
        .from('rooms')
        .update(dbPatch)
        .eq('id', roomId)
        .select('*')
        .maybeSingle();
      if (error || !data) return null;
      return this.mapRoomRow(data);
    }
    const room = this.cache.rooms.find((r) => r.id === roomId);
    if (!room) return null;
    if (patch.name !== undefined) room.name = patch.name;
    if (patch.description !== undefined) room.description = patch.description;
    if (patch.category !== undefined) room.category = normalizeRoomCategory(patch.category);
    if (patch.floorTiles !== undefined) room.floorTiles = patch.floorTiles;
    if (patch.doorTile !== undefined) room.doorTile = patch.doorTile;
    if (patch.customWalls !== undefined) room.customWalls = patch.customWalls;
    if (patch.propsEnabled !== undefined) room.propsEnabled = patch.propsEnabled;
    if (patch.wallColor !== undefined) room.wallColor = patch.wallColor;
    if (patch.floorColor !== undefined) room.floorColor = patch.floorColor;
    if (patch.accessMode !== undefined) room.accessMode = patch.accessMode;
    if (patch.maxUsers !== undefined) room.maxUsers = patch.maxUsers;
    this.saveDisk();
    return room;
  }

  // --- Room Furni ---

  private mapFurniRow(row: Record<string, unknown>): StoredFurniItem {
    return {
      id: String(row.id),
      roomId: String(row.room_id),
      ownerId: String(row.owner_id),
      classname: String(row.classname),
      revision: Number(row.revision ?? 0),
      name: String(row.name),
      col: Number(row.col),
      row: Number(row.row),
      z: Number(row.z ?? 0),
      dir: Number(row.dir ?? 0),
      state: Number(row.state ?? 0),
      xdim: Number(row.xdim ?? 1),
      ydim: Number(row.ydim ?? 1),
      canSit: Boolean(row.can_sit),
      canLay: Boolean(row.can_lay),
      canStand: Boolean(row.can_stand),
      height: Number(row.height ?? 1),
      placedAt: Number(row.placed_at ?? Date.now()),
    };
  }

  public async getRoomFurni(roomId: string): Promise<StoredFurniItem[]> {
    await this.init();
    if (this.supabase) {
      const { data, error } = await this.supabase
        .from('room_furni')
        .select('*')
        .eq('room_id', roomId)
        .order('placed_at', { ascending: true });
      if (error || !data) return [];
      return data.map((r) => this.mapFurniRow(r));
    }
    return this.cache.furni.filter((f) => f.roomId === roomId);
  }

  public async addRoomFurni(item: StoredFurniItem): Promise<void> {
    await this.init();
    if (this.supabase) {
      const { error } = await this.supabase.from('room_furni').insert({
        id: item.id,
        room_id: item.roomId,
        owner_id: item.ownerId,
        classname: item.classname,
        revision: item.revision,
        name: item.name,
        col: item.col,
        row: item.row,
        z: item.z,
        dir: item.dir,
        state: item.state,
        xdim: item.xdim,
        ydim: item.ydim,
        can_sit: item.canSit,
        can_lay: item.canLay,
        can_stand: item.canStand,
        height: item.height,
        placed_at: item.placedAt,
      });
      if (error) throw new Error(error.message);
      return;
    }
    this.cache.furni.push(item);
    this.saveDisk();
  }

  public async updateRoomFurni(
    furniId: string,
    patch: Partial<{ col: number; row: number; z: number; dir: number; state: number }>
  ): Promise<void> {
    await this.init();
    if (this.supabase) {
      await this.supabase.from('room_furni').update(patch).eq('id', furniId);
      return;
    }
    const item = this.cache.furni.find((f) => f.id === furniId);
    if (!item) return;
    if (patch.col !== undefined) item.col = patch.col;
    if (patch.row !== undefined) item.row = patch.row;
    if (patch.z !== undefined) item.z = patch.z;
    if (patch.dir !== undefined) item.dir = patch.dir;
    if (patch.state !== undefined) item.state = patch.state;
    this.saveDisk();
  }

  public async deleteRoomFurni(furniId: string): Promise<void> {
    await this.init();
    if (this.supabase) {
      await this.supabase.from('room_furni').delete().eq('id', furniId);
      return;
    }
    this.cache.furni = this.cache.furni.filter((f) => f.id !== furniId);
    this.saveDisk();
  }

  // --- User Inventory ---

  private mapInvRow(row: Record<string, unknown>): StoredInventoryItem {
    return {
      id: String(row.id),
      accountId: String(row.account_id),
      classname: String(row.classname),
      revision: Number(row.revision ?? 0),
      name: String(row.name),
      xdim: Number(row.xdim ?? 1),
      ydim: Number(row.ydim ?? 1),
      canSit: Boolean(row.can_sit),
      canLay: Boolean(row.can_lay),
      canStand: Boolean(row.can_stand),
      height: Number(row.height ?? 1),
      quantity: Number(row.quantity ?? 1),
    };
  }

  public async getUserInventory(accountId: string): Promise<StoredInventoryItem[]> {
    await this.init();
    if (this.supabase) {
      const { data, error } = await this.supabase
        .from('user_inventory')
        .select('*')
        .eq('account_id', accountId)
        .gt('quantity', 0);
      if (error || !data) return [];
      return data.map((r) => this.mapInvRow(r));
    }
    return this.cache.inventory.filter((i) => i.accountId === accountId && i.quantity > 0);
  }

  public async addToInventory(
    accountId: string,
    item: Omit<StoredInventoryItem, 'id' | 'accountId' | 'quantity'>,
    qtyDelta = 1
  ): Promise<StoredInventoryItem[]> {
    await this.init();
    if (this.supabase) {
      const { data: existing } = await this.supabase
        .from('user_inventory')
        .select('*')
        .eq('account_id', accountId)
        .eq('classname', item.classname)
        .maybeSingle();
      if (existing) {
        await this.supabase
          .from('user_inventory')
          .update({ quantity: Math.max(0, Number(existing.quantity) + qtyDelta) })
          .eq('id', existing.id);
      } else if (qtyDelta > 0) {
        await this.supabase.from('user_inventory').insert({
          id: randomUUID(),
          account_id: accountId,
          classname: item.classname,
          revision: item.revision,
          name: item.name,
          xdim: item.xdim,
          ydim: item.ydim,
          can_sit: item.canSit,
          can_lay: item.canLay,
          can_stand: item.canStand,
          height: item.height,
          quantity: qtyDelta,
        });
      }
      return this.getUserInventory(accountId);
    }

    const existing = this.cache.inventory.find(
      (i) => i.accountId === accountId && i.classname === item.classname
    );
    if (existing) {
      existing.quantity = Math.max(0, existing.quantity + qtyDelta);
    } else if (qtyDelta > 0) {
      this.cache.inventory.push({
        id: randomUUID(),
        accountId,
        ...item,
        quantity: qtyDelta,
      });
    }
    this.saveDisk();
    return this.getUserInventory(accountId);
  }

  public async consumeInventoryItem(accountId: string, classname: string): Promise<boolean> {
    await this.init();
    if (this.supabase) {
      const { data: existing } = await this.supabase
        .from('user_inventory')
        .select('*')
        .eq('account_id', accountId)
        .eq('classname', classname)
        .maybeSingle();
      if (!existing || Number(existing.quantity) <= 0) return false;
      await this.supabase
        .from('user_inventory')
        .update({ quantity: Number(existing.quantity) - 1 })
        .eq('id', existing.id);
      return true;
    }
    const existing = this.cache.inventory.find(
      (i) => i.accountId === accountId && i.classname === classname && i.quantity > 0
    );
    if (!existing) return false;
    existing.quantity -= 1;
    this.saveDisk();
    return true;
  }

  // --- Room Rights ---

  public async getRoomRights(roomId: string): Promise<StoredRoomRight[]> {
    await this.init();
    if (this.supabase) {
      const { data, error } = await this.supabase
        .from('room_rights')
        .select('*')
        .eq('room_id', roomId);
      if (error || !data) return [];
      return data.map((r) => ({
        roomId: String(r.room_id),
        accountId: String(r.account_id),
        username: String(r.username),
        grantedAt: Number(r.granted_at),
      }));
    }
    return this.cache.rights.filter((r) => r.roomId === roomId);
  }

  public async grantRoomRights(roomId: string, accountId: string, username: string): Promise<StoredRoomRight[]> {
    await this.init();
    const now = Date.now();
    if (this.supabase) {
      await this.supabase.from('room_rights').upsert(
        {
          room_id: roomId,
          account_id: accountId,
          username,
          granted_at: now,
        },
        { onConflict: 'room_id,account_id' }
      );
      return this.getRoomRights(roomId);
    }
    const existing = this.cache.rights.find(
      (r) => r.roomId === roomId && r.accountId === accountId
    );
    if (!existing) {
      this.cache.rights.push({ roomId, accountId, username, grantedAt: now });
      this.saveDisk();
    }
    return this.getRoomRights(roomId);
  }

  public async revokeRoomRights(roomId: string, accountId: string): Promise<StoredRoomRight[]> {
    await this.init();
    if (this.supabase) {
      await this.supabase
        .from('room_rights')
        .delete()
        .eq('room_id', roomId)
        .eq('account_id', accountId);
      return this.getRoomRights(roomId);
    }
    this.cache.rights = this.cache.rights.filter(
      (r) => !(r.roomId === roomId && r.accountId === accountId)
    );
    this.saveDisk();
    return this.getRoomRights(roomId);
  }

  // --- Friends & Respect ---

  public async getFriendshipsForUser(accountId: string): Promise<StoredFriendship[]> {
    await this.init();
    if (this.supabase) {
      const { data, error } = await this.supabase
        .from('friendships')
        .select('*')
        .or(`user_a.eq.${accountId},user_b.eq.${accountId}`);
      if (error || !data) return [];
      return data.map((r) => ({
        id: String(r.id),
        userA: String(r.user_a),
        userB: String(r.user_b),
        requestedBy: String(r.requested_by),
        status: r.status === 'accepted' ? 'accepted' : 'pending',
        createdAt: Number(r.created_at),
      }));
    }
    return this.cache.friendships.filter((f) => f.userA === accountId || f.userB === accountId);
  }

  public async requestFriend(fromId: string, toId: string): Promise<StoredFriendship | null> {
    await this.init();
    if (fromId === toId) return null;
    const [userA, userB] = fromId < toId ? [fromId, toId] : [toId, fromId];
    const list = await this.getFriendshipsForUser(fromId);
    const existing = list.find((f) => f.userA === userA && f.userB === userB);
    if (existing) return existing;

    const record: StoredFriendship = {
      id: randomUUID(),
      userA,
      userB,
      requestedBy: fromId,
      status: 'pending',
      createdAt: Date.now(),
    };
    if (this.supabase) {
      await this.supabase.from('friendships').insert({
        id: record.id,
        user_a: record.userA,
        user_b: record.userB,
        requested_by: record.requestedBy,
        status: record.status,
        created_at: record.createdAt,
      });
      return record;
    }
    this.cache.friendships.push(record);
    this.saveDisk();
    return record;
  }

  public async respondFriend(accountId: string, friendshipId: string, accept: boolean): Promise<void> {
    await this.init();
    if (this.supabase) {
      if (accept) {
        await this.supabase
          .from('friendships')
          .update({ status: 'accepted' })
          .eq('id', friendshipId);
      } else {
        await this.supabase.from('friendships').delete().eq('id', friendshipId);
      }
      return;
    }
    const idx = this.cache.friendships.findIndex(
      (f) => f.id === friendshipId && (f.userA === accountId || f.userB === accountId)
    );
    if (idx < 0) return;
    if (accept) {
      this.cache.friendships[idx].status = 'accepted';
    } else {
      this.cache.friendships.splice(idx, 1);
    }
    this.saveDisk();
  }

  public async giveRespect(fromId: string, toId: string): Promise<{ ok: boolean; respectsReceived: number }> {
    await this.init();
    if (fromId === toId) return { ok: false, respectsReceived: 0 };
    const dateStr = new Date().toISOString().slice(0, 10);
    const logId = `${fromId}:${toId}:${dateStr}`;

    if (this.supabase) {
      const { data: already } = await this.supabase
        .from('respect_logs')
        .select('id')
        .eq('id', logId)
        .maybeSingle();
      const target = await this.getAccountById(toId);
      if (!target) return { ok: false, respectsReceived: 0 };
      if (already) return { ok: false, respectsReceived: target.respectsReceived };

      await this.supabase.from('respect_logs').insert({
        id: logId,
        from_id: fromId,
        to_id: toId,
        date_str: dateStr,
        created_at: Date.now(),
      });
      const nextCount = target.respectsReceived + 1;
      await this.supabase
        .from('accounts')
        .update({ respects_received: nextCount })
        .eq('id', toId);
      return { ok: true, respectsReceived: nextCount };
    }

    const target = this.cache.accounts.find((a) => a.id === toId);
    if (!target) return { ok: false, respectsReceived: 0 };
    if (this.cache.respectLogs.includes(logId)) {
      return { ok: false, respectsReceived: target.respectsReceived };
    }
    this.cache.respectLogs.push(logId);
    target.respectsReceived += 1;
    this.saveDisk();
    return { ok: true, respectsReceived: target.respectsReceived };
  }
}
