import {
  ACHIEVEMENT_BY_ID,
  ACHIEVEMENTS,
  CHARACTERS,
  DIFFICULTIES,
  DIFFICULTY_IDS,
  EVOLUTION_RECIPES,
  getAchievementProgress,
  getPassiveById,
  getStageScrapMultiplier,
  getUpgradeCost,
  getWeaponById,
  isDifficultyUnlocked,
  isStageUnlocked,
  isUpgradeUnlocked,
  isWeaponUnlocked,
  STAGE_IDS,
  STAGES,
  UPGRADE_IDS,
  UPGRADES,
} from '../game/data';
import type {
  CharacterId,
  DifficultyId,
  GraphicsQuality,
  RunModifiers,
  SaveData,
  StageId,
  UpgradeId,
} from '../game/types';
import type { InputHintMode } from './hud';
import {
  createPixelImg,
  formatInt,
  formatTime,
  type IconProvider,
} from './icons';

export type MenuScreen = 'title' | 'setup' | 'armory' | 'evolutions' | 'achievements';

export interface MenusCallbacks {
  onStartRun: (
    characterId: CharacterId,
    stageId: StageId,
    difficultyId: DifficultyId,
    modifiers: RunModifiers
  ) => void;
  onUnlockCharacter: (characterId: CharacterId) => void;
  onBuyUpgrade: (upgradeId: UpgradeId) => void;
  onRefundAll: () => void;
  onToggleMute: () => void;
  onToggleStory?: () => void;
  onWatchStory?: (stageId: StageId, characterId: CharacterId) => void;
  onCycleQuality?: () => void;
  onInstallPwa?: () => void;
  onUiClick: () => void;
}

const CHARACTER_ORDER: CharacterId[] = ['elena', 'marcus', 'lin', 'rico', 'viktor', 'kira'];

const QUALITY_LABELS: Record<GraphicsQuality, string> = {
  high: 'ALTA',
  medium: 'MEDIA',
  low: 'BAJA',
};

export class MenusView {
  public readonly element: HTMLDivElement;
  private readonly icons: IconProvider;
  private readonly callbacks: MenusCallbacks;

  private screen: MenuScreen = 'title';
  private lastRenderedScreen: MenuScreen | null = null;
  private save: SaveData | null = null;
  private selectedCharacter: CharacterId = 'elena';
  private selectedStage: StageId = 'highway';
  private selectedDifficulty: DifficultyId = 'normal';
  private selectedModifiers: RunModifiers = { turbo: false, endless: false };
  private graphicsQuality: GraphicsQuality = 'high';
  private inputMode: InputHintMode = 'keyboard';
  private controllerLabel = 'Xbox';
  private installAvailable = false;

  private titleGpPill: HTMLSpanElement | null = null;
  private installBtn: HTMLButtonElement | null = null;
  private qualityBtn: HTMLButtonElement | null = null;
  private menuGpFooter: HTMLDivElement | null = null;

  constructor(icons: IconProvider, callbacks: MenusCallbacks) {
    this.icons = icons;
    this.callbacks = callbacks;
    this.element = document.createElement('div');
    this.element.className = 'menu-overlay hidden';
  }

  public show(screen?: MenuScreen): void {
    if (screen) this.screen = screen;
    this.element.classList.remove('hidden');
    this.render();
  }

  public hide(): void {
    this.element.classList.add('hidden');
  }

  public getScreen(): MenuScreen {
    return this.screen;
  }

  public setScreen(screen: MenuScreen): void {
    this.screen = screen;
    if (!this.element.classList.contains('hidden')) {
      this.render();
    }
  }

  public handleBack(): boolean {
    if (this.screen !== 'title') {
      this.callbacks.onUiClick();
      this.screen = 'title';
      this.render();
      return true;
    }
    return false;
  }

  public setSaveData(save: SaveData): void {
    this.save = save;
    if (!save.unlockedCharacters.includes(this.selectedCharacter)) {
      this.selectedCharacter = save.unlockedCharacters[0] ?? 'elena';
    }
    if (!isStageUnlocked(this.selectedStage, save)) {
      this.selectedStage = 'highway';
    }
    if (!isDifficultyUnlocked(this.selectedDifficulty, save)) {
      this.selectedDifficulty = 'normal';
    }
    if (!this.element.classList.contains('hidden')) {
      this.render();
    }
  }

  public getSelectedCharacter(): CharacterId {
    return this.selectedCharacter;
  }

  public getSelectedStage(): StageId {
    return this.selectedStage;
  }

  public getSelectedDifficulty(): DifficultyId {
    return this.selectedDifficulty;
  }

  public getSelectedModifiers(): RunModifiers {
    return { ...this.selectedModifiers };
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    if (this.qualityBtn) {
      this.qualityBtn.textContent = `🎨 CALIDAD: ${QUALITY_LABELS[quality]}`;
    }
  }

  public setInputHintMode(mode: InputHintMode, controllerLabel?: string): void {
    this.inputMode = mode;
    if (controllerLabel) this.controllerLabel = controllerLabel;
    this.syncDynamicBadges();
  }

  public setInstallAvailable(available: boolean): void {
    this.installAvailable = available;
    this.syncDynamicBadges();
  }

