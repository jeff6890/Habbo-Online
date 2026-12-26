import zlib from 'node:zlib';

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

export interface FurniSpriteBundle {
  classname: string;
  revision: number;
  directions: number[];
  stateCount: number;
  frames: Record<string, FurniSpriteFrameInfo>;
  animations: Record<string, FurniAnimMeta>;
  transitions: Record<string, number>;
  pngBuffers: Map<string, Buffer>;
  basePngBuffers: Map<string, Buffer>;
  glowPngBuffers: Map<string, Buffer>;
  backPngBuffers: Map<string, Buffer>;
  frontPngBuffers: Map<string, Buffer>;
  bandPngBuffers: Map<string, Map<number, Buffer>>;
}

interface RawFurniEntry {
  id?: number;
  classname?: string;
  revision?: number;
  category?: string;
  furniline?: string;
  name?: string;
  description?: string;
  xdim?: number;
  ydim?: number;
  cansiton?: boolean;
  canlayon?: boolean;
  canstandon?: boolean;
  height?: number;
  rare?: boolean;
  customparams?: string;
}

const FURNIDATA_TTL_MS = 6 * 60 * 60 * 1000;
let cachedCatalog: FurniCatalogItem[] | null = null;
let cachedByClass = new Map<string, FurniCatalogItem>();
let cachedClothingNames = new Map<string, string>();
let cachedClothingIcons = new Map<string, string>();
let cachedAt = 0;
let catalogInFlight: Promise<FurniCatalogItem[]> | null = null;

const spriteBundleCache = new Map<string, FurniSpriteBundle>();
const spriteBundleInFlight = new Map<string, Promise<FurniSpriteBundle>>();
const MAX_SPRITE_CACHE = 350;

// Precompute CRC32 table for pure-Node PNG encoding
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
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodeRgbaToPng(width: number, height: number, rgba: Uint8Array): Buffer {
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const rowOff = y * stride;
    raw[rowOff] = 0; // Filter type 0 (None)
    const srcOff = y * width * 4;
    raw.set(rgba.subarray(srcOff, srcOff + width * 4), rowOff + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 6 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', compressed), pngChunk('IEND', Buffer.alloc(0))]);
}

function buildIconUrl(classname: string, revision: number): string {
  const base = classname.split('*')[0];
  if (revision > 0) {
    return `https://images.habbo.com/dcr/hof_furni/${revision}/${encodeURIComponent(base)}_icon.png`;
  }
  return `https://images.habbo.com/dcr/hof_furni/0/${encodeURIComponent(base)}_icon.png`;
}

function cleanDisplayName(rawName: string | undefined, classname: string): string {
  if (!rawName || rawName.endsWith(' name')) {
    return classname
      .split('*')[0]
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (m) => m.toUpperCase());
  }
  return rawName;
}

