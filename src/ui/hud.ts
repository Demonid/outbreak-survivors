import { getPassiveById, getWeaponById } from '../game/data';
import type {
  AchievementUnlockNotice,
  BossRadioCallout,
  HudState,
  PassiveInstance,
  WeaponInstance,
} from '../game/types';
import { createPixelImg, formatInt, formatTime, type IconProvider } from './icons';

export type InputHintMode = 'keyboard' | 'touch' | 'gamepad';

export interface HudCallbacks {
  onToggleMute: () => void;
  onTogglePause: () => void;
  onCycleCamera?: () => void;
  onToggleFullscreen?: () => void;
  onDash?: () => void;
}

const MAX_SLOTS = 6;

interface SlotRefs {
  root: HTMLDivElement;
  img: HTMLImageElement;
  lvl: HTMLSpanElement;
  lastKey: string;
}

export class HudView {
  public readonly element: HTMLDivElement;
  private readonly icons: IconProvider;
  private readonly callbacks: HudCallbacks;

  private xpFill!: HTMLDivElement;
  private xpLvl!: HTMLSpanElement;
  private xpNums!: HTMLSpanElement;

  private weaponSlots: SlotRefs[] = [];
  private passiveSlots: SlotRefs[] = [];

  private clockEl!: HTMLDivElement;
  private clockCur!: HTMLSpanElement;
  private clockTarget!: HTMLSpanElement;
  private clockBadgesEl!: HTMLDivElement;
  private turboPillEl!: HTMLSpanElement;
  private endlessPillEl!: HTMLSpanElement;
  private beaconPillEl!: HTMLSpanElement;

  private comboWrapEl!: HTMLDivElement;
  private comboCountEl!: HTMLSpanElement;
  private comboLabelEl!: HTMLSpanElement;
  private comboFillEl!: HTMLDivElement;
  private lastComboCount = -1;
  private lastComboTier = -1;
  private lastComboKey = '';
  private lastBeaconKey = '';
  private lastModKey = '';

  private dashBtnEl!: HTMLButtonElement;
  private dashFillEl!: HTMLDivElement;
  private dashLabelEl!: HTMLSpanElement;
  private lastDashKey = '';

  private killsVal!: HTMLSpanElement;
  private scrapVal!: HTMLSpanElement;
  private gpPillEl!: HTMLSpanElement;
  private camBtn!: HTMLButtonElement;
  private fullscreenBtn!: HTMLButtonElement;
  private muteBtn!: HTMLButtonElement;
  private pauseBtn!: HTMLButtonElement;
  private controlsHintEl!: HTMLDivElement;

  private bossWrap!: HTMLDivElement;
  private bossName!: HTMLSpanElement;
  private bossHpText!: HTMLSpanElement;
  private bossFill!: HTMLDivElement;

  private toastEl!: HTMLDivElement;
  private toastTimeout: number | null = null;
  private lastWaveAlert = '';

  private achToastEl!: HTMLDivElement;
  private achToastQueue: AchievementUnlockNotice[] = [];
  private achToastTimeout: number | null = null;
  private achToastActive = false;

  private radioEl!: HTMLDivElement;
  private radioImgEl!: HTMLImageElement;
  private radioNameEl!: HTMLSpanElement;
  private radioTextEl!: HTMLDivElement;
  private radioTimeout: number | null = null;

  private hpWrap!: HTMLDivElement;
  private hpText!: HTMLSpanElement;
  private hpFill!: HTMLDivElement;

  private inputMode: InputHintMode = 'keyboard';
  private controllerLabel = 'Xbox';
  private fullscreenSupported = false;
  private fullscreenActive = false;

  private lastTargetSec = -1;
  private lastMuted: boolean | null = null;
  private lastKills = -1;
  private lastScrap = -1;
  private lastLevel = -1;
  private lastSec = -1;
  private lastHpKey = '';
  private lastXpKey = '';
  private lastBossKey = '';

