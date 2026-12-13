import { apiFetch } from './api';
import type { NavigatorRoom, RoomInitPayload, RoomRightEntry } from './types';

export interface NavigatorOptions {
  modal: HTMLDivElement;
  closeBtn: HTMLButtonElement;
  tabs: {
    active: HTMLButtonElement;
    all: HTMLButtonElement;
    mine: HTMLButtonElement;
    create: HTMLButtonElement;
    settings: HTMLButtonElement;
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
  settingsPane: HTMLDivElement;
  settingsForm: HTMLFormElement;
  settingsNameInput: HTMLInputElement;
  settingsDescInput: HTMLInputElement;
  settingsAccessSelect: HTMLSelectElement;
  settingsMaxSelect: HTMLSelectElement;
  settingsWallColor: HTMLInputElement;
  settingsFloorColor: HTMLInputElement;
  settingsStatusEl: HTMLDivElement;
  rightsGrantInput: HTMLInputElement;
  rightsGrantBtn: HTMLButtonElement;
  rightsListEl: HTMLDivElement;
  isSignedIn: () => boolean;
  getCurrentRoomId: () => string;
  onEnterRoom: (roomId: string) => void;
  onRequireAuth: (message: string) => void;
  onToast: (message: string) => void;
  onClickSfx: () => void;
}

type NavTab = 'active' | 'all' | 'mine' | 'create' | 'settings';

export class NavigatorController {
  private opts: NavigatorOptions;
  private currentTab: NavTab = 'active';
  private roomMeta: Pick<
    RoomInitPayload,
    | 'roomId'
    | 'roomName'
    | 'roomDescription'
    | 'isOwner'
    | 'wallColor'
    | 'floorColor'
    | 'accessMode'
    | 'maxUsers'
    | 'rightsList'
  > | null = null;

  constructor(opts: NavigatorOptions) {
    this.opts = opts;
    this.bindEvents();
  }

