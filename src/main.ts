import './styles/main.css';

import { SoundEngine } from './audio/soundEngine';
import { getCharacterById } from './game/data/characters';
import { getUpgradeById, getUpgradeCost } from './game/data/upgrades';
import { GameEngine } from './game/engine/gameEngine';
import {
  buyUpgrade,
  loadSave,
  recordRunResult,
  refundAllUpgrades,
  setMuted,
  unlockCharacter,
} from './game/storage';
import type {
  CharacterId,
  GamePhase,
  RenderState,
  SaveData,
  StageId,
  TouchJoystickState,
  UpgradeId,
} from './game/types';
import { Renderer } from './graphics/renderer';
import { SpriteAtlas } from './graphics/spriteAtlas';
import { CAMERA_LABELS, type CameraMode } from './graphics3d/constants3d';
import { Renderer3D } from './graphics3d/renderer3d';
import { UIManager } from './ui/uiManager';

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

  const atlas = new SpriteAtlas();
  const sound = new SoundEngine(save.muted);

  let renderer3d: Renderer3D | null = null;
  let renderer: GameRenderer;
  let renderMode: '3d' | '2d' = '2d';

  try {
    if (!overlayCanvas) {
      throw new Error('Missing #overlay-canvas for 3D overlay.');
    }
    renderer3d = new Renderer3D(canvas, overlayCanvas, atlas);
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
        break;
      case 'barrelBreak':
        sound.playBarrelBreak();
        break;
      case 'emp':
        sound.playEmp();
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
        break;
      case 'chestTick':
        sound.playChestTick();
        break;
      case 'chestJackpot':
        sound.playChestJackpot();
        break;
      case 'evolution':
        sound.playEvolution();
        break;
      case 'bossAlert':
        sound.playBossAlert();
        break;
      case 'victory':
        sound.playVictory();
        break;
      case 'gameOver':
        sound.playGameOver();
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
    } else if (phase === 'paused' || phase === 'levelup' || phase === 'chest') {
      sound.setMusicDucked(true);
      if (phase === 'paused') {
        const ps = engine.getPauseStats();
        ui.showPause(ps.stats, ps.weapons, ps.passives);
      }
    } else if (phase === 'menu') {
      sound.stopMusic();
      joystickPointerId = null;
      joystickState = null;
      engine.setPointerJoystick(null);
    } else if (phase === 'gameover' || phase === 'victory') {
      sound.stopMusic();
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
      });
      save = updatedSave;
      ui.setSaveData(save);
      ui.showGameOver({
        ...summary,
        newRecord: summary.newRecord || newRecord,
      });
    },
    onPlaySfx: playSfxByName,
    onWaveAlert: (text) => ui.showWaveAlert(text),
  });

  ui = new UIManager(uiRoot, atlas, {
    onStartRun: (characterId: CharacterId, stageId: StageId) => {
      sound.unlock();
      sound.playUiClick();
      engine.startRun(characterId, stageId, save);
    },
    onUnlockCharacter: (characterId: CharacterId) => {
      sound.unlock();
      const charDef = getCharacterById(characterId);
      const res = unlockCharacter(save, characterId, charDef.unlockCost);
      if (res.ok) {
        save = res.save;
        sound.playChestJackpot();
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
    onUiClick: () => {
      sound.unlock();
      sound.playUiClick();
    },
    onChestTick: () => sound.playChestTick(),
    onChestReveal: (hasEvolution: boolean) => {
      if (hasEvolution) {
        sound.playEvolution();
      } else {
        sound.playChestJackpot();
      }
    },
  });

  // Initial state sync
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

  // Audio unlock on first gesture
  const unlockOnce = (): void => {
    sound.unlock();
    window.removeEventListener('pointerdown', unlockOnce);
    window.removeEventListener('keydown', unlockOnce);
  };
  window.addEventListener('pointerdown', unlockOnce, { passive: true });
  window.addEventListener('keydown', unlockOnce, { passive: true });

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
    if (e.code === 'KeyM' && !e.repeat) {
      sound.unlock();
      syncMute(!save.muted);
      return;
    }

    if (e.code === 'KeyC' && !e.repeat && engine.getPhase() === 'playing') {
      cycleCamera();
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
    joystickPointerId = null;
    joystickState = null;
    engine.setPointerJoystick(null);
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clearAllInputs);

  // Virtual touch/pointer joystick on canvas
  let joystickPointerId: number | null = null;
  let joystickState: TouchJoystickState | null = null;

  const onPointerDown = (e: PointerEvent): void => {
    if (engine.getPhase() !== 'playing') return;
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
  let menuPanTime = 0;

  const loop = (now: number): void => {
    const rawDt = Math.max(0, (now - lastTime) / 1000);
    lastTime = now;

    const phase = engine.getPhase();
    if (phase === 'menu') {
      menuPanTime += Math.min(rawDt, 0.05);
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
          elapsedSec: menuPanTime,
          cameraX: menuPanTime * 28,
          cameraY: stageId === 'hospital' ? Math.sin(menuPanTime * 0.25) * 35 : menuPanTime * 10,
        });
      }
    } else {
      engine.update(rawDt);
      renderer.render(engine.getRenderState());
    }

    requestAnimationFrame(loop);
  };

  requestAnimationFrame(loop);
}

bootstrap();
