import type { GamePhase } from '../game/types';

export interface GamepadCallbacks {
  onConnectionChange?: (connected: boolean, label: string) => void;
  onMove: (x: number, y: number) => void;
  onPauseToggle: () => void;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onUiAction?: () => void;
  onInputActive?: (label: string) => void;
  onCutsceneAdvance?: () => void;
  onCutsceneSkip?: () => void;
  onDash?: () => void;
}

type NavDirection = 'up' | 'down' | 'left' | 'right' | null;

const XBOX_ID_REGEX = /xbox|xinput|045e|microsoft/i;

const MOVE_DEADZONE = 0.16;
const UI_STICK_THRESHOLD = 0.55;
const REPEAT_INITIAL_DELAY = 0.36;
const REPEAT_RATE = 0.13;
const FOCUS_CLASS = 'gp-focus';

const BTN_A = 0;
const BTN_B = 1;
const BTN_X = 2;
const BTN_Y = 3;
const BTN_LB = 4;
const BTN_RB = 5;
const BTN_RT = 7;
const BTN_BACK = 8;
const BTN_START = 9;
const BTN_DPAD_UP = 12;
const BTN_DPAD_DOWN = 13;
const BTN_DPAD_LEFT = 14;
const BTN_DPAD_RIGHT = 15;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function formatPadLabel(pad: Gamepad | null): string {
  if (!pad) return 'Control';
  return XBOX_ID_REGEX.test(pad.id || '') ? 'Control Xbox' : 'Control';
}

export class GamepadManager {
  private readonly uiRoot: HTMLElement;
  private readonly callbacks: GamepadCallbacks;

  private connected = false;
  private activePadIndex: number | null = null;
  private activePadId = '';
  private lastKnownLabel = 'Control Xbox';

  private prevButtons: boolean[] = [];
  private navDir: NavDirection = null;
  private navRepeatTimer = 0;

  private focusedEl: HTMLElement | null = null;
  private focusSuppressed = false;
  private hasBeenUsed = false;
  private disposed = false;

  private readonly onPadConnected = (ev: GamepadEvent): void => {
    if (this.disposed) return;
    const pad = ev?.gamepad ?? null;
    if (pad && pad.connected) {
      this.activePadIndex = pad.index;
      this.activePadId = pad.id || '';
      this.focusSuppressed = false;
      this.prevButtons = [];
      this.updateConnectionState(true, formatPadLabel(pad));
    } else {
      this.syncActiveGamepad();
    }
  };

  private readonly onPadDisconnected = (ev: GamepadEvent): void => {
    if (this.disposed) return;
    if (ev?.gamepad && ev.gamepad.index === this.activePadIndex) {
      this.activePadIndex = null;
      this.activePadId = '';
      this.prevButtons = [];
      this.navDir = null;
      this.navRepeatTimer = 0;
    }
    this.syncActiveGamepad();
  };

  constructor(uiRoot: HTMLElement, callbacks: GamepadCallbacks) {
    this.uiRoot = uiRoot;
    this.callbacks = callbacks;

    if (typeof window !== 'undefined') {
      window.addEventListener('gamepadconnected', this.onPadConnected);
      window.addEventListener('gamepaddisconnected', this.onPadDisconnected);
    }
  }

