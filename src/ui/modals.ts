import {
  BASE_WEAPON_IDS,
  DIFFICULTIES,
  EVOLUTION_RECIPES,
  getPassiveById,
  getWeaponById,
  STAGES,
} from '../game/data';
import type {
  ChestReward,
  GraphicsQuality,
  LevelUpOption,
  PassiveInstance,
  PlayerStats,
  RunSummary,
  WeaponInstance,
} from '../game/types';
import type { InputHintMode } from './hud';
import {
  createPixelImg,
  formatDamage,
  formatInt,
  formatTime,
  getOptionIconUrl,
  type IconProvider,
} from './icons';

export interface ModalsCallbacks {
  onSelectLevelUp: (index: number) => void;
  onRerollLevelUp: () => void;
  onFinishChest: () => void;
  onResume: () => void;
  onRestart: () => void;
  onExitToMenu: () => void;
  onOpenArmoryFromSummary: () => void;
  onCycleQuality?: () => void;
  onUiClick: () => void;
  onChestTick?: () => void;
  onChestReveal?: (hasEvolution: boolean) => void;
}

const QUALITY_LABELS: Record<GraphicsQuality, string> = {
  high: 'ALTA',
  medium: 'MEDIA',
  low: 'BAJA',
};

export class ModalsView {
  public readonly element: HTMLDivElement;
  private readonly icons: IconProvider;
  private readonly callbacks: ModalsCallbacks;

  private activeModal: 'none' | 'levelup' | 'chest' | 'pause' | 'summary' = 'none';
  private currentLevelUpCount = 0;
  private inputMode: InputHintMode = 'keyboard';
  private graphicsQuality: GraphicsQuality = 'high';
  private gpFooterEl: HTMLDivElement | null = null;
  private pauseQualityBtn: HTMLButtonElement | null = null;

  // Chest roulette state
  private chestSpinTimer: number | null = null;
  private chestSpinFinishTimeout: number | null = null;
  private chestSpinning = false;
  private chestRewards: ChestReward[] = [];
  private chestHasEvolution = false;
  private chestReelEl: HTMLDivElement | null = null;
  private chestReelImg: HTMLImageElement | null = null;
  private chestResultsEl: HTMLDivElement | null = null;
  private chestContinueBtn: HTMLButtonElement | null = null;
  private chestSkipHintEl: HTMLParagraphElement | null = null;

  constructor(icons: IconProvider, callbacks: ModalsCallbacks) {
    this.icons = icons;
    this.callbacks = callbacks;
    this.element = document.createElement('div');
    this.element.className = 'modal-backdrop hidden';
  }

  public getActiveModal(): 'none' | 'levelup' | 'chest' | 'pause' | 'summary' {
    return this.activeModal;
  }

  public getLevelUpCount(): number {
    return this.currentLevelUpCount;
  }

  public isChestSpinning(): boolean {
    return this.activeModal === 'chest' && this.chestSpinning;
  }

  public setInputHintMode(mode: InputHintMode): void {
    this.inputMode = mode;
    if (this.gpFooterEl) {
      this.gpFooterEl.classList.toggle('hidden', mode !== 'gamepad');
    }
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    if (this.pauseQualityBtn) {
      this.pauseQualityBtn.textContent = `🎨 Calidad: ${QUALITY_LABELS[quality]}`;
    }
  }

  public hide(): void {
    this.clearChestTimers();
    this.activeModal = 'none';
    this.currentLevelUpCount = 0;
    this.chestSpinning = false;
    this.gpFooterEl = null;
    this.element.classList.add('hidden');
    this.element.innerHTML = '';
  }

