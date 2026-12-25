import './styles/main.css';

import { SoundEngine } from './audio/soundEngine';
import { evaluateAchievements } from './game/data/achievements';
import { getCharacterById } from './game/data/characters';
import { getBossCallout, getStageIntroScene, getStageVictoryScene } from './game/data/story';
import { getUpgradeById, getUpgradeCost } from './game/data/upgrades';
import { GameEngine } from './game/engine/gameEngine';
import {
  applyAchievements,
  buyUpgrade,
  loadSave,
  markStorySeen,
  recordRunResult,
  refundAllUpgrades,
  setGraphicsQuality,
  setMuted,
  setStoryEnabled,
  unlockCharacter,
} from './game/storage';
import type {
  AchievementId,
  AchievementUnlockNotice,
  CharacterId,
  DifficultyId,
  GamePhase,
  GraphicsQuality,
  RenderState,
  RunModifiers,
  SaveData,
  StageId,
  StoryScene,
  TouchJoystickState,
  UpgradeId,
} from './game/types';
import { PortraitAtlas } from './graphics/portraits';
import { Renderer } from './graphics/renderer';
import { SpriteAtlas } from './graphics/spriteAtlas';
import { CAMERA_LABELS, type CameraMode } from './graphics3d/constants3d';
import { Renderer3D } from './graphics3d/renderer3d';
import { GamepadManager } from './input/gamepadManager';
import { Haptics } from './input/haptics';
import { AndroidPlatform } from './platform/android';
import { type InputHintMode, UIManager } from './ui/uiManager';

