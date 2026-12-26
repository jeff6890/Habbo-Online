import { toLocalHabboProxyUrl } from './avatarRenderer';
import type {
  HabboColorEntry,
  HabboFigureDataResponse,
  HabboSetEntry,
  HabboSetTypeEntry,
} from './types';

export interface FigurePart {
  type: string;
  id: string;
  colors: string[];
}

export const DEFAULT_HABBO_FIGURE = 'hr-100-61.hd-180-1.ch-210-66.lg-270-82.sh-290-80';

export const WARDROBE_CATEGORIES: ReadonlyArray<{
  type: string;
  label: string;
  cropClass: string;
}> = [
  { type: 'hd', label: 'Face', cropClass: 'crop-head' },
  { type: 'hr', label: 'Hair', cropClass: 'crop-head' },
  { type: 'ha', label: 'Hats', cropClass: 'crop-head' },
  { type: 'he', label: 'Head', cropClass: 'crop-head' },
  { type: 'ea', label: 'Eyes', cropClass: 'crop-head' },
  { type: 'fa', label: 'Mask', cropClass: 'crop-head' },
  { type: 'ch', label: 'Tops', cropClass: 'crop-torso' },
  { type: 'cc', label: 'Coats', cropClass: 'crop-torso' },
  { type: 'ca', label: 'Chest', cropClass: 'crop-torso' },
  { type: 'cp', label: 'Print', cropClass: 'crop-torso' },
  { type: 'lg', label: 'Pants', cropClass: 'crop-legs' },
  { type: 'wa', label: 'Belts', cropClass: 'crop-legs' },
  { type: 'sh', label: 'Shoes', cropClass: 'crop-shoes' },
  { type: 'pt', label: 'Costume', cropClass: 'crop-body' },
  { type: 'mc', label: 'Misc', cropClass: 'crop-body' },
];

export function parseFigureString(figure: string): Map<string, FigurePart> {
  const map = new Map<string, FigurePart>();
  const trimmed = figure.trim();
  if (!trimmed) return map;
  for (const segment of trimmed.split('.')) {
    const tokens = segment.split('-').filter(Boolean);
    if (tokens.length < 2) continue;
    const [type, id, ...colors] = tokens;
    map.set(type.toLowerCase(), {
      type: type.toLowerCase(),
      id,
      colors: colors.slice(0, 2),
    });
  }
  return map;
}

export function serializeFigureParts(parts: Map<string, FigurePart>): string {
  const order = WARDROBE_CATEGORIES.map((c) => c.type);
  const segments: string[] = [];
  for (const type of order) {
    const p = parts.get(type);
    if (!p) continue;
    if (p.colors.length > 0) {
      segments.push(`${p.type}-${p.id}-${p.colors.join('-')}`);
    } else {
      segments.push(`${p.type}-${p.id}`);
    }
  }
  // Preserve any unknown part types if imported
  for (const [type, p] of parts.entries()) {
    if (order.includes(type)) continue;
    if (p.colors.length > 0) {
      segments.push(`${p.type}-${p.id}-${p.colors.join('-')}`);
    } else {
      segments.push(`${p.type}-${p.id}`);
    }
  }
  return segments.join('.');
}

let cachedData: HabboFigureDataResponse | null = null;
let loadPromise: Promise<HabboFigureDataResponse> | null = null;

export async function fetchHabboFigureData(): Promise<HabboFigureDataResponse> {
  if (cachedData) return cachedData;
  if (loadPromise) return loadPromise;

  loadPromise = fetch('/api/habbo/figuredata')
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as HabboFigureDataResponse;
      cachedData = json;
      return json;
    })
    .finally(() => {
      loadPromise = null;
    });

  return loadPromise;
}

export async function lookupHabboUser(
  username: string
): Promise<{ name: string; figureString: string } | null> {
  const clean = username.trim();
  if (!clean) return null;
  try {
    const res = await fetch(`/api/habbo/user?name=${encodeURIComponent(clean)}`);
    if (!res.ok) return null;
    const json = (await res.json()) as { name?: string; figureString?: string };
    if (!json.figureString) return null;
    return {
      name: json.name ?? clean,
      figureString: json.figureString,
    };
  } catch {
    return null;
  }
}