  // ─────────────────────────────────────────────
  // LEVEL-UP MODAL
  // ─────────────────────────────────────────────
  public showLevelUp(options: LevelUpOption[], rerollsLeft: number): void {
    this.clearChestTimers();
    this.activeModal = 'levelup';
    this.currentLevelUpCount = options.length;
    this.element.innerHTML = '';
    this.element.classList.remove('hidden');

    const panel = document.createElement('div');
    panel.className = 'modal-panel modal-panel--wide';

    const hazard = document.createElement('div');
    hazard.className = 'hazard-bar hazard-bar--toxic';
    panel.appendChild(hazard);

    const header = document.createElement('div');
    header.className = 'modal-header';
    const title = document.createElement('h2');
    title.className = 'modal-title modal-title--cyan';
    title.textContent = '¡SUBIDA DE NIVEL!';
    const sub = document.createElement('p');
    sub.className = 'modal-subtitle';
    sub.textContent = 'Elige una mejora para tu arsenal (teclas 1–4)';
    header.append(title, sub);
    panel.appendChild(header);

    const body = document.createElement('div');
    body.className = 'modal-body';

    const grid = document.createElement('div');
    grid.className = 'levelup-grid';

    options.forEach((opt, idx) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'levelup-card';
      card.setAttribute('data-gp-focusable', 'true');
      if (idx === 0) card.setAttribute('data-gp-primary', 'true');
      if (opt.kind === 'weapon') card.classList.add('levelup-card--weapon');
      else if (opt.kind === 'passive') card.classList.add('levelup-card--passive');
      else card.classList.add('levelup-card--bonus');

      const hotkey = document.createElement('span');
      hotkey.className = 'levelup-hotkey';
      hotkey.textContent = `[${idx + 1}]`;
      card.appendChild(hotkey);

      const iconWrap = document.createElement('div');
      iconWrap.className = 'levelup-icon';
      const iconUrl = getOptionIconUrl(this.icons, opt.kind, opt.id);
      if (iconUrl) {
        iconWrap.appendChild(createPixelImg(iconUrl, opt.name));
      }
      card.appendChild(iconWrap);

      const name = document.createElement('h3');
      name.className = 'levelup-name';
      name.textContent = opt.name;
      card.appendChild(name);

      const pills = document.createElement('div');
      pills.className = 'levelup-pills';

      const kindPill = document.createElement('span');
      if (opt.kind === 'weapon') {
        kindPill.className = 'pill pill--weapon';
        kindPill.textContent = 'ARMA';
      } else if (opt.kind === 'passive') {
        kindPill.className = 'pill pill--passive';
        kindPill.textContent = 'PASIVA';
      } else {
        kindPill.className = 'pill pill--bonus';
        kindPill.textContent = 'SUMINISTRO';
      }
      pills.appendChild(kindPill);

      const lvlPill = document.createElement('span');
      if (opt.kind === 'weapon' || opt.kind === 'passive') {
        if (opt.isNew) {
          lvlPill.className = 'pill pill--new';
          lvlPill.textContent = 'NUEVA';
        } else {
          lvlPill.className = 'pill pill--lvl';
          lvlPill.textContent = `NV ${Math.max(1, opt.level - 1)} → ${opt.level}`;
        }
        pills.appendChild(lvlPill);
      }

      card.appendChild(pills);

      if (opt.evolveHint) {
        const evoPill = document.createElement('span');
        evoPill.className = 'pill pill--evo';
        evoPill.textContent = opt.evolveHint;
        card.appendChild(evoPill);
      }

      const desc = document.createElement('p');
      desc.className = 'levelup-desc';
      desc.textContent = opt.description;
      card.appendChild(desc);

      card.addEventListener('click', () => {
        this.callbacks.onUiClick();
        this.callbacks.onSelectLevelUp(idx);
      });

      grid.appendChild(card);
    });

    body.appendChild(grid);
    panel.appendChild(body);

    const footer = document.createElement('div');
    footer.className = 'modal-footer';

    const rerollBtn = document.createElement('button');
    rerollBtn.type = 'button';
    rerollBtn.className = rerollsLeft > 0 ? 'btn btn-secondary' : 'btn btn-ghost';
    rerollBtn.setAttribute('data-gp-reroll', 'true');
    rerollBtn.disabled = rerollsLeft <= 0;
    rerollBtn.textContent = `↻ Relanzar (${Math.max(0, rerollsLeft)})`;
    rerollBtn.addEventListener('click', () => {
      if (rerollsLeft <= 0) return;
      this.callbacks.onUiClick();
      this.callbacks.onRerollLevelUp();
    });