  public update(dt: number, phase: GamePhase): void {
    if (this.disposed) return;

    const pad = this.syncActiveGamepad();
    if (!pad) {
      this.callbacks.onMove(0, 0);
      this.prevButtons = [];
      this.navDir = null;
      this.navRepeatTimer = 0;
      this.clearFocusElement();
      return;
    }

    const safeDt = Number.isFinite(dt) ? clamp(dt, 0, 0.25) : 0;
    const label = this.getLabel();

    const readBtn = (index: number): boolean => this.isButtonPressed(pad, index);
    const wasBtn = (index: number): boolean => Boolean(this.prevButtons[index]);
    const justPressed = (index: number): boolean => readBtn(index) && !wasBtn(index);

    const aPressed = justPressed(BTN_A);
    const bPressed = justPressed(BTN_B);
    const xPressed = justPressed(BTN_X);
    const yPressed = justPressed(BTN_Y);
    const lbPressed = justPressed(BTN_LB);
    const rbPressed = justPressed(BTN_RB);
    const rtPressed = justPressed(BTN_RT);
    const backPressed = justPressed(BTN_BACK);
    const startPressed = justPressed(BTN_START);

    const anyButtonEdge =
      aPressed ||
      bPressed ||
      xPressed ||
      yPressed ||
      lbPressed ||
      rbPressed ||
      rtPressed ||
      backPressed ||
      startPressed ||
      justPressed(BTN_DPAD_UP) ||
      justPressed(BTN_DPAD_DOWN) ||
      justPressed(BTN_DPAD_LEFT) ||
      justPressed(BTN_DPAD_RIGHT);

    if (anyButtonEdge) {
      this.markInputActive(label);
    }

    if (phase === 'playing') {
      this.clearFocusElement();
      this.navDir = null;
      this.navRepeatTimer = 0;

      const { x, y, active } = this.readGameplayMovement(pad);
      if (active) {
        this.markInputActive(label);
      }
      this.callbacks.onMove(x, y);

      if (startPressed) {
        this.callbacks.onPauseToggle();
      }
      if (yPressed || rbPressed) {
        this.callbacks.onCycleCamera();
      }
      if (backPressed) {
        this.callbacks.onToggleMute();
      }
      if (aPressed || lbPressed || rtPressed) {
        this.callbacks.onDash?.();
      }
    } else if (phase === 'cutscene') {
      this.clearFocusElement();
      this.navDir = null;
      this.navRepeatTimer = 0;
      this.callbacks.onMove(0, 0);

      if (aPressed) {
        this.callbacks.onCutsceneAdvance?.();
      } else if (bPressed || startPressed) {
        this.callbacks.onCutsceneSkip?.();
      }
      if (backPressed) {
        this.callbacks.onToggleMute();
      }
    } else {
      this.callbacks.onMove(0, 0);

      // Keep camera & mute shortcuts available outside active combat too.
      if (yPressed || rbPressed) {
        this.callbacks.onCycleCamera();
      }
      if (backPressed) {
        this.callbacks.onToggleMute();
      }

      const dir = this.readUiDirection(pad);
      if (dir !== null) {
        this.markInputActive(label);
      }

      const focusables = this.collectFocusables();

      if (this.connected && !this.focusSuppressed && (this.hasBeenUsed || focusables.length > 0)) {
        if (!this.focusedEl || !focusables.includes(this.focusedEl)) {
          this.autoPickFocus(focusables);
        }
      }

      this.handleUiDirection(dir, safeDt, focusables);

      if (aPressed) {
        this.handleUiConfirm(phase, focusables);
      } else if (bPressed) {
        this.handleUiBack(phase);
      } else if (xPressed) {
        this.handleUiReroll();
      } else if (startPressed) {
        this.handleUiStart(phase);
      }
    }

    this.snapshotButtons(pad);
  }

  public clearFocus(): void {
    this.focusSuppressed = true;
    this.clearFocusElement();
  }

  public isConnected(): boolean {
    return this.connected;
  }

  public getLabel(): string {
    if (!this.connected) return 'Control';
    return XBOX_ID_REGEX.test(this.activePadId) ? 'Control Xbox' : 'Control';
  }

  public getActiveGamepad(): Gamepad | null {
    return this.findActiveGamepad();
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (typeof window !== 'undefined') {
      window.removeEventListener('gamepadconnected', this.onPadConnected);
      window.removeEventListener('gamepaddisconnected', this.onPadDisconnected);
    }

    this.clearFocusElement();
    this.callbacks.onMove(0, 0);
    this.prevButtons = [];
    this.navDir = null;
    this.navRepeatTimer = 0;
  }

  private markInputActive(label: string): void {
    this.hasBeenUsed = true;
    this.focusSuppressed = false;
    this.callbacks.onInputActive?.(label);
  }

