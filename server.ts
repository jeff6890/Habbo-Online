import { createHmac, randomUUID, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import express, { type Request, type Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { getValidFigureSetKeys, isPngTopClipped, renderStandaloneClothingIcon, uncropHabboAvatarPng } from './server/avatarUncrop.ts';
import { findFurniByClassname, getClothingNameMap, getFurniSpriteBundle, queryFurniCatalog } from './server/furni.ts';
import {
  DEFAULT_AVATAR_COLORS,
  LoftStore,
  isHotelOwnerUsername,
  normalizeRoomCategory,
  type AvatarColors,
  type StoredAccount,
  type StoredBotState,
  type StoredCustomWalls,
  type StoredFurniItem,
  type StoredRoom,
  type StoredRoomRight,
  toPublicAccount,
  verifyPassword,
} from './server/store.ts';

interface PlayerState {
  id: string;
  accountId: string | null;
  nickname: string; // Case-preserved
  motto: string;
  respectsReceived: number;
  col: number;
  row: number;
  facing: number;
  action: string;
  avatarColors: AvatarColors;
  habboUsername: string;
  habboFigure: string;
  typing: boolean;
  hasRights: boolean;
  isOwner: boolean;
  isHotelOwner?: boolean;
  isBot?: boolean;
  botFreeWalk?: boolean;
}

interface ChatRecord {
  id: number;
  clientMsgId?: string;
  senderId: string;
  sender: string;
  text: string;
  mode: 'say' | 'shout' | 'whisper';
  whisperTo?: string;
  habboUsername: string;
  habboFigure: string;
  avatarColors: AvatarColors;
  createdAt: number;
  durationMs: number;
}

interface ActiveRoom {
  id: string;
  meta: StoredRoom;
  players: Map<string, PlayerState>;
  sockets: Map<string, WebSocket>;
  floorTiles: Set<string>;
  furni: Map<string, StoredFurniItem>;
  rights: Map<string, StoredRoomRight>; // keyed by accountId
  chatHistory: ChatRecord[];
  nextChatId: number;
}

interface HabboColorEntry {
  id: string;
  index: number;
  club: number;
  selectable: boolean;
  hex: string;
}

interface HabboSetEntry {
  id: string;
  name?: string;
  gender: 'M' | 'F' | 'U';
  club: number;
  colorable: boolean;
  colorCount: number;
  partSig?: string;
}

interface HabboSetTypeEntry {
  type: string;
  paletteId: string;
  mandatoryM: boolean;
  mandatoryF: boolean;
  sets: HabboSetEntry[];
}

interface HabboFigureDataResponse {
  palettes: Record<string, HabboColorEntry[]>;
  setTypes: HabboSetTypeEntry[];
}

const SESSION_SECRET = process.env.SESSION_SECRET || randomBytes(32).toString('hex');
const COOKIE_NAME = 'loft_session';
const MIN_EXPAND_COL = -10;
const MAX_EXPAND_COL = 22;
const MIN_EXPAND_ROW = -10;
const MAX_EXPAND_ROW = 24;
const DEFAULT_PROP_COORDS = new Set(['3,5', '1,1', '6,3']);

const store = new LoftStore();
const activeRooms = new Map<string, ActiveRoom>();
const onlineAccountRooms = new Map<string, { roomId: string; roomName: string; socketId: string }>();

function signToken(accountId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: accountId, exp: Date.now() + 30 * 24 * 60 * 60 * 1000 }),
    'utf-8'
  ).toString('base64url');
  const sig = createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string | undefined): string | null {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expectedSig = createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      uid?: string;
      exp?: number;
    };
    if (!parsed.uid || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed.uid;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function extractTokenFromReq(req: Request): string | undefined {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[COOKIE_NAME];
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    path: '/',
    maxAge: 30 * 24 * 60 * 60 * 1000,
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
    ...(isHttps ? { partitioned: true } : {}),
  });
}

function clearSessionCookie(req: Request, res: Response): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    path: '/',
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
    ...(isHttps ? { partitioned: true } : {}),
  });
}

async function getAuthAccount(req: Request): Promise<StoredAccount | null> {
  const token = extractTokenFromReq(req);
  const uid = verifyToken(token);
  if (!uid) return null;
  return store.getAccountById(uid);
}

function tileKey(col: number, row: number): string {
  return `${col},${row}`;
}

function isExpandable(col: number, row: number, floorTiles: Set<string>): boolean {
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

function emptyCustomWalls(): StoredCustomWalls {
  return { addLeft: [], removeLeft: [], addRight: [], removeRight: [] };
}

function sanitizeTileKeyArray(raw: unknown, maxLen = 1200): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const match = /^(-?\d+),(-?\d+)$/.exec(item.trim());
    if (!match) continue;
    const c = Number(match[1]);
    const r = Number(match[2]);
    if (c < MIN_EXPAND_COL || c > MAX_EXPAND_COL || r < MIN_EXPAND_ROW || r > MAX_EXPAND_ROW) continue;
    const norm = `${c},${r}`;
    if (seen.has(norm)) continue;
    seen.add(norm);
    out.push(norm);
    if (out.length >= maxLen) break;
  }
  return out;
}

function sanitizeCustomWalls(raw: unknown): StoredCustomWalls {
  if (!raw || typeof raw !== 'object') return emptyCustomWalls();
  const obj = raw as Record<string, unknown>;
  return {
    addLeft: sanitizeTileKeyArray(obj.addLeft),
    removeLeft: sanitizeTileKeyArray(obj.removeLeft),
    addRight: sanitizeTileKeyArray(obj.addRight),
    removeRight: sanitizeTileKeyArray(obj.removeRight),
  };
}

function sanitizeDoorTile(raw: unknown, floorTiles: Set<string>): { col: number; row: number } | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const col = Number(obj.col);
  const row = Number(obj.row);
  if (!Number.isInteger(col) || !Number.isInteger(row)) return null;
  if (col < MIN_EXPAND_COL || col > MAX_EXPAND_COL || row < MIN_EXPAND_ROW || row > MAX_EXPAND_ROW) return null;
  if (!floorTiles.has(tileKey(col, row))) return null;
  return { col, row };
}

function sanitizeHex(value: unknown, fallback: string): string {
  if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value.trim())) {
    return value.trim().toLowerCase();
  }
  return fallback;
}

function sanitizeColors(raw: unknown): AvatarColors {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<AvatarColors>;
  return {
    hair: sanitizeHex(obj.hair, DEFAULT_AVATAR_COLORS.hair),
    scarf: sanitizeHex(obj.scarf, DEFAULT_AVATAR_COLORS.scarf),
    shirt: sanitizeHex(obj.shirt, DEFAULT_AVATAR_COLORS.shirt),
    pants: sanitizeHex(obj.pants, DEFAULT_AVATAR_COLORS.pants),
    shoes: sanitizeHex(obj.shoes, DEFAULT_AVATAR_COLORS.shoes),
  };
}

function sanitizeFacing(val: unknown): number {
  const n = Number(val);
  if (Number.isInteger(n) && n >= 0 && n <= 7) return n;
  return 0;
}

/**
 * Maps Habbo furni dir (0=NE, 2=SE, 4=SW, 6=NW) to internal FacingDir (0=SE, 2=SW, 4=NW, 6=NE).
 */
function furniDirToFacing(dir: number): number {
  if (dir === 0 || dir === 2 || dir === 4 || dir === 6) {
    return (dir + 6) % 8;
  }
  return sanitizeFacing(dir);
}

function sanitizeFigure(val: unknown): string {
  if (typeof val !== 'string') return '';
  const clean = val.trim().slice(0, 260);
  if (!clean) return '';
  if (!/^[a-z]{2}-\d+(?:-\d+)*(?:\.[a-z]{2}-\d+(?:-\d+)*)*$/i.test(clean)) {
    return '';
  }
  return clean;
}

function sanitizeRoomId(val: unknown): string {
  if (typeof val !== 'string') return 'loft-main';
  const clean = val.trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48);
  return clean || 'loft-main';
}

function sanitizeAction(val: unknown): string {
  if (
    val === 'wav' ||
    val === 'sit' ||
    val === 'sit_wav' ||
    val === 'lay' ||
    val === 'jump' ||
    val === 'dance' ||
    val === 'dance2' ||
    val === 'dance3' ||
    val === 'dance4'
  ) {
    return val;
  }
  return '';
}

function getFurniFootprint(col: number, row: number, xdim: number, ydim: number, dir: number): string[] {
  const rotated = dir === 2 || dir === 6;
  const w = rotated ? ydim : xdim;
  const h = rotated ? xdim : ydim;
  const cells: string[] = [];
  for (let dx = 0; dx < w; dx++) {
    for (let dy = 0; dy < h; dy++) {
      cells.push(tileKey(col + dx, row + dy));
    }
  }
  return cells;
}

async function getOrLoadActiveRoom(roomId: string): Promise<ActiveRoom | null> {
  const existing = activeRooms.get(roomId);
  if (existing) return existing;

  const meta = await store.getRoomById(roomId);
  if (!meta) return null;

  const [furniList, rightsList] = await Promise.all([
    store.getRoomFurni(roomId),
    store.getRoomRights(roomId),
  ]);

  const room: ActiveRoom = {
    id: roomId,
    meta,
    players: new Map(),
    sockets: new Map(),
    floorTiles: new Set(meta.floorTiles),
    furni: new Map(furniList.map((f) => [f.id, f])),
    rights: new Map(rightsList.map((r) => [r.accountId, r])),
    chatHistory: [],
    nextChatId: 1,
  };
  if (roomId === 'loft-main') {
    room.players.set(FRANK_BOT_ID, createFrankBotPlayer());
  }
  activeRooms.set(roomId, room);
  return room;
}