    const gpHint = document.createElement('div');
    gpHint.className = this.inputMode === 'gamepad' ? 'gp-footer-hint' : 'gp-footer-hint hidden';
    gpHint.style.width = '100%';
    gpHint.textContent = '🎮 [A] ELEGIR • [X] RELANZAR';
    this.gpFooterEl = gpHint;

    footer.append(rerollBtn, gpHint);
    panel.appendChild(footer);

    this.element.appendChild(panel);
  }

  // ─────────────────────────────────────────────
  // SUPPLY CHEST ROULETTE MODAL
  // ─────────────────────────────────────────────
  public showChest(rewards: ChestReward[]): void {
    this.clearChestTimers();
    this.activeModal = 'chest';
    this.chestRewards = rewards;
    this.chestHasEvolution = rewards.some((r) => r.isEvolution);
    this.chestSpinning = true;

    this.element.innerHTML = '';
    this.element.classList.remove('hidden');

    const panel = document.createElement('div');
    panel.className = 'modal-panel modal-panel--narrow modal-panel--gold';

    const hazard = document.createElement('div');
    hazard.className = 'hazard-bar';
    panel.appendChild(hazard);

    const header = document.createElement('div');
    header.className = 'modal-header';
    const title = document.createElement('h2');
    title.className = 'modal-title modal-title--gold';
    title.textContent = 'COFRE DE SUMINISTROS';
    const sub = document.createElement('p');
    sub.className = 'modal-subtitle';
    sub.textContent = this.chestHasEvolution
      ? '¡Se detecta una sinergia de evolución!'
      : 'Descifrando suministros militares...';
    header.append(title, sub);
    panel.appendChild(header);

    const body = document.createElement('div');
    body.className = 'modal-body';

    const stage = document.createElement('div');
    stage.className = 'chest-stage';

    const reel = document.createElement('div');
    reel.className = 'chest-reel chest-reel--spinning';
    reel.title = 'Clic o Espacio para omitir animación';
    const reelImg = createPixelImg(this.icons.getPickupIconUrl('chest'), 'Cofre', 'chest-reel-icon');
    reel.appendChild(reelImg);
    reel.addEventListener('click', () => {
      if (this.chestSpinning) {
        this.skipChestAnimation();
      }
    });

    const skipHint = document.createElement('p');
    skipHint.className = 'chest-skip-hint';
    skipHint.textContent = 'Clic o [ESPACIO] para abrir al instante';

    const results = document.createElement('div');
    results.style.width = '100%';
    results.style.display = 'flex';
    results.style.flexDirection = 'column';
    results.style.alignItems = 'center';
    results.style.gap = '12px';

    stage.append(reel, skipHint, results);
    body.appendChild(stage);
    panel.appendChild(body);

    const footer = document.createElement('div');
    footer.className = 'modal-footer';

    const contBtn = document.createElement('button');
    contBtn.type = 'button';
    contBtn.className = 'btn btn-gold btn-lg chest-btn hidden';
    contBtn.setAttribute('data-gp-primary', 'true');
    contBtn.textContent = 'CONTINUAR';
    contBtn.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.callbacks.onFinishChest();
    });
    footer.appendChild(contBtn);
    panel.appendChild(footer);

    this.chestReelEl = reel;
    this.chestReelImg = reelImg;
    this.chestResultsEl = results;
    this.chestContinueBtn = contBtn;
    this.chestSkipHintEl = skipHint;

    this.element.appendChild(panel);

    // Build cycling icon pool for the slot-machine spin
    const spinPool: string[] = [
      this.icons.getPickupIconUrl('chest'),
      ...BASE_WEAPON_IDS.map((id) => this.icons.getWeaponIconUrl(id)),
      ...rewards.map((r) => getOptionIconUrl(this.icons, r.kind, r.id)).filter(Boolean),
    ];

    let tickCount = 0;
    this.chestSpinTimer = window.setInterval(() => {
      if (!this.chestReelImg) return;
      const src = spinPool[tickCount % spinPool.length];
      if (src) this.chestReelImg.src = src;
      tickCount++;
      if (tickCount % 2 === 0) {
        this.callbacks.onChestTick?.();
      }
    }, 85);

    this.chestSpinFinishTimeout = window.setTimeout(() => {
      this.revealChestRewards();
    }, 1600);
  }

  public skipChestAnimation(): void {
    if (!this.chestSpinning) return;
    this.revealChestRewards();
  }

  private revealChestRewards(): void {
    this.clearChestTimers();
    this.chestSpinning = false;

    const reel = this.chestReelEl;
    const reelImg = this.chestReelImg;
    const results = this.chestResultsEl;
    const contBtn = this.chestContinueBtn;
    const skipHint = this.chestSkipHintEl;

    if (!reel || !reelImg || !results || !contBtn || !skipHint) return;

    reel.classList.remove('chest-reel--spinning');
    if (this.chestHasEvolution) {
      reel.classList.add('chest-reel--evo');
      const burst = document.createElement('div');
      burst.className = 'chest-burst-ring';
      reel.appendChild(burst);
    }

    const featured = this.chestRewards.find((r) => r.isEvolution)
      ?? this.chestRewards.find((r) => r.kind !== 'scrap')
      ?? this.chestRewards[0];
    if (featured) {
      const iconUrl = getOptionIconUrl(this.icons, featured.kind, featured.id);
      if (iconUrl) reelImg.src = iconUrl;
    }

    skipHint.classList.add('hidden');
    results.innerHTML = '';

    if (this.chestHasEvolution) {
      const banner = document.createElement('div');
      banner.className = 'chest-evo-banner';
      banner.textContent = '★ ¡EVOLUCIÓN DE ARMA! ★';
      results.appendChild(banner);
    }

    const nonScrap = this.chestRewards.filter((r) => r.kind !== 'scrap');
    const scrapTotal = this.chestRewards
      .filter((r) => r.kind === 'scrap')
      .reduce((sum, r) => sum + (r.amount ?? 0), 0);

    if (nonScrap.length > 0) {
      const list = document.createElement('div');
      list.className = 'chest-rewards-list';

      nonScrap.forEach((reward, idx) => {
        const item = document.createElement('div');
        item.className = reward.isEvolution
          ? 'chest-reward-item chest-reward-item--evo'
          : 'chest-reward-item';
        item.style.animationDelay = `${idx * 0.06}s`;

        const url = getOptionIconUrl(this.icons, reward.kind, reward.id);
        if (url) {
          item.appendChild(createPixelImg(url, reward.name));
        }

        const txt = document.createElement('div');
        txt.className = 'chest-reward-text';
        const name = document.createElement('div');
        name.className = 'chest-reward-name';
        name.textContent = reward.name;
        const sub = document.createElement('div');
        sub.className = 'chest-reward-sub';
        sub.textContent = reward.isEvolution ? 'EVOLUCIONADA' : reward.description;
        txt.append(name, sub);
        item.appendChild(txt);
        list.appendChild(item);
      });

      results.appendChild(list);
    }

    if (scrapTotal > 0) {
      const bonus = document.createElement('div');
      bonus.className = 'chest-scrap-bonus';
      bonus.append(
        createPixelImg(this.icons.getPickupIconUrl('scrap'), 'Chatarra'),
        document.createTextNode(`+${formatInt(scrapTotal)} Chatarra extra`)
      );
      results.appendChild(bonus);
    }

    contBtn.classList.remove('hidden');
    this.callbacks.onChestReveal?.(this.chestHasEvolution);
  }

  private clearChestTimers(): void {
    if (this.chestSpinTimer !== null) {
      window.clearInterval(this.chestSpinTimer);
      this.chestSpinTimer = null;
    }
    if (this.chestSpinFinishTimeout !== null) {
      window.clearTimeout(this.chestSpinFinishTimeout);
      this.chestSpinFinishTimeout = null;
    }
  }

  // ─────────────────────────────────────────────
  // PAUSE MODAL
  // ─────────────────────────────────────────────
  public showPause(
    stats: PlayerStats,
    weapons: WeaponInstance[],
    passives: PassiveInstance[]
  ): void {
    this.clearChestTimers();
    this.activeModal = 'pause';
    this.element.innerHTML = '';
    this.element.classList.remove('hidden');

    const panel = document.createElement('div');
    panel.className = 'modal-panel';

    const header = document.createElement('div');
    header.className = 'modal-header';
    const title = document.createElement('h2');
    title.className = 'modal-title';
    title.textContent = 'PAUSA';
    const sub = document.createElement('p');
    sub.className = 'modal-subtitle';
    sub.textContent = 'Pulsa ESC o P para continuar';
    header.append(title, sub);
    panel.appendChild(header);

    const body = document.createElement('div');
    body.className = 'modal-body';

    const layout = document.createElement('div');
    layout.className = 'pause-layout';

    // Stats table
    const left = document.createElement('div');
    const leftLabel = document.createElement('h3');
    leftLabel.className = 'section-label';
    leftLabel.textContent = 'Estadísticas del Superviviente';
    const table = document.createElement('table');
    table.className = 'stats-table';

    const rows: Array<[string, string]> = [
      ['Vida', `${Math.ceil(stats.hp)} / ${Math.ceil(stats.maxHp)}`],
      ['Daño', `${Math.round(stats.might * 100)}%`],
      ['Área', `${Math.round(stats.area * 100)}%`],
      ['Enfriamiento', `${Math.round(stats.cooldown * 100)}%`],
      ['Velocidad', `${Math.round(stats.moveSpeed * 100)}%`],
      ['Proyectiles', `+${Math.round(stats.amount)}`],
      ['Armadura', `${Math.round(stats.armor)}`],
      ['Regen', `${stats.regen.toFixed(1)} / s`],
      ['Imán', `${Math.round(stats.magnet * 100)}%`],
      ['Crecimiento', `${Math.round(stats.growth * 100)}%`],
      ['Suerte', `+${Math.round(stats.luck * 100)}%`],
    ];

    for (const [k, v] of rows) {
      const tr = document.createElement('tr');
      const td1 = document.createElement('td');
      td1.textContent = k;
      const td2 = document.createElement('td');
      td2.textContent = v;
      tr.append(td1, td2);
      table.appendChild(tr);
    }

    left.append(leftLabel, table);

    // Evolution progress reminder for owned weapons / passives
    const right = document.createElement('div');
    const rightLabel = document.createElement('h3');
    rightLabel.className = 'section-label';
    rightLabel.textContent = 'Progreso de Evoluciones';
    const evoList = document.createElement('div');
    evoList.className = 'evo-reminder-list';

    const ownedWeaponIds = new Set(weapons.map((w) => w.id));
    const ownedPassiveIds = new Set(passives.map((p) => p.id));

    const relevant = EVOLUTION_RECIPES.filter(
      (r) =>
        ownedWeaponIds.has(r.baseWeapon) ||
        ownedWeaponIds.has(r.evolvedWeapon) ||
        ownedPassiveIds.has(r.passive)
    );

    if (relevant.length === 0) {
      const empty = document.createElement('p');
      empty.style.fontSize = '13px';
      empty.style.color = '#94a3b8';
      empty.textContent = 'Aún no tienes sinergias de evolución activas.';
      evoList.appendChild(empty);
    } else {
      for (const r of relevant) {
        const wInst = weapons.find((w) => w.id === r.baseWeapon);
        const evolvedInst = weapons.find((w) => w.id === r.evolvedWeapon);
        const hasBase = Boolean(wInst);
        const hasPassive = ownedPassiveIds.has(r.passive);
        const ready = Boolean(wInst && wInst.level >= 8 && hasPassive);

        const row = document.createElement('div');
        row.className = 'evo-reminder-row';
        if (evolvedInst) row.classList.add('evo-reminder-row--evolved');
        else if (ready) row.classList.add('evo-reminder-row--ready');

        const iconsDiv = document.createElement('div');
        iconsDiv.className = 'evo-reminder-icons';

        const baseImg = createPixelImg(
          this.icons.getWeaponIconUrl(r.baseWeapon),
          getWeaponById(r.baseWeapon).name,
          hasBase || evolvedInst ? '' : 'missing'
        );
        const plus = document.createElement('span');
        plus.textContent = '+';
        plus.style.color = '#94a3b8';
        const pasImg = createPixelImg(
          this.icons.getPassiveIconUrl(r.passive),
          getPassiveById(r.passive).name,
          hasPassive ? '' : 'missing'
        );
        const eq = document.createElement('span');
        eq.textContent = '→';
        eq.style.color = '#f59e0b';
        const evoImg = createPixelImg(
          this.icons.getWeaponIconUrl(r.evolvedWeapon),
          getWeaponById(r.evolvedWeapon).name,
          evolvedInst ? '' : 'missing'
        );

        iconsDiv.append(baseImg, plus, pasImg, eq, evoImg);

        const status = document.createElement('span');
        status.style.fontWeight = '700';
        status.style.fontSize = '11px';
        if (evolvedInst) {
          status.textContent = '★ HECHA';
          status.style.color = '#a3e635';
        } else if (ready) {
          status.textContent = '¡LISTA!';
          status.style.color = '#fde68a';
        } else if (wInst) {
          status.textContent = `Nv ${wInst.level}/8`;
          status.style.color = hasPassive ? '#7dd3fc' : '#94a3b8';
        } else {
          status.textContent = 'Pasiva';
          status.style.color = '#d8b4fe';
        }

        row.append(iconsDiv, status);
        evoList.appendChild(row);
      }
    }

    right.append(rightLabel, evoList);
    layout.append(left, right);
    body.appendChild(layout);
    panel.appendChild(body);

    const footer = document.createElement('div');
    footer.className = 'modal-footer';

    const resumeBtn = document.createElement('button');
    resumeBtn.type = 'button';
    resumeBtn.className = 'btn btn-primary';
    resumeBtn.setAttribute('data-gp-primary', 'true');
    resumeBtn.setAttribute('data-gp-back', 'true');
    resumeBtn.textContent = '▶ Reanudar';
    resumeBtn.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.callbacks.onResume();
    });

    const restartBtn = document.createElement('button');
    restartBtn.type = 'button';
    restartBtn.className = 'btn btn-secondary';
    restartBtn.textContent = '↻ Reiniciar';
    restartBtn.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.callbacks.onRestart();
    });

    const qualityBtn = document.createElement('button');
    qualityBtn.type = 'button';
    qualityBtn.className = 'btn btn-quality btn-sm';
    qualityBtn.textContent = `🎨 Calidad: ${QUALITY_LABELS[this.graphicsQuality]}`;
    qualityBtn.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.callbacks.onCycleQuality?.();
    });
    this.pauseQualityBtn = qualityBtn;

    const menuBtn = document.createElement('button');
    menuBtn.type = 'button';
    menuBtn.className = 'btn btn-danger';
    menuBtn.textContent = '✕ Salir al Menú';
    menuBtn.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.callbacks.onExitToMenu();
    });

    footer.append(resumeBtn, restartBtn, qualityBtn, menuBtn);
    panel.appendChild(footer);

    this.element.appendChild(panel);
  }

  // ─────────────────────────────────────────────
  // GAME OVER / VICTORY MODAL
  // ─────────────────────────────────────────────
  public showSummary(summary: RunSummary): void {
    this.clearChestTimers();
    this.activeModal = 'summary';
    this.element.innerHTML = '';
    this.element.classList.remove('hidden');

    const panel = document.createElement('div');
    panel.className = summary.victory
      ? 'modal-panel modal-panel--toxic'
      : 'modal-panel modal-panel--crimson';

    const hazard = document.createElement('div');
    hazard.className = summary.victory
      ? 'hazard-bar hazard-bar--toxic'
      : 'hazard-bar hazard-bar--crimson';
    panel.appendChild(hazard);

    const header = document.createElement('div');
    header.className = 'modal-header';
    const title = document.createElement('h2');
    title.className = summary.victory
      ? 'modal-title'
      : 'modal-title modal-title--crimson';
    title.textContent = summary.victory
      ? '¡EXTRACCIÓN COMPLETADA!'
      : 'HAS CAÍDO';
    const sub = document.createElement('p');
    sub.className = 'modal-subtitle';
    sub.textContent = summary.newRecord
      ? '★ ¡Nuevo récord de supervivencia!'
      : summary.victory
        ? 'Derrotaste al Paciente Cero y escapaste de la zona.'
        : 'La horda superó tu posición.';

    const metaPills = document.createElement('div');
    metaPills.className = 'summary-meta-pills';
    const diffDef = DIFFICULTIES[summary.difficultyId];
    const stageDef = STAGES[summary.stageId];
    const diffPill = document.createElement('span');
    diffPill.className = summary.difficultyId === 'nightmare'
      ? 'pill pill--weapon'
      : summary.difficultyId === 'hard'
        ? 'pill pill--bonus'
        : 'pill pill--new';
    diffPill.textContent = `${diffDef.name} (×${diffDef.scrapMult})`;
    const stagePill = document.createElement('span');
    stagePill.className = 'pill pill--lvl';
    stagePill.textContent = stageDef.name;
    metaPills.append(stagePill, diffPill);
    if (summary.modifiers?.turbo) {
      const turboPill = document.createElement('span');
      turboPill.className = 'pill pill--bonus';
      turboPill.textContent = '⚡ TURBO';
      metaPills.appendChild(turboPill);
    }
    if (summary.modifiers?.endless) {
      const endPill = document.createElement('span');
      endPill.className = 'pill pill--passive';
      endPill.textContent = '♾️ INFINITO';
      metaPills.appendChild(endPill);
    }

    header.append(title, sub, metaPills);
    panel.appendChild(header);

    const body = document.createElement('div');
    body.className = 'modal-body';

    const statsGrid = document.createElement('div');
    statsGrid.className = 'summary-stats';

    const items: Array<{ label: string; val: string; gold?: boolean }> = [
      { label: 'Tiempo', val: formatTime(summary.elapsedSec) },
      { label: 'Nivel', val: `NV ${summary.level}` },
      { label: 'Bajas', val: formatInt(summary.kills) },
      { label: 'Chatarra ganada', val: `+${formatInt(summary.scrapEarned)}`, gold: true },
    ];

    for (const item of items) {
      const box = document.createElement('div');
      box.className = 'summary-stat-box';
      const lbl = document.createElement('div');
      lbl.className = 'summary-stat-label';
      lbl.textContent = item.label;
      const val = document.createElement('div');
      val.className = item.gold
        ? 'summary-stat-val summary-stat-val--gold'
        : 'summary-stat-val';
      val.textContent = item.val;
      box.append(lbl, val);
      statsGrid.appendChild(box);
    }

    body.appendChild(statsGrid);

    if ((summary.maxCombo ?? 0) > 0 || (summary.beaconsCaptured ?? 0) > 0) {
      const extraRow = document.createElement('div');
      extraRow.className = 'summary-extra-row';
      const comboBadge = document.createElement('span');
      comboBadge.className = 'pill pill--bonus';
      comboBadge.textContent = `🔥 Racha Máx: x${formatInt(summary.maxCombo ?? 0)}`;
      const beaconBadge = document.createElement('span');
      beaconBadge.className = 'pill pill--lvl';
      beaconBadge.textContent = `📡 Balizas: ${formatInt(summary.beaconsCaptured ?? 0)}`;
      extraRow.append(comboBadge, beaconBadge);
      body.appendChild(extraRow);
    }

    if (summary.newlyUnlockedAchievements?.length > 0) {
      const achBox = document.createElement('div');
      achBox.className = 'summary-ach-box';
      const achLabel = document.createElement('h3');
      achLabel.className = 'section-label';
      achLabel.style.marginBottom = '8px';
      achLabel.textContent = '🏆 Logros Desbloqueados';
      const achList = document.createElement('div');
      achList.className = 'summary-ach-list';
      for (const a of summary.newlyUnlockedAchievements) {
        const row = document.createElement('div');
        row.className = 'summary-ach-item';
        const t = document.createElement('span');
        t.className = 'summary-ach-title';
        t.textContent = `🏆 ${a.title}`;
        const r = document.createElement('span');
        r.className = 'summary-ach-reward';
        r.textContent = a.scrapBonus > 0
          ? `${a.rewardText} (+${a.scrapBonus})`
          : a.rewardText;
        row.append(t, r);
        achList.appendChild(row);
      }
      achBox.append(achLabel, achList);
      body.appendChild(achBox);
    }

    // Weapon damage breakdown sorted desc
    const dmgLabel = document.createElement('h3');
    dmgLabel.className = 'section-label';
    dmgLabel.textContent = 'Daño por Arma';
    body.appendChild(dmgLabel);

    const sorted = [...summary.weaponStats].sort((a, b) => b.totalDamage - a.totalDamage);
    const maxDmg = Math.max(1, ...sorted.map((w) => w.totalDamage));

    const bars = document.createElement('div');
    bars.className = 'damage-bars';

    for (const w of sorted) {
      const def = getWeaponById(w.id);
      const row = document.createElement('div');
      row.className = 'dmg-row';

      const img = createPixelImg(this.icons.getWeaponIconUrl(w.id), w.name);

      const name = document.createElement('span');
      name.className = w.evolved ? 'dmg-name dmg-name--evolved' : 'dmg-name';
      name.textContent = w.evolved ? `★ ${w.name}` : `${w.name} (Nv ${w.level})`;

      const track = document.createElement('div');
      track.className = 'dmg-track';
      const fill = document.createElement('div');
      fill.className = 'dmg-fill';
      fill.style.width = `${Math.max(2, (w.totalDamage / maxDmg) * 100).toFixed(1)}%`;
      fill.style.background = w.evolved
        ? `linear-gradient(90deg, ${def.color}, #fbbf24)`
        : def.color;
      track.appendChild(fill);

      const val = document.createElement('span');
      val.className = 'dmg-value';
      val.textContent = formatDamage(w.totalDamage);

      row.append(img, name, track, val);
      bars.appendChild(row);
    }

    body.appendChild(bars);
    panel.appendChild(body);

    const footer = document.createElement('div');
    footer.className = 'modal-footer';

    const replayBtn = document.createElement('button');
    replayBtn.type = 'button';
    replayBtn.className = 'btn btn-primary';
    replayBtn.setAttribute('data-gp-primary', 'true');
    replayBtn.textContent = '↻ JUGAR DE NUEVO';
    replayBtn.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.callbacks.onRestart();
    });

    const armoryBtn = document.createElement('button');
    armoryBtn.type = 'button';
    armoryBtn.className = 'btn btn-gold';
    armoryBtn.textContent = '🔧 ARMERÍA';
    armoryBtn.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.callbacks.onOpenArmoryFromSummary();
    });

    const menuBtn = document.createElement('button');
    menuBtn.type = 'button';
    menuBtn.className = 'btn btn-secondary';
    menuBtn.setAttribute('data-gp-back', 'true');
    menuBtn.textContent = 'MENÚ';
    menuBtn.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.callbacks.onExitToMenu();
    });

    footer.append(replayBtn, armoryBtn, menuBtn);
    panel.appendChild(footer);

    this.element.appendChild(panel);
  }

  public dispose(): void {
    this.clearChestTimers();
  }
}