  private syncDynamicBadges(): void {
    const isGp = this.inputMode === 'gamepad';
    const shortLabel = this.controllerLabel.replace(/^Control\s+/i, '').toUpperCase() || 'CONTROL';
    if (this.titleGpPill) {
      this.titleGpPill.textContent = `🎮 ${shortLabel}`;
      this.titleGpPill.classList.toggle('hidden', !isGp);
    }
    if (this.installBtn) {
      this.installBtn.classList.toggle('hidden', !this.installAvailable);
    }
    if (this.menuGpFooter) {
      this.menuGpFooter.classList.toggle('hidden', !isGp);
    }
  }

  private render(): void {
    // Preserve scroll position on mobile/desktop when re-rendering the SAME screen (e.g. buying an Armory upgrade!)
    const preserveScroll = this.lastRenderedScreen === this.screen;
    const prevBody = preserveScroll ? this.element.querySelector('.sub-body') : null;
    const prevScrollTop = prevBody ? prevBody.scrollTop : 0;

    this.element.innerHTML = '';
    this.titleGpPill = null;
    this.installBtn = null;
    this.menuGpFooter = null;
    if (!this.save) return;

    switch (this.screen) {
      case 'title':
        this.element.appendChild(this.renderTitle(this.save));
        break;
      case 'setup':
        this.element.appendChild(this.renderSetup(this.save));
        break;
      case 'armory':
        this.element.appendChild(this.renderArmory(this.save));
        break;
      case 'evolutions':
        this.element.appendChild(this.renderEvolutions(this.save));
        break;
      case 'achievements':
        this.element.appendChild(this.renderAchievements(this.save));
        break;
    }

    this.lastRenderedScreen = this.screen;

    const newBody = this.element.querySelector('.sub-body') as HTMLElement | null;
    if (newBody) {
      const targetScroll = preserveScroll ? prevScrollTop : 0;
      newBody.scrollTop = targetScroll;
      if (targetScroll > 0) {
        requestAnimationFrame(() => {
          if (newBody.isConnected) {
            newBody.scrollTop = targetScroll;
          }
        });
      }
    }
  }

  private makeScrapBadge(amount: number): HTMLDivElement {
    const badge = document.createElement('div');
    badge.className = 'scrap-badge';
    badge.title = 'Chatarra disponible';
    const img = createPixelImg(this.icons.getPickupIconUrl('scrap'), 'Chatarra');
    const txt = document.createElement('span');
    txt.textContent = `${formatInt(amount)} Chatarra`;
    badge.append(img, txt);
    return badge;
  }

