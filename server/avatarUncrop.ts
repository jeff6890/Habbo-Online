import zlib from 'node:zlib';

interface SwfAssetEntry {
  ox: number;
  oy: number;
  cid: number;
}

interface SwfBitmap {
  w: number;
  h: number;
  rgba: Uint8Array; // straight RGBA
}

interface ParsedSwfLib {
  assets: Map<string, SwfAssetEntry>;
  bitmaps: Map<number, SwfBitmap>;
}

interface FigureSetPart {
  type: string;
  id: string;
  colorable: boolean;
  colorIndex: number;
}

interface AvatarMetadata {
  flashClientUrl: string;
  figureMap: Map<string, string>; // "type:partId" -> libId
  setParts: Map<string, FigureSetPart[]>; // "type:setId" -> parts
  setTypePalettes: Map<string, string>; // setType -> paletteId
  palettes: Map<string, Map<string, [number, number, number]>>; // paletteId -> (colorId -> [r,g,b])
}

const META_TTL_MS = 6 * 60 * 60 * 1000;
let cachedMeta: AvatarMetadata | null = null;
let cachedMetaAt = 0;
let metaInFlight: Promise<AvatarMetadata | null> | null = null;

const swfCache = new Map<string, ParsedSwfLib>();
const swfInFlight = new Map<string, Promise<ParsedSwfLib | null>>();
const MAX_SWF_CACHE = 160;

const userFigureCache = new Map<string, { figure: string; at: number }>();
const USER_FIGURE_TTL_MS = 5 * 60 * 1000;