const hotelOwnerIds = new Set<string>();

function isHotelOwnerAccount(acc: StoredAccount | null | undefined): boolean {
  if (!acc) return false;
  const isOwnerRank = acc.rank === 'owner' || isHotelOwnerUsername(acc.usernameLower);
  if (isOwnerRank) {
    hotelOwnerIds.add(acc.id);
  }
  return isOwnerRank;
}

function isHotelOwnerId(accountId: string | null | undefined): boolean {
  return Boolean(accountId && hotelOwnerIds.has(accountId));
}

function canEditRoom(room: ActiveRoom, accountId: string | null): boolean {
  if (room.meta.ownerId === 'system-loft') {
    return true; // Main public lounge allows building & testing freely
  }
  if (!accountId) return false;
  if (room.meta.ownerId === accountId) return true;
  if (isHotelOwnerId(accountId) && room.id === 'loft-main') return true;
  return room.rights.has(accountId);
}

function isRoomOwner(room: ActiveRoom, accountId: string | null): boolean {
  if (!accountId) return false;
  if (room.meta.ownerId === accountId) return true;
  if (room.id === 'loft-main' && isHotelOwnerId(accountId)) return true;
  return false;
}

function sendJson(ws: WebSocket, data: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

function broadcast(room: ActiveRoom, data: unknown, excludeId?: string): void {
  const raw = JSON.stringify(data);
  for (const [pid, sock] of room.sockets.entries()) {
    if (excludeId && pid === excludeId) continue;
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(raw);
    }
  }
}

const FRANK_BOT_ID = 'bot-frank';
const botRespectLogs = new Set<string>();
const FRANK_BOT_FIGURE = 'hr-165-45.hd-180-1.ch-255-66.lg-275-66.sh-305-62.ha-1002-66.fa-1201-62';
const FRANK_INFO_MESSAGES = [
  'Welcome to Hubbo Hotel! Click anywhere on the floor to walk around.',
  'Tip: Click a chair, sofa, or throne to take a seat and relax!',
  'Tip: Open the Looks button in the sidebar to customize your outfit and hair.',
  'Tip: Open the Shop button to place real Habbo furni right inside your rooms.',
  'Tip: Click the Rooms button to create and design your very own room!',
  'Tip: Click any player to view their profile, add them as a friend, or give respect.',
  'Tip: Try the wave and dance emotes, or use Shout and Whisper from the chat bar.',
];

let frankBotState: StoredBotState = {
  id: FRANK_BOT_ID,
  freeWalk: false,
  habboFigure: FRANK_BOT_FIGURE,
  habboUsername: '',
  col: 1,
  row: 2,
  facing: 0,
};

function createFrankBotPlayer(): PlayerState {
  const saved = store.getBotState(FRANK_BOT_ID);
  if (saved) {
    frankBotState = { ...frankBotState, ...saved };
  }
  return {
    id: FRANK_BOT_ID,
    accountId: null,
    nickname: 'Frank',
    motto: 'Hotel Manager · Welcome to Hubbo Hotel!',
    respectsReceived: 0,
    col: frankBotState.col,
    row: frankBotState.row,
    facing: sanitizeFacing(frankBotState.facing),
    action: '',
    avatarColors: { ...DEFAULT_AVATAR_COLORS },
    habboUsername: frankBotState.habboUsername,
    habboFigure: frankBotState.habboFigure || FRANK_BOT_FIGURE,
    typing: false,
    hasRights: true,
    isOwner: true,
    isBot: true,
    botFreeWalk: Boolean(frankBotState.freeWalk),
  };
}

function emitFrankMessage(room: ActiveRoom, text: string): void {
  const bot = room.players.get(FRANK_BOT_ID);
  if (!bot || room.sockets.size === 0) return;
  const record: ChatRecord = {
    id: room.nextChatId++,
    senderId: FRANK_BOT_ID,
    sender: bot.nickname,
    text,
    mode: 'say',
    habboUsername: bot.habboUsername,
    habboFigure: bot.habboFigure,
    avatarColors: bot.avatarColors,
    createdAt: Date.now(),
    durationMs: 0,
  };
  room.chatHistory.push(record);
  if (room.chatHistory.length > 100) {
    room.chatHistory.shift();
  }
  broadcast(room, { type: 'chat:message', message: record });
}

function getTotalOnlineCount(): number {
  let total = 0;
  for (const room of activeRooms.values()) {
    total += room.sockets.size;
  }
  return total;
}

function broadcastGlobalOnlineCount(wss: WebSocketServer): void {
  const raw = JSON.stringify({ type: 'stats:online', totalOnline: getTotalOnlineCount() });
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(raw);
    }
  }
}

// --- Habbo Figuredata XML -> JSON Cache ---
let cachedFigureData: HabboFigureDataResponse | null = null;
let cachedFigureDataAt = 0;
let figureDataInFlight: Promise<HabboFigureDataResponse> | null = null;
const FIGUREDATA_TTL_MS = 6 * 60 * 60 * 1000;

function readAttr(attrs: string, name: string): string {
  const match = attrs.match(new RegExp(`\\b${name}="([^"]*)"`, 'i'));
  return match ? match[1] : '';
}

function parseFigureDataXml(xml: string, clothingNames?: Map<string, string>): HabboFigureDataResponse {
  const palettes: Record<string, HabboColorEntry[]> = {};
  const paletteRe = /<palette\s+id="([^"]+)">([\s\S]*?)<\/palette>/gi;
  let pm: RegExpExecArray | null;
  while ((pm = paletteRe.exec(xml)) !== null) {
    const pid = pm[1];
    const body = pm[2];
    const colors: HabboColorEntry[] = [];
    const colorRe = /<color\s+([^>]+)>([^<]+)<\/color>/gi;
    let cm: RegExpExecArray | null;
    while ((cm = colorRe.exec(body)) !== null) {
      const attrs = cm[1];
      const hex = cm[2].trim();
      const selectable = readAttr(attrs, 'selectable') !== '0';
      if (!selectable) continue;
      colors.push({
        id: readAttr(attrs, 'id'),
        index: Number(readAttr(attrs, 'index') || '0'),
        club: Number(readAttr(attrs, 'club') || '0'),
        selectable,
        hex: hex.startsWith('#') ? hex : `#${hex}`,
      });
    }
    colors.sort((a, b) => a.index - b.index);
    palettes[pid] = colors;
  }

  const setTypes: HabboSetTypeEntry[] = [];
  const setTypeRe = /<settype\s+([^>]+)>([\s\S]*?)<\/settype>/gi;
  let stm: RegExpExecArray | null;
  while ((stm = setTypeRe.exec(xml)) !== null) {
    const stAttrs = stm[1];
    const stBody = stm[2];
    const type = readAttr(stAttrs, 'type');
    const paletteId = readAttr(stAttrs, 'paletteid');
    const mandM = readAttr(stAttrs, 'mand_m_1') === '1' || readAttr(stAttrs, 'mand_m_0') === '1';
    const mandF = readAttr(stAttrs, 'mand_f_1') === '1' || readAttr(stAttrs, 'mand_f_0') === '1';

    const sets: HabboSetEntry[] = [];
    const setRe = /<set\s+([^>]+)>([\s\S]*?)<\/set>/gi;
    let sm: RegExpExecArray | null;
    while ((sm = setRe.exec(stBody)) !== null) {
      const sAttrs = sm[1];
      const sBody = sm[2];
      if (readAttr(sAttrs, 'selectable') === '0') continue;

      const id = readAttr(sAttrs, 'id');
      const name = clothingNames?.get(id);
      const rawGender = readAttr(sAttrs, 'gender').toUpperCase();
      const gender: 'M' | 'F' | 'U' = rawGender === 'M' || rawGender === 'F' ? rawGender : 'U';
      const club = Number(readAttr(sAttrs, 'club') || '0');
      const colorable = readAttr(sAttrs, 'colorable') !== '0';

      let maxColorIndex = 0;
      const sigParts: string[] = [];
      const partRe = /<part\s+([^>]+)\/?>/gi;
      let partM: RegExpExecArray | null;
      while ((partM = partRe.exec(sBody)) !== null) {
        const pAttrs = partM[1];
        const pId = readAttr(pAttrs, 'id');
        const pType = readAttr(pAttrs, 'type').toLowerCase();
        const cIdx = Number(readAttr(pAttrs, 'colorindex') || '0');
        if (pId && pType) {
          sigParts.push(`${pType}:${pId}:${cIdx}`);
        }
        if (colorable && readAttr(pAttrs, 'colorable') !== '0') {
          const ci = Number(readAttr(pAttrs, 'colorindex') || '1');
          if (ci > maxColorIndex) maxColorIndex = ci;
        }
      }
      sigParts.sort();
      const partSig = sigParts.length > 0 ? sigParts.join('|') : undefined;

      sets.push({
        id,
        ...(name ? { name } : {}),
        gender,
        club,
        colorable,
        colorCount: colorable ? Math.max(1, Math.min(2, maxColorIndex || 1)) : 0,
        ...(partSig ? { partSig } : {}),
      });
    }

    sets.sort((a, b) => Number(b.id) - Number(a.id));

    setTypes.push({
      type,
      paletteId,
      mandatoryM: mandM,
      mandatoryF: mandF,
      sets,
    });
  }

  return { palettes, setTypes };
}

