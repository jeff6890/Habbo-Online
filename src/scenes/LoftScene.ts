import Phaser from 'phaser';
import { LoftAudio } from '../audio';
import {
  AVATAR_TEX_H,
  DEFAULT_AVATAR_COLORS,
  HABBO_WALK_FRAME_COUNT,
  applyAvatarColors,
  applyNearestFilterToAvatarTextures,
  buildAllAvatarAndPropTextures,
  getIdleAvatarTextureKey,
  getWalkAvatarFrameCount,
  getWalkAvatarFrameKey,
  getHabboFallbackUrl,
  getHabboHeadTextureKey,
  getHabboTextureKey,
  hasCustomWalkSequence,
  initAvatarRecolorTextures,
  normalizeAvatarColors,
  preloadAvatarTextures,
  preloadHabboAvatarSprites,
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
  AvatarColors,
  ChatMessageData,
  FacingDir,
  GameStateSnapshot,
  GridPos,
  ScreenState,
} from '../types';

interface ActiveBubble {
  data: ChatMessageData;
  container: Phaser.GameObjects.Container;
  slotIndex: number;
  targetOffsetY: number;
  currentOffsetY: number;
  portraitOffsetX: number;
  portraitOffsetY: number;
  portraitDomImg?: HTMLImageElement;
}

export class LoftScene extends Phaser.Scene {
  private audio!: LoftAudio;
  private screenState: ScreenState = 'title';
  private nickname = 'You';
  private habboUsername = '';
  private habboLoadVersion = 0;
  private habboDomImg: HTMLImageElement | null = null;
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
  private destPulse = 0;

  // Display objects
  private avatarSprite!: Phaser.GameObjects.Image;
  private avatarShadow!: Phaser.GameObjects.Graphics;
  private propSprites: Phaser.GameObjects.Image[] = [];
  private typingBubble!: Phaser.GameObjects.Container;
  private isTyping = false;
  private typingDotsTimer = 0;
  private activeBubbles: ActiveBubble[] = [];
  private nextBubbleId = 1;
  private chatCount = 0;
  private lastMessage = '';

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
    this.texturesReady = true;

    // Disable browser context menu via Phaser mouse manager too
    this.input.mouse?.disableContextMenu();

    // Place tile (0,0) at (0, 0) in world space
    this.originX = 0;
    this.originY = 0;

    this.floorGfx = this.add.graphics().setDepth(10);
    this.rebuildRoomArchitecture();

    // Hover guidance tile & destination marker
    this.hoverGfx = this.add.graphics().setDepth(20);
    this.destGfx = this.add.graphics().setDepth(19);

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
    this.updateAvatarDepth();

    // Create optional loft props (hidden unless Props mode toggled on)
    this.createLoftProps();
    this.setPropsEnabled(this.propsEnabled);

    // Typing "..." indicator bubble (matches reference image!)
    this.typingBubble = this.createTypingIndicator();
    this.typingBubble.setVisible(false);

    // Compute exact room bounds for camera framing
    this.computeRoomBounds();
    this.updateCameraFraming(this.scale.width, this.scale.height);

    // Pointer hover, click-to-walk, and build-mode click/drag
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (this.screenState !== 'playing' || this.paused) return;
      if (pointer.event && pointer.event.target !== this.game.canvas) return;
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

      if (this.buildMode) {
        const worldPt = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
        const iso = worldToIso(worldPt.x, worldPt.y, this.originX, this.originY);
        const shiftHeld = Boolean((pointer.event as MouseEvent | PointerEvent | undefined)?.shiftKey);
        const isRemove = pointer.rightButtonDown() || shiftHeld;
        if (isRemove) {
          this.dragAction = 'remove';
          this.removeTile(iso.col, iso.row, true);
        } else {
          this.dragAction = 'add';
          this.addTile(iso.col, iso.row, true);
        }
        this.handlePointerMove(pointer);
        return;
      }