export async function getFurniCatalog(): Promise<FurniCatalogItem[]> {
  const now = Date.now();
  if (cachedCatalog && now - cachedAt < FURNIDATA_TTL_MS) {
    return cachedCatalog;
  }
  if (catalogInFlight) {
    return catalogInFlight;
  }

  catalogInFlight = (async () => {
    const res = await fetch('https://www.habbo.com/gamedata/furnidata_json/1', {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`Habbo furnidata HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      roomitemtypes?: { furnitype?: RawFurniEntry[] };
      wallitemtypes?: { furnitype?: RawFurniEntry[] };
    };

    const items: FurniCatalogItem[] = [];
    const byClass = new Map<string, FurniCatalogItem>();
    const clothingNames = new Map<string, string>();
    const clothingIcons = new Map<string, string>();
    const floorRaw = json.roomitemtypes?.furnitype ?? [];

    for (const r of floorRaw) {
      if (!r.classname) continue;
      const displayName = cleanDisplayName(r.name, r.classname);
      const iconUrl = buildIconUrl(r.classname, Number(r.revision || 0));
      if (
        r.customparams &&
        /(^|_)cloth(ing)?(_|$)/i.test(r.classname) &&
        !/^test_/i.test(r.classname)
      ) {
        for (const rawId of String(r.customparams).split(',')) {
          const id = rawId.trim();
          if (id && /^\d+$/.test(id)) {
            if (!clothingNames.has(id)) clothingNames.set(id, displayName);
            if (!clothingIcons.has(id)) clothingIcons.set(id, iconUrl);
          }
        }
      }
      const item: FurniCatalogItem = {
        id: Number(r.id || 0),
        classname: r.classname,
        revision: Number(r.revision || 0),
        category: (r.category || 'other').toLowerCase(),
        furniline: (r.furniline || '').toLowerCase(),
        name: displayName,
        description: r.description && !r.description.endsWith(' desc') ? r.description : '',
        xdim: Math.max(1, Number(r.xdim || 1)),
        ydim: Math.max(1, Number(r.ydim || 1)),
        canSit: Boolean(r.cansiton),
        canLay: Boolean(r.canlayon),
        canStand: Boolean(r.canstandon),
        height: typeof r.height === 'number' && Number.isFinite(r.height) ? Math.max(0, r.height) : 0,
        rare: Boolean(r.rare),
        isWall: false,
        iconUrl: buildIconUrl(r.classname, Number(r.revision || 0)),
      };
      items.push(item);
      if (!byClass.has(item.classname)) {
        byClass.set(item.classname, item);
      }
    }

    cachedCatalog = items;
    cachedByClass = byClass;
    cachedClothingNames = clothingNames;
    cachedClothingIcons = clothingIcons;
    cachedAt = Date.now();
    return items;
  })().finally(() => {
    catalogInFlight = null;
  });

  return catalogInFlight;
}

export async function getClothingNameMap(): Promise<Map<string, string>> {
  await getFurniCatalog();
  return cachedClothingNames;
}

export async function getClothingIconMap(): Promise<Map<string, string>> {
  await getFurniCatalog();
  return cachedClothingIcons;
}

export async function findFurniByClassname(classname: string): Promise<FurniCatalogItem | null> {
  await getFurniCatalog();
  return cachedByClass.get(classname) ?? null;
}

export async function queryFurniCatalog(params: {
  search?: string;
  category?: string;
  sort?: string;
  offset?: number;
  limit?: number;
}): Promise<{ total: number; items: FurniCatalogItem[] }> {
  const all = await getFurniCatalog();
  const search = (params.search ?? '').trim().toLowerCase();
  const category = (params.category ?? 'all').trim().toLowerCase();
  const sort = params.sort === 'classic' ? 'classic' : 'newest';
  const offset = Math.max(0, Number(params.offset || 0));
  const limit = Math.min(80, Math.max(1, Number(params.limit || 48)));

  let filtered = all.filter((item) => {
    if (category === 'seats' && !item.canSit && item.category !== 'chair' && item.category !== 'sofa') {
      return false;
    } else if (category === 'beds' && !item.canLay && item.category !== 'bed') {
      return false;
    } else if (category === 'rugs' && !item.canStand && item.category !== 'rug') {
      return false;
    } else if (category === 'lights' && item.category !== 'lamp' && !item.classname.includes('lamp') && !item.classname.includes('light')) {
      return false;
    } else if (category === 'tables' && item.category !== 'table' && !item.classname.includes('table')) {
      return false;
    } else if (category === 'plants' && !item.classname.includes('plant') && !item.classname.includes('tree') && !item.classname.includes('flower')) {
      return false;
    } else if (category === 'shelves' && item.category !== 'shelf' && !item.classname.includes('shelf') && !item.classname.includes('shelves')) {
      return false;
    } else if (category === 'rares' && !item.rare && !item.classname.includes('_r2') && !item.classname.includes('ltd')) {
      return false;
    }

    if (search) {
      return (
        item.name.toLowerCase().includes(search) ||
        item.classname.toLowerCase().includes(search) ||
        item.furniline.includes(search)
      );
    }
    return true;
  });

  if (sort === 'newest') {
    filtered = [...filtered].sort((a, b) => b.id - a.id);
  } else {
    filtered = [...filtered].sort((a, b) => a.id - b.id);
  }

  return {
    total: filtered.length,
    items: filtered.slice(offset, offset + limit),
  };
}

// --- SWF Sprite Extractor for Official Isometric Habbo Furni ---

interface SwfBitmap {
  width: number;
  height: number;
  rgba: Uint8Array;
}

interface AssetMeta {
  name: string;
  x: number;
  y: number;
  flipH: boolean;
  source?: string;
}

function readAttr(attrs: string, name: string): string {
  const m = attrs.match(new RegExp(`\\b${name}="([^"]*)"`, 'i'));
  return m ? m[1] : '';
}

function decodeLossless2(tagData: Buffer): SwfBitmap | null {
  if (tagData.length < 8) return null;
  const fmt = tagData[2];
  const width = tagData.readUInt16LE(3);
  const height = tagData.readUInt16LE(5);
  if (width <= 0 || height <= 0 || width > 1024 || height > 1024) return null;

  if (fmt === 5) {
    const raw = zlib.inflateSync(tagData.subarray(7));
    if (raw.length < width * height * 4) return null;
    const rgba = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      const s = i * 4;
      const a = raw[s];
      if (a === 0) {
        rgba[s] = 0;
        rgba[s + 1] = 0;
        rgba[s + 2] = 0;
        rgba[s + 3] = 0;
      } else if (a === 255) {
        rgba[s] = raw[s + 1];
        rgba[s + 1] = raw[s + 2];
        rgba[s + 2] = raw[s + 3];
        rgba[s + 3] = 255;
      } else {
        rgba[s] = Math.min(255, Math.round((raw[s + 1] * 255) / a));
        rgba[s + 1] = Math.min(255, Math.round((raw[s + 2] * 255) / a));
        rgba[s + 2] = Math.min(255, Math.round((raw[s + 3] * 255) / a));
        rgba[s + 3] = a;
      }
    }
    return { width, height, rgba };
  }

  if (fmt === 3) {
    const tableSize = tagData[7] + 1;
    const raw = zlib.inflateSync(tagData.subarray(8));
    const paletteLen = tableSize * 4;
    if (raw.length < paletteLen) return null;
    const stride = (width + 3) & ~3;
    const rgba = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = raw[paletteLen + y * stride + x];
        const pOff = idx * 4;
        const dOff = (y * width + x) * 4;
        const a = raw[pOff + 3];
        rgba[dOff] = a > 0 ? Math.min(255, Math.round((raw[pOff] * 255) / a)) : 0;
        rgba[dOff + 1] = a > 0 ? Math.min(255, Math.round((raw[pOff + 1] * 255) / a)) : 0;
        rgba[dOff + 2] = a > 0 ? Math.min(255, Math.round((raw[pOff + 2] * 255) / a)) : 0;
        rgba[dOff + 3] = a;
      }
    }
    return { width, height, rgba };
  }

  return null;
}