  private syncActiveGamepad(): Gamepad | null {
    const pad = this.findActiveGamepad();
    if (pad) {
      const changedPad = this.activePadIndex !== pad.index || this.activePadId !== (pad.id || '');
      if (changedPad) {
        this.activePadIndex = pad.index;
        this.activePadId = pad.id || '';
        this.prevButtons = [];
        this.navDir = null;
        this.navRepeatTimer = 0;
      }
      const label = formatPadLabel(pad);
      this.updateConnectionState(true, label);
      return pad;
    }

    this.activePadIndex = null;
    this.activePadId = '';
    this.updateConnectionState(false, this.lastKnownLabel);
    return null;
  }

  private updateConnectionState(nextConnected: boolean, label: string): void {
    if (nextConnected) {
      this.lastKnownLabel = label;
    }

    if (this.connected !== nextConnected) {
      this.connected = nextConnected;
      if (nextConnected) {
        this.focusSuppressed = false;
      }
      this.callbacks.onConnectionChange?.(nextConnected, nextConnected ? label : this.lastKnownLabel);
    }
  }

  private findActiveGamepad(): Gamepad | null {
    try {
      const pads = typeof navigator !== 'undefined' ? navigator.getGamepads?.() : null;
      if (!pads) return null;

      if (this.activePadIndex !== null) {
        const current = pads[this.activePadIndex];
        if (current && current.connected) {
          return current;
        }
      }

      let fallback: Gamepad | null = null;
      for (let i = 0; i < pads.length; i++) {
        const p = pads[i];
        if (!p || !p.connected) continue;
        if (p.mapping === 'standard') {
          return p;
        }
        if (!fallback) fallback = p;
      }
      return fallback;
    } catch {
      return null;
    }
  }

  private isButtonPressed(pad: Gamepad, index: number): boolean {
    try {
      const btn = pad.buttons?.[index];
      if (!btn) return false;
      return Boolean(btn.pressed || (typeof btn.value === 'number' && btn.value > 0.5));
    } catch {
      return false;
    }
  }

  private readAxis(pad: Gamepad, index: number): number {
    try {
      const val = pad.axes?.[index];
      return typeof val === 'number' && Number.isFinite(val) ? val : 0;
    } catch {
      return 0;
    }
  }

  private snapshotButtons(pad: Gamepad): void {
    try {
      const count = pad.buttons?.length ?? 0;
      const next = new Array<boolean>(count);
      for (let i = 0; i < count; i++) {
        next[i] = this.isButtonPressed(pad, i);
      }
      this.prevButtons = next;
    } catch {
      this.prevButtons = [];
    }
  }

  private readGameplayMovement(pad: Gamepad): { x: number; y: number; active: boolean } {
    let mx = 0;
    let my = 0;
    let active = false;

    // D-Pad overrides/falls back with normalized diagonal speed.
    const dx =
      (this.isButtonPressed(pad, BTN_DPAD_RIGHT) ? 1 : 0) -
      (this.isButtonPressed(pad, BTN_DPAD_LEFT) ? 1 : 0);
    const dy =
      (this.isButtonPressed(pad, BTN_DPAD_DOWN) ? 1 : 0) -
      (this.isButtonPressed(pad, BTN_DPAD_UP) ? 1 : 0);

    if (dx !== 0 || dy !== 0) {
      const len = Math.hypot(dx, dy);
      mx = dx / len;
      my = dy / len;
      active = true;
    } else {
      const ax = this.readAxis(pad, 0);
      const ay = this.readAxis(pad, 1);
      const rawMag = Math.hypot(ax, ay);
      if (rawMag > MOVE_DEADZONE) {
        const mag = clamp((rawMag - MOVE_DEADZONE) / (1 - MOVE_DEADZONE), 0, 1);
        mx = (ax / rawMag) * mag;
        my = (ay / rawMag) * mag;
        active = true;
      }
    }

    return { x: mx, y: my, active };
  }