// CRC32 for PNG encoding
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width: number, height: number, rgba: Uint8Array): Buffer {
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const rowOff = y * stride;
    raw[rowOff] = 0;
    const srcOff = y * width * 4;
    raw.set(rgba.subarray(srcOff, srcOff + width * 4), rowOff + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const compressed = zlib.deflateSync(raw, { level: 6 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePngToRgba(buf: Buffer): { w: number; h: number; rgba: Uint8Array } | null {
  if (buf.length < 33 || buf.subarray(0, 4).toString('hex') !== '89504e47') {
    return null;
  }
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  const bitDepth = buf[24];
  const colorType = buf[25];
  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 3 && colorType !== 2)) {
    return null;
  }

  const idats: Buffer[] = [];
  let plte: Buffer | null = null;
  let trns: Buffer | null = null;
  let pos = 8;
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('ascii');
    const dataStart = pos + 8;
    const dataEnd = dataStart + len;
    if (dataEnd > buf.length) break;
    if (type === 'IDAT') idats.push(buf.subarray(dataStart, dataEnd));
    else if (type === 'PLTE') plte = buf.subarray(dataStart, dataEnd);
    else if (type === 'tRNS') trns = buf.subarray(dataStart, dataEnd);
    else if (type === 'IEND') break;
    pos = dataEnd + 4;
  }
  if (idats.length === 0) return null;

  let raw: Buffer;
  try {
    raw = zlib.inflateSync(Buffer.concat(idats));
  } catch {
    return null;
  }

  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 1;
  const stride = w * bpp + 1;
  if (raw.length < stride * h) return null;

  const recon = new Uint8Array(w * h * bpp);
  for (let y = 0; y < h; y++) {
    const f = raw[y * stride];
    const rowIn = y * stride + 1;
    const rowOut = y * w * bpp;
    for (let i = 0; i < w * bpp; i++) {
      const x = raw[rowIn + i];
      const a = i >= bpp ? recon[rowOut + i - bpp] : 0;
      const b = y > 0 ? recon[rowOut - w * bpp + i] : 0;
      const c = y > 0 && i >= bpp ? recon[rowOut - w * bpp + i - bpp] : 0;
      let val = x;
      if (f === 1) val = (x + a) & 0xff;
      else if (f === 2) val = (x + b) & 0xff;
      else if (f === 3) val = (x + ((a + b) >> 1)) & 0xff;
      else if (f === 4) val = (x + paethPredictor(a, b, c)) & 0xff;
      recon[rowOut + i] = val;
    }
  }

  if (colorType === 6) {
    return { w, h, rgba: recon };
  }

  const rgba = new Uint8Array(w * h * 4);
  if (colorType === 2) {
    for (let i = 0; i < w * h; i++) {
      rgba[i * 4] = recon[i * 3];
      rgba[i * 4 + 1] = recon[i * 3 + 1];
      rgba[i * 4 + 2] = recon[i * 3 + 2];
      rgba[i * 4 + 3] = 255;
    }
    return { w, h, rgba };
  }

  if (!plte) return null;
  for (let i = 0; i < w * h; i++) {
    const idx = recon[i];
    rgba[i * 4] = plte[idx * 3] ?? 0;
    rgba[i * 4 + 1] = plte[idx * 3 + 1] ?? 0;
    rgba[i * 4 + 2] = plte[idx * 3 + 2] ?? 0;
    rgba[i * 4 + 3] = trns && idx < trns.length ? trns[idx] : 255;
  }
  return { w, h, rgba };
}

function readAttr(attrs: string, name: string): string {
  const m = new RegExp(`\\b${name}=["']([^"']*)["']`, 'i').exec(attrs);
  return m ? m[1] : '';
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return [255, 255, 255];
  const n = parseInt(clean, 16);
  if (!Number.isFinite(n)) return [255, 255, 255];
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

async function ensureAvatarMetadata(): Promise<AvatarMetadata | null> {
  const now = Date.now();
  if (cachedMeta && now - cachedMetaAt < META_TTL_MS) {
    return cachedMeta;
  }
  if (metaInFlight) {
    return metaInFlight;
  }

  metaInFlight = (async () => {
    try {
      const varsRes = await fetch('https://www.habbo.com/gamedata/external_variables/1');
      if (!varsRes.ok) return null;
      const varsTxt = await varsRes.text();

      let flashClientUrl = '';
      let figureDataUrl = 'https://www.habbo.com/gamedata/figuredata/1';
      for (const line of varsTxt.split(/\r?\n/)) {
        if (line.startsWith('flash.client.url=')) {
          flashClientUrl = line.slice('flash.client.url='.length).trim();
        } else if (line.startsWith('external.figurepartlist.txt=') && line.includes('/figuredata/')) {
          figureDataUrl = line.slice('external.figurepartlist.txt='.length).trim();
        }
      }
      if (!flashClientUrl) return null;
      if (!flashClientUrl.endsWith('/')) flashClientUrl += '/';

      const [fmRes, fdRes] = await Promise.all([
        fetch(`${flashClientUrl}figuremap.xml`),
        fetch(figureDataUrl),
      ]);
      if (!fmRes.ok || !fdRes.ok) return null;

      const [fmXml, fdXml] = await Promise.all([fmRes.text(), fdRes.text()]);

      const figureMap = new Map<string, string>();
      const libRe = /<lib\s+id=["']([^"']+)["'][^>]*>([\s\S]*?)<\/lib>/gi;
      let lm: RegExpExecArray | null;
      while ((lm = libRe.exec(fmXml)) !== null) {
        const libId = lm[1];
        const body = lm[2];
        const partRe = /<part\s+([^>]+)\/?>/gi;
        let pm: RegExpExecArray | null;
        while ((pm = partRe.exec(body)) !== null) {
          const pId = readAttr(pm[1], 'id');
          const pType = readAttr(pm[1], 'type').toLowerCase();
          if (pId && pType) {
            figureMap.set(`${pType}:${pId}`, libId);
          }
        }
      }

      const palettes = new Map<string, Map<string, [number, number, number]>>();
      const palRe = /<palette\s+id=["']([^"']+)["'][^>]*>([\s\S]*?)<\/palette>/gi;
      let palM: RegExpExecArray | null;
      while ((palM = palRe.exec(fdXml)) !== null) {
        const pid = palM[1];
        const colorMap = new Map<string, [number, number, number]>();
        const colRe = /<color\s+([^>]+)>([^<]+)<\/color>/gi;
        let cm: RegExpExecArray | null;
        while ((cm = colRe.exec(palM[2])) !== null) {
          const cid = readAttr(cm[1], 'id');
          if (cid) {
            colorMap.set(cid, hexToRgb(cm[2]));
          }
        }
        palettes.set(pid, colorMap);
      }

      const setParts = new Map<string, FigureSetPart[]>();
      const setTypePalettes = new Map<string, string>();
      const stRe = /<settype\s+([^>]+)>([\s\S]*?)<\/settype>/gi;
      let stm: RegExpExecArray | null;
      while ((stm = stRe.exec(fdXml)) !== null) {
        const stType = readAttr(stm[1], 'type').toLowerCase();
        const palId = readAttr(stm[1], 'paletteid');
        if (stType && palId) setTypePalettes.set(stType, palId);

        const setRe = /<set\s+([^>]+)>([\s\S]*?)<\/set>/gi;
        let sm: RegExpExecArray | null;
        while ((sm = setRe.exec(stm[2])) !== null) {
          const setId = readAttr(sm[1], 'id');
          const setColorable = readAttr(sm[1], 'colorable') !== '0';
          const parts: FigureSetPart[] = [];
          const partRe = /<part\s+([^>]+)\/?>/gi;
          let pm: RegExpExecArray | null;
          while ((pm = partRe.exec(sm[2])) !== null) {
            const pType = readAttr(pm[1], 'type').toLowerCase();
            const pId = readAttr(pm[1], 'id');
            const pColorable = setColorable && readAttr(pm[1], 'colorable') !== '0';
            const colorIndex = Number(readAttr(pm[1], 'colorindex') || '1');
            if (pType && pId) {
              parts.push({ type: pType, id: pId, colorable: pColorable, colorIndex });
            }
          }
          if (setId && parts.length > 0) {
            setParts.set(`${stType}:${setId}`, parts);
          }
        }
      }

      cachedMeta = { flashClientUrl, figureMap, setParts, setTypePalettes, palettes };
      cachedMetaAt = Date.now();
      return cachedMeta;
    } catch {
      return null;
    } finally {
      metaInFlight = null;
    }
  })();

  return metaInFlight;
}

function parseSwfLib(buf: Buffer, libId: string): ParsedSwfLib | null {
  if (buf.length < 16) return null;
  const sig = buf.subarray(0, 3).toString('ascii');
  let body: Buffer;
  try {
    body = sig === 'CWS' ? zlib.inflateSync(buf.subarray(8)) : buf.subarray(8);
  } catch {
    return null;
  }

  const nbits = body[0] >> 3;
  let pos = Math.ceil((5 + nbits * 4) / 8) + 4;
  const bitmaps = new Map<number, SwfBitmap>();
  const symbols = new Map<string, number>();
  let manifestXml = '';

  while (pos + 2 <= body.length) {
    const tc = body.readUInt16LE(pos);
    pos += 2;
    const tagType = tc >> 6;
    let tagLen = tc & 0x3f;
    if (tagLen === 0x3f) {
      if (pos + 4 > body.length) break;
      tagLen = body.readInt32LE(pos);
      pos += 4;
    }
    if (tagLen < 0 || pos + tagLen > body.length) break;
    const data = body.subarray(pos, pos + tagLen);
    pos += tagLen;

    if (tagType === 87 && data.length > 6) {
      const txt = data.subarray(6).toString('utf8');
      if (txt.includes('<manifest')) manifestXml = txt;
    } else if ((tagType === 36 || tagType === 20) && data.length >= 7) {
      const cid = data.readUInt16LE(0);
      const fmt = data[2];
      const w = data.readUInt16LE(3);
      const h = data.readUInt16LE(5);
      const hasAlpha = tagType === 36;
      try {
        if (fmt === 5) {
          const px = zlib.inflateSync(data.subarray(7));
          if (px.length >= w * h * 4) {
            const rgba = new Uint8Array(w * h * 4);
            for (let i = 0; i < w * h; i++) {
              const a = hasAlpha ? px[i * 4] : 255;
              let r = px[i * 4 + 1];
              let g = px[i * 4 + 2];
              let b = px[i * 4 + 3];
              if (hasAlpha && a > 0 && a < 255) {
                r = Math.min(255, Math.round((r * 255) / a));
                g = Math.min(255, Math.round((g * 255) / a));
                b = Math.min(255, Math.round((b * 255) / a));
              }
              rgba[i * 4] = r;
              rgba[i * 4 + 1] = g;
              rgba[i * 4 + 2] = b;
              rgba[i * 4 + 3] = a;
            }
            bitmaps.set(cid, { w, h, rgba });
          }
        } else if (fmt === 3 && data.length >= 8) {
          const tableSize = data[7] + 1;
          const raw = zlib.inflateSync(data.subarray(8));
          const ch = hasAlpha ? 4 : 3;
          const palBytes = tableSize * ch;
          const stride = (w + 3) & ~3;
          if (raw.length >= palBytes + stride * h) {
            const rgba = new Uint8Array(w * h * 4);
            for (let y = 0; y < h; y++) {
              for (let x = 0; x < w; x++) {
                const idx = raw[palBytes + y * stride + x];
                const pOff = idx * ch;
                const a = hasAlpha ? raw[pOff + 3] : 255;
                let r = raw[pOff];
                let g = raw[pOff + 1];
                let b = raw[pOff + 2];
                if (hasAlpha && a > 0 && a < 255) {
                  r = Math.min(255, Math.round((r * 255) / a));
                  g = Math.min(255, Math.round((g * 255) / a));
                  b = Math.min(255, Math.round((b * 255) / a));
                }
                const outIdx = (y * w + x) * 4;
                rgba[outIdx] = r;
                rgba[outIdx + 1] = g;
                rgba[outIdx + 2] = b;
                rgba[outIdx + 3] = a;
              }
            }
            bitmaps.set(cid, { w, h, rgba });
          }
        }
      } catch {
        // Skip malformed bitmap
      }
    } else if (tagType === 76 && data.length >= 2) {
      const count = data.readUInt16LE(0);
      let p = 2;
      for (let i = 0; i < count && p + 2 <= data.length; i++) {
        const cid = data.readUInt16LE(p);
        p += 2;
        const end = data.indexOf(0, p);
        if (end === -1) break;
        const sym = data.subarray(p, end).toString('utf8');
        symbols.set(sym, cid);
        p = end + 1;
      }
    } else if (tagType === 0) {
      break;
    }
  }

  if (!manifestXml || bitmaps.size === 0) return null;

  const assets = new Map<string, SwfAssetEntry>();
  const prefix = `${libId}_`;
  const assetRe = /<asset\s+name=["']([^"']+)["'][^>]*>([\s\S]*?)<\/asset>/gi;
  let am: RegExpExecArray | null;
  while ((am = assetRe.exec(manifestXml)) !== null) {
    const assetName = am[1];
    const offM = /key=["']offset["']\s+value=["'](-?\d+),(-?\d+)["']/i.exec(am[2]);
    if (!offM) continue;
    const ox = Number(offM[1]);
    const oy = Number(offM[2]);
    const cid = symbols.get(`${prefix}${assetName}`) ?? symbols.get(assetName);
    if (cid !== undefined && bitmaps.has(cid)) {
      assets.set(assetName, { ox, oy, cid });
    }
  }

  return { assets, bitmaps };
}

async function getSwfLib(flashClientUrl: string, libId: string): Promise<ParsedSwfLib | null> {
  const cached = swfCache.get(libId);
  if (cached) {
    swfCache.delete(libId);
    swfCache.set(libId, cached);
    return cached;
  }
  const existing = swfInFlight.get(libId);
  if (existing) return existing;

  const task = (async () => {
    try {
      const res = await fetch(`${flashClientUrl}${encodeURIComponent(libId)}.swf`);
      if (!res.ok) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      const parsed = parseSwfLib(buf, libId);
      if (!parsed) return null;
      if (swfCache.size >= MAX_SWF_CACHE) {
        const oldest = swfCache.keys().next().value;
        if (oldest) swfCache.delete(oldest);
      }
      swfCache.set(libId, parsed);
      return parsed;
    } catch {
      return null;
    } finally {
      swfInFlight.delete(libId);
    }
  })();

  swfInFlight.set(libId, task);
  return task;
}

async function resolveUserFigure(username: string): Promise<string> {
  const key = username.trim().toLowerCase();
  if (!key) return '';
  const cached = userFigureCache.get(key);
  if (cached && Date.now() - cached.at < USER_FIGURE_TTL_MS) {
    return cached.figure;
  }
  try {
    const res = await fetch(
      `https://www.habbo.com/api/public/users?name=${encodeURIComponent(username.trim())}`,
      { headers: { Accept: 'application/json' } }
    );
    if (!res.ok) return '';
    const json = (await res.json()) as { figureString?: string };
    const fig = typeof json.figureString === 'string' ? json.figureString.trim() : '';
    if (fig) {
      userFigureCache.set(key, { figure: fig, at: Date.now() });
    }
    return fig;
  } catch {
    return '';
  }
}

function getTopPartAsset(
  lib: ParsedSwfLib,
  partType: string,
  partId: string,
  habboDir: number,
  action: string,
  frame: number
): { ox: number; oy: number; bm: SwfBitmap; flipX: boolean } | null {
  const d = ((habboDir % 8) + 8) % 8;
  let spriteDir = d;
  let flipX = false;
  if (d === 4) {
    spriteDir = 2;
    flipX = true;
  } else if (d === 5) {
    spriteDir = 1;
    flipX = true;
  } else if (d === 6) {
    spriteDir = 0;
    flipX = true;
  }

  const actionsToTry = action === 'sit'
    ? ['sit', 'std']
    : action === 'lay'
      ? ['lay', 'std']
      : action === 'wlk' || action === 'wlk,wav'
        ? ['wlk', 'std']
        : action === 'wav'
          ? ['wav', 'std']
          : ['std'];

  const dirFallbacks = [spriteDir];
  if (spriteDir === 7) dirFallbacks.push(3);

  for (const act of actionsToTry) {
    const framesToTry = act === 'std' ? [0] : [frame, 0];
    for (const f of framesToTry) {
      for (const sd of dirFallbacks) {
        const mirrorThisFallback = sd !== spriteDir && spriteDir === 7 ? !flipX : flipX;
        const name = `h_${act}_${partType}_${partId}_${sd}_${f}`;
        const entry = lib.assets.get(name);
        if (entry) {
          const bm = lib.bitmaps.get(entry.cid);
          if (bm) {
            return { ox: entry.ox, oy: entry.oy, bm, flipX: mirrorThisFallback };
          }
        }
      }
    }
  }
  return null;
}

export function isTopRowOpaque(rgba: Uint8Array, w: number): boolean {
  for (let x = 0; x < w; x++) {
    if (rgba[x * 4 + 3] > 0) return true;
  }
  return false;
}

export function isPngTopClipped(pngBuf: Buffer): boolean {
  const decoded = decodePngToRgba(pngBuf);
  return Boolean(decoded && decoded.h === 110 && isTopRowOpaque(decoded.rgba, decoded.w));
}

function alignVerticalBob(
  baseRgba: Uint8Array,
  baseW: number,
  baseH: number,
  bm: SwfBitmap,
  destX: number,
  nominalY: number,
  flipX: boolean
): number {
  if (nominalY >= 0) return nominalY;
  // Compare row y=0..Math.min(4, baseH) with ±1px vertical walk bobbing
  let bestY = nominalY;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const dy of [0, -1, 1]) {
    const candY = nominalY + dy;
    let diff = 0;
    let samples = 0;
    for (let by = 0; by < Math.min(6, baseH); by++) {
      const sy = by - candY;
      if (sy < 0 || sy >= bm.h) continue;
      for (let sx = 0; sx < bm.w; sx++) {
        const bx = destX + (flipX ? bm.w - 1 - sx : sx);
        if (bx < 0 || bx >= baseW) continue;
        const si = (sy * bm.w + sx) * 4;
        const bi = (by * baseW + bx) * 4;
        const sa = bm.rgba[si + 3];
        const ba = baseRgba[bi + 3];
        if (sa === 0 && ba === 0) continue;
        samples++;
        if ((sa > 128) !== (ba > 128)) {
          diff += 4;
        } else if (sa > 128 && ba > 128) {
          diff +=
            (Math.abs(bm.rgba[si] - baseRgba[bi]) +
              Math.abs(bm.rgba[si + 1] - baseRgba[bi + 1]) +
              Math.abs(bm.rgba[si + 2] - baseRgba[bi + 2])) /
            120;
        }
      }
    }
    if (samples > 0 && diff < bestScore) {
      bestScore = diff;
      bestY = candY;
    }
  }
  return bestY;
}

export interface UncropAvatarOptions {
  figure: string;
  user: string;
  dir: number;
  headDir: number;
  action: string;
  frame: number;
  size: string;
  headonly: string;
}

interface OverlayDraw {
  destX: number;
  destY: number;
  bm: SwfBitmap;
  flipX: boolean;
  tint: [number, number, number] | null;
}

export async function uncropHabboAvatarPng(
  pngBuf: Buffer,
  opts: UncropAvatarOptions
): Promise<Buffer> {
  // Only expand full-body medium (64x110) sprites
  if (opts.headonly === '1' || opts.size !== 'm') {
    return pngBuf;
  }

  const decoded = decodePngToRgba(pngBuf);
  if (!decoded || decoded.w !== 64 || decoded.h !== 110) {
    return pngBuf;
  }

  let figure = opts.figure.trim();
  const topClipped = isTopRowOpaque(decoded.rgba, decoded.w);
  // Fast path: if row y=0 has no pixels and no figure/user needs checking, or figure has no head/hat/hair
  if (!topClipped && !figure.includes('he-') && !figure.includes('ha-') && !opts.user) {
    return pngBuf;
  }

  if (!figure && opts.user) {
    figure = await resolveUserFigure(opts.user);
  }
  if (!figure) return pngBuf;

  // Quick check if figure has any top-of-head segments worth inspecting
  const segments = figure
    .split('.')
    .map((s) => s.split('-').filter(Boolean))
    .filter((t) => t.length >= 2);
  const topSegments = segments.filter(([type]) => {
    const t = type.toLowerCase();
    return (
      t === 'he' ||
      t === 'ha' ||
      t === 'hr' ||
      t === 'mc' ||
      (topClipped && (t === 'ea' || t === 'fa' || t === 'ca' || t === 'cc'))
    );
  });
  if (topSegments.length === 0) return pngBuf;
  if (!topClipped && !topSegments.some(([type]) => type.toLowerCase() === 'he' || type.toLowerCase() === 'ha')) {
    return pngBuf;
  }

  const meta = await ensureAvatarMetadata();
  if (!meta) return pngBuf;

  const overlays: OverlayDraw[] = [];
  let minTopY = 0;

  for (const [rawType, setId, ...colors] of topSegments) {
    const stType = rawType.toLowerCase();
    const parts = meta.setParts.get(`${stType}:${setId}`) ?? [
      { type: stType, id: setId, colorable: false, colorIndex: 1 },
    ];
    const palId = meta.setTypePalettes.get(stType) ?? '';
    const palette = palId ? meta.palettes.get(palId) : undefined;

    for (const part of parts) {
      const libId = meta.figureMap.get(`${part.type}:${part.id}`);
      if (!libId) continue;
      const lib = await getSwfLib(meta.flashClientUrl, libId);
      if (!lib) continue;

      const partDir = part.type === 'mc' ? opts.dir : opts.headDir;
      const asset = getTopPartAsset(lib, part.type, part.id, partDir, opts.action, opts.frame);
      if (!asset) continue;

      const destX = asset.flipX ? 64 + asset.ox - asset.bm.w : -asset.ox;
      const nominalY = 100 - asset.oy;
      if (nominalY >= 0) continue;

      const destY = topClipped
        ? alignVerticalBob(decoded.rgba, decoded.w, decoded.h, asset.bm, destX, nominalY, asset.flipX)
        : nominalY;
      if (destY >= 0) continue;

      let tint: [number, number, number] | null = null;
      if (part.colorable && palette) {
        const cId = colors[Math.max(0, part.colorIndex - 1)] ?? colors[0];
        if (cId) {
          tint = palette.get(cId) ?? null;
        }
      }

      if (destY < minTopY) minTopY = destY;
      overlays.push({ destX, destY, bm: asset.bm, flipX: asset.flipX, tint });
    }
  }

  if (overlays.length === 0 || minTopY >= 0) {
    return pngBuf;
  }

  const padTop = Math.min(64, -minTopY);
  const outW = decoded.w;
  const outH = decoded.h + padTop;
  const outRgba = new Uint8Array(outW * outH * 4);

  // 1. Draw uncropped SWF parts (visible in 0..padTop-1 above the official 64x110 box)
  for (const ov of overlays) {
    for (let sy = 0; sy < ov.bm.h; sy++) {
      const dy = padTop + ov.destY + sy;
      if (dy < 0 || dy >= outH) continue;
      for (let sx = 0; sx < ov.bm.w; sx++) {
        const srcX = ov.flipX ? ov.bm.w - 1 - sx : sx;
        const dx = ov.destX + sx;
        if (dx < 0 || dx >= outW) continue;
        const si = (sy * ov.bm.w + srcX) * 4;
        const sa = ov.bm.rgba[si + 3];
        if (sa === 0) continue;

        let sr = ov.bm.rgba[si];
        let sg = ov.bm.rgba[si + 1];
        let sb = ov.bm.rgba[si + 2];
        if (ov.tint) {
          sr = Math.round((sr * ov.tint[0]) / 255);
          sg = Math.round((sg * ov.tint[1]) / 255);
          sb = Math.round((sb * ov.tint[2]) / 255);
        }

        const di = (dy * outW + dx) * 4;
        if (sa === 255 || outRgba[di + 3] === 0) {
          outRgba[di] = sr;
          outRgba[di + 1] = sg;
          outRgba[di + 2] = sb;
          outRgba[di + 3] = sa;
        } else {
          const inv = 255 - sa;
          outRgba[di] = Math.round((sr * sa + outRgba[di] * inv) / 255);
          outRgba[di + 1] = Math.round((sg * sa + outRgba[di + 1] * inv) / 255);
          outRgba[di + 2] = Math.round((sb * sa + outRgba[di + 2] * inv) / 255);
          outRgba[di + 3] = Math.min(255, sa + Math.round((outRgba[di + 3] * inv) / 255));
        }
      }
    }
  }

  // 2. Copy the official Habbo 64x110 PNG onto rows padTop..outH-1 so in-bounds pixels remain 100% exact
  for (let y = 0; y < decoded.h; y++) {
    const srcOff = y * decoded.w * 4;
    const dstOff = (y + padTop) * outW * 4;
    outRgba.set(decoded.rgba.subarray(srcOff, srcOff + decoded.w * 4), dstOff);
  }

  return encodeRgbaPng(outW, outH, outRgba);
}