function parseSwfBundle(classname: string, revision: number, rawSwf: Buffer): FurniSpriteBundle {
  const sig = rawSwf.subarray(0, 3).toString('ascii');
  const body = sig === 'CWS' ? zlib.inflateSync(rawSwf.subarray(8)) : rawSwf.subarray(8);
  const nbits = body[0] >> 3;
  let off = Math.ceil((5 + nbits * 4) / 8) + 4;

  const symbols = new Map<number, string>();
  const bitmapsById = new Map<number, SwfBitmap>();
  const binariesById = new Map<number, string>();

  while (off + 2 <= body.length) {
    const c = body.readUInt16LE(off);
    off += 2;
    const code = c >> 6;
    let len = c & 0x3f;
    if (len === 0x3f) {
      if (off + 4 > body.length) break;
      len = body.readInt32LE(off);
      off += 4;
    }
    if (off + len > body.length) break;
    const data = body.subarray(off, off + len);
    off += len;
    if (code === 0) break;

    if (code === 76 && data.length >= 2) {
      const count = data.readUInt16LE(0);
      let p = 2;
      for (let i = 0; i < count && p + 2 < data.length; i++) {
        const id = data.readUInt16LE(p);
        p += 2;
        const zero = data.indexOf(0, p);
        if (zero < 0) break;
        symbols.set(id, data.subarray(p, zero).toString('utf8'));
        p = zero + 1;
      }
    } else if (code === 36 && data.length >= 7) {
      const id = data.readUInt16LE(0);
      try {
        const bmp = decodeLossless2(data);
        if (bmp) bitmapsById.set(id, bmp);
      } catch {
        // Skip malformed bitmap
      }
    } else if (code === 87 && data.length > 6) {
      const id = data.readUInt16LE(0);
      binariesById.set(id, data.subarray(6).toString('utf8'));
    }
  }

  const baseName = classname.split('*')[0];
  const bitmapsByAssetName = new Map<string, SwfBitmap>();
  let assetsXml = '';
  let visXml = '';

  for (const [id, symName] of symbols.entries()) {
    if (symName.endsWith('_assets')) {
      assetsXml = binariesById.get(id) ?? '';
    } else if (symName.endsWith('_visualization')) {
      visXml = binariesById.get(id) ?? '';
    }
    const bmp = bitmapsById.get(id);
    if (bmp) {
      // Symbol names look like "<base>_<base>_64_a_0_0"
      const prefix = `${baseName}_`;
      const stripped = symName.startsWith(prefix) ? symName.slice(prefix.length) : symName;
      bitmapsByAssetName.set(stripped, bmp);
      bitmapsByAssetName.set(symName, bmp);
    }
  }

  // Parse <assets>
  const assetMap = new Map<string, AssetMeta>();
  const assetRe = /<asset\s+([^>]+)\/?>/gi;
  let am: RegExpExecArray | null;
  while ((am = assetRe.exec(assetsXml)) !== null) {
    const attrs = am[1];
    const name = readAttr(attrs, 'name');
    if (!name) continue;
    assetMap.set(name, {
      name,
      x: Number(readAttr(attrs, 'x') || '0'),
      y: Number(readAttr(attrs, 'y') || '0'),
      flipH: readAttr(attrs, 'flipH') === '1',
      source: readAttr(attrs, 'source') || undefined,
    });
  }

  // Parse directions & layerCount & animations from <visualization size="64">
  const directionsSet = new Set<number>();
  let layerCount = 1;
  let stateCount = 1;
  const layerInk = new Map<number, string>();
  const layerZ = new Map<number, number>();
  const dirLayerZ = new Map<number, Map<number, number>>();

  const layerInvisible = new Set<number>();
  interface ParsedAnimLayer {
    frameRepeat: number;
    loopCount: number;
    frames: number[];
  }
  interface ParsedAnim {
    id: number;
    transitionTo?: number;
    layers: Map<number, ParsedAnimLayer>;
  }
  const parsedAnims = new Map<number, ParsedAnim>();
  const animations: Record<string, FurniAnimMeta> = {};
  const transitions: Record<string, number> = {};

  const vis64Match = visXml.match(/<visualization\s+[^>]*size="64"[^>]*>([\s\S]*?)<\/visualization>/i);
  if (vis64Match) {
    const visBlock = vis64Match[1];
    const headerMatch = vis64Match[0].match(/layerCount="(\d+)"/i);
    if (headerMatch) {
      layerCount = Math.min(10, Math.max(1, Number(headerMatch[1])));
    }

    const baseLayersBlockMatch = visBlock.match(/<layers>([\s\S]*?)<\/layers>/i);
    if (baseLayersBlockMatch) {
      const layerRe = /<layer\s+([^>]+)\/?>/gi;
      let lm: RegExpExecArray | null;
      while ((lm = layerRe.exec(baseLayersBlockMatch[1])) !== null) {
        const lid = Number(readAttr(lm[1], 'id') || '0');
        const ink = readAttr(lm[1], 'ink').toUpperCase();
        if (ink) layerInk.set(lid, ink);
        const zStr = readAttr(lm[1], 'z');
        if (zStr) layerZ.set(lid, Number(zStr) || 0);
        const tag = readAttr(lm[1], 'tag').toLowerCase();
        if (tag === 'invisible') layerInvisible.add(lid);
      }
    }

    const dirBlockRe = /<direction\s+id="(\d+)"(?:\s*\/>|>([\s\S]*?)<\/direction>)/gi;
    let dm: RegExpExecArray | null;
    while ((dm = dirBlockRe.exec(visBlock)) !== null) {
      const did = Number(dm[1]);
      directionsSet.add(did);
      const dBody = dm[2];
      if (dBody) {
        const ovMap = new Map<number, number>();
        const dlRe = /<layer\s+([^>]+)\/?>/gi;
        let dlm: RegExpExecArray | null;
        while ((dlm = dlRe.exec(dBody)) !== null) {
          const lid = Number(readAttr(dlm[1], 'id') || '0');
          const zStr = readAttr(dlm[1], 'z');
          if (zStr) ovMap.set(lid, Number(zStr) || 0);
        }
        if (ovMap.size > 0) dirLayerZ.set(did, ovMap);
      }
    }

    const animBlockRe = /<animation\s+([^>]*?)(?:\/>|>([\s\S]*?)<\/animation>)/gi;
    let maxStateAnim = 0;
    let anm: RegExpExecArray | null;
    while ((anm = animBlockRe.exec(visBlock)) !== null) {
      const animAttrs = anm[1];
      const animBody = anm[2] ?? '';
      const aid = Number(readAttr(animAttrs, 'id') || '0');
      const transAttr = readAttr(animAttrs, 'transitionTo');
      const transitionTo = transAttr !== '' && Number.isFinite(Number(transAttr)) ? Number(transAttr) : undefined;
      const isTransition = transitionTo !== undefined || aid >= 100;
      if (!isTransition && aid > maxStateAnim) {
        maxStateAnim = aid;
      }

      const layers = new Map<number, ParsedAnimLayer>();
      const animLayerRe = /<animationLayer\s+([^>]*?)(?:\/>|>([\s\S]*?)<\/animationLayer>)/gi;
      let alm: RegExpExecArray | null;
      while ((alm = animLayerRe.exec(animBody)) !== null) {
        const lAttrs = alm[1];
        const lBody = alm[2] ?? '';
        const lid = Number(readAttr(lAttrs, 'id') || '0');
        const repAttr = readAttr(lAttrs, 'frameRepeat');
        const frameRepeat = repAttr !== '' && Number(repAttr) > 0 ? Math.max(1, Number(repAttr)) : 1;
        const loopAttr = readAttr(lAttrs, 'loopCount');
        const loopCount = loopAttr !== '' && Number.isFinite(Number(loopAttr)) ? Number(loopAttr) : -1;

        const seqMatch = lBody.match(/<frameSequence>([\s\S]*?)<\/frameSequence>/i);
        const seqFrames: number[] = [];
        if (seqMatch) {
          const frameRe = /<frame\s+[^>]*id="(\d+)"[^>]*\/?>/gi;
          let fm: RegExpExecArray | null;
          while ((fm = frameRe.exec(seqMatch[1])) !== null) {
            seqFrames.push(Number(fm[1]));
          }
        }
        layers.set(lid, { frameRepeat, loopCount, frames: seqFrames });
      }

      parsedAnims.set(aid, { id: aid, transitionTo, layers });
      if (transitionTo !== undefined) {
        transitions[String(transitionTo)] = aid;
      }
    }
    stateCount = Math.min(12, maxStateAnim + 1);
  }

  const isGateName = /\b(gate|door|barrier|hatch|portal)\b|gate|door/i.test(classname);
  const animIdsToRender: number[] = [];
  for (let s = 0; s < stateCount; s++) {
    animIdsToRender.push(s);
  }
  for (const [aid, pAnim] of parsedAnims.entries()) {
    if (pAnim.transitionTo !== undefined && !animIdsToRender.includes(aid)) {
      animIdsToRender.push(aid);
    }
  }

  const MAX_ANIM_FRAMES = 20;
  for (const aid of animIdsToRender) {
    const pAnim = parsedAnims.get(aid);
    if (!pAnim) {
      animations[String(aid)] = { frameCount: 1, frameMs: 120, loop: false };
      continue;
    }
    let maxLen = 1;
    let minRepeat = 99;
    let anyLoopInfinite = false;
    let anyLoopOnce = false;
    for (const [lid, lData] of pAnim.layers.entries()) {
      if (layerInvisible.has(lid)) continue;
      if (lData.frames.length > maxLen) {
        maxLen = lData.frames.length;
      }
      if (lData.frames.length > 1) {
        if (lData.frameRepeat < minRepeat) minRepeat = lData.frameRepeat;
        if (lData.loopCount === 0) anyLoopInfinite = true;
        else if (lData.loopCount >= 1) anyLoopOnce = true;
      }
    }
    const frameCount = Math.min(MAX_ANIM_FRAMES, Math.max(1, maxLen));
    const frameMs = Math.max(60, Math.min(400, (minRepeat < 99 ? minRepeat : 2) * 60));
    const isTransition = pAnim.transitionTo !== undefined;
    const loop =
      !isTransition &&
      frameCount > 1 &&
      (anyLoopInfinite || (!anyLoopOnce && !isGateName));
    animations[String(aid)] = {
      frameCount,
      frameMs,
      loop,
      ...(pAnim.transitionTo !== undefined ? { transitionTo: pAnim.transitionTo } : {}),
    };
  }

  if (directionsSet.size === 0) {
    for (const key of bitmapsByAssetName.keys()) {
      const m = key.match(/_64_[a-z]_(\d+)_0$/i);
      if (m) directionsSet.add(Number(m[1]));
    }
  }
  if (directionsSet.size === 0) {
    directionsSet.add(0);
  }

  const directions = Array.from(directionsSet).sort((a, b) => a - b);
  const frames: Record<string, FurniSpriteFrameInfo> = {};
  const pngBuffers = new Map<string, Buffer>();
  const basePngBuffers = new Map<string, Buffer>();
  const glowPngBuffers = new Map<string, Buffer>();
  const backPngBuffers = new Map<string, Buffer>();
  const frontPngBuffers = new Map<string, Buffer>();
  const bandPngBuffers = new Map<string, Map<number, Buffer>>();
  const layerLetters = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];

  const renderLayersToPng = (
    layers: {
      bmp: SwfBitmap;
      dx: number;
      dy: number;
      flipH: boolean;
      alphaMul: number;
      additive: boolean;
      z: number;
      order: number;
    }[],
    minX: number,
    minY: number,
    outW: number,
    outH: number
  ): Buffer => {
    const out = new Uint8Array(outW * outH * 4);
    for (const dl of layers) {
      const bw = dl.bmp.width;
      const bh = dl.bmp.height;
      const ox = dl.dx - minX;
      const oy = dl.dy - minY;
      for (let y = 0; y < bh; y++) {
        for (let x = 0; x < bw; x++) {
          const sx = dl.flipH ? bw - 1 - x : x;
          const sIdx = (y * bw + sx) * 4;
          const saRaw = dl.bmp.rgba[sIdx + 3];
          if (saRaw === 0) continue;
          const sa = (saRaw * dl.alphaMul) / 255;
          const sr = dl.bmp.rgba[sIdx];
          const sg = dl.bmp.rgba[sIdx + 1];
          const sb = dl.bmp.rgba[sIdx + 2];

          const dIdx = ((oy + y) * outW + (ox + x)) * 4;
          const da = out[dIdx + 3] / 255;

          if (dl.additive) {
            const addR = sr * sa;
            const addG = sg * sa;
            const addB = sb * sa;
            const lum = Math.max(addR, addG, addB);
            if (lum < 0.5) continue;
            const newA = Math.min(1, Math.max(da, lum / 255));
            const dstR = out[dIdx] * da;
            const dstG = out[dIdx + 1] * da;
            const dstB = out[dIdx + 2] * da;
            out[dIdx] = Math.min(255, Math.round((dstR + addR) / newA));
            out[dIdx + 1] = Math.min(255, Math.round((dstG + addG) / newA));
            out[dIdx + 2] = Math.min(255, Math.round((dstB + addB) / newA));
            out[dIdx + 3] = Math.round(newA * 255);
          } else {
            const outA = sa + da * (1 - sa);
            if (outA > 0) {
              out[dIdx] = Math.round((sr * sa + out[dIdx] * da * (1 - sa)) / outA);
              out[dIdx + 1] = Math.round((sg * sa + out[dIdx + 1] * da * (1 - sa)) / outA);
              out[dIdx + 2] = Math.round((sb * sa + out[dIdx + 2] * da * (1 - sa)) / outA);
              out[dIdx + 3] = Math.round(outA * 255);
            }
          }
        }
      }
    }
    return encodeRgbaToPng(outW, outH, out);
  };

  const renderGlowLayersToPng = (
    layers: {
      bmp: SwfBitmap;
      dx: number;
      dy: number;
      flipH: boolean;
      alphaMul: number;
      additive: boolean;
      z: number;
      order: number;
    }[],
    minX: number,
    minY: number,
    outW: number,
    outH: number
  ): Buffer | null => {
    const out = new Uint8Array(outW * outH * 4);
    let hasVisiblePixel = false;
    for (const dl of layers) {
      const bw = dl.bmp.width;
      const bh = dl.bmp.height;
      const ox = dl.dx - minX;
      const oy = dl.dy - minY;
      for (let y = 0; y < bh; y++) {
        for (let x = 0; x < bw; x++) {
          const sx = dl.flipH ? bw - 1 - x : x;
          const sIdx = (y * bw + sx) * 4;
          const saRaw = dl.bmp.rgba[sIdx + 3];
          if (saRaw === 0) continue;
          const sa = (saRaw * dl.alphaMul) / 255;
          const addR = Math.round(dl.bmp.rgba[sIdx] * sa);
          const addG = Math.round(dl.bmp.rgba[sIdx + 1] * sa);
          const addB = Math.round(dl.bmp.rgba[sIdx + 2] * sa);
          if (addR === 0 && addG === 0 && addB === 0) continue;
          hasVisiblePixel = true;
          const dIdx = ((oy + y) * outW + (ox + x)) * 4;
          out[dIdx] = Math.min(255, out[dIdx] + addR);
          out[dIdx + 1] = Math.min(255, out[dIdx + 1] + addG);
          out[dIdx + 2] = Math.min(255, out[dIdx + 2] + addB);
          out[dIdx + 3] = 255;
        }
      }
    }
    return hasVisiblePixel ? encodeRgbaToPng(outW, outH, out) : null;
  };

  for (const dir of directions) {
    const dirZOverrides = dirLayerZ.get(dir);
    for (const state of animIdsToRender) {
      const pAnim = parsedAnims.get(state);
      const animMeta = animations[String(state)] ?? { frameCount: 1, frameMs: 120, loop: false };
      for (let frameIdx = 0; frameIdx < animMeta.frameCount; frameIdx++) {
        // Collect layers: shadow ('sd') first, then a..layerCount sorted by z
        const drawLayers: {
          bmp: SwfBitmap;
          dx: number;
          dy: number;
          flipH: boolean;
          alphaMul: number;
          additive: boolean;
          z: number;
          order: number;
        }[] = [];

        const sdName = `${baseName}_64_sd_${dir}_0`;
        const sdMeta = assetMap.get(sdName);
        const sdSrc = sdMeta?.source ? bitmapsByAssetName.get(sdMeta.source) : bitmapsByAssetName.get(sdName);
        if (sdSrc && sdMeta) {
          drawLayers.push({
            bmp: sdSrc,
            dx: sdMeta.flipH ? sdMeta.x - sdSrc.width + 1 : -sdMeta.x,
            dy: -sdMeta.y,
            flipH: sdMeta.flipH,
            alphaMul: 0.25,
            additive: false,
            z: -1e9,
            order: -1,
          });
        }

        let visibleNonInvisibleCount = 0;
        for (let li = 0; li < layerCount; li++) {
          const letter = layerLetters[li];
          if (!letter) break;
          const isInvis = layerInvisible.has(li);
          const animLayer = pAnim?.layers.get(li);

          let meta: AssetMeta | undefined;
          let bmp: SwfBitmap | undefined;
          if (animLayer && animLayer.frames.length > 0) {
            const mappedFrame = animLayer.frames[frameIdx % animLayer.frames.length];
            const cname = `${baseName}_64_${letter}_${dir}_${mappedFrame}`;
            const m = assetMap.get(cname);
            const srcName = m?.source ?? cname;
            const b = bitmapsByAssetName.get(srcName);
            if (b) {
              meta = m ?? { name: cname, x: Math.round(b.width / 2), y: b.height - 8, flipH: false };
              bmp = b;
            }
          } else if (!animLayer) {
            const candidateNames = [
              `${baseName}_64_${letter}_${dir}_${state}`,
              `${baseName}_64_${letter}_${dir}_0`,
            ];
            for (const cname of candidateNames) {
              const m = assetMap.get(cname);
              const srcName = m?.source ?? cname;
              const b = bitmapsByAssetName.get(srcName);
              if (b) {
                meta = m ?? { name: cname, x: Math.round(b.width / 2), y: b.height - 8, flipH: false };
                bmp = b;
                break;
              }
            }
          }
          if (!bmp || !meta) continue;
          if (!isInvis) visibleNonInvisibleCount++;
          const z = dirZOverrides?.get(li) ?? layerZ.get(li) ?? 0;
          drawLayers.push({
            bmp,
            dx: meta.flipH ? meta.x - bmp.width + 1 : -meta.x,
            dy: -meta.y,
            flipH: meta.flipH,
            alphaMul: isInvis ? 0.25 : 1,
            additive: layerInk.get(li) === 'ADD',
            z,
            order: li,
          });
        }

        // Keep invisible clickable base pad when an off-state (like Fire Gate) has no other layers
        if (visibleNonInvisibleCount === 0 && drawLayers.length === 0) {
          drawLayers.push({
            bmp: {
              width: 64,
              height: 32,
              rgba: (() => {
                const buf = new Uint8Array(64 * 32 * 4);
                for (let y = 0; y < 32; y++) {
                  for (let x = 0; x < 64; x++) {
                    const dist = Math.abs(x - 32) / 30 + Math.abs(y - 16) / 15;
                    if (dist <= 1) {
                      const idx = (y * 64 + x) * 4;
                      buf[idx] = 255;
                      buf[idx + 1] = 255;
                      buf[idx + 2] = 255;
                      buf[idx + 3] = dist > 0.9 ? 110 : 32;
                    }
                  }
                }
                return buf;
              })(),
            },
            dx: -32,
            dy: -16,
            flipH: false,
            alphaMul: 1,
            additive: false,
            z: 0,
            order: 0,
          });
        }

        if (drawLayers.length === 0) continue;
        drawLayers.sort((a, b) => a.z - b.z || a.order - b.order);

        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const dl of drawLayers) {
          if (dl.dx < minX) minX = dl.dx;
          if (dl.dy < minY) minY = dl.dy;
          if (dl.dx + dl.bmp.width > maxX) maxX = dl.dx + dl.bmp.width;
          if (dl.dy + dl.bmp.height > maxY) maxY = dl.dy + dl.bmp.height;
        }

        const outW = Math.max(1, maxX - minX);
        const outH = Math.max(1, maxY - minY);
        if (outW > 512 || outH > 512) continue;

        const hasBackNonShadow = drawLayers.some((dl) => dl.order >= 0 && dl.z < 500);
        const hasFrontNonShadow = drawLayers.some((dl) => dl.order >= 0 && dl.z >= 500);
        const hasFrontLayer = hasBackNonShadow && hasFrontNonShadow;

        const additiveLayers = drawLayers.filter((dl) => dl.additive);
        const nonAdditiveLayers = drawLayers.filter((dl) => !dl.additive);
        const glowPng =
          additiveLayers.length > 0
            ? renderGlowLayersToPng(additiveLayers, minX, minY, outW, outH)
            : null;
        const hasGlowLayer = glowPng !== null;

        const bandSourceLayers = hasGlowLayer ? nonAdditiveLayers : drawLayers;
        const bandGroups = new Map<number, typeof drawLayers>();
        for (const dl of bandSourceLayers) {
          let band = 0;
          if (dl.order >= 0) {
            const slot = Math.max(0, Math.floor((dl.z + 200) / 1000));
            const relZ = dl.z - slot * 1000;
            band = slot * 10 + (relZ >= 20 ? 5 : 0);
          }
          let arr = bandGroups.get(band);
          if (!arr) {
            arr = [];
            bandGroups.set(band, arr);
          }
          arr.push(dl);
        }
        const depthBands = Array.from(bandGroups.keys()).sort((a, b) => a - b);

        const frameMetaObj: FurniSpriteFrameInfo = {
          anchorX: -minX,
          anchorY: -minY,
          width: outW,
          height: outH,
          ...(hasFrontLayer ? { hasFrontLayer: true } : {}),
          ...(hasGlowLayer ? { hasGlowLayer: true } : {}),
          ...(depthBands.length > 1 ? { depthBands } : {}),
        };
        const fullPng = renderLayersToPng(drawLayers, minX, minY, outW, outH);
        const basePng = hasGlowLayer && glowPng ? renderLayersToPng(nonAdditiveLayers, minX, minY, outW, outH) : null;
        const backPng = hasFrontLayer ? renderLayersToPng(drawLayers.filter((dl) => dl.order < 0 || dl.z < 500), minX, minY, outW, outH) : null;
        const frontPng = hasFrontLayer ? renderLayersToPng(drawLayers.filter((dl) => dl.order >= 0 && dl.z >= 500), minX, minY, outW, outH) : null;
        const bMap = depthBands.length > 1 ? new Map<number, Buffer>() : null;
        if (bMap) {
          for (const band of depthBands) {
            bMap.set(band, renderLayersToPng(bandGroups.get(band)!, minX, minY, outW, outH));
          }
        }

        const storeKeys = frameIdx === 0
          ? [`${dir}_${state}`, `${dir}_${state}_0`]
          : [`${dir}_${state}_${frameIdx}`];
        for (const key of storeKeys) {
          frames[key] = frameMetaObj;
          pngBuffers.set(key, fullPng);
          if (hasGlowLayer && glowPng && basePng) {
            glowPngBuffers.set(key, glowPng);
            basePngBuffers.set(key, basePng);
          }
          if (hasFrontLayer && backPng && frontPng) {
            backPngBuffers.set(key, backPng);
            frontPngBuffers.set(key, frontPng);
          }
          if (bMap) {
            bandPngBuffers.set(key, bMap);
          }
        }
      }
    }
  }

  return {
    classname,
    revision,
    directions,
    stateCount,
    frames,
    animations,
    transitions,
    pngBuffers,
    basePngBuffers,
    glowPngBuffers,
    backPngBuffers,
    frontPngBuffers,
    bandPngBuffers,
  };
}