interface GameRenderer {
  resize(): void;
  getViewportSize(): { width: number; height: number };
  render(state: RenderState): void;
}

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const overlayCanvas = document.getElementById('overlay-canvas') as HTMLCanvasElement | null;
  const uiRoot = document.getElementById('ui-root') as HTMLElement | null;

  if (!canvas || !uiRoot) {
    throw new Error('Missing #game-canvas or #ui-root elements.');
  }

  let save: SaveData = loadSave();

  // Retroactively unlock achievements earned by existing saves on startup
  {
    const retro = evaluateAchievements(save);
    if (retro.newlyUnlocked.length > 0) {
      save = applyAchievements(
        save,
        retro.newlyUnlocked.map((n) => n.id),
        retro.bonusScrap,
        retro.freeCharacters
      );
    }
  }

  let runUnlockedNotices: AchievementUnlockNotice[] = [];
  const runUnlockedIds = new Set<AchievementId>();

  const android = new AndroidPlatform();
  android.registerServiceWorker();

  const atlas = new SpriteAtlas();
  const portraits = new PortraitAtlas();
  const sound = new SoundEngine(save.muted);
  const haptics = new Haptics();
  haptics.setEnabled(!save.muted);

  let cutsceneActive = false;
  let cutsceneStageId: StageId = 'highway';
  let cutsceneCharId: CharacterId = 'elena';
  let activeRunCharId: CharacterId = 'elena';
  let lastBossUid: number | null = null;

  let renderer3d: Renderer3D | null = null;
  let renderer: GameRenderer;
  let renderMode: '3d' | '2d' = '2d';

  try {
    if (!overlayCanvas) {
      throw new Error('Missing #overlay-canvas for 3D overlay.');
    }
    renderer3d = new Renderer3D(canvas, overlayCanvas, atlas);
    renderer3d.setGraphicsQuality(save.graphicsQuality);
    renderer = renderer3d;
    renderMode = '3d';
  } catch (err) {
    console.warn('WebGL 3D unavailable, falling back to 2D Canvas renderer:', err);
    if (overlayCanvas) {
      overlayCanvas.style.display = 'none';
    }
    canvas.style.imageRendering = 'pixelated';
    renderer = new Renderer(canvas, atlas);
    renderMode = '2d';
  }

  // Expose read-only renderer status for QA verification
  try {
    const w = window as unknown as Record<string, unknown>;
    Object.defineProperty(w, '__OUTBREAK_RENDERER__', {
      configurable: true,
      enumerable: false,
      get: () => ({
        mode: renderMode,
        cameraMode: renderer3d ? renderer3d.getCameraMode() : null,
        graphicsQuality: save.graphicsQuality,
      }),
    });
  } catch {
    // Ignore if window property cannot be defined
  }

  const playSfxByName = (name: string): void => {
    switch (name) {
      case 'slash':
        sound.playSlash();
        break;
      case 'pistol':
        sound.playPistol();
        break;
      case 'knife':
        sound.playKnife();
        break;
      case 'shotgun':
        sound.playShotgun();
        break;
      case 'molotov':
        sound.playMolotov();
        break;
      case 'lightning':
        sound.playLightning();
        break;
      case 'hit':
        sound.playHit();
        break;
      case 'kill':
        sound.playKill();
        break;
      case 'playerHurt':
        sound.playPlayerHurt();
        haptics.pulse('hurt');
        break;
      case 'barrelBreak':
        sound.playBarrelBreak();
        break;
      case 'emp':
        sound.playEmp();
        haptics.pulse('emp');
        break;
      case 'cryo':
        sound.playCryo();
        break;
      case 'xp':
        sound.playXp('small');
        break;
      case 'pickupScrap':
        sound.playPickupScrap();
        break;
      case 'heal':
        sound.playHeal();
        break;
      case 'levelUp':
        sound.playLevelUp();
        haptics.pulse('levelup');
        break;
      case 'chestTick':
        sound.playChestTick();
        break;
      case 'chestJackpot':
        sound.playChestJackpot();
        haptics.pulse('chest');
        break;
      case 'evolution':
        sound.playEvolution();
        haptics.pulse('evolution');
        break;
      case 'bossAlert':
        sound.playBossAlert();
        haptics.pulse('boss');
        break;
      case 'victory':
        sound.playVictory();
        break;
      case 'gameOver':
        sound.playGameOver();
        break;
      case 'dash':
        sound.playDash();
        haptics.pulse('hit');
        break;
      case 'comboTier':
        sound.playComboTier(Math.max(1, engine.getRenderState().player.comboTier));
        break;
      case 'beaconTick':
        sound.playBeaconTick();
        break;
      case 'beaconCapture':
        sound.playBeaconCapture();
        haptics.pulse('chest');
        break;
      case 'bossTelegraph':
        sound.playBossTelegraph();
        break;
      case 'necroSummon':
        sound.playNecroSummon();
        break;
      case 'uiClick':
        sound.playUiClick();
        break;
      default:
        break;
    }
  };

  let ui!: UIManager;
  let engine!: GameEngine;
  let gamepad!: GamepadManager;

  let currentInputMode: InputHintMode = android.isTouchDevice() ? 'touch' : 'keyboard';
  let currentControllerLabel = '';
  let lastTouchTimestamp = 0;

  const setInputMode = (mode: InputHintMode, label = ''): void => {
    const nextLabel = mode === 'gamepad' ? label : '';
    if (currentInputMode === mode && currentControllerLabel === nextLabel) return;
    currentInputMode = mode;
    currentControllerLabel = nextLabel;
    ui.setInputHintMode(mode, nextLabel || undefined);
  };

  const playCutscene = (scene: StoryScene, onComplete: () => void): void => {
    cutsceneActive = true;
    cutsceneStageId = scene.stageId;
    sound.setBossMusic(false);
    sound.stopMusic();
    sound.startBriefingMusic();
    renderer3d?.setCutsceneMode(true);
    joystickPointerId = null;
    joystickState = null;
    engine.setPointerJoystick(null);
    engine.setGamepadMove(0, 0);
    ui.showCutscene(scene, () => {
      cutsceneActive = false;
      renderer3d?.setCutsceneMode(false);
      sound.stopBriefingMusic();
      save = markStorySeen(save, scene.id);
      ui.setSaveData(save);
      onComplete();
    });
  };

  const QUALITY_ORDER: GraphicsQuality[] = ['high', 'medium', 'low'];
  const QUALITY_LABELS: Record<GraphicsQuality, string> = {
    high: 'ALTA',
    medium: 'MEDIA',
    low: 'BAJA',
  };

  const cycleQuality = (): void => {
    const idx = QUALITY_ORDER.indexOf(save.graphicsQuality);
    const next: GraphicsQuality = QUALITY_ORDER[(idx + 1) % QUALITY_ORDER.length];
    save = setGraphicsQuality(save, next);
    renderer3d?.setGraphicsQuality(next);
    ui.setGraphicsQuality(next);
    ui.setSaveData(save);
    sound.unlock();
    sound.playUiClick();
    if (engine.getPhase() !== 'menu') {
      ui.showWaveAlert(`CALIDAD: ${QUALITY_LABELS[next]}`);
    }
  };

  const triggerDash = (): void => {
    if (cutsceneActive || engine.getPhase() !== 'playing') return;
    engine.triggerDash();
  };

  const cycleCamera = (): void => {
    if (!renderer3d) return;
    const next: CameraMode = renderer3d.cycleCameraMode();
    sound.unlock();
    sound.playUiClick();
    ui.showWaveAlert(`CÁMARA: ${CAMERA_LABELS[next]}`);
  };

  const syncMute = (muted: boolean): void => {
    save = setMuted(save, muted);
    sound.setMuted(muted);
    haptics.setEnabled(!muted);
    engine.setMuted(muted);
    ui.setSaveData(save);
    if (engine.getPhase() !== 'menu') {
      ui.updateHud(engine.getHudState());
    }
  };

  const handlePhaseChange = (phase: GamePhase): void => {
    ui.setPhase(phase);

    if (phase === 'playing') {
      sound.startMusic();
      sound.setMusicDucked(false);
      void android.acquireWakeLock();
    } else if (phase === 'paused' || phase === 'levelup' || phase === 'chest') {
      sound.setMusicDucked(true);
      if (phase === 'paused') {
        const ps = engine.getPauseStats();
        ui.showPause(ps.stats, ps.weapons, ps.passives);
      }
    } else if (phase === 'menu') {
      sound.setBossMusic(false);
      sound.stopMusic();
      if (!cutsceneActive) {
        sound.stopBriefingMusic();
      }
      void android.releaseWakeLock();
      lastBossUid = null;
      joystickPointerId = null;
      joystickState = null;
      engine.setPointerJoystick(null);
    } else if (phase === 'gameover' || phase === 'victory') {
      sound.setBossMusic(false);
      sound.stopMusic();
      void android.releaseWakeLock();
      lastBossUid = null;
      joystickPointerId = null;
      joystickState = null;
      engine.setPointerJoystick(null);
    }
  };

  engine = new GameEngine({
    onPhaseChange: handlePhaseChange,
    onHudUpdate: (hud) => ui.updateHud(hud),
    onLevelUp: (options, rerollsLeft) => ui.showLevelUp(options, rerollsLeft),
    onChestOpen: (rewards) => ui.showChest(rewards),
    onGameOver: (summary) => {
      const { save: updatedSave, newRecord } = recordRunResult(save, {
        stageId: summary.stageId,
        elapsedSec: summary.elapsedSec,
        kills: summary.kills,
        scrapEarned: summary.scrapEarned,
        victory: summary.victory,
        newlyUnlocked: summary.unlockedCharacters,
        bossesKilled: summary.bossesKilled,
        chestsOpened: summary.chestsOpened,
        evolutionsCount: summary.evolutionsCount,
        maxLevelReached: summary.level,
        maxWeaponLevelReached: summary.maxWeaponLevel,
        beaconsCaptured: summary.beaconsCaptured,
        maxCombo: summary.maxCombo,
      });
      save = updatedSave;

      const evalRes = evaluateAchievements(save);
      if (evalRes.newlyUnlocked.length > 0) {
        save = applyAchievements(
          save,
          evalRes.newlyUnlocked.map((n) => n.id),
          evalRes.bonusScrap,
          evalRes.freeCharacters
        );
        for (const notice of evalRes.newlyUnlocked) {
          if (!runUnlockedIds.has(notice.id)) {
            runUnlockedIds.add(notice.id);
            runUnlockedNotices.push(notice);
          }
        }
      }

      ui.setSaveData(save);
      const finalSummary = {
        ...summary,
        newRecord: summary.newRecord || newRecord,
        newlyUnlockedAchievements: [...runUnlockedNotices],
      };

      if (summary.victory && save.storyEnabled) {
        cutsceneCharId = summary.characterId;
        playCutscene(getStageVictoryScene(summary.stageId, summary.characterId), () => {
          ui.showGameOver(finalSummary);
        });
      } else {
        ui.showGameOver(finalSummary);
      }
    },
    onPlaySfx: playSfxByName,
    onWaveAlert: (text) => ui.showWaveAlert(text),
    onAchievementUnlocked: (notice) => {
      if (!save.unlockedAchievements.includes(notice.id)) {
        save = applyAchievements(save, [notice.id], notice.scrapBonus);
        ui.setSaveData(save);
      }
      if (!runUnlockedIds.has(notice.id)) {
        runUnlockedIds.add(notice.id);
        runUnlockedNotices.push(notice);
      }
      sound.playEvolution();
      haptics.pulse('levelup');
      ui.showAchievementToast(notice);
    },
  });

  ui = new UIManager(
    uiRoot,
    atlas,
    {
      onStartRun: (
        characterId: CharacterId,
        stageId: StageId,
        difficultyId?: DifficultyId,
        modifiers?: RunModifiers
      ) => {
        runUnlockedNotices = [];
        runUnlockedIds.clear();
        lastBossUid = null;
        activeRunCharId = characterId;
        cutsceneCharId = characterId;
        const resolvedDiff = difficultyId ?? ui.getSelectedDifficulty();
        const resolvedMods: RunModifiers = modifiers ?? ui.getSelectedModifiers();
        sound.unlock();
        sound.playUiClick();
        if (save.storyEnabled) {
          playCutscene(getStageIntroScene(stageId, characterId), () => {
            engine.startRun(characterId, stageId, save, resolvedDiff, resolvedMods);
          });
        } else {
          engine.startRun(characterId, stageId, save, resolvedDiff, resolvedMods);
        }
      },
      onToggleStory: () => {
        sound.unlock();
        sound.playUiClick();
        save = setStoryEnabled(save, !save.storyEnabled);
        ui.setSaveData(save);
      },
      onWatchStory: (stageId: StageId, characterId: CharacterId) => {
        sound.unlock();
        sound.playUiClick();
        cutsceneCharId = characterId;
        playCutscene(getStageIntroScene(stageId, characterId), () => {
          ui.openMenuScreen('setup');
        });
      },
      onCutsceneVoiceBlip: (speaker) => {
        sound.playVoiceBlip(speaker);
      },
      onCutsceneSlam: () => {
        sound.playStorySlam();
        haptics.pulse('boss');
      },
    onUnlockCharacter: (characterId: CharacterId) => {
      sound.unlock();
      const charDef = getCharacterById(characterId);
      const res = unlockCharacter(save, characterId, charDef.unlockCost);
      if (res.ok) {
        save = res.save;
        sound.playChestJackpot();
        haptics.pulse('chest');
        ui.setSaveData(save);
      } else {
        sound.playUiClick();
      }
    },
    onBuyUpgrade: (upgradeId: UpgradeId) => {
      sound.unlock();
      const upDef = getUpgradeById(upgradeId);
      const currentLevel = save.upgrades[upgradeId] ?? 0;
      const cost = getUpgradeCost(upgradeId, currentLevel);
      const res = buyUpgrade(save, upgradeId, cost, upDef.maxLevel);
      if (res.ok) {
        save = res.save;
        sound.playPickupScrap();
        ui.setSaveData(save);
      } else {
        sound.playUiClick();
      }
    },
    onRefundAll: () => {
      sound.unlock();
      save = refundAllUpgrades(save, (id, lvl) => getUpgradeCost(id, lvl));
      sound.playBarrelBreak();
      ui.setSaveData(save);
    },
    onSelectLevelUp: (index: number) => {
      sound.unlock();
      sound.playUiClick();
      engine.selectLevelUpOption(index);
    },
    onRerollLevelUp: () => {
      sound.unlock();
      sound.playUiClick();
      engine.rerollLevelUp();
    },
    onFinishChest: () => {
      sound.unlock();
      sound.playUiClick();
      engine.finishChest();
    },
    onPause: () => engine.pause(),
    onResume: () => engine.resume(),
    onRestart: () => {
      runUnlockedNotices = [];
      runUnlockedIds.clear();
      lastBossUid = null;
      sound.unlock();
      sound.playUiClick();
      engine.restart();
    },
    onExitToMenu: () => {
      sound.unlock();
      sound.playUiClick();
      engine.exitToMenu();
    },
    onToggleMute: () => {
      sound.unlock();
      syncMute(!save.muted);
    },
    onCycleCamera: cycleCamera,
    onCycleQuality: cycleQuality,
    onDash: triggerDash,
    onToggleFullscreen: () => {
      sound.unlock();
      sound.playUiClick();
      void android.toggleFullscreen();
    },
    onInstallPwa: () => {
      sound.unlock();
      sound.playUiClick();
      void android.promptInstall();
    },
    onUiClick: () => {
      sound.unlock();
      sound.playUiClick();
    },
    onChestTick: () => sound.playChestTick(),
    onChestReveal: (hasEvolution: boolean) => {
      if (hasEvolution) {
        sound.playEvolution();
        haptics.pulse('evolution');
      } else {
        sound.playChestJackpot();
        haptics.pulse('chest');
      }
    },
  },
    portraits
  );

  // Xbox / standard Gamepad manager
  gamepad = new GamepadManager(uiRoot, {
    onConnectionChange: (connected, label) => {
      const displayLabel = label || 'Control';
      if (connected) {
        setInputMode('gamepad', displayLabel);
      } else if (currentInputMode === 'gamepad') {
        setInputMode(android.isTouchDevice() ? 'touch' : 'keyboard');
      }
      if (engine.getPhase() !== 'menu') {
        ui.showWaveAlert(
          connected
            ? `🎮 ${displayLabel.toUpperCase()} CONECTADO`
            : `🎮 ${displayLabel.toUpperCase()} DESCONECTADO`
        );
      }
    },
    onMove: (x, y) => {
      engine.setGamepadMove(x, y);
    },
    onPauseToggle: () => {
      sound.unlock();
      const phase = engine.getPhase();
      if (phase === 'playing') {
        sound.playUiClick();
        engine.pause();
      } else if (phase === 'paused') {
        sound.playUiClick();
        engine.resume();
      }
    },
    onCycleCamera: () => {
      cycleCamera();
    },
    onDash: () => {
      triggerDash();
    },
    onToggleMute: () => {
      sound.unlock();
      syncMute(!save.muted);
    },
    onUiAction: () => {
      sound.unlock();
      sound.playUiClick();
    },
    onInputActive: (label) => {
      setInputMode('gamepad', label || gamepad.getLabel());
    },
    onCutsceneAdvance: () => {
      if (cutsceneActive) ui.advanceCutscene();
    },
    onCutsceneSkip: () => {
      if (cutsceneActive) ui.skipCutscene();
    },
  });

  // Expose read-only input & story status for QA verification
  try {
    const w = window as unknown as Record<string, unknown>;
    Object.defineProperty(w, '__OUTBREAK_INPUT__', {
      configurable: true,
      enumerable: false,
      get: () => ({
        gamepadConnected: gamepad.isConnected(),
        gamepadLabel: gamepad.getLabel(),
        isTouch: android.isTouchDevice(),
      }),
    });
    Object.defineProperty(w, '__OUTBREAK_STORY__', {
      configurable: true,
      enumerable: false,
      get: () => ({
        active: cutsceneActive,
        storyEnabled: save.storyEnabled,
        seenCount: save.seenStories.length,
      }),
    });
  } catch {
    // Ignore if window property cannot be defined
  }

  // Android fullscreen & PWA install wiring
  ui.setFullscreenSupported(android.isFullscreenSupported());
  ui.setFullscreenActive(android.isFullscreen());
  android.onFullscreenChange((active) => ui.setFullscreenActive(active));

  ui.setInstallAvailable(android.canInstall());
  android.onInstallAvailabilityChange((available) => ui.setInstallAvailable(available));

  // Initial state sync
  ui.setGraphicsQuality(save.graphicsQuality);
  ui.setInputHintMode(currentInputMode);
  ui.setSaveData(save);
  ui.setPhase('menu');

  // Responsive canvas sizing
  const handleResize = (): void => {
    renderer.resize();
    const { width, height } = renderer.getViewportSize();
    engine.setViewportSize(width, height);
  };
  handleResize();
  window.addEventListener('resize', handleResize);

  // Audio unlock on first gesture (including touchstart for Android Chrome)
  const unlockOnce = (): void => {
    sound.unlock();
    window.removeEventListener('pointerdown', unlockOnce);
    window.removeEventListener('touchstart', unlockOnce);
    window.removeEventListener('keydown', unlockOnce);
  };
  window.addEventListener('pointerdown', unlockOnce, { passive: true });
  window.addEventListener('touchstart', unlockOnce, { passive: true });
  window.addEventListener('keydown', unlockOnce, { passive: true });

  // Detect real mouse movement to clear gamepad focus ring on desktop
  let lastMouseX: number | null = null;
  let lastMouseY: number | null = null;
  window.addEventListener(
    'mousemove',
    (e: MouseEvent) => {
      if (performance.now() - lastTouchTimestamp < 600) return;
      if (lastMouseX === null || lastMouseY === null) {
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        return;
      }
      if (Math.hypot(e.clientX - lastMouseX, e.clientY - lastMouseY) > 8) {
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        gamepad.clearFocus();
        if (currentInputMode === 'gamepad') {
          setInputMode('keyboard');
        }
      }
    },
    { passive: true }
  );

  // Track touch interaction timestamp & switch hint mode smoothly
  window.addEventListener(
    'touchstart',
    () => {
      lastTouchTimestamp = performance.now();
      gamepad.clearFocus();
      if (currentInputMode !== 'touch') {
        setInputMode('touch');
      }
    },
    { passive: true }
  );

  // Keyboard movement + mute/camera shortcuts
  const MOVEMENT_KEYS = new Set([
    'KeyW',
    'KeyA',
    'KeyS',
    'KeyD',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
  ]);

  const onKeyDown = (e: KeyboardEvent): void => {
    gamepad.clearFocus();
    if (currentInputMode !== 'keyboard' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      setInputMode('keyboard');
    }

    if (e.code === 'KeyM' && !e.repeat) {
      sound.unlock();
      syncMute(!save.muted);
      return;
    }

    if (e.code === 'KeyC' && !e.repeat && !cutsceneActive && engine.getPhase() === 'playing') {
      cycleCamera();
      return;
    }

    if (
      (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') &&
      !e.repeat &&
      !cutsceneActive &&
      engine.getPhase() === 'playing'
    ) {
      e.preventDefault();
      triggerDash();
      return;
    }

    if (MOVEMENT_KEYS.has(e.code)) {
      if (engine.getPhase() === 'playing') {
        e.preventDefault();
      }
      engine.setInputKey(e.code, true);
    } else if (e.code === 'Space' && engine.getPhase() === 'playing') {
      e.preventDefault();
    }
  };

  const onKeyUp = (e: KeyboardEvent): void => {
    if (MOVEMENT_KEYS.has(e.code)) {
      engine.setInputKey(e.code, false);
    }
  };

  const clearAllInputs = (): void => {
    for (const code of MOVEMENT_KEYS) {
      engine.setInputKey(code, false);
    }
    engine.setGamepadMove(0, 0);
    joystickPointerId = null;
    joystickState = null;
    engine.setPointerJoystick(null);
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clearAllInputs);

  // Multi-touch-safe virtual touch/pointer joystick on canvas
  let joystickPointerId: number | null = null;
  let joystickState: TouchJoystickState | null = null;

  const onPointerDown = (e: PointerEvent): void => {
    gamepad.clearFocus();
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      lastTouchTimestamp = performance.now();
      setInputMode('touch');
    }

    if (cutsceneActive || engine.getPhase() !== 'playing') return;
    if (joystickPointerId !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    joystickPointerId = e.pointerId;
    joystickState = {
      active: true,
      originX: e.clientX,
      originY: e.clientY,
      curX: e.clientX,
      curY: e.clientY,
    };
    engine.setPointerJoystick({ ...joystickState });
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if capture is unavailable
    }
  };

  const onPointerMove = (e: PointerEvent): void => {
    if (joystickPointerId !== e.pointerId || !joystickState) return;
    joystickState.curX = e.clientX;
    joystickState.curY = e.clientY;
    engine.setPointerJoystick({ ...joystickState });
  };

  const onPointerEnd = (e: PointerEvent): void => {
    if (joystickPointerId !== e.pointerId) return;
    joystickPointerId = null;
    joystickState = null;
    engine.setPointerJoystick(null);
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerEnd);
  window.addEventListener('pointercancel', onPointerEnd);

  // Main animation loop
  let lastTime = performance.now();

  const loop = (now: number): void => {
    const rawDt = Math.max(0, (now - lastTime) / 1000);
    lastTime = now;
    const clampedDt = Math.min(rawDt, 0.05);

    const phase = engine.getPhase();
    const effectivePhase: GamePhase = cutsceneActive ? 'cutscene' : phase;
    gamepad.update(clampedDt, effectivePhase);

    if (cutsceneActive) {
      const baseState = engine.getRenderState();
      renderer.render({
        ...baseState,
        stageId: cutsceneStageId,
        elapsedSec: 0,
        cameraX: baseState.player.x,
        cameraY: baseState.player.y,
        player: {
          ...baseState.player,
          characterId: cutsceneCharId,
        },
      });
    } else if (phase === 'menu') {
      const baseState = engine.getRenderState();
      const stageId = ui.getSelectedStage();
      const characterId = ui.getSelectedCharacter();

      if (renderMode === '3d') {
        renderer.render({
          ...baseState,
          stageId,
          elapsedSec: 0,
          cameraX: 0,
          cameraY: 0,
          player: {
            ...baseState.player,
            characterId,
          },
        });
      } else {
        renderer.render({
          ...baseState,
          stageId,
          elapsedSec: now / 1000,
          cameraX: stageId === 'rooftop' ? Math.sin((now / 1000) * 0.2) * 80 : (now / 1000) * 28,
          cameraY:
            stageId === 'hospital' || stageId === 'subway' || stageId === 'biolab' || stageId === 'rooftop'
              ? Math.sin((now / 1000) * 0.25) * 35
              : (now / 1000) * 10,
        });
      }
    } else {
      engine.update(rawDt);
      const rs = engine.getRenderState();
      const hasLiveBoss = Boolean(rs.activeBoss && !rs.activeBoss.dead);
      sound.setBossMusic(phase === 'playing' && hasLiveBoss);
      if (phase === 'playing' && hasLiveBoss && rs.activeBoss && rs.activeBoss.uid !== lastBossUid) {
        lastBossUid = rs.activeBoss.uid;
        ui.showRadioCallout(getBossCallout(rs.activeBoss.type, activeRunCharId));
      }
      renderer.render(rs);
    }

    requestAnimationFrame(loop);
  };

  requestAnimationFrame(loop);
}

bootstrap();