  private readUiDirection(pad: Gamepad): NavDirection {
    const up = this.isButtonPressed(pad, BTN_DPAD_UP);
    const down = this.isButtonPressed(pad, BTN_DPAD_DOWN);
    const left = this.isButtonPressed(pad, BTN_DPAD_LEFT);
    const right = this.isButtonPressed(pad, BTN_DPAD_RIGHT);

    if (up && !down) return 'up';
    if (down && !up) return 'down';
    if (left && !right) return 'left';
    if (right && !left) return 'right';

    const ax = this.readAxis(pad, 0);
    const ay = this.readAxis(pad, 1);
    const absX = Math.abs(ax);
    const absY = Math.abs(ay);

    if (absX > UI_STICK_THRESHOLD || absY > UI_STICK_THRESHOLD) {
      if (absX >= absY) {
        return ax > 0 ? 'right' : 'left';
      }
      return ay > 0 ? 'down' : 'up';
    }

    return null;
  }

  private handleUiDirection(dir: NavDirection, dt: number, focusables: HTMLElement[]): void {
    if (dir === null) {
      this.navDir = null;
      this.navRepeatTimer = 0;
      return;
    }

    if (dir !== this.navDir) {
      this.navDir = dir;
      this.navRepeatTimer = REPEAT_INITIAL_DELAY;
      this.moveFocus(dir, focusables);
      return;
    }

    this.navRepeatTimer -= dt;
    if (this.navRepeatTimer <= 0) {
      this.navRepeatTimer += REPEAT_RATE;
      this.moveFocus(dir, focusables);
    }
  }

