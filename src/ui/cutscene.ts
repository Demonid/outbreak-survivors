import type {
  StoryEmotion,
  StoryLine,
  StoryScene,
  StorySpeakerId,
} from '../game/types';
import type { InputHintMode } from './hud';

export interface PortraitProvider {
  getBustUrl(
    speaker: StorySpeakerId,
    emotion: StoryEmotion,
    mouthOpen: boolean
  ): string;
}

export interface CutsceneCallbacks {
  onVoiceBlip?: (speaker: StorySpeakerId) => void;
  onSlam?: () => void;
  onUiClick?: () => void;
}

const DEFAULT_ACCENTS: Record<StorySpeakerId, string> = {
  elena: '#dc2626',
  marcus: '#84cc16',
  lin: '#38bdf8',
  rico: '#f59e0b',
  viktor: '#3b82f6',
  kira: '#a855f7',
  command: '#4ade80',
  patient_zero: '#ef4444',
};

const CHAR_INTERVAL_MS = 26; // ~38 chars/sec
const MOUTH_TOGGLE_MS = 95;

export class CutsceneView {
  public readonly element: HTMLDivElement;
  private readonly portraits: PortraitProvider | null;
  private readonly callbacks: CutsceneCallbacks;

  private active = false;
  private scene: StoryScene | null = null;
  private lineIndex = 0;
  private onComplete: (() => void) | null = null;
  private inputMode: InputHintMode = 'keyboard';

  private fullText = '';
  private charPos = 0;
  private typing = false;
  private mouthOpen = false;
  private leftSpeaker: { id: StorySpeakerId; emotion: StoryEmotion } | null = null;
  private rightSpeaker: { id: StorySpeakerId; emotion: StoryEmotion } | null = null;

  private typeTimer: number | null = null;
  private mouthTimer: number | null = null;
  private shoutTimer: number | null = null;
  private flashTimer: number | null = null;
  private shakeTimer: number | null = null;

  private chapterBadgeEl!: HTMLSpanElement;
  private progressEl!: HTMLSpanElement;
  private leftSlotEl!: HTMLDivElement;
  private leftImgEl!: HTMLImageElement;
  private rightSlotEl!: HTMLDivElement;
  private rightImgEl!: HTMLImageElement;
  private shoutEl: HTMLDivElement | null = null;
  private flashEl: HTMLDivElement | null = null;
  private nameplateEl!: HTMLDivElement;
  private speakerNameEl!: HTMLSpanElement;
  private speakerRoleEl!: HTMLSpanElement;
  private textEl!: HTMLParagraphElement;
  private promptEl!: HTMLSpanElement;
  private arrowEl!: HTMLSpanElement;

  constructor(
    portraits: PortraitProvider | undefined,
    callbacks: CutsceneCallbacks
  ) {
    this.portraits = portraits ?? null;
    this.callbacks = callbacks;

    this.element = document.createElement('div');
    this.element.className = 'cutscene-overlay hidden';
    this.buildDom();
  }

