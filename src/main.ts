import Phaser from 'phaser';
import { apiFetch, getAuthToken, setAuthToken } from './api';
import { LoftAudio } from './audio';
import {
  AVATAR_COLOR_PRESETS,
  DEFAULT_AVATAR_COLORS,
  buildHabboAvatarUrl,
  normalizeAvatarColors,
  toLocalHabboProxyUrl,
} from './avatarRenderer';
import { FurniCatalogController } from './furniCatalog';
import { NavigatorController } from './navigator';
import { loadSetting, saveSetting } from './platform';
import { LoftRealtimeClient } from './realtime';
import { LoftScene } from './scenes/LoftScene';
import type {
  AccountUser,
  AvatarAction,
  AvatarColorPart,
  AvatarColors,
  ChatMessageData,
  ChatMode,
  FriendEntry,
  GameHandle,
  PlacedFurni,
  RemotePlayerState,
  RoomCategory,
  RoomRightEntry,
  ServerRealtimeEvent,
} from './types';
import { HabboWardrobeController, lookupHabboUser } from './wardrobe';

async function bootstrap(): Promise<void> {
  if (document.fonts?.ready) {
    await Promise.race([
      document.fonts.ready,
      new Promise<void>((resolve) => setTimeout(resolve, 600)),
    ]);
  }

  const audio = new LoftAudio();
  const loftScene = new LoftScene();
  loftScene.attachAudio(audio);

  const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.AUTO,
    parent: 'game-container',
    width: window.innerWidth,
    height: window.innerHeight,
    backgroundColor: '#000000',
    pixelArt: true,
    antialias: false,
    roundPixels: true,
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.NO_CENTER,
    },
    scene: [loftScene],
  };

  const phaserGame = new Phaser.Game(config);
  phaserGame.canvas?.addEventListener('webglcontextlost', (e) => e.preventDefault());
  phaserGame.canvas?.addEventListener('contextmenu', (e) => e.preventDefault());

  // DOM References
  const titleOverlay = document.getElementById('title-overlay') as HTMLDivElement;
  const titleAuthTabLogin = document.getElementById('title-auth-tab-login') as HTMLButtonElement;
  const titleAuthTabRegister = document.getElementById('title-auth-tab-register') as HTMLButtonElement;
  const titleAuthForm = document.getElementById('title-auth-form') as HTMLFormElement;
  const titleAuthUsername = document.getElementById('title-auth-username') as HTMLInputElement;
  const titleAuthPassword = document.getElementById('title-auth-password') as HTMLInputElement;
  const titleAuthHabboRow = document.getElementById('title-auth-habbo-row') as HTMLDivElement;
  const titleAuthHabbo = document.getElementById('title-auth-habbo') as HTMLInputElement;
  const titleAuthStatus = document.getElementById('title-auth-status') as HTMLDivElement;
  const titleAuthSubmitBtn = document.getElementById('title-auth-submit-btn') as HTMLButtonElement;
  let titleAuthMode: 'login' | 'register' = 'login';
  const uiOverlay = document.getElementById('ui-overlay') as HTMLDivElement;
  const habboSidebar = document.getElementById('habbo-sidebar') as HTMLElement;
  const sidebarDragHandle = document.getElementById('sidebar-drag-handle') as HTMLDivElement;
  const sidebarHideBtn = document.getElementById('sidebar-hide-btn') as HTMLButtonElement;
  const sbSubviewBack = document.getElementById('sb-subview-back') as HTMLButtonElement;
  const sbSubviewTitle = document.getElementById('sb-subview-title') as HTMLSpanElement;
  const sbSubviewClose = document.getElementById('sb-subview-close') as HTMLButtonElement;
  const sidebarResizeHandles = Array.from(
    document.querySelectorAll<HTMLDivElement>('.sb-resize-handle')
  );
  const sidebarConnEmblem = document.getElementById('sidebar-conn-emblem') as HTMLSpanElement;
  const sidebarPingText = document.getElementById('sidebar-ping-text') as HTMLSpanElement;
  const sidebarAvatarTrigger = document.getElementById('sidebar-avatar-trigger') as HTMLDivElement;
  const sidebarAvatarImg = document.getElementById('sidebar-avatar-img') as HTMLImageElement;
  const sidebarMottoBox = document.getElementById('sidebar-motto-box') as HTMLDivElement;
  const sidebarMotto = document.getElementById('sidebar-motto') as HTMLSpanElement;
  const sidebarMottoInput = document.getElementById('sidebar-motto-input') as HTMLInputElement;
  const sidebarAccountTitle = document.getElementById('sidebar-account-title') as HTMLDivElement;
  const sidebarAccountSub = document.getElementById('sidebar-account-sub') as HTMLDivElement;
  const chatDock = document.getElementById('chat-dock') as HTMLDivElement;
  const bottomRightActions = document.getElementById('bottom-right-actions') as HTMLDivElement;
  const bottomLogoutBtn = document.getElementById('bottom-logout-btn') as HTMLButtonElement;
  const dockProxyButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-proxy-click]'));
  const navigatorModal = document.getElementById('navigator-modal') as HTMLDivElement;
  const furniModal = document.getElementById('furni-modal') as HTMLDivElement;
  const roomTitleText = document.getElementById('room-title-text') as HTMLSpanElement;
  const roomVisitorsBadge = document.getElementById('room-visitors-badge') as HTMLSpanElement;
  const onlineBadge = document.getElementById('online-badge') as HTMLSpanElement;
  let totalOnlineCount = 1;

  const accountBtn = document.getElementById('account-btn') as HTMLButtonElement;
  const roomsBtn = document.getElementById('rooms-btn') as HTMLButtonElement;
  const furniBtn = document.getElementById('furni-btn') as HTMLButtonElement;
  const friendsBtn = document.getElementById('friends-btn') as HTMLButtonElement;
  const historyBtn = document.getElementById('history-btn') as HTMLButtonElement;
  const historyPanel = document.getElementById('history-panel') as HTMLDivElement;
  const historyList = document.getElementById('history-list') as HTMLDivElement;
  const historyEmpty = document.getElementById('history-empty') as HTMLDivElement;
  const historyClear = document.getElementById('history-clear') as HTMLButtonElement;
  const historyClose = document.getElementById('history-close') as HTMLButtonElement;
  const looksBtn = document.getElementById('looks-btn') as HTMLButtonElement;
  const customizePanel = document.getElementById('customize-panel') as HTMLDivElement;
  const customizeRows = document.getElementById('customize-rows') as HTMLDivElement;
  const customizeClose = document.getElementById('customize-close') as HTMLButtonElement;
  const customizeReset = document.getElementById('customize-reset') as HTMLButtonElement;
  const habboPanelInput = document.getElementById('habbo-panel-input') as HTMLInputElement;
  const habboPanelLoad = document.getElementById('habbo-panel-load') as HTMLButtonElement;
  const habboPanelClear = document.getElementById('habbo-panel-clear') as HTMLButtonElement;
  const habboPanelStatus = document.getElementById('habbo-panel-status') as HTMLDivElement;
  const roomsControlsSection = document.getElementById('rooms-controls-section') as HTMLDivElement;
  const expandBtn = document.getElementById('expand-btn') as HTMLButtonElement;
  const rightsBtn = document.getElementById('rights-btn') as HTMLButtonElement;
  const roomSettingsBtn = document.getElementById('room-settings-btn') as HTMLButtonElement;
  const buildHint = document.getElementById('build-hint') as HTMLDivElement;
  const fpHelpText = document.getElementById('fp-help-text') as HTMLDivElement;
  const fpActionSep = document.getElementById('fp-action-sep') as HTMLSpanElement;
  const fpActionAddBtn = document.getElementById('fp-action-add') as HTMLButtonElement;
  const fpActionDeleteBtn = document.getElementById('fp-action-delete') as HTMLButtonElement;
  const fpUndoBtn = document.getElementById('fp-undo-btn') as HTMLButtonElement;
  const fpCloseBtn = document.getElementById('fp-close-btn') as HTMLButtonElement;
  const fpToolBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-fp-tool]'));
  const muteBtn = document.getElementById('mute-btn') as HTMLButtonElement;

  const avatarActionMenu = document.getElementById('avatar-action-menu') as HTMLDivElement;
  const avatarMenuName = document.getElementById('avatar-menu-name') as HTMLDivElement;
  const avatarMenuSelfActions = document.getElementById('avatar-menu-self-actions') as HTMLDivElement;
  const avatarMenuDanceActions = document.getElementById('avatar-menu-dance-actions') as HTMLDivElement;
  const avatarMenuDanceToggleBtn = document.getElementById('avatar-menu-dance-toggle') as HTMLButtonElement;
  const avatarMenuDanceBackBtn = document.getElementById('avatar-menu-dance-back') as HTMLButtonElement;
  const avatarMenuRemoteActions = document.getElementById('avatar-menu-remote-actions') as HTMLDivElement;
  const avatarMenuWhisperBtn = document.getElementById('avatar-menu-whisper') as HTMLButtonElement;
  const avatarMenuRespectBtn = document.getElementById('avatar-menu-respect') as HTMLButtonElement;
  const avatarMenuRightsBtn = document.getElementById('avatar-menu-rights') as HTMLButtonElement;
  const avatarMenuBotActions = document.getElementById('avatar-menu-bot-actions') as HTMLDivElement;
  const avatarMenuBotRespectBtn = document.getElementById('avatar-menu-bot-respect') as HTMLButtonElement;
  const avatarMenuBotFreewalkBtn = document.getElementById('avatar-menu-bot-freewalk') as HTMLButtonElement;
  const avatarMenuBotLookBtn = document.getElementById('avatar-menu-bot-look') as HTMLButtonElement;
  const avatarMenuBotMuteBtn = document.getElementById('avatar-menu-bot-mute') as HTMLButtonElement;
  const avatarMenuClose = document.getElementById('avatar-menu-close') as HTMLButtonElement;
  const avatarMenuButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-avatar-action]')
  );

  const chatModeBtn = document.getElementById('chat-mode-btn') as HTMLButtonElement;
  const whisperChip = document.getElementById('whisper-chip') as HTMLSpanElement;
  const whisperTargetLabel = document.getElementById('whisper-target-label') as HTMLSpanElement;
  const whisperClearBtn = document.getElementById('whisper-clear-btn') as HTMLButtonElement;

  const furniBar = document.getElementById('furni-bar') as HTMLDivElement;
  const furniBarIcon = document.getElementById('furni-bar-icon') as HTMLImageElement;
  const furniBarName = document.getElementById('furni-bar-name') as HTMLSpanElement;
  const furniPanelSubdivider = document.getElementById('furni-panel-subdivider') as HTMLDivElement;
  const furniPanelSubactions = document.getElementById('furni-panel-subactions') as HTMLDivElement;
  const furniPlaceMoreBtn = document.getElementById('furni-place-more-btn') as HTMLButtonElement;
  const furniMoveBtn = document.getElementById('furni-move-btn') as HTMLButtonElement;
  const furniRotateBtn = document.getElementById('furni-rotate-btn') as HTMLButtonElement;
  const furniUseBtn = document.getElementById('furni-use-btn') as HTMLButtonElement;
  const furniPickupBtn = document.getElementById('furni-pickup-btn') as HTMLButtonElement;
  const furniBarClose = document.getElementById('furni-bar-close') as HTMLButtonElement;

  const chatForm = document.getElementById('chat-form') as HTMLFormElement;
  const chatInput = document.getElementById('chat-input') as HTMLInputElement;
  const nameBtn = document.getElementById('name-btn') as HTMLButtonElement;
  const nameModal = document.getElementById('name-modal') as HTMLDivElement;
  const nicknameInput = document.getElementById('nickname-input') as HTMLInputElement;
  const nameSaveBtn = document.getElementById('name-save') as HTMLButtonElement;
  const toastEl = document.getElementById('loft-toast') as HTMLDivElement;

  // Player Infostand Card
  const playerCard = document.getElementById('player-card') as HTMLDivElement;
  const playerCardClose = document.getElementById('player-card-close') as HTMLButtonElement;
  const playerCardImg = document.getElementById('player-card-img') as HTMLImageElement;
  const playerCardName = document.getElementById('player-card-name') as HTMLDivElement;
  const playerCardRole = document.getElementById('player-card-role') as HTMLDivElement;
  const playerCardRespects = document.getElementById('player-card-respects') as HTMLDivElement;
  const playerCardMotto = document.getElementById('player-card-motto') as HTMLDivElement;
  const playerCardMottoText = document.getElementById('player-card-motto-text') as HTMLSpanElement;
  const playerCardMottoInput = document.getElementById('player-card-motto-input') as HTMLInputElement;
  const cardRespectBtn = document.getElementById('card-respect-btn') as HTMLButtonElement;
  const cardFriendBtn = document.getElementById('card-friend-btn') as HTMLButtonElement;
  const cardRightsBtn = document.getElementById('card-rights-btn') as HTMLButtonElement;
  const cardKickBtn = document.getElementById('card-kick-btn') as HTMLButtonElement;

  // Wardrobe Modal
  const looksModal = document.getElementById('looks-modal') as HTMLDivElement;
  const looksClose = document.getElementById('looks-close') as HTMLButtonElement;
  const looksPreviewImg = document.getElementById('looks-preview-img') as HTMLImageElement;
  const looksRotateLeft = document.getElementById('looks-rotate-left') as HTMLButtonElement;
  const looksRotateRight = document.getElementById('looks-rotate-right') as HTMLButtonElement;
  const looksFigureReadout = document.getElementById('looks-figure-readout') as HTMLDivElement;
  const looksImportInput = document.getElementById('looks-import-input') as HTMLInputElement;
  const looksImportBtn = document.getElementById('looks-import-btn') as HTMLButtonElement;
  const looksImportStatus = document.getElementById('looks-import-status') as HTMLDivElement;
  const looksRandomize = document.getElementById('looks-randomize') as HTMLButtonElement;
  const looksApply = document.getElementById('looks-apply') as HTMLButtonElement;
  const looksTabs = document.getElementById('looks-tabs') as HTMLDivElement;
  const looksGender = document.getElementById('looks-gender') as HTMLSelectElement;
  const looksClub = document.getElementById('looks-club') as HTMLSelectElement;
  const looksSearch = document.getElementById('looks-search') as HTMLInputElement;
  const looksGrid = document.getElementById('looks-grid') as HTMLDivElement;
  const looksFooterInfo = document.getElementById('looks-footer-info') as HTMLSpanElement;
  const looksPager = document.getElementById('looks-pager') as HTMLDivElement;
  const looksPrevBtn = document.getElementById('looks-prev-btn') as HTMLButtonElement;
  const looksPageInfo = document.getElementById('looks-page-info') as HTMLSpanElement;
  const looksNextBtn = document.getElementById('looks-next-btn') as HTMLButtonElement;
  const looksColorHead = document.getElementById('looks-color-head') as HTMLDivElement;
  const looksColorC1 = document.getElementById('looks-color-c1') as HTMLButtonElement;
  const looksColorC2 = document.getElementById('looks-color-c2') as HTMLButtonElement;
  const looksPalette = document.getElementById('looks-palette') as HTMLDivElement;

  // Account Modal
  const accountModal = document.getElementById('account-modal') as HTMLDivElement;
  const accountClose = document.getElementById('account-close') as HTMLButtonElement;
  const accountAuthView = document.getElementById('account-auth-view') as HTMLDivElement;
  const accountProfileView = document.getElementById('account-profile-view') as HTMLDivElement;
  const authTabLogin = document.getElementById('auth-tab-login') as HTMLButtonElement;
  const authTabRegister = document.getElementById('auth-tab-register') as HTMLButtonElement;
  const accountAuthForm = document.getElementById('account-auth-form') as HTMLFormElement;
  const authUsername = document.getElementById('auth-username') as HTMLInputElement;
  const authPassword = document.getElementById('auth-password') as HTMLInputElement;
  const authStatus = document.getElementById('auth-status') as HTMLDivElement;
  const authSubmitBtn = document.getElementById('auth-submit-btn') as HTMLButtonElement;
  const profileUsername = document.getElementById('profile-username') as HTMLDivElement;
  const profileStats = document.getElementById('profile-stats') as HTMLDivElement;
  const profileStatus = document.getElementById('profile-status') as HTMLDivElement;
  const accountMyRoomBtn = document.getElementById('account-myroom-btn') as HTMLButtonElement;
  const accountLogoutBtn = document.getElementById('account-logout-btn') as HTMLButtonElement;
  const cameraFollowToggle = document.getElementById('camera-follow-toggle') as HTMLButtonElement;

  // Friends Modal
  const friendsModal = document.getElementById('friends-modal') as HTMLDivElement;
  const friendsClose = document.getElementById('friends-close') as HTMLButtonElement;
  const friendsAddInput = document.getElementById('friends-add-input') as HTMLInputElement;
  const friendsAddBtn = document.getElementById('friends-add-btn') as HTMLButtonElement;
  const friendsList = document.getElementById('friends-list') as HTMLDivElement;

  // Room Rights Modal
  const rightsModal = document.getElementById('rights-modal') as HTMLDivElement;
  const rightsClose = document.getElementById('rights-close') as HTMLButtonElement;
  const rightsSearchInput = document.getElementById('rights-search-input') as HTMLInputElement;
  const rightsSearchGrantBtn = document.getElementById('rights-search-grant-btn') as HTMLButtonElement;
  const rightsRoomUsersList = document.getElementById('rights-room-users-list') as HTMLDivElement;
  const rightsHoldersList = document.getElementById('rights-holders-list') as HTMLDivElement;

  // Room Settings Modal
  const roomSettingsModal = document.getElementById('room-settings-modal') as HTMLDivElement;
  const roomSettingsClose = document.getElementById('room-settings-close') as HTMLButtonElement;
  const roomSettingsForm = document.getElementById('room-settings-form') as HTMLFormElement;
  const roomSettingsNameInput = document.getElementById('room-settings-name-input') as HTMLInputElement;
  const roomSettingsDescInput = document.getElementById('room-settings-desc-input') as HTMLInputElement;
  const roomSettingsCategorySelect = document.getElementById(
    'room-settings-category-select'
  ) as HTMLSelectElement;
  const roomSettingsAccessSelect = document.getElementById(
    'room-settings-access-select'
  ) as HTMLSelectElement;
  const roomSettingsMaxSelect = document.getElementById(
    'room-settings-max-select'
  ) as HTMLSelectElement;
  const roomSettingsWallInput = document.getElementById('room-settings-wall-input') as HTMLInputElement;
  const roomSettingsFloorInput = document.getElementById('room-settings-floor-input') as HTMLInputElement;
  const roomSettingsStatus = document.getElementById('room-settings-status') as HTMLDivElement;
  const roomSettingsRightsInput = document.getElementById(
    'room-settings-rights-input'
  ) as HTMLInputElement;
  const roomSettingsRightsGrantBtn = document.getElementById(
    'room-settings-rights-grant'
  ) as HTMLButtonElement;
  const roomSettingsRightsList = document.getElementById(
    'room-settings-rights-list'
  ) as HTMLDivElement;
  let currentRoomMeta = {
    description: '',
    accessMode: 'open' as 'open' | 'locked',
    maxUsers: 25,
    wallColor: '#b2b4bc',
    floorColor: '#99986c',
  };

  const STYLE_PARTS: { part: AvatarColorPart; label: string }[] = [
    { part: 'hair', label: 'Hair' },
    { part: 'scarf', label: 'Scarf' },
    { part: 'shirt', label: 'Shirt' },
    { part: 'pants', label: 'Pants' },
    { part: 'shoes', label: 'Shoes' },
  ];

  const swatchButtonsByPart = new Map<AvatarColorPart, HTMLButtonElement[]>();
  const pickerByPart = new Map<AvatarColorPart, HTMLInputElement>();
  const hexLabelByPart = new Map<AvatarColorPart, HTMLSpanElement>();
  const seenChatKeys = new Set<string>();

  let isWsConnected = false;
  let currentPingMs: number | null = null;
  let currentUser: AccountUser | null = null;
  let authMode: 'login' | 'register' = 'login';
  let chatMode: 'say' | 'shout' = 'say';
  let whisperTarget: { id: string; name: string } | null = null;
  let selectedFurni: PlacedFurni | null = null;
  let inspectedPlayer: RemotePlayerState | 'self' | null = null;
  let avatarMenuTarget: RemotePlayerState | 'self' | null = null;
  let currentRoomRightsList: RoomRightEntry[] = [];
  let toastTimer: number | null = null;
  const latestAvatarAnchors = new Map<string, { x: number; y: number }>();

  const showToast = (message: string, durationMs = 3400) => {
    toastEl.textContent = message;
    toastEl.classList.add('visible');
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
    }
    toastTimer = window.setTimeout(() => {
      toastTimer = null;
      toastEl.classList.remove('visible');
    }, durationMs);
  };

  const syncDockProxyStates = () => {
    accountBtn.classList.toggle('active', accountModal.classList.contains('open'));
    looksBtn.classList.toggle('active', looksModal.classList.contains('open'));
    historyBtn.classList.toggle('active', historyPanel.classList.contains('open'));
    furniBtn.classList.toggle('active', furniModal.classList.contains('open'));
    roomsBtn.classList.toggle('active', navigatorModal.classList.contains('open'));
    friendsBtn.classList.toggle('active', friendsModal.classList.contains('open'));
    for (const btn of dockProxyButtons) {
      const targetId = btn.dataset.proxyClick;
      if (!targetId) continue;
      const target = document.getElementById(targetId);
      btn.classList.toggle('active', Boolean(target?.classList.contains('active')));
    }
  };

  const updateSidebarAvatar = () => {
    const look = loftScene.getLocalLook();
    sidebarAvatarImg.src =
      look.figure || look.username
        ? toLocalHabboProxyUrl(buildHabboAvatarUrl(look, 0, false))
        : 'assets/sprites/avatar/idle_se.png';
  };

  const updateOnlineBadge = () => {
    const roomCount = loftScene.getOnlineCount();
    const overallCount = Math.max(roomCount, totalOnlineCount);
    let signalLevel = 0;
    if (isWsConnected && currentPingMs !== null) {
      if (currentPingMs <= 200) signalLevel = 4;
      else if (currentPingMs <= 400) signalLevel = 3;
      else if (currentPingMs <= 700) signalLevel = 2;
      else signalLevel = 1;
    } else if (isWsConnected) {
      signalLevel = 4;
    }
    sidebarConnEmblem.classList.toggle('online', isWsConnected);
    sidebarConnEmblem.dataset.level = String(signalLevel);
    sidebarPingText.textContent = isWsConnected
      ? currentPingMs !== null
        ? `${currentPingMs}ms`
        : '-- ms'
      : 'offline';
    sidebarConnEmblem.title = isWsConnected
      ? currentPingMs !== null
        ? `Connected · ${currentPingMs} ms`
        : 'Connected'
      : 'Reconnecting...';
    roomVisitorsBadge.textContent = isWsConnected ? `${roomCount} in room` : '0 in room';
    onlineBadge.classList.toggle('offline', !isWsConnected);
    document.getElementById('online-badge-wrap')?.classList.toggle('offline', !isWsConnected);
    onlineBadge.textContent = isWsConnected ? `${overallCount} online` : 'reconnecting...';
    roomTitleText.textContent = loftScene.getRoomName() || 'Hubbo Hotel';
  };

  const updateRightsUI = () => {
    const isOwner = loftScene.getIsOwner();
    roomsControlsSection.style.display = isOwner ? '' : 'none';
    expandBtn.disabled = !isOwner;
    rightsBtn.disabled = !isOwner;
    roomSettingsBtn.disabled = !isOwner;
    expandBtn.title = isOwner
      ? 'Toggle Floorplan editor (B)'
      : 'Only the room owner can edit the floorplan';
    if (!isOwner) {
      rightsModal.classList.remove('open');
      roomSettingsModal.classList.remove('open');
    }
    updateBuildUI();
    updateFurniBarUI(selectedFurni);
  };

  const updateChatModeUI = () => {
    chatModeBtn.classList.toggle('active', chatMode === 'shout');
    chatModeBtn.title =
      chatMode === 'shout'
        ? 'Chat mode: Shout (click for Say)'
        : 'Chat mode: Say (click for Shout, or Shift+Enter)';
    chatInput.placeholder = whisperTarget
      ? `Whisper to ${whisperTarget.name}...`
      : chatMode === 'shout'
      ? 'Shout to the whole room...'
      : 'Click here to chat...';
    if (whisperTarget) {
      whisperChip.classList.add('visible');
      whisperTargetLabel.textContent = `Whisper: ${whisperTarget.name}`;
    } else {
      whisperChip.classList.remove('visible');
    }
  };

  const updateEmoteButtonsUI = () => {
    const act = loftScene.getLocalAction();
    for (const btn of avatarMenuButtons) {
      const btnAct = (btn.dataset.avatarAction ?? '') as AvatarAction;
      const active =
        btnAct !== '' &&
        (act === btnAct || (act === 'sit_wav' && (btnAct === 'sit' || btnAct === 'wav')));
      btn.classList.toggle('active', active);
    }
    const isDancing =
      act === 'dance' || act === 'dance2' || act === 'dance3' || act === 'dance4';
    avatarMenuDanceToggleBtn.classList.toggle('active', isDancing);
  };

  const setDanceSubmenuOpen = (open: boolean) => {
    avatarMenuSelfActions.style.display = open ? 'none' : 'flex';
    avatarMenuSelfActions.style.flexDirection = 'column';
    avatarMenuDanceActions.style.display = open ? 'flex' : 'none';
    avatarMenuDanceActions.style.flexDirection = 'column';
    avatarMenuDanceToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    const targetId = getActiveMenuTargetId();
    if (targetId && avatarActionMenu.classList.contains('open')) {
      const anchor = latestAvatarAnchors.get(targetId);
      if (anchor) {
        positionAvatarActionMenu(anchor.x, anchor.y);
      }
    }
  };

  const positionAvatarActionMenu = (screenX: number, screenTopY: number) => {
    if (!avatarActionMenu.classList.contains('open')) return;
    const w = avatarActionMenu.offsetWidth || 118;
    const h = avatarActionMenu.offsetHeight || 190;
    const left = Math.round(Math.min(window.innerWidth - w - 8, Math.max(8, screenX - w / 2)));
    const top = Math.round(Math.min(window.innerHeight - h - 14, Math.max(8, screenTopY - h - 10)));
    avatarActionMenu.style.left = `${left}px`;
    avatarActionMenu.style.top = `${top}px`;
  };

  const getActiveMenuTargetId = (): string | null =>
    avatarMenuTarget === 'self' ? 'self' : avatarMenuTarget ? avatarMenuTarget.id : null;

  const MUTED_BOTS_KEY = 'hubbo_muted_bots';
  const loadMutedBots = (): Set<string> => {
    try {
      const raw = localStorage.getItem(MUTED_BOTS_KEY);
      if (!raw) return new Set();
      const parsed = JSON.parse(raw);
      return new Set(Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []);
    } catch {
      return new Set();
    }
  };
  const mutedBotIds = loadMutedBots();
  const saveMutedBots = () => {
    try {
      localStorage.setItem(MUTED_BOTS_KEY, JSON.stringify(Array.from(mutedBotIds)));
    } catch {
      // Ignore storage failures
    }
  };
  let editingBotTargetId: string | null = null;
  const isLocalHotelOwner = (): boolean =>
    currentUser?.rank === 'owner' || currentUser?.username?.toLowerCase() === 'playboy';
  const isBotTarget = (target: RemotePlayerState): boolean =>
    Boolean(target.isBot || target.id.startsWith('bot-'));

  const syncAvatarMenuRemoteActions = (target: RemotePlayerState) => {
    avatarMenuName.textContent = target.nickname || 'Guest';
    if (isBotTarget(target)) {
      avatarMenuBotRespectBtn.style.display = currentUser ? '' : 'none';
      const owner = isLocalHotelOwner();
      avatarMenuBotFreewalkBtn.style.display = owner ? '' : 'none';
      avatarMenuBotLookBtn.style.display = owner ? '' : 'none';
      if (owner) {
        const walking = Boolean(target.botFreeWalk);
        avatarMenuBotFreewalkBtn.textContent = walking ? 'Free walk: On' : 'Free walk: Off';
        avatarMenuBotFreewalkBtn.classList.toggle('active', walking);
      }
      const isMuted = mutedBotIds.has(target.id);
      avatarMenuBotMuteBtn.textContent = isMuted ? 'Unmute' : 'Mute';
      avatarMenuBotMuteBtn.classList.toggle('active', isMuted);
      return;
    }
    avatarMenuRespectBtn.style.display = Boolean(target.accountId && currentUser) ? '' : 'none';
    const canManageRights = loftScene.getIsOwner() && !target.isOwner;
    avatarMenuRightsBtn.style.display = canManageRights ? '' : 'none';
    if (canManageRights) {
      const hasRights =
        Boolean(target.hasRights) ||
        (Boolean(target.accountId) &&
          currentRoomRightsList.some((r) => r.accountId === target.accountId));
      avatarMenuRightsBtn.textContent = hasRights ? 'Remove Rights' : 'Give Rights';
    }
  };

  const openAvatarMenu = (target: RemotePlayerState | 'self' | null) => {
    avatarMenuTarget = target;
    const open = target !== null;
    if (target === 'self') {
      avatarMenuName.textContent = currentUser?.username || loftScene.getNickname() || 'You';
      avatarMenuSelfActions.style.display = 'flex';
      avatarMenuSelfActions.style.flexDirection = 'column';
      avatarMenuDanceActions.style.display = 'none';
      avatarMenuDanceToggleBtn.setAttribute('aria-expanded', 'false');
      avatarMenuRemoteActions.style.display = 'none';
      avatarMenuBotActions.style.display = 'none';
      avatarMenuRightsBtn.style.display = 'none';
      updateEmoteButtonsUI();
    } else if (target && isBotTarget(target)) {
      avatarMenuSelfActions.style.display = 'none';
      avatarMenuDanceActions.style.display = 'none';
      avatarMenuRemoteActions.style.display = 'none';
      avatarMenuBotActions.style.display = 'flex';
      avatarMenuBotActions.style.flexDirection = 'column';
      syncAvatarMenuRemoteActions(target);
    } else if (target) {
      avatarMenuSelfActions.style.display = 'none';
      avatarMenuDanceActions.style.display = 'none';
      avatarMenuBotActions.style.display = 'none';
      avatarMenuRemoteActions.style.display = 'flex';
      avatarMenuRemoteActions.style.flexDirection = 'column';
      syncAvatarMenuRemoteActions(target);
    }
    avatarActionMenu.classList.toggle('open', open);
    const targetId = getActiveMenuTargetId();
    loftScene.setAvatarMenuTarget(targetId);
    if (open && targetId) {
      const anchor = latestAvatarAnchors.get(targetId);
      if (anchor) {
        positionAvatarActionMenu(anchor.x, anchor.y);
      }
    }
  };

  const updateFurniBarUI = (item: PlacedFurni | null) => {
    selectedFurni = item;
    if (!item) {
      furniBar.classList.remove('visible');
      return;
    }
    const canEdit = loftScene.getHasRights();
    const isMyItem = currentUser && item.ownerId === currentUser.id;
    const baseName = item.classname.split('*')[0];
    const shopIconUrl =
      item.revision > 0
        ? `https://images.habbo.com/dcr/hof_furni/${item.revision}/${encodeURIComponent(baseName)}_icon.png`
        : `https://images.habbo.com/dcr/hof_furni/0/${encodeURIComponent(baseName)}_icon.png`;
    const previewDir = item.dir === 2 || item.dir === 4 ? item.dir : 2;
    const spriteUrl = `/api/habbo/furni-sprite?classname=${encodeURIComponent(item.classname)}&revision=${item.revision}&dir=${previewDir}&state=${item.state}&v=7`;
    furniBarIcon.style.visibility = 'visible';
    furniBarIcon.alt = item.name;
    furniBarIcon.dataset.fallbackUsed = '';
    furniBarIcon.onerror = () => {
      if (!furniBarIcon.dataset.fallbackUsed) {
        furniBarIcon.dataset.fallbackUsed = '1';
        furniBarIcon.src = shopIconUrl;
      } else {
        furniBarIcon.style.visibility = 'hidden';
      }
    };
    furniBarIcon.src = spriteUrl;
    furniBarName.textContent = item.name;
    furniPanelSubdivider.style.display = canEdit ? '' : 'none';
    furniPanelSubactions.style.display = canEdit ? 'flex' : 'none';
    furniPlaceMoreBtn.style.display = canEdit ? '' : 'none';
    furniMoveBtn.style.display = canEdit ? '' : 'none';
    furniRotateBtn.style.display = canEdit ? '' : 'none';
    furniPickupBtn.style.display = canEdit || isMyItem ? '' : 'none';
    furniBar.classList.add('visible');
  };

  const setRespectsBadge = (el: HTMLElement, count: number) => {
    el.textContent = '';
    const wrap = document.createElement('span');
    wrap.className = 'inline-stat-group';
    const img = document.createElement('img');
    img.className = 'inline-stat-icon';
    img.src = '/assets/aistudio/image_d8eb85cf.png';
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    const txt = document.createElement('span');
    txt.textContent = String(count);
    wrap.append(img, txt);
    el.appendChild(wrap);
  };

  const setCreditsRespectsRow = (el: HTMLElement, credits: number, respects: number) => {
    el.textContent = '';
    const row = document.createElement('span');
    row.className = 'inline-stats-row';

    const creditsWrap = document.createElement('span');
    creditsWrap.className = 'inline-stat-group';
    const cImg = document.createElement('img');
    cImg.className = 'inline-stat-icon';
    cImg.src = '/assets/aistudio/image_4d8d5185.png';
    cImg.alt = '';
    cImg.setAttribute('aria-hidden', 'true');
    const cTxt = document.createElement('span');
    cTxt.textContent = credits.toLocaleString();
    creditsWrap.append(cImg, cTxt);

    const sep = document.createElement('span');
    sep.className = 'sb-counts-sep';
    sep.setAttribute('aria-hidden', 'true');
    sep.textContent = '·';

    const respWrap = document.createElement('span');
    respWrap.className = 'inline-stat-group';
    const rImg = document.createElement('img');
    rImg.className = 'inline-stat-icon';
    rImg.src = '/assets/aistudio/image_d8eb85cf.png';
    rImg.alt = '';
    rImg.setAttribute('aria-hidden', 'true');
    const rTxt = document.createElement('span');
    rTxt.textContent = String(respects);
    respWrap.append(rImg, rTxt);

    row.append(creditsWrap, sep, respWrap);
    el.appendChild(row);
  };

  let editingSidebarMotto = false;
  let editingCardMotto = false;

  const closeSidebarMottoEdit = () => {
    editingSidebarMotto = false;
    sidebarMottoInput.style.display = 'none';
    sidebarMotto.style.display = '';
  };

  const closeCardMottoEdit = () => {
    editingCardMotto = false;
    playerCardMottoInput.style.display = 'none';
    playerCardMottoText.style.display = '';
  };

  const saveMottoValue = async (nextMotto: string) => {
    if (!currentUser) return;
    try {
      const res = await apiFetch<{ user: AccountUser }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ motto: nextMotto.trim() }),
      });
      currentUser = res.user;
      updatePlayerCardUI();
      updateAccountUI();
      showToast('Motto updated!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update motto');
    }
  };

  const updatePlayerCardUI = () => {
    if (!inspectedPlayer) {
      closeCardMottoEdit();
      playerCard.classList.remove('open');
      return;
    }

    if (inspectedPlayer === 'self') {
      const look = loftScene.getLocalLook();
      playerCardImg.src =
        look.figure || look.username
          ? toLocalHabboProxyUrl(buildHabboAvatarUrl(look, 0, false))
          : 'assets/sprites/avatar/idle_se.png';
      playerCardName.textContent = currentUser?.username || loftScene.getNickname();
      playerCardRole.textContent = isLocalHotelOwner()
        ? 'Hotel Owner'
        : loftScene.getIsOwner()
        ? 'Room Owner'
        : loftScene.getHasRights()
        ? 'Room Rights'
        : '';
      setRespectsBadge(playerCardRespects, currentUser?.respectsReceived ?? 0);
      const mottoText = currentUser?.motto ?? '';
      playerCardMottoText.textContent = mottoText || '(No motto set)';
      playerCardMotto.classList.toggle('editable', Boolean(currentUser));
      playerCardMotto.title = currentUser ? 'Click to edit motto (Enter to save)' : '';
      if (!editingCardMotto) {
        playerCardMottoInput.style.display = 'none';
        playerCardMottoText.style.display = '';
        playerCardMottoInput.value = mottoText;
      }
      cardRespectBtn.style.display = 'none';
      cardFriendBtn.style.display = 'none';
      cardRightsBtn.style.display = 'none';
      cardKickBtn.style.display = 'none';
      playerCard.classList.add('open');
      return;
    }

    closeCardMottoEdit();
    const latest =
      loftScene.getRemotePlayers().find((p) => p.id === (inspectedPlayer as RemotePlayerState).id) ??
      inspectedPlayer;
    inspectedPlayer = latest;

    const look = {
      username: latest.habboUsername || undefined,
      figure: latest.habboFigure || undefined,
    };
    playerCardImg.src =
      look.figure || look.username
        ? toLocalHabboProxyUrl(buildHabboAvatarUrl(look, 0, false))
        : 'assets/sprites/avatar/idle_se.png';
    playerCardName.textContent = latest.nickname;
    playerCardRole.textContent = isBotTarget(latest)
      ? 'Hotel Manager Bot'
      : latest.isHotelOwner
      ? 'Hotel Owner'
      : latest.isOwner
      ? 'Room Owner'
      : latest.hasRights
      ? 'Room Rights'
      : latest.accountId
      ? 'Member'
      : 'Guest';
    setRespectsBadge(playerCardRespects, latest.respectsReceived ?? 0);
    playerCardMottoText.textContent = latest.motto || '(No motto)';
    playerCardMotto.classList.remove('editable');
    playerCardMotto.title = '';

    const hasAccount = Boolean(latest.accountId);
    const canRespect = Boolean(currentUser && (latest.accountId || isBotTarget(latest)));
    cardRespectBtn.style.display = canRespect ? '' : 'none';
    cardFriendBtn.style.display = hasAccount && currentUser ? '' : 'none';
    const showRights = loftScene.getIsOwner() && hasAccount && !latest.isOwner;
    cardRightsBtn.style.display = showRights ? '' : 'none';
    cardRightsBtn.textContent = latest.hasRights ? 'Remove Rights' : 'Give Rights';
    cardKickBtn.style.display =
      loftScene.getIsOwner() && loftScene.getRoomId() !== 'loft-main' && !latest.isOwner
        ? ''
        : 'none';
    playerCard.classList.add('open');
  };

  const updateAccountUI = () => {
    if (currentUser) {
      sidebarAccountTitle.textContent = currentUser.username;
      setCreditsRespectsRow(sidebarAccountSub, currentUser.credits, currentUser.respectsReceived);
      sidebarMotto.textContent = currentUser.motto || '(No motto set)';
      sidebarMottoBox.classList.add('editable');
      sidebarMottoBox.title = 'Click to edit motto (Enter to save)';
      if (!editingSidebarMotto) {
        sidebarMottoInput.style.display = 'none';
        sidebarMotto.style.display = '';
        sidebarMottoInput.value = currentUser.motto;
      }
      nameBtn.textContent = currentUser.username;
      nameBtn.title = 'Signed-in account username';
      accountAuthView.style.display = 'none';
      accountProfileView.style.display = 'flex';
      profileUsername.textContent = currentUser.username;
      setCreditsRespectsRow(profileStats, currentUser.credits, currentUser.respectsReceived);
    } else {
      closeSidebarMottoEdit();
      sidebarAccountTitle.textContent = 'Account';
      sidebarAccountSub.textContent = 'Sign in or register';
      sidebarMotto.textContent = 'Not signed in';
      sidebarMottoBox.classList.remove('editable');
      sidebarMottoBox.title = '';
      nameBtn.textContent = loftScene.getNickname();
      nameBtn.title = 'Account required';
      accountAuthView.style.display = 'flex';
      accountProfileView.style.display = 'none';
    }
    syncDockProxyStates();
    if (avatarActionMenu.classList.contains('open') && avatarMenuTarget === 'self') {
      avatarMenuName.textContent = currentUser?.username || loftScene.getNickname() || 'You';
    }
    if (inspectedPlayer === 'self') {
      updatePlayerCardUI();
    }
  };

  const formatChatTime = (ts: number): string => {
    const d = new Date(ts);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  };

  const clearChatHistoryUI = () => {
    seenChatKeys.clear();
    for (const el of Array.from(historyList.querySelectorAll('.history-item'))) {
      el.remove();
    }
    historyEmpty.style.display = 'block';
  };

  const appendChatHistoryEntry = (msg: ChatMessageData): void => {
    const dedupKey = msg.clientMsgId
      ? `c:${msg.clientMsgId}`
      : `s:${msg.id}:${msg.sender}:${msg.createdAt}:${msg.text}`;
    if (seenChatKeys.has(dedupKey)) return;
    seenChatKeys.add(dedupKey);

    historyEmpty.style.display = 'none';
    const item = document.createElement('div');
    const modeClass = msg.mode === 'shout' ? ' shout' : msg.mode === 'whisper' ? ' whisper' : '';
    item.className = `history-item${modeClass}`;

    const timeEl = document.createElement('span');
    timeEl.className = 'history-time';
    timeEl.textContent = `[${formatChatTime(msg.createdAt)}]`;

    const senderEl = document.createElement('span');
    senderEl.className = 'history-sender';
    if (msg.mode === 'whisper') {
      senderEl.textContent = msg.whisperTo
        ? `${msg.sender} -> ${msg.whisperTo}:`
        : `${msg.sender} (whisper):`;
    } else {
      senderEl.textContent = `${msg.sender}:`;
    }

    const textEl = document.createElement('span');
    textEl.className = 'history-text';
    textEl.textContent = msg.text;

    item.append(timeEl, senderEl, textEl);
    historyList.appendChild(item);

    while (historyList.children.length > 201) {
      const first = historyList.children[1];
      if (!first) break;
      first.remove();
    }

    historyList.scrollTop = historyList.scrollHeight;
  };

  const updateMuteUI = () => {
    const muted = audio.isMuted();
    muteBtn.classList.toggle('active', !muted);
    muteBtn.title = muted ? 'Sound: Off (click to unmute)' : 'Sound: On (click to mute)';
    muteBtn.innerHTML = muted
      ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>'
      : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
  };

  const updateBuildUI = () => {
    const enabled = loftScene.getBuildMode();
    const labelEl = expandBtn.querySelector('.sb-tile-label');
    if (labelEl) labelEl.textContent = enabled ? 'Floorplan: On' : 'Floorplan: Off';
    expandBtn.classList.toggle('build-active', enabled);
    buildHint.classList.toggle('visible', enabled && !habboSidebar.classList.contains('hidden-hud'));

    const tool = loftScene.getFloorplanTool();
    const action = loftScene.getFloorplanAction();
    const undoCount = loftScene.getFloorplanUndoCount();

    for (const btn of fpToolBtns) {
      btn.classList.toggle('active', btn.dataset.fpTool === tool);
    }
    const isDoor = tool === 'door';
    fpActionSep.style.display = isDoor ? 'none' : '';
    fpActionAddBtn.style.display = isDoor ? 'none' : '';
    fpActionDeleteBtn.style.display = isDoor ? 'none' : '';
    fpActionAddBtn.classList.toggle('active-add', action === 'add');
    fpActionDeleteBtn.classList.toggle('active-delete', action === 'delete');
    fpUndoBtn.disabled = undoCount === 0;
    fpUndoBtn.textContent = undoCount > 0 ? `Undo (${undoCount})` : 'Undo';

    fpHelpText.textContent = 'Floorplan';
  };

  // Real-time WebSocket client
  const realtime = new LoftRealtimeClient(
    (event: ServerRealtimeEvent) => {
      switch (event.type) {
        case 'init': {
          const prevRoomId = loftScene.getRoomId();
          if (prevRoomId !== event.payload.roomId) {
            clearChatHistoryUI();
            openAvatarMenu(null);
            inspectedPlayer = null;
            updatePlayerCardUI();
            updateFurniBarUI(null);
          }
          loftScene.applyRoomSync(event.payload);
          totalOnlineCount = event.payload.totalOnline ?? loftScene.getOnlineCount();
          currentRoomRightsList = event.payload.rightsList;
          currentRoomMeta = {
            description: event.payload.roomDescription || '',
            accessMode: event.payload.accessMode || 'open',
            maxUsers: event.payload.maxUsers || 25,
            wallColor: event.payload.wallColor || '#b2b4bc',
            floorColor: event.payload.floorColor || '#99986c',
          };
          if (roomSettingsModal.classList.contains('open')) {
            populateRoomSettingsModal();
          }
          for (const msg of event.payload.chatHistory) {
            if (msg.senderId && mutedBotIds.has(msg.senderId)) continue;
            appendChatHistoryEntry(msg);
          }
          updateRightsUI();
          updateOnlineBadge();
          updateEmoteButtonsUI();
          renderRoomRightsPanel();
          break;
        }
        case 'error': {
          showToast(event.message);
          break;
        }
        case 'kicked': {
          showToast(event.reason || 'You were removed from the room.');
          enterRoom(event.fallbackRoomId || 'loft-main');
          break;
        }
        case 'player:joined':
        case 'player:updated': {
          if (loftScene.getSelfId() && event.player.id === loftScene.getSelfId()) {
            if (currentUser && typeof event.player.respectsReceived === 'number') {
              currentUser.respectsReceived = event.player.respectsReceived;
              updateAccountUI();
              if (inspectedPlayer === 'self') {
                updatePlayerCardUI();
              }
            }
            break;
          }
          loftScene.upsertRemotePlayer(event.player);
          updateOnlineBadge();
          if (
            avatarMenuTarget &&
            avatarMenuTarget !== 'self' &&
            avatarMenuTarget.id === event.player.id
          ) {
            avatarMenuTarget = event.player;
            syncAvatarMenuRemoteActions(event.player);
          }
          if (
            inspectedPlayer &&
            inspectedPlayer !== 'self' &&
            inspectedPlayer.id === event.player.id
          ) {
            updatePlayerCardUI();
          }
          if (rightsModal.classList.contains('open')) {
            renderRoomRightsPanel();
          }
          break;
        }
        case 'player:left': {
          loftScene.removeRemotePlayer(event.id);
          latestAvatarAnchors.delete(event.id);
          updateOnlineBadge();
          if (
            avatarMenuTarget &&
            avatarMenuTarget !== 'self' &&
            avatarMenuTarget.id === event.id
          ) {
            openAvatarMenu(null);
          }
          if (inspectedPlayer && inspectedPlayer !== 'self' && inspectedPlayer.id === event.id) {
            inspectedPlayer = null;
            updatePlayerCardUI();
          }
          if (whisperTarget && whisperTarget.id === event.id) {
            whisperTarget = null;
            updateChatModeUI();
          }
          if (rightsModal.classList.contains('open')) {
            renderRoomRightsPanel();
          }
          break;
        }
        case 'player:moved': {
          loftScene.moveRemotePlayer(event.id, event.col, event.row, event.facing);
          break;
        }
        case 'player:action': {
          loftScene.setRemotePlayerAction(event.id, event.action);
          break;
        }
        case 'player:typing': {
          loftScene.setRemotePlayerTyping(event.id, event.typing);
          break;
        }
        case 'chat:message': {
          const msg = event.message;
          if (msg.clientMsgId && seenChatKeys.has(`c:${msg.clientMsgId}`)) {
            break;
          }
          if (msg.senderId && mutedBotIds.has(msg.senderId)) {
            break;
          }
          loftScene.receiveRemoteChat(msg);
          break;
        }
        case 'room:tile_added': {
          loftScene.addTile(event.col, event.row, false, true);
          break;
        }
        case 'room:tile_removed': {
          loftScene.removeTile(event.col, event.row, false, true);
          break;
        }
        case 'room:floorplan': {
          loftScene.applyFloorplanSync({
            floorTiles: event.floorTiles,
            customWalls: event.customWalls,
            doorTile: event.doorTile,
          });
          break;
        }
        case 'room:props': {
          loftScene.setPropsEnabled(event.enabled, true);
          break;
        }
        case 'room:settings': {
          loftScene.applyRoomSettings(event);
          currentRoomMeta = {
            description: event.description || '',
            accessMode: event.accessMode || 'open',
            maxUsers: event.maxUsers || 25,
            wallColor: event.wallColor || '#b2b4bc',
            floorColor: event.floorColor || '#99986c',
          };
          roomTitleText.textContent = event.name;
          if (roomSettingsModal.classList.contains('open')) {
            populateRoomSettingsModal();
          }
          break;
        }
        case 'room:rights': {
          currentRoomRightsList = event.rightsList;
          renderRoomSettingsRightsList();
          if (currentUser) {
            const has =
              loftScene.getIsOwner() ||
              event.rightsList.some((r) => r.accountId === currentUser?.id);
            loftScene.setLocalRights(loftScene.getIsOwner(), has);
            updateRightsUI();
          }
          if (avatarMenuTarget && avatarMenuTarget !== 'self') {
            const targetAccountId = avatarMenuTarget.accountId;
            const nextHas = Boolean(
              targetAccountId &&
                event.rightsList.some((r) => r.accountId === targetAccountId)
            );
            avatarMenuTarget = { ...avatarMenuTarget, hasRights: nextHas };
            if (avatarActionMenu.classList.contains('open')) {
              syncAvatarMenuRemoteActions(avatarMenuTarget);
            }
          }
          if (rightsModal.classList.contains('open')) {
            renderRoomRightsPanel();
          }
          break;
        }
        case 'furni:placed': {
          loftScene.upsertPlacedFurni(event.item);
          void furniCatalog.refreshInventory();
          break;
        }
        case 'furni:updated': {
          loftScene.upsertPlacedFurni(event.item);
          break;
        }
        case 'furni:removed': {
          loftScene.removePlacedFurni(event.id);
          void furniCatalog.refreshInventory();
          break;
        }
        case 'stats:online': {
          totalOnlineCount = event.totalOnline;
          updateOnlineBadge();
          break;
        }
      }
    },
    (connected) => {
      isWsConnected = connected;
      if (!connected) currentPingMs = null;
      updateOnlineBadge();
    },
    (pingMs) => {
      currentPingMs = pingMs;
      updateOnlineBadge();
    }
  );

  const enterRoom = (roomId: string) => {
    realtime.setRoomId(roomId);
    const nextUrl = new URL(window.location.href);
    if (roomId === 'loft-main') {
      nextUrl.searchParams.delete('room');
    } else {
      nextUrl.searchParams.set('room', roomId);
    }
    window.history.replaceState(null, '', nextUrl.toString());
    realtime.sendJoinNow();
  };

  const broadcastProfile = () => {
    realtime.send({
      type: 'profile',
      nickname: currentUser?.username ?? loftScene.getNickname(),
      motto: currentUser?.motto,
      avatarColors: loftScene.getAvatarColors(),
      habboUsername: loftScene.getHabboUsername(),
      habboFigure: loftScene.getHabboFigure(),
    });
  };

  const openAccountModal = (hint?: string) => {
    if (hint) {
      authStatus.textContent = hint;
      authStatus.className = 'habbo-status err';
    } else {
      authStatus.textContent = '';
    }
    profileStatus.textContent = '';
    updateAccountUI();
    accountModal.classList.add('open');
  };

  const furniCatalog = new FurniCatalogController({
    modal: document.getElementById('furni-modal') as HTMLDivElement,
    closeBtn: document.getElementById('furni-close') as HTMLButtonElement,
    tabCatalogBtn: document.getElementById('furni-tab-catalog') as HTMLButtonElement,
    tabInventoryBtn: document.getElementById('furni-tab-inventory') as HTMLButtonElement,
    catalogControlsEl: document.getElementById('furni-controls') as HTMLDivElement,
    searchInput: document.getElementById('furni-search') as HTMLInputElement,
    categorySelect: document.getElementById('furni-category') as HTMLSelectElement,
    sortSelect: document.getElementById('furni-sort') as HTMLSelectElement,
    gridEl: document.getElementById('furni-grid') as HTMLDivElement,
    footerInfoEl: document.getElementById('furni-footer-info') as HTMLDivElement,
    pagerEl: document.getElementById('furni-pager') as HTMLDivElement,
    prevBtn: document.getElementById('furni-prev-btn') as HTMLButtonElement,
    pageInfoEl: document.getElementById('furni-page-info') as HTMLSpanElement,
    nextBtn: document.getElementById('furni-next-btn') as HTMLButtonElement,
    isSignedIn: () => currentUser !== null,
    onRequireAuth: (message) => openAccountModal(message),
    onStartPlacement: (draft) => {
      loftScene.startFurniPlacement(draft);
      if (loftScene.isPlacingFurni()) {
        showToast(`Click floor tile to place "${draft.name}". Press R to rotate, Esc to cancel.`, 4500);
      }
    },
    onToast: (m) => showToast(m),
    onClickSfx: () => {
      audio.unlockAndStart();
      audio.playClick();
    },
  });

  const navigatorCtrl = new NavigatorController({
    modal: document.getElementById('navigator-modal') as HTMLDivElement,
    closeBtn: document.getElementById('nav-close') as HTMLButtonElement,
    tabs: {
      active: document.getElementById('nav-tab-active') as HTMLButtonElement,
      all: document.getElementById('nav-tab-all') as HTMLButtonElement,
      mine: document.getElementById('nav-tab-mine') as HTMLButtonElement,
      create: document.getElementById('nav-tab-create') as HTMLButtonElement,
    },
    listPane: document.getElementById('nav-list-pane') as HTMLDivElement,
    searchInput: document.getElementById('nav-search') as HTMLInputElement,
    refreshBtn: document.getElementById('nav-refresh') as HTMLButtonElement,
    roomsListEl: document.getElementById('nav-rooms-list') as HTMLDivElement,
    createPane: document.getElementById('nav-create-pane') as HTMLDivElement,
    createForm: document.getElementById('nav-create-form') as HTMLFormElement,
    createNameInput: document.getElementById('nav-create-name') as HTMLInputElement,
    createDescInput: document.getElementById('nav-create-desc') as HTMLInputElement,
    createAccessSelect: document.getElementById('nav-create-access') as HTMLSelectElement,
    createSizeSelect: document.getElementById('nav-create-size') as HTMLSelectElement,
    createStatusEl: document.getElementById('nav-create-status') as HTMLDivElement,
    isSignedIn: () => currentUser !== null,
    getCurrentRoomId: () => loftScene.getRoomId(),
    onEnterRoom: (roomId) => enterRoom(roomId),
    onRequireAuth: (message) => openAccountModal(message),
    onToast: (m) => showToast(m),
    onClickSfx: () => {
      audio.unlockAndStart();
      audio.playClick();
    },
  });

  realtime.setJoinProvider(() => {
    const snap = loftScene.getStateSnapshot();
    return {
      type: 'join',
      roomId: realtime.roomId,
      authToken: getAuthToken() ?? undefined,
      nickname: currentUser?.username ?? snap.player.nickname,
      col: snap.player.col,
      row: snap.player.row,
      facing: snap.player.facing,
      avatarColors: snap.avatarColors,
      habboUsername: snap.player.habboUsername,
      habboFigure: snap.player.habboFigure,
    };
  });

  loftScene.setRealtimeHooks({
    onMove: (col, row, facing) => {
      realtime.send({ type: 'move', col, row, facing });
      updateEmoteButtonsUI();
    },
    onChat: (text, clientMsgId, mode, whisperToId) => {
      realtime.send({ type: 'chat', text, clientMsgId, mode, whisperToId });
    },
    onTyping: (typing) => {
      realtime.send({ type: 'typing', typing });
    },
    onAction: (action) => {
      realtime.send({ type: 'action', action });
      updateEmoteButtonsUI();
    },
    onTileAdd: (col, row) => {
      realtime.send({ type: 'tile:add', col, row });
    },
    onTileRemove: (col, row) => {
      realtime.send({ type: 'tile:remove', col, row });
    },
    onFloorplanSync: (floorTiles, customWalls, doorTile) => {
      realtime.send({ type: 'floorplan:sync', floorTiles, customWalls, doorTile });
    },
    onFloorplanStateChange: () => {
      updateBuildUI();
    },
    onPropsChange: (enabled) => {
      realtime.send({ type: 'props:set', enabled });
    },
    onFurniPlace: (draft, col, row) => {
      realtime.send({
        type: 'furni:place',
        classname: draft.classname,
        revision: draft.revision,
        col,
        row,
        dir: draft.dir,
      });
    },
    onFurniMove: (id, col, row, dir) => {
      realtime.send({ type: 'furni:move', id, col, row, dir });
    },
    onFurniState: (id) => {
      realtime.send({ type: 'furni:state', id });
    },
    onSelectFurni: (item) => {
      updateFurniBarUI(item);
    },
    onSelectPlayer: (player) => {
      if (player === 'self') {
        inspectedPlayer = null;
        updatePlayerCardUI();
        openAvatarMenu(avatarMenuTarget === 'self' ? null : 'self');
        return;
      }
      if (!player) {
        openAvatarMenu(null);
        inspectedPlayer = null;
        updatePlayerCardUI();
        return;
      }
      const isSameRemote =
        avatarMenuTarget !== null &&
        avatarMenuTarget !== 'self' &&
        avatarMenuTarget.id === player.id;
      inspectedPlayer = player;
      updatePlayerCardUI();
      openAvatarMenu(isSameRemote ? null : player);
    },
    onAvatarMenuAnchor: (targetId, screenX, screenTopY) => {
      latestAvatarAnchors.set(targetId, { x: screenX, y: screenTopY });
      if (
        avatarActionMenu.classList.contains('open') &&
        getActiveMenuTargetId() === targetId
      ) {
        positionAvatarActionMenu(screenX, screenTopY);
      }
    },
    onToast: (message) => {
      showToast(message);
    },
  });

  const persistColors = (colors: AvatarColors) => {
    saveSetting('avatar_colors', JSON.stringify(colors));
  };

  const syncStylePanelUI = () => {
    const current = loftScene.getAvatarColors();
    for (const { part } of STYLE_PARTS) {
      const hex = current[part].toLowerCase();
      const swatches = swatchButtonsByPart.get(part) ?? [];
      for (const btn of swatches) {
        btn.classList.toggle('selected', btn.dataset.color?.toLowerCase() === hex);
      }
      const picker = pickerByPart.get(part);
      if (picker && picker.value.toLowerCase() !== hex) {
        picker.value = hex;
      }
      const label = hexLabelByPart.get(part);
      if (label) {
        label.textContent = hex.toUpperCase();
      }
    }
  };

  const setStylePanelOpen = (open: boolean) => {
    customizePanel.classList.toggle('open', open);
    syncDockProxyStates();
    if (open) {
      syncStylePanelUI();
    }
  };

  const setHistoryPanelOpen = (open: boolean) => {
    historyPanel.classList.toggle('open', open);
    historyBtn.classList.toggle('active', open);
    syncDockProxyStates();
    if (open) {
      historyList.scrollTop = historyList.scrollHeight;
    }
  };

  loftScene.setOnChatMessage((msg) => {
    appendChatHistoryEntry(msg);
  });

  const setHabboStatusUI = (text: string, state: 'idle' | 'ok' | 'err' = 'idle') => {
    habboPanelStatus.textContent = text;
    habboPanelStatus.className = `habbo-status${state === 'idle' ? '' : ` ${state}`}`;
  };

  const syncHabboUI = () => {
    const activeUser = loftScene.getHabboUsername();
    const activeFigure = loftScene.getHabboFigure();
    const hasLook = activeUser.length > 0 || activeFigure.length > 0;
    syncDockProxyStates();
    updateSidebarAvatar();
    if (activeUser) {
      habboPanelInput.value = activeUser;
      setHabboStatusUI(`Loaded: ${activeUser}`, 'ok');
    } else if (activeFigure) {
      setHabboStatusUI('Custom wardrobe look active', 'ok');
    } else if (!hasLook) {
      setHabboStatusUI('Using default avatar', 'idle');
    }
  };

  const persistLookToAccount = async (figure: string, linkedUsername: string) => {
    if (!currentUser) return;
    currentUser = {
      ...currentUser,
      habboFigure: figure,
      habboUsername: linkedUsername,
    };
    try {
      const res = await apiFetch<{ user: AccountUser }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          habboFigure: figure,
          habboUsername: linkedUsername,
        }),
      });
      currentUser = res.user;
    } catch {
      // Keep local/WS update even if HTTP persist temporarily fails
    }
  };

  const applyHabboFigure = async (figure: string, linkedUsername = ''): Promise<boolean> => {
    const clean = figure.trim().slice(0, 260);
    if (!clean) {
      loftScene.clearHabboUsername();
      saveSetting('habbo_figure', '');
      saveSetting('habbo_username', '');
      syncHabboUI();
      if (inspectedPlayer === 'self') updatePlayerCardUI();
      void persistLookToAccount('', '');
      broadcastProfile();
      return true;
    }
    const ok = await loftScene.setHabboFigure(clean, linkedUsername);
    if (ok) {
      saveSetting('habbo_figure', clean);
      saveSetting('habbo_username', linkedUsername);
      syncHabboUI();
      if (inspectedPlayer === 'self') updatePlayerCardUI();
      void persistLookToAccount(clean, linkedUsername);
      broadcastProfile();
    }
    return ok;
  };

  const applyHabboUsername = async (rawName: string): Promise<boolean> => {
    const clean = rawName.trim().slice(0, 32);
    if (!clean) {
      loftScene.clearHabboUsername();
      saveSetting('habbo_username', '');
      saveSetting('habbo_figure', '');
      habboPanelInput.value = '';
      syncHabboUI();
      if (inspectedPlayer === 'self') updatePlayerCardUI();
      void persistLookToAccount('', '');
      broadcastProfile();
      return true;
    }

    setHabboStatusUI(`Loading ${clean}...`, 'idle');

    const [ok, userData] = await Promise.all([
      loftScene.setHabboUsername(clean),
      lookupHabboUser(clean),
    ]);

    if (ok) {
      const finalUsername = userData?.name || clean;
      const finalFigure = userData?.figureString || '';
      saveSetting('habbo_username', finalUsername);
      saveSetting('habbo_figure', finalFigure);
      if (finalFigure) {
        await loftScene.setHabboFigure(finalFigure, finalUsername);
      }
      syncHabboUI();
      if (inspectedPlayer === 'self') updatePlayerCardUI();
      void persistLookToAccount(finalFigure, finalUsername);
      broadcastProfile();
      return true;
    }

    setHabboStatusUI(`Could not load "${clean}"`, 'err');
    return false;
  };

  const applySignedInUser = (user: AccountUser | null) => {
    currentUser = user;
    if (user) {
      loftScene.setNickname(user.username);
      const colors = normalizeAvatarColors(user.avatarColors);
      loftScene.setAvatarColors(colors);
      saveSetting('avatar_colors', JSON.stringify(colors));
      syncStylePanelUI();
      saveSetting('habbo_figure', user.habboFigure || '');
      saveSetting('habbo_username', user.habboUsername || '');
      if (user.habboFigure) {
        void loftScene.setHabboFigure(user.habboFigure, user.habboUsername).then(() => {
          syncHabboUI();
          if (inspectedPlayer === 'self') updatePlayerCardUI();
        });
      } else if (user.habboUsername) {
        void loftScene.setHabboUsername(user.habboUsername).then(() => {
          syncHabboUI();
          if (inspectedPlayer === 'self') updatePlayerCardUI();
        });
      } else {
        loftScene.clearHabboUsername();
      }
      syncHabboUI();
    }
    updateAccountUI();
  };

  const wardrobe = new HabboWardrobeController({
    modal: looksModal,
    closeBtn: looksClose,
    previewImg: looksPreviewImg,
    rotateLeftBtn: looksRotateLeft,
    rotateRightBtn: looksRotateRight,
    figureReadout: looksFigureReadout,
    importInput: looksImportInput,
    importBtn: looksImportBtn,
    importStatus: looksImportStatus,
    randomizeBtn: looksRandomize,
    applyBtn: looksApply,
    tabsEl: looksTabs,
    genderSelect: looksGender,
    clubSelect: looksClub,
    searchInput: looksSearch,
    gridEl: looksGrid,
    footerInfoEl: looksFooterInfo,
    pagerEl: looksPager,
    prevBtn: looksPrevBtn,
    pageInfoEl: looksPageInfo,
    nextBtn: looksNextBtn,
    colorHeaderEl: looksColorHead,
    colorChannel1Btn: looksColorC1,
    colorChannel2Btn: looksColorC2,
    paletteEl: looksPalette,
    onApplyLook: async (figure, linkedUsername = '') => {
      if (editingBotTargetId) {
        const botId = editingBotTargetId;
        editingBotTargetId = null;
        looksApply.textContent = 'Wear Look';
        realtime.send({
          type: 'bot:update',
          botId,
          habboFigure: figure,
          habboUsername: linkedUsername,
        });
        showToast("Updated Frank's look!");
        wardrobe.close();
        syncDockProxyStates();
        return true;
      }
      return applyHabboFigure(figure, linkedUsername);
    },
    onClickSfx: () => {
      audio.unlockAndStart();
      audio.playClick();
    },
  });

  const openWardrobe = async () => {
    editingBotTargetId = null;
    looksApply.textContent = 'Wear Look';
    if (wardrobe.isOpen()) {
      wardrobe.close();
      syncDockProxyStates();
      return;
    }
    await wardrobe.open(loftScene.getHabboFigure(), loftScene.getHabboUsername());
    syncDockProxyStates();
  };

  const grantRoomRights = async (payload: { accountId?: string; username?: string }, displayName: string) => {
    if (!loftScene.getIsOwner()) {
      showToast('Only the room owner can manage room rights.');
      return;
    }
    const roomId = loftScene.getRoomId();
    try {
      const res = await apiFetch<{ rightsList: RoomRightEntry[] }>(
        `/api/rooms/${encodeURIComponent(roomId)}/rights`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      currentRoomRightsList = res.rightsList;
      renderRoomRightsPanel();
      renderRoomSettingsRightsList();
      showToast(`Gave room rights to ${displayName}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not grant room rights');
    }
  };

  const revokeRoomRights = async (accountId: string, displayName: string) => {
    if (!loftScene.getIsOwner()) {
      showToast('Only the room owner can manage room rights.');
      return;
    }
    const roomId = loftScene.getRoomId();
    try {
      const res = await apiFetch<{ rightsList: RoomRightEntry[] }>(
        `/api/rooms/${encodeURIComponent(roomId)}/rights/${encodeURIComponent(accountId)}`,
        { method: 'DELETE' }
      );
      currentRoomRightsList = res.rightsList;
      renderRoomRightsPanel();
      renderRoomSettingsRightsList();
      showToast(`Removed room rights from ${displayName}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not remove room rights');
    }
  };

  function renderRoomRightsPanel(): void {
    const query = rightsSearchInput.value.trim().toLowerCase();
    const rawQuery = rightsSearchInput.value.trim();

    const remoteUsers = loftScene.getRemotePlayers().filter((p) => !p.isOwner);
    const filteredRoomUsers = query
      ? remoteUsers.filter((p) => p.nickname.toLowerCase().includes(query))
      : remoteUsers;

    const filteredHolders = query
      ? currentRoomRightsList.filter((r) => r.username.toLowerCase().includes(query))
      : currentRoomRightsList;

    const exactHolderExists =
      rawQuery.length > 0 &&
      currentRoomRightsList.some((r) => r.username.toLowerCase() === query);
    if (rawQuery.length > 0 && !exactHolderExists) {
      rightsSearchGrantBtn.style.display = '';
      rightsSearchGrantBtn.textContent = `Give "${rawQuery}"`;
    } else {
      rightsSearchGrantBtn.style.display = 'none';
    }

    rightsRoomUsersList.innerHTML = '';
    if (filteredRoomUsers.length === 0) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'looks-loading';
      emptyEl.textContent = query
        ? 'No matching users in this room.'
        : 'No other users currently in this room.';
      rightsRoomUsersList.appendChild(emptyEl);
    } else {
      for (const user of filteredRoomUsers) {
        const row = document.createElement('div');
        row.className = 'rights-row';

        const left = document.createElement('div');
        left.style.display = 'flex';
        left.style.alignItems = 'center';
        left.style.gap = '6px';
        left.style.minWidth = '0';

        const nameSpan = document.createElement('span');
        nameSpan.className = 'case-text';
        nameSpan.style.fontWeight = '700';
        nameSpan.style.color = '#ffffff';
        nameSpan.style.overflow = 'hidden';
        nameSpan.style.textOverflow = 'ellipsis';
        nameSpan.style.whiteSpace = 'nowrap';
        nameSpan.textContent = user.nickname;

        const hasRights =
          Boolean(user.hasRights) ||
          (Boolean(user.accountId) &&
            currentRoomRightsList.some((r) => r.accountId === user.accountId));

        const badge = document.createElement('span');
        badge.className = `rights-badge${!user.accountId ? ' guest' : ''}`;
        badge.textContent = !user.accountId ? 'Guest' : hasRights ? 'Rights' : 'Visitor';

        left.append(nameSpan, badge);
        row.appendChild(left);

        if (user.accountId) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = hasRights ? 'mini-btn danger' : 'mini-btn active';
          btn.textContent = hasRights ? 'Remove Rights' : 'Give Rights';
          btn.addEventListener('click', () => {
            audio.unlockAndStart();
            audio.playClick();
            if (hasRights) {
              void revokeRoomRights(user.accountId!, user.nickname);
            } else {
              void grantRoomRights({ accountId: user.accountId! }, user.nickname);
            }
          });
          row.appendChild(btn);
        }

        rightsRoomUsersList.appendChild(row);
      }
    }

    rightsHoldersList.innerHTML = '';
    if (filteredHolders.length === 0) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'looks-loading';
      emptyEl.textContent = query
        ? 'No matching users with rights.'
        : 'No users have rights in this room yet.';
      rightsHoldersList.appendChild(emptyEl);
    } else {
      for (const entry of filteredHolders) {
        const row = document.createElement('div');
        row.className = 'rights-row';

        const nameSpan = document.createElement('span');
        nameSpan.className = 'case-text';
        nameSpan.style.fontWeight = '600';
        nameSpan.textContent = entry.username;

        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'mini-btn danger';
        removeBtn.textContent = 'Remove';
        removeBtn.addEventListener('click', () => {
          audio.unlockAndStart();
          audio.playClick();
          void revokeRoomRights(entry.accountId, entry.username);
        });

        row.append(nameSpan, removeBtn);
        rightsHoldersList.appendChild(row);
      }
    }
  }

  // Friends Console loader
  const refreshFriendsList = async () => {
    if (!currentUser) {
      friendsList.innerHTML =
        '<div class="looks-loading">Sign in or create an account to add friends and follow them to rooms!</div>';
      return;
    }
    friendsList.innerHTML = '<div class="looks-loading">Loading friends...</div>';
    try {
      const res = await apiFetch<{ friends: FriendEntry[] }>('/api/friends');
      friendsList.innerHTML = '';
      if (res.friends.length === 0) {
        friendsList.innerHTML =
          '<div class="looks-loading">No friends yet. Add someone by username above or click an avatar!</div>';
        return;
      }

      for (const f of res.friends) {
        const card = document.createElement('div');
        card.className = 'friend-card';

        const info = document.createElement('div');
        info.className = 'friend-info';

        const nameEl = document.createElement('div');
        nameEl.className = 'friend-name case-text';
        nameEl.textContent = `${f.username}${f.online ? ' (Online)' : ''}`;

        const subEl = document.createElement('div');
        subEl.className = 'friend-sub case-text';
        if (f.direction === 'incoming') {
          subEl.textContent = 'Incoming friend request';
        } else if (f.direction === 'outgoing') {
          subEl.textContent = 'Request pending...';
        } else if (f.online && f.currentRoomName) {
          subEl.textContent = `In room: ${f.currentRoomName}`;
        } else {
          subEl.textContent = f.motto || 'Offline';
        }

        info.append(nameEl, subEl);
        card.appendChild(info);

        const btns = document.createElement('div');
        btns.style.display = 'flex';
        btns.style.gap = '4px';

        if (f.direction === 'incoming') {
          const accBtn = document.createElement('button');
          accBtn.type = 'button';
          accBtn.className = 'mini-btn active';
          accBtn.textContent = 'Accept';
          accBtn.addEventListener('click', async () => {
            await apiFetch('/api/friends/respond', {
              method: 'POST',
              body: JSON.stringify({ friendshipId: f.friendshipId, accept: true }),
            });
            await refreshFriendsList();
          });
          const decBtn = document.createElement('button');
          decBtn.type = 'button';
          decBtn.className = 'mini-btn danger';
          decBtn.textContent = 'Decline';
          decBtn.addEventListener('click', async () => {
            await apiFetch('/api/friends/respond', {
              method: 'POST',
              body: JSON.stringify({ friendshipId: f.friendshipId, accept: false }),
            });
            await refreshFriendsList();
          });
          btns.append(accBtn, decBtn);
        } else if (f.direction === 'accepted' && f.online && f.currentRoomId) {
          const followBtn = document.createElement('button');
          followBtn.type = 'button';
          followBtn.className = 'mini-btn active';
          followBtn.textContent = 'Follow';
          followBtn.addEventListener('click', () => {
            friendsModal.classList.remove('open');
            enterRoom(f.currentRoomId!);
          });
          btns.appendChild(followBtn);
        }

        card.appendChild(btns);
        friendsList.appendChild(card);
      }
    } catch (err) {
      friendsList.innerHTML = `<div class="looks-loading">${
        err instanceof Error ? err.message : 'Unable to load friends'
      }</div>`;
    }
  };

  // Build avatar color customization rows
  for (const { part, label } of STYLE_PARTS) {
    const row = document.createElement('div');
    row.className = 'customize-row';

    const head = document.createElement('div');
    head.className = 'customize-row-head';

    const nameEl = document.createElement('span');
    nameEl.textContent = label;

    const hexEl = document.createElement('span');
    hexEl.className = 'customize-hex';
    hexEl.textContent = DEFAULT_AVATAR_COLORS[part].toUpperCase();
    hexLabelByPart.set(part, hexEl);

    head.append(nameEl, hexEl);

    const strip = document.createElement('div');
    strip.className = 'swatch-strip';

    const buttons: HTMLButtonElement[] = [];
    for (const presetHex of AVATAR_COLOR_PRESETS[part]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'color-swatch';
      btn.dataset.color = presetHex;
      btn.style.backgroundColor = presetHex;
      btn.title = `${label}: ${presetHex.toUpperCase()}`;
      btn.setAttribute('aria-label', `${label} color ${presetHex}`);
      btn.addEventListener('click', () => {
        audio.unlockAndStart();
        audio.playClick();
        const updated = loftScene.setAvatarColors({ [part]: presetHex });
        persistColors(updated);
        syncStylePanelUI();
        broadcastProfile();
      });
      buttons.push(btn);
      strip.appendChild(btn);
    }
    swatchButtonsByPart.set(part, buttons);

    const pickerWrap = document.createElement('label');
    pickerWrap.className = 'color-picker-wrap';
    pickerWrap.title = `Custom ${label} color`;

    const picker = document.createElement('input');
    picker.type = 'color';
    picker.className = 'color-picker-input';
    picker.value = DEFAULT_AVATAR_COLORS[part];
    picker.setAttribute('aria-label', `Custom ${label} color picker`);
    picker.addEventListener('input', () => {
      audio.unlockAndStart();
      const updated = loftScene.setAvatarColors({ [part]: picker.value });
      persistColors(updated);
      syncStylePanelUI();
      broadcastProfile();
    });
    pickerByPart.set(part, picker);
    pickerWrap.appendChild(picker);
    strip.appendChild(pickerWrap);

    row.append(head, strip);
    customizeRows.appendChild(row);
  }
  syncStylePanelUI();

  // Boot sequence: check auth session first so initial WS join includes auth token, then connect
  const bootAccountAndSettings = async () => {
    const [savedName, savedMuted, savedColorsRaw, savedHabbo, savedFigure, authRes] =
      await Promise.all([
        loadSetting('nickname', 'You'),
        loadSetting('muted', '0'),
        loadSetting('avatar_colors', ''),
        loadSetting('habbo_username', ''),
        loadSetting('habbo_figure', ''),
        apiFetch<{ user: AccountUser | null; token: string | null }>('/api/auth/me').catch(() => ({
          user: null,
          token: null,
        })),
      ]);

    if (savedMuted === '1') {
      audio.setMuted(true);
      updateMuteUI();
    }
    if (savedColorsRaw) {
      try {
        const parsed = JSON.parse(savedColorsRaw) as Partial<AvatarColors>;
        loftScene.setAvatarColors(normalizeAvatarColors(parsed));
        syncStylePanelUI();
      } catch {
        // Ignore malformed JSON
      }
    }
    if (savedName) {
      loftScene.setNickname(savedName);
      nameBtn.textContent = loftScene.getNickname();
      nicknameInput.value = loftScene.getNickname();
    }
    if (authRes.user && authRes.token) {
      setAuthToken(authRes.token);
      applySignedInUser(authRes.user);
      if (authRes.user.habboFigure) {
        await loftScene.setHabboFigure(authRes.user.habboFigure, authRes.user.habboUsername);
        syncHabboUI();
      } else if (authRes.user.habboUsername) {
        await loftScene.setHabboUsername(authRes.user.habboUsername);
        syncHabboUI();
      }
      realtime.connect();
      enterLoft();
    } else {
      if (savedFigure) {
        if (savedHabbo) {
          habboPanelInput.value = savedHabbo;
        }
        await applyHabboFigure(savedFigure, savedHabbo || '');
      } else if (savedHabbo) {
        habboPanelInput.value = savedHabbo;
        await applyHabboUsername(savedHabbo);
      }
      setAuthToken(null);
      applySignedInUser(null);
      window.setTimeout(() => titleAuthUsername.focus(), 50);
    }
  };

  void bootAccountAndSettings();

  const sidebarRect = {
    left: 0,
    top: 0,
    width: 276,
    height: window.innerHeight,
    customized: false,
  };
  let isSidebarHidden = false;
  let suppressNextNameClick = false;

  const applySidebarLayout = () => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isMobile = vw <= 760;

    let left = 0;
    let top = 0;
    let width = 276;
    let height = vh;

    if (sidebarRect.customized) {
      const minW = Math.min(260, Math.max(200, vw - 16));
      const maxW = Math.max(minW, Math.min(840, vw - 12));
      width = Math.min(maxW, Math.max(minW, Math.round(sidebarRect.width)));

      const minH = Math.min(320, Math.max(240, vh - 16));
      const maxH = Math.max(minH, vh);
      height = Math.min(maxH, Math.max(minH, Math.round(sidebarRect.height)));

      left = Math.min(Math.max(0, vw - width), Math.max(0, Math.round(sidebarRect.left)));
      top = Math.min(Math.max(0, vh - height), Math.max(0, Math.round(sidebarRect.top)));

      sidebarRect.left = left;
      sidebarRect.top = top;
      sidebarRect.width = width;
      sidebarRect.height = height;

      const floating = left > 2 || top > 2 || height < vh - 2;
      habboSidebar.classList.toggle('sb-floating', floating);
    } else if (isMobile) {
      width = Math.min(340, Math.max(240, vw - 16));
      height = Math.max(280, vh - 86);
      left = 8;
      top = 8;
      habboSidebar.classList.add('sb-floating');
    } else {
      habboSidebar.classList.remove('sb-floating');
    }

    habboSidebar.style.left = `${left}px`;
    habboSidebar.style.top = `${top}px`;
    habboSidebar.style.width = `${width}px`;
    habboSidebar.style.height = `${height}px`;
    habboSidebar.classList.toggle('sb-wide', width >= 520);

    const visibleOnPlay = !isSidebarHidden && !habboSidebar.classList.contains('hidden-hud');
    const dockOffset = visibleOnPlay && !isMobile && left <= 40 ? width : 0;
    uiOverlay.style.setProperty('--sidebar-dock-offset', `${dockOffset}px`);
    uiOverlay.style.setProperty('--chat-dock-offset', `${dockOffset}px`);
    chatDock.classList.remove('chat-compact');
    loftScene.setSidebarInset(dockOffset);

    const handleTop = Math.min(vh - 34, Math.max(34, Math.round(top + height / 2)));
    const handleLeft = isSidebarHidden
      ? 0
      : Math.min(vw - 20, Math.max(0, Math.round(left + width - 1)));
    sidebarHideBtn.style.left = `${handleLeft}px`;
    sidebarHideBtn.style.top = `${isSidebarHidden ? Math.round(vh / 2) : handleTop}px`;
  };

  const setSidebarHidden = (hidden: boolean) => {
    isSidebarHidden = hidden;
    habboSidebar.classList.toggle('sidebar-collapsed', hidden);
    sidebarHideBtn.classList.toggle('collapsed', hidden);
    sidebarHideBtn.title = hidden ? 'Show Side Menu' : 'Hide Side Menu';
    applySidebarLayout();
  };

  window.addEventListener('resize', () => applySidebarLayout());

  const enterLoft = () => {
    if (!currentUser) return;
    if (titleOverlay.classList.contains('hidden')) return;
    titleOverlay.classList.add('hidden');
    habboSidebar.classList.remove('hidden-hud', 'sb-title-auth-open');
    sidebarHideBtn.classList.remove('hidden-hud');
    chatDock.classList.remove('hidden-hud');
    bottomRightActions.classList.remove('hidden-hud');
    loftScene.startPlaying();
    setSidebarHidden(false);
    updateMuteUI();
    updateRightsUI();
    updateOnlineBadge();
    syncStylePanelUI();
    syncHabboUI();
    updateAccountUI();
    updateChatModeUI();
  };

  const switchTitleAuthTab = (mode: 'login' | 'register') => {
    titleAuthMode = mode;
    titleAuthTabLogin.classList.toggle('active', mode === 'login');
    titleAuthTabLogin.setAttribute('aria-selected', mode === 'login' ? 'true' : 'false');
    titleAuthTabRegister.classList.toggle('active', mode === 'register');
    titleAuthTabRegister.setAttribute('aria-selected', mode === 'register' ? 'true' : 'false');
    titleAuthSubmitBtn.textContent = mode === 'login' ? 'Sign In' : 'Create Account';
    titleAuthPassword.placeholder = mode === 'login' ? 'Enter your password' : 'Min 4 characters';
    titleAuthPassword.autocomplete = mode === 'login' ? 'current-password' : 'new-password';
    titleAuthHabboRow.style.display = mode === 'register' ? 'flex' : 'none';
    titleAuthStatus.textContent = '';
    titleAuthStatus.className = 'habbo-status';
  };

  titleAuthTabLogin.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    switchTitleAuthTab('login');
  });

  titleAuthTabRegister.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    switchTitleAuthTab('register');
  });

  titleAuthForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    audio.unlockAndStart();
    const username = titleAuthUsername.value.trim();
    const password = titleAuthPassword.value;
    if (!username || !password) {
      titleAuthStatus.textContent = 'Please enter your username and password.';
      titleAuthStatus.className = 'habbo-status err';
      return;
    }
    titleAuthSubmitBtn.disabled = true;
    titleAuthStatus.textContent = titleAuthMode === 'login' ? 'Signing in...' : 'Creating account...';
    titleAuthStatus.className = 'habbo-status';
    try {
      const endpoint = titleAuthMode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const habboName = titleAuthMode === 'register' ? titleAuthHabbo.value.trim() : '';
      const res = await apiFetch<{ user: AccountUser; token: string; starterRoomId?: string }>(
        endpoint,
        {
          method: 'POST',
          body: JSON.stringify({
            username,
            password,
            habboUsername: habboName || loftScene.getHabboUsername(),
            habboFigure: loftScene.getHabboFigure(),
            avatarColors: loftScene.getAvatarColors(),
          }),
        }
      );
      setAuthToken(res.token);
      applySignedInUser(res.user);
      if (habboName && !res.user.habboFigure) {
        void applyHabboUsername(habboName);
      }
      titleAuthPassword.value = '';
      titleAuthStatus.textContent = '';
      titleAuthStatus.className = 'habbo-status';
      realtime.connect();
      enterLoft();
      if (res.starterRoomId) {
        enterRoom(res.starterRoomId);
        showToast(`Welcome ${res.user.username}! Entered your personal loft.`);
      } else {
        realtime.sendJoinNow();
        showToast(`Signed in as ${res.user.username}`);
      }
    } catch (err) {
      titleAuthStatus.textContent = err instanceof Error ? err.message : 'Authentication failed';
      titleAuthStatus.className = 'habbo-status err';
    } finally {
      titleAuthSubmitBtn.disabled = false;
    }
  });

  // Top HUD buttons
  accountBtn.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    openAccountModal();
  });

  roomsBtn.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    if (navigatorCtrl.isOpen()) navigatorCtrl.close();
    else void navigatorCtrl.open('active');
  });

  furniBtn.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    if (furniCatalog.isOpen()) furniCatalog.close();
    else void furniCatalog.open('catalog');
  });

  friendsBtn.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    friendsModal.classList.add('open');
    void refreshFriendsList();
  });

  historyBtn.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    setHistoryPanelOpen(!historyPanel.classList.contains('open'));
  });

  historyClose.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    setHistoryPanelOpen(false);
  });

  historyClear.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    clearChatHistoryUI();
  });

  looksBtn.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    void openWardrobe();
  });

  habboPanelLoad.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    void applyHabboUsername(habboPanelInput.value);
  });

  habboPanelClear.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    void applyHabboUsername('');
  });

  customizeClose.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    setStylePanelOpen(false);
  });

  customizeReset.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    const updated = loftScene.resetAvatarColors();
    persistColors(updated);
    syncStylePanelUI();
    broadcastProfile();
  });

  muteBtn.addEventListener('click', () => {
    audio.unlockAndStart();
    const nextMuted = !audio.isMuted();
    audio.setMuted(nextMuted);
    saveSetting('muted', nextMuted ? '1' : '0');
    updateMuteUI();
  });

  expandBtn.addEventListener('click', () => {
    if (!loftScene.getIsOwner()) {
      showToast('Only the room owner can edit the floorplan.');
      return;
    }
    audio.unlockAndStart();
    audio.playClick();
    loftScene.setBuildMode(!loftScene.getBuildMode());
    updateBuildUI();
  });

  for (const btn of fpToolBtns) {
    btn.addEventListener('click', () => {
      const tool = btn.dataset.fpTool as 'tile' | 'wall-left' | 'wall-right' | 'door' | undefined;
      if (!tool) return;
      audio.unlockAndStart();
      audio.playClick();
      loftScene.setFloorplanTool(tool);
      updateBuildUI();
    });
  }
  fpActionAddBtn.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    loftScene.setFloorplanAction('add');
    updateBuildUI();
  });
  fpActionDeleteBtn.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    loftScene.setFloorplanAction('delete');
    updateBuildUI();
  });
  fpUndoBtn.addEventListener('click', () => {
    audio.unlockAndStart();
    if (loftScene.undoFloorplan()) {
      updateBuildUI();
    }
  });
  fpCloseBtn.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    loftScene.setBuildMode(false);
    updateBuildUI();
  });

  rightsBtn.addEventListener('click', () => {
    if (!loftScene.getIsOwner()) {
      showToast('Only the room owner can manage room rights.');
      return;
    }
    audio.unlockAndStart();
    audio.playClick();
    const opening = !rightsModal.classList.contains('open');
    if (opening) {
      rightsSearchInput.value = '';
      renderRoomRightsPanel();
      rightsModal.classList.add('open');
    } else {
      rightsModal.classList.remove('open');
    }
  });

  rightsClose.addEventListener('click', () => rightsModal.classList.remove('open'));
  rightsSearchInput.addEventListener('input', () => renderRoomRightsPanel());
  rightsSearchGrantBtn.addEventListener('click', () => {
    const username = rightsSearchInput.value.trim();
    if (!username) return;
    audio.unlockAndStart();
    audio.playClick();
    void grantRoomRights({ username }, username).then(() => {
      rightsSearchInput.value = '';
      renderRoomRightsPanel();
    });
  });

  function renderRoomSettingsRightsList(): void {
    roomSettingsRightsList.innerHTML = '';
    if (currentRoomRightsList.length === 0) {
      roomSettingsRightsList.innerHTML =
        '<div class="history-empty">No other users currently have rights in this room.</div>';
      return;
    }
    for (const r of currentRoomRightsList) {
      const row = document.createElement('div');
      row.className = 'rights-row';

      const name = document.createElement('span');
      name.className = 'case-text';
      name.textContent = r.username;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'customize-close';
      btn.textContent = 'Revoke';
      btn.addEventListener('click', () => {
        audio.unlockAndStart();
        audio.playClick();
        void revokeRoomRights(r.accountId, r.username);
      });

      row.append(name, btn);
      roomSettingsRightsList.appendChild(row);
    }
  }

  function populateRoomSettingsModal(): void {
    roomSettingsNameInput.value = loftScene.getRoomName() || '';
    roomSettingsDescInput.value = currentRoomMeta.description;
    roomSettingsCategorySelect.value = loftScene.getRoomCategory() || 'Chat';
    roomSettingsAccessSelect.value = currentRoomMeta.accessMode;
    roomSettingsMaxSelect.value = String(currentRoomMeta.maxUsers);
    roomSettingsWallInput.value = currentRoomMeta.wallColor;
    roomSettingsFloorInput.value = currentRoomMeta.floorColor;
    renderRoomSettingsRightsList();
  }

  const openRoomSettingsModal = () => {
    if (!loftScene.getIsOwner()) {
      showToast('Only the room owner can change room settings.');
      return;
    }
    populateRoomSettingsModal();
    roomSettingsStatus.textContent = '';
    roomSettingsStatus.className = 'habbo-status';
    roomSettingsModal.classList.add('open');
  };

  roomSettingsBtn.addEventListener('click', () => {
    if (!loftScene.getIsOwner()) {
      showToast('Only the room owner can change room settings.');
      return;
    }
    audio.unlockAndStart();
    audio.playClick();
    if (roomSettingsModal.classList.contains('open')) {
      roomSettingsModal.classList.remove('open');
    } else {
      openRoomSettingsModal();
    }
  });

  roomSettingsClose.addEventListener('click', () => roomSettingsModal.classList.remove('open'));

  roomSettingsRightsGrantBtn.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    const username = roomSettingsRightsInput.value.trim();
    if (!username) return;
    roomSettingsRightsInput.value = '';
    void grantRoomRights({ username }, username);
  });

  roomSettingsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    audio.unlockAndStart();
    audio.playClick();
    if (!loftScene.getIsOwner()) {
      showToast('Only the room owner can update room settings.');
      return;
    }
    const name = roomSettingsNameInput.value.trim();
    const category = roomSettingsCategorySelect.value as RoomCategory;
    if (!name) {
      roomSettingsStatus.textContent = 'Please enter a room name.';
      roomSettingsStatus.className = 'habbo-status err';
      return;
    }
    roomSettingsStatus.textContent = 'Saving...';
    roomSettingsStatus.className = 'habbo-status';
    try {
      await apiFetch(`/api/rooms/${encodeURIComponent(loftScene.getRoomId())}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          description: roomSettingsDescInput.value.trim(),
          category,
          accessMode: roomSettingsAccessSelect.value === 'locked' ? 'locked' : 'open',
          maxUsers: Number(roomSettingsMaxSelect.value || 25),
          wallColor: roomSettingsWallInput.value,
          floorColor: roomSettingsFloorInput.value,
        }),
      });
      roomSettingsStatus.textContent = 'Room settings saved!';
      roomSettingsStatus.className = 'habbo-status ok';
      showToast('Room settings updated!');
    } catch (err) {
      roomSettingsStatus.textContent =
        err instanceof Error ? err.message : 'Failed to update room settings';
      roomSettingsStatus.className = 'habbo-status err';
    }
  });

  // Sidebar Dragging, Resizing, Hide Toggle & Unified Subview Hosting
  const subviews: Array<{ el: HTMLElement; title: string; onClose: () => void }> = [
    {
      el: looksModal,
      title: 'Change Looks',
      onClose: () => {
        editingBotTargetId = null;
        looksApply.textContent = 'Wear Look';
        wardrobe.close();
        syncDockProxyStates();
      },
    },
    {
      el: navigatorModal,
      title: 'Room Navigator',
      onClose: () => navigatorCtrl.close(),
    },
    {
      el: furniModal,
      title: 'Habbo Furni',
      onClose: () => furniCatalog.close(),
    },
    {
      el: accountModal,
      title: 'Account',
      onClose: () => accountModal.classList.remove('open'),
    },
    {
      el: friendsModal,
      title: 'Friends',
      onClose: () => friendsModal.classList.remove('open'),
    },
    {
      el: rightsModal,
      title: 'Room Rights',
      onClose: () => rightsModal.classList.remove('open'),
    },
    {
      el: roomSettingsModal,
      title: 'Room Settings',
      onClose: () => roomSettingsModal.classList.remove('open'),
    },
    {
      el: historyPanel,
      title: 'Chat History',
      onClose: () => setHistoryPanelOpen(false),
    },
    {
      el: customizePanel,
      title: 'Avatar Style',
      onClose: () => setStylePanelOpen(false),
    },
    {
      el: playerCard,
      title: 'Habbo Card',
      onClose: () => {
        inspectedPlayer = null;
        playerCard.classList.remove('open');
      },
    },
    {
      el: nameModal,
      title: 'Display Name',
      onClose: () => closeNameModal(false),
    },
  ];

  let activeSubviewEl: HTMLElement | null = null;
  let syncingSubviews = false;

  const syncSidebarSubviews = (mutations?: MutationRecord[]) => {
    if (syncingSubviews) return;
    syncingSubviews = true;
    try {
      let newlyOpenedEl: HTMLElement | null = null;
      if (mutations) {
        for (const m of mutations) {
          const target = m.target as HTMLElement;
          if (target.classList.contains('open') && target !== activeSubviewEl) {
            newlyOpenedEl = target;
          }
        }
      }

      const openEntries = subviews.filter((s) => s.el.classList.contains('open'));
      let current = openEntries.find((s) => s.el === newlyOpenedEl) ?? openEntries[0] ?? null;

      if (openEntries.length > 1 && current) {
        for (const s of openEntries) {
          if (s.el !== current.el) {
            s.onClose();
          }
        }
      }

      activeSubviewEl = current ? current.el : null;
      habboSidebar.classList.toggle('has-subview', Boolean(current));

      if (current) {
        sbSubviewTitle.textContent = current.title;
        if (!titleOverlay.classList.contains('hidden')) {
          habboSidebar.classList.remove('hidden-hud', 'sidebar-collapsed');
          habboSidebar.classList.add('sb-title-auth-open');
          applySidebarLayout();
        } else if (isSidebarHidden) {
          setSidebarHidden(false);
        }
      } else if (!titleOverlay.classList.contains('hidden')) {
        habboSidebar.classList.add('hidden-hud');
        habboSidebar.classList.remove('sb-title-auth-open');
        applySidebarLayout();
      }
      syncDockProxyStates();
    } finally {
      syncingSubviews = false;
    }
  };

  const subviewObserver = new MutationObserver((mutations) => syncSidebarSubviews(mutations));
  for (const s of subviews) {
    subviewObserver.observe(s.el, { attributes: true, attributeFilter: ['class'] });
  }

  const closeActiveSubview = () => {
    const active = subviews.find((s) => s.el.classList.contains('open'));
    if (active) {
      audio.unlockAndStart();
      audio.playClick();
      active.onClose();
    }
  };

  sbSubviewBack.addEventListener('click', closeActiveSubview);
  sbSubviewClose.addEventListener('click', closeActiveSubview);

  sidebarHideBtn.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    setSidebarHidden(!isSidebarHidden);
  });

  sidebarDragHandle.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('#mute-btn')) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const rect = habboSidebar.getBoundingClientRect();
    const startLeft = rect.left;
    const startTop = rect.top;
    let didDrag = false;
    const overNameBtn = Boolean((e.target as HTMLElement).closest('#name-btn'));

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!didDrag && Math.hypot(dx, dy) < 4) return;
      if (!didDrag) {
        didDrag = true;
        sidebarRect.customized = true;
        sidebarRect.width = rect.width;
        sidebarRect.height = rect.height;
        sidebarDragHandle.classList.add('dragging');
      }
      sidebarRect.left = startLeft + dx;
      sidebarRect.top = startTop + dy;
      applySidebarLayout();
    };

    const onEnd = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      sidebarDragHandle.classList.remove('dragging');
      if (didDrag && overNameBtn) {
        suppressNextNameClick = true;
        window.setTimeout(() => {
          suppressNextNameClick = false;
        }, 80);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  });

  for (const handle of sidebarResizeHandles) {
    handle.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      const dir = handle.dataset.resize ?? 'se';
      const rect = habboSidebar.getBoundingClientRect();
      const startX = e.clientX;
      const startY = e.clientY;
      const startLeft = rect.left;
      const startTop = rect.top;
      const startWidth = rect.width;
      const startHeight = rect.height;

      sidebarRect.customized = true;
      sidebarRect.left = startLeft;
      sidebarRect.top = startTop;
      sidebarRect.width = startWidth;
      sidebarRect.height = startHeight;

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const minW = Math.min(260, Math.max(200, vw - 16));
        const maxW = Math.max(minW, Math.min(840, vw - 12));
        const minH = Math.min(320, Math.max(240, vh - 16));

        if (dir === 'e' || dir === 'se') {
          const eastMax = Math.max(minW, Math.min(maxW, vw - startLeft));
          sidebarRect.width = Math.min(eastMax, Math.max(minW, startWidth + dx));
        }
        if (dir === 'w') {
          const rightEdge = startLeft + startWidth;
          const westMax = Math.max(minW, Math.min(maxW, rightEdge));
          const nextW = Math.min(westMax, Math.max(minW, startWidth - dx));
          sidebarRect.width = nextW;
          sidebarRect.left = rightEdge - nextW;
        }
        if (dir === 's' || dir === 'se') {
          const southMax = Math.max(minH, vh - startTop);
          sidebarRect.height = Math.min(southMax, Math.max(minH, startHeight + dy));
        }
        applySidebarLayout();
      };

      const onEnd = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onEnd);
        window.removeEventListener('pointercancel', onEnd);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onEnd);
      window.addEventListener('pointercancel', onEnd);
    });
  }

  sidebarAvatarTrigger.addEventListener('click', () => {
    looksBtn.click();
  });

  for (const btn of dockProxyButtons) {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.proxyClick;
      if (!targetId) return;
      document.getElementById(targetId)?.click();
    });
  }

  const returnToLoginScreen = async (showLogoutToast: boolean) => {
    closeActiveSubview();
    openAvatarMenu(null);
    whisperTarget = null;
    loftScene.selectFurni(null);
    updateFurniBarUI(null);
    inspectedPlayer = null;
    updatePlayerCardUI();
    accountModal.classList.remove('open');

    const wasSignedIn = currentUser !== null;
    if (wasSignedIn) {
      await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
      setAuthToken(null);
      applySignedInUser(null);
    }
    realtime.disconnect();

    loftScene.returnToTitle();
    habboSidebar.classList.add('hidden-hud');
    habboSidebar.classList.remove('sb-title-auth-open', 'sidebar-collapsed');
    sidebarHideBtn.classList.add('hidden-hud');
    sidebarHideBtn.classList.remove('collapsed');
    chatDock.classList.add('hidden-hud');
    bottomRightActions.classList.add('hidden-hud');
    buildHint.classList.remove('visible');
    updateBuildUI();
    updateEmoteButtonsUI();
    updateChatModeUI();

    switchTitleAuthTab('login');
    titleAuthPassword.value = '';
    titleOverlay.classList.remove('hidden');
    window.setTimeout(() => titleAuthUsername.focus(), 50);

    if (showLogoutToast && wasSignedIn) {
      showToast('Logged out');
    }
  };

  bottomLogoutBtn.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    void returnToLoginScreen(true);
  });

  // Avatar action tooltip menu & chat mode bar
  chatModeBtn.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    chatMode = chatMode === 'say' ? 'shout' : 'say';
    updateChatModeUI();
  });

  whisperClearBtn.addEventListener('click', () => {
    whisperTarget = null;
    updateChatModeUI();
  });

  const toggleEmote = (action: AvatarAction) => {
    audio.unlockAndStart();
    audio.playClick();
    const cur = loftScene.getLocalAction();
    let next: AvatarAction;
    if (action === 'wav') {
      if (cur === 'sit') next = 'sit_wav';
      else if (cur === 'sit_wav') next = 'sit';
      else if (cur === 'wav') next = '';
      else next = 'wav';
    } else if (action === 'sit') {
      next = cur === 'sit' || cur === 'sit_wav' ? '' : 'sit';
    } else {
      next = cur === action ? '' : action;
    }
    loftScene.setLocalAction(next);
    updateEmoteButtonsUI();
  };

  avatarMenuClose.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    openAvatarMenu(null);
  });

  const giveRespectToTarget = async (target: RemotePlayerState) => {
    if (!currentUser) {
      showToast('Sign in required to give respect');
      return;
    }
    const isBot = isBotTarget(target);
    if (!isBot && !target.accountId) return;
    try {
      const res = await apiFetch<{ ok: boolean; error?: string; respectsReceived?: number }>(
        '/api/respect',
        {
          method: 'POST',
          body: JSON.stringify(
            isBot ? { targetBotId: target.id } : { targetAccountId: target.accountId }
          ),
        }
      );
      if (!res.ok) {
        showToast(res.error || 'Respect limit reached');
      } else {
        showToast(`You respected ${target.nickname}!`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to respect');
    }
  };

  avatarMenuWhisperBtn.addEventListener('click', () => {
    if (!avatarMenuTarget || avatarMenuTarget === 'self') return;
    audio.unlockAndStart();
    audio.playClick();
    whisperTarget = { id: avatarMenuTarget.id, name: avatarMenuTarget.nickname };
    updateChatModeUI();
    openAvatarMenu(null);
    chatInput.focus();
  });

  avatarMenuRespectBtn.addEventListener('click', () => {
    if (!avatarMenuTarget || avatarMenuTarget === 'self') return;
    audio.unlockAndStart();
    audio.playClick();
    const target = avatarMenuTarget;
    openAvatarMenu(null);
    void giveRespectToTarget(target);
  });

  avatarMenuBotRespectBtn.addEventListener('click', () => {
    if (!avatarMenuTarget || avatarMenuTarget === 'self') return;
    audio.unlockAndStart();
    audio.playClick();
    const target = avatarMenuTarget;
    openAvatarMenu(null);
    void giveRespectToTarget(target);
  });

  avatarMenuRightsBtn.addEventListener('click', () => {
    if (!avatarMenuTarget || avatarMenuTarget === 'self') return;
    if (!loftScene.getIsOwner()) {
      showToast('Only the room owner can manage room rights.');
      openAvatarMenu(null);
      return;
    }
    if (!avatarMenuTarget.accountId) {
      showToast('User must be signed in to receive room rights.');
      openAvatarMenu(null);
      return;
    }
    audio.unlockAndStart();
    audio.playClick();
    const targetAccountId = avatarMenuTarget.accountId;
    const hasRights =
      Boolean(avatarMenuTarget.hasRights) ||
      currentRoomRightsList.some((r) => r.accountId === targetAccountId);
    realtime.send({
      type: hasRights ? 'room:rights_revoke' : 'room:rights_grant',
      accountId: targetAccountId,
    });
    openAvatarMenu(null);
  });

  avatarMenuBotFreewalkBtn.addEventListener('click', () => {
    if (!avatarMenuTarget || avatarMenuTarget === 'self' || !isBotTarget(avatarMenuTarget)) return;
    if (!isLocalHotelOwner()) return;
    audio.unlockAndStart();
    audio.playClick();
    const next = !avatarMenuTarget.botFreeWalk;
    realtime.send({
      type: 'bot:update',
      botId: avatarMenuTarget.id,
      freeWalk: next,
    });
    avatarMenuTarget = { ...avatarMenuTarget, botFreeWalk: next };
    syncAvatarMenuRemoteActions(avatarMenuTarget);
    showToast(`${avatarMenuTarget.nickname} free walk ${next ? 'enabled' : 'disabled'}.`);
  });

  avatarMenuBotLookBtn.addEventListener('click', () => {
    if (!avatarMenuTarget || avatarMenuTarget === 'self' || !isBotTarget(avatarMenuTarget)) return;
    if (!isLocalHotelOwner()) return;
    audio.unlockAndStart();
    audio.playClick();
    const bot = avatarMenuTarget;
    editingBotTargetId = bot.id;
    looksApply.textContent = 'Save Bot Look';
    openAvatarMenu(null);
    void wardrobe.open(bot.habboFigure || '', bot.habboUsername || '').then(() => {
      syncDockProxyStates();
    });
    showToast(`Editing ${bot.nickname}'s look`);
  });

  avatarMenuBotMuteBtn.addEventListener('click', () => {
    if (!avatarMenuTarget || avatarMenuTarget === 'self' || !isBotTarget(avatarMenuTarget)) return;
    audio.unlockAndStart();
    audio.playClick();
    const botId = avatarMenuTarget.id;
    if (mutedBotIds.has(botId)) {
      mutedBotIds.delete(botId);
      showToast(`Unmuted ${avatarMenuTarget.nickname}.`);
    } else {
      mutedBotIds.add(botId);
      showToast(`Muted ${avatarMenuTarget.nickname}.`);
    }
    saveMutedBots();
    syncAvatarMenuRemoteActions(avatarMenuTarget);
  });

  avatarMenuDanceToggleBtn.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    setDanceSubmenuOpen(true);
  });

  avatarMenuDanceBackBtn.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    setDanceSubmenuOpen(false);
  });

  for (const btn of avatarMenuButtons) {
    btn.addEventListener('click', () => {
      const act = (btn.dataset.avatarAction ?? '') as AvatarAction;
      if (act === '') {
        audio.unlockAndStart();
        audio.playClick();
        loftScene.setLocalAction('');
        updateEmoteButtonsUI();
      } else {
        toggleEmote(act);
      }
      openAvatarMenu(null);
    });
  }

  window.addEventListener('pointerdown', (e) => {
    if (!avatarActionMenu.classList.contains('open')) return;
    const target = e.target as Node | null;
    if (target && (avatarActionMenu.contains(target) || target === phaserGame.canvas)) {
      return;
    }
    openAvatarMenu(null);
  });

  // Selected Furni Action Bar
  furniBarClose.addEventListener('click', () => {
    loftScene.selectFurni(null);
  });

  furniPlaceMoreBtn.addEventListener('click', () => {
    if (!selectedFurni) return;
    audio.unlockAndStart();
    audio.playFurniSound();
    loftScene.startFurniPlacement({
      classname: selectedFurni.classname,
      revision: selectedFurni.revision,
      name: selectedFurni.name,
      xdim: selectedFurni.xdim,
      ydim: selectedFurni.ydim,
      canSit: selectedFurni.canSit,
      canLay: selectedFurni.canLay,
      canStand: selectedFurni.canStand,
      height: selectedFurni.height,
      dir: selectedFurni.dir,
    });
    showToast(`Click tile to place another "${selectedFurni.name}". Press R to rotate, Esc to cancel.`);
  });

  furniMoveBtn.addEventListener('click', () => {
    if (!selectedFurni) return;
    audio.unlockAndStart();
    audio.playFurniSound();
    loftScene.startFurniPlacement({
      classname: selectedFurni.classname,
      revision: selectedFurni.revision,
      name: selectedFurni.name,
      xdim: selectedFurni.xdim,
      ydim: selectedFurni.ydim,
      canSit: selectedFurni.canSit,
      canLay: selectedFurni.canLay,
      canStand: selectedFurni.canStand,
      height: selectedFurni.height,
      dir: selectedFurni.dir,
      moveFurniId: selectedFurni.id,
    });
    showToast(`Click tile to move "${selectedFurni.name}". Press R to rotate, Esc to cancel.`);
  });

  furniRotateBtn.addEventListener('click', () => {
    if (!selectedFurni) return;
    audio.unlockAndStart();
    audio.playFurniSound();
    const cur = loftScene.getPlacedFurniById(selectedFurni.id) ?? selectedFurni;
    const dirs = loftScene.getSupportedDirectionsForFurni(cur.classname, cur.revision);
    const idx = dirs.indexOf(selectedFurni.dir);
    const nextDir = idx >= 0 ? dirs[(idx + 1) % dirs.length] : dirs[0] ?? 0;
    selectedFurni = { ...cur, dir: nextDir };
    realtime.send({
      type: 'furni:move',
      id: cur.id,
      col: cur.col,
      row: cur.row,
      dir: nextDir,
    });
  });

  furniUseBtn.addEventListener('click', () => {
    if (!selectedFurni) return;
    audio.unlockAndStart();
    audio.playFurniSound();
    if (selectedFurni.canSit || selectedFurni.canLay) {
      loftScene.walkTo(selectedFurni.col, selectedFurni.row, true);
    } else {
      realtime.send({ type: 'furni:state', id: selectedFurni.id });
    }
  });

  furniPickupBtn.addEventListener('click', () => {
    if (!selectedFurni) return;
    audio.unlockAndStart();
    audio.playFurniSound();
    realtime.send({ type: 'furni:pickup', id: selectedFurni.id });
    loftScene.selectFurni(null);
  });

  // Player Infostand Card Actions
  playerCardClose.addEventListener('click', () => {
    inspectedPlayer = null;
    updatePlayerCardUI();
  });

  // Inline click-to-edit motto on Sidebar & Player Card (Enter saves, Escape/blur cancels)
  sidebarMottoBox.addEventListener('click', () => {
    if (!currentUser || editingSidebarMotto) return;
    editingSidebarMotto = true;
    sidebarMottoInput.value = currentUser.motto;
    sidebarMotto.style.display = 'none';
    sidebarMottoInput.style.display = '';
    sidebarMottoInput.focus();
    sidebarMottoInput.select();
  });

  sidebarMottoInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const val = sidebarMottoInput.value;
      closeSidebarMottoEdit();
      void saveMottoValue(val);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeSidebarMottoEdit();
    }
  });

  sidebarMottoInput.addEventListener('blur', () => {
    if (editingSidebarMotto) {
      closeSidebarMottoEdit();
    }
  });

  playerCardMotto.addEventListener('click', () => {
    if (!currentUser || inspectedPlayer !== 'self' || editingCardMotto) return;
    editingCardMotto = true;
    playerCardMottoInput.value = currentUser.motto;
    playerCardMottoText.style.display = 'none';
    playerCardMottoInput.style.display = '';
    playerCardMottoInput.focus();
    playerCardMottoInput.select();
  });

  playerCardMottoInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const val = playerCardMottoInput.value;
      closeCardMottoEdit();
      void saveMottoValue(val);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeCardMottoEdit();
    }
  });

  playerCardMottoInput.addEventListener('blur', () => {
    if (editingCardMotto) {
      closeCardMottoEdit();
    }
  });

  cardRespectBtn.addEventListener('click', async () => {
    if (!inspectedPlayer || inspectedPlayer === 'self') return;
    await giveRespectToTarget(inspectedPlayer);
  });

  cardFriendBtn.addEventListener('click', async () => {
    if (!inspectedPlayer || inspectedPlayer === 'self' || !inspectedPlayer.accountId) return;
    try {
      await apiFetch('/api/friends/request', {
        method: 'POST',
        body: JSON.stringify({ accountId: inspectedPlayer.accountId }),
      });
      showToast(`Friend request sent to ${inspectedPlayer.nickname}!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not send friend request');
    }
  });

  cardRightsBtn.addEventListener('click', () => {
    if (!inspectedPlayer || inspectedPlayer === 'self' || !inspectedPlayer.accountId) return;
    realtime.send({
      type: inspectedPlayer.hasRights ? 'room:rights_revoke' : 'room:rights_grant',
      accountId: inspectedPlayer.accountId,
    });
  });

  cardKickBtn.addEventListener('click', () => {
    if (!inspectedPlayer || inspectedPlayer === 'self') return;
    realtime.send({ type: 'room:kick', targetId: inspectedPlayer.id });
    inspectedPlayer = null;
    updatePlayerCardUI();
  });

  // Account Modal Auth & Profile Handlers
  const switchAuthTab = (mode: 'login' | 'register') => {
    authMode = mode;
    authTabLogin.classList.toggle('active', mode === 'login');
    authTabRegister.classList.toggle('active', mode === 'register');
    authSubmitBtn.textContent = mode === 'login' ? 'Sign In' : 'Create Account';
    authStatus.textContent = '';
  };

  authTabLogin.addEventListener('click', () => switchAuthTab('login'));
  authTabRegister.addEventListener('click', () => switchAuthTab('register'));
  accountClose.addEventListener('click', () => accountModal.classList.remove('open'));

  accountAuthForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = authUsername.value.trim();
    const password = authPassword.value;
    authStatus.textContent = authMode === 'login' ? 'Signing in...' : 'Creating account...';
    authStatus.className = 'habbo-status';
    try {
      const endpoint = authMode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const res = await apiFetch<{ user: AccountUser; token: string; starterRoomId?: string }>(
        endpoint,
        {
          method: 'POST',
          body: JSON.stringify({
            username,
            password,
            habboUsername: loftScene.getHabboUsername(),
            habboFigure: loftScene.getHabboFigure(),
            avatarColors: loftScene.getAvatarColors(),
          }),
        }
      );
      setAuthToken(res.token);
      applySignedInUser(res.user);
      authPassword.value = '';
      accountModal.classList.remove('open');
      if (res.starterRoomId) {
        enterRoom(res.starterRoomId);
        showToast(`Welcome ${res.user.username}! Entered your personal loft.`);
      } else {
        realtime.sendJoinNow();
        showToast(`Signed in as ${res.user.username}`);
      }
    } catch (err) {
      authStatus.textContent = err instanceof Error ? err.message : 'Authentication failed';
      authStatus.className = 'habbo-status err';
    }
  });

  accountMyRoomBtn.addEventListener('click', async () => {
    accountModal.classList.remove('open');
    try {
      const res = await apiFetch<{ rooms: { id: string }[] }>('/api/rooms?filter=mine');
      if (res.rooms.length > 0) {
        enterRoom(res.rooms[0].id);
      } else {
        void navigatorCtrl.open('create');
      }
    } catch {
      void navigatorCtrl.open('mine');
    }
  });

  accountLogoutBtn.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    void returnToLoginScreen(true);
  });

  // Camera Follow User Setting
  const syncCameraFollowUI = (enabled: boolean) => {
    cameraFollowToggle.textContent = enabled ? 'On' : 'Off';
    cameraFollowToggle.classList.toggle('active', enabled);
  };
  let savedCameraFollow = true;
  try {
    const rawFollow = window.localStorage.getItem('loft_camera_follow');
    if (rawFollow === 'false') savedCameraFollow = false;
  } catch {
    savedCameraFollow = true;
  }
  loftScene.setCameraFollow(savedCameraFollow);
  syncCameraFollowUI(savedCameraFollow);

  cameraFollowToggle.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    const next = !loftScene.isCameraFollowEnabled();
    loftScene.setCameraFollow(next);
    syncCameraFollowUI(next);
    try {
      window.localStorage.setItem('loft_camera_follow', String(next));
    } catch {
      // Ignore storage error
    }
  });

  // Friends Modal handlers
  friendsClose.addEventListener('click', () => friendsModal.classList.remove('open'));
  friendsAddBtn.addEventListener('click', async () => {
    const username = friendsAddInput.value.trim();
    if (!username) return;
    try {
      await apiFetch('/api/friends/request', {
        method: 'POST',
        body: JSON.stringify({ username }),
      });
      friendsAddInput.value = '';
      showToast(`Friend request sent to ${username}!`);
      await refreshFriendsList();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not add friend');
    }
  });

  // Protect text inputs from Phaser hotkeys
  const allTextInputs: HTMLElement[] = [
    titleAuthUsername,
    titleAuthPassword,
    titleAuthHabbo,
    habboPanelInput,
    looksSearch,
    looksImportInput,
    authUsername,
    authPassword,
    sidebarMottoInput,
    friendsAddInput,
    playerCardMottoInput,
    rightsSearchInput,
    roomSettingsNameInput,
    roomSettingsDescInput,
    roomSettingsRightsInput,
    document.getElementById('nav-search') as HTMLInputElement,
    document.getElementById('nav-create-name') as HTMLInputElement,
    document.getElementById('nav-create-desc') as HTMLInputElement,
    document.getElementById('furni-search') as HTMLInputElement,
  ];
  for (const inp of allTextInputs) {
    inp.addEventListener('focus', () => loftScene.setInputFocused(true));
    inp.addEventListener('blur', () => loftScene.setInputFocused(false));
    inp.addEventListener('keydown', (e) => e.stopPropagation());
  }

  habboPanelInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      audio.unlockAndStart();
      audio.playClick();
      void applyHabboUsername(habboPanelInput.value);
    } else if (e.key === 'Escape') {
      habboPanelInput.blur();
    }
  });

  // Chat input typing indicator, shortcuts & submission
  let shiftHeldOnSubmit = false;
  chatInput.addEventListener('focus', () => {
    loftScene.setInputFocused(true);
    if (chatInput.value.trim().length > 0) {
      loftScene.setTyping(true);
    }
  });

  chatInput.addEventListener('blur', () => {
    loftScene.setInputFocused(false);
    loftScene.setTyping(false);
  });

  chatInput.addEventListener('input', () => {
    loftScene.setTyping(chatInput.value.trim().length > 0);
  });

  chatInput.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      shiftHeldOnSubmit = e.shiftKey;
    } else if (e.key === 'Escape') {
      chatInput.blur();
    }
  });

  chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    audio.unlockAndStart();
    const raw = chatInput.value.trim();
    chatInput.value = '';
    loftScene.setTyping(false);

    if (raw) {
      const lower = raw.toLowerCase();
      if (lower === ':wave' || lower === 'o/') {
        const cur = loftScene.getLocalAction();
        loftScene.setLocalAction(cur === 'sit' || cur === 'sit_wav' ? 'sit_wav' : 'wav');
        updateEmoteButtonsUI();
      } else if (lower === ':sit') {
        loftScene.setLocalAction('sit');
        updateEmoteButtonsUI();
      } else if (lower === ':lay') {
        loftScene.setLocalAction('lay');
        updateEmoteButtonsUI();
      } else if (lower === ':jump') {
        loftScene.setLocalAction('jump');
        updateEmoteButtonsUI();
      } else if (lower === ':dance' || lower === ':dance 1' || lower === ':noob') {
        loftScene.setLocalAction('dance');
        updateEmoteButtonsUI();
      } else if (lower === ':dance 2' || lower === ':pogo') {
        loftScene.setLocalAction('dance2');
        updateEmoteButtonsUI();
      } else if (lower === ':dance 3' || lower === ':duck') {
        loftScene.setLocalAction('dance3');
        updateEmoteButtonsUI();
      } else if (lower === ':dance 4' || lower === ':rollie') {
        loftScene.setLocalAction('dance4');
        updateEmoteButtonsUI();
      } else if (lower === ':stand') {
        loftScene.setLocalAction('');
        updateEmoteButtonsUI();
      } else if (lower.startsWith('/shout ') || lower.startsWith(':shout ')) {
        const msg = raw.slice(7).trim();
        if (msg) loftScene.sendChat(msg, 'shout');
      } else if (whisperTarget) {
        loftScene.sendChat(raw, 'whisper', whisperTarget);
      } else {
        const mode: ChatMode = shiftHeldOnSubmit || chatMode === 'shout' ? 'shout' : 'say';
        loftScene.sendChat(raw, mode);
      }
    }
    shiftHeldOnSubmit = false;
    chatInput.focus();
  });

  // Global hotkeys
  window.addEventListener('keydown', (e) => {
    if (wardrobe.isOpen()) {
      if (e.key === 'Escape') {
        e.preventDefault();
        wardrobe.close();
        syncDockProxyStates();
      }
      return;
    }

    const openModal = [accountModal, nameModal].find((m) => m.classList.contains('open'));
    if (openModal) {
      if (e.key === 'Escape') {
        openModal.classList.remove('open');
        loftScene.setInputFocused(false);
      }
      return;
    }
    if (navigatorCtrl.isOpen()) {
      if (e.key === 'Escape') navigatorCtrl.close();
      return;
    }
    if (furniCatalog.isOpen()) {
      if (e.key === 'Escape') furniCatalog.close();
      return;
    }
    if (friendsModal.classList.contains('open')) {
      if (e.key === 'Escape') friendsModal.classList.remove('open');
      return;
    }
    if (rightsModal.classList.contains('open')) {
      if (e.key === 'Escape') rightsModal.classList.remove('open');
      return;
    }
    if (roomSettingsModal.classList.contains('open')) {
      if (e.key === 'Escape') roomSettingsModal.classList.remove('open');
      return;
    }
    if (playerCard.classList.contains('open')) {
      if (e.key === 'Escape') {
        inspectedPlayer = null;
        playerCard.classList.remove('open');
      }
      return;
    }

    if (!titleOverlay.classList.contains('hidden')) {
      return;
    }

    if (document.activeElement !== chatInput) {
      if (e.key === 'Enter') {
        e.preventDefault();
        chatInput.focus();
      } else if ((e.key === 'r' || e.key === 'R') && loftScene.isPlacingFurni()) {
        e.preventDefault();
        loftScene.rotateFurniPlacement();
      } else if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        void navigatorCtrl.open('active');
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        void furniCatalog.open('catalog');
      } else if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        audio.unlockAndStart();
        audio.playClick();
        setHistoryPanelOpen(!historyPanel.classList.contains('open'));
      } else if (e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        audio.unlockAndStart();
        audio.playClick();
        void openWardrobe();
      } else if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        audio.unlockAndStart();
        audio.playClick();
        setStylePanelOpen(!customizePanel.classList.contains('open'));
      } else if ((e.key === 'z' || e.key === 'Z') && (e.ctrlKey || e.metaKey) && loftScene.getBuildMode()) {
        e.preventDefault();
        if (loftScene.undoFloorplan()) {
          updateBuildUI();
        }
      } else if (e.key === 'b' || e.key === 'B') {
        e.preventDefault();
        if (!loftScene.getIsOwner()) {
          showToast('Only the room owner can edit the floorplan.');
          return;
        }
        audio.unlockAndStart();
        audio.playClick();
        loftScene.setBuildMode(!loftScene.getBuildMode());
        updateBuildUI();
      } else if (e.key === 'Escape') {
        if (loftScene.isPlacingFurni()) {
          e.preventDefault();
          loftScene.cancelFurniPlacement();
        } else if (avatarActionMenu.classList.contains('open')) {
          e.preventDefault();
          openAvatarMenu(null);
        } else if (historyPanel.classList.contains('open')) {
          e.preventDefault();
          setHistoryPanelOpen(false);
        } else if (customizePanel.classList.contains('open')) {
          e.preventDefault();
          setStylePanelOpen(false);
        } else if (loftScene.getBuildMode()) {
          e.preventDefault();
          loftScene.setBuildMode(false);
          updateBuildUI();
        }
      }
    }
  });

  // Nickname / Account shortcut modal
  const closeNameModal = (save: boolean) => {
    if (save && !currentUser) {
      const nextName = nicknameInput.value.trim().slice(0, 20) || 'You';
      loftScene.setNickname(nextName);
      nameBtn.textContent = nextName;
      saveSetting('nickname', nextName);
      broadcastProfile();
    }
    nameModal.classList.remove('open');
    loftScene.setInputFocused(false);
  };

  nameBtn.addEventListener('click', () => {
    if (suppressNextNameClick) {
      suppressNextNameClick = false;
      return;
    }
    if (currentUser) {
      openAccountModal();
      return;
    }
    nicknameInput.value = loftScene.getNickname();
    nameModal.classList.add('open');
    loftScene.setInputFocused(true);
    nicknameInput.focus();
    nicknameInput.select();
  });

  nameSaveBtn.addEventListener('click', () => closeNameModal(true));
  nicknameInput.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') closeNameModal(true);
    if (e.key === 'Escape') closeNameModal(false);
  });

  // Typed window.game handle
  const handle: GameHandle = {
    get state() {
      return loftScene.getStateSnapshot();
    },
    sim(seconds: number) {
      const step = 1 / 60;
      let remaining = Math.max(0, seconds);
      while (remaining > 1e-6) {
        const dt = Math.min(step, remaining);
        loftScene.stepSimulation(dt);
        remaining -= dt;
      }
    },
    pause() {
      loftScene.setPaused(true);
    },
    resume() {
      loftScene.setPaused(false);
    },
    start() {
      enterLoft();
    },
    walkTo(col: number, row: number) {
      return loftScene.walkTo(col, row, false);
    },
    setFacing(dir) {
      loftScene.setFacing(dir);
    },
    sendChat(text: string) {
      loftScene.sendChat(text);
    },
    setPropsEnabled(enabled: boolean) {
      loftScene.setPropsEnabled(enabled);
    },
    setBuildMode(enabled: boolean) {
      loftScene.setBuildMode(enabled);
      updateBuildUI();
    },
    addTile(col: number, row: number) {
      return loftScene.addTile(col, row, false);
    },
    removeTile(col: number, row: number) {
      return loftScene.removeTile(col, row, false);
    },
    setAvatarColors(colors: Partial<AvatarColors>) {
      const updated = loftScene.setAvatarColors(colors);
      persistColors(updated);
      syncStylePanelUI();
      broadcastProfile();
    },
    resetAvatarColors() {
      const updated = loftScene.resetAvatarColors();
      persistColors(updated);
      syncStylePanelUI();
      broadcastProfile();
    },
    setHabboUsername(username: string) {
      return applyHabboUsername(username);
    },
    setHabboFigure(figure: string) {
      return applyHabboFigure(figure);
    },
    clearHabboUsername() {
      void applyHabboUsername('');
    },
  };

  window.game = handle;
}

void bootstrap();
