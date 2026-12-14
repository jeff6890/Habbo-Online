import Phaser from 'phaser';
import { LoftAudio } from '../audio';
import {
  AVATAR_TEX_H,
  DEFAULT_AVATAR_COLORS,
  HABBO_WALK_FRAME_COUNT,
  type HabboLookRef,
  applyAvatarColors,
  applyNearestFilterToAvatarTextures,
  buildAllAvatarAndPropTextures,
  buildHabboHeadUrl,
  ensureHabboActionSprite,
  getHabboDanceStep,
  getHabboDanceStepTextureKey,
  getIdleAvatarTextureKey,
  getWalkAvatarFrameCount,
  getWalkAvatarFrameKey,
  getHabboFallbackUrl,
  getHabboTextureKey,
  hasCustomWalkSequence,
  hasHabboLook,
  initAvatarRecolorTextures,
  isHabboDanceAction,
  normalizeAvatarColors,
  preloadAvatarTextures,
  preloadHabboAvatarSprites,
  toLocalHabboProxyUrl,
} from '../avatarRenderer';
import {
  DEFAULT_LOFT_PROPS,
  DOOR_ROW,
  FLOOR_THICKNESS,
  PALETTE,
  TILE_H,
  TILE_W,
  WALL_HEIGHT,
  WALL_THICKNESS,
  createDefaultFloorTiles,
  deltaToFacing,
  isExpandableTile,
  isoToWorld,
  isWalkable,
  parseTileKey,
  tileDiamond,
  tileKey,
  worldToIso,
} from '../iso';
import { findPathAStar } from '../pathfinding';
import type {
  AvatarAction,
  AvatarColors,
  ChatMessageData,
  ChatMode,
  FacingDir,
  FurniSpriteMeta,
  GameStateSnapshot,
  GridPos,
  PlacedFurni,
  RemotePlayerState,
  RoomInitPayload,
  ScreenState,
} from '../types';

interface ActiveBubble {
  data: ChatMessageData;
  domEl: HTMLDivElement;
  spawnX: number;
  spawnBaseY: number;
  slotIndex: number;
  targetOffsetY: number;
  currentOffsetY: number;
}

interface RemotePlayerEntity {
  state: RemotePlayerState;
  col: number;
  row: number;
  x: number;
  y: number;
  facing: FacingDir;
  action: AvatarAction;
  path: GridPos[];
  segmentStart: GridPos;
  segmentTarget: GridPos | null;
  segmentProgress: number;
  walkAnimTimer: number;
  walkFrame: number;
  danceTimer: number;
  actionAnimTimer: number;
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Graphics;
  nameTag: HTMLDivElement;
  typingBubble: HTMLDivElement;
  typingDotsTimer: number;
  domImg?: HTMLImageElement;
}

interface PlacedFurniEntity {
  data: PlacedFurni;
  sprite: Phaser.GameObjects.Image;
  anchorX: number;
  anchorY: number;
}

export interface FurniPlacementDraft {
  classname: string;
  revision: number;
  name: string;
  xdim: number;
  ydim: number;
  canSit: boolean;
  canLay: boolean;
  canStand: boolean;
  height: number;
  dir: number;
  moveFurniId?: string;
}

export interface LoftRealtimeHooks {
  onMove?: (col: number, row: number, facing: FacingDir) => void;
  onChat?: (text: string, clientMsgId: string, mode: ChatMode, whisperToId?: string) => void;
  onTyping?: (typing: boolean) => void;
  onAction?: (action: AvatarAction) => void;
  onTileAdd?: (col: number, row: number) => void;
  onTileRemove?: (col: number, row: number) => void;
  onPropsChange?: (enabled: boolean) => void;
  onFurniPlace?: (draft: FurniPlacementDraft, col: number, row: number) => void;
  onFurniMove?: (id: string, col: number, row: number, dir: number) => void;
  onFurniState?: (id: string) => void;
  onSelectFurni?: (item: PlacedFurni | null) => void;
  onSelectPlayer?: (player: RemotePlayerState | 'self' | null) => void;
  onAvatarMenuAnchor?: (targetId: string, screenX: number, screenTopY: number) => void;
  onToast?: (message: string) => void;
}

function parseHexColor(hex: string, fallback: number): number {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-f]{6}$/i.test(clean)) return fallback;
  return parseInt(clean, 16);
}