  constructor(icons: IconProvider, callbacks: HudCallbacks) {
    this.icons = icons;
    this.callbacks = callbacks;
    this.element = document.createElement('div');
    this.element.className = 'hud hidden';
    this.buildDom();
  }

  private buildDom(): void {
    // Full-width top XP bar
    const xpWrap = document.createElement('div');
    xpWrap.className = 'hud-xp-wrap';
    this.xpFill = document.createElement('div');
    this.xpFill.className = 'hud-xp-fill';
    const xpLabel = document.createElement('div');
    xpLabel.className = 'hud-xp-label';
    this.xpLvl = document.createElement('span');
    this.xpLvl.className = 'hud-xp-lvl';
    this.xpLvl.textContent = 'NV 1';
    this.xpNums = document.createElement('span');
    this.xpNums.className = 'hud-xp-nums';
    this.xpNums.textContent = '0 / 5 XP';
    xpLabel.append(this.xpLvl, this.xpNums);
    xpWrap.append(this.xpFill, xpLabel);

    // Top row: loadout | clock | kills/scrap/buttons
    const topRow = document.createElement('div');
    topRow.className = 'hud-top-row';

    // Loadout (6 weapon + 6 passive)
    const loadout = document.createElement('div');
    loadout.className = 'hud-loadout';

    const weaponRow = document.createElement('div');
    weaponRow.className = 'hud-slots-row';
    for (let i = 0; i < MAX_SLOTS; i++) {
      const slot = this.createSlot(false);
      this.weaponSlots.push(slot);
      weaponRow.appendChild(slot.root);
    }

    const passiveRow = document.createElement('div');
    passiveRow.className = 'hud-slots-row';
    for (let i = 0; i < MAX_SLOTS; i++) {
      const slot = this.createSlot(true);
      this.passiveSlots.push(slot);
      passiveRow.appendChild(slot.root);
    }

    loadout.append(weaponRow, passiveRow);

    // Center clock
    const clockWrap = document.createElement('div');
    clockWrap.className = 'hud-clock-wrap';
    this.clockEl = document.createElement('div');
    this.clockEl.className = 'hud-clock';
    this.clockCur = document.createElement('span');
    this.clockCur.textContent = '00:00';
    this.clockTarget = document.createElement('span');
    this.clockTarget.className = 'hud-clock-target';
    this.clockTarget.textContent = '/ 15:00';
    this.clockEl.append(this.clockCur, this.clockTarget);

    this.clockBadgesEl = document.createElement('div');
    this.clockBadgesEl.className = 'hud-clock-badges';
    this.turboPillEl = document.createElement('span');
    this.turboPillEl.className = 'hud-turbo-pill hidden';
    this.turboPillEl.textContent = '⚡ TURBO';
    this.endlessPillEl = document.createElement('span');
    this.endlessPillEl.className = 'hud-endless-pill hidden';
    this.beaconPillEl = document.createElement('span');
    this.beaconPillEl.className = 'hud-beacon-pill hidden';
    this.clockBadgesEl.append(this.turboPillEl, this.endlessPillEl, this.beaconPillEl);

    clockWrap.append(this.clockEl, this.clockBadgesEl);

    // Top-right pills + controls
    const topRight = document.createElement('div');
    topRight.className = 'hud-topright';

    const killsPill = document.createElement('div');
    killsPill.className = 'hud-stat-pill hud-stat-pill--kills';
    killsPill.title = 'Zombis eliminados';
    const killsIcon = document.createElement('span');
    killsIcon.className = 'hud-stat-icon';
    killsIcon.textContent = '☠';
    this.killsVal = document.createElement('span');
    this.killsVal.className = 'hud-stat-val';
    this.killsVal.textContent = '0';
    killsPill.append(killsIcon, this.killsVal);

    const scrapPill = document.createElement('div');
    scrapPill.className = 'hud-stat-pill hud-stat-pill--scrap';
    scrapPill.title = 'Chatarra recolectada';
    const scrapIcon = createPixelImg(this.icons.getPickupIconUrl('scrap'), 'Chatarra');
    scrapIcon.style.width = '16px';
    scrapIcon.style.height = '16px';
    this.scrapVal = document.createElement('span');
    this.scrapVal.className = 'hud-stat-val';
    this.scrapVal.textContent = '0';
    scrapPill.append(scrapIcon, this.scrapVal);

    this.gpPillEl = document.createElement('span');
    this.gpPillEl.className = 'gp-status-pill hidden';
    this.gpPillEl.textContent = '🎮 XBOX';

    this.camBtn = document.createElement('button');
    this.camBtn.type = 'button';
    this.camBtn.className = 'btn-cam';
    this.camBtn.title = 'Cambiar cámara 3D (C)';
    this.camBtn.setAttribute('aria-label', 'Cambiar ángulo de cámara');
    this.camBtn.textContent = '🎥 3D';
    this.camBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onCycleCamera?.();
    });

    this.fullscreenBtn = document.createElement('button');
    this.fullscreenBtn.type = 'button';
    this.fullscreenBtn.className = 'btn-icon hidden';
    this.fullscreenBtn.title = 'Pantalla completa';
    this.fullscreenBtn.setAttribute('aria-label', 'Pantalla completa');
    this.fullscreenBtn.textContent = '⛶';
    this.fullscreenBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onToggleFullscreen?.();
    });

    this.muteBtn = document.createElement('button');
    this.muteBtn.type = 'button';
    this.muteBtn.className = 'btn-icon';
    this.muteBtn.title = 'Silenciar / Activar audio';
    this.muteBtn.setAttribute('aria-label', 'Silenciar audio');
    this.muteBtn.textContent = '🔊';
    this.muteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onToggleMute();
    });

    this.pauseBtn = document.createElement('button');
    this.pauseBtn.type = 'button';
    this.pauseBtn.className = 'btn-icon';
    this.pauseBtn.title = 'Pausa (ESC / P)';
    this.pauseBtn.setAttribute('aria-label', 'Pausar partida');
    this.pauseBtn.textContent = '❚❚';
    this.pauseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onTogglePause();
    });

    topRight.append(
      this.gpPillEl,
      killsPill,
      scrapPill,
      this.camBtn,
      this.fullscreenBtn,
      this.muteBtn,
      this.pauseBtn
    );
    topRow.append(loadout, clockWrap, topRight);

    // Center-top Boss HP Bar
    this.bossWrap = document.createElement('div');
    this.bossWrap.className = 'hud-boss hidden';
    const bossHeader = document.createElement('div');
    bossHeader.className = 'hud-boss-header';
    this.bossName = document.createElement('span');
    this.bossName.className = 'hud-boss-name';
    this.bossHpText = document.createElement('span');
    this.bossHpText.className = 'hud-boss-hp-text';
    bossHeader.append(this.bossName, this.bossHpText);
    const bossTrack = document.createElement('div');
    bossTrack.className = 'hud-boss-track';
    this.bossFill = document.createElement('div');
    this.bossFill.className = 'hud-boss-fill';
    bossTrack.appendChild(this.bossFill);
    this.bossWrap.append(bossHeader, bossTrack);

    // Wave / event alert toast
    this.toastEl = document.createElement('div');
    this.toastEl.className = 'hud-wave-toast hidden';

    // Achievement unlock toast (positioned cleanly top-right, separate from wave alert)
    this.achToastEl = document.createElement('div');
    this.achToastEl.className = 'ach-toast hidden';

    // Non-blocking mid-run boss radio callout
    this.radioEl = document.createElement('div');
    this.radioEl.className = 'hud-radio-callout hidden';
    const radioPortrait = document.createElement('div');
    radioPortrait.className = 'hud-radio-portrait';
    this.radioImgEl = document.createElement('img');
    this.radioImgEl.className = 'pixel-art';
    this.radioImgEl.draggable = false;
    radioPortrait.appendChild(this.radioImgEl);
    const radioContent = document.createElement('div');
    radioContent.className = 'hud-radio-content';
    const radioHead = document.createElement('div');
    radioHead.className = 'hud-radio-head';
    const radioTag = document.createElement('span');
    radioTag.className = 'hud-radio-tag';
    radioTag.textContent = 'RADIO';
    this.radioNameEl = document.createElement('span');
    this.radioNameEl.className = 'hud-radio-name';
    radioHead.append(radioTag, this.radioNameEl);
    this.radioTextEl = document.createElement('div');
    this.radioTextEl.className = 'hud-radio-text';
    radioContent.append(radioHead, this.radioTextEl);
    this.radioEl.append(radioPortrait, radioContent);

    // Bottom-left subtle HP bar
    this.hpWrap = document.createElement('div');
    this.hpWrap.className = 'hud-hp-wrap';
    const hpHeader = document.createElement('div');
    hpHeader.className = 'hud-hp-header';
    const hpLabel = document.createElement('span');
    hpLabel.textContent = 'SALUD';
    this.hpText = document.createElement('span');
    this.hpText.textContent = '100 / 100';
    hpHeader.append(hpLabel, this.hpText);
    const hpTrack = document.createElement('div');
    hpTrack.className = 'hud-hp-track';
    this.hpFill = document.createElement('div');
    this.hpFill.className = 'hud-hp-fill';
    hpTrack.appendChild(this.hpFill);
    this.hpWrap.append(hpHeader, hpTrack);

    // Live Combo / Frenzy badge
    this.comboWrapEl = document.createElement('div');
    this.comboWrapEl.className = 'hud-combo hidden';
    const comboTop = document.createElement('div');
    comboTop.className = 'hud-combo-top';
    this.comboCountEl = document.createElement('span');
    this.comboCountEl.className = 'hud-combo-count';
    this.comboLabelEl = document.createElement('span');
    this.comboLabelEl.className = 'hud-combo-label';
    comboTop.append(this.comboCountEl, this.comboLabelEl);
    const comboTrack = document.createElement('div');
    comboTrack.className = 'hud-combo-track';
    this.comboFillEl = document.createElement('div');
    this.comboFillEl.className = 'hud-combo-fill';
    comboTrack.appendChild(this.comboFillEl);
    this.comboWrapEl.append(comboTop, comboTrack);

    // Ergonomic floating Dash button (safe for multi-touch left joystick)
    this.dashBtnEl = document.createElement('button');
    this.dashBtnEl.type = 'button';
    this.dashBtnEl.className = 'hud-dash-btn';
    this.dashBtnEl.title = 'Impulso táctico (ESPACIO / SHIFT / RT)';
    this.dashBtnEl.setAttribute('aria-label', 'Impulso táctico Dash');
    this.dashFillEl = document.createElement('div');
    this.dashFillEl.className = 'hud-dash-fill';
    const dashIcon = document.createElement('span');
    dashIcon.className = 'hud-dash-icon';
    dashIcon.textContent = '⚡';
    this.dashLabelEl = document.createElement('span');
    this.dashLabelEl.className = 'hud-dash-label';
    this.dashLabelEl.textContent = 'DASH';
    this.dashBtnEl.append(this.dashFillEl, dashIcon, this.dashLabelEl);
    this.dashBtnEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onDash?.();
    });
    this.dashBtnEl.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });

    // Subtle controls hint
    this.controlsHintEl = document.createElement('div');
    this.controlsHintEl.className = 'hud-controls-hint';
    this.refreshInputHint();

    this.element.append(
      xpWrap,
      topRow,
      this.bossWrap,
      this.comboWrapEl,
      this.toastEl,
      this.achToastEl,
      this.radioEl,
      this.hpWrap,
      this.dashBtnEl,
      this.controlsHintEl
    );
  }

  private createSlot(isPassive: boolean): SlotRefs {
    const root = document.createElement('div');
    root.className = isPassive ? 'hud-slot hud-slot--passive' : 'hud-slot';
    const img = document.createElement('img');
    img.className = 'pixel-art hidden';
    img.draggable = false;
    const lvl = document.createElement('span');
    lvl.className = 'hud-slot-lvl hidden';
    root.append(img, lvl);
    return { root, img, lvl, lastKey: '' };
  }

  public show(): void {
    this.element.classList.remove('hidden');
  }

  public hide(): void {
    this.element.classList.add('hidden');
  }

  public setInputHintMode(mode: InputHintMode, controllerLabel?: string): void {
    this.inputMode = mode;
    if (controllerLabel) this.controllerLabel = controllerLabel;
    this.refreshInputHint();
  }

  private refreshInputHint(): void {
    if (this.inputMode === 'gamepad') {
      const shortLabel = this.controllerLabel.replace(/^Control\s+/i, '').toUpperCase() || 'CONTROL';
      this.gpPillEl.textContent = `🎮 ${shortLabel}`;
      this.gpPillEl.classList.remove('hidden');
      this.controlsHintEl.textContent = '🎮 STICK MOVER • [RT/A] DASH • [Y] CÁMARA • [START] PAUSA';
    } else if (this.inputMode === 'touch') {
      this.gpPillEl.classList.add('hidden');
      this.controlsHintEl.textContent = 'ARRASTRA PARA MOVERTE • ⚡ DASH • 🎥 CÁMARA';
    } else {
      this.gpPillEl.classList.add('hidden');
      this.controlsHintEl.textContent = 'WASD / FLECHAS • ESPACIO DASH • C CÁMARA • ESC PAUSA';
    }
  }

  public setFullscreenSupported(supported: boolean): void {
    this.fullscreenSupported = supported;
    this.fullscreenBtn.classList.toggle('hidden', !supported);
  }

  public setFullscreenActive(active: boolean): void {
    this.fullscreenActive = active;
    if (!this.fullscreenSupported) return;
    this.fullscreenBtn.textContent = active ? '🗗' : '⛶';
    this.fullscreenBtn.title = active ? 'Salir de pantalla completa' : 'Pantalla completa';
  }

  public showWaveAlert(text: string): void {
    if (!text) return;
    if (this.toastTimeout !== null) {
      window.clearTimeout(this.toastTimeout);
      this.toastTimeout = null;
    }
    this.lastWaveAlert = text;
    this.toastEl.textContent = text;
    this.toastEl.classList.remove('hidden', 'hud-wave-toast--active');
    // Force reflow so the slide-in animation restarts cleanly
    void this.toastEl.offsetWidth;
    this.toastEl.classList.add('hud-wave-toast--active');
    this.toastTimeout = window.setTimeout(() => {
      this.toastEl.classList.add('hidden');
      this.toastEl.classList.remove('hud-wave-toast--active');
      this.toastTimeout = null;
    }, 3450);
  }

  public clearWaveAlert(): void {
    if (this.toastTimeout !== null) {
      window.clearTimeout(this.toastTimeout);
      this.toastTimeout = null;
    }
    this.lastWaveAlert = '';
    this.toastEl.classList.add('hidden');
    this.toastEl.classList.remove('hud-wave-toast--active');
  }

  public showAchievementToast(notice: AchievementUnlockNotice): void {
    this.achToastQueue.push(notice);
    if (!this.achToastActive) {
      this.flushAchievementToast();
    }
  }

  public showRadioCallout(callout: BossRadioCallout, bustUrl: string): void {
    if (this.radioTimeout !== null) {
      window.clearTimeout(this.radioTimeout);
      this.radioTimeout = null;
    }
    this.radioNameEl.textContent = callout.speakerName;
    this.radioTextEl.textContent = callout.text;
    if (bustUrl) {
      this.radioImgEl.src = bustUrl;
      this.radioImgEl.alt = callout.speakerName;
    }
    this.radioEl.classList.remove('hidden', 'hud-radio-callout--active');
    void this.radioEl.offsetWidth;
    this.radioEl.classList.add('hud-radio-callout--active');
    this.radioTimeout = window.setTimeout(() => {
      this.radioEl.classList.add('hidden');
      this.radioEl.classList.remove('hud-radio-callout--active');
      this.radioTimeout = null;
    }, 3650);
  }

  public clearRadioCallout(): void {
    if (this.radioTimeout !== null) {
      window.clearTimeout(this.radioTimeout);
      this.radioTimeout = null;
    }
    this.radioEl.classList.add('hidden');
    this.radioEl.classList.remove('hud-radio-callout--active');
  }

  private flushAchievementToast(): void {
    const next = this.achToastQueue.shift();
    if (!next) {
      this.achToastActive = false;
      this.achToastEl.classList.add('hidden');
      this.achToastEl.classList.remove('ach-toast--active');
      return;
    }
    this.achToastActive = true;
    this.achToastEl.innerHTML = '';

    const icon = document.createElement('div');
    icon.className = 'ach-toast-icon';
    icon.textContent = '🏆';

    const content = document.createElement('div');
    content.className = 'ach-toast-content';

    const kicker = document.createElement('span');
    kicker.className = 'ach-toast-kicker';
    kicker.textContent = 'LOGRO DESBLOQUEADO';

    const title = document.createElement('span');
    title.className = 'ach-toast-title';
    title.textContent = next.title;

    const reward = document.createElement('span');
    reward.className = 'ach-toast-reward';
    reward.textContent = next.scrapBonus > 0
      ? `${next.rewardText} • +${next.scrapBonus} Chatarra`
      : next.rewardText;

    content.append(kicker, title, reward);
    this.achToastEl.append(icon, content);

    this.achToastEl.classList.remove('hidden', 'ach-toast--active');
    void this.achToastEl.offsetWidth;
    this.achToastEl.classList.add('ach-toast--active');

    this.achToastTimeout = window.setTimeout(() => {
      this.achToastTimeout = null;
      this.flushAchievementToast();
    }, 4200);
  }

  public update(state: HudState): void {
    // XP bar
    const xpPct = state.xpToNext > 0 ? Math.min(100, Math.max(0, (state.xp / state.xpToNext) * 100)) : 0;
    const xpKey = `${Math.floor(state.xp)}/${Math.floor(state.xpToNext)}`;
    if (xpKey !== this.lastXpKey) {
      this.lastXpKey = xpKey;
      this.xpFill.style.width = `${xpPct.toFixed(1)}%`;
      this.xpNums.textContent = `${formatInt(state.xp)} / ${formatInt(state.xpToNext)} XP`;
    }
    if (state.level !== this.lastLevel) {
      this.lastLevel = state.level;
      this.xpLvl.textContent = `NV ${state.level}`;
    }

    // Clock
    const sec = Math.floor(state.elapsedSec);
    if (sec !== this.lastSec) {
      this.lastSec = sec;
      this.clockCur.textContent = formatTime(sec);
      this.clockEl.classList.toggle('hud-clock--danger', state.elapsedSec >= state.targetDurationSec - 60);
    }
    const targetSec = Math.floor(state.targetDurationSec);
    if (targetSec !== this.lastTargetSec) {
      this.lastTargetSec = targetSec;
      this.clockTarget.textContent = `/ ${formatTime(targetSec)}`;
    }

    // Kills & scrap
    if (state.kills !== this.lastKills) {
      this.lastKills = state.kills;
      this.killsVal.textContent = formatInt(state.kills);
    }
    if (state.scrap !== this.lastScrap) {
      this.lastScrap = state.scrap;
      this.scrapVal.textContent = formatInt(state.scrap);
    }

    // Mute icon
    if (state.muted !== this.lastMuted) {
      this.lastMuted = state.muted;
      this.muteBtn.textContent = state.muted ? '🔇' : '🔊';
      this.muteBtn.title = state.muted ? 'Activar audio' : 'Silenciar audio';
    }

    // HP bar
    const hpCur = Math.max(0, Math.ceil(state.hp));
    const hpMax = Math.max(1, Math.ceil(state.maxHp));
    const hpKey = `${hpCur}/${hpMax}`;
    if (hpKey !== this.lastHpKey) {
      this.lastHpKey = hpKey;
      const pct = Math.min(100, Math.max(0, (state.hp / state.maxHp) * 100));
      this.hpFill.style.width = `${pct.toFixed(1)}%`;
      this.hpText.textContent = `${hpCur} / ${hpMax}`;
      this.hpWrap.classList.toggle('hud-hp-wrap--low', pct <= 30);
    }

    // Weapon slots
    this.updateWeaponSlots(state.weapons);
    // Passive slots
    this.updatePassiveSlots(state.passives);

    // Boss HP bar
    if (state.activeBoss && state.activeBoss.hp > 0) {
      const bHp = Math.ceil(state.activeBoss.hp);
      const bMax = Math.max(1, Math.ceil(state.activeBoss.maxHp));
      const bKey = `${state.activeBoss.name}:${bHp}/${bMax}`;
      if (bKey !== this.lastBossKey) {
        this.lastBossKey = bKey;
        this.bossWrap.classList.remove('hidden');
        this.bossName.textContent = `⚠ ${state.activeBoss.name}`;
        this.bossHpText.textContent = `${formatInt(bHp)} / ${formatInt(bMax)}`;
        const pct = Math.min(100, Math.max(0, (state.activeBoss.hp / bMax) * 100));
        this.bossFill.style.width = `${pct.toFixed(1)}%`;
      }
    } else if (this.lastBossKey !== '') {
      this.lastBossKey = '';
      this.bossWrap.classList.add('hidden');
    }

    // Wave alert passed via HudState
    if (state.waveAlert && state.waveAlert !== this.lastWaveAlert) {
      this.showWaveAlert(state.waveAlert);
    }

    // Run modifiers & Endless wave pills
    const modKey = `${state.modifiers?.turbo ? 1 : 0}:${state.modifiers?.endless ? 1 : 0}:${state.endlessWave ?? 0}`;
    if (modKey !== this.lastModKey) {
      this.lastModKey = modKey;
      this.turboPillEl.classList.toggle('hidden', !state.modifiers?.turbo);
      const showEndless = Boolean(state.modifiers?.endless && (state.endlessWave ?? 0) > 0);
      this.endlessPillEl.classList.toggle('hidden', !showEndless);
      if (showEndless) {
        this.endlessPillEl.textContent = `♾️ OLEADA ${state.endlessWave}`;
      }
    }

    // Beacon progress pill
    const beaconPct = state.beaconProgress !== undefined
      ? Math.max(0, Math.min(100, Math.round(state.beaconProgress * 100)))
      : -1;
    const beaconKey = String(beaconPct);
    if (beaconKey !== this.lastBeaconKey) {
      this.lastBeaconKey = beaconKey;
      if (beaconPct >= 0) {
        this.beaconPillEl.classList.remove('hidden');
        this.beaconPillEl.textContent = beaconPct > 0 ? `📡 BALIZA ${beaconPct}%` : '📡 BALIZA ACTIVA';
      } else {
        this.beaconPillEl.classList.add('hidden');
      }
    }

    // Combo / Frenzy badge
    const comboCount = state.comboCount ?? 0;
    const comboTier = state.comboTier ?? 0;
    const comboTimer = state.comboTimer ?? 0;
    const comboKey = `${comboCount}:${comboTier}:${Math.round(comboTimer * 10)}`;
    if (comboKey !== this.lastComboKey) {
      this.lastComboKey = comboKey;
      if (comboCount >= 5 && comboTimer > 0) {
        this.comboWrapEl.classList.remove('hidden', 'hud-combo--tier-1', 'hud-combo--tier-2', 'hud-combo--tier-3');
        if (comboTier > 0) {
          this.comboWrapEl.classList.add(`hud-combo--tier-${comboTier}`);
        }
        this.comboCountEl.textContent = `x${comboCount}`;
        this.comboLabelEl.textContent =
          comboTier === 3
            ? '¡IMPARABLE!'
            : comboTier === 2
              ? '¡MASACRE!'
              : comboTier === 1
                ? '¡FRENESÍ!'
                : 'RACHA';
        this.comboFillEl.style.width = `${Math.max(0, Math.min(100, (comboTimer / 4.0) * 100)).toFixed(0)}%`;
        if (comboCount > this.lastComboCount || comboTier > this.lastComboTier) {
          this.comboWrapEl.classList.remove('hud-combo--pop');
          void this.comboWrapEl.offsetWidth;
          this.comboWrapEl.classList.add('hud-combo--pop');
        }
      } else {
        this.comboWrapEl.classList.add('hidden');
      }
      this.lastComboCount = comboCount;
      this.lastComboTier = comboTier;
    }

    // Dash button cooldown
    const dashCd = Math.max(0, state.dashCooldown ?? 0);
    const dashMax = Math.max(0.1, state.dashMaxCooldown ?? 4.5);
    const dashKey = `${dashCd > 0.05 ? dashCd.toFixed(1) : '0'}:${dashMax.toFixed(1)}`;
    if (dashKey !== this.lastDashKey) {
      this.lastDashKey = dashKey;
      const ready = dashCd <= 0.05;
      this.dashBtnEl.classList.toggle('hud-dash-btn--cooldown', !ready);
      const ratio = ready ? 1 : Math.max(0, Math.min(1, 1 - dashCd / dashMax));
      this.dashFillEl.style.height = `${(ratio * 100).toFixed(0)}%`;
      this.dashLabelEl.textContent = ready ? 'DASH' : `${dashCd.toFixed(1)}s`;
    }
  }

  private updateWeaponSlots(weapons: WeaponInstance[]): void {
    for (let i = 0; i < MAX_SLOTS; i++) {
      const slot = this.weaponSlots[i];
      const item = weapons[i];
      if (!item) {
        if (slot.lastKey !== 'empty') {
          slot.lastKey = 'empty';
          slot.root.className = 'hud-slot';
          slot.root.title = '';
          slot.img.classList.add('hidden');
          slot.lvl.classList.add('hidden');
        }
        continue;
      }
      const key = `${item.id}:${item.level}:${item.evolved ? 1 : 0}`;
      if (key === slot.lastKey) continue;
      slot.lastKey = key;
      const wDef = getWeaponById(item.id);
      slot.root.className = item.evolved
        ? 'hud-slot hud-slot--filled hud-slot--evolved'
        : 'hud-slot hud-slot--filled';
      slot.root.title = item.evolved ? `★ ${wDef.name} (Evolucionada)` : `${wDef.name} (Nv ${item.level})`;
      slot.img.src = this.icons.getWeaponIconUrl(item.id);
      slot.img.alt = wDef.name;
      slot.img.classList.remove('hidden');
      slot.lvl.textContent = item.evolved ? '★' : String(item.level);
      slot.lvl.classList.remove('hidden');
    }
  }

  private updatePassiveSlots(passives: PassiveInstance[]): void {
    for (let i = 0; i < MAX_SLOTS; i++) {
      const slot = this.passiveSlots[i];
      const item = passives[i];
      if (!item) {
        if (slot.lastKey !== 'empty') {
          slot.lastKey = 'empty';
          slot.root.className = 'hud-slot hud-slot--passive';
          slot.root.title = '';
          slot.img.classList.add('hidden');
          slot.lvl.classList.add('hidden');
        }
        continue;
      }
      const key = `${item.id}:${item.level}`;
      if (key === slot.lastKey) continue;
      slot.lastKey = key;
      const pDef = getPassiveById(item.id);
      slot.root.className = 'hud-slot hud-slot--passive hud-slot--filled';
      slot.root.title = `${pDef.name} (Nv ${item.level})`;
      slot.img.src = this.icons.getPassiveIconUrl(item.id);
      slot.img.alt = pDef.name;
      slot.img.classList.remove('hidden');
      slot.lvl.textContent = String(item.level);
      slot.lvl.classList.remove('hidden');
    }
  }

  public dispose(): void {
    this.clearWaveAlert();
    this.clearRadioCallout();
    if (this.achToastTimeout !== null) {
      window.clearTimeout(this.achToastTimeout);
      this.achToastTimeout = null;
    }
    this.achToastQueue.length = 0;
    this.achToastActive = false;
  }
}
