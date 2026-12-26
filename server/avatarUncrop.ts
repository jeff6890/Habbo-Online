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
  index: number;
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
            const index = Number(readAttr(pm[1], 'index') || '0');
            const colorIndex = Number(readAttr(pm[1], 'colorindex') || '1');
            if (pType && pId) {
              parts.push({ type: pType, id: pId, colorable: pColorable, index, colorIndex });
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

export function isLeftColOpaque(rgba: Uint8Array, w: number, h: number): boolean {
  for (let y = 0; y < h; y++) {
    if (rgba[y * w * 4 + 3] > 0) return true;
  }
  return false;
}

export function isRightColOpaque(rgba: Uint8Array, w: number, h: number): boolean {
  for (let y = 0; y < h; y++) {
    if (rgba[(y * w + (w - 1)) * 4 + 3] > 0) return true;
  }
  return false;
}

export function isPngTopClipped(pngBuf: Buffer): boolean {
  const decoded = decodePngToRgba(pngBuf);
  if (!decoded) return false;
  return (
    isTopRowOpaque(decoded.rgba, decoded.w) ||
    isLeftColOpaque(decoded.rgba, decoded.w, decoded.h) ||
    isRightColOpaque(decoded.rgba, decoded.w, decoded.h)
  );
}

function getOpaqueBounds(bm: SwfBitmap): { minX: number; maxX: number; minY: number; maxY: number } | null {
  let minX = bm.w;
  let maxX = -1;
  let minY = bm.h;
  let maxY = -1;
  for (let y = 0; y < bm.h; y++) {
    const rowOff = y * bm.w * 4;
    for (let x = 0; x < bm.w; x++) {
      if (bm.rgba[rowOff + x * 4 + 3] > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;
  return { minX, maxX, minY, maxY };
}

function blendBitmap(
  outRgba: Uint8Array,
  outW: number,
  outH: number,
  bm: SwfBitmap,
  destX: number,
  destY: number,
  flipX: boolean,
  tint: [number, number, number] | null
): void {
  for (let sy = 0; sy < bm.h; sy++) {
    const dy = destY + sy;
    if (dy < 0 || dy >= outH) continue;
    for (let sx = 0; sx < bm.w; sx++) {
      const srcX = flipX ? bm.w - 1 - sx : sx;
      const dx = destX + sx;
      if (dx < 0 || dx >= outW) continue;
      const si = (sy * bm.w + srcX) * 4;
      const sa = bm.rgba[si + 3];
      if (sa === 0) continue;

      let sr = bm.rgba[si];
      let sg = bm.rgba[si + 1];
      let sb = bm.rgba[si + 2];
      if (tint) {
        sr = Math.round((sr * tint[0]) / 255);
        sg = Math.round((sg * tint[1]) / 255);
        sb = Math.round((sb * tint[2]) / 255);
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
  order: number;
}

const HEAD_PART_TYPES = new Set(['hd', 'hr', 'ha', 'he', 'ea', 'fa']);

function resolveFigureMapLib(
  meta: AvatarMetadata,
  partType: string,
  setType: string,
  partId: string
): string | undefined {
  return meta.figureMap.get(`${partType}:${partId}`) ?? meta.figureMap.get(`${setType}:${partId}`);
}

export async function getValidFigureSetKeys(): Promise<Set<string> | null> {
  const meta = await ensureAvatarMetadata();
  if (!meta) return null;
  const valid = new Set<string>();
  for (const [key, parts] of meta.setParts.entries()) {
    const colon = key.indexOf(':');
    if (colon <= 0) continue;
    const stType = key.slice(0, colon);
    for (const p of parts) {
      if (resolveFigureMapLib(meta, p.type, stType, p.id)) {
        valid.add(key);
        break;
      }
    }
  }
  return valid;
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
  const leftClipped = isLeftColOpaque(decoded.rgba, decoded.w, decoded.h);
  const rightClipped = isRightColOpaque(decoded.rgba, decoded.w, decoded.h);
  const anyClipped = topClipped || leftClipped || rightClipped;

  if (!anyClipped && !figure.includes('he-') && !figure.includes('ha-') && !figure.includes('mc-') && !opts.user) {
    return pngBuf;
  }

  if (!figure && opts.user) {
    figure = await resolveUserFigure(opts.user);
  }
  if (!figure) return pngBuf;

  const segments = figure
    .split('.')
    .map((s) => s.split('-').filter(Boolean))
    .filter((t) => t.length >= 2);

  const candidateSegments = segments.filter(([type]) => {
    const t = type.toLowerCase();
    if (t === 'he' || t === 'ha' || t === 'hr' || t === 'mc') return true;
    if (anyClipped && (t === 'ea' || t === 'fa' || t === 'ca' || t === 'cc' || t === 'cp' || t === 'ch' || t === 'wa' || t === 'pt' || t === 'lg' || t === 'sh')) {
      return true;
    }
    return false;
  });
  if (candidateSegments.length === 0) return pngBuf;
  if (!anyClipped && !candidateSegments.some(([type]) => {
    const t = type.toLowerCase();
    return t === 'he' || t === 'ha' || t === 'mc';
  })) {
    return pngBuf;
  }

  const meta = await ensureAvatarMetadata();
  if (!meta) return pngBuf;

  const underlays: OverlayDraw[] = [];
  const mcrOverlays: OverlayDraw[] = [];
  const mcTopDomeDraws: OverlayDraw[] = [];
  let minTopY = 0;
  let minLeftX = 0;
  let maxRightX = decoded.w - 1;

  for (const [rawType, setId, ...colors] of candidateSegments) {
    const stType = rawType.toLowerCase();
    const parts = meta.setParts.get(`${stType}:${setId}`) ?? [
      { type: stType, id: setId, colorable: false, index: 0, colorIndex: 1 },
    ];
    const palId = meta.setTypePalettes.get(stType) ?? '';
    const palette = palId ? meta.palettes.get(palId) : undefined;
    const partDir = HEAD_PART_TYPES.has(stType) ? opts.headDir : opts.dir;

    for (const part of parts) {
      const libId = resolveFigureMapLib(meta, part.type, stType, part.id);
      if (!libId) continue;
      const lib = await getSwfLib(meta.flashClientUrl, libId);
      if (!lib) continue;

      const asset = getTopPartAsset(lib, part.type, part.id, partDir, opts.action, opts.frame);
      if (!asset) continue;
      if (asset.bm.w <= 1 && asset.bm.h <= 1) continue;

      const bounds = getOpaqueBounds(asset.bm);
      if (!bounds) continue;

      const destX = asset.flipX ? 64 + asset.ox - asset.bm.w : -asset.ox;
      const nominalY = 100 - asset.oy;
      const oxMin = asset.flipX ? asset.bm.w - 1 - bounds.maxX : bounds.minX;
      const oxMax = asset.flipX ? asset.bm.w - 1 - bounds.minX : bounds.maxX;
      const partLeft = destX + oxMin;
      const partRight = destX + oxMax;

      // Align vertical walk bobbing only when clipped at the top edge
      const destY = topClipped && nominalY < 0
        ? alignVerticalBob(decoded.rgba, decoded.w, decoded.h, asset.bm, destX, nominalY, asset.flipX)
        : nominalY;

      // Recompute opaque extent after any bob alignment
      const alignedPartTop = destY + bounds.minY;

      const overflowsTop = alignedPartTop < 0;
      const overflowsLeft = partLeft < 0;
      const overflowsRight = partRight >= decoded.w;
      const isMcrOverlay = stType === 'mc' && part.type === 'mcr';
      const isMcFrontDome = stType === 'mc' && part.type === 'mc' && partDir === 3;
      if (!overflowsTop && !overflowsLeft && !overflowsRight && !isMcrOverlay && !isMcFrontDome) continue;

      let tint: [number, number, number] | null = null;
      if (part.colorable && palette) {
        const cId = colors[Math.max(0, part.colorIndex - 1)] ?? colors[0];
        if (cId) {
          tint = palette.get(cId) ?? null;
        }
      }

      if (alignedPartTop < minTopY) minTopY = alignedPartTop;
      if (partLeft < minLeftX) minLeftX = partLeft;
      if (partRight > maxRightX) maxRightX = partRight;

      const drawEntry: OverlayDraw = {
        destX,
        destY,
        bm: asset.bm,
        flipX: asset.flipX,
        tint,
        order: part.index * 10 + (part.type === 'mcr' ? 2 : part.type === 'mcl' ? 0 : 1),
      };

      if (isMcrOverlay) {
        mcrOverlays.push(drawEntry);
      } else {
        if (overflowsTop || overflowsLeft || overflowsRight) {
          underlays.push(drawEntry);
        }
        if (isMcFrontDome) {
          mcTopDomeDraws.push(drawEntry);
        }
      }
    }
  }

  const padTop = Math.min(64, Math.max(0, -minTopY));
  const padLeftRaw = Math.min(48, Math.max(0, -minLeftX));
  const padRightRaw = Math.min(48, Math.max(0, maxRightX - (decoded.w - 1)));
  // Pad symmetrically on left & right so the 64x110 avatar stays centered at outW / 2
  const padX = Math.max(padLeftRaw, padRightRaw);

  if (underlays.length === 0 && mcrOverlays.length === 0 && mcTopDomeDraws.length === 0) {
    return pngBuf;
  }

  underlays.sort((a, b) => a.order - b.order);
  mcrOverlays.sort((a, b) => a.order - b.order);

  const outW = decoded.w + padX * 2;
  const outH = decoded.h + padTop;
  const outRgba = new Uint8Array(outW * outH * 4);

  // 1. Draw uncropped underlay SWF parts across the expanded canvas
  for (const ov of underlays) {
    blendBitmap(outRgba, outW, outH, ov.bm, padX + ov.destX, padTop + ov.destY, ov.flipX, ov.tint);
  }

  // 2. Copy the official Habbo 64x110 PNG onto a working buffer and clip any tall hair/afro
  // pixels poking strictly above the outer canopy ridge of an umbrella (mc / mcr)
  const baseWork = new Uint8Array(decoded.rgba);
  const domeSources = mcrOverlays.length > 0 && mcTopDomeDraws.length === 0
    ? mcrOverlays
    : mcTopDomeDraws;

  if (domeSources.length > 0) {
    const canopyTopByX = new Int32Array(decoded.w);
    canopyTopByX.fill(10000);
    // Ignore lower handle pieces (y >= 52 for mcr, y >= 38 for front-center mc)
    const maxYCutoff = domeSources === mcTopDomeDraws ? 38 : 52;
    for (const ov of domeSources) {
      const bm = ov.bm;
      for (let sy = 0; sy < bm.h; sy++) {
        const baseY = ov.destY + sy;
        if (baseY >= maxYCutoff) continue;
        for (let sx = 0; sx < bm.w; sx++) {
          const srcX = ov.flipX ? bm.w - 1 - sx : sx;
          if (bm.rgba[(sy * bm.w + srcX) * 4 + 3] < 128) continue;
          const baseX = ov.destX + sx;
          if (baseX < 0 || baseX >= decoded.w) continue;
          if (baseY < canopyTopByX[baseX]) {
            canopyTopByX[baseX] = baseY;
          }
        }
      }
    }
    for (let x = 0; x < decoded.w; x++) {
      const limitY = canopyTopByX[x];
      if (limitY === 10000) continue;
      const clearEnd = Math.min(decoded.h, Math.max(0, limitY));
      for (let y = 0; y < clearEnd; y++) {
        const off = (y * decoded.w + x) * 4;
        baseWork[off] = 0;
        baseWork[off + 1] = 0;
        baseWork[off + 2] = 0;
        baseWork[off + 3] = 0;
      }
    }
  }

  for (let y = 0; y < decoded.h; y++) {
    const srcOff = y * decoded.w * 4;
    const dstOff = ((y + padTop) * outW + padX) * 4;
    for (let x = 0; x < decoded.w; x++) {
      const si = srcOff + x * 4;
      const sa = baseWork[si + 3];
      if (sa === 0) continue;
      const di = dstOff + x * 4;
      if (sa === 255 || outRgba[di + 3] === 0) {
        outRgba[di] = baseWork[si];
        outRgba[di + 1] = baseWork[si + 1];
        outRgba[di + 2] = baseWork[si + 2];
        outRgba[di + 3] = sa;
      } else {
        const inv = 255 - sa;
        outRgba[di] = Math.round((baseWork[si] * sa + outRgba[di] * inv) / 255);
        outRgba[di + 1] = Math.round((baseWork[si + 1] * sa + outRgba[di + 1] * inv) / 255);
        outRgba[di + 2] = Math.round((baseWork[si + 2] * sa + outRgba[di + 2] * inv) / 255);
        outRgba[di + 3] = Math.min(255, sa + Math.round((outRgba[di + 3] * inv) / 255));
      }
    }
  }

  // 3. Draw official Habbo mcr outer-canopy / handle-front layers OVER the base avatar
  // so the avatar is properly covered behind (d=0/6) and tucked under the canopy rim (d=1/2/4/5)
  for (const ov of mcrOverlays) {
    blendBitmap(outRgba, outW, outH, ov.bm, padX + ov.destX, padTop + ov.destY, ov.flipX, ov.tint);
  }

  return encodeRgbaPng(outW, outH, outRgba);
}

const clothingIconCache = new Map<string, Buffer>();
const clothingIconInFlight = new Map<string, Promise<Buffer | null>>();
const MAX_CLOTHING_ICON_CACHE = 1500;

export async function renderStandaloneClothingIcon(
  setType: string,
  setId: string,
  colorIds: string[] = []
): Promise<Buffer | null> {
  const stType = setType.trim().toLowerCase();
  const cleanId = setId.trim();
  if (!stType || !cleanId) return null;

  const cleanColors = colorIds.map((c) => c.trim()).filter((c) => /^\d+$/.test(c));
  const cacheKey = `${stType}:${cleanId}:${cleanColors.join('-')}`;
  const cached = clothingIconCache.get(cacheKey);
  if (cached) {
    clothingIconCache.delete(cacheKey);
    clothingIconCache.set(cacheKey, cached);
    return cached;
  }
  const existing = clothingIconInFlight.get(cacheKey);
  if (existing) return existing;

  const task = (async () => {
    try {
      const meta = await ensureAvatarMetadata();
      if (!meta) return null;

      const rawParts = meta.setParts.get(`${stType}:${cleanId}`);
      if (!rawParts || rawParts.length === 0) return null;

      // For Face ('hd') items, render head + eyes + face markings (exclude body/limbs)
      const parts = stType === 'hd'
        ? rawParts.filter((p) => p.type === 'hd' || p.type === 'ey' || p.type === 'fc')
        : rawParts;
      if (parts.length === 0) return null;

      const palId = meta.setTypePalettes.get(stType) ?? '';
      const palette = palId ? meta.palettes.get(palId) : undefined;
      const defaultColor = palette ? palette.values().next().value ?? null : null;

      const sortedParts = [...parts].sort((a, b) => a.index - b.index);
      const draws: Array<{ destX: number; destY: number; bm: SwfBitmap; flipX: boolean; tint: [number, number, number] | null; minX: number; maxX: number; minY: number; maxY: number }> = [];

      // Preferred front-facing directions for standalone item previews
      const candidateDirs = stType === 'hr' || stType === 'ha' || stType === 'he' || stType === 'ea' || stType === 'fa' || stType === 'hd'
        ? [2, 3, 1, 0, 7]
        : [2, 3, 1, 0, 7];

      let chosenDir = -1;
      for (const d of candidateDirs) {
        for (const part of sortedParts) {
          const libId = resolveFigureMapLib(meta, part.type, stType, part.id);
          if (!libId) continue;
          const lib = await getSwfLib(meta.flashClientUrl, libId);
          if (!lib) continue;
          const asset = getTopPartAsset(lib, part.type, part.id, d, 'std', 0);
          if (asset && asset.bm.w > 1 && asset.bm.h > 1) {
            chosenDir = d;
            break;
          }
        }
        if (chosenDir >= 0) break;
      }
      if (chosenDir < 0) return null;

      let canvasMinX = Number.POSITIVE_INFINITY;
      let canvasMinY = Number.POSITIVE_INFINITY;
      let canvasMaxX = Number.NEGATIVE_INFINITY;
      let canvasMaxY = Number.NEGATIVE_INFINITY;

      for (const part of sortedParts) {
        const libId = resolveFigureMapLib(meta, part.type, stType, part.id);
        if (!libId) continue;
        const lib = await getSwfLib(meta.flashClientUrl, libId);
        if (!lib) continue;
        const asset = getTopPartAsset(lib, part.type, part.id, chosenDir, 'std', 0);
        if (!asset || (asset.bm.w <= 1 && asset.bm.h <= 1)) continue;

        const bounds = getOpaqueBounds(asset.bm);
        if (!bounds) continue;

        const destX = asset.flipX ? 64 + asset.ox - asset.bm.w : -asset.ox;
        const destY = 100 - asset.oy;
        const oxMin = asset.flipX ? asset.bm.w - 1 - bounds.maxX : bounds.minX;
        const oxMax = asset.flipX ? asset.bm.w - 1 - bounds.minX : bounds.maxX;
        const partMinX = destX + oxMin;
        const partMaxX = destX + oxMax;
        const partMinY = destY + bounds.minY;
        const partMaxY = destY + bounds.maxY;

        let tint: [number, number, number] | null = null;
        if (part.colorable && palette) {
          const cId = cleanColors[Math.max(0, part.colorIndex - 1)] ?? cleanColors[0];
          tint = (cId ? palette.get(cId) : undefined) ?? defaultColor;
        }

        if (partMinX < canvasMinX) canvasMinX = partMinX;
        if (partMinY < canvasMinY) canvasMinY = partMinY;
        if (partMaxX > canvasMaxX) canvasMaxX = partMaxX;
        if (partMaxY > canvasMaxY) canvasMaxY = partMaxY;

        draws.push({
          destX,
          destY,
          bm: asset.bm,
          flipX: asset.flipX,
          tint,
          minX: partMinX,
          maxX: partMaxX,
          minY: partMinY,
          maxY: partMaxY,
        });
      }

      if (draws.length === 0 || !Number.isFinite(canvasMinX)) return null;

      const pad = 2;
      const outW = Math.max(1, Math.min(256, canvasMaxX - canvasMinX + 1 + pad * 2));
      const outH = Math.max(1, Math.min(256, canvasMaxY - canvasMinY + 1 + pad * 2));
      const outRgba = new Uint8Array(outW * outH * 4);

      for (const dr of draws) {
        blendBitmap(
          outRgba,
          outW,
          outH,
          dr.bm,
          dr.destX - canvasMinX + pad,
          dr.destY - canvasMinY + pad,
          dr.flipX,
          dr.tint
        );
      }

      const png = encodeRgbaPng(outW, outH, outRgba);
      if (clothingIconCache.size >= MAX_CLOTHING_ICON_CACHE) {
        const oldest = clothingIconCache.keys().next().value;
        if (oldest) clothingIconCache.delete(oldest);
      }
      clothingIconCache.set(cacheKey, png);
      return png;
    } catch {
      return null;
    } finally {
      clothingIconInFlight.delete(cacheKey);
    }
  })();

  clothingIconInFlight.set(cacheKey, task);
  return task;
}
