import type {
  AchievementUnlockNotice,
  BossRadioCallout,
  CharacterId,
  ChestReward,
  DifficultyId,
  GamePhase,
  GraphicsQuality,
  HudState,
  LevelUpOption,
  PassiveInstance,
  PlayerStats,
  RunModifiers,
  RunSummary,
  SaveData,
  StageId,
  StoryScene,
  StorySpeakerId,
  UpgradeId,
  WeaponInstance,
} from '../game/types';
import { CutsceneView, type PortraitProvider } from './cutscene';
import { HudView, type InputHintMode } from './hud';
import type { IconProvider } from './icons';
import { MenusView, type MenuScreen } from './menus';
import { ModalsView } from './modals';

export type { InputHintMode } from './hud';
export type { IconProvider } from './icons';
export type { PortraitProvider } from './cutscene';

export interface UIManagerCallbacks {
  onStartRun: (
    characterId: CharacterId,
    stageId: StageId,
    difficultyId: DifficultyId,
    modifiers?: RunModifiers
  ) => void;
  onUnlockCharacter: (characterId: CharacterId) => void;
  onBuyUpgrade: (upgradeId: UpgradeId) => void;
  onRefundAll: () => void;
  onSelectLevelUp: (index: number) => void;
  onRerollLevelUp: () => void;
  onFinishChest: () => void;
  onPause: () => void;
  onResume: () => void;
  onRestart: () => void;
  onExitToMenu: () => void;
  onToggleMute: () => void;
  onCycleCamera?: () => void;
  onCycleQuality?: () => void;
  onDash?: () => void;
  onToggleFullscreen?: () => void;
  onInstallPwa?: () => void;
  onToggleStory?: () => void;
  onWatchStory?: (stageId: StageId, charId: CharacterId) => void;
  onCutsceneVoiceBlip?: (speaker: StorySpeakerId) => void;
  onCutsceneSlam?: () => void;
  onUiClick?: () => void;
  onChestTick?: () => void;
  onChestReveal?: (hasEvolution: boolean) => void;
}

const HUD_THROTTLE_MS = 80;

export class UIManager {
  private readonly root: HTMLElement;
  private readonly callbacks: UIManagerCallbacks;
  private readonly portraits: PortraitProvider | null;
  private readonly hud: HudView;
  private readonly menus: MenusView;
  private readonly modals: ModalsView;
  private readonly cutscene: CutsceneView;

  private phase: GamePhase = 'menu';
  private lastHudPushTime = 0;
  private pendingHudState: HudState | null = null;
  private lastHudKey = '';
  private keydownHandler: (e: KeyboardEvent) => void;