      if (pointer.rightButtonDown()) return;
      this.handlePointerMove(pointer);
      if (this.hoveredTile) {
        this.walkTo(this.hoveredTile.col, this.hoveredTile.row, true);
      }
    });

    const clearDrag = () => {
      this.dragAction = null;
    };
    this.input.on('pointerup', clearDrag);
    this.input.on('pointerupoutside', clearDrag);
    this.input.on('gameout', clearDrag);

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
      for (const b of this.activeBubbles) {
        b.portraitDomImg?.remove();
      }
      this.activeBubbles = [];
    });
  }

  public startPlaying(): void {
    this.screenState = 'playing';
    this.audio?.unlockAndStart();
  }

  public setAvatarColors(partial: Partial<AvatarColors>): AvatarColors {
    this.avatarColors = normalizeAvatarColors({ ...this.avatarColors, ...partial });
    if (this.texturesReady) {
      applyAvatarColors(this, this.avatarColors);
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
    const clean = name.trim().slice(0, 16);
    this.nickname = clean || 'You';
  }

  public getNickname(): string {
    return this.nickname;
  }

  public getHabboUsername(): string {
    return this.habboUsername;
  }

  public async setHabboUsername(username: string): Promise<boolean> {
    const clean = username.trim().slice(0, 32);
    const version = ++this.habboLoadVersion;
    if (!clean) {
      this.clearHabboUsername();
      return true;
    }

    const ok = await preloadHabboAvatarSprites(this, clean, this.avatarFacing);
    if (version !== this.habboLoadVersion) {
      return false;
    }
    if (!ok) {
      return false;
    }

    this.habboUsername = clean;
    if (this.avatarSprite) {
      const isMoving = this.segmentTarget !== null || this.path.length > 0;
      this.syncAvatarVisual(isMoving);
    }
    return true;
  }

  public clearHabboUsername(): void {
    this.habboLoadVersion++;
    this.habboUsername = '';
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
    this.isTyping = typing;
    if (this.typingBubble) {
      this.typingBubble.setVisible(typing && this.screenState === 'playing');
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public setBuildMode(enabled: boolean): void {
    if (this.buildMode === enabled) return;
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
    return true;
  }

  public addTile(col: number, row: number, playSfx = false): boolean {
    if (!isExpandableTile(col, row, this.floorTiles)) return false;
    this.floorTiles.add(tileKey(col, row));
    this.rebuildRoomArchitecture();
    this.syncPropsToFloorTiles();
    this.computeRoomBounds();
    this.updateCameraScroll();
    if (playSfx) {
      this.audio?.playClick();
    }
    return true;
  }

  public removeTile(col: number, row: number, playSfx = false): boolean {
    if (!this.canRemoveTile(col, row)) return false;
    const key = tileKey(col, row);
    this.floorTiles.delete(key);
    this.blockedTiles.delete(key);

    // If the avatar's queued path passes through the removed tile, replan or cancel cleanly
    if (this.path.length > 0 && this.path.some((p) => p.col === col && p.row === row)) {
      const goal = this.path[this.path.length - 1];
      if (!this.walkTo(goal.col, goal.row, false)) {
        this.path = [];
      }
    }

    this.rebuildRoomArchitecture();
    this.syncPropsToFloorTiles();
    this.computeRoomBounds();
    this.updateCameraScroll();
    if (playSfx) {
      this.audio?.playClick();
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
    for (let i = 0; i < this.propSprites.length; i++) {
      const sprite = this.propSprites[i];
      const prop = DEFAULT_LOFT_PROPS[i];
      const active = this.propsEnabled && this.blockedTiles.has(tileKey(prop.col, prop.row));
      sprite.setVisible(active);
    }
  }

  public setPropsEnabled(enabled: boolean): void {
    this.propsEnabled = enabled;
    this.syncPropsToFloorTiles();
    // If current path crosses a newly enabled obstacle, replan cleanly
    if (enabled && this.path.length > 0) {
      const goal = this.path[this.path.length - 1];
      this.walkTo(goal.col, goal.row, false);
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

    this.path = computed;
    if (playClickSfx) {
      this.audio?.playClick();
    }
    return true;
  }

  public sendChat(rawText: string): void {
    const text = rawText.trim().slice(0, 90);
    if (!text) return;

    this.chatCount++;
    this.lastMessage = text;
    this.setTyping(false);
    this.audio?.playChatSend();

    // Shift existing bubbles upward neatly
    for (const b of this.activeBubbles) {
      b.slotIndex++;
      b.targetOffsetY = -b.slotIndex * 34;
    }

    // Cap to 4 visible stacked bubbles
    while (this.activeBubbles.length >= 4) {
      const oldest = this.activeBubbles.shift();
      oldest?.portraitDomImg?.remove();
      oldest?.container.destroy();
    }

    const data: ChatMessageData = {
      id: this.nextBubbleId++,
      sender: this.nickname,
      text,
      createdAt: this.time.now,
      durationMs: 9500,
    };

    const { container, portraitOffsetX, portraitOffsetY, portraitDomImg } =
      this.createSpeechBubbleObject(data);
    this.activeBubbles.push({
      data,
      container,
      slotIndex: 0,
      targetOffsetY: 0,
      currentOffsetY: 6,
      portraitOffsetX,
      portraitOffsetY,
      portraitDomImg,
    });
  }

  public getStateSnapshot(): GameStateSnapshot {
    return {
      screen: this.screenState,
      score: this.tilesWalked,
      lives: 1,
      player: {
        col: Math.round(this.avatarCol),
        row: Math.round(this.avatarRow),
        facing: this.avatarFacing,
        moving: this.segmentTarget !== null || this.path.length > 0,
        pathLength: this.path.length + (this.segmentTarget ? 1 : 0),
        nickname: this.nickname,
        habboUsername: this.habboUsername,
      },
      avatarColors: { ...this.avatarColors },
      hoveredTile: this.hoveredTile ? { ...this.hoveredTile } : null,
      propsEnabled: this.propsEnabled,
      buildMode: this.buildMode,
      tileCount: this.floorTiles.size,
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

    // --- 1. Floor tiles & exposed 3D slab edges (drawn back-to-front so front tiles cleanly overlap rear corners) ---
    for (const { col, row } of tiles) {
      const pts = tileDiamond(col, row, this.originX, this.originY);

      this.floorGfx.fillStyle(PALETTE.floorFill, 1);
      this.floorGfx.beginPath();
      this.floorGfx.moveTo(pts[0][0], pts[0][1]);
      this.floorGfx.lineTo(pts[1][0], pts[1][1]);
      this.floorGfx.lineTo(pts[2][0], pts[2][1]);
      this.floorGfx.lineTo(pts[3][0], pts[3][1]);
      this.floorGfx.closePath();
      this.floorGfx.fillPath();

      this.floorGfx.lineStyle(1, PALETTE.floorGrid, 1);
      this.floorGfx.strokePath();

      // Skip slab edges on the recessed doorway floor tile when the doorway wall frames it
      if (doorwayIntact && col === -1 && row === DOOR_ROW) {
        continue;
      }

      const missingFrontLeft = !this.floorTiles.has(tileKey(col, row + 1));
      const missingFrontRight = !this.floorTiles.has(tileKey(col + 1, row));

      if (missingFrontLeft) {
        this.floorGfx.fillStyle(PALETTE.floorSideLeft, 1);
        this.floorGfx.beginPath();
        this.floorGfx.moveTo(pts[3][0], pts[3][1]);
        this.floorGfx.lineTo(pts[2][0], pts[2][1]);
        this.floorGfx.lineTo(pts[2][0], pts[2][1] + FLOOR_THICKNESS);
        this.floorGfx.lineTo(pts[3][0], pts[3][1] + FLOOR_THICKNESS);
        this.floorGfx.closePath();
        this.floorGfx.fillPath();
      }

      if (missingFrontRight) {
        this.floorGfx.fillStyle(PALETTE.floorSideRight, 1);
        this.floorGfx.beginPath();
        this.floorGfx.moveTo(pts[2][0], pts[2][1]);
        this.floorGfx.lineTo(pts[1][0], pts[1][1]);
        this.floorGfx.lineTo(pts[1][0], pts[1][1] + FLOOR_THICKNESS);
        this.floorGfx.lineTo(pts[2][0], pts[2][1] + FLOOR_THICKNESS);
        this.floorGfx.closePath();
        this.floorGfx.fillPath();
      }

      if (missingFrontLeft && missingFrontRight) {
        this.floorGfx.lineStyle(1, PALETTE.floorCornerDark, 1);
        this.floorGfx.lineBetween(pts[2][0], pts[2][1], pts[2][0], pts[2][1] + FLOOR_THICKNESS);
      }
    }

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

        g.fillStyle(PALETTE.wallRightFace, 1);
        g.beginPath();
        g.moveTo(p0[0], p0[1]);
        g.lineTo(p1[0], p1[1]);
        g.lineTo(p1[0], p1[1] - WALL_HEIGHT);
        g.lineTo(p0[0], p0[1] - WALL_HEIGHT);
        g.closePath();
        g.fillPath();

        // Top cap
        g.fillStyle(PALETTE.wallTopCap, 1);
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
          g.fillStyle(PALETTE.wallEndRight, 1);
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
          g.fillStyle(PALETTE.wallLeftFace, 1);
          g.beginPath();
          g.moveTo(p0[0], p0[1] - doorOpeningH);
          g.lineTo(p3[0], p3[1] - doorOpeningH);
          g.lineTo(p3[0], p3[1] - WALL_HEIGHT);
          g.lineTo(p0[0], p0[1] - WALL_HEIGHT);
          g.closePath();
          g.fillPath();
        } else {
          g.fillStyle(PALETTE.wallLeftFace, 1);
          g.beginPath();
          g.moveTo(p0[0], p0[1]);
          g.lineTo(p3[0], p3[1]);
          g.lineTo(p3[0], p3[1] - WALL_HEIGHT);
          g.lineTo(p0[0], p0[1] - WALL_HEIGHT);
          g.closePath();
          g.fillPath();
        }

        // Top cap
        g.fillStyle(PALETTE.wallTopCap, 1);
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
          g.fillStyle(PALETTE.wallEndLeft, 1);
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
        g.fillStyle(PALETTE.wallTopCap, 1);
        g.beginPath();
        g.moveTo(p0[0], topY);
        g.lineTo(p0[0] + lCapDx, topY + lCapDy);
        g.lineTo(p0[0], topY - WALL_THICKNESS);
        g.lineTo(p0[0] + rCapDx, topY + rCapDy);
        g.closePath();
        g.fillPath();

        g.lineStyle(1, PALETTE.wallLine, 0.7);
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

  private createTypingIndicator(): Phaser.GameObjects.Container {
    const container = this.add.container(0, 0).setDepth(5000);
    const gfx = this.add.graphics();
    // Compact white retro oval bubble with tiny tail pointing down-left toward avatar head
    gfx.fillStyle(0xffffff, 1);
    gfx.lineStyle(1.5, 0x2a2b30, 1);
    gfx.fillRoundedRect(-11, -7, 22, 14, 6);
    gfx.strokeRoundedRect(-11, -7, 22, 14, 6);
    // Tail notch
    gfx.fillStyle(0xffffff, 1);
    gfx.fillTriangle(-7, 6, -2, 6, -8, 10);
    gfx.lineStyle(1.5, 0x2a2b30, 1);
    gfx.lineBetween(-7, 6, -8, 10);
    gfx.lineBetween(-8, 10, -2, 6);

    const dots = this.add
      .text(0, -1, '...', {
        fontFamily: 'Silkscreen, monospace',
        fontSize: '9px',
        color: '#1b1c20',
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0.5);

    container.add([gfx, dots]);
    container.setData('dots', dots);
    return container;
  }

  private createSpeechBubbleObject(data: ChatMessageData): {
    container: Phaser.GameObjects.Container;
    portraitOffsetX: number;
    portraitOffsetY: number;
    portraitDomImg?: HTMLImageElement;
  } {
    const container = this.add.container(this.avatarX, this.avatarY - AVATAR_TEX_H + 6).setDepth(5200);

    const senderPrefix = `${data.sender}: `;
    const senderText = this.add.text(0, 0, senderPrefix, {
      fontFamily: 'Silkscreen, monospace',
      fontSize: '11px',
      fontStyle: 'bold',
      color: '#151619',
    });
    const bodyText = this.add.text(senderText.width, 0, data.text, {
      fontFamily: 'Silkscreen, monospace',
      fontSize: '11px',
      color: '#202126',
    });

    const portraitBoxW = 26;
    const padL = 6;
    const padR = 10;
    const contentW = senderText.width + bodyText.width;
    const bubbleW = Math.max(96, padL + portraitBoxW + 6 + contentW + padR);
    const bubbleH = 26;

    const leftX = -bubbleW / 2;
    const topY = -bubbleH;

    const bg = this.add.graphics();
    // Classic retro light-grey pixel speech bubble matching reference image!
    bg.fillStyle(0xe8e9ec, 1);
    bg.fillRoundedRect(leftX, topY, bubbleW, bubbleH, 5);
    // Subtle left portrait panel
    bg.fillStyle(0xd2d4da, 1);
    bg.fillRoundedRect(leftX + 1, topY + 1, portraitBoxW + 3, bubbleH - 2, 4);
    bg.lineStyle(1, 0x9ea1aa, 1);
    bg.lineBetween(leftX + portraitBoxW + 4, topY + 1, leftX + portraitBoxW + 4, topY + bubbleH - 1);

    // Outer crisp dark border
    bg.lineStyle(2, 0x3b3b3b, 1);
    bg.strokeRoundedRect(leftX, topY, bubbleW, bubbleH, 5);

    // Downward pointer triangle centered at bottom
    bg.fillStyle(0xe8e9ec, 1);
    bg.fillTriangle(-5, -1, 5, -1, 0, 5);
    bg.lineStyle(2, 0x3b3b3b, 1);
    bg.lineBetween(-5, 0, 0, 5);
    bg.lineBetween(0, 5, 5, 0);

    // Avatar portrait icon on the left side (uses Habbo headonly=1 at 27x30px when Habbo avatar is active)
    const portraitOffsetX = leftX + 15;
    const portraitOffsetY = topY + bubbleH / 2;
    let portraitKey = 'avatar_portrait';
    let portraitDomImg: HTMLImageElement | undefined;

    if (this.habboUsername) {
      const headKey = getHabboHeadTextureKey(this.habboUsername);
      if (this.textures.exists(headKey)) {
        portraitKey = headKey;
      } else {
        const fallbackUrl = getHabboFallbackUrl(headKey);
        if (fallbackUrl) {
          const img = document.createElement('img');
          img.src = fallbackUrl;
          img.alt = `${this.habboUsername} head`;
          img.style.position = 'fixed';
          img.style.pointerEvents = 'none';
          img.style.imageRendering = 'pixelated';
          img.style.zIndex = '6';
          img.style.transform = 'translate(-50%, -50%)';
          img.style.width = '27px';
          img.style.height = '30px';
          img.style.objectFit = 'contain';
          document.getElementById('game-container')?.appendChild(img);
          portraitDomImg = img;
        }
      }
    }

    const portrait = this.add
      .image(portraitOffsetX, portraitOffsetY, portraitKey)
      .setOrigin(0.5, 0.5);

    if (portraitKey !== 'avatar_portrait') {
      portrait.setDisplaySize(27, 30);
    } else {
      portrait.setDisplaySize(22, 22);
    }

    if (portraitDomImg) {
      portrait.setVisible(false);
    }

    const textStartX = leftX + portraitBoxW + 10;
    const textY = topY + Math.round((bubbleH - senderText.height) / 2);
    senderText.setPosition(textStartX, textY);
    bodyText.setPosition(textStartX + senderText.width, textY);

    container.add([bg, portrait, senderText, bodyText]);
    return { container, portraitOffsetX, portraitOffsetY, portraitDomImg };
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

    let targetX = this.roomCenterX;
    if (viewW < this.roomWorldW) {
      const halfW = viewW / 2;
      targetX = Phaser.Math.Clamp(this.avatarX, this.roomMinX + halfW, this.roomMaxX - halfW);
    }

    let targetY = this.roomCenterY + 12;
    if (viewH < this.roomWorldH + 108) {
      const halfH = viewH / 2;
      targetY = Phaser.Math.Clamp(this.avatarY - 20, this.roomMinY + halfH - 44, this.roomMaxY - halfH + 64);
    }

    // Snap camera scroll to exact integer pixels to prevent subpixel shimmering
    cam.setScroll(Math.round(targetX - viewW / 2), Math.round(targetY - viewH / 2));
  }

  private handlePointerMove(pointer: Phaser.Input.Pointer): void {
    const worldPt = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const iso = worldToIso(worldPt.x, worldPt.y, this.originX, this.originY);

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
      const isHabbo = this.habboUsername.length > 0;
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

    const isMoving = this.segmentTarget !== null || this.path.length > 0;
    if (!isMoving) {
      this.walkFrame = 0;
      this.walkAnimTimer = 0;
    }
    this.syncAvatarVisual(isMoving);
  }

  public setFacing(dir: FacingDir): void {
    if (this.avatarFacing !== dir) {
      this.avatarFacing = dir;
      this.walkFrame = 0;
      this.walkAnimTimer = 0;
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

  private syncAvatarVisual(isMoving: boolean): void {
    const isHabbo = this.habboUsername.length > 0;
    if (isHabbo) {
      const habboKey = isMoving
        ? getHabboTextureKey(this.habboUsername, this.avatarFacing, true, this.walkFrame)
        : getHabboTextureKey(this.habboUsername, this.avatarFacing, false);
      const idleKey = getHabboTextureKey(this.habboUsername, this.avatarFacing, false);
      const worldX = Math.round(this.avatarX);
      const worldY = Math.round(this.avatarY + 11);

      const activeKey = this.textures.exists(habboKey)
        ? habboKey
        : this.textures.exists(idleKey)
          ? idleKey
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
        const fallbackUrl = getHabboFallbackUrl(habboKey) ?? getHabboFallbackUrl(idleKey);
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
        this.avatarShadow.setPosition(Math.round(this.avatarX), Math.round(this.avatarY + 2));
        this.avatarShadow.setVisible(true);
      }

      this.updateAvatarDepth();
      if (this.scale.width < this.roomWorldW || this.scale.height < this.roomWorldH + 108) {
        this.updateCameraScroll();
      }
      return;
    }

    if (this.habboDomImg) {
      this.habboDomImg.style.display = 'none';
    }
    this.avatarSprite.setVisible(true);
    const customSeq = hasCustomWalkSequence(this.avatarFacing);
    const texKey = isMoving
      ? getWalkAvatarFrameKey(this.avatarFacing, this.walkFrame)
      : getIdleAvatarTextureKey(this.avatarFacing);
    const stepLift = isMoving && !customSeq && this.walkFrame % 2 === 0 ? -1 : 0;

    this.avatarSprite.setTexture(texKey);
    this.avatarSprite.setScale(1);
    this.avatarSprite.setOrigin(0.5, 1);
    this.avatarSprite.setPosition(Math.round(this.avatarX), Math.round(this.avatarY + 11) + stepLift);

    if (this.avatarShadow) {
      this.avatarShadow.setPosition(Math.round(this.avatarX), Math.round(this.avatarY + 2));
      this.avatarShadow.setVisible(true);
    }

    this.updateAvatarDepth();
    if (this.scale.width < this.roomWorldW || this.scale.height < this.roomWorldH + 108) {
      this.updateCameraScroll();
    }
  }

  private updateAvatarDepth(): void {
    const depth = 1000 + (this.avatarCol + this.avatarRow) * 10;
    this.avatarSprite.setDepth(depth);
    this.avatarShadow?.setDepth(depth - 1);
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
      this.typingBubble.setVisible(false);
      return;
    }

    this.typingBubble.setVisible(true);
    this.typingDotsTimer += dt;
    const dotCount = (Math.floor(this.typingDotsTimer * 2.5) % 3) + 1;
    const dotsText = this.typingBubble.getData('dots') as Phaser.GameObjects.Text | undefined;
    dotsText?.setText('.'.repeat(dotCount));

    // Positioned to the upper-right of the avatar's head, matching the reference image!
    this.typingBubble.setPosition(Math.round(this.avatarX + 22), Math.round(this.avatarY - 82));
  }

  private updateSpeechBubbles(dt: number): void {
    const now = this.time.now;
    const baseY = this.avatarY - 108;

    for (let i = this.activeBubbles.length - 1; i >= 0; i--) {
      const b = this.activeBubbles[i];
      const age = now - b.data.createdAt;
      if (age >= b.data.durationMs) {
        b.portraitDomImg?.remove();
        b.container.destroy();
        this.activeBubbles.splice(i, 1);
        continue;
      }

      // Smooth upward float to stack slot
      b.currentOffsetY = Phaser.Math.Linear(b.currentOffsetY, b.targetOffsetY, Math.min(1, dt * 10));
      const bubbleX = Math.round(this.avatarX);
      const bubbleY = Math.round(baseY + b.currentOffsetY);
      b.container.setPosition(bubbleX, bubbleY);

      // Fade out gently in the last 1.2s
      const remaining = b.data.durationMs - age;
      const alpha = remaining < 1200 ? Math.max(0, remaining / 1200) : 1;
      b.container.setAlpha(alpha);

      if (b.portraitDomImg) {
        const cam = this.cameras.main;
        const zoom = cam.zoom || 1;
        const wx = bubbleX + b.portraitOffsetX;
        const wy = bubbleY + b.portraitOffsetY;
        const screenX = (wx - cam.scrollX) * zoom + (cam.width * (1 - zoom)) / 2;
        const screenY = (wy - cam.scrollY) * zoom + (cam.height * (1 - zoom)) / 2;
        b.portraitDomImg.style.left = `${Math.round(screenX)}px`;
        b.portraitDomImg.style.top = `${Math.round(screenY)}px`;
        b.portraitDomImg.style.width = `${Math.round(27 * zoom)}px`;
        b.portraitDomImg.style.height = `${Math.round(30 * zoom)}px`;
        b.portraitDomImg.style.opacity = `${alpha}`;
      }
    }
  }
}