  private renderTitle(save: SaveData): HTMLElement {
    const card = document.createElement('div');
    card.className = 'title-screen';

    const hazard = document.createElement('div');
    hazard.className = 'hazard-bar hazard-bar--toxic';
    card.appendChild(hazard);

    // Top badges row
    const topBadge = document.createElement('div');
    topBadge.className = 'title-top-badge';

    const leftBadges = document.createElement('div');
    leftBadges.style.display = 'flex';
    leftBadges.style.alignItems = 'center';
    leftBadges.style.gap = '6px';
    leftBadges.style.flexWrap = 'wrap';

    const bio = document.createElement('div');
    bio.className = 'bio-tag';
    bio.textContent = '☣ ZONA EN CUARENTENA';

    const webgl = document.createElement('div');
    webgl.className = 'webgl-tag';
    webgl.textContent = '◆ 3D WEBGL';

    const gpPill = document.createElement('span');
    gpPill.className = 'gp-status-pill hidden';
    this.titleGpPill = gpPill;

    leftBadges.append(bio, webgl, gpPill);

    const rightControls = document.createElement('div');
    rightControls.style.display = 'flex';
    rightControls.style.alignItems = 'center';
    rightControls.style.gap = '8px';
    rightControls.appendChild(this.makeScrapBadge(save.scrap));

    const muteBtn = document.createElement('button');
    muteBtn.type = 'button';
    muteBtn.className = 'btn-icon';
    muteBtn.title = save.muted ? 'Activar audio' : 'Silenciar audio';
    muteBtn.textContent = save.muted ? '🔇' : '🔊';
    muteBtn.addEventListener('click', () => {
      this.callbacks.onToggleMute();
    });
    rightControls.appendChild(muteBtn);

    topBadge.append(leftBadges, rightControls);
    card.appendChild(topBadge);

    // Logo
    const logoWrap = document.createElement('div');
    logoWrap.className = 'title-logo-wrap';
    const logo = document.createElement('h1');
    logo.className = 'title-logo';
    logo.innerHTML = 'OUTBREAK<span class="title-logo-sub-word">SURVIVORS</span>';
    const subtitle = document.createElement('p');
    subtitle.className = 'title-subtitle';
    subtitle.textContent = 'Sobrevive 15 minutos a la horda infectada';
    logoWrap.append(logo, subtitle);
    card.appendChild(logoWrap);

    // Primary buttons
    const actions = document.createElement('div');
    actions.className = 'title-actions';
    actions.style.width = 'min(480px, 100%)';

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'btn btn-primary btn-lg btn-block';
    playBtn.setAttribute('data-gp-primary', 'true');
    playBtn.textContent = '▶ JUGAR';
    playBtn.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.screen = 'setup';
      this.render();
    });

    const row = document.createElement('div');
    row.className = 'title-actions-row title-actions-row--three';

    const armoryBtn = document.createElement('button');
    armoryBtn.type = 'button';
    armoryBtn.className = 'btn btn-secondary btn-sm';
    armoryBtn.textContent = '🔧 ARMERÍA';
    armoryBtn.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.screen = 'armory';
      this.render();
    });

    const evoBtn = document.createElement('button');
    evoBtn.type = 'button';
    evoBtn.className = 'btn btn-secondary btn-sm';
    evoBtn.textContent = '⚗ EVOLUCIONES';
    evoBtn.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.screen = 'evolutions';
      this.render();
    });

    const unlockedCount = save.unlockedAchievements?.length ?? 0;
    const achBtn = document.createElement('button');
    achBtn.type = 'button';
    achBtn.className = 'btn btn-secondary btn-sm';
    achBtn.append(document.createTextNode('🏆 LOGROS '));
    const achPill = document.createElement('span');
    achPill.className = 'ach-count-pill';
    achPill.textContent = `${unlockedCount}/${ACHIEVEMENTS.length}`;
    achBtn.appendChild(achPill);
    achBtn.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.screen = 'achievements';
      this.render();
    });

    row.append(armoryBtn, evoBtn, achBtn);

    const installBtn = document.createElement('button');
    installBtn.type = 'button';
    installBtn.className = 'btn btn-install btn-sm btn-block hidden';
    installBtn.textContent = '📲 INSTALAR APP';
    installBtn.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.callbacks.onInstallPwa?.();
    });
    this.installBtn = installBtn;

    const qualityBtn = document.createElement('button');
    qualityBtn.type = 'button';
    qualityBtn.className = 'btn btn-quality btn-sm btn-block';
    const q = save.graphicsQuality ?? this.graphicsQuality;
    this.graphicsQuality = q;
    qualityBtn.textContent = `🎨 CALIDAD: ${QUALITY_LABELS[q]}`;
    qualityBtn.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.callbacks.onCycleQuality?.();
    });
    this.qualityBtn = qualityBtn;

    actions.append(playBtn, row, qualityBtn, installBtn);
    card.appendChild(actions);

    // Stats strip
    const bestTimeSec = Math.max(
      save.maxSurvivalSec ?? 0,
      ...STAGE_IDS.map((sid) => save.bestTime[sid] ?? 0)
    );
    const strip = document.createElement('div');
    strip.className = 'title-stats-strip';

    const stats: Array<[string, string]> = [
      ['Mejor Tiempo', formatTime(bestTimeSec)],
      ['Zombis Eliminados', formatInt(save.totalKills ?? 0)],
      ['Victorias', formatInt(save.victories ?? 0)],
    ];

    for (const [label, value] of stats) {
      const box = document.createElement('div');
      box.className = 'title-stat';
      const l = document.createElement('span');
      l.className = 'title-stat-label';
      l.textContent = label;
      const v = document.createElement('span');
      v.className = 'title-stat-value';
      v.textContent = value;
      box.append(l, v);
      strip.appendChild(box);
    }

    card.appendChild(strip);

    const gpFooter = document.createElement('div');
    gpFooter.className = 'gp-footer-hint hidden';
    gpFooter.textContent = '🎮 [A] CONFIRMAR • [B] VOLVER • [STICK / D-PAD] NAVEGAR';
    this.menuGpFooter = gpFooter;
    card.appendChild(gpFooter);

    this.syncDynamicBadges();
    return card;
  }

  private renderSetup(save: SaveData): HTMLElement {
    const panel = document.createElement('div');
    panel.className = 'sub-screen';

    // Header
    const header = document.createElement('div');
    header.className = 'sub-header';
    const titleGroup = document.createElement('div');
    titleGroup.className = 'sub-title-group';
    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'btn btn-ghost btn-sm';
    backBtn.setAttribute('data-gp-back', 'true');
    backBtn.textContent = '← Volver';
    backBtn.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.screen = 'title';
      this.render();
    });
    const title = document.createElement('h2');
    title.className = 'sub-title';
    title.textContent = 'Preparar Incursión';
    titleGroup.append(backBtn, title);
    const headerRight = document.createElement('div');
    headerRight.style.display = 'flex';
    headerRight.style.alignItems = 'center';
    headerRight.style.gap = '8px';
    headerRight.style.flexWrap = 'wrap';

    const storyOn = save.storyEnabled !== false;
    const storyBtn = document.createElement('button');
    storyBtn.type = 'button';
    storyBtn.className = storyOn ? 'btn btn-secondary btn-sm' : 'btn btn-ghost btn-sm';
    storyBtn.title = 'Activar o desactivar escenas de historia';
    storyBtn.textContent = storyOn ? '📖 Historia: SÍ' : '📖 Historia: NO';
    storyBtn.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.callbacks.onToggleStory?.();
    });

    headerRight.append(storyBtn, this.makeScrapBadge(save.scrap));
    header.append(titleGroup, headerRight);
    panel.appendChild(header);

    // Body
    const body = document.createElement('div');
    body.className = 'sub-body';

    // Survivors
    const survLabel = document.createElement('h3');
    survLabel.className = 'section-label';
    survLabel.textContent = 'Elige tu Superviviente';
    body.appendChild(survLabel);

    const survGrid = document.createElement('div');
    survGrid.className = 'survivor-grid';

    for (const id of CHARACTER_ORDER) {
      const def = CHARACTERS[id];
      const unlocked = save.unlockedCharacters.includes(id) || def.unlockCost === 0;
      const selected = unlocked && this.selectedCharacter === id;

      const card = document.createElement('div');
      card.className = 'survivor-card';
      if (selected) card.classList.add('survivor-card--selected');
      if (!unlocked) card.classList.add('survivor-card--locked');

      const portrait = document.createElement('div');
      portrait.className = 'survivor-portrait';
      portrait.appendChild(createPixelImg(this.icons.getCharacterPortraitUrl(id), def.name));

      const name = document.createElement('h4');
      name.className = 'survivor-name';
      name.textContent = def.name;

      const weaponDef = getWeaponById(def.startingWeapon);
      const weaponBadge = document.createElement('div');
      weaponBadge.className = 'survivor-weapon';
      weaponBadge.append(
        createPixelImg(this.icons.getWeaponIconUrl(def.startingWeapon), weaponDef.name),
        document.createTextNode(weaponDef.name)
      );

      const perk = document.createElement('p');
      perk.className = 'survivor-perk';
      perk.textContent = def.description;

      card.append(portrait, name, weaponBadge, perk);

      if (!unlocked) {
        const canAfford = save.scrap >= def.unlockCost;
        const unlockBtn = document.createElement('button');
        unlockBtn.type = 'button';
        unlockBtn.className = canAfford ? 'btn btn-gold btn-sm btn-block' : 'btn btn-secondary btn-sm btn-block';
        unlockBtn.disabled = !canAfford;
        unlockBtn.textContent = `🔓 Desbloquear (${def.unlockCost})`;
        unlockBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.callbacks.onUiClick();
          this.callbacks.onUnlockCharacter(id);
        });
        card.appendChild(unlockBtn);
      } else {
        card.setAttribute('data-gp-focusable', 'true');
        const badge = document.createElement('span');
        badge.className = selected ? 'pill pill--new' : 'pill pill--lvl';
        badge.textContent = selected ? '✓ SELECCIONADO' : def.role;
        card.appendChild(badge);
        card.addEventListener('click', () => {
          if (this.selectedCharacter !== id) {
            this.callbacks.onUiClick();
            this.selectedCharacter = id;
            this.render();
          }
        });
      }

      survGrid.appendChild(card);
    }

    body.appendChild(survGrid);

    // Difficulty selector
    const diffLabel = document.createElement('h3');
    diffLabel.className = 'section-label';
    diffLabel.textContent = 'Dificultad';
    body.appendChild(diffLabel);

    const diffGrid = document.createElement('div');
    diffGrid.className = 'difficulty-grid';

    for (const dId of DIFFICULTY_IDS) {
      const diff = DIFFICULTIES[dId];
      const unlocked = isDifficultyUnlocked(dId, save);
      const selected = unlocked && this.selectedDifficulty === dId;

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `difficulty-card difficulty-card--${dId}`;
      if (selected) card.classList.add('difficulty-card--selected');
      if (!unlocked) {
        card.classList.add('difficulty-card--locked');
        card.disabled = true;
      } else {
        card.setAttribute('data-gp-focusable', 'true');
      }

      const top = document.createElement('div');
      top.className = 'difficulty-card-top';
      const dName = document.createElement('h4');
      dName.className = 'difficulty-name';
      dName.textContent = unlocked ? diff.name : `🔒 ${diff.name}`;
      top.appendChild(dName);

      const multPill = document.createElement('span');
      multPill.className = unlocked ? 'pill pill--bonus' : 'pill pill--lvl';
      multPill.textContent = `×${diff.scrapMult.toFixed(diff.scrapMult % 1 === 0 ? 1 : 2)} Chatarra`;
      top.appendChild(multPill);

      const dDesc = document.createElement('p');
      dDesc.className = 'difficulty-desc';
      if (!unlocked && diff.unlockAchievementId) {
        const ach = ACHIEVEMENT_BY_ID[diff.unlockAchievementId];
        dDesc.textContent = `Logro: ${ach.title} (${ach.description})`;
      } else {
        dDesc.textContent = diff.description;
      }

      card.append(top, dDesc);
      if (unlocked) {
        card.addEventListener('click', () => {
          if (this.selectedDifficulty !== dId) {
            this.callbacks.onUiClick();
            this.selectedDifficulty = dId;
            this.render();
          }
        });
      }

      diffGrid.appendChild(card);
    }

    body.appendChild(diffGrid);

    // Run Modifiers
    const modLabel = document.createElement('h3');
    modLabel.className = 'section-label';
    modLabel.textContent = 'Modificadores de Partida';
    body.appendChild(modLabel);

    const modRow = document.createElement('div');
    modRow.className = 'modifier-row';

    const makeModChip = (
      key: 'turbo' | 'endless',
      titleTxt: string,
      descTxt: string
    ): HTMLButtonElement => {
      const active = this.selectedModifiers[key];
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = active
        ? `modifier-chip modifier-chip--${key} modifier-chip--active`
        : `modifier-chip modifier-chip--${key}`;
      chip.setAttribute('data-gp-focusable', 'true');

      const info = document.createElement('div');
      info.className = 'modifier-chip-info';
      const t = document.createElement('span');
      t.className = 'modifier-chip-title';
      t.textContent = titleTxt;
      const d = document.createElement('span');
      d.className = 'modifier-chip-desc';
      d.textContent = descTxt;
      info.append(t, d);

      const statePill = document.createElement('span');
      statePill.className = 'modifier-state-pill';
      statePill.textContent = active ? 'ACTIVO' : 'OFF';

      chip.append(info, statePill);
      chip.addEventListener('click', () => {
        this.callbacks.onUiClick();
        this.selectedModifiers[key] = !this.selectedModifiers[key];
        this.render();
      });
      return chip;
    };

    modRow.append(
      makeModChip('turbo', '⚡ TURBO (10m)', '1.45× ritmo, +35% XP, +20% Chatarra'),
      makeModChip('endless', '♾️ INFINITO', 'Sigue tras Paciente Cero con oleadas infinitas')
    );
    body.appendChild(modRow);

    // Stages (5)
    const stageLabel = document.createElement('h3');
    stageLabel.className = 'section-label';
    stageLabel.textContent = `Elige el Escenario (${STAGE_IDS.length} Mapas)`;
    body.appendChild(stageLabel);

    const stageGrid = document.createElement('div');
    stageGrid.className = 'stage-grid';

    for (const id of STAGE_IDS) {
      const stage = STAGES[id];
      const mult = getStageScrapMultiplier(id);
      const unlocked = isStageUnlocked(id, save);
      const selected = unlocked && this.selectedStage === id;

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `stage-card stage-card--${id}`;
      if (selected) card.classList.add('stage-card--selected');
      if (!unlocked) {
        card.classList.add('stage-card--locked');
        card.disabled = true;
      } else {
        card.setAttribute('data-gp-focusable', 'true');
      }

      const top = document.createElement('div');
      top.className = 'stage-card-top';
      const sName = document.createElement('h4');
      sName.className = 'stage-name';
      sName.textContent = unlocked ? stage.name : `🔒 ${stage.name}`;
      top.appendChild(sName);

      const topActions = document.createElement('div');
      topActions.className = 'stage-card-actions';

      if (mult > 1) {
        const bonus = document.createElement('span');
        bonus.className = 'pill pill--bonus';
        bonus.textContent = `+${Math.round((mult - 1) * 100)}% Chatarra`;
        topActions.appendChild(bonus);
      } else if (selected) {
        const pill = document.createElement('span');
        pill.className = 'pill pill--new';
        pill.textContent = 'SELECCIONADO';
        topActions.appendChild(pill);
      }

      if (unlocked) {
        const replayBtn = document.createElement('button');
        replayBtn.type = 'button';
        replayBtn.className = 'stage-replay-btn';
        replayBtn.title = `Ver cinemática de ${stage.name}`;
        replayBtn.setAttribute('aria-label', `Ver cinemática de ${stage.name}`);
        replayBtn.textContent = '🎬';
        replayBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.callbacks.onUiClick();
          this.callbacks.onWatchStory?.(id, this.selectedCharacter);
        });
        topActions.appendChild(replayBtn);
      }

      top.appendChild(topActions);

      const desc = document.createElement('p');
      desc.className = 'stage-desc';
      desc.textContent = stage.description;

      card.append(top, desc);

      if (!unlocked && stage.unlockAchievementId) {
        const ach = ACHIEVEMENT_BY_ID[stage.unlockAchievementId];
        const lockNote = document.createElement('span');
        lockNote.className = 'stage-lock-note';
        lockNote.textContent = `🔒 Desbloquea con logro: ${ach.title}`;
        card.appendChild(lockNote);
      } else {
        const meta = document.createElement('div');
        meta.className = 'stage-meta';
        const bestTime = save.bestTime[id] ?? 0;
        const bestKills = save.bestKills[id] ?? 0;
        meta.innerHTML = `<span>⏱ ${formatTime(stage.targetDurationSec)}</span><span>🏆 Récord: ${formatTime(bestTime)}</span><span>☠ ${formatInt(bestKills)}</span>`;
        card.appendChild(meta);
        card.addEventListener('click', () => {
          if (this.selectedStage !== id) {
            this.callbacks.onUiClick();
            this.selectedStage = id;
            this.render();
          }
        });
      }

      stageGrid.appendChild(card);
    }

    body.appendChild(stageGrid);

    const gpHint = document.createElement('div');
    gpHint.className = 'gp-footer-hint hidden';
    gpHint.textContent = '🎮 [A] SELECCIONAR • [START] COMENZAR • [B] VOLVER';
    this.menuGpFooter = gpHint;
    body.appendChild(gpHint);

    panel.appendChild(body);

    // Footer
    const footer = document.createElement('div');
    footer.className = 'sub-footer';

    const summaryText = document.createElement('div');
    summaryText.style.fontSize = '13px';
    summaryText.style.color = '#cbd5e1';
    const selChar = CHARACTERS[this.selectedCharacter];
    const selStage = STAGES[this.selectedStage];
    const selDiff = DIFFICULTIES[this.selectedDifficulty];
    summaryText.innerHTML = `<strong>${selChar.name}</strong> • ${selStage.name} • <span style="color:#fbbf24">${selDiff.name}</span>`;

    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.className = 'btn btn-primary btn-lg';
    startBtn.setAttribute('data-gp-primary', 'true');
    startBtn.setAttribute('data-gp-start', 'true');
    startBtn.textContent = 'COMENZAR PARTIDA';
    startBtn.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.callbacks.onStartRun(
        this.selectedCharacter,
        this.selectedStage,
        this.selectedDifficulty,
        { ...this.selectedModifiers }
      );
    });

    footer.append(summaryText, startBtn);
    panel.appendChild(footer);

    this.syncDynamicBadges();
    return panel;
  }

  private renderArmory(save: SaveData): HTMLElement {
    const panel = document.createElement('div');
    panel.className = 'sub-screen';

    const header = document.createElement('div');
    header.className = 'sub-header';
    const titleGroup = document.createElement('div');
    titleGroup.className = 'sub-title-group';
    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'btn btn-ghost btn-sm';
    backBtn.setAttribute('data-gp-back', 'true');
    backBtn.textContent = '← Volver';
    backBtn.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.screen = 'title';
      this.render();
    });
    const title = document.createElement('h2');
    title.className = 'sub-title';
    title.textContent = 'Armería — Mejoras Permanentes';
    titleGroup.append(backBtn, title);
    const headerRight = document.createElement('div');
    headerRight.style.display = 'flex';
    headerRight.style.alignItems = 'center';
    headerRight.style.gap = '8px';
    headerRight.style.flexWrap = 'wrap';

    const storyOn = save.storyEnabled !== false;
    const storyBtn = document.createElement('button');
    storyBtn.type = 'button';
    storyBtn.className = storyOn ? 'btn btn-secondary btn-sm' : 'btn btn-ghost btn-sm';
    storyBtn.title = 'Activar o desactivar escenas de historia';
    storyBtn.textContent = storyOn ? '📖 Historia: SÍ' : '📖 Historia: NO';
    storyBtn.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.callbacks.onToggleStory?.();
    });

    headerRight.append(storyBtn, this.makeScrapBadge(save.scrap));
    header.append(titleGroup, headerRight);
    panel.appendChild(header);

    const body = document.createElement('div');
    body.className = 'sub-body';

    const grid = document.createElement('div');
    grid.className = 'armory-grid';

    let hasAnyUpgrade = false;
    for (const id of UPGRADE_IDS) {
      const def = UPGRADES[id];
      const unlocked = isUpgradeUnlocked(id, save);
      const level = save.upgrades[id] ?? 0;
      if (level > 0) hasAnyUpgrade = true;
      const maxed = level >= def.maxLevel;
      const cost = maxed ? 0 : getUpgradeCost(id, level);
      const canAfford = unlocked && !maxed && save.scrap >= cost;

      const card = document.createElement('div');
      card.className = !unlocked
        ? 'upgrade-card upgrade-card--locked'
        : maxed
          ? 'upgrade-card upgrade-card--maxed'
          : 'upgrade-card';

      const info = document.createElement('div');
      info.className = 'upgrade-info';

      const titleRow = document.createElement('div');
      titleRow.className = 'upgrade-title-row';
      const uName = document.createElement('span');
      uName.className = 'upgrade-name';
      uName.textContent = unlocked ? def.name : `🔒 ${def.name}`;
      const uBonus = document.createElement('span');
      uBonus.className = 'upgrade-bonus';
      uBonus.textContent = !unlocked
        ? 'Bloqueado'
        : level > 0
          ? `Actual: ${def.formatValue(level)}`
          : `Nv 0/${def.maxLevel}`;
      titleRow.append(uName, uBonus);

      const uDesc = document.createElement('div');
      uDesc.className = 'upgrade-desc';
      uDesc.textContent = def.description;

      const pips = document.createElement('div');
      pips.className = 'upgrade-pips';
      for (let i = 0; i < def.maxLevel; i++) {
        const pip = document.createElement('span');
        pip.className = i < level ? 'upgrade-pip upgrade-pip--filled' : 'upgrade-pip';
        pips.appendChild(pip);
      }

      info.append(titleRow, uDesc, pips);

      const action = document.createElement('div');
      action.className = 'upgrade-action';

      if (!unlocked && def.unlockAchievementId) {
        const ach = ACHIEVEMENT_BY_ID[def.unlockAchievementId];
        const lockLbl = document.createElement('span');
        lockLbl.className = 'upgrade-lock-note';
        lockLbl.textContent = `🔒 Logro: ${ach.title}`;
        action.appendChild(lockLbl);
      } else if (maxed) {
        const maxPill = document.createElement('span');
        maxPill.className = 'pill pill--new';
        maxPill.textContent = 'MÁXIMO';
        action.appendChild(maxPill);
      } else {
        const costLbl = document.createElement('span');
        costLbl.className = 'upgrade-cost';
        costLbl.textContent = `⚙ ${formatInt(cost)}`;

        const buyBtn = document.createElement('button');
        buyBtn.type = 'button';
        buyBtn.className = canAfford ? 'btn btn-primary btn-sm btn-block' : 'btn btn-secondary btn-sm btn-block';
        buyBtn.disabled = !canAfford;
        buyBtn.textContent = 'Comprar';
        buyBtn.addEventListener('click', () => {
          this.callbacks.onUiClick();
          this.callbacks.onBuyUpgrade(id);
        });
        action.append(costLbl, buyBtn);
      }

      card.append(info, action);
      grid.appendChild(card);
    }

    body.appendChild(grid);
    panel.appendChild(body);

    const footer = document.createElement('div');
    footer.className = 'sub-footer';

    const note = document.createElement('span');
    note.style.fontSize = '12px';
    note.style.color = '#94a3b8';
    note.textContent = 'Puedes reembolsar el 100% de la chatarra invertida.';

    const refundBtn = document.createElement('button');
    refundBtn.type = 'button';
    refundBtn.className = 'btn btn-danger btn-sm';
    refundBtn.disabled = !hasAnyUpgrade;
    refundBtn.textContent = '↺ Reembolsar Todo';
    refundBtn.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.callbacks.onRefundAll();
    });

    footer.append(note, refundBtn);
    panel.appendChild(footer);

    return panel;
  }

  private renderEvolutions(save: SaveData): HTMLElement {
    const panel = document.createElement('div');
    panel.className = 'sub-screen';

    const header = document.createElement('div');
    header.className = 'sub-header';
    const titleGroup = document.createElement('div');
    titleGroup.className = 'sub-title-group';
    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'btn btn-ghost btn-sm';
    backBtn.setAttribute('data-gp-back', 'true');
    backBtn.textContent = '← Volver';
    backBtn.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.screen = 'title';
      this.render();
    });
    const title = document.createElement('h2');
    title.className = 'sub-title';
    title.textContent = `Guía de Evoluciones (${EVOLUTION_RECIPES.length} Recetas)`;
    titleGroup.append(backBtn, title);
    header.appendChild(titleGroup);
    panel.appendChild(header);

    const body = document.createElement('div');
    body.className = 'sub-body';

    const tip = document.createElement('p');
    tip.style.margin = '0';
    tip.style.fontSize = '13px';
    tip.style.color = '#cbd5e1';
    tip.innerHTML =
      'Sube un <strong>Arma Base a Nivel 8</strong> teniendo su <strong>Objeto Pasivo</strong> y abre un <strong style="color:#fbbf24">Cofre de Suministros</strong> de un jefe para evolucionarla automáticamente.';
    body.appendChild(tip);

    const grid = document.createElement('div');
    grid.className = 'evo-grid';

    for (const recipe of EVOLUTION_RECIPES) {
      const base = getWeaponById(recipe.baseWeapon);
      const passive = getPassiveById(recipe.passive);
      const evolved = getWeaponById(recipe.evolvedWeapon);
      const unlocked = isWeaponUnlocked(recipe.baseWeapon, save);

      const card = document.createElement('div');
      card.className = unlocked ? 'evo-card' : 'evo-card evo-card--locked';

      const formula = document.createElement('div');
      formula.className = 'evo-formula';

      // Base weapon node
      const baseNode = document.createElement('div');
      baseNode.className = 'evo-node';
      const baseBox = document.createElement('div');
      baseBox.className = 'evo-icon-box';
      baseBox.appendChild(createPixelImg(this.icons.getWeaponIconUrl(recipe.baseWeapon), base.name));
      const baseLbl = document.createElement('span');
      baseLbl.className = 'evo-node-name';
      baseLbl.textContent = `${base.name} (Nv 8)`;
      baseNode.append(baseBox, baseLbl);

      const plus = document.createElement('span');
      plus.className = 'evo-op';
      plus.textContent = '+';

      // Passive node
      const passiveNode = document.createElement('div');
      passiveNode.className = 'evo-node';
      const passiveBox = document.createElement('div');
      passiveBox.className = 'evo-icon-box evo-icon-box--passive';
      passiveBox.appendChild(createPixelImg(this.icons.getPassiveIconUrl(recipe.passive), passive.name));
      const passiveLbl = document.createElement('span');
      passiveLbl.className = 'evo-node-name';
      passiveLbl.textContent = passive.name;
      passiveNode.append(passiveBox, passiveLbl);

      const eq = document.createElement('span');
      eq.className = 'evo-op';
      eq.textContent = '=';

      // Evolved node
      const evoNode = document.createElement('div');
      evoNode.className = 'evo-node';
      const evoBox = document.createElement('div');
      evoBox.className = 'evo-icon-box evo-icon-box--result';
      evoBox.appendChild(createPixelImg(this.icons.getWeaponIconUrl(recipe.evolvedWeapon), evolved.name));
      const evoLbl = document.createElement('span');
      evoLbl.className = 'evo-node-name evo-node-name--gold';
      evoLbl.textContent = evolved.name;
      evoNode.append(evoBox, evoLbl);

      formula.append(baseNode, plus, passiveNode, eq, evoNode);

      const desc = document.createElement('p');
      desc.className = 'evo-desc';
      desc.textContent = evolved.description;

      card.append(formula, desc);

      if (!unlocked && base.unlockAchievementId) {
        const ach = ACHIEVEMENT_BY_ID[base.unlockAchievementId];
        const lockBadge = document.createElement('span');
        lockBadge.className = 'evo-lock-badge';
        lockBadge.textContent = `🔒 Logro: ${ach.title}`;
        card.appendChild(lockBadge);
      }

      grid.appendChild(card);
    }

    body.appendChild(grid);
    panel.appendChild(body);

    const footer = document.createElement('div');
    footer.className = 'sub-footer';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn btn-primary';
    closeBtn.setAttribute('data-gp-primary', 'true');
    closeBtn.setAttribute('data-gp-back', 'true');
    closeBtn.textContent = 'Entendido';
    closeBtn.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.screen = 'title';
      this.render();
    });
    footer.style.justifyContent = 'flex-end';
    footer.appendChild(closeBtn);
    panel.appendChild(footer);

    return panel;
  }

  private renderAchievements(save: SaveData): HTMLElement {
    const panel = document.createElement('div');
    panel.className = 'sub-screen';

    const unlockedCount = save.unlockedAchievements?.length ?? 0;

    const header = document.createElement('div');
    header.className = 'sub-header';
    const titleGroup = document.createElement('div');
    titleGroup.className = 'sub-title-group';
    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'btn btn-ghost btn-sm';
    backBtn.setAttribute('data-gp-back', 'true');
    backBtn.textContent = '← Volver';
    backBtn.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.screen = 'title';
      this.render();
    });
    const title = document.createElement('h2');
    title.className = 'sub-title';
    title.textContent = `Logros y Desbloqueos`;
    titleGroup.append(backBtn, title);

    const countPill = document.createElement('span');
    countPill.className = 'pill pill--gold';
    countPill.style.fontSize = '13px';
    countPill.style.padding = '5px 12px';
    countPill.textContent = `🏆 ${unlockedCount} / ${ACHIEVEMENTS.length}`;

    header.append(titleGroup, countPill);
    panel.appendChild(header);

    const body = document.createElement('div');
    body.className = 'sub-body';

    const grid = document.createElement('div');
    grid.className = 'ach-grid';

    for (const def of ACHIEVEMENTS) {
      const prog = getAchievementProgress(def, save);
      const card = document.createElement('div');
      card.className = prog.unlocked ? 'ach-card ach-card--unlocked' : 'ach-card';

      const iconBox = document.createElement('div');
      iconBox.className = 'ach-icon';
      iconBox.textContent = prog.unlocked ? '🏆' : '🔒';

      const aBody = document.createElement('div');
      aBody.className = 'ach-body';

      const top = document.createElement('div');
      top.className = 'ach-top';
      const aTitle = document.createElement('h4');
      aTitle.className = 'ach-title';
      aTitle.textContent = def.title;
      const statusPill = document.createElement('span');
      statusPill.className = prog.unlocked ? 'pill pill--gold' : 'pill pill--lvl';
      statusPill.textContent = prog.unlocked ? 'COMPLETADO' : 'EN PROGRESO';
      top.append(aTitle, statusPill);

      const desc = document.createElement('p');
      desc.className = 'ach-desc';
      desc.textContent = def.description;

      const progWrap = document.createElement('div');
      progWrap.className = 'ach-progress-wrap';
      const track = document.createElement('div');
      track.className = 'ach-progress-track';
      const fill = document.createElement('div');
      fill.className = 'ach-progress-fill';
      fill.style.width = `${Math.round(prog.ratio * 100)}%`;
      track.appendChild(fill);

      const progTxt = document.createElement('span');
      progTxt.className = 'ach-progress-text';
      progTxt.textContent = def.statKey === 'maxSurvivalSec'
        ? `${formatTime(prog.current)} / ${formatTime(prog.target)}`
        : `${formatInt(prog.current)} / ${formatInt(prog.target)}`;

      progWrap.append(track, progTxt);

      const rewards = document.createElement('div');
      rewards.className = 'ach-rewards';
      const rPill = document.createElement('span');
      rPill.className = prog.unlocked ? 'pill pill--new' : 'pill pill--bonus';
      rPill.textContent = def.reward.label;
      rewards.appendChild(rPill);

      if (def.scrapBonus > 0 && def.reward.kind !== 'scrap') {
        const sPill = document.createElement('span');
        sPill.className = 'pill pill--gold';
        sPill.textContent = `+${def.scrapBonus} Chatarra`;
        rewards.appendChild(sPill);
      }

      aBody.append(top, desc, progWrap, rewards);
      card.append(iconBox, aBody);
      grid.appendChild(card);
    }

    body.appendChild(grid);
    panel.appendChild(body);

    const footer = document.createElement('div');
    footer.className = 'sub-footer';
    footer.style.justifyContent = 'flex-end';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn btn-primary';
    closeBtn.setAttribute('data-gp-primary', 'true');
    closeBtn.setAttribute('data-gp-back', 'true');
    closeBtn.textContent = 'Volver';
    closeBtn.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.screen = 'title';
      this.render();
    });
    footer.appendChild(closeBtn);
    panel.appendChild(footer);

    return panel;
  }
}
