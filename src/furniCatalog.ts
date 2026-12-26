import { apiFetch } from './api';
import type { FurniPlacementDraft } from './scenes/LoftScene';
import type { FurniCatalogItem, InventoryFurniItem } from './types';

export interface FurniCatalogOptions {
  modal: HTMLDivElement;
  closeBtn: HTMLButtonElement;
  tabCatalogBtn: HTMLButtonElement;
  tabInventoryBtn: HTMLButtonElement;
  catalogControlsEl: HTMLDivElement;
  searchInput: HTMLInputElement;
  categorySelect: HTMLSelectElement;
  sortSelect: HTMLSelectElement;
  gridEl: HTMLDivElement;
  footerInfoEl: HTMLDivElement;
  pagerEl: HTMLDivElement;
  prevBtn: HTMLButtonElement;
  pageInfoEl: HTMLSpanElement;
  nextBtn: HTMLButtonElement;
  isSignedIn: () => boolean;
  onRequireAuth: (message: string) => void;
  onStartPlacement: (draft: FurniPlacementDraft) => void;
  onToast: (message: string) => void;
  onClickSfx: () => void;
}

interface FurnidataResponse {
  items: FurniCatalogItem[];
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
}

interface InventoryResponse {
  items: InventoryFurniItem[];
}

export class FurniCatalogController {
  private opts: FurniCatalogOptions;
  private activeTab: 'catalog' | 'inventory' = 'catalog';
  private catalogItems: FurniCatalogItem[] = [];
  private inventoryItems: InventoryFurniItem[] = [];
  private total = 0;
  private currentPage = 1;
  private loading = false;
  private searchTimer: number | null = null;
  private readonly pageSize = 24;

  constructor(opts: FurniCatalogOptions) {
    this.opts = opts;
    this.bindEvents();
  }

  private bindEvents(): void {
    this.opts.closeBtn.addEventListener('click', () => {
      this.opts.onClickSfx();
      this.close();
    });

    this.opts.tabCatalogBtn.addEventListener('click', () => {
      this.opts.onClickSfx();
      this.switchTab('catalog');
    });

    this.opts.tabInventoryBtn.addEventListener('click', () => {
      this.opts.onClickSfx();
      this.switchTab('inventory');
    });

    this.opts.searchInput.addEventListener('input', () => {
      if (this.searchTimer !== null) {
        window.clearTimeout(this.searchTimer);
      }
      this.searchTimer = window.setTimeout(() => {
        this.searchTimer = null;
        if (this.activeTab === 'catalog') {
          void this.loadCatalog(true);
        } else {
          this.renderInventory();
        }
      }, 220);
    });

    this.opts.categorySelect.addEventListener('change', () => {
      this.opts.onClickSfx();
      void this.loadCatalog(true);
    });

    this.opts.sortSelect.addEventListener('change', () => {
      this.opts.onClickSfx();
      void this.loadCatalog(true);
    });

    this.opts.prevBtn.addEventListener('click', () => {
      if (this.loading || this.currentPage <= 1) return;
      this.opts.onClickSfx();
      void this.loadCatalog(this.currentPage - 1);
    });

    this.opts.nextBtn.addEventListener('click', () => {
      const totalPages = Math.max(1, Math.ceil(this.total / this.pageSize));
      if (this.loading || this.currentPage >= totalPages) return;
      this.opts.onClickSfx();
      void this.loadCatalog(this.currentPage + 1);
    });
  }

  public isOpen(): boolean {
    return this.opts.modal.classList.contains('open');
  }

  public async open(initialTab: 'catalog' | 'inventory' = 'catalog'): Promise<void> {
    this.opts.modal.classList.add('open');
    await this.switchTab(initialTab);
  }

  public close(): void {
    this.opts.modal.classList.remove('open');
  }

  public async refreshInventory(): Promise<void> {
    if (!this.opts.isSignedIn()) {
      this.inventoryItems = [];
      if (this.isOpen() && this.activeTab === 'inventory') {
        this.renderInventory();
      }
      return;
    }
    try {
      const res = await apiFetch<InventoryResponse>('/api/inventory');
      this.inventoryItems = res.items;
      if (this.isOpen() && this.activeTab === 'inventory') {
        this.renderInventory();
      }
    } catch {
      // Ignore transient error
    }
  }

