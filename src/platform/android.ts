interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

interface WebkitDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface WebkitElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

export class AndroidPlatform {
  private deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
  private wakeLock: WakeLockSentinel | null = null;
  private wakeLockWanted = false;
  private disposed = false;

  private readonly installListeners = new Set<(available: boolean) => void>();
  private readonly fullscreenListeners = new Set<(active: boolean) => void>();

  private readonly onBeforeInstallPromptBound = (event: Event): void => {
    event.preventDefault();
    this.deferredInstallPrompt = event as BeforeInstallPromptEvent;
    this.emitInstallAvailability(true);
  };

  private readonly onAppInstalledBound = (): void => {
    this.deferredInstallPrompt = null;
    this.emitInstallAvailability(false);
  };

  private readonly onFullscreenChangeBound = (): void => {
    this.emitFullscreenChange(this.isFullscreen());
  };

  private readonly onVisibilityChangeBound = (): void => {
    if (
      typeof document !== 'undefined' &&
      document.visibilityState === 'visible' &&
      this.wakeLockWanted &&
      !this.wakeLock
    ) {
      void this.requestWakeLockSentinel();
    }
  };

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('beforeinstallprompt', this.onBeforeInstallPromptBound);
      window.addEventListener('appinstalled', this.onAppInstalledBound);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('fullscreenchange', this.onFullscreenChangeBound);
      document.addEventListener('webkitfullscreenchange', this.onFullscreenChangeBound);
      document.addEventListener('visibilitychange', this.onVisibilityChangeBound);
    }
  }

  public isAndroid(): boolean {
    if (typeof navigator === 'undefined') return false;
    return /Android/i.test(navigator.userAgent);
  }

  public isTouchDevice(): boolean {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
    return (
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0 ||
      Boolean(window.matchMedia?.('(pointer: coarse)').matches)
    );
  }

  public isFullscreenSupported(): boolean {
    if (typeof document === 'undefined') return false;
    const doc = document as WebkitDocument;
    const el = document.documentElement as WebkitElement;
    return Boolean(
      doc.fullscreenEnabled ||
        doc.webkitFullscreenEnabled ||
        typeof el.requestFullscreen === 'function' ||
        typeof el.webkitRequestFullscreen === 'function'
    );
  }

  public isFullscreen(): boolean {
    if (typeof document === 'undefined') return false;
    const doc = document as WebkitDocument;
    return Boolean(doc.fullscreenElement ?? doc.webkitFullscreenElement);
  }

  public async toggleFullscreen(): Promise<boolean> {
    if (typeof document === 'undefined') return false;
    const doc = document as WebkitDocument;
    const el = document.documentElement as WebkitElement;

    try {
      if (this.isFullscreen()) {
        if (typeof doc.exitFullscreen === 'function') {
          await doc.exitFullscreen();
        } else if (typeof doc.webkitExitFullscreen === 'function') {
          await doc.webkitExitFullscreen();
        }
      } else {
        if (typeof el.requestFullscreen === 'function') {
          await el.requestFullscreen();
        } else if (typeof el.webkitRequestFullscreen === 'function') {
          await el.webkitRequestFullscreen();
        }
      }
    } catch {
      // Swallow fullscreen rejections (e.g. missing user gesture or unsupported mode).
    }

    return this.isFullscreen();
  }

  public async acquireWakeLock(): Promise<void> {
    this.wakeLockWanted = true;
    if (this.disposed || this.wakeLock) return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    await this.requestWakeLockSentinel();
  }

  public async releaseWakeLock(): Promise<void> {
    this.wakeLockWanted = false;
    const sentinel = this.wakeLock;
    this.wakeLock = null;
    if (!sentinel) return;
    try {
      await sentinel.release();
    } catch {
      // Ignore release failures when already released by the browser.
    }
  }

  public canInstall(): boolean {
    return this.deferredInstallPrompt !== null;
  }

  public async promptInstall(): Promise<boolean> {
    const promptEvent = this.deferredInstallPrompt;
    if (!promptEvent) return false;
    this.deferredInstallPrompt = null;
    this.emitInstallAvailability(false);
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      return choice.outcome === 'accepted';
    } catch {
      return false;
    }
  }

  public onInstallAvailabilityChange(cb: (available: boolean) => void): () => void {
    this.installListeners.add(cb);
    return () => {
      this.installListeners.delete(cb);
    };
  }

  public onFullscreenChange(cb: (active: boolean) => void): () => void {
    this.fullscreenListeners.add(cb);
    return () => {
      this.fullscreenListeners.delete(cb);
    };
  }

  public registerServiceWorker(): void {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
    if (!('serviceWorker' in navigator)) return;

    const { protocol, hostname } = window.location;
    const isSecure = protocol === 'https:' || hostname === 'localhost' || hostname === '127.0.0.1';
    if (!isSecure) return;

    try {
      void navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
        // Swallow registration errors silently.
      });
    } catch {
      // Swallow synchronous registration errors silently.
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    void this.releaseWakeLock();

    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeinstallprompt', this.onBeforeInstallPromptBound);
      window.removeEventListener('appinstalled', this.onAppInstalledBound);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('fullscreenchange', this.onFullscreenChangeBound);
      document.removeEventListener('webkitfullscreenchange', this.onFullscreenChangeBound);
      document.removeEventListener('visibilitychange', this.onVisibilityChangeBound);
    }

    this.installListeners.clear();
    this.fullscreenListeners.clear();
    this.deferredInstallPrompt = null;
  }

  private async requestWakeLockSentinel(): Promise<void> {
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    try {
      const sentinel = await navigator.wakeLock.request('screen');
      if (this.disposed || !this.wakeLockWanted) {
        try {
          await sentinel.release();
        } catch {
          // Ignore.
        }
        return;
      }
      this.wakeLock = sentinel;
      sentinel.addEventListener('release', () => {
        if (this.wakeLock === sentinel) {
          this.wakeLock = null;
        }
      });
    } catch {
      // Swallow wake lock errors (low battery, denied policy, hidden tab).
    }
  }

  private emitInstallAvailability(available: boolean): void {
    for (const cb of this.installListeners) {
      cb(available);
    }
  }

  private emitFullscreenChange(active: boolean): void {
    for (const cb of this.fullscreenListeners) {
      cb(active);
    }
  }
}