function scaleHexColor(colorNum: number, factor: number): number {
  const r = Math.min(255, Math.max(0, Math.round(((colorNum >> 16) & 0xff) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(((colorNum >> 8) & 0xff) * factor)));
  const b = Math.min(255, Math.max(0, Math.round((colorNum & 0xff) * factor)));
  return (r << 16) | (g << 8) | b;
}

export class LoftScene extends Phaser.Scene {
  private audio!: LoftAudio;
  private screenState: ScreenState = 'title';
  private roomId = 'loft-main';
  private roomName = 'Quiet Corner Loft';
  private roomDescription = '';
  private ownerId = 'system-loft';
  private ownerUsername = 'LoftHost';
  private isOwner = false;
  private hasRights = true;
  private wallColor = '#b2b4bc';
  private floorColor = '#99986c';

  private nickname = 'You';
  private habboUsername = '';
  private habboFigure = '';
  private habboLoadVersion = 0;
  private habboDomImg: HTMLImageElement | null = null;
  private avatarPortraitDataUrl = '';
  private remotePlayers = new Map<string, RemotePlayerEntity>();
  private pendingRemoteStates: RemotePlayerState[] = [];
  private placedFurni = new Map<string, PlacedFurniEntity>();
  private furniInfoCache = new Map<string, FurniSpriteMeta>();
  private selectedFurniId: string | null = null;
  private furniDraft: FurniPlacementDraft | null = null;
  private realtimeHooks: LoftRealtimeHooks = {};
  private avatarColors: AvatarColors = { ...DEFAULT_AVATAR_COLORS };
  private texturesReady = false;
  private propsEnabled = false;
  private blockedTiles = new Set<string>();
  private floorTiles: Set<string> = createDefaultFloorTiles();
  private buildMode = false;
  private dragAction: 'add' | 'remove' | null = null;
  private floorGfx!: Phaser.GameObjects.Graphics;
  private wallLayers: Phaser.GameObjects.Graphics[] = [];

  // World origin (center of tile 0,0)
  private originX = 0;
  private originY = 0;

  // Avatar state (starts near center-left of loft, matching reference image!)
  private avatarCol = 3;
  private avatarRow = 5;
  private avatarX = 0;
  private avatarY = 0;
  private avatarFacing: FacingDir = 0; // SE facing, matching reference!
  private avatarAction: AvatarAction = '';
  private danceTimer = 0;
  private actionAnimTimer = 0;
  private path: GridPos[] = [];
  private segmentStart: GridPos = { col: 3, row: 5 };
  private segmentTarget: GridPos | null = null;
  private segmentProgress = 0;
  private walkAnimTimer = 0;
  private walkFrame = 0;
  private stepSoundTriggered = false;
  private tilesWalked = 0;

  // Hover & destination graphics
  private hoveredTile: GridPos | null = null;
  private hoverGfx!: Phaser.GameObjects.Graphics;
  private destGfx!: Phaser.GameObjects.Graphics;
  private furniSelectGfx!: Phaser.GameObjects.Graphics;
  private destPulse = 0;

  // Display objects
  private avatarSprite!: Phaser.GameObjects.Image;
  private avatarShadow!: Phaser.GameObjects.Graphics;
  private avatarNameTag!: HTMLDivElement;
  private hoveredPlayerTarget: RemotePlayerState | 'self' | null = null;
  private avatarMenuTargetId: string | null = null;
  private lastLocalWorldAnchor: { x: number; y: number } = { x: 0, y: 0 };
  private lastPointerScreen: { x: number; y: number } | null = null;
  private propSprites: Phaser.GameObjects.Image[] = [];
  private typingBubble!: HTMLDivElement;
  private isTyping = false;
  private typingDotsTimer = 0;
  private activeBubbles: ActiveBubble[] = [];
  private bubbleFloatTimer = 0;
  private nextBubbleId = 1;
  private chatCount = 0;
  private lastMessage = '';
  private onChatCallback?: (msg: ChatMessageData) => void;

  // Keyboard & gamepad movement repeat cooldown
  private keys!: {
    up: Phaser.Input.Keyboard.Key;
    down: Phaser.Input.Keyboard.Key;
    left: Phaser.Input.Keyboard.Key;
    right: Phaser.Input.Keyboard.Key;
    w: Phaser.Input.Keyboard.Key;
    a: Phaser.Input.Keyboard.Key;
    s: Phaser.Input.Keyboard.Key;
    d: Phaser.Input.Keyboard.Key;
  };
  private keyMoveCooldown = 0;
  private isInputFocused = false;
  private paused = false;

  // Room world bounds for responsive camera framing
  private roomCenterX = 0;
  private roomCenterY = 0;
  private roomMinX = -410;
  private roomMaxX = 282;
  private roomMinY = -172;
  private roomMaxY = 336;
  private roomWorldW = 760;
  private roomWorldH = 480;
  private sidebarInset = 276;
  private cameraPanX = 0;
  private cameraPanY = 0;
  private panDrag: {
    pointerId: number;
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
    active: boolean;
    button: number;
  } | null = null;

  constructor() {
    super({ key: 'LoftScene' });
  }

  public attachAudio(audio: LoftAudio): void {
    this.audio = audio;
  }

  public init(): void {
    this.hoveredTile = null;
    this.path = [];
    this.segmentTarget = null;
    this.segmentProgress = 0;
    this.activeBubbles = [];
    this.bubbleFloatTimer = 0;
    this.propSprites = [];
    this.wallLayers = [];
    this.floorTiles = createDefaultFloorTiles();
    this.buildMode = false;
    this.dragAction = null;
    this.paused = false;
  }

  public preload(): void {
    preloadAvatarTextures(this);
  }

  public create(): void {
    this.cameras.main.setBackgroundColor(PALETTE.bg);
    buildAllAvatarAndPropTextures(this, this.avatarColors);
    initAvatarRecolorTextures(this, this.avatarColors);
    applyNearestFilterToAvatarTextures(this);
    this.refreshAvatarPortraitDataUrl();
    this.texturesReady = true;

    // Disable browser context menu via Phaser mouse manager too
    this.input.mouse?.disableContextMenu();

    // Place tile (0,0) at (0, 0) in world space
    this.originX = 0;
    this.originY = 0;

    this.floorGfx = this.add.graphics().setDepth(10);
    this.rebuildRoomArchitecture();

    // Hover guidance tile, destination marker & selected furni highlight
    this.hoverGfx = this.add.graphics().setDepth(20);
    this.destGfx = this.add.graphics().setDepth(19);
    this.furniSelectGfx = this.add.graphics().setDepth(22);

    // Spawn avatar at col 3, row 5, facing SE
    const startWorld = isoToWorld(this.avatarCol, this.avatarRow, this.originX, this.originY);
    this.avatarX = startWorld.x;
    this.avatarY = startWorld.y;

    // Subtle crisp pixel-art isometric ground shadow under feet for idle sprites
    this.avatarShadow = this.add.graphics();
    this.avatarShadow.fillStyle(0x000000, 0.22);
    this.avatarShadow.fillRect(-14, -4, 28, 8);
    this.avatarShadow.fillRect(-10, -6, 20, 12);
    this.avatarShadow.setPosition(Math.round(this.avatarX), Math.round(this.avatarY + 2));

    this.avatarSprite = this.add
      .image(Math.round(this.avatarX), Math.round(this.avatarY + 11), getIdleAvatarTextureKey(this.avatarFacing))
      .setScale(1)
      .setOrigin(0.5, 1);

    this.avatarNameTag = this.createNameTooltipDom(this.nickname || 'You');

    this.syncAvatarVisual(false);

    // Create optional loft props (hidden unless Props mode toggled on)
    this.createLoftProps();
    this.setPropsEnabled(this.propsEnabled);

    // Crisp DOM typing "..." indicator bubble
    this.typingBubble = this.createTypingIndicatorDom();

    // Compute exact room bounds for camera framing
    this.computeRoomBounds();
    this.updateCameraFraming(this.scale.width, this.scale.height);

    // Pointer hover, room view dragging, click-to-walk, and build-mode click/drag
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (this.screenState !== 'playing' || this.paused) return;

      if (this.panDrag && pointer.isDown && pointer.id === this.panDrag.pointerId) {
        const dx = pointer.x - this.panDrag.startX;
        const dy = pointer.y - this.panDrag.startY;
        if (!this.panDrag.active && Math.hypot(dx, dy) >= 6) {
          this.panDrag.active = true;
          this.game.canvas.style.cursor = 'grabbing';
        }
        if (this.panDrag.active) {
          this.cameraPanX = this.panDrag.startPanX - dx;
          this.cameraPanY = this.panDrag.startPanY - dy;
          this.updateCameraScroll();
          return;
        }
      }

      if (pointer.event && pointer.event.target !== this.game.canvas) {
        this.lastPointerScreen = null;
        this.refreshHoveredPlayer();
        return;
      }
      this.lastPointerScreen = { x: pointer.x, y: pointer.y };
      this.refreshHoveredPlayer();
      this.handlePointerMove(pointer);
      if (this.buildMode && this.dragAction && pointer.isDown) {
        const worldPt = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
        const iso = worldToIso(worldPt.x, worldPt.y, this.originX, this.originY);
        if (this.dragAction === 'add') {
          if (this.addTile(iso.col, iso.row, true)) {
            this.handlePointerMove(pointer);
          }
        } else if (this.dragAction === 'remove') {
          if (this.removeTile(iso.col, iso.row, true)) {
            this.handlePointerMove(pointer);
          }
        }
      }
    });

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.screenState !== 'playing' || this.paused) return;
      if (pointer.event && pointer.event.target !== this.game.canvas) return;
      this.audio?.unlockAndStart();

      // Middle mouse button always pans room view
      if (pointer.middleButtonDown()) {
        this.panDrag = {
          pointerId: pointer.id,
          startX: pointer.x,
          startY: pointer.y,
          startPanX: this.cameraPanX,
          startPanY: this.cameraPanY,
          active: true,
          button: pointer.button,
        };
        this.game.canvas.style.cursor = 'grabbing';
        return;
      }

      if (this.buildMode) {
        if (!this.hasRights) {
          this.realtimeHooks.onToast?.('You need room rights to edit the floorplan.');
          return;
        }
        const worldPt = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
        const iso = worldToIso(worldPt.x, worldPt.y, this.originX, this.originY);
        const shiftHeld = Boolean((pointer.event as MouseEvent | PointerEvent | undefined)?.shiftKey);
        const isRemove = pointer.rightButtonDown() || shiftHeld;
        if (isRemove) {
          if (this.canRemoveTile(iso.col, iso.row)) {
            this.dragAction = 'remove';
            this.removeTile(iso.col, iso.row, true);
            this.handlePointerMove(pointer);
            return;
          }
        } else if (isExpandableTile(iso.col, iso.row, this.floorTiles)) {
          this.dragAction = 'add';
          this.addTile(iso.col, iso.row, true);
          this.handlePointerMove(pointer);
          return;
        }
        // Dragging empty background in build mode pans the room view
        this.panDrag = {
          pointerId: pointer.id,
          startX: pointer.x,
          startY: pointer.y,
          startPanX: this.cameraPanX,
          startPanY: this.cameraPanY,
          active: false,
          button: pointer.button,
        };
        return;
      }

      // Defer click action until pointerup so dragging >= 6px smoothly pans the room without accidental walks
      this.panDrag = {
        pointerId: pointer.id,
        startX: pointer.x,
        startY: pointer.y,
        startPanX: this.cameraPanX,
        startPanY: this.cameraPanY,
        active: false,
        button: pointer.button,
      };
    });

    const clearDrag = (pointer?: Phaser.Input.Pointer) => {
      this.dragAction = null;
      if (this.panDrag && (!pointer || pointer.id === this.panDrag.pointerId)) {
        const drag = this.panDrag;
        this.panDrag = null;
        this.game.canvas.style.cursor = '';
        if (drag.active || !pointer) return;
        if (pointer.event && pointer.event.target !== this.game.canvas) return;
        if (this.screenState === 'playing' && !this.paused && !this.buildMode) {
          this.handleSceneClick(pointer, drag.button);
        }
      } else {
        this.game.canvas.style.cursor = '';
      }
    };
    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => clearDrag(pointer));
    this.input.on('pointerupoutside', () => clearDrag());
    this.input.on('gameout', () => {
      clearDrag();
      this.lastPointerScreen = null;
      this.refreshHoveredPlayer();
    });

    // Keyboard WASD / Arrows (ignored while typing in chat input)
    if (this.input.keyboard) {
      this.keys = {
        up: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.UP, false),
        down: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN, false),
        left: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT, false),
        right: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT, false),
        w: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W, false),
        a: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A, false),
        s: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S, false),
        d: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D, false),
      };
    }

    // Flush any remote players received before scene create() finished
    if (this.pendingRemoteStates.length > 0) {
      const queued = this.pendingRemoteStates.splice(0);
      for (const rp of queued) {
        this.upsertRemotePlayer(rp);
      }
    }

    // Responsive resize listener (cleaned up on shutdown)
    const onResize = (gameSize: Phaser.Structs.Size) => {
      this.updateCameraFraming(gameSize.width, gameSize.height);
    };
    this.scale.on('resize', onResize);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off('resize', onResize);
      this.texturesReady = false;
      this.habboDomImg?.remove();
      this.habboDomImg = null;
      this.avatarNameTag?.remove();
      this.typingBubble?.remove();
      this.clearAllSpeechBubbles();
      for (const rp of this.remotePlayers.values()) {
        this.destroyRemoteEntity(rp);
      }
      for (const pf of this.placedFurni.values()) {
        pf.sprite.destroy();
      }
      this.placedFurni.clear();
    });
  }

  public startPlaying(): void {
    this.screenState = 'playing';
    this.audio?.unlockAndStart();
    this.updateCameraScroll();
  }

  public returnToTitle(): void {
    this.screenState = 'title';
    this.lastPointerScreen = null;
    this.hoveredTile = null;
    this.panDrag = null;
    this.dragAction = null;
    this.hoverGfx?.clear();
    this.clearAllSpeechBubbles();
    this.setTyping(false);
    this.setBuildMode(false);
    this.cancelFurniPlacement();
    this.selectFurni(null);
    this.avatarAction = '';
    this.avatarMenuTargetId = null;
    this.refreshHoveredPlayer();
    this.updateCameraScroll();
  }

  public setSidebarInset(px: number): void {
    const clean = Math.max(0, Math.round(px));
    if (this.sidebarInset === clean) return;
    this.sidebarInset = clean;
    this.updateCameraScroll();
  }

  public setAvatarColors(partial: Partial<AvatarColors>): AvatarColors {
    this.avatarColors = normalizeAvatarColors({ ...this.avatarColors, ...partial });
    if (this.texturesReady) {
      applyAvatarColors(this, this.avatarColors);
      this.refreshAvatarPortraitDataUrl();
    }
    return { ...this.avatarColors };
  }

  public getAvatarColors(): AvatarColors {
    return { ...this.avatarColors };
  }

  public resetAvatarColors(): AvatarColors {
    return this.setAvatarColors(DEFAULT_AVATAR_COLORS);
  }

  public setNickname(name: string): void {
    const clean = name.trim().slice(0, 20);
    this.nickname = clean || 'You';
    this.setNameTooltipText(this.avatarNameTag, this.nickname);
  }

  public getNickname(): string {
    return this.nickname;
  }

  public getRoomId(): string {
    return this.roomId;
  }

  public getRoomName(): string {
    return this.roomName;
  }

  public getHasRights(): boolean {
    return this.hasRights;
  }

  public getIsOwner(): boolean {
    return this.isOwner;
  }

  public getLocalAction(): AvatarAction {
    return this.avatarAction;
  }

  public setLocalAction(action: AvatarAction, fromRemote = false): void {
    const changed = this.avatarAction !== action;
    this.avatarAction = action;
    if (changed) {
      this.actionAnimTimer = 0;
      this.danceTimer = 0;
    }
    if (!fromRemote) {
      this.realtimeHooks.onAction?.(action);
    }
    const localLook = this.getLocalLook();
    if (
      hasHabboLook(localLook) &&
      (action === 'sit' || action === 'lay' || action === 'wav' || isHabboDanceAction(action))
    ) {
      void ensureHabboActionSprite(this, localLook, this.avatarFacing, action).then(() => {
        if (this.avatarSprite) {
          this.syncAvatarVisual(this.segmentTarget !== null || this.path.length > 0);
        }
      });
    }
    if (this.avatarSprite) {
      this.syncAvatarVisual(this.segmentTarget !== null || this.path.length > 0);
    }
  }

  public setRealtimeHooks(hooks: LoftRealtimeHooks): void {
    this.realtimeHooks = hooks;
  }

  public getHabboUsername(): string {
    return this.habboUsername;
  }

  public getHabboFigure(): string {
    return this.habboFigure;
  }

  public getLocalLook(): HabboLookRef {
    return {
      username: this.habboUsername || undefined,
      figure: this.habboFigure || undefined,
    };
  }

  public async setHabboUsername(username: string): Promise<boolean> {
    const clean = username.trim().slice(0, 32);
    const version = ++this.habboLoadVersion;
    if (!clean) {
      this.clearHabboUsername();
      return true;
    }

    const ok = await preloadHabboAvatarSprites(this, { username: clean }, this.avatarFacing, () => {
      if (this.avatarSprite && this.habboUsername === clean && !this.habboFigure) {
        this.syncAvatarVisual(this.segmentTarget !== null || this.path.length > 0);
      }
    });
    if (version !== this.habboLoadVersion) {
      return false;
    }
    if (!ok) {
      return false;
    }

    this.habboUsername = clean;
    this.habboFigure = '';
    if (this.avatarSprite) {
      const isMoving = this.segmentTarget !== null || this.path.length > 0;
      this.syncAvatarVisual(isMoving);
    }
    return true;
  }

  public async setHabboFigure(figure: string, linkedUsername = ''): Promise<boolean> {
    const clean = figure.trim().slice(0, 260);
    const version = ++this.habboLoadVersion;
    if (!clean) {
      this.clearHabboUsername();
      return true;
    }

    const ok = await preloadHabboAvatarSprites(this, { figure: clean }, this.avatarFacing, () => {
      if (this.avatarSprite && this.habboFigure === clean) {
        this.syncAvatarVisual(this.segmentTarget !== null || this.path.length > 0);
      }
    });
    if (version !== this.habboLoadVersion) {
      return false;
    }
    if (!ok) {
      return false;
    }

    this.habboFigure = clean;
    this.habboUsername = linkedUsername.trim().slice(0, 32);
    if (this.avatarSprite) {
      const isMoving = this.segmentTarget !== null || this.path.length > 0;
      this.syncAvatarVisual(isMoving);
    }
    return true;
  }

  public clearHabboUsername(): void {
    this.habboLoadVersion++;
    this.habboUsername = '';
    this.habboFigure = '';
    if (this.habboDomImg) {
      this.habboDomImg.style.display = 'none';
    }
    if (this.avatarSprite) {
      const isMoving = this.segmentTarget !== null || this.path.length > 0;
      this.syncAvatarVisual(isMoving);
    }
  }

  public setInputFocused(focused: boolean): void {
    this.isInputFocused = focused;
  }

  public setTyping(typing: boolean): void {
    if (this.isTyping !== typing) {
      this.isTyping = typing;
      this.realtimeHooks.onTyping?.(typing);
    }
    if (this.typingBubble) {
      this.typingBubble.classList.toggle('visible', typing && this.screenState === 'playing');
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public setAvatarMenuTarget(targetId: string | null): void {
    if (this.avatarMenuTargetId === targetId) return;
    this.avatarMenuTargetId = targetId;
    this.refreshHoveredPlayer();
    if (targetId) {
      this.emitAvatarMenuAnchor();
    }
  }

  public setBuildMode(enabled: boolean): void {
    if (enabled && !this.hasRights) {
      this.realtimeHooks.onToast?.('You need room rights to expand the floorplan.');
      return;
    }
    if (this.buildMode === enabled) return;
    if (enabled) this.cancelFurniPlacement();
    this.buildMode = enabled;
    this.dragAction = null;
    this.hoveredTile = null;
    if (this.hoverGfx) {
      this.hoverGfx.clear();
      // In build mode, draw hover preview above walls so expanding behind back walls is clearly visible
      this.hoverGfx.setDepth(enabled ? 4500 : 20);
    }
  }

  public getBuildMode(): boolean {
    return this.buildMode;
  }

  private getFurniFootprint(col: number, row: number, xdim: number, ydim: number, dir: number): string[] {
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

  private canRemoveTile(col: number, row: number): boolean {
    if (this.floorTiles.size <= 1) return false;
    const key = tileKey(col, row);
    if (!this.floorTiles.has(key)) return false;

    const curCol = Math.round(this.avatarCol);
    const curRow = Math.round(this.avatarRow);
    if (col === curCol && row === curRow) return false;
    if (this.segmentTarget && col === this.segmentTarget.col && row === this.segmentTarget.row) {
      return false;
    }
    if (this.segmentStart && this.segmentTarget && col === this.segmentStart.col && row === this.segmentStart.row) {
      return false;
    }
    for (const rp of this.remotePlayers.values()) {
      if (Math.round(rp.col) === col && Math.round(rp.row) === row) return false;
      if (rp.segmentTarget && rp.segmentTarget.col === col && rp.segmentTarget.row === row) return false;
    }
    for (const pf of this.placedFurni.values()) {
      const f = pf.data;
      if (this.getFurniFootprint(f.col, f.row, f.xdim, f.ydim, f.dir).includes(key)) {
        return false;
      }
    }
    return true;
  }

  public addTile(col: number, row: number, playSfx = false, fromRemote = false): boolean {
    if (!fromRemote && !this.hasRights) return false;
    if (!isExpandableTile(col, row, this.floorTiles)) return false;
    this.floorTiles.add(tileKey(col, row));
    if (this.texturesReady) {
      this.rebuildRoomArchitecture();
      this.syncPropsToFloorTiles();
      this.computeRoomBounds();
      this.updateCameraScroll();
    }
    if (playSfx) {
      this.audio?.playClick();
    }
    if (!fromRemote) {
      this.realtimeHooks.onTileAdd?.(col, row);
    }
    return true;
  }

  public removeTile(col: number, row: number, playSfx = false, fromRemote = false): boolean {
    if (!fromRemote && (!this.hasRights || !this.canRemoveTile(col, row))) return false;
    const key = tileKey(col, row);
    if (!this.floorTiles.has(key)) return false;
    this.floorTiles.delete(key);
    this.blockedTiles.delete(key);

    // If the avatar's queued path passes through the removed tile, replan or cancel cleanly
    if (this.path.length > 0 && this.path.some((p) => p.col === col && p.row === row)) {
      const goal = this.path[this.path.length - 1];
      if (!this.walkTo(goal.col, goal.row, false)) {
        this.path = [];
      }
    }

    if (this.texturesReady) {
      this.rebuildRoomArchitecture();
      this.syncPropsToFloorTiles();
      this.computeRoomBounds();
      this.updateCameraScroll();
    }
    if (playSfx) {
      this.audio?.playClick();
    }
    if (!fromRemote) {
      this.realtimeHooks.onTileRemove?.(col, row);
    }
    return true;
  }

  private syncPropsToFloorTiles(): void {
    this.blockedTiles.clear();
    if (this.propsEnabled) {
      for (const prop of DEFAULT_LOFT_PROPS) {
        const key = tileKey(prop.col, prop.row);
        if (!this.floorTiles.has(key)) continue;
        // Never trap avatar on top of a prop
        if (prop.col === Math.round(this.avatarCol) && prop.row === Math.round(this.avatarRow)) {
          continue;
        }
        this.blockedTiles.add(key);
      }
    }
    for (const pf of this.placedFurni.values()) {
      const f = pf.data;
      if (f.canStand || f.canSit || f.canLay) continue;
      for (const cell of this.getFurniFootprint(f.col, f.row, f.xdim, f.ydim, f.dir)) {
        this.blockedTiles.add(cell);
      }
    }
    for (let i = 0; i < this.propSprites.length; i++) {
      const sprite = this.propSprites[i];
      const prop = DEFAULT_LOFT_PROPS[i];
      const active = this.propsEnabled && this.blockedTiles.has(tileKey(prop.col, prop.row));
      sprite.setVisible(active);
    }
  }

  public setPropsEnabled(enabled: boolean, fromRemote = false): void {
    if (!fromRemote && !this.hasRights) {
      this.realtimeHooks.onToast?.('You need room rights to toggle props.');
      return;
    }
    this.propsEnabled = enabled;
    if (this.texturesReady) {
      this.syncPropsToFloorTiles();
    }
    // If current path crosses a newly enabled obstacle, replan cleanly
    if (enabled && this.path.length > 0) {
      const goal = this.path[this.path.length - 1];
      this.walkTo(goal.col, goal.row, false);
    }
    if (!fromRemote) {
      this.realtimeHooks.onPropsChange?.(enabled);
    }
  }

  public getPropsEnabled(): boolean {
    return this.propsEnabled;
  }

  public walkTo(targetCol: number, targetRow: number, playClickSfx = false): boolean {
    if (!isWalkable(targetCol, targetRow, this.blockedTiles, this.floorTiles)) return false;

    // Start pathfinding from current tile (or upcoming tile if mid-step)
    const startTile: GridPos = this.segmentTarget
      ? { col: this.segmentTarget.col, row: this.segmentTarget.row }
      : { col: Math.round(this.avatarCol), row: Math.round(this.avatarRow) };

    if (startTile.col === targetCol && startTile.row === targetRow) {
      this.path = [];
      if (playClickSfx) this.audio?.playClick();
      return true;
    }

    const computed = findPathAStar(
      startTile,
      { col: targetCol, row: targetRow },
      this.blockedTiles,
      this.floorTiles
    );
    if (computed.length === 0) return false;

    if (this.avatarAction === 'sit' || this.avatarAction === 'lay') {
      this.setLocalAction('', false);
    }

    this.path = computed;
    const lastStep = computed[computed.length - 1];
    const prevStep = computed.length >= 2 ? computed[computed.length - 2] : startTile;
    const endFacing = deltaToFacing(lastStep.col - prevStep.col, lastStep.row - prevStep.row);
    this.realtimeHooks.onMove?.(targetCol, targetRow, endFacing);

    if (playClickSfx) {
      this.audio?.playClick();
    }
    return true;
  }

  public setOnChatMessage(cb: (msg: ChatMessageData) => void): void {
    this.onChatCallback = cb;
  }

  public sendChat(rawText: string, mode: ChatMode = 'say', whisperTo?: { id: string; name: string }): void {
    const text = rawText.trim().slice(0, 90);
    if (!text) return;

    const clientMsgId = `${Date.now().toString(36)}_${this.nextBubbleId}`;
    this.chatCount++;
    this.lastMessage = text;
    this.setTyping(false);
    this.audio?.playChatSend();

    const data: ChatMessageData = {
      id: this.nextBubbleId++,
      clientMsgId,
      sender: this.nickname,
      text,
      mode,
      whisperTo: whisperTo?.name,
      habboUsername: this.habboUsername,
      habboFigure: this.habboFigure,
      avatarColors: { ...this.avatarColors },
      createdAt: Date.now(),
      durationMs: 0,
    };

    const spawnX = Math.round(this.avatarSprite?.x ?? this.avatarX);
    const spawnBaseY = Math.round(
      (this.avatarSprite?.y ?? this.avatarY + 11) -
        this.getAvatarTopOffset(this.avatarSprite, this.habboDomImg)
    );
    this.pushChatBubble(data, spawnX, spawnBaseY, this.getLocalLook());
    this.realtimeHooks.onChat?.(text, clientMsgId, mode, whisperTo?.id);
    this.onChatCallback?.(data);
  }

  private pushChatBubble(
    data: ChatMessageData,
    spawnX: number,
    spawnBaseY: number,
    look: HabboLookRef
  ): void {
    this.bubbleFloatTimer = 0;

    // Shift existing bubbles upward neatly (Habbo-style float stack)
    const rowStep = 30;
    for (const b of this.activeBubbles) {
      b.slotIndex++;
      b.targetOffsetY -= rowStep;
    }

    const domEl = this.createSpeechBubbleDom(data, look);
    const bubble: ActiveBubble = {
      data,
      domEl,
      spawnX,
      spawnBaseY,
      slotIndex: 0,
      targetOffsetY: 0,
      currentOffsetY: 6,
    };
    this.positionSpeechBubble(bubble);
    this.activeBubbles.push(bubble);
  }

  // --- Real-Time Multiplayer, Room Switching, Furni & Rights Methods ---

  public applyRoomSync(payload: RoomInitPayload): void {
    const switchingRoom = this.roomId !== payload.roomId;
    this.roomId = payload.roomId;
    this.roomName = payload.roomName;
    this.roomDescription = payload.roomDescription;
    this.ownerId = payload.ownerId;
    this.ownerUsername = payload.ownerUsername;
    this.isOwner = payload.isOwner;
    this.hasRights = payload.hasRights;
    this.wallColor = payload.wallColor || '#b2b4bc';
    this.floorColor = payload.floorColor || '#99986c';

    if (!this.hasRights && this.buildMode) {
      this.setBuildMode(false);
    }

    if (switchingRoom) {
      // Clear previous room's speech bubbles, camera pan & selection
      this.cameraPanX = 0;
      this.cameraPanY = 0;
      this.clearAllSpeechBubbles();
      this.selectFurni(null);
      this.cancelFurniPlacement();
      this.path = [];
      this.segmentTarget = null;
      this.avatarAction = '';
      this.avatarMenuTargetId = null;
    }

    // Sync authoritative floor tiles
    if (payload.floorTiles.length > 0) {
      this.floorTiles = new Set(payload.floorTiles);
      if (
        switchingRoom ||
        !this.floorTiles.has(tileKey(Math.round(this.avatarCol), Math.round(this.avatarRow)))
      ) {
        const preferred = this.floorTiles.has('3,5')
          ? '3,5'
          : payload.floorTiles[Math.floor(payload.floorTiles.length / 2)] ?? payload.floorTiles[0];
        const firstPos = parseTileKey(preferred);
        this.avatarCol = firstPos.col;
        this.avatarRow = firstPos.row;
        const w = isoToWorld(firstPos.col, firstPos.row, this.originX, this.originY);
        this.avatarX = w.x;
        this.avatarY = w.y;
        this.syncAvatarVisual(false);
      }
    }

    // Reconcile placed furni
    const incomingFurniIds = new Set<string>();
    for (const f of payload.furni) {
      incomingFurniIds.add(f.id);
      this.upsertPlacedFurni(f);
    }
    for (const existingFid of Array.from(this.placedFurni.keys())) {
      if (!incomingFurniIds.has(existingFid)) {
        this.removePlacedFurni(existingFid);
      }
    }

    if (this.texturesReady) {
      this.rebuildRoomArchitecture();
      this.computeRoomBounds();
      this.updateCameraScroll();
    }

    this.setPropsEnabled(payload.propsEnabled, true);

    // Reconcile remote players cleanly & idempotently
    const incomingIds = new Set<string>();
    for (const p of payload.players) {
      if (p.id === payload.selfId) {
        this.hasRights = Boolean(p.hasRights);
        this.isOwner = Boolean(p.isOwner);
        continue;
      }
      incomingIds.add(p.id);
      this.upsertRemotePlayer(p);
    }
    for (const existingId of Array.from(this.remotePlayers.keys())) {
      if (!incomingIds.has(existingId)) {
        this.removeRemotePlayer(existingId);
      }
    }
  }

  public applyRoomSettings(settings: {
    name: string;
    description: string;
    wallColor: string;
    floorColor: string;
  }): void {
    this.roomName = settings.name;
    this.roomDescription = settings.description;
    this.wallColor = settings.wallColor;
    this.floorColor = settings.floorColor;
    if (this.texturesReady) {
      this.rebuildRoomArchitecture();
    }
  }

  public setLocalRights(isOwner: boolean, hasRights: boolean): void {
    this.isOwner = isOwner;
    this.hasRights = hasRights;
    if (!hasRights && this.buildMode) {
      this.setBuildMode(false);
    }
  }

  public startFurniPlacement(draft: FurniPlacementDraft): void {
    if (!this.hasRights) {
      this.realtimeHooks.onToast?.('You need room rights to place or move furni here.');
      return;
    }
    this.setBuildMode(false);
    this.furniDraft = { ...draft };
    this.hoverGfx?.setDepth(4500);
  }

  public rotateFurniPlacement(): void {
    if (!this.furniDraft) return;
    const dirs = [0, 2, 4, 6];
    const idx = dirs.indexOf(this.furniDraft.dir);
    this.furniDraft.dir = dirs[(idx + 1) % dirs.length];
    if (this.hoveredTile) {
      this.drawFurniPlacementGhost(this.hoveredTile.col, this.hoveredTile.row);
    }
  }

  public cancelFurniPlacement(): void {
    this.furniDraft = null;
    if (this.hoverGfx) {
      this.hoverGfx.clear();
      this.hoverGfx.setDepth(this.buildMode ? 4500 : 20);
    }
  }

  public isPlacingFurni(): boolean {
    return this.furniDraft !== null;
  }

  public selectFurni(id: string | null): void {
    this.selectedFurniId = id;
    this.drawFurniSelectionHighlight();
    const entity = id ? this.placedFurni.get(id) : undefined;
    this.realtimeHooks.onSelectFurni?.(entity ? entity.data : null);
  }

  public getPlacedFurniById(id: string): PlacedFurni | null {
    return this.placedFurni.get(id)?.data ?? null;
  }

  public upsertPlacedFurni(item: PlacedFurni): void {
    const existing = this.placedFurni.get(item.id);
    if (existing) {
      const spriteChanged =
        existing.data.classname !== item.classname ||
        existing.data.dir !== item.dir ||
        existing.data.state !== item.state;
      existing.data = { ...item };
      this.positionFurniEntity(existing);
      if (spriteChanged) {
        void this.loadFurniSpriteForEntity(existing);
      }
    } else {
      const pos = isoToWorld(item.col, item.row, this.originX, this.originY);
      const sprite = this.add
        .image(pos.x, pos.y, 'prop_table')
        .setOrigin(0, 0)
        .setAlpha(0.01);
      const entity: PlacedFurniEntity = {
        data: { ...item },
        sprite,
        anchorX: 16,
        anchorY: 24,
      };
      this.placedFurni.set(item.id, entity);
      this.positionFurniEntity(entity);
      void this.loadFurniSpriteForEntity(entity);
    }

    if (this.texturesReady) {
      this.syncPropsToFloorTiles();
    }
    if (this.selectedFurniId === item.id) {
      this.drawFurniSelectionHighlight();
      this.realtimeHooks.onSelectFurni?.(item);
    }
  }

  public removePlacedFurni(id: string): void {
    const entity = this.placedFurni.get(id);
    if (entity) {
      entity.sprite.destroy();
      this.placedFurni.delete(id);
    }
    if (this.selectedFurniId === id) {
      this.selectFurni(null);
    }
    if (this.texturesReady) {
      this.syncPropsToFloorTiles();
    }
  }

  private positionFurniEntity(entity: PlacedFurniEntity): void {
    const item = entity.data;
    const pos = isoToWorld(item.col, item.row, this.originX, this.originY);
    entity.sprite.setOrigin(0, 0);
    entity.sprite.setPosition(
      Math.round(pos.x - entity.anchorX),
      Math.round(pos.y - entity.anchorY)
    );
    const depth = item.canStand ? 500 + (item.col + item.row) : 1000 + (item.col + item.row) * 10 - 2;
    entity.sprite.setDepth(depth);
  }

  private async loadFurniSpriteForEntity(entity: PlacedFurniEntity): Promise<void> {
    const item = entity.data;
    const infoKey = `${item.classname}@${item.revision}`;
    let meta = this.furniInfoCache.get(infoKey);
    if (!meta) {
      try {
        const res = await fetch(
          `/api/habbo/furni-info?classname=${encodeURIComponent(item.classname)}&revision=${item.revision}`
        );
        if (res.ok) {
          meta = (await res.json()) as FurniSpriteMeta;
          this.furniInfoCache.set(infoKey, meta);
        }
      } catch {
        // Ignore network failure
      }
    }

    const dirs = meta?.directions ?? [0];
    const dir = dirs.includes(item.dir) ? item.dir : dirs[0] ?? 0;
    const maxStates = Math.max(1, meta?.stateCount ?? 1);
    const state = item.state % maxStates;
    const frameKey = `${dir}_${state}`;
    const fallbackFrameKey = `${dir}_0`;
    const frameInfo =
      meta?.frames[frameKey] ?? meta?.frames[fallbackFrameKey] ?? meta?.frames[`${dirs[0] ?? 0}_0`];

    const texKey = `habbo_furni_${item.classname}_${item.revision}_d${dir}_s${state}`;
    if (!this.textures.exists(texKey)) {
      const spriteUrl = `/api/habbo/furni-sprite?classname=${encodeURIComponent(item.classname)}&revision=${item.revision}&dir=${dir}&state=${state}`;
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Failed furni image'));
          el.src = spriteUrl;
        });
        if (!this.textures.exists(texKey)) {
          this.textures.addImage(texKey, img);
          this.textures.get(texKey)?.setFilter(Phaser.Textures.FilterMode.NEAREST);
        }
      } catch {
        return;
      }
    }

    const current = this.placedFurni.get(item.id);
    if (!current || !this.textures.exists(texKey)) return;
    current.anchorX = frameInfo?.anchorX ?? Math.round(current.sprite.width / 2);
    current.anchorY = frameInfo?.anchorY ?? Math.round(current.sprite.height - 8);
    current.sprite.setTexture(texKey);
    current.sprite.setAlpha(1);
    this.positionFurniEntity(current);
  }

  private drawFurniSelectionHighlight(): void {
    if (!this.furniSelectGfx) return;
    this.furniSelectGfx.clear();
    if (!this.selectedFurniId) return;
    const entity = this.placedFurni.get(this.selectedFurniId);
    if (!entity) return;
    const f = entity.data;
    const cells = this.getFurniFootprint(f.col, f.row, f.xdim, f.ydim, f.dir);
    this.furniSelectGfx.lineStyle(2, 0xf0d992, 0.95);
    this.furniSelectGfx.fillStyle(0xf0d992, 0.18);
    for (const cKey of cells) {
      const { col, row } = parseTileKey(cKey);
      const pts = tileDiamond(col, row, this.originX, this.originY);
      this.furniSelectGfx.beginPath();
      this.furniSelectGfx.moveTo(pts[0][0], pts[0][1]);
      this.furniSelectGfx.lineTo(pts[1][0], pts[1][1]);
      this.furniSelectGfx.lineTo(pts[2][0], pts[2][1]);
      this.furniSelectGfx.lineTo(pts[3][0], pts[3][1]);
      this.furniSelectGfx.closePath();
      this.furniSelectGfx.fillPath();
      this.furniSelectGfx.strokePath();
    }
  }

  private canPlaceDraftAt(col: number, row: number): boolean {
    if (!this.furniDraft) return false;
    const cells = this.getFurniFootprint(
      col,
      row,
      this.furniDraft.xdim,
      this.furniDraft.ydim,
      this.furniDraft.dir
    );
    for (const cKey of cells) {
      if (!this.floorTiles.has(cKey)) return false;
      for (const pf of this.placedFurni.values()) {
        if (pf.data.id === this.furniDraft.moveFurniId) continue;
        const pCells = this.getFurniFootprint(
          pf.data.col,
          pf.data.row,
          pf.data.xdim,
          pf.data.ydim,
          pf.data.dir
        );
        if (pCells.includes(cKey) && !pf.data.canStand && !this.furniDraft.canStand) {
          return false;
        }
      }
    }
    return true;
  }

  private drawFurniPlacementGhost(col: number, row: number): void {
    if (!this.furniDraft || !this.hoverGfx) return;
    this.hoverGfx.clear();
    const ok = this.canPlaceDraftAt(col, row);
    const fillCol = ok ? 0x67e083 : 0xe86b6b;
    const strokeCol = ok ? 0xaef6bd : 0xffb3b3;
    const cells = this.getFurniFootprint(
      col,
      row,
      this.furniDraft.xdim,
      this.furniDraft.ydim,
      this.furniDraft.dir
    );
    for (const cKey of cells) {
      const pos = parseTileKey(cKey);
      const pts = tileDiamond(pos.col, pos.row, this.originX, this.originY);
      this.hoverGfx.fillStyle(fillCol, 0.35);
      this.hoverGfx.beginPath();
      this.hoverGfx.moveTo(pts[0][0], pts[0][1]);
      this.hoverGfx.lineTo(pts[1][0], pts[1][1]);
      this.hoverGfx.lineTo(pts[2][0], pts[2][1]);
      this.hoverGfx.lineTo(pts[3][0], pts[3][1]);
      this.hoverGfx.closePath();
      this.hoverGfx.fillPath();
      this.hoverGfx.lineStyle(2, strokeCol, 0.95);
      this.hoverGfx.strokePath();
    }
  }

  private findFurniAtTile(col: number, row: number): PlacedFurni | null {
    const key = tileKey(col, row);
    let foundStandable: PlacedFurni | null = null;
    for (const pf of this.placedFurni.values()) {
      const f = pf.data;
      if (this.getFurniFootprint(f.col, f.row, f.xdim, f.ydim, f.dir).includes(key)) {
        if (!f.canStand) return f;
        foundStandable = f;
      }
    }
    return foundStandable;
  }

  private findPlayerAtWorldPoint(wx: number, wy: number): RemotePlayerState | 'self' | null {
    const candidates: Array<{ y: number; x: number; target: RemotePlayerState | 'self' }> = [];
    for (const rp of this.remotePlayers.values()) {
      candidates.push({ x: rp.x, y: rp.y, target: rp.state });
    }
    candidates.push({ x: this.avatarX, y: this.avatarY, target: 'self' });
    candidates.sort((a, b) => b.y - a.y);

    for (const c of candidates) {
      if (Math.abs(wx - c.x) <= 22 && wy >= c.y - 128 && wy <= c.y + 14) {
        return c.target;
      }
    }
    return null;
  }

  private refreshHoveredPlayer(): void {
    if (
      this.screenState !== 'playing' ||
      this.paused ||
      this.buildMode ||
      this.furniDraft !== null ||
      this.panDrag?.active ||
      !this.lastPointerScreen
    ) {
      this.hoveredPlayerTarget = null;
    } else {
      const worldPt = this.cameras.main.getWorldPoint(
        this.lastPointerScreen.x,
        this.lastPointerScreen.y
      );
      this.hoveredPlayerTarget = this.findPlayerAtWorldPoint(worldPt.x, worldPt.y);
    }

    this.avatarNameTag?.classList.toggle(
      'visible',
      this.hoveredPlayerTarget === 'self' && this.avatarMenuTargetId !== 'self'
    );
    const hoveredRemoteId =
      this.hoveredPlayerTarget && this.hoveredPlayerTarget !== 'self'
        ? this.hoveredPlayerTarget.id
        : null;
    for (const rp of this.remotePlayers.values()) {
      rp.nameTag.classList.toggle(
        'visible',
        hoveredRemoteId === rp.state.id && this.avatarMenuTargetId !== rp.state.id
      );
    }
  }

  public getRemotePlayers(): RemotePlayerState[] {
    return Array.from(this.remotePlayers.values()).map((e) => e.state);
  }

  public upsertRemotePlayer(player: RemotePlayerState): void {
    if (!this.texturesReady) {
      const idx = this.pendingRemoteStates.findIndex((p) => p.id === player.id);
      if (idx >= 0) this.pendingRemoteStates[idx] = player;
      else this.pendingRemoteStates.push(player);
      return;
    }

    const existing = this.remotePlayers.get(player.id);
    if (existing) {
      const lookChanged =
        existing.state.habboUsername !== player.habboUsername ||
        existing.state.habboFigure !== player.habboFigure;
      existing.state = { ...player };
      this.setNameTooltipText(existing.nameTag, player.nickname || 'Guest');
      if (lookChanged) {
        this.preloadRemoteLook(existing);
      }
      this.syncRemoteAvatarVisual(existing, existing.segmentTarget !== null || existing.path.length > 0);
      return;
    }

    const worldPos = isoToWorld(player.col, player.row, this.originX, this.originY);
    const shadow = this.add.graphics();
    shadow.fillStyle(0x000000, 0.22);
    shadow.fillRect(-14, -4, 28, 8);
    shadow.fillRect(-10, -6, 20, 12);
    shadow.setPosition(Math.round(worldPos.x), Math.round(worldPos.y + 2));

    const sprite = this.add
      .image(Math.round(worldPos.x), Math.round(worldPos.y + 11), getIdleAvatarTextureKey(player.facing))
      .setScale(1)
      .setOrigin(0.5, 1);

    const nameTag = this.createNameTooltipDom(player.nickname || 'Guest');

    const typingBubble = this.createTypingIndicatorDom();
    typingBubble.classList.toggle('visible', Boolean(player.typing) && this.screenState === 'playing');

    const entity: RemotePlayerEntity = {
      state: { ...player },
      col: player.col,
      row: player.row,
      x: worldPos.x,
      y: worldPos.y,
      facing: player.facing,
      action: player.action || '',
      path: [],
      segmentStart: { col: player.col, row: player.row },
      segmentTarget: null,
      segmentProgress: 0,
      walkAnimTimer: 0,
      walkFrame: 0,
      danceTimer: 0,
      actionAnimTimer: 0,
      sprite,
      shadow,
      nameTag,
      typingBubble,
      typingDotsTimer: 0,
    };

    this.remotePlayers.set(player.id, entity);
    if (
      player.action &&
      hasHabboLook({ username: player.habboUsername, figure: player.habboFigure })
    ) {
      void ensureHabboActionSprite(
        this,
        { username: player.habboUsername || undefined, figure: player.habboFigure || undefined },
        player.facing,
        player.action
      ).then(() => {
        if (this.remotePlayers.has(player.id)) {
          this.syncRemoteAvatarVisual(entity, entity.segmentTarget !== null || entity.path.length > 0);
        }
      });
    }
    this.syncRemoteAvatarVisual(entity, false);
    this.preloadRemoteLook(entity);
  }

  private preloadRemoteLook(entity: RemotePlayerEntity): void {
    const look: HabboLookRef = {
      username: entity.state.habboUsername || undefined,
      figure: entity.state.habboFigure || undefined,
    };
    if (!hasHabboLook(look)) return;
    const expectedId = `${look.figure ?? ''}|${look.username ?? ''}`;
    void preloadHabboAvatarSprites(this, look, entity.facing, () => {
      const currentId = `${entity.state.habboFigure ?? ''}|${entity.state.habboUsername ?? ''}`;
      if (currentId === expectedId && this.remotePlayers.has(entity.state.id)) {
        this.syncRemoteAvatarVisual(entity, entity.segmentTarget !== null || entity.path.length > 0);
      }
    }).then((ok) => {
      if (!ok) return;
      const currentId = `${entity.state.habboFigure ?? ''}|${entity.state.habboUsername ?? ''}`;
      if (currentId === expectedId && this.remotePlayers.has(entity.state.id)) {
        this.syncRemoteAvatarVisual(entity, entity.segmentTarget !== null || entity.path.length > 0);
      }
    });
  }

  public removeRemotePlayer(id: string): void {
    this.pendingRemoteStates = this.pendingRemoteStates.filter((p) => p.id !== id);
    if (this.avatarMenuTargetId === id) {
      this.avatarMenuTargetId = null;
    }
    const entity = this.remotePlayers.get(id);
    if (!entity) return;
    this.destroyRemoteEntity(entity);
    this.remotePlayers.delete(id);
  }

  private destroyRemoteEntity(entity: RemotePlayerEntity): void {
    entity.domImg?.remove();
    entity.sprite.destroy();
    entity.shadow.destroy();
    entity.nameTag.remove();
    entity.typingBubble.remove();
  }

  public moveRemotePlayer(id: string, targetCol: number, targetRow: number, facing: FacingDir): void {
    const entity = this.remotePlayers.get(id);
    if (!entity) return;
    entity.state.col = targetCol;
    entity.state.row = targetRow;
    entity.state.facing = facing;

    const startTile: GridPos = entity.segmentTarget
      ? { col: entity.segmentTarget.col, row: entity.segmentTarget.row }
      : { col: Math.round(entity.col), row: Math.round(entity.row) };

    if (startTile.col === targetCol && startTile.row === targetRow) {
      entity.path = [];
      entity.facing = facing;
      this.syncRemoteAvatarVisual(entity, false);
      return;
    }

    const computed = findPathAStar(
      startTile,
      { col: targetCol, row: targetRow },
      this.blockedTiles,
      this.floorTiles
    );
    if (computed.length > 0) {
      entity.path = computed;
    } else {
      // Snap cleanly if path was blocked transiently
      entity.path = [];
      entity.segmentTarget = null;
      entity.col = targetCol;
      entity.row = targetRow;
      entity.facing = facing;
      const w = isoToWorld(targetCol, targetRow, this.originX, this.originY);
      entity.x = w.x;
      entity.y = w.y;
      this.syncRemoteAvatarVisual(entity, false);
    }
  }

  public setRemotePlayerTyping(id: string, typing: boolean): void {
    const entity = this.remotePlayers.get(id);
    if (!entity) return;
    entity.state.typing = typing;
    entity.typingBubble.classList.toggle('visible', typing && this.screenState === 'playing');
  }

  public setRemotePlayerAction(id: string, action: AvatarAction): void {
    const entity = this.remotePlayers.get(id);
    if (!entity) return;
    if (entity.action !== action) {
      entity.actionAnimTimer = 0;
      entity.danceTimer = 0;
    }
    entity.action = action;
    entity.state.action = action;
    const look: HabboLookRef = {
      username: entity.state.habboUsername || undefined,
      figure: entity.state.habboFigure || undefined,
    };
    if (
      hasHabboLook(look) &&
      (action === 'sit' || action === 'lay' || action === 'wav' || isHabboDanceAction(action))
    ) {
      void ensureHabboActionSprite(this, look, entity.facing, action).then(() => {
        if (this.remotePlayers.has(id)) {
          this.syncRemoteAvatarVisual(entity, entity.segmentTarget !== null || entity.path.length > 0);
        }
      });
    }
    this.syncRemoteAvatarVisual(entity, entity.segmentTarget !== null || entity.path.length > 0);
  }

  public receiveRemoteChat(msg: ChatMessageData): void {
    this.chatCount++;
    this.lastMessage = msg.text;

    const entity = msg.senderId ? this.remotePlayers.get(msg.senderId) : undefined;
    if (entity) {
      entity.state.typing = false;
      entity.typingBubble.classList.remove('visible');
      const look: HabboLookRef = {
        username: msg.habboUsername || entity.state.habboUsername || undefined,
        figure: msg.habboFigure || entity.state.habboFigure || undefined,
      };
      if (hasHabboLook(look)) {
        void preloadHabboAvatarSprites(this, look, entity.facing);
      }
      if (this.texturesReady) {
        const bubbleX = Math.round(entity.sprite.x || entity.x);
        const bubbleBaseY = Math.round(
          (entity.sprite.y || entity.y + 11) - this.getAvatarTopOffset(entity.sprite, entity.domImg)
        );
        this.pushChatBubble(msg, bubbleX, bubbleBaseY, look);
      }
    }
    this.onChatCallback?.(msg);
  }

  public getOnlineCount(): number {
    return 1 + this.remotePlayers.size;
  }

  public getStateSnapshot(): GameStateSnapshot {
    return {
      screen: this.screenState,
      score: this.tilesWalked,
      lives: 1,
      roomId: this.roomId,
      roomName: this.roomName,
      hasRights: this.hasRights,
      isOwner: this.isOwner,
      player: {
        col: Math.round(this.avatarCol),
        row: Math.round(this.avatarRow),
        facing: this.avatarFacing,
        action: this.avatarAction,
        moving: this.segmentTarget !== null || this.path.length > 0,
        pathLength: this.path.length + (this.segmentTarget ? 1 : 0),
        nickname: this.nickname,
        habboUsername: this.habboUsername,
        habboFigure: this.habboFigure,
      },
      avatarColors: { ...this.avatarColors },
      hoveredTile: this.hoveredTile ? { ...this.hoveredTile } : null,
      propsEnabled: this.propsEnabled,
      buildMode: this.buildMode,
      tileCount: this.floorTiles.size,
      furniCount: this.placedFurni.size,
      onlineCount: this.getOnlineCount(),
      muted: this.audio?.isMuted() ?? false,
      chatCount: this.chatCount,
      lastMessage: this.lastMessage,
    };
  }

  public stepSimulation(dtSec: number): void {
    if (this.paused) return;
    const clampedDt = Math.min(dtSec, 0.05);

    this.updateDirectionalInputs(clampedDt);
    this.updateAvatarMovement(clampedDt);
    this.updateRemotePlayers(clampedDt);
    this.refreshHoveredPlayer();
    this.updateDestinationMarker(clampedDt);
    this.updateTypingIndicator(clampedDt);
    this.updateSpeechBubbles(clampedDt);
  }

  public update(_time: number, delta: number): void {
    this.stepSimulation(delta / 1000);
  }

  private rebuildRoomArchitecture(): void {
    this.floorGfx.clear();
    for (const layer of this.wallLayers) {
      layer.destroy();
    }
    this.wallLayers = [];

    // Parse and sort all floor tiles back-to-front by isometric depth (col + row)
    const tiles: GridPos[] = [];
    for (const key of this.floorTiles) {
      tiles.push(parseTileKey(key));
    }
    tiles.sort((a, b) => a.col + a.row - (b.col + b.row) || a.col - b.col);

    // Keep the classic recessed doorway at (-1, DOOR_ROW) whenever its immediate doorway alcove is intact
    const doorwayIntact =
      this.floorTiles.has(tileKey(-1, DOOR_ROW)) &&
      this.floorTiles.has(tileKey(0, DOOR_ROW)) &&
      !this.floorTiles.has(tileKey(-1, DOOR_ROW - 1)) &&
      !this.floorTiles.has(tileKey(-1, DOOR_ROW + 1)) &&
      !this.floorTiles.has(tileKey(-2, DOOR_ROW));

    const baseFloor = parseHexColor(this.floorColor, PALETTE.floorFill);
    const floorGridCol = scaleHexColor(baseFloor, 0.92);
    const floorSideL = scaleHexColor(baseFloor, 0.85);
    const floorSideR = scaleHexColor(baseFloor, 0.72);
    const floorCornerCol = scaleHexColor(baseFloor, 0.56);

    // --- 1. Floor tiles & exposed 3D slab edges (drawn back-to-front so front tiles cleanly overlap rear corners) ---
    for (const { col, row } of tiles) {
      const pts = tileDiamond(col, row, this.originX, this.originY);

      this.floorGfx.fillStyle(baseFloor, 1);
      this.floorGfx.beginPath();
      this.floorGfx.moveTo(pts[0][0], pts[0][1]);
      this.floorGfx.lineTo(pts[1][0], pts[1][1]);
      this.floorGfx.lineTo(pts[2][0], pts[2][1]);
      this.floorGfx.lineTo(pts[3][0], pts[3][1]);
      this.floorGfx.closePath();
      this.floorGfx.fillPath();

      this.floorGfx.lineStyle(1, floorGridCol, 1);
      this.floorGfx.strokePath();

      // Skip slab edges on the recessed doorway floor tile when the doorway wall frames it
      if (doorwayIntact && col === -1 && row === DOOR_ROW) {
        continue;
      }

      const missingFrontLeft = !this.floorTiles.has(tileKey(col, row + 1));
      const missingFrontRight = !this.floorTiles.has(tileKey(col + 1, row));

      if (missingFrontLeft) {
        this.floorGfx.fillStyle(floorSideL, 1);
        this.floorGfx.beginPath();
        this.floorGfx.moveTo(pts[3][0], pts[3][1]);
        this.floorGfx.lineTo(pts[2][0], pts[2][1]);
        this.floorGfx.lineTo(pts[2][0], pts[2][1] + FLOOR_THICKNESS);
        this.floorGfx.lineTo(pts[3][0], pts[3][1] + FLOOR_THICKNESS);
        this.floorGfx.closePath();
        this.floorGfx.fillPath();
      }

      if (missingFrontRight) {
        this.floorGfx.fillStyle(floorSideR, 1);
        this.floorGfx.beginPath();
        this.floorGfx.moveTo(pts[2][0], pts[2][1]);
        this.floorGfx.lineTo(pts[1][0], pts[1][1]);
        this.floorGfx.lineTo(pts[1][0], pts[1][1] + FLOOR_THICKNESS);
        this.floorGfx.lineTo(pts[2][0], pts[2][1] + FLOOR_THICKNESS);
        this.floorGfx.closePath();
        this.floorGfx.fillPath();
      }

      if (missingFrontLeft && missingFrontRight) {
        this.floorGfx.lineStyle(1, floorCornerCol, 1);
        this.floorGfx.lineBetween(pts[2][0], pts[2][1], pts[2][0], pts[2][1] + FLOOR_THICKNESS);
      }
    }

    const baseWall = parseHexColor(this.wallColor, PALETTE.wallRightFace);
    const wallTopCapCol = scaleHexColor(baseWall, 0.65);
    const wallLeftCol = scaleHexColor(baseWall, 0.84);
    const wallRightCol = baseWall;
    const wallEndLeftCol = scaleHexColor(baseWall, 0.72);
    const wallEndRightCol = scaleHexColor(baseWall, 0.62);
    const wallLineCol = scaleHexColor(baseWall, 0.75);

    // --- 2. Dynamic depth-sorted back-left & back-right walls ---
    const wallLayerMap = new Map<number, Phaser.GameObjects.Graphics>();
    const getWallLayer = (depth: number): Phaser.GameObjects.Graphics => {
      let gfx = wallLayerMap.get(depth);
      if (!gfx) {
        gfx = this.add.graphics().setDepth(depth);
        wallLayerMap.set(depth, gfx);
        this.wallLayers.push(gfx);
      }
      return gfx;
    };

    const rCapDx = WALL_THICKNESS;
    const rCapDy = -WALL_THICKNESS / 2;
    const lCapDx = -WALL_THICKNESS;
    const lCapDy = -WALL_THICKNESS / 2;
    const doorOpeningH = 74;

    for (const { col, row } of tiles) {
      if (doorwayIntact && col === -1 && row === DOOR_ROW) {
        continue;
      }

      const pts = tileDiamond(col, row, this.originX, this.originY);
      const isDoorwayTile = doorwayIntact && col === 0 && row === DOOR_ROW;

      // Only place back-right wall on clean outer back perimeter (never as a floating pillar in front of room floor)
      let hasTileBehindInCol = false;
      for (const other of tiles) {
        if (other.col === col && other.row < row) {
          hasTileBehindInCol = true;
          break;
        }
      }
      const hasBackRight =
        !this.floorTiles.has(tileKey(col, row - 1)) &&
        !hasTileBehindInCol &&
        !this.floorTiles.has(tileKey(col - 1, row - 2)) &&
        !this.floorTiles.has(tileKey(col - 2, row - 2)) &&
        !(this.floorTiles.has(tileKey(col - 1, row - 1)) && !this.floorTiles.has(tileKey(col + 1, row)));

      // Only place back-left wall on clean outer back perimeter (never as a front-edge notch tab)
      let hasTileBehindInRow = false;
      for (const other of tiles) {
        if (doorwayIntact && other.col === -1 && other.row === DOOR_ROW) continue;
        if (other.row === row && other.col < col) {
          hasTileBehindInRow = true;
          break;
        }
      }
      const hasBackLeft =
        isDoorwayTile ||
        (!this.floorTiles.has(tileKey(col - 1, row)) &&
          !hasTileBehindInRow &&
          !this.floorTiles.has(tileKey(col - 2, row - 1)) &&
          !this.floorTiles.has(tileKey(col - 2, row - 2)) &&
          !(this.floorTiles.has(tileKey(col - 1, row - 1)) && !this.floorTiles.has(tileKey(col, row + 1))));

      if (!hasBackRight && !hasBackLeft) continue;

      const wallDepth = 1000 + (col + row) * 10 - 5;
      const g = getWallLayer(wallDepth);

      // Back-right wall segment along top -> right edge (pts[0] -> pts[1])
      if (hasBackRight) {
        const p0 = pts[0];
        const p1 = pts[1];

        g.fillStyle(wallRightCol, 1);
        g.beginPath();
        g.moveTo(p0[0], p0[1]);
        g.lineTo(p1[0], p1[1]);
        g.lineTo(p1[0], p1[1] - WALL_HEIGHT);
        g.lineTo(p0[0], p0[1] - WALL_HEIGHT);
        g.closePath();
        g.fillPath();

        // Top cap
        g.fillStyle(wallTopCapCol, 1);
        g.beginPath();
        g.moveTo(p0[0], p0[1] - WALL_HEIGHT);
        g.lineTo(p1[0], p1[1] - WALL_HEIGHT);
        g.lineTo(p1[0] + rCapDx, p1[1] - WALL_HEIGHT + rCapDy);
        g.lineTo(p0[0] + rCapDx, p0[1] - WALL_HEIGHT + rCapDy);
        g.closePath();
        g.fillPath();

        // Right endcap when this wall terminates at an open outer edge
        if (
          !this.floorTiles.has(tileKey(col + 1, row)) &&
          !this.floorTiles.has(tileKey(col + 1, row - 1))
        ) {
          g.fillStyle(wallEndRightCol, 1);
          g.beginPath();
          g.moveTo(p1[0], p1[1] - WALL_HEIGHT);
          g.lineTo(p1[0] + rCapDx, p1[1] - WALL_HEIGHT + rCapDy);
          g.lineTo(p1[0] + rCapDx, p1[1] + FLOOR_THICKNESS + rCapDy);
          g.lineTo(p1[0], p1[1] + FLOOR_THICKNESS);
          g.closePath();
          g.fillPath();
        }
      }

      // Back-left wall segment along top -> left edge (pts[0] -> pts[3])
      if (hasBackLeft) {
        const p0 = pts[0];
        const p3 = pts[3];

        if (isDoorwayTile) {
          // Dark doorway recess behind the doorway floor tile (-1, DOOR_ROW)
          const recessGfx = getWallLayer(1000 + (-1 + DOOR_ROW) * 10 - 5);
          recessGfx.fillStyle(PALETTE.doorDark, 1);
          recessGfx.beginPath();
          recessGfx.moveTo(p0[0], p0[1]);
          recessGfx.lineTo(p3[0], p3[1]);
          recessGfx.lineTo(p3[0], p3[1] - doorOpeningH);
          recessGfx.lineTo(p0[0], p0[1] - doorOpeningH);
          recessGfx.closePath();
          recessGfx.fillPath();

          // Lintel above doorway opening
          g.fillStyle(wallLeftCol, 1);
          g.beginPath();
          g.moveTo(p0[0], p0[1] - doorOpeningH);
          g.lineTo(p3[0], p3[1] - doorOpeningH);
          g.lineTo(p3[0], p3[1] - WALL_HEIGHT);
          g.lineTo(p0[0], p0[1] - WALL_HEIGHT);
          g.closePath();
          g.fillPath();
        } else {
          g.fillStyle(wallLeftCol, 1);
          g.beginPath();
          g.moveTo(p0[0], p0[1]);
          g.lineTo(p3[0], p3[1]);
          g.lineTo(p3[0], p3[1] - WALL_HEIGHT);
          g.lineTo(p0[0], p0[1] - WALL_HEIGHT);
          g.closePath();
          g.fillPath();
        }

        // Top cap
        g.fillStyle(wallTopCapCol, 1);
        g.beginPath();
        g.moveTo(p0[0], p0[1] - WALL_HEIGHT);
        g.lineTo(p3[0], p3[1] - WALL_HEIGHT);
        g.lineTo(p3[0] + lCapDx, p3[1] - WALL_HEIGHT + lCapDy);
        g.lineTo(p0[0] + lCapDx, p0[1] - WALL_HEIGHT + lCapDy);
        g.closePath();
        g.fillPath();

        // Left endcap when this wall terminates at an open outer edge
        if (
          !this.floorTiles.has(tileKey(col, row + 1)) &&
          !this.floorTiles.has(tileKey(col - 1, row + 1))
        ) {
          g.fillStyle(wallEndLeftCol, 1);
          g.beginPath();
          g.moveTo(p3[0], p3[1] - WALL_HEIGHT);
          g.lineTo(p3[0] + lCapDx, p3[1] - WALL_HEIGHT + lCapDy);
          g.lineTo(p3[0] + lCapDx, p3[1] + FLOOR_THICKNESS + lCapDy);
          g.lineTo(p3[0], p3[1] + FLOOR_THICKNESS);
          g.closePath();
          g.fillPath();
        }
      }

      // Inner corner cap diamond + crisp vertical corner seam where back-left & back-right meet
      if (hasBackRight && hasBackLeft) {
        const p0 = pts[0];
        const topY = p0[1] - WALL_HEIGHT;
        g.fillStyle(wallTopCapCol, 1);
        g.beginPath();
        g.moveTo(p0[0], topY);
        g.lineTo(p0[0] + lCapDx, topY + lCapDy);
        g.lineTo(p0[0], topY - WALL_THICKNESS);
        g.lineTo(p0[0] + rCapDx, topY + rCapDy);
        g.closePath();
        g.fillPath();

        g.lineStyle(1, wallLineCol, 0.7);
        g.lineBetween(p0[0], p0[1], p0[0], topY);
      }
    }
  }

  private createLoftProps(): void {
    for (const prop of DEFAULT_LOFT_PROPS) {
      const pos = isoToWorld(prop.col, prop.row, this.originX, this.originY);
      const sprite = this.add
        .image(pos.x, pos.y + 10, `prop_${prop.kind}`)
        .setOrigin(0.5, 0.86)
        .setDepth(1000 + (prop.col + prop.row) * 10);
      sprite.setVisible(false);
      this.propSprites.push(sprite);
    }
  }

  private createNameTooltipDom(label: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = 'habbo-name-tooltip';

    const textSpan = document.createElement('span');
    textSpan.className = 'habbo-name-tooltip-text';
    textSpan.textContent = label;

    const tip = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    tip.setAttribute('class', 'habbo-name-tooltip-tip');
    tip.setAttribute('viewBox', '0 0 10 6');
    tip.innerHTML =
      '<polygon points="0,0 10,0 5,5" fill="#12141a"/><polyline points="0.5,0 5,5 9.5,0" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1" stroke-linejoin="round"/>';

    el.append(textSpan, tip);
    el.dataset.z = '10';
    const layer = document.getElementById('room-labels-layer') ?? document.body;
    layer.appendChild(el);
    return el;
  }

  private setNameTooltipText(el: HTMLDivElement | undefined, text: string): void {
    if (!el) return;
    const span = el.querySelector('.habbo-name-tooltip-text');
    if (span) {
      span.textContent = text;
    } else {
      el.textContent = text;
    }
  }

  private createTypingIndicatorDom(): HTMLDivElement {
    const el = document.createElement('div');
    el.className = 'habbo-typing-bubble';

    const dots = document.createElement('span');
    dots.className = 'habbo-typing-dots';
    dots.textContent = '...';

    const tail = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    tail.setAttribute('class', 'habbo-typing-bubble-tail');
    tail.setAttribute('viewBox', '0 0 8 5');
    tail.innerHTML =
      '<polygon points="1,0 7,0 2,4.5" fill="#ffffff"/><polyline points="1,0 2,4.5 7,0" fill="none" stroke="#2a2b30" stroke-width="1.3" stroke-linejoin="round"/>';

    el.append(dots, tail);
    const layer = document.getElementById('room-labels-layer') ?? document.body;
    layer.appendChild(el);
    return el;
  }

  private worldToScreen(worldX: number, worldY: number): { x: number; y: number; zoom: number } {
    const cam = this.cameras.main;
    const zoom = cam?.zoom || 1;
    const screenX = (worldX - (cam?.scrollX ?? 0)) * zoom + ((cam?.width ?? 0) * (1 - zoom)) / 2;
    const screenY = (worldY - (cam?.scrollY ?? 0)) * zoom + ((cam?.height ?? 0) * (1 - zoom)) / 2;
    return { x: Math.round(screenX), y: Math.round(screenY), zoom };
  }

  private positionNameTooltip(el: HTMLDivElement | undefined, worldX: number, worldTopY: number): void {
    if (!el) return;
    const pt = this.worldToScreen(worldX, worldTopY);
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    el.style.left = `${Math.round(pt.x - w / 2)}px`;
    el.style.top = `${Math.round(pt.y - h - 5)}px`;
  }

  private positionTypingBubble(el: HTMLDivElement | undefined, worldX: number, worldY: number): void {
    if (!el) return;
    const pt = this.worldToScreen(worldX, worldY);
    const h = el.offsetHeight;
    el.style.left = `${Math.round(pt.x)}px`;
    el.style.top = `${Math.round(pt.y - h)}px`;
  }

  private emitAvatarMenuAnchor(): void {
    if (!this.texturesReady || this.screenState !== 'playing') return;
    const targetId = this.avatarMenuTargetId;
    if (!targetId) return;
    if (targetId === 'self') {
      const pt = this.worldToScreen(this.lastLocalWorldAnchor.x, this.lastLocalWorldAnchor.y);
      this.realtimeHooks.onAvatarMenuAnchor?.('self', pt.x, pt.y);
      return;
    }
    const entity = this.remotePlayers.get(targetId);
    if (!entity) return;
    const topOffset = this.getAvatarTopOffset(entity.sprite, entity.domImg);
    const pt = this.worldToScreen(Math.round(entity.sprite.x), Math.round(entity.sprite.y - topOffset));
    this.realtimeHooks.onAvatarMenuAnchor?.(targetId, pt.x, pt.y);
  }

  private refreshAvatarPortraitDataUrl(): void {
    try {
      const tex = this.textures.get('avatar_portrait');
      const src = tex?.getSourceImage() as HTMLCanvasElement | HTMLImageElement | undefined;
      if (src && 'toDataURL' in src && typeof src.toDataURL === 'function') {
        this.avatarPortraitDataUrl = src.toDataURL('image/png');
      }
    } catch {
      // Ignore canvas readback errors
    }
  }

  private getAvatarTopOffset(
    sprite?: Phaser.GameObjects.Image,
    domImg?: HTMLImageElement | null
  ): number {
    const texH = sprite && sprite.visible ? sprite.displayHeight : 0;
    const domH = domImg && domImg.style.display !== 'none' ? domImg.naturalHeight || 110 : 0;
    const h = Math.max(texH, domH, 110);
    return h > 110 ? Math.round(h - 2) : 102;
  }

  private clearAllSpeechBubbles(): void {
    for (const b of this.activeBubbles) {
      b.domEl.remove();
    }
    this.activeBubbles = [];
    this.bubbleFloatTimer = 0;
  }

  private createSpeechBubbleDom(data: ChatMessageData, look: HabboLookRef): HTMLDivElement {
    const isShout = data.mode === 'shout';
    const isWhisper = data.mode === 'whisper';

    const el = document.createElement('div');
    el.className = `habbo-speech-bubble${isShout ? ' shout' : isWhisper ? ' whisper' : ''}`;

    const portraitWrap = document.createElement('div');
    portraitWrap.className = 'habbo-bubble-portrait';
    const img = document.createElement('img');
    img.alt = '';
    if (hasHabboLook(look)) {
      img.src = toLocalHabboProxyUrl(buildHabboHeadUrl(look));
    } else if (this.avatarPortraitDataUrl) {
      img.src = this.avatarPortraitDataUrl;
    }
    portraitWrap.appendChild(img);

    const body = document.createElement('div');
    body.className = 'habbo-bubble-body';
    const senderSpan = document.createElement('span');
    senderSpan.className = 'habbo-bubble-sender';
    senderSpan.textContent =
      isWhisper && data.whisperTo
        ? `${data.sender} (whisper to ${data.whisperTo}):`
        : `${data.sender}:`;

    const textSpan = document.createElement('span');
    textSpan.className = 'habbo-bubble-text';
    textSpan.textContent = data.text;
    body.append(senderSpan, textSpan);

    const fillHex = isWhisper ? '#d9dbe2' : isShout ? '#f6f3de' : '#e8e9ec';
    const strokeHex = isWhisper ? '#6f7382' : isShout ? '#262312' : '#3b3b3b';
    const strokeW = isShout ? '1.5' : '1';
    const tail = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    tail.setAttribute('class', 'habbo-bubble-tail');
    tail.setAttribute('viewBox', '0 0 10 6');
    tail.innerHTML = `<polygon points="0,0 10,0 5,5" fill="${fillHex}"/><polyline points="0.5,0 5,5 9.5,0" fill="none" stroke="${strokeHex}" stroke-width="${strokeW}" stroke-linejoin="round"/>`;

    el.append(portraitWrap, body, tail);

    const layer = document.getElementById('chat-bubbles-layer') ?? document.body;
    layer.appendChild(el);
    return el;
  }

  private positionSpeechBubble(b: ActiveBubble): number {
    const pt = this.worldToScreen(b.spawnX, Math.round(b.spawnBaseY + b.currentOffsetY));
    const w = b.domEl.offsetWidth;
    const h = b.domEl.offsetHeight;
    const left = Math.round(pt.x - w / 2);
    const top = Math.round(pt.y - h);
    b.domEl.style.left = `${left}px`;
    b.domEl.style.top = `${top}px`;
    return pt.y;
  }

  private computeRoomBounds(): void {
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;

    for (const key of this.floorTiles) {
      const { col, row } = parseTileKey(key);
      const pts = tileDiamond(col, row, this.originX, this.originY);
      if (pts[3][0] < minX) minX = pts[3][0];
      if (pts[1][0] > maxX) maxX = pts[1][0];
      if (pts[0][1] < minY) minY = pts[0][1];
      if (pts[2][1] > maxY) maxY = pts[2][1];
    }

    if (!Number.isFinite(minX)) {
      minX = -32;
      maxX = 32;
      minY = -16;
      maxY = 16;
    }

    this.roomMinX = minX - WALL_THICKNESS - 18;
    this.roomMaxX = maxX + WALL_THICKNESS + 18;
    this.roomMinY = minY - WALL_HEIGHT - WALL_THICKNESS - 34;
    this.roomMaxY = maxY + FLOOR_THICKNESS + 24;

    this.roomWorldW = this.roomMaxX - this.roomMinX;
    this.roomWorldH = this.roomMaxY - this.roomMinY;
    this.roomCenterX = (this.roomMinX + this.roomMaxX) / 2;
    this.roomCenterY = (this.roomMinY + this.roomMaxY) / 2;
  }

  private updateCameraFraming(viewW: number, viewH: number): void {
    const cam = this.cameras.main;
    if (!cam) return;

    // Keep exact 1:1 native pixel scale so 64x110 pixel-art sprites are never resized or distorted
    cam.setZoom(1);
    cam.setRoundPixels(true);
    this.updateCameraScroll(viewW, viewH);
  }

  private updateCameraScroll(viewW = this.scale.width, viewH = this.scale.height): void {
    const cam = this.cameras.main;
    if (!cam) return;

    const sidebarW =
      this.screenState === 'playing' && viewW > 760 ? Math.min(this.sidebarInset, Math.max(0, viewW - 220)) : 0;
    const effW = Math.max(1, viewW - sidebarW);
    const sidebarOffset = sidebarW / 2;

    let baseX = this.roomCenterX;
    if (effW < this.roomWorldW) {
      const halfW = effW / 2;
      baseX = Phaser.Math.Clamp(this.avatarX, this.roomMinX + halfW, this.roomMaxX - halfW);
    }

    let baseY = this.roomCenterY + 12;
    if (viewH < this.roomWorldH + 108) {
      const halfH = viewH / 2;
      baseY = Phaser.Math.Clamp(this.avatarY - 20, this.roomMinY + halfH - 44, this.roomMaxY - halfH + 64);
    }

    const clampedX = Phaser.Math.Clamp(baseX + this.cameraPanX, this.roomMinX - 80, this.roomMaxX + 80);
    const clampedY = Phaser.Math.Clamp(baseY + this.cameraPanY, this.roomMinY - 80, this.roomMaxY + 80);
    this.cameraPanX = clampedX - baseX;
    this.cameraPanY = clampedY - baseY;

    // Snap camera scroll to exact integer pixels to prevent subpixel shimmering
    cam.setScroll(
      Math.round(clampedX - (viewW / 2 + sidebarOffset)),
      Math.round(clampedY - viewH / 2)
    );

    if (this.texturesReady) {
      for (const b of this.activeBubbles) {
        this.positionSpeechBubble(b);
      }
      this.emitAvatarMenuAnchor();
    }
  }

  private handleSceneClick(pointer: Phaser.Input.Pointer, button: number): void {
    if (this.furniDraft) {
      if (button === 2) {
        this.cancelFurniPlacement();
        return;
      }
      const worldPt = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      const iso = worldToIso(worldPt.x, worldPt.y, this.originX, this.originY);
      if (this.canPlaceDraftAt(iso.col, iso.row)) {
        if (this.furniDraft.moveFurniId) {
          this.realtimeHooks.onFurniMove?.(
            this.furniDraft.moveFurniId,
            iso.col,
            iso.row,
            this.furniDraft.dir
          );
        } else {
          this.realtimeHooks.onFurniPlace?.(this.furniDraft, iso.col, iso.row);
        }
        this.audio?.playClick();
        this.cancelFurniPlacement();
      } else {
        this.realtimeHooks.onToast?.('Cannot place furni on that spot.');
      }
      return;
    }

    if (button === 2) return;
    const worldPt = this.cameras.main.getWorldPoint(pointer.x, pointer.y);

    // 1. Check if clicking a remote player or local avatar (Habbo Infostand)
    const hitPlayer = this.findPlayerAtWorldPoint(worldPt.x, worldPt.y);
    if (hitPlayer !== null) {
      this.selectFurni(null);
      this.realtimeHooks.onSelectPlayer?.(hitPlayer);
      this.audio?.playClick();
      return;
    }

    // 2. Check if clicking a placed furni item
    const iso = worldToIso(worldPt.x, worldPt.y, this.originX, this.originY);
    const hitFurni = this.findFurniAtTile(iso.col, iso.row);
    if (hitFurni) {
      this.realtimeHooks.onSelectPlayer?.(null);
      if (this.selectedFurniId === hitFurni.id) {
        if (hitFurni.canSit || hitFurni.canLay) {
          this.walkTo(hitFurni.col, hitFurni.row, true);
        } else {
          this.realtimeHooks.onFurniState?.(hitFurni.id);
        }
      } else {
        this.selectFurni(hitFurni.id);
        if (!this.hasRights && (hitFurni.canSit || hitFurni.canLay)) {
          this.walkTo(hitFurni.col, hitFurni.row, true);
        }
        this.audio?.playClick();
      }
      return;
    }

    this.selectFurni(null);
    this.realtimeHooks.onSelectPlayer?.(null);
    this.handlePointerMove(pointer);
    if (this.hoveredTile) {
      this.walkTo(this.hoveredTile.col, this.hoveredTile.row, true);
    }
  }

  private handlePointerMove(pointer: Phaser.Input.Pointer): void {
    const worldPt = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const iso = worldToIso(worldPt.x, worldPt.y, this.originX, this.originY);

    if (this.furniDraft) {
      const changed =
        !this.hoveredTile ||
        this.hoveredTile.col !== iso.col ||
        this.hoveredTile.row !== iso.row;
      this.hoveredTile = iso;
      if (changed) {
        this.drawFurniPlacementGhost(iso.col, iso.row);
      }
      return;
    }

    if (this.buildMode) {
      const shiftHeld = Boolean((pointer.event as MouseEvent | PointerEvent | undefined)?.shiftKey);
      const canAdd = isExpandableTile(iso.col, iso.row, this.floorTiles);
      const canRemove = this.canRemoveTile(iso.col, iso.row);

      if (canAdd) {
        const changed =
          !this.hoveredTile ||
          this.hoveredTile.col !== iso.col ||
          this.hoveredTile.row !== iso.row;
        this.hoveredTile = iso;
        if (changed) this.audio?.playHover();
        this.drawBuildHoverPreview(iso.col, iso.row, 'add');
      } else if (canRemove) {
        this.hoveredTile = iso;
        this.drawBuildHoverPreview(iso.col, iso.row, shiftHeld ? 'remove' : 'existing');
      } else if (this.hoveredTile !== null) {
        this.hoveredTile = null;
        this.hoverGfx.clear();
      }
      return;
    }

    if (isWalkable(iso.col, iso.row, this.blockedTiles, this.floorTiles)) {
      const changed =
        !this.hoveredTile ||
        this.hoveredTile.col !== iso.col ||
        this.hoveredTile.row !== iso.row;
      this.hoveredTile = iso;
      if (changed) {
        this.audio?.playHover();
        this.drawHoverGuidanceTile(iso.col, iso.row);
      }
    } else if (this.hoveredTile !== null) {
      this.hoveredTile = null;
      this.hoverGfx.clear();
    }
  }

  private drawBuildHoverPreview(col: number, row: number, kind: 'add' | 'remove' | 'existing'): void {
    this.hoverGfx.clear();
    const pts = tileDiamond(col, row, this.originX, this.originY);
    const cx = (pts[0][0] + pts[2][0]) / 2;
    const cy = (pts[0][1] + pts[2][1]) / 2;

    if (kind === 'add') {
      this.hoverGfx.fillStyle(PALETTE.buildAddFill, 0.3);
      this.hoverGfx.beginPath();
      this.hoverGfx.moveTo(pts[0][0], pts[0][1]);
      this.hoverGfx.lineTo(pts[1][0], pts[1][1]);
      this.hoverGfx.lineTo(pts[2][0], pts[2][1]);
      this.hoverGfx.lineTo(pts[3][0], pts[3][1]);
      this.hoverGfx.closePath();
      this.hoverGfx.fillPath();

      this.hoverGfx.lineStyle(2, PALETTE.buildAddStroke, 0.95);
      this.hoverGfx.strokePath();

      // Subtle crisp pixel "+" marker at center of preview tile
      this.hoverGfx.lineStyle(2, PALETTE.buildAddStroke, 0.95);
      this.hoverGfx.lineBetween(cx - 5, cy, cx + 5, cy);
      this.hoverGfx.lineBetween(cx, cy - 3, cx, cy + 3);
    } else if (kind === 'remove') {
      this.hoverGfx.fillStyle(PALETTE.buildRemoveFill, 0.34);
      this.hoverGfx.beginPath();
      this.hoverGfx.moveTo(pts[0][0], pts[0][1]);
      this.hoverGfx.lineTo(pts[1][0], pts[1][1]);
      this.hoverGfx.lineTo(pts[2][0], pts[2][1]);
      this.hoverGfx.lineTo(pts[3][0], pts[3][1]);
      this.hoverGfx.closePath();
      this.hoverGfx.fillPath();

      this.hoverGfx.lineStyle(2, PALETTE.buildRemoveStroke, 0.95);
      this.hoverGfx.strokePath();

      // Crisp "-" marker for removal preview
      this.hoverGfx.lineStyle(2, PALETTE.buildRemoveStroke, 0.95);
      this.hoverGfx.lineBetween(cx - 5, cy, cx + 5, cy);
    } else {
      // Subtle muted outline on existing removable tiles in build mode
      this.hoverGfx.lineStyle(1, 0xffffff, 0.42);
      this.hoverGfx.beginPath();
      this.hoverGfx.moveTo(pts[0][0], pts[0][1]);
      this.hoverGfx.lineTo(pts[1][0], pts[1][1]);
      this.hoverGfx.lineTo(pts[2][0], pts[2][1]);
      this.hoverGfx.lineTo(pts[3][0], pts[3][1]);
      this.hoverGfx.closePath();
      this.hoverGfx.strokePath();
    }
  }

  private drawHoverGuidanceTile(col: number, row: number): void {
    this.hoverGfx.clear();
    const pts = tileDiamond(col, row, this.originX, this.originY);

    // Subtle translucent white highlight over the hovered tile
    this.hoverGfx.fillStyle(PALETTE.hoverFill, 0.24);
    this.hoverGfx.beginPath();
    this.hoverGfx.moveTo(pts[0][0], pts[0][1]);
    this.hoverGfx.lineTo(pts[1][0], pts[1][1]);
    this.hoverGfx.lineTo(pts[2][0], pts[2][1]);
    this.hoverGfx.lineTo(pts[3][0], pts[3][1]);
    this.hoverGfx.closePath();
    this.hoverGfx.fillPath();

    // Crisp bright white isometric guidance tile outline
    this.hoverGfx.lineStyle(2, PALETTE.hoverStroke, 0.96);
    this.hoverGfx.strokePath();

    // Subtle inner crisp white inset diamond for retro pixel polish
    const cx = (pts[0][0] + pts[2][0]) / 2;
    const cy = (pts[0][1] + pts[2][1]) / 2;
    const hw = TILE_W / 2 - 4;
    const hh = TILE_H / 2 - 2;
    this.hoverGfx.lineStyle(1, PALETTE.hoverStroke, 0.55);
    this.hoverGfx.beginPath();
    this.hoverGfx.moveTo(cx, cy - hh);
    this.hoverGfx.lineTo(cx + hw, cy);
    this.hoverGfx.lineTo(cx, cy + hh);
    this.hoverGfx.lineTo(cx - hw, cy);
    this.hoverGfx.closePath();
    this.hoverGfx.strokePath();
  }

  private updateDirectionalInputs(dt: number): void {
    if (this.screenState !== 'playing' || this.isInputFocused) return;
    if (this.keyMoveCooldown > 0) {
      this.keyMoveCooldown -= dt;
      return;
    }

    let dc = 0;
    let dr = 0;

    if (this.keys) {
      if (this.keys.right.isDown || this.keys.d.isDown) dc += 1;
      if (this.keys.left.isDown || this.keys.a.isDown) dc -= 1;
      if (this.keys.down.isDown || this.keys.s.isDown) dr += 1;
      if (this.keys.up.isDown || this.keys.w.isDown) dr -= 1;
    }

    // Hardware gamepad support (left stick / D-pad)
    if (dc === 0 && dr === 0 && typeof navigator !== 'undefined' && navigator.getGamepads) {
      const pads = navigator.getGamepads();
      for (const pad of pads) {
        if (!pad) continue;
        const ax = pad.axes[0] ?? 0;
        const ay = pad.axes[1] ?? 0;
        if (ax > 0.45 || pad.buttons[15]?.pressed) dc += 1;
        else if (ax < -0.45 || pad.buttons[14]?.pressed) dc -= 1;
        if (ay > 0.45 || pad.buttons[13]?.pressed) dr += 1;
        else if (ay < -0.45 || pad.buttons[12]?.pressed) dr -= 1;
        if (dc !== 0 || dr !== 0) break;
      }
    }

    if (dc !== 0 || dr !== 0) {
      const curCol = Math.round(this.avatarCol);
      const curRow = Math.round(this.avatarRow);
      const nextCol = curCol + dc;
      const nextRow = curRow + dr;
      if (this.walkTo(nextCol, nextRow, false)) {
        this.keyMoveCooldown = 0.22;
      }
    }
  }

  private updateAvatarMovement(dt: number): void {
    // Tiles per second
    const baseSpeed = 3.2;

    if (!this.segmentTarget && this.path.length > 0) {
      this.segmentStart = {
        col: Math.round(this.avatarCol),
        row: Math.round(this.avatarRow),
      };
      this.segmentTarget = this.path.shift() ?? null;
      this.segmentProgress = 0;
      this.stepSoundTriggered = false;
      if (this.segmentTarget) {
        const nextFacing = deltaToFacing(
          this.segmentTarget.col - this.segmentStart.col,
          this.segmentTarget.row - this.segmentStart.row
        );
        if (nextFacing !== this.avatarFacing) {
          this.avatarFacing = nextFacing;
          this.walkFrame = 0;
          this.walkAnimTimer = 0;
        }
      }
    }

    if (this.segmentTarget) {
      const dc = this.segmentTarget.col - this.segmentStart.col;
      const dr = this.segmentTarget.row - this.segmentStart.row;
      const dist = Math.hypot(dc, dr) || 1;

      this.segmentProgress += (baseSpeed / dist) * dt;

      if (!this.stepSoundTriggered && this.segmentProgress >= 0.45) {
        this.stepSoundTriggered = true;
        this.audio?.playStep();
      }

      if (this.segmentProgress >= 1) {
        this.avatarCol = this.segmentTarget.col;
        this.avatarRow = this.segmentTarget.row;
        this.tilesWalked++;
        this.segmentTarget = null;
        this.segmentProgress = 0;
      } else {
        this.avatarCol = Phaser.Math.Linear(
          this.segmentStart.col,
          this.segmentTarget.col,
          this.segmentProgress
        );
        this.avatarRow = Phaser.Math.Linear(
          this.segmentStart.row,
          this.segmentTarget.row,
          this.segmentProgress
        );
      }

      // Advance walk animation frame in exact sequence order (4-frame cycle for Habbo, 5-frame for SE default, 2-frame for others)
      const isHabbo = hasHabboLook(this.getLocalLook());
      const frameCount = isHabbo ? HABBO_WALK_FRAME_COUNT : getWalkAvatarFrameCount(this.avatarFacing);
      const frameDuration = isHabbo ? 0.11 : hasCustomWalkSequence(this.avatarFacing) ? 0.09 : 0.13;
      this.walkAnimTimer += dt;
      while (this.walkAnimTimer >= frameDuration) {
        this.walkAnimTimer -= frameDuration;
        this.walkFrame = (this.walkFrame + 1) % frameCount;
      }
    }

    const pos = isoToWorld(this.avatarCol, this.avatarRow, this.originX, this.originY);
    this.avatarX = pos.x;
    this.avatarY = pos.y;

    const wasMoving = this.segmentTarget !== null || this.path.length > 0;
    if (!wasMoving) {
      this.walkFrame = 0;
      this.walkAnimTimer = 0;
      this.actionAnimTimer += dt;
      if (isHabboDanceAction(this.avatarAction)) {
        this.danceTimer += dt;
      }
      // Auto sit/lay if standing on a seat or bed
      const curKey = tileKey(Math.round(this.avatarCol), Math.round(this.avatarRow));
      for (const pf of this.placedFurni.values()) {
        const f = pf.data;
        if (this.getFurniFootprint(f.col, f.row, f.xdim, f.ydim, f.dir).includes(curKey)) {
          if (f.canLay && this.avatarAction !== 'lay') {
            this.avatarFacing = (f.dir as FacingDir) ?? 0;
            this.setLocalAction('lay', true);
            break;
          } else if (f.canSit && this.avatarAction !== 'sit') {
            this.avatarFacing = (f.dir as FacingDir) ?? 0;
            this.setLocalAction('sit', true);
            break;
          }
        }
      }
    }
    this.syncAvatarVisual(wasMoving);
  }

  public setFacing(dir: FacingDir): void {
    if (this.avatarFacing !== dir) {
      this.avatarFacing = dir;
      this.walkFrame = 0;
      this.walkAnimTimer = 0;
      const localLook = this.getLocalLook();
      if (
        hasHabboLook(localLook) &&
        (this.avatarAction === 'sit' ||
          this.avatarAction === 'lay' ||
          this.avatarAction === 'wav' ||
          isHabboDanceAction(this.avatarAction))
      ) {
        void ensureHabboActionSprite(this, localLook, dir, this.avatarAction).then(() => {
          if (this.avatarSprite) {
            this.syncAvatarVisual(this.segmentTarget !== null || this.path.length > 0);
          }
        });
      }
    }
    if (this.avatarSprite) {
      const isMoving = this.segmentTarget !== null || this.path.length > 0;
      this.syncAvatarVisual(isMoving);
    }
  }

  private ensureHabboDomImg(): HTMLImageElement {
    if (!this.habboDomImg) {
      const img = document.createElement('img');
      img.alt = 'Habbo avatar';
      img.style.position = 'fixed';
      img.style.pointerEvents = 'none';
      img.style.imageRendering = 'pixelated';
      img.style.transformOrigin = 'bottom center';
      img.style.zIndex = '5';
      img.style.display = 'none';
      document.getElementById('game-container')?.appendChild(img);
      this.habboDomImg = img;
    }
    return this.habboDomImg;
  }

  private isBlinkFrame(timerSec: number): boolean {
    const cycle = timerSec % 3.4;
    return cycle >= 3.22;
  }

  private getSeatOrFloorPoseOffset(
    col: number,
    row: number,
    poseAction: string,
    isHabbo: boolean
  ): number {
    if (poseAction !== 'sit' && poseAction !== 'lay') return 0;
    const key = tileKey(Math.round(col), Math.round(row));
    let onSeat = false;
    let onBed = false;
    let furniHeight = 0;
    for (const pf of this.placedFurni.values()) {
      const f = pf.data;
      if (this.getFurniFootprint(f.col, f.row, f.xdim, f.ydim, f.dir).includes(key)) {
        if (f.canLay) {
          onBed = true;
          furniHeight = Math.max(furniHeight, f.height || 1);
        } else if (f.canSit) {
          onSeat = true;
          furniHeight = Math.max(furniHeight, f.height || 1);
        }
      }
    }
    if (poseAction === 'sit') {
      if (onSeat) {
        return -Math.round(Math.max(0, furniHeight - 1) * 14);
      }
      // On bare floor: Habbo action=sit renders seated at chair elevation (~10px up), so lower it onto the floor shadow
      return isHabbo ? 10 : 5;
    }
    if (onBed) {
      return -Math.round(Math.max(0.5, furniHeight) * 10);
    }
    return isHabbo ? 0 : 9;
  }

  private getFallbackActionMotion(
    action: AvatarAction,
    isMoving: boolean,
    danceTimer: number,
    actionAnimTimer: number,
    facing: FacingDir
  ): { dx: number; dy: number; walkFrame: number | null } {
    if (isMoving) return { dx: 0, dy: 0, walkFrame: null };
    if (action === 'wav') {
      const f = Math.floor(actionAnimTimer / 0.18) % 2;
      return { dx: f === 1 ? 1 : 0, dy: f === 1 ? -1 : 0, walkFrame: null };
    }
    if (action === 'dance') {
      const stepCount = getWalkAvatarFrameCount(facing);
      const frame = Math.floor(danceTimer / 0.15) % stepCount;
      return {
        dx: Math.round(Math.sin(danceTimer * Math.PI * 1.5) * 1.2),
        dy: Math.round(-Math.abs(Math.sin(danceTimer * Math.PI * 3)) * 1.5),
        walkFrame: frame,
      };
    }
    if (action === 'dance2') {
      const stepCount = getWalkAvatarFrameCount(facing);
      const frame = Math.floor(danceTimer / 0.14) % stepCount;
      return {
        dx: 0,
        dy: Math.round(1 - Math.pow(Math.abs(Math.sin(danceTimer * Math.PI * 2.4)), 0.8) * 5.5),
        walkFrame: frame,
      };
    }
    if (action === 'dance3') {
      const stepCount = getWalkAvatarFrameCount(facing);
      const frame = Math.floor(danceTimer / 0.145) % stepCount;
      return {
        dx: Math.round(Math.sin(danceTimer * Math.PI * 1.8) * 3),
        dy: Math.round((1 - Math.cos(danceTimer * Math.PI * 3.6)) * 1.0),
        walkFrame: frame,
      };
    }
    if (action === 'dance4') {
      const stepCount = getWalkAvatarFrameCount(facing);
      const frame = Math.floor(danceTimer / 0.135) % stepCount;
      return {
        dx: Math.round(Math.sin(danceTimer * Math.PI * 1.7) * 4.5),
        dy: Math.round(-Math.abs(Math.sin(danceTimer * Math.PI * 3.4)) * 2.5),
        walkFrame: frame,
      };
    }
    return { dx: 0, dy: 0, walkFrame: null };
  }

  private resolveHabboFrameAndOffset(
    look: HabboLookRef,
    facing: FacingDir,
    action: AvatarAction,
    isMoving: boolean,
    walkFrame: number,
    danceTimer: number,
    actionAnimTimer: number,
    col: number,
    row: number
  ): { primaryKey: string; fallbackKey: string; dx: number; dy: number } {
    const idleKey = getHabboTextureKey(look, facing, false);
    if (isMoving) {
      return {
        primaryKey: getHabboTextureKey(look, facing, true, walkFrame),
        fallbackKey: idleKey,
        dx: 0,
        dy: 0,
      };
    }

    if (isHabboDanceAction(action)) {
      const step = getHabboDanceStep(action, danceTimer);
      const stepKey = getHabboDanceStepTextureKey(look, facing, step);
      const walkFallback = getHabboTextureKey(look, facing, true, step.frame % HABBO_WALK_FRAME_COUNT);
      return {
        primaryKey: stepKey,
        fallbackKey: this.textures.exists(walkFallback) ? walkFallback : idleKey,
        dx: step.dx,
        dy: step.dy,
      };
    }

    if (action === 'wav') {
      const wavFrame = Math.floor(actionAnimTimer / 0.18) % 2;
      const wavKey = getHabboTextureKey(look, facing, false, 0, 'wav', wavFrame);
      const wav0Key = getHabboTextureKey(look, facing, false, 0, 'wav', 0);
      return {
        primaryKey: wavKey,
        fallbackKey: this.textures.exists(wav0Key) ? wav0Key : idleKey,
        dx: 0,
        dy: 0,
      };
    }

    if (action === 'sit' || action === 'lay') {
      const blink = this.isBlinkFrame(actionAnimTimer);
      const poseKey = getHabboTextureKey(look, facing, false, 0, action, 0, 0, blink);
      const basePoseKey = getHabboTextureKey(look, facing, false, 0, action, 0, 0, false);
      const poseOffset = this.getSeatOrFloorPoseOffset(col, row, action, true);
      return {
        primaryKey: poseKey,
        fallbackKey: this.textures.exists(basePoseKey) ? basePoseKey : idleKey,
        dx: 0,
        dy: poseOffset,
      };
    }

    const blink = this.isBlinkFrame(actionAnimTimer);
    return {
      primaryKey: getHabboTextureKey(look, facing, false, 0, '', 0, 0, blink),
      fallbackKey: idleKey,
      dx: 0,
      dy: 0,
    };
  }

  private syncAvatarVisual(isMoving: boolean): void {
    const localLook = this.getLocalLook();
    const isHabbo = hasHabboLook(localLook);

    if (isHabbo) {
      const { primaryKey, fallbackKey, dx, dy } = this.resolveHabboFrameAndOffset(
        localLook,
        this.avatarFacing,
        this.avatarAction,
        isMoving,
        this.walkFrame,
        this.danceTimer,
        this.actionAnimTimer,
        this.avatarCol,
        this.avatarRow
      );
      const worldX = Math.round(this.avatarX) + dx;
      const worldY = Math.round(this.avatarY + 11) + dy;

      const activeKey = this.textures.exists(primaryKey)
        ? primaryKey
        : this.textures.exists(fallbackKey)
          ? fallbackKey
          : null;

      if (activeKey) {
        if (this.habboDomImg) {
          this.habboDomImg.style.display = 'none';
        }
        this.avatarSprite.setVisible(true);
        this.avatarSprite.setTexture(activeKey);
        this.avatarSprite.setScale(1);
        this.avatarSprite.setOrigin(0.5, 1);
        this.avatarSprite.setPosition(worldX, worldY);
      } else {
        this.avatarSprite.setPosition(worldX, worldY);
        const fallbackUrl = getHabboFallbackUrl(primaryKey) ?? getHabboFallbackUrl(fallbackKey);
        if (fallbackUrl) {
          this.avatarSprite.setVisible(false);
          const cam = this.cameras.main;
          const zoom = cam.zoom || 1;
          const screenX = (worldX - cam.scrollX) * zoom + (cam.width * (1 - zoom)) / 2;
          const screenY = (worldY - cam.scrollY) * zoom + (cam.height * (1 - zoom)) / 2;
          const img = this.ensureHabboDomImg();
          if (img.src !== fallbackUrl) {
            img.src = fallbackUrl;
          }
          img.style.display = 'block';
          img.style.left = `${Math.round(screenX)}px`;
          img.style.top = `${Math.round(screenY)}px`;
          img.style.transform = `translate(-50%, -100%) scale(${zoom})`;
        } else {
          if (this.habboDomImg) {
            this.habboDomImg.style.display = 'none';
          }
          this.avatarSprite.setVisible(true);
          this.avatarSprite.setTexture(getIdleAvatarTextureKey(this.avatarFacing));
          this.avatarSprite.setScale(1);
          this.avatarSprite.setOrigin(0.5, 1);
          this.avatarSprite.setPosition(worldX, worldY);
        }
      }

      if (this.avatarShadow) {
        this.avatarShadow.setPosition(Math.round(this.avatarX + dx * 0.5), Math.round(this.avatarY + 2));
        this.avatarShadow.setVisible(true);
      }
      const topOffset = this.getAvatarTopOffset(this.avatarSprite, this.habboDomImg);
      const anchorTopY = Math.round(worldY - topOffset);
      this.lastLocalWorldAnchor = { x: worldX, y: anchorTopY };
      this.positionNameTooltip(this.avatarNameTag, worldX, anchorTopY);
      if (this.avatarMenuTargetId === 'self') {
        this.emitAvatarMenuAnchor();
      }

      this.updateAvatarDepth();
      if (isMoving && (this.scale.width < this.roomWorldW || this.scale.height < this.roomWorldH + 108)) {
        this.updateCameraScroll();
      }
      return;
    }

    if (this.habboDomImg) {
      this.habboDomImg.style.display = 'none';
    }
    this.avatarSprite.setVisible(true);
    const customSeq = hasCustomWalkSequence(this.avatarFacing);
    const motion = this.getFallbackActionMotion(
      this.avatarAction,
      isMoving,
      this.danceTimer,
      this.actionAnimTimer,
      this.avatarFacing
    );
    const texKey = isMoving
      ? getWalkAvatarFrameKey(this.avatarFacing, this.walkFrame)
      : motion.walkFrame !== null
        ? getWalkAvatarFrameKey(this.avatarFacing, motion.walkFrame)
        : getIdleAvatarTextureKey(this.avatarFacing);
    const stepLift = isMoving && !customSeq && this.walkFrame % 2 === 0 ? -1 : 0;
    const poseOffset = !isMoving
      ? this.getSeatOrFloorPoseOffset(this.avatarCol, this.avatarRow, this.avatarAction, false)
      : 0;

    const finalX = Math.round(this.avatarX) + motion.dx;
    const finalY = Math.round(this.avatarY + 11) + stepLift + poseOffset + motion.dy;
    this.avatarSprite.setTexture(texKey);
    this.avatarSprite.setScale(1);
    this.avatarSprite.setOrigin(0.5, 1);
    this.avatarSprite.setPosition(finalX, finalY);

    if (this.avatarShadow) {
      this.avatarShadow.setPosition(
        Math.round(this.avatarX + motion.dx * 0.5),
        Math.round(this.avatarY + 2)
      );
      this.avatarShadow.setVisible(true);
    }
    const topOffset = this.getAvatarTopOffset(this.avatarSprite, this.habboDomImg);
    const anchorTopY = Math.round(finalY - topOffset);
    this.lastLocalWorldAnchor = { x: finalX, y: anchorTopY };
    this.positionNameTooltip(this.avatarNameTag, finalX, anchorTopY);
    if (this.avatarMenuTargetId === 'self') {
      this.emitAvatarMenuAnchor();
    }

    this.updateAvatarDepth();
    if (isMoving && (this.scale.width < this.roomWorldW || this.scale.height < this.roomWorldH + 108)) {
      this.updateCameraScroll();
    }
  }

  private updateRemotePlayers(dt: number): void {
    const baseSpeed = 3.2;
    for (const entity of this.remotePlayers.values()) {
      if (!entity.segmentTarget && entity.path.length > 0) {
        entity.segmentStart = {
          col: Math.round(entity.col),
          row: Math.round(entity.row),
        };
        entity.segmentTarget = entity.path.shift() ?? null;
        entity.segmentProgress = 0;
        if (entity.segmentTarget) {
          const nextFacing = deltaToFacing(
            entity.segmentTarget.col - entity.segmentStart.col,
            entity.segmentTarget.row - entity.segmentStart.row
          );
          if (nextFacing !== entity.facing) {
            entity.facing = nextFacing;
            entity.walkFrame = 0;
            entity.walkAnimTimer = 0;
          }
        }
      }

      if (entity.segmentTarget) {
        const dc = entity.segmentTarget.col - entity.segmentStart.col;
        const dr = entity.segmentTarget.row - entity.segmentStart.row;
        const dist = Math.hypot(dc, dr) || 1;
        entity.segmentProgress += (baseSpeed / dist) * dt;

        if (entity.segmentProgress >= 1) {
          entity.col = entity.segmentTarget.col;
          entity.row = entity.segmentTarget.row;
          entity.segmentTarget = null;
          entity.segmentProgress = 0;
          if (entity.path.length === 0) {
            entity.facing = entity.state.facing;
            const rLook: HabboLookRef = {
              username: entity.state.habboUsername || undefined,
              figure: entity.state.habboFigure || undefined,
            };
            if (entity.action && hasHabboLook(rLook)) {
              void ensureHabboActionSprite(this, rLook, entity.facing, entity.action);
            }
          }
        } else {
          entity.col = Phaser.Math.Linear(
            entity.segmentStart.col,
            entity.segmentTarget.col,
            entity.segmentProgress
          );
          entity.row = Phaser.Math.Linear(
            entity.segmentStart.row,
            entity.segmentTarget.row,
            entity.segmentProgress
          );
        }

        const isHabbo = hasHabboLook({
          username: entity.state.habboUsername,
          figure: entity.state.habboFigure,
        });
        const frameCount = isHabbo ? HABBO_WALK_FRAME_COUNT : getWalkAvatarFrameCount(entity.facing);
        const frameDuration = isHabbo ? 0.11 : hasCustomWalkSequence(entity.facing) ? 0.09 : 0.13;
        entity.walkAnimTimer += dt;
        while (entity.walkAnimTimer >= frameDuration) {
          entity.walkAnimTimer -= frameDuration;
          entity.walkFrame = (entity.walkFrame + 1) % frameCount;
        }
      }

      const pos = isoToWorld(entity.col, entity.row, this.originX, this.originY);
      entity.x = pos.x;
      entity.y = pos.y;

      const isMoving = entity.segmentTarget !== null || entity.path.length > 0;
      if (!isMoving) {
        entity.walkFrame = 0;
        entity.walkAnimTimer = 0;
        entity.actionAnimTimer += dt;
        if (isHabboDanceAction(entity.action)) {
          entity.danceTimer += dt;
        }
      }
      this.syncRemoteAvatarVisual(entity, isMoving);

      if (entity.state.typing && this.screenState === 'playing') {
        entity.typingBubble.classList.add('visible');
        entity.typingDotsTimer += dt;
        const dotCount = (Math.floor(entity.typingDotsTimer * 2.5) % 3) + 1;
        const dotsEl = entity.typingBubble.querySelector('.habbo-typing-dots');
        if (dotsEl) dotsEl.textContent = '.'.repeat(dotCount);
        this.positionTypingBubble(entity.typingBubble, Math.round(entity.x + 12), Math.round(entity.y - 78));
      } else {
        entity.typingBubble.classList.remove('visible');
      }
    }
  }

  private syncRemoteAvatarVisual(entity: RemotePlayerEntity, isMoving: boolean): void {
    const look: HabboLookRef = {
      username: entity.state.habboUsername || undefined,
      figure: entity.state.habboFigure || undefined,
    };
    const isHabbo = hasHabboLook(look);
    let shadowDx = 0;

    if (isHabbo) {
      const { primaryKey, fallbackKey, dx, dy } = this.resolveHabboFrameAndOffset(
        look,
        entity.facing,
        entity.action,
        isMoving,
        entity.walkFrame,
        entity.danceTimer,
        entity.actionAnimTimer,
        entity.col,
        entity.row
      );
      shadowDx = dx;
      const worldX = Math.round(entity.x) + dx;
      const worldY = Math.round(entity.y + 11) + dy;

      const activeKey = this.textures.exists(primaryKey)
        ? primaryKey
        : this.textures.exists(fallbackKey)
          ? fallbackKey
          : null;

      if (activeKey) {
        if (entity.domImg) entity.domImg.style.display = 'none';
        entity.sprite.setVisible(true);
        entity.sprite.setTexture(activeKey);
        entity.sprite.setScale(1);
        entity.sprite.setOrigin(0.5, 1);
        entity.sprite.setPosition(worldX, worldY);
      } else {
        entity.sprite.setPosition(worldX, worldY);
        const fallbackUrl = getHabboFallbackUrl(primaryKey) ?? getHabboFallbackUrl(fallbackKey);
        if (fallbackUrl) {
          entity.sprite.setVisible(false);
          const cam = this.cameras.main;
          const zoom = cam.zoom || 1;
          const screenX = (worldX - cam.scrollX) * zoom + (cam.width * (1 - zoom)) / 2;
          const screenY = (worldY - cam.scrollY) * zoom + (cam.height * (1 - zoom)) / 2;
          if (!entity.domImg) {
            const img = document.createElement('img');
            img.alt = entity.state.nickname;
            img.style.position = 'fixed';
            img.style.pointerEvents = 'none';
            img.style.imageRendering = 'pixelated';
            img.style.transformOrigin = 'bottom center';
            img.style.zIndex = '5';
            document.getElementById('game-container')?.appendChild(img);
            entity.domImg = img;
          }
          if (entity.domImg.src !== fallbackUrl) entity.domImg.src = fallbackUrl;
          entity.domImg.style.display = 'block';
          entity.domImg.style.left = `${Math.round(screenX)}px`;
          entity.domImg.style.top = `${Math.round(screenY)}px`;
          entity.domImg.style.transform = `translate(-50%, -100%) scale(${zoom})`;
        } else {
          if (entity.domImg) entity.domImg.style.display = 'none';
          entity.sprite.setVisible(true);
          entity.sprite.setTexture(getIdleAvatarTextureKey(entity.facing));
          entity.sprite.setScale(1);
          entity.sprite.setOrigin(0.5, 1);
          entity.sprite.setPosition(worldX, worldY);
        }
      }
    } else {
      if (entity.domImg) entity.domImg.style.display = 'none';
      entity.sprite.setVisible(true);
      const customSeq = hasCustomWalkSequence(entity.facing);
      const motion = this.getFallbackActionMotion(
        entity.action,
        isMoving,
        entity.danceTimer,
        entity.actionAnimTimer,
        entity.facing
      );
      const texKey = isMoving
        ? getWalkAvatarFrameKey(entity.facing, entity.walkFrame)
        : motion.walkFrame !== null
          ? getWalkAvatarFrameKey(entity.facing, motion.walkFrame)
          : getIdleAvatarTextureKey(entity.facing);
      const stepLift = isMoving && !customSeq && entity.walkFrame % 2 === 0 ? -1 : 0;
      const poseOffset = !isMoving
        ? this.getSeatOrFloorPoseOffset(entity.col, entity.row, entity.action, false)
        : 0;
      shadowDx = motion.dx;
      entity.sprite.setTexture(texKey);
      entity.sprite.setScale(1);
      entity.sprite.setOrigin(0.5, 1);
      entity.sprite.setPosition(
        Math.round(entity.x) + motion.dx,
        Math.round(entity.y + 11) + stepLift + poseOffset + motion.dy
      );
    }

    const depth = 1000 + (entity.col + entity.row) * 10 + 2;
    entity.sprite.setDepth(depth);
    entity.shadow.setDepth(depth - 3);
    entity.shadow.setPosition(Math.round(entity.x + shadowDx * 0.5), Math.round(entity.y + 2));
    const topOffset = this.getAvatarTopOffset(entity.sprite, entity.domImg);
    const anchorTopY = Math.round(entity.sprite.y - topOffset);
    this.positionNameTooltip(
      entity.nameTag,
      Math.round(entity.sprite.x),
      anchorTopY
    );
    if (this.avatarMenuTargetId === entity.state.id) {
      this.emitAvatarMenuAnchor();
    }
  }

  private updateAvatarDepth(): void {
    const depth = 1000 + (this.avatarCol + this.avatarRow) * 10 + 2;
    this.avatarSprite.setDepth(depth);
    this.avatarShadow?.setDepth(depth - 3);
  }

  private updateDestinationMarker(dt: number): void {
    this.destGfx.clear();
    const goal = this.path.length > 0 ? this.path[this.path.length - 1] : this.segmentTarget;
    if (!goal) return;

    this.destPulse += dt * 4.5;
    const pulseAlpha = 0.45 + Math.sin(this.destPulse) * 0.25;
    const pts = tileDiamond(goal.col, goal.row, this.originX, this.originY);

    this.destGfx.lineStyle(2, 0xffffff, pulseAlpha);
    this.destGfx.beginPath();
    this.destGfx.moveTo(pts[0][0], pts[0][1]);
    this.destGfx.lineTo(pts[1][0], pts[1][1]);
    this.destGfx.lineTo(pts[2][0], pts[2][1]);
    this.destGfx.lineTo(pts[3][0], pts[3][1]);
    this.destGfx.closePath();
    this.destGfx.strokePath();
  }

  private updateTypingIndicator(dt: number): void {
    if (!this.typingBubble) return;
    if (!this.isTyping || this.screenState !== 'playing') {
      this.typingBubble.classList.remove('visible');
      return;
    }

    this.typingBubble.classList.add('visible');
    this.typingDotsTimer += dt;
    const dotCount = (Math.floor(this.typingDotsTimer * 2.5) % 3) + 1;
    const dotsEl = this.typingBubble.querySelector('.habbo-typing-dots');
    if (dotsEl) dotsEl.textContent = '.'.repeat(dotCount);

    this.positionTypingBubble(this.typingBubble, Math.round(this.avatarX + 12), Math.round(this.avatarY - 78));
  }

  private updateSpeechBubbles(dt: number): void {
    if (this.activeBubbles.length === 0) {
      this.bubbleFloatTimer = 0;
      return;
    }

    // Relaxed Habbo-style periodic upward step so bubbles glide up comfortably and stay readable longer
    const floatIntervalSec = 5.5;
    const rowStep = 30;
    this.bubbleFloatTimer += dt;
    while (this.bubbleFloatTimer >= floatIntervalSec) {
      this.bubbleFloatTimer -= floatIntervalSec;
      for (const b of this.activeBubbles) {
        b.slotIndex++;
        b.targetOffsetY -= rowStep;
      }
    }

    for (let i = this.activeBubbles.length - 1; i >= 0; i--) {
      const b = this.activeBubbles[i];

      // Smooth relaxed upward float to stack slot
      b.currentOffsetY = Phaser.Math.Linear(b.currentOffsetY, b.targetOffsetY, Math.min(1, dt * 4.5));
      const screenBottomY = this.positionSpeechBubble(b);

      if (screenBottomY < -14) {
        b.domEl.remove();
        this.activeBubbles.splice(i, 1);
      }
    }
  }
}