export interface WardrobeControllerOptions {
  modal: HTMLDivElement;
  closeBtn: HTMLButtonElement;
  previewImg: HTMLImageElement;
  rotateLeftBtn: HTMLButtonElement;
  rotateRightBtn: HTMLButtonElement;
  figureReadout: HTMLDivElement;
  importInput: HTMLInputElement;
  importBtn: HTMLButtonElement;
  importStatus: HTMLDivElement;
  randomizeBtn: HTMLButtonElement;
  applyBtn: HTMLButtonElement;
  tabsEl: HTMLDivElement;
  genderSelect: HTMLSelectElement;
  clubSelect: HTMLSelectElement;
  searchInput: HTMLInputElement;
  gridEl: HTMLDivElement;
  footerInfoEl: HTMLSpanElement;
  pagerEl: HTMLDivElement;
  prevBtn: HTMLButtonElement;
  pageInfoEl: HTMLSpanElement;
  nextBtn: HTMLButtonElement;
  colorHeaderEl: HTMLDivElement;
  colorChannel1Btn: HTMLButtonElement;
  colorChannel2Btn: HTMLButtonElement;
  paletteEl: HTMLDivElement;
  onApplyLook: (figure: string, linkedUsername?: string) => Promise<boolean>;
  onClickSfx?: () => void;
}

export class HabboWardrobeController {
  private opts: WardrobeControllerOptions;
  private data: HabboFigureDataResponse | null = null;
  private setTypeMap = new Map<string, HabboSetTypeEntry>();
  private parts = new Map<string, FigurePart>();
  private activeCategory = 'hr';
  private activeColorChannel: 0 | 1 = 0;
  private previewDir = 2; // SE
  private genderFilter: 'ALL' | 'M' | 'F' = 'ALL';
  private clubFilter: 'ALL' | 'FREE' | 'HC' = 'ALL';
  private searchQuery = '';
  private linkedUsername = '';
  private currentPage = 1;
  private readonly pageSize = 24;
  private currentFilteredCount = 0;
  private isLoadingData = false;

  constructor(options: WardrobeControllerOptions) {
    this.opts = options;
    this.parts = parseFigureString(DEFAULT_HABBO_FIGURE);
    this.bindEvents();
  }