  private bindEvents(): void {
    this.opts.closeBtn.addEventListener('click', () => {
      this.opts.onClickSfx();
      this.close();
    });

    this.opts.modal.addEventListener('click', (e) => {
      if (e.target === this.opts.modal) this.close();
    });

    const tabMap: [NavTab, HTMLButtonElement][] = [
      ['active', this.opts.tabs.active],
      ['all', this.opts.tabs.all],
      ['mine', this.opts.tabs.mine],
      ['create', this.opts.tabs.create],
      ['settings', this.opts.tabs.settings],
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

    this.opts.settingsForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      this.opts.onClickSfx();
      if (!this.roomMeta || !this.roomMeta.isOwner) return;

      this.opts.settingsStatusEl.textContent = 'Saving...';
      this.opts.settingsStatusEl.className = 'habbo-status';
      try {
        await apiFetch(`/api/rooms/${encodeURIComponent(this.roomMeta.roomId)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: this.opts.settingsNameInput.value.trim(),
            description: this.opts.settingsDescInput.value.trim(),
            accessMode: this.opts.settingsAccessSelect.value === 'locked' ? 'locked' : 'open',
            maxUsers: Number(this.opts.settingsMaxSelect.value || 25),
            wallColor: this.opts.settingsWallColor.value,
            floorColor: this.opts.settingsFloorColor.value,
          }),
        });
        this.opts.settingsStatusEl.textContent = 'Room settings updated!';
        this.opts.settingsStatusEl.className = 'habbo-status ok';
      } catch (err) {
        this.opts.settingsStatusEl.textContent =
          err instanceof Error ? err.message : 'Failed to update settings';
        this.opts.settingsStatusEl.className = 'habbo-status err';
      }
    });

    this.opts.rightsGrantBtn.addEventListener('click', async () => {
      this.opts.onClickSfx();
      if (!this.roomMeta || !this.roomMeta.isOwner) return;
      const username = this.opts.rightsGrantInput.value.trim();
      if (!username) return;
      try {
        const res = await apiFetch<{ rightsList: RoomRightEntry[] }>(
          `/api/rooms/${encodeURIComponent(this.roomMeta.roomId)}/rights`,
          {
            method: 'POST',
            body: JSON.stringify({ username }),
          }
        );
        this.opts.rightsGrantInput.value = '';
        this.updateRightsList(res.rightsList);
        this.opts.onToast(`Gave room rights to ${username}`);
      } catch (err) {
        this.opts.onToast(err instanceof Error ? err.message : 'Could not grant rights');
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

  public syncRoomState(payload: RoomInitPayload): void {
    this.roomMeta = {
      roomId: payload.roomId,
      roomName: payload.roomName,
      roomDescription: payload.roomDescription,
      isOwner: payload.isOwner,
      wallColor: payload.wallColor,
      floorColor: payload.floorColor,
      accessMode: payload.accessMode,
      maxUsers: payload.maxUsers,
      rightsList: payload.rightsList,
    };
    this.opts.tabs.settings.style.display = payload.isOwner ? '' : 'none';
    if (!payload.isOwner && this.currentTab === 'settings') {
      void this.switchTab('active');
    } else if (this.currentTab === 'settings') {
      this.populateSettingsForm();
    }
  }

  public syncSettingsUpdate(patch: {
    name: string;
    description: string;
    wallColor: string;
    floorColor: string;
    accessMode: 'open' | 'locked';
    maxUsers: number;
  }): void {
    if (!this.roomMeta) return;
    this.roomMeta.roomName = patch.name;
    this.roomMeta.roomDescription = patch.description;
    this.roomMeta.wallColor = patch.wallColor;
    this.roomMeta.floorColor = patch.floorColor;
    this.roomMeta.accessMode = patch.accessMode;
    this.roomMeta.maxUsers = patch.maxUsers;
    if (this.currentTab === 'settings') {
      this.populateSettingsForm();
    }
  }

  public updateRightsList(rightsList: RoomRightEntry[]): void {
    if (this.roomMeta) {
      this.roomMeta.rightsList = rightsList;
    }
    this.renderRightsList();
  }

  private async switchTab(tab: NavTab): Promise<void> {
    this.currentTab = tab;
    this.opts.tabs.active.classList.toggle('active', tab === 'active');
    this.opts.tabs.all.classList.toggle('active', tab === 'all');
    this.opts.tabs.mine.classList.toggle('active', tab === 'mine');
    this.opts.tabs.create.classList.toggle('active', tab === 'create');
    this.opts.tabs.settings.classList.toggle('active', tab === 'settings');

    const isList = tab === 'active' || tab === 'all' || tab === 'mine';
    this.opts.listPane.style.display = isList ? 'flex' : 'none';
    this.opts.createPane.style.display = tab === 'create' ? 'flex' : 'none';
    this.opts.settingsPane.style.display = tab === 'settings' ? 'flex' : 'none';

    if (isList) {
      await this.loadRooms();
    } else if (tab === 'settings') {
      this.populateSettingsForm();
    }
  }

  private populateSettingsForm(): void {
    if (!this.roomMeta) return;
    this.opts.settingsNameInput.value = this.roomMeta.roomName;
    this.opts.settingsDescInput.value = this.roomMeta.roomDescription;
    this.opts.settingsAccessSelect.value = this.roomMeta.accessMode;
    this.opts.settingsMaxSelect.value = String(this.roomMeta.maxUsers);
    this.opts.settingsWallColor.value = this.roomMeta.wallColor;
    this.opts.settingsFloorColor.value = this.roomMeta.floorColor;
    this.opts.settingsStatusEl.textContent = '';
    this.renderRightsList();
  }

  private renderRightsList(): void {
    const el = this.opts.rightsListEl;
    el.innerHTML = '';
    const list = this.roomMeta?.rightsList ?? [];
    if (list.length === 0) {
      el.innerHTML = '<div class="history-empty">No other users currently have rights in this room.</div>';
      return;
    }
    for (const r of list) {
      const row = document.createElement('div');
      row.className = 'rights-row';

      const name = document.createElement('span');
      name.className = 'case-text';
      name.textContent = r.username;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'customize-close';
      btn.textContent = 'Revoke';
      btn.addEventListener('click', async () => {
        if (!this.roomMeta) return;
        this.opts.onClickSfx();
        try {
          const res = await apiFetch<{ rightsList: RoomRightEntry[] }>(
            `/api/rooms/${encodeURIComponent(this.roomMeta.roomId)}/rights/${encodeURIComponent(r.accountId)}`,
            { method: 'DELETE' }
          );
          this.updateRightsList(res.rightsList);
        } catch (err) {
          this.opts.onToast(err instanceof Error ? err.message : 'Could not revoke rights');
        }
      });

      row.append(name, btn);
      el.appendChild(row);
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
        metaRow.textContent = `Owner: ${room.ownerUsername}${room.description ? ` — ${room.description}` : ''}`;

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