  private collectFocusables(): HTMLElement[] {
    try {
      const nodes = this.uiRoot.querySelectorAll<HTMLElement>(
        'button:not(:disabled), [data-gp-focusable="true"]',
      );
      const visible: HTMLElement[] = [];

      for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i];
        if (this.isElementVisibleAndEnabled(el)) {
          visible.push(el);
        }
      }
      return visible;
    } catch {
      return [];
    }
  }

  private isElementVisibleAndEnabled(el: HTMLElement | null): boolean {
    if (!el) return false;
    if (el instanceof HTMLButtonElement && el.disabled) return false;
    if (el.getAttribute('aria-disabled') === 'true') return false;
    if (el.closest('.hidden') !== null) return false;

    try {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;

      if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        const style = window.getComputedStyle(el);
        if (style.visibility === 'hidden' || style.display === 'none') return false;
      }
    } catch {
      return false;
    }

    return true;
  }

  private autoPickFocus(focusables: HTMLElement[]): void {
    if (focusables.length === 0) {
      this.clearFocusElement();
      return;
    }

    const primary = focusables.find((el) => el.getAttribute('data-gp-primary') === 'true');
    if (primary) {
      this.setFocusedElement(primary, false);
      return;
    }

    const levelUpCard = focusables.find((el) => el.classList.contains('levelup-card'));
    if (levelUpCard) {
      this.setFocusedElement(levelUpCard, false);
      return;
    }

    this.setFocusedElement(focusables[0], false);
  }

  private setFocusedElement(el: HTMLElement, scroll: boolean): void {
    if (this.focusedEl === el) {
      if (!el.classList.contains(FOCUS_CLASS)) {
        el.classList.add(FOCUS_CLASS);
      }
      return;
    }

    this.clearFocusElement();
    this.focusedEl = el;
    el.classList.add(FOCUS_CLASS);

    if (scroll) {
      try {
        el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      } catch {
        // Ignore scrollIntoView errors in older browsers or test shims.
      }
    }
  }

  private clearFocusElement(): void {
    if (this.focusedEl) {
      try {
        this.focusedEl.classList.remove(FOCUS_CLASS);
      } catch {
        // Ignore detached DOM errors.
      }
      this.focusedEl = null;
    }
    try {
      const stale = this.uiRoot.querySelectorAll(`.${FOCUS_CLASS}`);
      for (let i = 0; i < stale.length; i++) {
        stale[i].classList.remove(FOCUS_CLASS);
      }
    } catch {
      // Ignore query errors.
    }
  }

  private moveFocus(dir: Exclude<NavDirection, null>, focusables: HTMLElement[]): void {
    if (focusables.length === 0) return;

    if (!this.focusedEl || !focusables.includes(this.focusedEl)) {
      this.autoPickFocus(focusables);
      return;
    }

    const curRect = this.focusedEl.getBoundingClientRect();
    const cx = curRect.left + curRect.width / 2;
    const cy = curRect.top + curRect.height / 2;

    let bestEl: HTMLElement | null = null;
    let bestScore = Infinity;

    for (let i = 0; i < focusables.length; i++) {
      const cand = focusables[i];
      if (cand === this.focusedEl) continue;

      const rect = cand.getBoundingClientRect();
      const tx = rect.left + rect.width / 2;
      const ty = rect.top + rect.height / 2;
      const dx = tx - cx;
      const dy = ty - cy;

      let fwd = 0;
      let perp = 0;

      if (dir === 'right') {
        fwd = dx;
        perp = Math.abs(dy);
      } else if (dir === 'left') {
        fwd = -dx;
        perp = Math.abs(dy);
      } else if (dir === 'down') {
        fwd = dy;
        perp = Math.abs(dx);
      } else {
        fwd = -dy;
        perp = Math.abs(dx);
      }

      if (fwd <= 2) continue;

      const score = fwd + 1.8 * perp;
      if (score < bestScore) {
        bestScore = score;
        bestEl = cand;
      }
    }

    if (bestEl) {
      this.setFocusedElement(bestEl, true);
    }
  }

  private handleUiConfirm(phase: GamePhase, focusables: HTMLElement[]): void {
    if (phase === 'chest') {
      const spinningSkip = this.findFirstVisible('.chest-reel--spinning, [data-gp-chest-skip="true"]');
      if (spinningSkip) {
        spinningSkip.click();
        this.callbacks.onUiAction?.();
        return;
      }

      const chestBtn = this.findFirstVisible('.chest-btn');
      if (chestBtn) {
        chestBtn.click();
        this.callbacks.onUiAction?.();
        return;
      }

      if (this.focusedEl && focusables.includes(this.focusedEl)) {
        this.focusedEl.click();
        this.callbacks.onUiAction?.();
        return;
      }

      try {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: ' ',
            code: 'Space',
            bubbles: true,
            cancelable: true,
          }),
        );
      } catch {
        // Ignore synthetic event errors.
      }
      this.callbacks.onUiAction?.();
      return;
    }

    if (!this.focusedEl || !focusables.includes(this.focusedEl)) {
      this.autoPickFocus(focusables);
    }

    if (this.focusedEl && focusables.includes(this.focusedEl)) {
      this.focusedEl.click();
      this.callbacks.onUiAction?.();
    }
  }

  private handleUiBack(phase: GamePhase): void {
    const backBtn = this.findFirstVisible('[data-gp-back="true"]');
    if (backBtn) {
      backBtn.click();
      this.callbacks.onUiAction?.();
      return;
    }

    if (phase === 'paused') {
      this.callbacks.onPauseToggle();
    }
  }

  private handleUiReroll(): void {
    const rerollBtn = this.findFirstVisible('[data-gp-reroll="true"]');
    if (rerollBtn) {
      rerollBtn.click();
      this.callbacks.onUiAction?.();
    }
  }

  private handleUiStart(phase: GamePhase): void {
    if (phase === 'paused') {
      this.callbacks.onPauseToggle();
      return;
    }

    if (phase === 'menu') {
      const startBtn = this.findFirstVisible('[data-gp-start="true"]');
      if (startBtn) {
        startBtn.click();
        this.callbacks.onUiAction?.();
      }
    }
  }

  private findFirstVisible(selector: string): HTMLElement | null {
    try {
      const nodes = this.uiRoot.querySelectorAll<HTMLElement>(selector);
      for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i];
        if (this.isElementVisibleAndEnabled(el)) {
          return el;
        }
      }
    } catch {
      // Ignore invalid selectors or detached nodes.
    }
    return null;
  }
}