  private buildDom(): void {
    // Top bar
    const topBar = document.createElement('div');
    topBar.className = 'cutscene-topbar';

    const chapterGroup = document.createElement('div');
    chapterGroup.className = 'cutscene-chapter-group';

    this.chapterBadgeEl = document.createElement('span');
    this.chapterBadgeEl.className = 'cutscene-chapter-badge';

    this.progressEl = document.createElement('span');
    this.progressEl.className = 'cutscene-progress';

    chapterGroup.append(this.chapterBadgeEl, this.progressEl);

    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.className = 'btn btn-secondary btn-sm cutscene-skip-btn';
    skipBtn.setAttribute('data-gp-back', 'true');
    skipBtn.textContent = 'SALTAR >>';
    skipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onUiClick?.();
      this.skip();
    });

    topBar.append(chapterGroup, skipBtn);

    // Bust stage
    const stage = document.createElement('div');
    stage.className = 'cutscene-stage';

    this.leftSlotEl = document.createElement('div');
    this.leftSlotEl.className = 'cutscene-bust-slot cutscene-bust-slot--left cutscene-bust-slot--empty';
    this.leftImgEl = document.createElement('img');
    this.leftImgEl.className = 'cutscene-bust-img';
    this.leftImgEl.draggable = false;
    this.leftSlotEl.appendChild(this.leftImgEl);

    this.rightSlotEl = document.createElement('div');
    this.rightSlotEl.className = 'cutscene-bust-slot cutscene-bust-slot--right cutscene-bust-slot--empty';
    this.rightImgEl = document.createElement('img');
    this.rightImgEl.className = 'cutscene-bust-img';
    this.rightImgEl.draggable = false;
    this.rightSlotEl.appendChild(this.rightImgEl);

    stage.append(this.leftSlotEl, this.rightSlotEl);

    // Dialogue box
    const dialogueWrap = document.createElement('div');
    dialogueWrap.className = 'cutscene-dialogue-wrap';

    const box = document.createElement('div');
    box.className = 'cutscene-dialogue-box';

    this.nameplateEl = document.createElement('div');
    this.nameplateEl.className = 'cutscene-nameplate';
    this.speakerNameEl = document.createElement('span');
    this.speakerNameEl.className = 'cutscene-speaker-name';
    this.speakerRoleEl = document.createElement('span');
    this.speakerRoleEl.className = 'cutscene-speaker-role';
    this.nameplateEl.append(this.speakerNameEl, this.speakerRoleEl);

    this.textEl = document.createElement('p');
    this.textEl.className = 'cutscene-text';

    const footer = document.createElement('div');
    footer.className = 'cutscene-box-footer';
    this.promptEl = document.createElement('span');
    this.arrowEl = document.createElement('span');
    this.arrowEl.className = 'cutscene-next-arrow hidden';
    this.arrowEl.textContent = '▼';
    footer.append(this.promptEl, this.arrowEl);

    box.append(this.nameplateEl, this.textEl, footer);
    dialogueWrap.appendChild(box);

    this.element.append(topBar, stage, dialogueWrap);

    this.element.addEventListener('click', () => {
      if (this.active) {
        this.advance();
      }
    });

    this.refreshPrompt();
  }

  public isActive(): boolean {
    return this.active;
  }

  public setInputMode(mode: InputHintMode): void {
    this.inputMode = mode;
    this.refreshPrompt();
  }

  private refreshPrompt(): void {
    if (this.inputMode === 'gamepad') {
      this.promptEl.textContent = '🎮 [A] SEGUIR • [B] SALTAR';
    } else if (this.inputMode === 'touch') {
      this.promptEl.textContent = 'TOCA PARA SEGUIR';
    } else {
      this.promptEl.textContent = 'CLIC / ESPACIO • ESC SALTAR';
    }
  }

  public show(scene: StoryScene, onComplete: () => void): void {
    this.clearTimers();
    this.removeTempFx();

    this.active = true;
    this.scene = scene;
    this.lineIndex = 0;
    this.onComplete = onComplete;
    this.leftSpeaker = null;
    this.rightSpeaker = null;

    this.chapterBadgeEl.textContent = `${scene.chapterTag} — ${scene.title}`;
    this.element.classList.remove('hidden');
    this.showLine(0);
  }

  public hide(): void {
    this.clearTimers();
    this.removeTempFx();
    this.active = false;
    this.scene = null;
    this.typing = false;
    this.mouthOpen = false;
    this.onComplete = null;
    this.element.classList.add('hidden');
  }

  public advance(): void {
    if (!this.active || !this.scene) return;

    if (this.typing) {
      this.finishTypingCurrentLine();
      return;
    }

    const nextIdx = this.lineIndex + 1;
    if (nextIdx >= this.scene.lines.length) {
      this.complete();
    } else {
      this.callbacks.onUiClick?.();
      this.showLine(nextIdx);
    }
  }

  public skip(): void {
    if (!this.active) return;
    this.complete();
  }

  private complete(): void {
    const done = this.onComplete;
    this.hide();
    done?.();
  }

  private showLine(index: number): void {
    if (!this.scene) return;
    const line = this.scene.lines[index];
    if (!line) {
      this.complete();
      return;
    }

    this.clearLineTimers();
    this.removeTempFx();

    this.lineIndex = index;
    this.progressEl.textContent = `${index + 1} / ${this.scene.lines.length}`;

    // Nameplate & accent color
    const accent = line.accentColor ?? DEFAULT_ACCENTS[line.speaker] ?? '#84cc16';
    this.nameplateEl.style.borderColor = accent;
    this.speakerNameEl.textContent = line.speakerName;
    this.speakerNameEl.style.color = accent;
    this.speakerRoleEl.textContent = line.roleTag ? `• ${line.roleTag}` : '';

    // Update speaker bust sides
    if (line.side === 'left') {
      this.leftSpeaker = { id: line.speaker, emotion: line.emotion };
    } else {
      this.rightSpeaker = { id: line.speaker, emotion: line.emotion };
    }

    // Dramatic shout / flash / shake
    if (line.shout || line.flash || line.shake) {
      this.callbacks.onSlam?.();
    }
    if (line.flash) {
      this.triggerFlash();
    }
    if (line.shake) {
      this.triggerShake();
    }
    if (line.shout) {
      this.triggerShout(line.shout);
    }

    // Start typewriter
    this.fullText = line.text;
    this.charPos = 0;
    this.typing = true;
    this.mouthOpen = true;
    this.textEl.textContent = '';
    this.arrowEl.classList.add('hidden');
    this.syncBusts(line);

    let blipCounter = 0;
    this.typeTimer = window.setInterval(() => {
      if (!this.active) {
        this.clearLineTimers();
        return;
      }
      this.charPos++;
      this.textEl.textContent = this.fullText.slice(0, this.charPos);

      const ch = this.fullText[this.charPos - 1] ?? '';
      if (ch && ch !== ' ' && ch !== '\n') {
        blipCounter++;
        if (blipCounter % 2 === 1) {
          this.callbacks.onVoiceBlip?.(line.speaker);
        }
      }

      if (this.charPos >= this.fullText.length) {
        this.finishTypingCurrentLine();
      }
    }, CHAR_INTERVAL_MS);

    this.mouthTimer = window.setInterval(() => {
      if (!this.active || !this.typing) return;
      this.mouthOpen = !this.mouthOpen;
      this.syncBusts(line);
    }, MOUTH_TOGGLE_MS);
  }

  private finishTypingCurrentLine(): void {
    this.clearLineTimers();
    this.typing = false;
    this.mouthOpen = false;
    this.textEl.textContent = this.fullText;
    this.arrowEl.classList.remove('hidden');

    const curLine = this.scene?.lines[this.lineIndex];
    if (curLine) {
      this.syncBusts(curLine);
    }
  }

  private syncBusts(activeLine: StoryLine): void {
    const applySlot = (
      slotEl: HTMLDivElement,
      imgEl: HTMLImageElement,
      side: 'left' | 'right',
      info: { id: StorySpeakerId; emotion: StoryEmotion } | null
    ): void => {
      if (!info) {
        slotEl.className = `cutscene-bust-slot cutscene-bust-slot--${side} cutscene-bust-slot--empty`;
        return;
      }
      const isActive = activeLine.side === side;
      const isTalking = isActive && this.typing;
      const classes = [
        'cutscene-bust-slot',
        `cutscene-bust-slot--${side}`,
        isActive ? 'cutscene-bust-slot--active' : 'cutscene-bust-slot--dim',
      ];
      if (isTalking) classes.push('cutscene-bust-slot--talking');
      slotEl.className = classes.join(' ');

      if (this.portraits) {
        const url = this.portraits.getBustUrl(
          info.id,
          info.emotion,
          isTalking ? this.mouthOpen : false
        );
        if (imgEl.getAttribute('src') !== url) {
          imgEl.src = url;
        }
        imgEl.alt = info.id;
      }
    };

    applySlot(this.leftSlotEl, this.leftImgEl, 'left', this.leftSpeaker);
    applySlot(this.rightSlotEl, this.rightImgEl, 'right', this.rightSpeaker);
  }

  private triggerFlash(): void {
    const flash = document.createElement('div');
    flash.className = 'cutscene-flash';
    this.element.appendChild(flash);
    this.flashEl = flash;
    this.flashTimer = window.setTimeout(() => {
      flash.remove();
      if (this.flashEl === flash) this.flashEl = null;
      this.flashTimer = null;
    }, 400);
  }

  private triggerShake(): void {
    this.element.classList.remove('cutscene-overlay--shake');
    void this.element.offsetWidth;
    this.element.classList.add('cutscene-overlay--shake');
    this.shakeTimer = window.setTimeout(() => {
      this.element.classList.remove('cutscene-overlay--shake');
      this.shakeTimer = null;
    }, 500);
  }

  private triggerShout(text: string): void {
    const shout = document.createElement('div');
    shout.className = 'cutscene-shout';
    shout.textContent = text;
    this.element.appendChild(shout);
    this.shoutEl = shout;
    this.shoutTimer = window.setTimeout(() => {
      shout.remove();
      if (this.shoutEl === shout) this.shoutEl = null;
      this.shoutTimer = null;
    }, 1280);
  }

  private clearLineTimers(): void {
    if (this.typeTimer !== null) {
      window.clearInterval(this.typeTimer);
      this.typeTimer = null;
    }
    if (this.mouthTimer !== null) {
      window.clearInterval(this.mouthTimer);
      this.mouthTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearLineTimers();
    if (this.shoutTimer !== null) {
      window.clearTimeout(this.shoutTimer);
      this.shoutTimer = null;
    }
    if (this.flashTimer !== null) {
      window.clearTimeout(this.flashTimer);
      this.flashTimer = null;
    }
    if (this.shakeTimer !== null) {
      window.clearTimeout(this.shakeTimer);
      this.shakeTimer = null;
    }
  }

  private removeTempFx(): void {
    this.shoutEl?.remove();
    this.shoutEl = null;
    this.flashEl?.remove();
    this.flashEl = null;
    this.element.classList.remove('cutscene-overlay--shake');
  }

  public dispose(): void {
    this.hide();
  }
}