  constructor(
    root: HTMLElement,
    icons: IconProvider,
    callbacks: UIManagerCallbacks,
    portraits?: PortraitProvider
  ) {
    this.root = root;
    this.callbacks = callbacks;
    this.portraits = portraits ?? null;

    const click = () => this.callbacks.onUiClick?.();

    this.hud = new HudView(icons, {
      onToggleMute: () => {
        click();
        this.callbacks.onToggleMute();
      },
      onTogglePause: () => {
        click();
        if (this.phase === 'playing') {
          this.callbacks.onPause();
        } else if (this.phase === 'paused') {
          this.callbacks.onResume();
        }
      },
      onCycleCamera: () => {
        click();
        this.callbacks.onCycleCamera?.();
      },
      onToggleFullscreen: () => {
        click();
        this.callbacks.onToggleFullscreen?.();
      },
      onDash: () => this.callbacks.onDash?.(),
    });

    this.menus = new MenusView(icons, {
      onStartRun: (charId, stageId, diffId, mods) =>
        this.callbacks.onStartRun(charId, stageId, diffId, mods),
      onUnlockCharacter: (charId) => this.callbacks.onUnlockCharacter(charId),
      onBuyUpgrade: (upId) => this.callbacks.onBuyUpgrade(upId),
      onRefundAll: () => this.callbacks.onRefundAll(),
      onToggleMute: () => {
        click();
        this.callbacks.onToggleMute();
      },
      onToggleStory: () => this.callbacks.onToggleStory?.(),
      onWatchStory: (stageId, charId) => this.callbacks.onWatchStory?.(stageId, charId),
      onCycleQuality: () => this.callbacks.onCycleQuality?.(),
      onInstallPwa: () => {
        click();
        this.callbacks.onInstallPwa?.();
      },
      onUiClick: click,
    });

    this.cutscene = new CutsceneView(portraits, {
      onVoiceBlip: (speaker) => this.callbacks.onCutsceneVoiceBlip?.(speaker),
      onSlam: () => this.callbacks.onCutsceneSlam?.(),
      onUiClick: click,
    });

    this.modals = new ModalsView(icons, {
      onSelectLevelUp: (idx) => this.callbacks.onSelectLevelUp(idx),
      onRerollLevelUp: () => this.callbacks.onRerollLevelUp(),
      onFinishChest: () => this.callbacks.onFinishChest(),
      onResume: () => this.callbacks.onResume(),
      onRestart: () => this.callbacks.onRestart(),
      onExitToMenu: () => this.callbacks.onExitToMenu(),
      onOpenArmoryFromSummary: () => {
        this.callbacks.onExitToMenu();
        this.openMenuScreen('armory');
      },
      onCycleQuality: () => this.callbacks.onCycleQuality?.(),
      onUiClick: click,
      onChestTick: () => this.callbacks.onChestTick?.(),
      onChestReveal: (hasEvo) => this.callbacks.onChestReveal?.(hasEvo),
    });

    this.root.innerHTML = '';
    this.root.append(
      this.hud.element,
      this.menus.element,
      this.modals.element,
      this.cutscene.element
    );

    this.keydownHandler = (e: KeyboardEvent) => this.handleKeyDown(e);
    window.addEventListener('keydown', this.keydownHandler);
  }

  public setSaveData(save: SaveData): void {
    this.menus.setSaveData(save);
  }

  public setPhase(phase: GamePhase): void {
    this.phase = phase;

    if (phase === 'cutscene') {
      this.hud.hide();
      this.hud.clearWaveAlert();
      this.hud.clearRadioCallout();
      this.menus.hide();
      this.modals.hide();
      return;
    }

    if (this.cutscene.isActive()) {
      this.cutscene.hide();
    }

    if (phase === 'menu') {
      this.hud.hide();
      this.hud.clearWaveAlert();
      this.hud.clearRadioCallout();
      this.modals.hide();
      this.menus.show();
      this.lastHudKey = '';
      return;
    }

    this.menus.hide();
    this.hud.show();

    if (phase === 'playing') {
      this.modals.hide();
      if (this.pendingHudState) {
        this.hud.update(this.pendingHudState);
        this.pendingHudState = null;
      }
    }
  }

  public openMenuScreen(screen: MenuScreen): void {
    this.phase = 'menu';
    this.hud.hide();
    this.modals.hide();
    this.menus.show(screen);
  }

  public updateHud(state: HudState): void {
    this.pendingHudState = state;
    const now = performance.now();

    // Flush immediately on important changes so HUD feels crisp
    const fastKey = `${state.level}:${state.kills}:${state.muted ? 1 : 0}:${state.activeBoss?.name ?? ''}:${state.weapons.length}:${state.passives.length}`;
    const urgent = fastKey !== this.lastHudKey;

    if (urgent || now - this.lastHudPushTime >= HUD_THROTTLE_MS) {
      this.lastHudKey = fastKey;
      this.lastHudPushTime = now;
      this.hud.update(state);
    }
  }

  public showWaveAlert(text: string): void {
    this.hud.showWaveAlert(text);
  }

  public showAchievementToast(notice: AchievementUnlockNotice): void {
    this.hud.showAchievementToast(notice);
  }

  public showCutscene(scene: StoryScene, onDone: () => void): void {
    this.phase = 'cutscene';
    this.hud.hide();
    this.hud.clearWaveAlert();
    this.hud.clearRadioCallout();
    this.menus.hide();
    this.modals.hide();
    this.cutscene.show(scene, onDone);
  }

  public advanceCutscene(): void {
    this.cutscene.advance();
  }

  public skipCutscene(): void {
    this.cutscene.skip();
  }