export async function getFurniSpriteBundle(
  classname: string,
  revisionHint = 0
): Promise<FurniSpriteBundle> {
  const catalogItem = await findFurniByClassname(classname);
  const revision = revisionHint > 0 ? revisionHint : catalogItem?.revision ?? 0;
  const cacheKey = `${classname}@${revision}`;

  const existing = spriteBundleCache.get(cacheKey);
  if (existing) return existing;

  const inflight = spriteBundleInFlight.get(cacheKey);
  if (inflight) return inflight;

  const promise = (async () => {
    const base = classname.split('*')[0];
    const swfUrl = `https://images.habbo.com/dcr/hof_furni/${revision}/${encodeURIComponent(base)}.swf`;
    let bundle: FurniSpriteBundle | null = null;
    try {
      const res = await fetch(swfUrl);
      if (res.ok) {
        const raw = Buffer.from(await res.arrayBuffer());
        bundle = parseSwfBundle(classname, revision, raw);
      }
    } catch {
      bundle = null;
    }

    if (!bundle || Object.keys(bundle.frames).length === 0) {
      // Fallback to _icon.png so every item renders cleanly
      const iconUrl = buildIconUrl(classname, revision);
      const pngBuffers = new Map<string, Buffer>();
      const frames: Record<string, FurniSpriteFrameInfo> = {};
      try {
        const iconRes = await fetch(iconUrl);
        if (iconRes.ok) {
          const iconBuf = Buffer.from(await iconRes.arrayBuffer());
          const w = iconBuf.length >= 24 ? iconBuf.readUInt32BE(16) : 32;
          const h = iconBuf.length >= 24 ? iconBuf.readUInt32BE(20) : 32;
          frames['0_0'] = { anchorX: Math.round(w / 2), anchorY: h - 4, width: w, height: h };
          pngBuffers.set('0_0', iconBuf);
        }
      } catch {
        // Ignore
      }
      bundle = {
        classname,
        revision,
        directions: [0],
        stateCount: 1,
        frames,
        animations: {},
        transitions: {},
        pngBuffers,
        basePngBuffers: new Map<string, Buffer>(),
        glowPngBuffers: new Map<string, Buffer>(),
        backPngBuffers: new Map<string, Buffer>(),
        frontPngBuffers: new Map<string, Buffer>(),
        bandPngBuffers: new Map<string, Map<number, Buffer>>(),
      };
    }

    if (spriteBundleCache.size >= MAX_SPRITE_CACHE) {
      const oldest = spriteBundleCache.keys().next().value;
      if (oldest) spriteBundleCache.delete(oldest);
    }
    spriteBundleCache.set(cacheKey, bundle);
    return bundle;
  })().finally(() => {
    spriteBundleInFlight.delete(cacheKey);
  });

  spriteBundleInFlight.set(cacheKey, promise);
  return promise;
}