async function getFigureData(): Promise<HabboFigureDataResponse> {
  const now = Date.now();
  if (cachedFigureData && now - cachedFigureDataAt < FIGUREDATA_TTL_MS) {
    return cachedFigureData;
  }
  if (figureDataInFlight) {
    return figureDataInFlight;
  }

  figureDataInFlight = (async () => {
    const [res, clothingNames, validSetKeys] = await Promise.all([
      fetch('https://www.habbo.com/gamedata/figuredata/1', {
        headers: { Accept: 'application/xml,text/xml' },
      }),
      getClothingNameMap().catch(() => new Map<string, string>()),
      getValidFigureSetKeys().catch(() => null),
    ]);
    if (!res.ok) {
      throw new Error(`Habbo figuredata HTTP ${res.status}`);
    }
    const xml = await res.text();
    const parsed = parseFigureDataXml(xml, clothingNames);
    // Deduplicate exact ID duplicates and remove broken sets with no mapped SWF asset
    for (const st of parsed.setTypes) {
      const seenIds = new Set<string>();
      const cleanSets: HabboSetEntry[] = [];
      for (const s of st.sets) {
        if (!s.id || seenIds.has(s.id)) continue;
        if (validSetKeys && !validSetKeys.has(`${st.type.toLowerCase()}:${s.id}`)) continue;
        seenIds.add(s.id);
        cleanSets.push(s);
      }
      st.sets = cleanSets;
    }
    cachedFigureData = parsed;
    cachedFigureDataAt = Date.now();
    return parsed;
  })().finally(() => {
    figureDataInFlight = null;
  });

  return figureDataInFlight;
}

function updateLiveAccountInRooms(account: StoredAccount, excludeSelf = false): void {
  for (const room of activeRooms.values()) {
    for (const player of room.players.values()) {
      if (player.accountId === account.id) {
        player.nickname = account.username;
        player.motto = account.motto;
        player.respectsReceived = account.respectsReceived;
        player.habboUsername = account.habboUsername;
        player.habboFigure = account.habboFigure;
        player.avatarColors = account.avatarColors;
        broadcast(room, { type: 'player:updated', player }, excludeSelf ? player.id : undefined);
      }
    }
  }
}