  public showRadioCallout(callout: BossRadioCallout): void {
    const bustUrl = this.portraits
      ? this.portraits.getBustUrl(callout.speaker, callout.emotion, true)
      : '';
    this.hud.showRadioCallout(callout, bustUrl);
  }

  public showLevelUp(options: LevelUpOption[], rerollsLeft: number): void {
    this.phase = 'levelup';
    this.menus.hide();
    this.hud.show();
    this.modals.showLevelUp(options, rerollsLeft);
  }

  public showChest(rewards: ChestReward[]): void {
    this.phase = 'chest';
    this.menus.hide();
    this.hud.show();
    this.modals.showChest(rewards);
  }

  public showPause(
    stats: PlayerStats,
    weapons: WeaponInstance[],
    passives: PassiveInstance[]
  ): void {
    this.phase = 'paused';
    this.menus.hide();
    this.hud.show();
    this.modals.showPause(stats, weapons, passives);
  }

  public showGameOver(summary: RunSummary): void {
    this.phase = summary.victory ? 'victory' : 'gameover';
    this.menus.hide();
    this.hud.show();
    this.modals.showSummary(summary);
  }

  public getSelectedCharacter(): CharacterId {
    return this.menus.getSelectedCharacter();
  }

  public getSelectedStage(): StageId {
    return this.menus.getSelectedStage();
  }

  public getSelectedDifficulty(): DifficultyId {
    return this.menus.getSelectedDifficulty();
  }

  public getSelectedModifiers(): RunModifiers {
    return this.menus.getSelectedModifiers();
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.menus.setGraphicsQuality(quality);
    this.modals.setGraphicsQuality(quality);
  }

  public setInputHintMode(mode: InputHintMode, controllerLabel?: string): void {
    this.hud.setInputHintMode(mode, controllerLabel);
    this.menus.setInputHintMode(mode, controllerLabel);
    this.modals.setInputHintMode(mode);
    this.cutscene.setInputMode(mode);
  }

  public setFullscreenSupported(supported: boolean): void {
    this.hud.setFullscreenSupported(supported);
  }

  public setFullscreenActive(active: boolean): void {
    this.hud.setFullscreenActive(active);
  }

  public setInstallAvailable(available: boolean): void {
    this.menus.setInstallAvailable(available);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.repeat) return;

    const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;

    // Ace Attorney Cutscene: Space / Enter advances, Escape skips
    if (this.phase === 'cutscene' && this.cutscene.isActive()) {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        this.cutscene.advance();
        return;
      }
      if (e.code === 'Escape') {
        e.preventDefault();
        this.callbacks.onUiClick?.();
        this.cutscene.skip();
        return;
      }
      return;
    }

    // Level-up quick select: 1-4
    if (this.phase === 'levelup' && this.modals.getActiveModal() === 'levelup') {
      const idx =
        e.key === '1'
          ? 0
          : e.key === '2'
            ? 1
            : e.key === '3'
              ? 2
              : e.key === '4'
                ? 3
                : -1;
      if (idx >= 0 && idx < this.modals.getLevelUpCount()) {
        e.preventDefault();
        this.callbacks.onUiClick?.();
        this.callbacks.onSelectLevelUp(idx);
      }
      return;
    }

    // Supply chest: Space / Enter skips roulette or closes when done
    if (this.phase === 'chest' && this.modals.getActiveModal() === 'chest') {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        if (this.modals.isChestSpinning()) {
          this.modals.skipChestAnimation();
        } else {
          this.callbacks.onUiClick?.();
          this.callbacks.onFinishChest();
        }
      }
      return;
    }

    // Pause / Resume: Escape / P
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.phase === 'playing') {
        e.preventDefault();
        this.callbacks.onUiClick?.();
        this.callbacks.onPause();
        return;
      }
      if (this.phase === 'paused') {
        e.preventDefault();
        this.callbacks.onUiClick?.();
        this.callbacks.onResume();
        return;
      }
      if (this.phase === 'menu' && e.code === 'Escape') {
        if (this.menus.handleBack()) {
          e.preventDefault();
        }
      }
    }
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.keydownHandler);
    this.hud.dispose();
    this.modals.dispose();
    this.cutscene.dispose();
  }
}