  private bindEvents(): void {
    const o = this.opts;

    o.closeBtn.addEventListener('click', () => {
      o.onClickSfx?.();
      this.close();
    });

    o.rotateLeftBtn.addEventListener('click', () => {
      o.onClickSfx?.();
      this.previewDir = ((this.previewDir - 1 - 1 + 8) % 8) + 1;
      this.updatePreview();
    });

    o.rotateRightBtn.addEventListener('click', () => {
      o.onClickSfx?.();
      this.previewDir = (this.previewDir % 8) + 1;
      this.updatePreview();
    });

    o.genderSelect.addEventListener('change', () => {
      const val = o.genderSelect.value;
      this.genderFilter = val === 'M' || val === 'F' ? val : 'ALL';
      this.currentPage = 1;
      this.renderGrid();
    });

    o.clubSelect.addEventListener('change', () => {
      const val = o.clubSelect.value;
      this.clubFilter = val === 'FREE' || val === 'HC' ? val : 'ALL';
      this.currentPage = 1;
      this.renderGrid();
    });

    o.searchInput.addEventListener('input', () => {
      this.searchQuery = o.searchInput.value.trim().toLowerCase();
      this.currentPage = 1;
      this.renderGrid();
    });

    o.searchInput.addEventListener('keydown', (e) => e.stopPropagation());
    o.importInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        void this.handleImportUser();
      }
    });

    o.importBtn.addEventListener('click', () => {
      o.onClickSfx?.();
      void this.handleImportUser();
    });

    o.randomizeBtn.addEventListener('click', () => {
      o.onClickSfx?.();
      this.randomizeLook();
    });

    o.applyBtn.addEventListener('click', () => {
      o.onClickSfx?.();
      void this.applyCurrentLook();
    });

    o.colorChannel1Btn.addEventListener('click', () => {
      o.onClickSfx?.();
      this.activeColorChannel = 0;
      this.renderPalette();
    });

    o.colorChannel2Btn.addEventListener('click', () => {
      o.onClickSfx?.();
      this.activeColorChannel = 1;
      this.renderPalette();
    });

    o.prevBtn.addEventListener('click', () => {
      if (this.currentPage <= 1) return;
      o.onClickSfx?.();
      this.currentPage--;
      this.renderGrid();
    });

    o.nextBtn.addEventListener('click', () => {
      const totalPages = Math.max(1, Math.ceil(this.currentFilteredCount / this.pageSize));
      if (this.currentPage >= totalPages) return;
      o.onClickSfx?.();
      this.currentPage++;
      this.renderGrid();
    });
  }

  public isOpen(): boolean {
    return this.opts.modal.classList.contains('open');
  }

  public async open(currentFigure?: string, currentUsername?: string): Promise<void> {
    if (currentFigure) {
      this.parts = parseFigureString(currentFigure);
      this.linkedUsername = currentUsername ?? '';
    } else if (currentUsername) {
      const user = await lookupHabboUser(currentUsername);
      if (user?.figureString) {
        this.parts = parseFigureString(user.figureString);
        this.linkedUsername = user.name;
        this.opts.importInput.value = user.name;
      }
    }

    if (this.parts.size === 0) {
      this.parts = parseFigureString(DEFAULT_HABBO_FIGURE);
    }

    this.opts.modal.classList.add('open');
    this.updatePreview();

    if (!this.data && !this.isLoadingData) {
      this.isLoadingData = true;
      this.opts.gridEl.innerHTML = '<div class="looks-loading">Loading Habbo catalog...</div>';
      try {
        const data = await fetchHabboFigureData();
        this.data = data;
        this.setTypeMap.clear();
        for (const st of data.setTypes) {
          this.setTypeMap.set(st.type, st);
        }
        this.renderTabs();
        this.renderGrid();
        this.renderPalette();
      } catch {
        this.opts.gridEl.innerHTML =
          '<div class="looks-loading">Could not load Habbo clothes catalog. Try again.</div>';
      } finally {
        this.isLoadingData = false;
      }
    } else if (this.data) {
      this.renderTabs();
      this.renderGrid();
      this.renderPalette();
    }
  }

  public close(): void {
    this.opts.modal.classList.remove('open');
  }

  public setFigure(figure: string, linkedUsername = ''): void {
    const parsed = parseFigureString(figure);
    if (parsed.size > 0) {
      this.parts = parsed;
      this.linkedUsername = linkedUsername;
      this.updatePreview();
      if (this.data && this.isOpen()) {
        this.renderGrid();
        this.renderPalette();
      }
    }
  }

  private async handleImportUser(): Promise<void> {
    const name = this.opts.importInput.value.trim();
    if (!name) return;
    this.opts.importStatus.textContent = `Fetching ${name}...`;
    this.opts.importStatus.className = 'looks-import-status';
    const user = await lookupHabboUser(name);
    if (!user) {
      this.opts.importStatus.textContent = `Could not find "${name}"`;
      this.opts.importStatus.className = 'looks-import-status err';
      return;
    }
    this.linkedUsername = user.name;
    this.parts = parseFigureString(user.figureString);
    this.opts.importStatus.textContent = `Loaded ${user.name}'s look`;
    this.opts.importStatus.className = 'looks-import-status ok';
    this.updatePreview();
    if (this.data) {
      this.renderGrid();
      this.renderPalette();
    }
  }

  private randomizeLook(): void {
    if (!this.data) return;
    const pick = <T,>(arr: T[]): T | undefined =>
      arr.length > 0 ? arr[Math.floor(Math.random() * arr.length)] : undefined;

    const next = new Map<string, FigurePart>();
    const mandatory = ['hd', 'hr', 'ch', 'lg', 'sh'];
    const optional = ['ha', 'he', 'ea', 'fa', 'cc', 'ca', 'wa'];

    const genderAllowed = (s: HabboSetEntry): boolean => {
      if (this.genderFilter === 'ALL') return true;
      return s.gender === 'U' || s.gender === this.genderFilter;
    };

    for (const type of mandatory) {
      const st = this.setTypeMap.get(type);
      if (!st) continue;
      const pool = st.sets.filter(genderAllowed);
      const chosen = pick(pool);
      if (!chosen) continue;
      const colors = this.pickRandomColors(st.paletteId, chosen.colorCount);
      next.set(type, { type, id: chosen.id, colors });
    }

    for (const type of optional) {
      if (Math.random() > 0.35) continue;
      const st = this.setTypeMap.get(type);
      if (!st) continue;
      const pool = st.sets.filter(genderAllowed);
      const chosen = pick(pool);
      if (!chosen) continue;
      const colors = this.pickRandomColors(st.paletteId, chosen.colorCount);
      next.set(type, { type, id: chosen.id, colors });
    }

    if (next.size > 0) {
      this.parts = next;
      this.linkedUsername = '';
      this.updatePreview();
      this.renderGrid();
      this.renderPalette();
    }
  }

  private pickRandomColors(paletteId: string, count: number): string[] {
    if (!this.data || count <= 0) return [];
    const palette = this.data.palettes[paletteId] ?? [];
    if (palette.length === 0) return [];
    const out: string[] = [];
    for (let i = 0; i < count; i++) {
      const c = palette[Math.floor(Math.random() * palette.length)];
      if (c) out.push(c.id);
    }
    return out;
  }

  private async applyCurrentLook(): Promise<void> {
    const figure = serializeFigureParts(this.parts);
    if (!figure) return;
    const prevText = this.opts.applyBtn.textContent;
    this.opts.applyBtn.disabled = true;
    this.opts.applyBtn.textContent = 'Applying...';
    try {
      const ok = await this.opts.onApplyLook(figure, this.linkedUsername);
      if (ok) {
        this.close();
      }
    } finally {
      this.opts.applyBtn.disabled = false;
      this.opts.applyBtn.textContent = prevText || 'Wear Look';
    }
  }

  private updatePreview(): void {
    const figure = serializeFigureParts(this.parts) || DEFAULT_HABBO_FIGURE;
    this.opts.previewImg.src = toLocalHabboProxyUrl(
      `https://www.habbo.com/habbo-imaging/avatarimage?figure=${encodeURIComponent(figure)}&direction=${this.previewDir}&head_direction=${this.previewDir}&gesture=nrm&size=m`
    );
    this.opts.figureReadout.textContent = figure;
  }

  private renderTabs(): void {
    const tabs = this.opts.tabsEl;
    tabs.innerHTML = '';
    for (const cat of WARDROBE_CATEGORIES) {
      const st = this.setTypeMap.get(cat.type);
      if (!st || st.sets.length === 0) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `looks-tab${cat.type === this.activeCategory ? ' active' : ''}`;
      btn.textContent = cat.label;
      btn.title = `${cat.label} (${st.sets.length})`;
      btn.addEventListener('click', () => {
        this.opts.onClickSfx?.();
        this.activeCategory = cat.type;
        this.activeColorChannel = 0;
        this.currentPage = 1;
        this.renderTabs();
        this.renderGrid();
        this.renderPalette();
      });
      tabs.appendChild(btn);
    }
  }

  private getCategoryMeta(type: string): { type: string; label: string; cropClass: string } {
    return (
      WARDROBE_CATEGORIES.find((c) => c.type === type) ?? {
        type,
        label: type.toUpperCase(),
        cropClass: 'crop-body',
      }
    );
  }

  private getDefaultColorIds(paletteId: string, count: number): string[] {
    if (!this.data || count <= 0) return [];
    const pal = this.data.palettes[paletteId] ?? [];
    if (pal.length === 0) return [];
    const first = pal[0].id;
    return count >= 2 ? [first, first] : [first];
  }

  private getCurrentHeadGender(): 'M' | 'F' {
    const hdPart = this.parts.get('hd');
    const hdType = this.setTypeMap.get('hd');
    if (hdPart && hdType) {
      const hdSet = hdType.sets.find((s) => s.id === hdPart.id);
      if (hdSet?.gender === 'F') return 'F';
      if (hdSet?.gender === 'M') return 'M';
    }
    return 'M';
  }

  private findTwinForGender(
    catType: string,
    set: HabboSetEntry,
    targetGender: 'M' | 'F'
  ): HabboSetEntry | null {
    const st = this.setTypeMap.get(catType);
    if (!st) return null;
    if (set.partSig) {
      const exact = st.sets.find(
        (s) => s.id !== set.id && s.partSig === set.partSig && (s.gender === targetGender || s.gender === 'U')
      );
      if (exact) return exact;
    }
    const rawName = set.name?.trim().toLowerCase();
    if (rawName && !/\b(pack|lenses|collection|bundle|masks)\b/i.test(rawName)) {
      const byName = st.sets.find(
        (s) =>
          s.id !== set.id &&
          s.name?.trim().toLowerCase() === rawName &&
          (s.gender === targetGender || s.gender === 'U')
      );
      if (byName) return byName;
    }
    return null;
  }

  private ensureGenderCompatibility(targetGender: 'M' | 'F'): void {
    // 1. Switch head gender to match targetGender if incompatible (preserving skin color)
    const hdType = this.setTypeMap.get('hd');
    const hdPart = this.parts.get('hd');
    if (hdType && hdPart) {
      const hdSet = hdType.sets.find((s) => s.id === hdPart.id);
      if (hdSet && hdSet.gender !== 'U' && hdSet.gender !== targetGender) {
        const twin = this.findTwinForGender('hd', hdSet, targetGender);
        const fallbackId = targetGender === 'F' ? '600' : '180';
        const fallbackSet = hdType.sets.find((s) => s.id === fallbackId);
        const nextHdId = twin?.id ?? fallbackSet?.id ?? hdPart.id;
        this.parts.set('hd', {
          type: 'hd',
          id: nextHdId,
          colors: [...hdPart.colors],
        });
      }
    }

    // 2. Swap any other equipped gender-locked part to its matching twin if one exists
    for (const [partType, part] of Array.from(this.parts.entries())) {
      if (partType === 'hd') continue;
      const st = this.setTypeMap.get(partType);
      if (!st) continue;
      const curSet = st.sets.find((s) => s.id === part.id);
      if (!curSet || curSet.gender === 'U' || curSet.gender === targetGender) continue;
      const twin = this.findTwinForGender(partType, curSet, targetGender);
      if (twin) {
        this.parts.set(partType, {
          type: partType,
          id: twin.id,
          colors: part.colors.slice(0, Math.max(1, twin.colorCount)),
        });
      }
    }
  }

  private renderGrid(): void {
    const grid = this.opts.gridEl;
    grid.innerHTML = '';
    grid.scrollTop = 0;

    const isGlobalSearch = this.searchQuery.length > 0;
    const filtered: Array<{
      catType: string;
      catLabel: string;
      cropClass: string;
      paletteId: string;
      set: HabboSetEntry;
    }> = [];

    const categoriesToScan = isGlobalSearch
      ? WARDROBE_CATEGORIES
      : [this.getCategoryMeta(this.activeCategory)];

    for (const cat of categoriesToScan) {
      const st = this.setTypeMap.get(cat.type);
      if (!st) continue;
      for (const set of st.sets) {
        if (this.genderFilter !== 'ALL' && set.gender !== 'U' && set.gender !== this.genderFilter) {
          continue;
        }
        if (this.clubFilter === 'FREE' && set.club > 0) continue;
        if (this.clubFilter === 'HC' && set.club === 0) continue;
        if (isGlobalSearch) {
          const nameMatch = set.name?.toLowerCase().includes(this.searchQuery) ?? false;
          const idMatch = set.id.toLowerCase().includes(this.searchQuery);
          const catMatch = cat.label.toLowerCase().includes(this.searchQuery);
          if (!nameMatch && !idMatch && !catMatch) continue;
        }
        filtered.push({
          catType: cat.type,
          catLabel: cat.label,
          cropClass: cat.cropClass,
          paletteId: st.paletteId,
          set,
        });
      }
    }

    if (isGlobalSearch) {
      filtered.sort((a, b) => Number(b.set.id) - Number(a.set.id));
    }

    // Deduplicate identical partSig pairs (e.g., hr-832/828, hr-510/115) and same-name M/F pairs
    // when browsing Gender: All, preferring the version matching the user's current head gender so every item works!
    const deduped: typeof filtered = [];
    if (this.genderFilter === 'ALL') {
      const preferredGender = this.getCurrentHeadGender();
      const genderRank = (g: 'M' | 'F' | 'U'): number =>
        g === 'U' ? 3 : g === preferredGender ? 2 : 1;

      const chosenBySig = new Map<string, number>();
      const chosenByName = new Map<string, { idx: number; hasM: boolean; hasF: boolean }>();

      for (const entry of filtered) {
        const sigKey = entry.set.partSig ? `${entry.catType}:${entry.set.partSig}` : '';
        if (sigKey) {
          const prevIdx = chosenBySig.get(sigKey);
          if (prevIdx !== undefined) {
            const prev = deduped[prevIdx];
            if (genderRank(entry.set.gender) > genderRank(prev.set.gender)) {
              deduped[prevIdx] = entry;
            }
            continue;
          }
        }

        const rawName = entry.set.name?.trim().toLowerCase();
        const isPack = rawName ? /\b(pack|lenses|collection|bundle|masks)\b/i.test(rawName) : false;
        const nameKey = rawName ? `${entry.catType}:${rawName}` : '';
        if (nameKey) {
          const prev = chosenByName.get(nameKey);
          if (prev) {
            const isMfPair =
              (prev.hasM && entry.set.gender === 'F') ||
              (prev.hasF && entry.set.gender === 'M');
            if (isMfPair || !isPack) {
              const prevEntry = deduped[prev.idx];
              if (genderRank(entry.set.gender) > genderRank(prevEntry.set.gender)) {
                deduped[prev.idx] = entry;
              }
              if (entry.set.gender === 'M') prev.hasM = true;
              if (entry.set.gender === 'F') prev.hasF = true;
              continue;
            }
          }
        }

        const nextIdx = deduped.length;
        deduped.push(entry);
        if (sigKey) chosenBySig.set(sigKey, nextIdx);
        if (nameKey) {
          chosenByName.set(nameKey, {
            idx: nextIdx,
            hasM: entry.set.gender === 'M',
            hasF: entry.set.gender === 'F',
          });
        }
      }
    } else {
      deduped.push(...filtered);
    }

    const visibleItems = deduped;
    this.currentFilteredCount = visibleItems.length;

    const totalPages = Math.max(1, Math.ceil(visibleItems.length / this.pageSize));
    if (this.currentPage > totalPages) this.currentPage = totalPages;
    if (this.currentPage < 1) this.currentPage = 1;

    // Non-body categories can be removed ("None") on page 1 when browsing a tab
    if (!isGlobalSearch && this.activeCategory !== 'hd' && this.currentPage === 1) {
      const currentPart = this.parts.get(this.activeCategory);
      const noneBtn = document.createElement('button');
      noneBtn.type = 'button';
      noneBtn.className = `looks-item looks-item-none${!currentPart ? ' selected' : ''}`;
      noneBtn.title = 'Remove item';
      noneBtn.innerHTML = '<span>None</span>';
      noneBtn.addEventListener('click', () => {
        this.opts.onClickSfx?.();
        this.parts.delete(this.activeCategory);
        this.linkedUsername = '';
        this.updatePreview();
        this.renderGrid();
        this.renderPalette();
      });
      grid.appendChild(noneBtn);
    }

    if (visibleItems.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'looks-loading';
      empty.textContent = 'No matching clothes found.';
      grid.appendChild(empty);
      this.opts.footerInfoEl.textContent = '0 items';
      this.opts.pagerEl.style.display = 'none';
      return;
    }

    const startIdx = (this.currentPage - 1) * this.pageSize;
    const endIdx = Math.min(visibleItems.length, startIdx + this.pageSize);
    const frag = document.createDocumentFragment();

    for (let i = startIdx; i < endIdx; i++) {
      const entry = visibleItems[i];
      const { catType, catLabel, paletteId, set } = entry;
      const currentPart = this.parts.get(catType);
      const isSelected = currentPart?.id === set.id;
      const displayName = set.name || `${catLabel} #${set.id}`;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `looks-item${isSelected ? ' selected' : ''}`;
      btn.dataset.partKey = `${catType}-${set.id}`;
      btn.title = `${displayName} (${catLabel} #${set.id})${set.club > 0 ? ' [HC]' : ''}`;

      const colors = isSelected && currentPart?.colors.length
        ? currentPart.colors
        : this.getDefaultColorIds(paletteId, set.colorCount);

      const imgWrap = document.createElement('div');
      imgWrap.className = 'looks-item-thumb';

      const img = document.createElement('img');
      img.alt = displayName;
      img.decoding = 'async';
      const iconParams = new URLSearchParams({
        type: catType,
        id: set.id,
        v: '2',
      });
      if (colors.length > 0) {
        iconParams.set('colors', colors.join('-'));
      }
      img.src = `/api/habbo/clothing-icon?${iconParams.toString()}`;
      img.onerror = () => {
        img.style.opacity = '0.2';
      };
      imgWrap.appendChild(img);
      btn.appendChild(imgWrap);

      if (set.club > 0) {
        const badge = document.createElement('span');
        badge.className = 'looks-hc-badge';
        badge.textContent = 'HC';
        btn.appendChild(badge);
      }

      const idLabel = document.createElement('span');
      idLabel.className = 'looks-item-id';
      idLabel.textContent = set.name ?? `${catLabel} #${set.id}`;
      btn.appendChild(idLabel);

      btn.addEventListener('click', () => {
        this.opts.onClickSfx?.();
        let chosenSet = set;
        if (catType !== 'hd' && (set.gender === 'M' || set.gender === 'F')) {
          const curGender = this.getCurrentHeadGender();
          if (set.gender !== curGender) {
            const exactTwin = set.partSig
              ? this.setTypeMap
                  .get(catType)
                  ?.sets.find(
                    (s) =>
                      s.id !== set.id &&
                      s.partSig === set.partSig &&
                      (s.gender === curGender || s.gender === 'U')
                  )
              : undefined;
            if (exactTwin) {
              chosenSet = exactTwin;
            } else {
              this.ensureGenderCompatibility(set.gender);
            }
          }
        }
        const existingColors = this.parts.get(catType)?.colors ?? [];
        const fallbackColors = this.getDefaultColorIds(paletteId, chosenSet.colorCount);
        const nextColors: string[] = [];
        for (let c = 0; c < chosenSet.colorCount; c++) {
          nextColors.push(existingColors[c] ?? fallbackColors[c] ?? fallbackColors[0] ?? '1');
        }
        this.parts.set(catType, {
          type: catType,
          id: chosenSet.id,
          colors: nextColors,
        });
        if (catType === 'hd' && (chosenSet.gender === 'M' || chosenSet.gender === 'F')) {
          this.ensureGenderCompatibility(chosenSet.gender);
        }
        this.activeCategory = catType;
        this.linkedUsername = '';
        this.activeColorChannel = 0;
        this.updatePreview();
        this.renderTabs();
        if (isGlobalSearch) {
          this.renderGrid();
        } else {
          for (const el of Array.from(grid.querySelectorAll('.looks-item.selected'))) {
            el.classList.remove('selected');
          }
          btn.classList.add('selected');
        }
        this.renderPalette();
      });

      frag.appendChild(btn);
    }

    grid.appendChild(frag);
    this.opts.footerInfoEl.textContent = `${startIdx + 1}–${endIdx} of ${visibleItems.length.toLocaleString()}`;
    this.opts.pagerEl.style.display = totalPages > 1 ? 'inline-flex' : 'none';
    this.opts.pageInfoEl.textContent = `${this.currentPage} / ${totalPages}`;
    this.opts.prevBtn.disabled = this.currentPage <= 1;
    this.opts.nextBtn.disabled = this.currentPage >= totalPages;
  }

  private renderPalette(): void {
    const paletteEl = this.opts.paletteEl;
    paletteEl.innerHTML = '';

    const st = this.setTypeMap.get(this.activeCategory);
    if (!st || !this.data) return;

    const currentPart = this.parts.get(this.activeCategory);
    const currentSet = currentPart
      ? st.sets.find((s) => s.id === currentPart.id)
      : undefined;

    const colorCount = currentSet?.colorCount ?? (currentPart ? Math.max(1, currentPart.colors.length) : 0);

    if (!currentPart || colorCount === 0) {
      this.opts.colorHeaderEl.style.display = 'none';
      paletteEl.innerHTML = '<div class="looks-color-none">Select a colorable item to pick colors.</div>';
      return;
    }

    this.opts.colorHeaderEl.style.display = 'flex';
    this.opts.colorChannel2Btn.style.display = colorCount >= 2 ? 'inline-block' : 'none';
    if (this.activeColorChannel === 1 && colorCount < 2) {
      this.activeColorChannel = 0;
    }
    this.opts.colorChannel1Btn.classList.toggle('active', this.activeColorChannel === 0);
    this.opts.colorChannel2Btn.classList.toggle('active', this.activeColorChannel === 1);

    const colors = this.data.palettes[st.paletteId] ?? [];
    const activeColorId = currentPart.colors[this.activeColorChannel] ?? currentPart.colors[0];

    const frag = document.createDocumentFragment();
    for (const c of colors) {
      const swatch = document.createElement('button');
      swatch.type = 'button';
      swatch.className = `looks-swatch${c.id === activeColorId ? ' selected' : ''}`;
      swatch.style.backgroundColor = c.hex;
      swatch.title = `Color #${c.id}${c.club > 0 ? ' (HC)' : ''}`;
      swatch.addEventListener('click', () => {
        this.opts.onClickSfx?.();
        const part = this.parts.get(this.activeCategory);
        if (!part) return;
        const nextColors = [...part.colors];
        while (nextColors.length <= this.activeColorChannel) {
          nextColors.push(c.id);
        }
        nextColors[this.activeColorChannel] = c.id;
        part.colors = nextColors;
        this.linkedUsername = '';
        this.updatePreview();
        for (const el of Array.from(paletteEl.querySelectorAll('.looks-swatch.selected'))) {
          el.classList.remove('selected');
        }
        swatch.classList.add('selected');
        // Also refresh the selected grid item's thumbnail to reflect the new color
        const selectedBtn = this.opts.gridEl.querySelector(
          `.looks-item[data-part-key="${this.activeCategory}-${part.id}"] img`
        ) as HTMLImageElement | null;
        if (selectedBtn) {
          const iconParams = new URLSearchParams({
            type: this.activeCategory,
            id: part.id,
            colors: part.colors.join('-'),
            v: '2',
          });
          selectedBtn.src = `/api/habbo/clothing-icon?${iconParams.toString()}`;
        }
      });
      frag.appendChild(swatch);
    }
    paletteEl.appendChild(frag);
  }
}
