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
  private observer: IntersectionObserver | null = null;
  private renderedCount = 0;
  private currentFilteredSets: HabboSetEntry[] = [];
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
      this.renderGrid();
    });

    o.clubSelect.addEventListener('change', () => {
      const val = o.clubSelect.value;
      this.clubFilter = val === 'FREE' || val === 'HC' ? val : 'ALL';
      this.renderGrid();
    });

    o.searchInput.addEventListener('input', () => {
      this.searchQuery = o.searchInput.value.trim().toLowerCase();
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

    // Infinite append on scroll so 500+ items in a category stay instant
    o.gridEl.addEventListener('scroll', () => {
      if (o.gridEl.scrollTop + o.gridEl.clientHeight >= o.gridEl.scrollHeight - 160) {
        this.appendMoreGridItems(48);
      }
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
    this.observer?.disconnect();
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

  private ensureObserver(): IntersectionObserver {
    if (!this.observer) {
      this.observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const img = entry.target as HTMLImageElement;
            const src = img.dataset.src;
            if (src && !img.src) {
              img.src = src;
            }
            this.observer?.unobserve(img);
          }
        },
        { root: this.opts.gridEl, rootMargin: '120px' }
      );
    }
    return this.observer;
  }

  private renderGrid(): void {
    const grid = this.opts.gridEl;
    this.observer?.disconnect();
    this.observer = null;
    grid.innerHTML = '';
    this.renderedCount = 0;

    const st = this.setTypeMap.get(this.activeCategory);
    if (!st) {
      grid.innerHTML = '<div class="looks-loading">No items in this category.</div>';
      return;
    }

    const filtered = st.sets.filter((set) => {
      if (this.genderFilter !== 'ALL' && set.gender !== 'U' && set.gender !== this.genderFilter) {
        return false;
      }
      if (this.clubFilter === 'FREE' && set.club > 0) return false;
      if (this.clubFilter === 'HC' && set.club === 0) return false;
      if (this.searchQuery && !set.id.toLowerCase().includes(this.searchQuery)) {
        return false;
      }
      return true;
    });
    this.currentFilteredSets = filtered;

    const currentPart = this.parts.get(this.activeCategory);

    // Non-body categories can be removed ("None")
    if (this.activeCategory !== 'hd') {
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

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'looks-loading';
      empty.textContent = 'No matching clothes found.';
      grid.appendChild(empty);
      return;
    }

    this.appendMoreGridItems(60);
  }

  private appendMoreGridItems(batchSize: number): void {
    const st = this.setTypeMap.get(this.activeCategory);
    if (!st) return;
    if (this.renderedCount >= this.currentFilteredSets.length) return;

    const grid = this.opts.gridEl;
    const obs = this.ensureObserver();
    const meta = this.getCategoryMeta(this.activeCategory);
    const currentPart = this.parts.get(this.activeCategory);

    const end = Math.min(this.currentFilteredSets.length, this.renderedCount + batchSize);
    const frag = document.createDocumentFragment();

    for (let i = this.renderedCount; i < end; i++) {
      const set = this.currentFilteredSets[i];
      const isSelected = currentPart?.id === set.id;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `looks-item${isSelected ? ' selected' : ''}`;
      btn.title = `${meta.label} #${set.id}${set.club > 0 ? ' (HC)' : ''}`;

      const colors = isSelected && currentPart?.colors.length
        ? currentPart.colors
        : this.getDefaultColorIds(st.paletteId, set.colorCount);
      const fig =
        colors.length > 0
          ? `${this.activeCategory}-${set.id}-${colors.join('-')}`
          : `${this.activeCategory}-${set.id}`;

      const imgWrap = document.createElement('div');
      imgWrap.className = `looks-item-thumb ${meta.cropClass}`;

      const img = document.createElement('img');
      img.alt = `${meta.label} ${set.id}`;
      img.loading = 'lazy';
      img.dataset.src = toLocalHabboProxyUrl(
        `https://www.habbo.com/habbo-imaging/avatarimage?figure=${encodeURIComponent(fig)}&direction=2&head_direction=2&size=m`
      );
      obs.observe(img);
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
      idLabel.textContent = set.id;
      btn.appendChild(idLabel);

      btn.addEventListener('click', () => {
        this.opts.onClickSfx?.();
        const existingColors = this.parts.get(this.activeCategory)?.colors ?? [];
        const fallbackColors = this.getDefaultColorIds(st.paletteId, set.colorCount);
        const nextColors: string[] = [];
        for (let c = 0; c < set.colorCount; c++) {
          nextColors.push(existingColors[c] ?? fallbackColors[c] ?? fallbackColors[0] ?? '1');
        }
        this.parts.set(this.activeCategory, {
          type: this.activeCategory,
          id: set.id,
          colors: nextColors,
        });
        this.linkedUsername = '';
        this.activeColorChannel = 0;
        this.updatePreview();
        // Update selected class without tearing down scroll position
        for (const el of Array.from(grid.querySelectorAll('.looks-item.selected'))) {
          el.classList.remove('selected');
        }
        btn.classList.add('selected');
        this.renderPalette();
      });

      frag.appendChild(btn);
    }

    grid.appendChild(frag);
    this.renderedCount = end;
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
        const selectedBtn = this.opts.gridEl.querySelector('.looks-item.selected img') as HTMLImageElement | null;
        if (selectedBtn) {
          const fig = `${this.activeCategory}-${part.id}-${part.colors.join('-')}`;
          selectedBtn.src = toLocalHabboProxyUrl(
            `https://www.habbo.com/habbo-imaging/avatarimage?figure=${encodeURIComponent(fig)}&direction=2&head_direction=2&size=m`
          );
        }
      });
      frag.appendChild(swatch);
    }
    paletteEl.appendChild(frag);
  }
}