  private async switchTab(tab: 'catalog' | 'inventory'): Promise<void> {
    this.activeTab = tab;
    this.opts.tabCatalogBtn.classList.toggle('active', tab === 'catalog');
    this.opts.tabInventoryBtn.classList.toggle('active', tab === 'inventory');
    this.opts.categorySelect.style.display = tab === 'catalog' ? '' : 'none';
    this.opts.sortSelect.style.display = tab === 'catalog' ? '' : 'none';

    if (tab === 'catalog') {
      if (this.catalogItems.length === 0) {
        await this.loadCatalog(1);
      } else {
        this.renderCatalog();
      }
    } else {
      await this.refreshInventory();
      this.renderInventory();
    }
  }

  private async loadCatalog(pageOrReset: number | boolean): Promise<void> {
    if (this.loading) return;
    this.loading = true;
    const nextPage = typeof pageOrReset === 'number' ? Math.max(1, pageOrReset) : pageOrReset ? 1 : this.currentPage;
    this.currentPage = nextPage;
    const offset = (this.currentPage - 1) * this.pageSize;

    this.opts.gridEl.innerHTML = '<div class="looks-loading">Loading latest Habbo furni catalog...</div>';
    this.opts.prevBtn.disabled = true;
    this.opts.nextBtn.disabled = true;

    try {
      const params = new URLSearchParams({
        search: this.opts.searchInput.value.trim(),
        category: this.opts.categorySelect.value,
        sort: this.opts.sortSelect.value,
        offset: String(offset),
        limit: String(this.pageSize),
      });
      const res = await apiFetch<FurnidataResponse>(`/api/habbo/furnidata?${params.toString()}`);
      this.catalogItems = res.items;
      this.total = res.total;
      this.opts.gridEl.scrollTop = 0;
      this.renderCatalog();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load Habbo furni';
      this.opts.gridEl.innerHTML = `<div class="looks-loading">${msg}</div>`;
      this.opts.footerInfoEl.textContent = 'Catalog unavailable';
      this.opts.pagerEl.style.display = 'none';
    } finally {
      this.loading = false;
    }
  }

  private renderCatalog(): void {
    const grid = this.opts.gridEl;
    grid.innerHTML = '';

    if (this.catalogItems.length === 0) {
      grid.innerHTML = '<div class="looks-loading">No matching furni found.</div>';
      this.opts.footerInfoEl.textContent = '0 items';
      this.opts.pagerEl.style.display = 'none';
      return;
    }

    const frag = document.createDocumentFragment();
    for (const item of this.catalogItems) {
      const card = document.createElement('div');
      card.className = 'furni-card';

      const thumb = document.createElement('div');
      thumb.className = 'furni-card-thumb';
      const img = document.createElement('img');
      img.src = item.iconUrl;
      img.alt = item.name;
      img.loading = 'lazy';
      img.onerror = () => {
        img.style.opacity = '0.25';
      };
      thumb.appendChild(img);

      if (item.rare) {
        const badge = document.createElement('span');
        badge.className = 'looks-hc-badge';
        badge.textContent = 'RARE';
        thumb.appendChild(badge);
      }

      const nameEl = document.createElement('div');
      nameEl.className = 'furni-card-name case-text';
      nameEl.textContent = item.name;
      nameEl.title = `${item.name} (${item.classname})`;

      const metaEl = document.createElement('div');
      metaEl.className = 'furni-card-meta';
      const flags: string[] = [`${item.xdim}x${item.ydim}`];
      if (item.canSit) flags.push('Sit');
      if (item.canLay) flags.push('Bed');
      if (item.canStand) flags.push('Walk');
      metaEl.textContent = flags.join(' · ');

      const actions = document.createElement('div');
      actions.className = 'furni-card-actions';

      const placeBtn = document.createElement('button');
      placeBtn.type = 'button';
      placeBtn.className = 'pixel-btn furni-mini-btn';
      placeBtn.textContent = 'Place';
      placeBtn.addEventListener('click', () => {
        this.opts.onClickSfx();
        if (!this.opts.isSignedIn()) {
          this.opts.onRequireAuth('Create or sign into an account to place furni.');
          return;
        }
        this.opts.onStartPlacement({
          classname: item.classname,
          revision: item.revision,
          name: item.name,
          xdim: item.xdim,
          ydim: item.ydim,
          canSit: item.canSit,
          canLay: item.canLay,
          canStand: item.canStand,
          height: item.height,
          dir: 0,
        });
      });

      const bagBtn = document.createElement('button');
      bagBtn.type = 'button';
      bagBtn.className = 'pixel-btn furni-mini-btn';
      bagBtn.textContent = '+Bag';
      bagBtn.title = 'Save to my account inventory';
      bagBtn.addEventListener('click', async () => {
        this.opts.onClickSfx();
        if (!this.opts.isSignedIn()) {
          this.opts.onRequireAuth('Sign into an account to collect furni.');
          return;
        }
        try {
          const res = await apiFetch<{ items: InventoryFurniItem[] }>('/api/inventory/acquire', {
            method: 'POST',
            body: JSON.stringify({ classname: item.classname, quantity: 1 }),
          });
          this.inventoryItems = res.items;
          this.opts.onToast(`Added ${item.name} to your inventory!`);
        } catch (err) {
          this.opts.onToast(err instanceof Error ? err.message : 'Could not add furni');
        }
      });

      actions.append(placeBtn, bagBtn);
      card.append(thumb, nameEl, metaEl, actions);
      frag.appendChild(card);
    }

    grid.appendChild(frag);
    const totalPages = Math.max(1, Math.ceil(this.total / this.pageSize));
    const startIdx = (this.currentPage - 1) * this.pageSize + 1;
    const endIdx = Math.min(this.total, startIdx + this.catalogItems.length - 1);
    this.opts.footerInfoEl.textContent = `${startIdx}–${endIdx} of ${this.total.toLocaleString()}`;
    this.opts.pagerEl.style.display = totalPages > 1 ? 'inline-flex' : 'none';
    this.opts.pageInfoEl.textContent = `${this.currentPage} / ${totalPages}`;
    this.opts.prevBtn.disabled = this.currentPage <= 1;
    this.opts.nextBtn.disabled = this.currentPage >= totalPages;
  }

