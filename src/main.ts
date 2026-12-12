import Phaser from 'phaser';
import { LoftAudio } from './audio';
import { AVATAR_COLOR_PRESETS, DEFAULT_AVATAR_COLORS, normalizeAvatarColors } from './avatarRenderer';
import { loadSetting, saveSetting } from './platform';
import { LoftScene } from './scenes/LoftScene';
import type { AvatarColorPart, AvatarColors, GameHandle } from './types';

async function bootstrap(): Promise<void> {
  // Ensure offline Silkscreen pixel font is ready before rendering canvas text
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

  // Handle WebGL context loss gracefully & disable right-click menu on canvas for tile removal
  phaserGame.canvas?.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
  });
  phaserGame.canvas?.addEventListener('contextmenu', (e) => {
    e.preventDefault();
  });

  // Wire up minimal retro DOM controls
  const titleOverlay = document.getElementById('title-overlay') as HTMLDivElement;
  const startBtn = document.getElementById('start-btn') as HTMLButtonElement;
  const topHud = document.getElementById('top-hud') as HTMLDivElement;
  const chatDock = document.getElementById('chat-dock') as HTMLDivElement;
  const habboBtn = document.getElementById('habbo-btn') as HTMLButtonElement;
  const styleBtn = document.getElementById('style-btn') as HTMLButtonElement;
  const customizePanel = document.getElementById('customize-panel') as HTMLDivElement;
  const customizeRows = document.getElementById('customize-rows') as HTMLDivElement;
  const customizeClose = document.getElementById('customize-close') as HTMLButtonElement;
  const customizeReset = document.getElementById('customize-reset') as HTMLButtonElement;
  const habboTitleInput = document.getElementById('habbo-title-input') as HTMLInputElement;
  const habboTitleLoad = document.getElementById('habbo-title-load') as HTMLButtonElement;
  const habboTitleStatus = document.getElementById('habbo-title-status') as HTMLDivElement;
  const habboPanelInput = document.getElementById('habbo-panel-input') as HTMLInputElement;
  const habboPanelLoad = document.getElementById('habbo-panel-load') as HTMLButtonElement;
  const habboPanelClear = document.getElementById('habbo-panel-clear') as HTMLButtonElement;
  const habboPanelStatus = document.getElementById('habbo-panel-status') as HTMLDivElement;
  const expandBtn = document.getElementById('expand-btn') as HTMLButtonElement;
  const buildHint = document.getElementById('build-hint') as HTMLDivElement;
  const propsBtn = document.getElementById('props-btn') as HTMLButtonElement;
  const muteBtn = document.getElementById('mute-btn') as HTMLButtonElement;
  const chatForm = document.getElementById('chat-form') as HTMLFormElement;
  const chatInput = document.getElementById('chat-input') as HTMLInputElement;
  const nameBtn = document.getElementById('name-btn') as HTMLButtonElement;
  const nameModal = document.getElementById('name-modal') as HTMLDivElement;
  const nicknameInput = document.getElementById('nickname-input') as HTMLInputElement;
  const nameSaveBtn = document.getElementById('name-save') as HTMLButtonElement;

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
    styleBtn.classList.toggle('active', open);
    if (open) {
      syncStylePanelUI();
    }
  };

  const setHabboStatusUI = (text: string, state: 'idle' | 'ok' | 'err' = 'idle') => {
    habboPanelStatus.textContent = text;
    habboPanelStatus.className = `habbo-status${state === 'idle' ? '' : ` ${state}`}`;
    habboTitleStatus.textContent = state === 'idle' ? '' : text;
    habboTitleStatus.className = `habbo-title-status${state === 'idle' ? '' : ` ${state}`}`;
  };

  const syncHabboUI = () => {
    const active = loftScene.getHabboUsername();
    habboBtn.classList.toggle('active', active.length > 0);
    if (active) {
      habboPanelInput.value = active;
      habboTitleInput.value = active;
      setHabboStatusUI(`Loaded: ${active}`, 'ok');
    } else {
      setHabboStatusUI('Using default avatar', 'idle');
    }
  };

  const applyHabboUsername = async (rawName: string): Promise<boolean> => {
    const clean = rawName.trim().slice(0, 32);
    if (!clean) {
      loftScene.clearHabboUsername();
      saveSetting('habbo_username', '');
      habboPanelInput.value = '';
      habboTitleInput.value = '';
      syncHabboUI();
      return true;
    }

    setHabboStatusUI(`Loading ${clean}...`, 'idle');
    habboTitleStatus.textContent = `Loading ${clean}...`;
    habboTitleStatus.className = 'habbo-title-status';

    const ok = await loftScene.setHabboUsername(clean);
    if (ok) {
      saveSetting('habbo_username', clean);
      syncHabboUI();
      return true;
    }
    habboBtn.classList.toggle('active', loftScene.getHabboUsername().length > 0);
    setHabboStatusUI(`Could not load "${clean}"`, 'err');
    return false;
  };

  // Build customization rows dynamically from AVATAR_COLOR_PRESETS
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
    });
    pickerByPart.set(part, picker);
    pickerWrap.appendChild(picker);
    strip.appendChild(pickerWrap);

    row.append(head, strip);
    customizeRows.appendChild(row);
  }
  syncStylePanelUI();

  const updateMuteUI = () => {
    const muted = audio.isMuted();
    muteBtn.textContent = muted ? 'Sound: Off' : 'Sound: On';
    muteBtn.classList.toggle('active', !muted);
  };

  const updatePropsUI = () => {
    const enabled = loftScene.getPropsEnabled();
    propsBtn.textContent = enabled ? 'Props: On' : 'Props: Off';
    propsBtn.classList.toggle('active', enabled);
  };

  const updateBuildUI = () => {
    const enabled = loftScene.getBuildMode();
    expandBtn.textContent = enabled ? 'Expand: On' : 'Expand: Off';
    expandBtn.classList.toggle('build-active', enabled);
    buildHint.classList.toggle('visible', enabled && !topHud.classList.contains('hidden-hud'));
  };

  const enterLoft = () => {
    if (titleOverlay.classList.contains('hidden')) return;
    const typedHabbo = habboTitleInput.value.trim();
    if (typedHabbo && typedHabbo.toLowerCase() !== loftScene.getHabboUsername().toLowerCase()) {
      void applyHabboUsername(typedHabbo);
    }
    titleOverlay.classList.add('hidden');
    topHud.classList.remove('hidden-hud');
    chatDock.classList.remove('hidden-hud');
    loftScene.startPlaying();
    updateMuteUI();
    updatePropsUI();
    updateBuildUI();
    syncStylePanelUI();
    syncHabboUI();
  };

  startBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    enterLoft();
  });

  titleOverlay.addEventListener('click', (e) => {
    if (e.target === titleOverlay) {
      enterLoft();
    }
  });

  habboBtn.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    const shouldOpen = !customizePanel.classList.contains('open');
    setStylePanelOpen(shouldOpen);
    if (shouldOpen) {
      habboPanelInput.focus();
      habboPanelInput.select();
    }
  });

  habboTitleLoad.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.unlockAndStart();
    audio.playClick();
    void applyHabboUsername(habboTitleInput.value);
  });

  habboTitleInput.addEventListener('focus', () => loftScene.setInputFocused(true));
  habboTitleInput.addEventListener('blur', () => loftScene.setInputFocused(false));
  habboTitleInput.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      audio.unlockAndStart();
      audio.playClick();
      void applyHabboUsername(habboTitleInput.value);
    }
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

  habboPanelInput.addEventListener('focus', () => loftScene.setInputFocused(true));
  habboPanelInput.addEventListener('blur', () => loftScene.setInputFocused(false));
  habboPanelInput.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      audio.unlockAndStart();
      audio.playClick();
      void applyHabboUsername(habboPanelInput.value);
    } else if (e.key === 'Escape') {
      habboPanelInput.blur();
    }
  });

  styleBtn.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    setStylePanelOpen(!customizePanel.classList.contains('open'));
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
  });

  muteBtn.addEventListener('click', () => {
    audio.unlockAndStart();
    const nextMuted = !audio.isMuted();
    audio.setMuted(nextMuted);
    saveSetting('muted', nextMuted ? '1' : '0');
    updateMuteUI();
  });

  expandBtn.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    loftScene.setBuildMode(!loftScene.getBuildMode());
    updateBuildUI();
  });

  propsBtn.addEventListener('click', () => {
    audio.unlockAndStart();
    audio.playClick();
    loftScene.setPropsEnabled(!loftScene.getPropsEnabled());
    updatePropsUI();
  });

  // Chat input typing indicator & submission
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
    if (e.key === 'Escape') {
      chatInput.blur();
    }
  });

  chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    audio.unlockAndStart();
    const msg = chatInput.value.trim();
    if (msg) {
      loftScene.sendChat(msg);
      chatInput.value = '';
    }
    loftScene.setTyping(false);
    chatInput.blur();
  });

  // Press Enter anywhere during gameplay to start typing or enter loft from title
  window.addEventListener('keydown', (e) => {
    if (nameModal.classList.contains('open')) {
      if (e.key === 'Escape') {
        nameModal.classList.remove('open');
        loftScene.setInputFocused(false);
      }
      return;
    }

    if (!titleOverlay.classList.contains('hidden')) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        enterLoft();
      }
      return;
    }

    if (document.activeElement !== chatInput) {
      if (e.key === 'Enter') {
        e.preventDefault();
        chatInput.focus();
      } else if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        audio.unlockAndStart();
        audio.playClick();
        setStylePanelOpen(!customizePanel.classList.contains('open'));
      } else if (e.key === 'b' || e.key === 'B') {
        e.preventDefault();
        audio.unlockAndStart();
        audio.playClick();
        loftScene.setBuildMode(!loftScene.getBuildMode());
        updateBuildUI();
      } else if (e.key === 'Escape') {
        if (customizePanel.classList.contains('open')) {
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

  // Nickname modal
  const closeNameModal = (save: boolean) => {
    if (save) {
      const nextName = nicknameInput.value.trim().slice(0, 16) || 'You';
      loftScene.setNickname(nextName);
      nameBtn.textContent = nextName;
      saveSetting('nickname', nextName);
    }
    nameModal.classList.remove('open');
    loftScene.setInputFocused(false);
  };

  nameBtn.addEventListener('click', () => {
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
  nameModal.addEventListener('click', (e) => {
    if (e.target === nameModal) closeNameModal(false);
  });

  // Hydrate saved nickname, mute state, avatar colors & habbo username asynchronously without blocking boot
  void Promise.all([
    loadSetting('nickname', 'You'),
    loadSetting('muted', '0'),
    loadSetting('avatar_colors', ''),
    loadSetting('habbo_username', ''),
  ]).then(([savedName, savedMuted, savedColorsRaw, savedHabbo]) => {
    if (savedName) {
      loftScene.setNickname(savedName);
      nameBtn.textContent = loftScene.getNickname();
      nicknameInput.value = loftScene.getNickname();
    }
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
        // Ignore malformed saved JSON
      }
    }
    if (savedHabbo) {
      habboTitleInput.value = savedHabbo;
      habboPanelInput.value = savedHabbo;
      void applyHabboUsername(savedHabbo);
    }
  });

  // Typed window.game handle for deterministic verification & playtesting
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
      updatePropsUI();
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
    },
    resetAvatarColors() {
      const updated = loftScene.resetAvatarColors();
      persistColors(updated);
      syncStylePanelUI();
    },
    setHabboUsername(username: string) {
      return applyHabboUsername(username);
    },
    clearHabboUsername() {
      void applyHabboUsername('');
    },
  };

  window.game = handle;
}

void bootstrap();
