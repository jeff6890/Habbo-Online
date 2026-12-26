import { apiFetch } from './api';
import type { NavigatorRoom } from './types';

export interface NavigatorOptions {
  modal: HTMLDivElement;
  closeBtn: HTMLButtonElement;
  tabs: {
    active: HTMLButtonElement;
    all: HTMLButtonElement;
    mine: HTMLButtonElement;
    create: HTMLButtonElement;
  };
  listPane: HTMLDivElement;
  searchInput: HTMLInputElement;
  refreshBtn: HTMLButtonElement;
  roomsListEl: HTMLDivElement;
  createPane: HTMLDivElement;
  createForm: HTMLFormElement;
  createNameInput: HTMLInputElement;
  createDescInput: HTMLInputElement;
  createAccessSelect: HTMLSelectElement;
  createSizeSelect: HTMLSelectElement;
  createStatusEl: HTMLDivElement;
  isSignedIn: () => boolean;
  getCurrentRoomId: () => string;
  onEnterRoom: (roomId: string) => void;
  onRequireAuth: (message: string) => void;
  onToast: (message: string) => void;
  onClickSfx: () => void;
}

type NavTab = 'active' | 'all' | 'mine' | 'create';

export class NavigatorController {
  private opts: NavigatorOptions;
  private currentTab: NavTab = 'active';

  constructor(opts: NavigatorOptions) {
    this.opts = opts;
    this.bindEvents();
  }