  private renderInventory(): void {
    const grid = this.opts.gridEl;
    grid.innerHTML = '';
    this.opts.pagerEl.style.display = 'none';

    if (!this.opts.isSignedIn()) {
      grid.innerHTML =
        '<div class="looks-loading">Sign in or create an account to keep furni in your personal inventory!</div>';
      this.opts.footerInfoEl.textContent = 'Account required for inventory';
      return;
    }

    const q = this.opts.searchInput.value.trim().toLowerCase();
    const list = q
      ? this.inventoryItems.filter(
          (i) => i.name.toLowerCase().includes(q) || i.classname.toLowerCase().includes(q)
        )
      : this.inventoryItems;

    if (list.length === 0) {
      grid.innerHTML =
        '<div class="looks-loading">Your inventory is empty. Use +Bag in the Catalog or Pick Up room items!</div>';
      this.opts.footerInfoEl.textContent = '0 items in bag';
      return;
    }

    const frag = document.createDocumentFragment();
    for (const item of list) {
      const card = document.createElement('div');
      card.className = 'furni-card';

      const thumb = document.createElement('div');
      thumb.className = 'furni-card-thumb';
      const img = document.createElement('img');
      const base = item.classname.split('*')[0];
      img.src = `https://images.habbo.com/dcr/hof_furni/${item.revision}/${base}_icon.png`;
      img.alt = item.name;
      img.loading = 'lazy';
      thumb.appendChild(img);

      const qtyBadge = document.createElement('span');
      qtyBadge.className = 'looks-hc-badge';
      qtyBadge.textContent = `x${item.quantity}`;
      thumb.appendChild(qtyBadge);

      const nameEl = document.createElement('div');
      nameEl.className = 'furni-card-name case-text';
      nameEl.textContent = item.name;

      const metaEl = document.createElement('div');
      metaEl.className = 'furni-card-meta';
      metaEl.textContent = `${item.xdim}x${item.ydim}${item.canSit ? ' · Sit' : item.canLay ? ' · Bed' : ''}`;

      const actions = document.createElement('div');
      actions.className = 'furni-card-actions';

      const placeBtn = document.createElement('button');
      placeBtn.type = 'button';
      placeBtn.className = 'pixel-btn furni-mini-btn';
      placeBtn.textContent = 'Place';
      placeBtn.addEventListener('click', () => {
        this.opts.onClickSfx();
        this.opts.onStartPlacement({
          classname: item.classname,
          revision: item.revision,
          name: item.name,
          xdim: item.xdim,
          ydim: item.ydim,
          canSit: item.canSit,
          canLay: item.canLay,
          canStand: item.canStand,
          height: item.height,
          dir: 0,
        });
      });

      actions.appendChild(placeBtn);
      card.append(thumb, nameEl, metaEl, actions);
      frag.appendChild(card);
    }

    grid.appendChild(frag);
    this.opts.footerInfoEl.textContent = `${list.length} stack(s) in your bag`;
  }
}
