export type HapticKind =
  | 'hit'
  | 'hurt'
  | 'levelup'
  | 'chest'
  | 'evolution'
  | 'emp'
  | 'boss';

interface HapticProfile {
  cooldownMs: number;
  durationMs: number;
  weakMagnitude: number;
  strongMagnitude: number;
  vibratePattern: number | number[];
}

const HAPTIC_PROFILES: Record<HapticKind, HapticProfile> = {
  hit: {
    cooldownMs: 85,
    durationMs: 35,
    weakMagnitude: 0.18,
    strongMagnitude: 0.06,
    vibratePattern: 12,
  },
  hurt: {
    cooldownMs: 180,
    durationMs: 160,
    weakMagnitude: 0.55,
    strongMagnitude: 0.85,
    vibratePattern: [45, 30, 65],
  },
  levelup: {
    cooldownMs: 350,
    durationMs: 220,
    weakMagnitude: 0.65,
    strongMagnitude: 0.35,
    vibratePattern: [30, 40, 60],
  },
  chest: {
    cooldownMs: 350,
    durationMs: 280,
    weakMagnitude: 0.8,
    strongMagnitude: 0.5,
    vibratePattern: [40, 35, 80],
  },
  evolution: {
    cooldownMs: 500,
    durationMs: 420,
    weakMagnitude: 0.95,
    strongMagnitude: 0.9,
    vibratePattern: [60, 40, 90, 40, 140],
  },
  emp: {
    cooldownMs: 350,
    durationMs: 320,
    weakMagnitude: 0.9,
    strongMagnitude: 1.0,
    vibratePattern: [80, 30, 120],
  },
  boss: {
    cooldownMs: 600,
    durationMs: 360,
    weakMagnitude: 0.5,
    strongMagnitude: 0.95,
    vibratePattern: [90, 50, 110],
  },
};

type VibrationActuatorLike = {
  playEffect?: (
    type: string,
    params: {
      startDelay: number;
      duration: number;
      weakMagnitude: number;
      strongMagnitude: number;
    },
  ) => Promise<unknown> | unknown;
};

type GamepadWithVibration = Gamepad & {
  vibrationActuator?: VibrationActuatorLike;
};

export class Haptics {
  private enabled = true;
  private readonly lastPulseAt = new Map<HapticKind, number>();

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public pulse(kind: HapticKind): void {
    if (!this.enabled) return;

    const profile = HAPTIC_PROFILES[kind];
    if (!profile) return;

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const prev = this.lastPulseAt.get(kind) ?? -Infinity;
    if (now - prev < profile.cooldownMs) return;
    this.lastPulseAt.set(kind, now);

    const gamepadRumbled = this.rumbleGamepads(profile);

    if (!gamepadRumbled || this.isTouchDevice()) {
      this.vibrateDevice(profile.vibratePattern);
    }
  }

  private rumbleGamepads(profile: HapticProfile): boolean {
    let triggered = false;
    try {
      const pads = typeof navigator !== 'undefined' ? navigator.getGamepads?.() : null;
      if (!pads) return false;

      for (let i = 0; i < pads.length; i++) {
        const pad = pads[i] as GamepadWithVibration | null;
        if (!pad || !pad.connected) continue;

        const actuator = pad.vibrationActuator;
        if (!actuator || typeof actuator.playEffect !== 'function') continue;

        try {
          const result = actuator.playEffect('dual-rumble', {
            startDelay: 0,
            duration: profile.durationMs,
            weakMagnitude: profile.weakMagnitude,
            strongMagnitude: profile.strongMagnitude,
          });
          if (result && typeof (result as Promise<unknown>).catch === 'function') {
            (result as Promise<unknown>).catch(() => {
              // Ignore browser rejection when actuator is unavailable or backgrounded.
            });
          }
          triggered = true;
        } catch {
          // Ignore per-device rumble errors.
        }
      }
    } catch {
      // Ignore getGamepads errors in restricted environments.
    }
    return triggered;
  }

  private vibrateDevice(pattern: number | number[]): void {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // Ignore Vibration API errors or blocked autoplay gestures.
    }
  }

  private isTouchDevice(): boolean {
    try {
      if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches) {
        return true;
      }
      if (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) {
        return true;
      }
    } catch {
      // Ignore feature-detection errors.
    }
    return false;
  }
}