async function main(): Promise<void> {
  await store.init();
  const playboyAcc = await store.getAccountByUsername('playboy');
  if (playboyAcc) isHotelOwnerAccount(playboyAcc);
  // Preload public lobby in memory
  await getOrLoadActiveRoom('loft-main');

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '256kb' }));

  // --- Account Auth Routes ---

  app.post('/api/auth/register', async (req, res) => {
    try {
      const rawUser = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
      const rawPass = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!/^[A-Za-z0-9_.-]{2,20}$/.test(rawUser)) {
        res.status(400).json({ error: 'Username must be 2–20 characters (letters, numbers, _ . -)' });
        return;
      }
      if (rawPass.length < 4 || rawPass.length > 72) {
        res.status(400).json({ error: 'Password must be 4–72 characters' });
        return;
      }

      const initialLook = {
        habboUsername:
          typeof req.body?.habboUsername === 'string'
            ? req.body.habboUsername.trim().slice(0, 32)
            : '',
        habboFigure: sanitizeFigure(req.body?.habboFigure),
        avatarColors: sanitizeColors(req.body?.avatarColors),
      };

      const { account, starterRoom } = await store.createAccount(rawUser, rawPass, initialLook);
      isHotelOwnerAccount(account);
      const token = signToken(account.id);
      setSessionCookie(req, res, token);
      res.json({
        user: toPublicAccount(account),
        token,
        starterRoomId: starterRoom.id,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Registration failed';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    const rawUser = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const rawPass = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!rawUser || !rawPass) {
      res.status(400).json({ error: 'Username and password are required' });
      return;
    }

    const account = await store.getAccountByUsername(rawUser);
    if (!account || !account.passwordHash || !verifyPassword(rawPass, account.passwordHash)) {
      res.status(401).json({ error: 'Invalid username or password' });
      return;
    }

    isHotelOwnerAccount(account);
    const token = signToken(account.id);
    setSessionCookie(req, res, token);
    res.json({
      user: toPublicAccount(account),
      token,
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', async (req, res) => {
    const account = await getAuthAccount(req);
    if (!account) {
      res.json({ user: null, token: null });
      return;
    }
    isHotelOwnerAccount(account);
    const token = signToken(account.id);
    res.json({ user: toPublicAccount(account), token });
  });

  app.patch('/api/auth/profile', async (req, res) => {
    const account = await getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Sign in required' });
      return;
    }
    const patch: Parameters<typeof store.updateAccountProfile>[1] = {};
    if (typeof req.body?.motto === 'string') {
      patch.motto = req.body.motto.trim().slice(0, 60);
    }
    if (typeof req.body?.habboUsername === 'string') {
      patch.habboUsername = req.body.habboUsername.trim().slice(0, 32);
    }
    if (typeof req.body?.habboFigure === 'string') {
      patch.habboFigure = sanitizeFigure(req.body.habboFigure);
    }
    if (req.body?.avatarColors !== undefined) {
      patch.avatarColors = sanitizeColors(req.body.avatarColors);
    }

    const updated = await store.updateAccountProfile(account.id, patch);
    if (!updated) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }
    updateLiveAccountInRooms(updated, true);
    res.json({ user: toPublicAccount(updated) });
  });

  // --- Habbo Figuredata & User Lookup ---

  app.get('/api/habbo/figuredata', async (_req, res) => {
    try {
      const data = await getFigureData();
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.json(data);
    } catch (err) {
      console.error('Failed to load Habbo figuredata:', err);
      res.status(502).json({ error: 'Unable to load Habbo figuredata' });
    }
  });

  app.get('/api/habbo/user', async (req, res) => {
    const name = typeof req.query.name === 'string' ? req.query.name.trim().slice(0, 32) : '';
    if (!name) {
      res.status(400).json({ error: 'Missing username' });
      return;
    }
    try {
      const apiRes = await fetch(
        `https://www.habbo.com/api/public/users?name=${encodeURIComponent(name)}`,
        { headers: { Accept: 'application/json' } }
      );
      if (!apiRes.ok) {
        res.status(apiRes.status).json({ error: 'Habbo user not found' });
        return;
      }
      const userJson = (await apiRes.json()) as {
        name?: string;
        figureString?: string;
        motto?: string;
      };
      res.json({
        name: userJson.name ?? name,
        figureString: userJson.figureString ?? '',
        motto: userJson.motto ?? '',
      });
    } catch (err) {
      console.error('Habbo user lookup failed:', err);
      res.status(502).json({ error: 'Habbo user lookup failed' });
    }
  });

  // --- Habbo Furni Catalog & Isometric SWF Sprite Extractor ---

  app.get('/api/habbo/furnidata', async (req, res) => {
    try {
      const result = await queryFurniCatalog({
        search: typeof req.query.search === 'string' ? req.query.search : '',
        category: typeof req.query.category === 'string' ? req.query.category : 'all',
        sort: typeof req.query.sort === 'string' ? req.query.sort : 'newest',
        offset: Number(req.query.offset || 0),
        limit: Number(req.query.limit || 48),
      });
      res.setHeader('Cache-Control', 'public, max-age=600');
      res.json(result);
    } catch (err) {
      console.error('Furnidata load failed:', err);
      res.status(502).json({ error: 'Unable to load Habbo furni catalog' });
    }
  });

  app.get('/api/habbo/furni-info', async (req, res) => {
    const classname =
      typeof req.query.classname === 'string' ? req.query.classname.trim().slice(0, 120) : '';
    const revision = Number(req.query.revision || 0);
    if (!classname || !/^[A-Za-z0-9_*-]+$/.test(classname)) {
      res.status(400).json({ error: 'Invalid classname' });
      return;
    }
    try {
      const [item, bundle] = await Promise.all([
        findFurniByClassname(classname),
        getFurniSpriteBundle(classname, revision),
      ]);
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.json({
        classname: bundle.classname,
        revision: bundle.revision,
        directions: bundle.directions,
        stateCount: bundle.stateCount,
        frames: bundle.frames,
        animations: bundle.animations,
        transitions: bundle.transitions,
        item,
      });
    } catch (err) {
      console.error('Furni info failed:', err);
      res.status(502).json({ error: 'Unable to load furni info' });
    }
  });

  app.get('/api/habbo/furni-sprite', async (req, res) => {
    const classname =
      typeof req.query.classname === 'string' ? req.query.classname.trim().slice(0, 120) : '';
    const revision = Number(req.query.revision || 0);
    const dir = Number(req.query.dir || 0);
    const state = Number(req.query.state || 0);
    const frame = Math.max(0, Math.floor(Number(req.query.frame || 0)));
    const layer = typeof req.query.layer === 'string' ? req.query.layer.trim().toLowerCase() : '';
    if (!classname || !/^[A-Za-z0-9_*-]+$/.test(classname)) {
      res.status(400).send('Invalid classname');
      return;
    }
    try {
      const bundle = await getFurniSpriteBundle(classname, revision);
      const exactKey = frame > 0 ? `${dir}_${state}_${frame}` : `${dir}_${state}`;
      const stateBaseKey = `${dir}_${state}`;
      const fallbackDirKey = `${dir}_0`;
      const firstDir = bundle.directions[0] ?? 0;
      const pick = (map: Map<string, Buffer>) =>
        map.get(exactKey) ??
        map.get(stateBaseKey) ??
        map.get(fallbackDirKey) ??
        map.get(`${firstDir}_${state}`) ??
        map.get(`${firstDir}_0`);

      let buf: Buffer | undefined;
      if (layer.startsWith('band_')) {
        const bandNum = Number(layer.slice(5));
        if (Number.isFinite(bandNum)) {
          const bMap =
            bundle.bandPngBuffers.get(exactKey) ??
            bundle.bandPngBuffers.get(stateBaseKey) ??
            bundle.bandPngBuffers.get(fallbackDirKey);
          buf = bMap?.get(bandNum);
        }
      } else if (layer === 'glow') {
        buf =
          bundle.glowPngBuffers.get(exactKey) ??
          bundle.glowPngBuffers.get(stateBaseKey) ??
          bundle.glowPngBuffers.get(fallbackDirKey);
      } else if (layer === 'base') {
        buf =
          bundle.basePngBuffers.get(exactKey) ??
          bundle.basePngBuffers.get(stateBaseKey) ??
          bundle.basePngBuffers.get(fallbackDirKey) ??
          pick(bundle.pngBuffers) ??
          bundle.pngBuffers.values().next().value;
      } else if (layer === 'front') {
        buf =
          bundle.frontPngBuffers.get(exactKey) ??
          bundle.frontPngBuffers.get(stateBaseKey) ??
          bundle.frontPngBuffers.get(fallbackDirKey);
      } else if (layer === 'back') {
        buf =
          bundle.backPngBuffers.get(exactKey) ??
          bundle.backPngBuffers.get(stateBaseKey) ??
          bundle.backPngBuffers.get(fallbackDirKey) ??
          pick(bundle.pngBuffers) ??
          bundle.pngBuffers.values().next().value;
      } else {
        buf = pick(bundle.pngBuffers) ?? bundle.pngBuffers.values().next().value;
      }
      if (!buf) {
        res.status(404).send('Sprite not available');
        return;
      }
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buf);
    } catch {
      res.status(404).send('Sprite not available');
    }
  });

  const avatarImageCache = new Map<string, Buffer>();
  const avatarImageInFlight = new Map<
    string,
    Promise<{ buf: Buffer; stillClipped: boolean } | null>
  >();
  const MAX_AVATAR_IMAGE_CACHE = 2000;

  app.get('/api/habbo/avatarimage', async (req, res) => {
    const figure = typeof req.query.figure === 'string' ? req.query.figure.trim().slice(0, 260) : '';
    const user = typeof req.query.user === 'string' ? req.query.user.trim().slice(0, 32) : '';
    if (!figure && !user) {
      res.status(400).send('Missing user or figure');
      return;
    }
    if (figure && !/^[a-z]{2}-\d+(?:-\d+)*(?:\.[a-z]{2}-\d+(?:-\d+)*)*$/i.test(figure)) {
      res.status(400).send('Invalid figure');
      return;
    }

    const dir = Math.min(8, Math.max(1, Number(req.query.direction) || 2));
    const headDir = Math.min(8, Math.max(1, Number(req.query.head_direction) || dir));
    const rawAction = typeof req.query.action === 'string' ? req.query.action.trim() : '';
    const allowedActions = new Set(['', 'std', 'wlk', 'wav', 'wlk,wav', 'sit', 'sit,wav', 'lay']);
    const action = allowedActions.has(rawAction) ? rawAction : '';
    const frame = Math.min(7, Math.max(0, Number(req.query.frame) || 0));
    const rawGesture = typeof req.query.gesture === 'string' ? req.query.gesture.trim() : 'nrm';
    const allowedGestures = new Set(['nrm', 'sml', 'eyb', 'sad', 'agr', 'srp', 'spk']);
    const gesture = allowedGestures.has(rawGesture) ? rawGesture : 'nrm';
    const size = req.query.size === 'l' || req.query.size === 's' ? req.query.size : 'm';
    const headonly = req.query.headonly === '1' ? '1' : '';

    const params = new URLSearchParams();
    if (figure) params.set('figure', figure);
    else params.set('user', user);
    params.set('direction', String(dir));
    params.set('head_direction', String(headDir));
    params.set('action', action);
    if (action === 'wlk' || action === 'wav' || action === 'wlk,wav' || action === 'sit,wav') {
      params.set('frame', String(frame));
    }
    params.set('gesture', gesture);
    params.set('size', size);
    if (headonly) params.set('headonly', '1');

    const cacheKey = params.toString();
    const cached = avatarImageCache.get(cacheKey);
    if (cached) {
      avatarImageCache.delete(cacheKey);
      avatarImageCache.set(cacheKey, cached);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(cached);
      return;
    }

    let pending = avatarImageInFlight.get(cacheKey);
    if (!pending) {
      pending = (async () => {
        try {
          const upstream = await fetch(
            `https://www.habbo.com/habbo-imaging/avatarimage?${cacheKey}`
          );
          if (!upstream.ok) return null;
          const rawBuf = Buffer.from(await upstream.arrayBuffer());
          if (rawBuf.byteLength === 0) return null;
          const buf = await uncropHabboAvatarPng(rawBuf, {
            figure,
            user,
            dir,
            headDir,
            action,
            frame,
            size,
            headonly,
          });
          const stillClipped = buf === rawBuf && isPngTopClipped(buf);
          if (!stillClipped) {
            if (avatarImageCache.size >= MAX_AVATAR_IMAGE_CACHE) {
              const oldestKey = avatarImageCache.keys().next().value;
              if (oldestKey) avatarImageCache.delete(oldestKey);
            }
            avatarImageCache.set(cacheKey, buf);
          }
          return { buf, stillClipped };
        } catch {
          return null;
        } finally {
          avatarImageInFlight.delete(cacheKey);
        }
      })();
      avatarImageInFlight.set(cacheKey, pending);
    }

    const result = await pending;
    if (!result) {
      res.status(404).send('Avatar image not available');
      return;
    }
    res.setHeader('Content-Type', 'image/png');
    res.setHeader(
      'Cache-Control',
      result.stillClipped ? 'no-store' : 'public, max-age=86400'
    );
    res.send(result.buf);
  });

  const clothingIconHttpCache = new Map<string, Buffer>();
  const clothingIconHttpInFlight = new Map<string, Promise<Buffer | null>>();
  const MAX_CLOTHING_ICON_HTTP_CACHE = 1500;

  app.get('/api/habbo/clothing-icon', async (req, res) => {
    const type = typeof req.query.type === 'string' ? req.query.type.trim().toLowerCase() : '';
    const id = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    const rawColors = typeof req.query.colors === 'string' ? req.query.colors.trim() : '';

    if (!/^[a-z]{2}$/.test(type) || !/^\d+$/.test(id)) {
      res.status(400).send('Invalid clothing icon params');
      return;
    }
    const colors = /^\d+(?:-\d+)*$/.test(rawColors) ? rawColors.split('-').slice(0, 2) : [];
    const cacheKey = `swf:${type}:${id}:${colors.join('-')}`;

    const cached = clothingIconHttpCache.get(cacheKey);
    if (cached) {
      clothingIconHttpCache.delete(cacheKey);
      clothingIconHttpCache.set(cacheKey, cached);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(cached);
      return;
    }

    let pending = clothingIconHttpInFlight.get(cacheKey);
    if (!pending) {
      pending = (async () => {
        try {
          // Always render standalone official Habbo SWF clothing sprite (no mannequin, no hanger furni icon, no bald avatar)
          const swfPng = await renderStandaloneClothingIcon(type, id, colors);
          if (swfPng && swfPng.byteLength > 0) {
            if (clothingIconHttpCache.size >= MAX_CLOTHING_ICON_HTTP_CACHE) {
              const oldestKey = clothingIconHttpCache.keys().next().value;
              if (oldestKey) clothingIconHttpCache.delete(oldestKey);
            }
            clothingIconHttpCache.set(cacheKey, swfPng);
            return swfPng;
          }
          return null;
        } catch {
          return null;
        } finally {
          clothingIconHttpInFlight.delete(cacheKey);
        }
      })();
      clothingIconHttpInFlight.set(cacheKey, pending);
    }

    const buf = await pending;
    if (!buf) {
      res.status(404).send('Clothing icon not available');
      return;
    }
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buf);
  });

  // --- Inventory ---

  app.get('/api/inventory', async (req, res) => {
    const account = await getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Sign in required' });
      return;
    }
    const items = await store.getUserInventory(account.id);
    res.json({ items });
  });

  app.post('/api/inventory/acquire', async (req, res) => {
    const account = await getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Sign in required' });
      return;
    }
    const classname =
      typeof req.body?.classname === 'string' ? req.body.classname.trim().slice(0, 120) : '';
    const catalogItem = await findFurniByClassname(classname);
    if (!catalogItem) {
      res.status(404).json({ error: 'Furni item not found in catalog' });
      return;
    }
    const qty = Math.min(20, Math.max(1, Number(req.body?.quantity || 1)));
    const items = await store.addToInventory(
      account.id,
      {
        classname: catalogItem.classname,
        revision: catalogItem.revision,
        name: catalogItem.name,
        xdim: catalogItem.xdim,
        ydim: catalogItem.ydim,
        canSit: catalogItem.canSit,
        canLay: catalogItem.canLay,
        canStand: catalogItem.canStand,
        height: catalogItem.height,
      },
      qty
    );
    res.json({ items, acquired: catalogItem });
  });

  // --- Navigator & Room Settings ---

  app.get('/api/rooms', async (req, res) => {
    const filter = typeof req.query.filter === 'string' ? req.query.filter : 'all';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const account = await getAuthAccount(req);
    const all = await store.listAllRooms();

    const mapped = await Promise.all(
      all.map(async (r) => {
        const live = activeRooms.get(r.id);
        const onlineCount = live ? live.sockets.size : 0;
        const furniCount = live ? live.furni.size : (await store.getRoomFurni(r.id)).length;
        return {
          id: r.id,
          ownerId: r.ownerId,
          ownerUsername: r.ownerUsername,
          name: r.name,
          description: r.description,
          category: r.category,
          accessMode: r.accessMode,
          maxUsers: r.maxUsers,
          onlineCount,
          wallColor: r.wallColor,
          floorColor: r.floorColor,
          furniCount,
        };
      })
    );

    let filtered = mapped.filter((r) => {
      if (filter === 'mine') {
        if (!account || r.ownerId !== account.id) return false;
      } else if (filter === 'active') {
        if (r.onlineCount === 0 && r.id !== 'loft-main') return false;
      }
      if (q) {
        return (
          r.name.toLowerCase().includes(q) ||
          r.ownerUsername.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q)
        );
      }
      return true;
    });

    filtered = filtered.sort((a, b) => {
      if (b.onlineCount !== a.onlineCount) return b.onlineCount - a.onlineCount;
      if (a.id === 'loft-main') return -1;
      if (b.id === 'loft-main') return 1;
      return b.furniCount - a.furniCount;
    });

    res.json({ rooms: filtered });
  });

  app.post('/api/rooms', async (req, res) => {
    const account = await getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Sign in required to create a room' });
      return;
    }
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 36) : '';
    if (!name) {
      res.status(400).json({ error: 'Room name is required' });
      return;
    }
    const room = await store.createUserRoom(account, {
      name,
      description: typeof req.body?.description === 'string' ? req.body.description : '',
      category: normalizeRoomCategory(req.body?.category),
      cols: Number(req.body?.cols || 8),
      rows: Number(req.body?.rows || 12),
      accessMode: req.body?.accessMode === 'locked' ? 'locked' : 'open',
      maxUsers: Number(req.body?.maxUsers || 25),
    });
    res.json({ room });
  });

  app.patch('/api/rooms/:id', async (req, res) => {
    const account = await getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Sign in required' });
      return;
    }
    const roomId = sanitizeRoomId(req.params.id);
    const room = await getOrLoadActiveRoom(roomId);
    if (!room) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }
    isHotelOwnerAccount(account);
    if (!isRoomOwner(room, account.id)) {
      res.status(403).json({ error: 'Only the room owner can edit room settings' });
      return;
    }

    const patch: Parameters<typeof store.updateRoom>[1] = {};
    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      patch.name = req.body.name.trim().slice(0, 36);
    }
    if (typeof req.body?.description === 'string') {
      patch.description = req.body.description.trim().slice(0, 120);
    }
    if (req.body?.category !== undefined) {
      patch.category = normalizeRoomCategory(req.body.category);
    }
    if (typeof req.body?.wallColor === 'string') {
      patch.wallColor = sanitizeHex(req.body.wallColor, room.meta.wallColor);
    }
    if (typeof req.body?.floorColor === 'string') {
      patch.floorColor = sanitizeHex(req.body.floorColor, room.meta.floorColor);
    }
    if (req.body?.accessMode === 'open' || req.body?.accessMode === 'locked') {
      patch.accessMode = req.body.accessMode;
    }
    if (req.body?.maxUsers !== undefined) {
      patch.maxUsers = Math.min(50, Math.max(5, Number(req.body.maxUsers) || 25));
    }

    const updated = await store.updateRoom(roomId, patch);
    if (!updated) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }
    room.meta = updated;
    broadcast(room, {
      type: 'room:settings',
      name: updated.name,
      description: updated.description,
      category: updated.category,
      wallColor: updated.wallColor,
      floorColor: updated.floorColor,
      accessMode: updated.accessMode,
      maxUsers: updated.maxUsers,
    });
    res.json({ room: updated });
  });

  app.post('/api/rooms/:id/rights', async (req, res) => {
    const account = await getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Sign in required' });
      return;
    }
    const roomId = sanitizeRoomId(req.params.id);
    const room = await getOrLoadActiveRoom(roomId);
    if (!room) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }
    isHotelOwnerAccount(account);
    if (!isRoomOwner(room, account.id)) {
      res.status(403).json({ error: 'Only the room owner can manage rights' });
      return;
    }

    const target =
      typeof req.body?.accountId === 'string' && req.body.accountId
        ? await store.getAccountById(req.body.accountId)
        : typeof req.body?.username === 'string'
        ? await store.getAccountByUsername(req.body.username)
        : null;

    if (!target) {
      res.status(404).json({ error: 'User account not found' });
      return;
    }
    if (target.id === account.id) {
      res.status(400).json({ error: 'You already own this room' });
      return;
    }

    const rightsList = await store.grantRoomRights(roomId, target.id, target.username);
    room.rights = new Map(rightsList.map((r) => [r.accountId, r]));
    broadcast(room, { type: 'room:rights', rightsList });
    for (const p of room.players.values()) {
      if (p.accountId === target.id) {
        p.hasRights = true;
        broadcast(room, { type: 'player:updated', player: p });
      }
    }
    res.json({ rightsList });
  });

  app.delete('/api/rooms/:id/rights/:accountId', async (req, res) => {
    const account = await getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Sign in required' });
      return;
    }
    const roomId = sanitizeRoomId(req.params.id);
    const room = await getOrLoadActiveRoom(roomId);
    if (!room) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }
    isHotelOwnerAccount(account);
    if (!isRoomOwner(room, account.id)) {
      res.status(403).json({ error: 'Only the room owner can manage rights' });
      return;
    }

    const targetAccountId = String(req.params.accountId);
    const rightsList = await store.revokeRoomRights(roomId, targetAccountId);
    room.rights = new Map(rightsList.map((r) => [r.accountId, r]));
    broadcast(room, { type: 'room:rights', rightsList });
    for (const p of room.players.values()) {
      if (p.accountId === targetAccountId) {
        p.hasRights = false;
        broadcast(room, { type: 'player:updated', player: p });
      }
    }
    res.json({ rightsList });
  });

  // --- Friends & Respect ---

  app.get('/api/friends', async (req, res) => {
    const account = await getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Sign in required' });
      return;
    }
    const friendships = await store.getFriendshipsForUser(account.id);
    const entries = await Promise.all(
      friendships.map(async (f) => {
        const otherId = f.userA === account.id ? f.userB : f.userA;
        const other = await store.getAccountById(otherId);
        if (!other) return null;
        const loc = onlineAccountRooms.get(other.id) ?? null;
        return {
          friendshipId: f.id,
          accountId: other.id,
          username: other.username,
          motto: other.motto,
          habboFigure: other.habboFigure,
          habboUsername: other.habboUsername,
          status: f.status,
          direction:
            f.status === 'accepted'
              ? 'accepted'
              : f.requestedBy === account.id
              ? 'outgoing'
              : 'incoming',
          online: loc !== null,
          currentRoomId: loc?.roomId ?? null,
          currentRoomName: loc?.roomName ?? null,
        };
      })
    );
    res.json({ friends: entries.filter(Boolean) });
  });

  app.post('/api/friends/request', async (req, res) => {
    const account = await getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Sign in required' });
      return;
    }
    const target =
      typeof req.body?.accountId === 'string' && req.body.accountId
        ? await store.getAccountById(req.body.accountId)
        : typeof req.body?.username === 'string'
        ? await store.getAccountByUsername(req.body.username)
        : null;
    if (!target) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }
    if (target.id === account.id) {
      res.status(400).json({ error: 'Cannot friend yourself' });
      return;
    }
    const record = await store.requestFriend(account.id, target.id);
    res.json({ friendship: record });
  });

  app.post('/api/friends/respond', async (req, res) => {
    const account = await getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Sign in required' });
      return;
    }
    const friendshipId = typeof req.body?.friendshipId === 'string' ? req.body.friendshipId : '';
    const accept = Boolean(req.body?.accept);
    if (!friendshipId) {
      res.status(400).json({ error: 'Missing friendshipId' });
      return;
    }
    await store.respondFriend(account.id, friendshipId, accept);
    res.json({ ok: true });
  });

  app.post('/api/respect', async (req, res) => {
    const account = await getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Sign in required to give respect' });
      return;
    }
    const targetBotId =
      typeof req.body?.targetBotId === 'string' ? req.body.targetBotId.trim() : '';
    if (targetBotId) {
      let botFound: { room: ActiveRoom; player: PlayerState } | null = null;
      for (const room of activeRooms.values()) {
        const p = room.players.get(targetBotId);
        if (p && p.isBot) {
          botFound = { room, player: p };
          break;
        }
      }
      if (!botFound) {
        res.status(404).json({ error: 'Bot not found' });
        return;
      }
      const dateStr = new Date().toISOString().slice(0, 10);
      const logKey = `${account.id}:${targetBotId}:${dateStr}`;
      if (botRespectLogs.has(logKey)) {
        res.json({
          ok: false,
          error: 'Respect limit reached for today',
          respectsReceived: botFound.player.respectsReceived,
        });
        return;
      }
      botRespectLogs.add(logKey);
      botFound.player.respectsReceived += 1;
      broadcast(botFound.room, {
        type: 'player:updated',
        player: botFound.player,
      });
      res.json({ ok: true, respectsReceived: botFound.player.respectsReceived });
      return;
    }

    const targetAccountId =
      typeof req.body?.targetAccountId === 'string' ? req.body.targetAccountId : '';
    if (!targetAccountId || targetAccountId === account.id) {
      res.status(400).json({ error: 'Invalid respect target' });
      return;
    }
    const result = await store.giveRespect(account.id, targetAccountId);
    if (result.ok) {
      const targetAcc = await store.getAccountById(targetAccountId);
      if (targetAcc) updateLiveAccountInRooms(targetAcc);
    }
    res.json(result);
  });

  // --- Authoritative Real-Time WebSocket Server ---

  const httpServer = createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (ws, req) => {
    const clientId = randomUUID().slice(0, 8);
    let currentRoom: ActiveRoom | null = null;
    const cookieToken = parseCookies(req.headers.cookie)[COOKIE_NAME];

    const leaveCurrentRoom = () => {
      if (!currentRoom) return;
      const leavingPlayer = currentRoom.players.get(clientId);
      currentRoom.players.delete(clientId);
      currentRoom.sockets.delete(clientId);
      if (leavingPlayer?.accountId) {
        const curLoc = onlineAccountRooms.get(leavingPlayer.accountId);
        if (curLoc && curLoc.socketId === clientId) {
          onlineAccountRooms.delete(leavingPlayer.accountId);
        }
      }
      broadcast(currentRoom, { type: 'player:left', id: clientId });
      currentRoom = null;
      broadcastGlobalOnlineCount(wss);
    };

    ws.on('message', async (rawBuf) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawBuf.toString('utf-8')) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = msg.type;
      if (type === 'ping') {
        sendJson(ws, { type: 'pong', ts: typeof msg.ts === 'number' ? msg.ts : Date.now() });
        return;
      }
      if (type === 'join') {
        const roomId = sanitizeRoomId(msg.roomId);
        const token =
          typeof msg.authToken === 'string' && msg.authToken ? msg.authToken : cookieToken;
        const uid = verifyToken(token);
        const account = uid ? await store.getAccountById(uid) : null;

        let targetRoom = await getOrLoadActiveRoom(roomId);
        if (!targetRoom) {
          targetRoom = await getOrLoadActiveRoom('loft-main');
        }
        if (!targetRoom) return;

        // Enforce locked room / capacity unless owner or rights holder
        if (
          targetRoom.meta.accessMode === 'locked' &&
          targetRoom.meta.ownerId !== account?.id &&
          !(account && targetRoom.rights.has(account.id))
        ) {
          sendJson(ws, { type: 'error', message: `${targetRoom.meta.name} is locked.` });
          return;
        }
        if (
          targetRoom.players.size >= targetRoom.meta.maxUsers &&
          !targetRoom.players.has(clientId) &&
          targetRoom.meta.ownerId !== account?.id
        ) {
          sendJson(ws, { type: 'error', message: `${targetRoom.meta.name} is full.` });
          return;
        }

        if (currentRoom && currentRoom.id !== targetRoom.id) {
          leaveCurrentRoom();
        }
        currentRoom = targetRoom;

        // Spawn entering users on the configured doorway tile when available
        let col = -1;
        let row = 3;
        let spawnFacing = 0;
        const configuredDoor = targetRoom.meta.doorTile;
        if (configuredDoor && targetRoom.floorTiles.has(tileKey(configuredDoor.col, configuredDoor.row))) {
          col = configuredDoor.col;
          row = configuredDoor.row;
          spawnFacing = 0;
        } else if (targetRoom.floorTiles.has(tileKey(-1, 3))) {
          col = -1;
          row = 3;
          spawnFacing = 0;
        } else if (targetRoom.floorTiles.has(tileKey(0, 3))) {
          col = 0;
          row = 3;
          spawnFacing = 0;
        } else if (
          Number.isInteger(msg.col) &&
          Number.isInteger(msg.row) &&
          targetRoom.floorTiles.has(tileKey(Number(msg.col), Number(msg.row)))
        ) {
          col = Number(msg.col);
          row = Number(msg.row);
          spawnFacing = sanitizeFacing(msg.facing);
        } else {
          const firstKey = targetRoom.floorTiles.values().next().value;
          if (typeof firstKey === 'string') {
            const [fc, fr] = firstKey.split(',').map(Number);
            col = fc;
            row = fr;
          } else {
            col = 3;
            row = 5;
          }
        }

        const hotelOwner = isHotelOwnerAccount(account);
        const hasRights = canEditRoom(targetRoom, account?.id ?? null);
        const owner = isRoomOwner(targetRoom, account?.id ?? null);

        // Preserve exact case on nickname / username!
        const player: PlayerState = {
          id: clientId,
          accountId: account?.id ?? null,
          nickname: account
            ? account.username
            : (typeof msg.nickname === 'string' ? msg.nickname.trim().slice(0, 20) : '') || 'Guest',
          motto: account?.motto ?? '',
          respectsReceived: account?.respectsReceived ?? 0,
          col,
          row,
          facing: spawnFacing,
          action: '',
          avatarColors: account?.avatarColors ?? sanitizeColors(msg.avatarColors),
          habboUsername: account
            ? account.habboUsername
            : typeof msg.habboUsername === 'string'
            ? msg.habboUsername.trim().slice(0, 32)
            : '',
          habboFigure: account ? account.habboFigure : sanitizeFigure(msg.habboFigure),
          typing: false,
          hasRights,
          isOwner: owner,
          isHotelOwner: hotelOwner,
        };

        const alreadyPresent = targetRoom.players.has(clientId);
        targetRoom.players.set(clientId, player);
        targetRoom.sockets.set(clientId, ws);

        if (account) {
          onlineAccountRooms.set(account.id, {
            roomId: targetRoom.id,
            roomName: targetRoom.meta.name,
            socketId: clientId,
          });
        }

        const rightsList = Array.from(targetRoom.rights.values());
        sendJson(ws, {
          type: 'init',
          payload: {
            selfId: clientId,
            roomId: targetRoom.id,
            roomName: targetRoom.meta.name,
            roomDescription: targetRoom.meta.description,
            roomCategory: targetRoom.meta.category,
            ownerId: targetRoom.meta.ownerId,
            ownerUsername: targetRoom.meta.ownerUsername,
            isOwner: owner,
            hasRights,
            wallColor: targetRoom.meta.wallColor,
            floorColor: targetRoom.meta.floorColor,
            accessMode: targetRoom.meta.accessMode,
            maxUsers: targetRoom.meta.maxUsers,
            rightsList,
            players: Array.from(targetRoom.players.values()),
            floorTiles: Array.from(targetRoom.floorTiles),
            doorTile: targetRoom.meta.doorTile ?? (targetRoom.floorTiles.has(tileKey(-1, 3)) ? { col: -1, row: 3 } : null),
            customWalls: sanitizeCustomWalls(targetRoom.meta.customWalls),
            furni: Array.from(targetRoom.furni.values()),
            propsEnabled: targetRoom.meta.propsEnabled,
            chatHistory: targetRoom.chatHistory,
            totalOnline: getTotalOnlineCount(),
          },
        });

        if (!alreadyPresent) {
          broadcast(targetRoom, { type: 'player:joined', player }, clientId);
          broadcastGlobalOnlineCount(wss);
          if (targetRoom.id === 'loft-main') {
            const welcomeRoom = targetRoom;
            const welcomeName = player.nickname;
            setTimeout(() => {
              if (welcomeRoom.sockets.has(clientId)) {
                emitFrankMessage(
                  welcomeRoom,
                  `Welcome to Hubbo Hotel, ${welcomeName}! Make yourself at home in the lobby.`
                );
              }
            }, 1400);
          }
        } else {
          broadcast(targetRoom, { type: 'player:updated', player }, clientId);
        }
        return;
      }

      if (!currentRoom) return;
      const room = currentRoom;
      const player = room.players.get(clientId);
      if (!player) return;

      if (type === 'move') {
        const col = Number(msg.col);
        const row = Number(msg.row);
        if (!Number.isInteger(col) || !Number.isInteger(row)) return;
        const key = tileKey(col, row);
        if (!room.floorTiles.has(key)) return;
        if (room.meta.propsEnabled && DEFAULT_PROP_COORDS.has(key)) return;

        player.col = col;
        player.row = row;
        player.facing = sanitizeFacing(msg.facing);
        // Auto sit/lay detection when landing on seat/bed furni
        let nextAction =
          player.action === 'wav' || player.action.startsWith('dance') ? player.action : '';
        for (const f of room.furni.values()) {
          const cells = getFurniFootprint(f.col, f.row, f.xdim, f.ydim, f.dir);
          if (cells.includes(key)) {
            if (f.canLay) {
              nextAction = 'lay';
              player.facing = furniDirToFacing(f.dir);
              break;
            } else if (f.canSit) {
              nextAction = player.action === 'sit_wav' ? 'sit_wav' : 'sit';
              player.facing = furniDirToFacing(f.dir);
              break;
            }
          }
        }
        if (nextAction !== player.action) {
          player.action = nextAction;
          broadcast(room, { type: 'player:action', id: clientId, action: player.action });
        }

        broadcast(
          room,
          {
            type: 'player:moved',
            id: clientId,
            col: player.col,
            row: player.row,
            facing: player.facing,
          },
          clientId
        );
      } else if (type === 'chat') {
        const text = typeof msg.text === 'string' ? msg.text.trim().slice(0, 90) : '';
        if (!text) return;
        const mode: 'say' | 'shout' | 'whisper' =
          msg.mode === 'shout' ? 'shout' : msg.mode === 'whisper' ? 'whisper' : 'say';

        player.typing = false;

        if (mode === 'whisper') {
          const whisperToId = typeof msg.whisperToId === 'string' ? msg.whisperToId : '';
          const targetPlayer = room.players.get(whisperToId);
          if (!targetPlayer) return;
          const record: ChatRecord = {
            id: room.nextChatId++,
            clientMsgId: typeof msg.clientMsgId === 'string' ? msg.clientMsgId.slice(0, 32) : undefined,
            senderId: clientId,
            sender: player.nickname,
            text,
            mode: 'whisper',
            whisperTo: targetPlayer.nickname,
            habboUsername: player.habboUsername,
            habboFigure: player.habboFigure,
            avatarColors: player.avatarColors,
            createdAt: Date.now(),
            durationMs: 0,
          };
          const targetSock = room.sockets.get(whisperToId);
          if (targetSock) sendJson(targetSock, { type: 'chat:message', message: record });
          return;
        }

        const record: ChatRecord = {
          id: room.nextChatId++,
          clientMsgId: typeof msg.clientMsgId === 'string' ? msg.clientMsgId.slice(0, 32) : undefined,
          senderId: clientId,
          sender: player.nickname,
          text,
          mode,
          habboUsername: player.habboUsername,
          habboFigure: player.habboFigure,
          avatarColors: player.avatarColors,
          createdAt: Date.now(),
          durationMs: 0,
        };
        room.chatHistory.push(record);
        if (room.chatHistory.length > 100) {
          room.chatHistory.shift();
        }
        broadcast(room, { type: 'chat:message', message: record }, clientId);
      } else if (type === 'typing') {
        const typing = Boolean(msg.typing);
        if (player.typing !== typing) {
          player.typing = typing;
          broadcast(room, { type: 'player:typing', id: clientId, typing }, clientId);
        }
      } else if (type === 'action') {
        player.action = sanitizeAction(msg.action);
        broadcast(room, { type: 'player:action', id: clientId, action: player.action }, clientId);
      } else if (type === 'profile') {
        if (!player.accountId && typeof msg.nickname === 'string') {
          player.nickname = msg.nickname.trim().slice(0, 20) || 'Guest';
        }
        if (typeof msg.motto === 'string') {
          player.motto = msg.motto.trim().slice(0, 60);
        }
        if (msg.avatarColors !== undefined) {
          player.avatarColors = sanitizeColors(msg.avatarColors);
        }
        if (typeof msg.habboUsername === 'string') {
          player.habboUsername = msg.habboUsername.trim().slice(0, 32);
        }
        if (typeof msg.habboFigure === 'string') {
          player.habboFigure = sanitizeFigure(msg.habboFigure);
        }
        if (player.accountId) {
          await store.updateAccountProfile(player.accountId, {
            motto: player.motto,
            avatarColors: player.avatarColors,
            habboUsername: player.habboUsername,
            habboFigure: player.habboFigure,
          });
        }
        broadcast(room, { type: 'player:updated', player }, clientId);
      } else if (type === 'tile:add') {
        if (!isRoomOwner(room, player.accountId)) {
          sendJson(ws, { type: 'error', message: 'Only the room owner can edit the floorplan.' });
          return;
        }
        const col = Number(msg.col);
        const row = Number(msg.row);
        if (!Number.isInteger(col) || !Number.isInteger(row)) return;
        if (!isExpandable(col, row, room.floorTiles)) return;
        room.floorTiles.add(tileKey(col, row));
        const nextTiles = Array.from(room.floorTiles);
        room.meta.floorTiles = nextTiles;
        await store.updateRoom(room.id, { floorTiles: nextTiles });
        broadcast(room, { type: 'room:tile_added', col, row }, clientId);
      } else if (type === 'tile:remove') {
        if (!isRoomOwner(room, player.accountId)) {
          sendJson(ws, { type: 'error', message: 'Only the room owner can edit the floorplan.' });
          return;
        }
        const col = Number(msg.col);
        const row = Number(msg.row);
        if (!Number.isInteger(col) || !Number.isInteger(row)) return;
        const key = tileKey(col, row);
        if (room.floorTiles.size <= 1 || !room.floorTiles.has(key)) return;
        for (const p of room.players.values()) {
          if (p.col === col && p.row === row) return;
        }
        for (const f of room.furni.values()) {
          if (getFurniFootprint(f.col, f.row, f.xdim, f.ydim, f.dir).includes(key)) {
            sendJson(ws, { type: 'error', message: 'Pick up furni on that tile first.' });
            return;
          }
        }
        room.floorTiles.delete(key);
        const nextTiles = Array.from(room.floorTiles);
        room.meta.floorTiles = nextTiles;
        await store.updateRoom(room.id, { floorTiles: nextTiles });
        broadcast(room, { type: 'room:tile_removed', col, row }, clientId);
      } else if (type === 'floorplan:sync') {
        if (!isRoomOwner(room, player.accountId)) {
          sendJson(ws, { type: 'error', message: 'Only the room owner can edit the floorplan.' });
          return;
        }
        const nextTilesArr = sanitizeTileKeyArray(msg.floorTiles);
        if (nextTilesArr.length === 0) return;
        const nextTileSet = new Set(nextTilesArr);
        for (const p of room.players.values()) {
          if (!nextTileSet.has(tileKey(Math.round(p.col), Math.round(p.row)))) {
            sendJson(ws, { type: 'error', message: 'Cannot remove tiles where players are standing.' });
            return;
          }
        }
        for (const f of room.furni.values()) {
          for (const cell of getFurniFootprint(f.col, f.row, f.xdim, f.ydim, f.dir)) {
            if (!nextTileSet.has(cell)) {
              sendJson(ws, { type: 'error', message: 'Pick up furni on removed tiles first.' });
              return;
            }
          }
        }
        const nextCustomWalls = sanitizeCustomWalls(msg.customWalls);
        const nextDoorTile = sanitizeDoorTile(msg.doorTile, nextTileSet);
        room.floorTiles = nextTileSet;
        room.meta.floorTiles = nextTilesArr;
        room.meta.customWalls = nextCustomWalls;
        room.meta.doorTile = nextDoorTile;
        await store.updateRoom(room.id, {
          floorTiles: nextTilesArr,
          customWalls: nextCustomWalls,
          doorTile: nextDoorTile,
        });
        broadcast(
          room,
          {
            type: 'room:floorplan',
            floorTiles: nextTilesArr,
            customWalls: nextCustomWalls,
            doorTile: nextDoorTile,
          },
          clientId
        );
      } else if (type === 'props:set') {
        if (!isRoomOwner(room, player.accountId)) {
          return;
        }
        room.meta.propsEnabled = Boolean(msg.enabled);
        await store.updateRoom(room.id, { propsEnabled: room.meta.propsEnabled });
        broadcast(room, { type: 'room:props', enabled: room.meta.propsEnabled }, clientId);
      } else if (type === 'furni:place') {
        if (!player.accountId) {
          sendJson(ws, { type: 'error', message: 'Create or sign into an account to place furni!' });
          return;
        }
        if (!canEditRoom(room, player.accountId)) {
          sendJson(ws, { type: 'error', message: 'You need room rights to place furni here.' });
          return;
        }
        const classname = typeof msg.classname === 'string' ? msg.classname.trim().slice(0, 120) : '';
        const col = Number(msg.col);
        const row = Number(msg.row);
        const dirRaw = Number(msg.dir || 0);
        const dir = [0, 2, 4, 6].includes(dirRaw) ? dirRaw : 0;
        if (!classname || !Number.isInteger(col) || !Number.isInteger(row)) return;

        const catalogItem = await findFurniByClassname(classname);
        if (!catalogItem) {
          sendJson(ws, { type: 'error', message: 'Unknown furni item.' });
          return;
        }

        const footprint = getFurniFootprint(col, row, catalogItem.xdim, catalogItem.ydim, dir);
        for (const cell of footprint) {
          if (!room.floorTiles.has(cell)) {
            sendJson(ws, { type: 'error', message: 'Furni must fit on floor tiles.' });
            return;
          }
          if (room.meta.propsEnabled && DEFAULT_PROP_COORDS.has(cell)) {
            sendJson(ws, { type: 'error', message: 'Tile is blocked by a prop.' });
            return;
          }
          for (const existing of room.furni.values()) {
            const exCells = getFurniFootprint(
              existing.col,
              existing.row,
              existing.xdim,
              existing.ydim,
              existing.dir
            );
            if (exCells.includes(cell) && !existing.canStand) {
              sendJson(ws, { type: 'error', message: 'Space already occupied by another furni.' });
              return;
            }
          }
        }

        // Consume from inventory if owned; auto-grant if user places directly from catalog
        const consumed = await store.consumeInventoryItem(player.accountId, classname);
        if (!consumed) {
          // Allow direct catalog placement under user's account
        }

        const item: StoredFurniItem = {
          id: randomUUID().slice(0, 12),
          roomId: room.id,
          ownerId: player.accountId,
          classname: catalogItem.classname,
          revision: catalogItem.revision,
          name: catalogItem.name,
          col,
          row,
          z: 0,
          dir,
          state: 0,
          xdim: catalogItem.xdim,
          ydim: catalogItem.ydim,
          canSit: catalogItem.canSit,
          canLay: catalogItem.canLay,
          canStand: catalogItem.canStand,
          height: catalogItem.height,
          placedAt: Date.now(),
        };

        room.furni.set(item.id, item);
        await store.addRoomFurni(item);
        broadcast(room, { type: 'furni:placed', item });
      } else if (type === 'furni:move') {
        if (!canEditRoom(room, player.accountId)) {
          sendJson(ws, { type: 'error', message: 'You need room rights to move furni here.' });
          return;
        }
        const id = typeof msg.id === 'string' ? msg.id : '';
        const item = room.furni.get(id);
        if (!item) return;

        const col = Number(msg.col);
        const row = Number(msg.row);
        const dirRaw = Number(msg.dir ?? item.dir);
        const dir = [0, 2, 4, 6].includes(dirRaw) ? dirRaw : item.dir;
        if (!Number.isInteger(col) || !Number.isInteger(row)) return;

        const footprint = getFurniFootprint(col, row, item.xdim, item.ydim, dir);
        for (const cell of footprint) {
          if (!room.floorTiles.has(cell)) return;
          for (const other of room.furni.values()) {
            if (other.id === item.id) continue;
            const oCells = getFurniFootprint(other.col, other.row, other.xdim, other.ydim, other.dir);
            if (oCells.includes(cell) && !other.canStand && !item.canStand) return;
          }
        }

        item.col = col;
        item.row = row;
        item.dir = dir;
        await store.updateRoomFurni(item.id, { col, row, dir });
        broadcast(room, { type: 'furni:updated', item });
        if (item.canSit || item.canLay) {
          const updatedCells = getFurniFootprint(col, row, item.xdim, item.ydim, dir);
          const nextFacing = furniDirToFacing(dir);
          for (const p of room.players.values()) {
            if (updatedCells.includes(tileKey(p.col, p.row)) && p.facing !== nextFacing) {
              p.facing = nextFacing;
              broadcast(room, {
                type: 'player:moved',
                id: p.id,
                col: p.col,
                row: p.row,
                facing: p.facing,
              });
            }
          }
        }
      } else if (type === 'furni:state') {
        const id = typeof msg.id === 'string' ? msg.id : '';
        const item = room.furni.get(id);
        if (!item) return;
        const bundle = await getFurniSpriteBundle(item.classname, item.revision);
        const maxStates = Math.max(1, bundle.stateCount);
        const nextState =
          typeof msg.state === 'number' && Number.isInteger(msg.state)
            ? ((msg.state % maxStates) + maxStates) % maxStates
            : (item.state + 1) % maxStates;
        item.state = nextState;
        await store.updateRoomFurni(item.id, { state: nextState });
        broadcast(room, { type: 'furni:updated', item });
      } else if (type === 'furni:pickup') {
        const id = typeof msg.id === 'string' ? msg.id : '';
        const item = room.furni.get(id);
        if (!item) return;
        if (
          !isRoomOwner(room, player.accountId) &&
          !canEditRoom(room, player.accountId) &&
          item.ownerId !== player.accountId
        ) {
          sendJson(ws, { type: 'error', message: 'You need room rights to pick up furni.' });
          return;
        }
        room.furni.delete(id);
        await store.deleteRoomFurni(id);
        const returnAccountId = item.ownerId || player.accountId;
        if (returnAccountId && returnAccountId !== 'system-loft') {
          await store.addToInventory(
            returnAccountId,
            {
              classname: item.classname,
              revision: item.revision,
              name: item.name,
              xdim: item.xdim,
              ydim: item.ydim,
              canSit: item.canSit,
              canLay: item.canLay,
              canStand: item.canStand,
              height: item.height,
            },
            1
          );
        }
        broadcast(room, { type: 'furni:removed', id });
      } else if (type === 'room:rights_grant') {
        if (!isRoomOwner(room, player.accountId)) {
          sendJson(ws, { type: 'error', message: 'Only the room owner can give rights.' });
          return;
        }
        const targetAccId = typeof msg.accountId === 'string' ? msg.accountId : '';
        const targetAcc = targetAccId ? await store.getAccountById(targetAccId) : null;
        if (!targetAcc) return;
        const rightsList = await store.grantRoomRights(room.id, targetAcc.id, targetAcc.username);
        room.rights = new Map(rightsList.map((r) => [r.accountId, r]));
        broadcast(room, { type: 'room:rights', rightsList });
        for (const p of room.players.values()) {
          if (p.accountId === targetAcc.id) {
            p.hasRights = true;
            broadcast(room, { type: 'player:updated', player: p });
          }
        }
      } else if (type === 'room:rights_revoke') {
        if (!isRoomOwner(room, player.accountId)) {
          sendJson(ws, { type: 'error', message: 'Only the room owner can remove rights.' });
          return;
        }
        const targetAccId = typeof msg.accountId === 'string' ? msg.accountId : '';
        if (!targetAccId) return;
        const rightsList = await store.revokeRoomRights(room.id, targetAccId);
        room.rights = new Map(rightsList.map((r) => [r.accountId, r]));
        broadcast(room, { type: 'room:rights', rightsList });
        for (const p of room.players.values()) {
          if (p.accountId === targetAccId) {
            p.hasRights = false;
            broadcast(room, { type: 'player:updated', player: p });
          }
        }
      } else if (type === 'room:kick') {
        if (!isRoomOwner(room, player.accountId) || room.id === 'loft-main') return;
        const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
        const targetPlayer = room.players.get(targetId);
        if (!targetPlayer || targetId === FRANK_BOT_ID || targetPlayer.accountId === room.meta.ownerId) return;
        const targetSock = room.sockets.get(targetId);
        if (targetSock) {
          sendJson(targetSock, {
            type: 'kicked',
            reason: `Removed from ${room.meta.name}`,
            fallbackRoomId: 'loft-main',
          });
        }
      } else if (type === 'bot:update') {
        const senderAcc = player.accountId ? await store.getAccountById(player.accountId) : null;
        if (!isHotelOwnerAccount(senderAcc)) {
          sendJson(ws, { type: 'error', message: 'Only the hotel owner can edit bots.' });
          return;
        }
        const botId = typeof msg.botId === 'string' ? msg.botId : '';
        if (botId !== FRANK_BOT_ID) return;
        const lobby = activeRooms.get('loft-main');
        const bot = lobby?.players.get(FRANK_BOT_ID);
        if (!lobby || !bot) return;

        if (typeof msg.freeWalk === 'boolean') {
          frankBotState.freeWalk = msg.freeWalk;
          bot.botFreeWalk = msg.freeWalk;
        }
        if (typeof msg.habboFigure === 'string') {
          const cleanFig = sanitizeFigure(msg.habboFigure);
          if (cleanFig) {
            frankBotState.habboFigure = cleanFig;
            bot.habboFigure = cleanFig;
          }
        }
        if (typeof msg.habboUsername === 'string') {
          const cleanUser = msg.habboUsername.trim().slice(0, 32);
          frankBotState.habboUsername = cleanUser;
          bot.habboUsername = cleanUser;
        }
        frankBotState.col = bot.col;
        frankBotState.row = bot.row;
        frankBotState.facing = bot.facing;
        store.saveBotState(frankBotState);
        broadcast(lobby, { type: 'player:updated', player: bot });
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom();
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      const indexHtml = resolve(distDir, 'index.html');
      if (existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Not built');
      }
    });
  }

  let frankTipIndex = 0;
  setInterval(() => {
    const lobby = activeRooms.get('loft-main');
    if (!lobby || lobby.sockets.size === 0) return;
    emitFrankMessage(lobby, FRANK_INFO_MESSAGES[frankTipIndex % FRANK_INFO_MESSAGES.length]);
    frankTipIndex++;
  }, 28000);

  setInterval(() => {
    if (!frankBotState.freeWalk) return;
    const lobby = activeRooms.get('loft-main');
    if (!lobby || lobby.sockets.size === 0) return;
    const bot = lobby.players.get(FRANK_BOT_ID);
    if (!bot) return;

    const blocked = new Set<string>(['-1,3', '0,3']);
    for (const f of lobby.furni.values()) {
      if (f.canStand) continue;
      for (const cell of getFurniFootprint(f.col, f.row, f.xdim, f.ydim, f.dir)) {
        blocked.add(cell);
      }
    }
    const candidates: Array<{ col: number; row: number }> = [];
    for (const key of lobby.floorTiles) {
      if (blocked.has(key)) continue;
      const [c, r] = key.split(',').map(Number);
      const dist = Math.abs(c - bot.col) + Math.abs(r - bot.row);
      if (dist >= 1 && dist <= 5) {
        candidates.push({ col: c, row: r });
      }
    }
    if (candidates.length === 0) return;
    const next = candidates[Math.floor(Math.random() * candidates.length)];
    const dc = Math.sign(next.col - bot.col);
    const dr = Math.sign(next.row - bot.row);
    let nextFacing = bot.facing;
    if (dc > 0 && dr === 0) nextFacing = 0;
    else if (dc > 0 && dr > 0) nextFacing = 1;
    else if (dc === 0 && dr > 0) nextFacing = 2;
    else if (dc < 0 && dr > 0) nextFacing = 3;
    else if (dc < 0 && dr === 0) nextFacing = 4;
    else if (dc < 0 && dr < 0) nextFacing = 5;
    else if (dc === 0 && dr < 0) nextFacing = 6;
    else if (dc > 0 && dr < 0) nextFacing = 7;

    bot.col = next.col;
    bot.row = next.row;
    bot.facing = nextFacing;
    frankBotState.col = next.col;
    frankBotState.row = next.row;
    frankBotState.facing = nextFacing;
    store.saveBotState(frankBotState);
    broadcast(lobby, {
      type: 'player:moved',
      id: FRANK_BOT_ID,
      col: bot.col,
      row: bot.row,
      facing: bot.facing,
    });
  }, 5500);

  const port = Number(process.env.DEFAULT_APP_PORT || 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Hubbo Hotel server listening on http://0.0.0.0:${port}`);
  });
}

main().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