  private bindEvents(): void {
    this.opts.closeBtn.addEventListener('click', () => {
      this.opts.onClickSfx();
      this.close();
    });

    const tabMap: [NavTab, HTMLButtonElement][] = [
      ['active', this.opts.tabs.active],
      ['all', this.opts.tabs.all],
      ['mine', this.opts.tabs.mine],
      ['create', this.opts.tabs.create],
    ];
    for (const [tab, btn] of tabMap) {
      btn.addEventListener('click', () => {
        this.opts.onClickSfx();
        void this.switchTab(tab);
      });
    }

    this.opts.refreshBtn.addEventListener('click', () => {
      this.opts.onClickSfx();
      void this.loadRooms();
    });

    this.opts.searchInput.addEventListener('input', () => {
      if (this.currentTab === 'active' || this.currentTab === 'all' || this.currentTab === 'mine') {
        void this.loadRooms();
      }
    });

    this.opts.createForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      this.opts.onClickSfx();
      if (!this.opts.isSignedIn()) {
        this.opts.onRequireAuth('Sign in or register an account to create a room.');
        return;
      }
      const name = this.opts.createNameInput.value.trim();
      if (!name) {
        this.opts.createStatusEl.textContent = 'Please enter a room name.';
        this.opts.createStatusEl.className = 'habbo-status err';
        return;
      }
      const sizeParts = this.opts.createSizeSelect.value.split('x').map(Number);
      const cols = sizeParts[0] || 8;
      const rows = sizeParts[1] || 12;

      this.opts.createStatusEl.textContent = 'Creating room...';
      this.opts.createStatusEl.className = 'habbo-status';
      try {
        const res = await apiFetch<{ room: { id: string; name: string } }>('/api/rooms', {
          method: 'POST',
          body: JSON.stringify({
            name,
            description: this.opts.createDescInput.value.trim(),
            accessMode: this.opts.createAccessSelect.value === 'locked' ? 'locked' : 'open',
            cols,
            rows,
          }),
        });
        this.opts.createNameInput.value = '';
        this.opts.createDescInput.value = '';
        this.opts.createStatusEl.textContent = `Created "${res.room.name}"!`;
        this.opts.createStatusEl.className = 'habbo-status ok';
        this.close();
        this.opts.onEnterRoom(res.room.id);
      } catch (err) {
        this.opts.createStatusEl.textContent =
          err instanceof Error ? err.message : 'Failed to create room';
        this.opts.createStatusEl.className = 'habbo-status err';
      }
    });
  }

  public isOpen(): boolean {
    return this.opts.modal.classList.contains('open');
  }

  public async open(initialTab: NavTab = 'active'): Promise<void> {
    this.opts.modal.classList.add('open');
    await this.switchTab(initialTab);
  }

  public close(): void {
    this.opts.modal.classList.remove('open');
  }

  private async switchTab(tab: NavTab): Promise<void> {
    this.currentTab = tab;
    this.opts.tabs.active.classList.toggle('active', tab === 'active');
    this.opts.tabs.all.classList.toggle('active', tab === 'all');
    this.opts.tabs.mine.classList.toggle('active', tab === 'mine');
    this.opts.tabs.create.classList.toggle('active', tab === 'create');

    const isList = tab === 'active' || tab === 'all' || tab === 'mine';
    this.opts.listPane.style.display = isList ? 'flex' : 'none';
    this.opts.createPane.style.display = tab === 'create' ? 'flex' : 'none';

    if (isList) {
      await this.loadRooms();
    }
  }

  private async loadRooms(): Promise<void> {
    const listEl = this.opts.roomsListEl;
    if (this.currentTab === 'mine' && !this.opts.isSignedIn()) {
      listEl.innerHTML =
        '<div class="looks-loading">Sign in or create an account to view and manage your rooms.</div>';
      return;
    }

    listEl.innerHTML = '<div class="looks-loading">Loading rooms...</div>';
    try {
      const filter = this.currentTab === 'mine' ? 'mine' : this.currentTab === 'active' ? 'active' : 'all';
      const q = this.opts.searchInput.value.trim();
      const params = new URLSearchParams({ filter, q });
      const res = await apiFetch<{ rooms: NavigatorRoom[] }>(`/api/rooms?${params.toString()}`);

      listEl.innerHTML = '';
      if (res.rooms.length === 0) {
        listEl.innerHTML = '<div class="looks-loading">No rooms found matching that filter.</div>';
        return;
      }

      const currentRoomId = this.opts.getCurrentRoomId();
      const frag = document.createDocumentFragment();
      for (const room of res.rooms) {
        const card = document.createElement('div');
        card.className = `nav-room-card${room.id === currentRoomId ? ' current' : ''}`;

        const info = document.createElement('div');
        info.className = 'nav-room-info';

        const titleRow = document.createElement('div');
        titleRow.className = 'nav-room-title case-text';
        titleRow.textContent = `${room.accessMode === 'locked' ? '[Locked] ' : ''}${room.name}`;

        const metaRow = document.createElement('div');
        metaRow.className = 'nav-room-meta case-text';
        metaRow.textContent = `[${room.category || 'Chat'}] Owner: ${room.ownerUsername}${room.description ? ` — ${room.description}` : ''}`;

        info.append(titleRow, metaRow);

        const rightCol = document.createElement('div');
        rightCol.className = 'nav-room-right';

        const pop = document.createElement('span');
        pop.className = `nav-room-pop${room.onlineCount > 0 ? ' active' : ''}`;
        pop.textContent = `${room.onlineCount}/${room.maxUsers}`;

        const enterBtn = document.createElement('button');
        enterBtn.type = 'button';
        enterBtn.className = 'pixel-btn';
        enterBtn.textContent = room.id === currentRoomId ? 'Here' : 'Enter';
        enterBtn.disabled = room.id === currentRoomId;
        enterBtn.addEventListener('click', () => {
          this.opts.onClickSfx();
          this.close();
          this.opts.onEnterRoom(room.id);
        });

        rightCol.append(pop, enterBtn);
        card.append(info, rightCol);
        frag.appendChild(card);
      }

      listEl.appendChild(frag);
    } catch (err) {
      listEl.innerHTML = `<div class="looks-loading">${
        err instanceof Error ? err.message : 'Unable to load rooms'
      }</div>`;
    }
  }
}
