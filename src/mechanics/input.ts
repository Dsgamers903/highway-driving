import type { InputState } from '../core/types';
import { clamp } from './types';

export interface DriverInput {
  throttle: number;
  brake: number;
  /** Positive steers left. */
  steer: number;
  handbrake: boolean;
  boost: boolean;
}

export const idleInput = (): DriverInput => ({
  throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false,
});

export function toInputState(input: DriverInput): InputState {
  return {
    throttle: input.throttle > 0.05,
    brake: input.brake > 0.05,
    steerLeft: input.steer > 0.05,
    steerRight: input.steer < -0.05,
    handbrake: input.handbrake,
  };
}

const drivingKeys = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space', 'ShiftLeft', 'ShiftRight', 'KeyV', 'KeyR',
]);

export function applyDeadzone(value: number, deadzone = 0.15): number {
  return Math.sign(value) * clamp((Math.abs(value) - deadzone) / (1 - deadzone), 0, 1);
}

/** Browser input capture is attached only when explicitly started. */
export class MechanicsInput {
  private keys = new Set<string>();
  private toggle = false;
  private reset = false;
  private previousPadToggle = false;
  private attached = false;

  private onKeyDown = (event: KeyboardEvent): void => {
    if (!drivingKeys.has(event.code)) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    event.preventDefault();
    if (!this.keys.has(event.code)) {
      if (event.code === 'KeyV') this.toggle = true;
      if (event.code === 'KeyR') this.reset = true;
    }
    this.keys.add(event.code);
  };

  private onKeyUp = (event: KeyboardEvent): void => { this.keys.delete(event.code); };
  private onBlur = (): void => { this.keys.clear(); this.previousPadToggle = false; };

  attach(): void {
    if (this.attached || typeof window === 'undefined') return;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.attached = true;
  }

  dispose(): void {
    if (this.attached) {
      window.removeEventListener('keydown', this.onKeyDown);
      window.removeEventListener('keyup', this.onKeyUp);
      window.removeEventListener('blur', this.onBlur);
    }
    this.attached = false;
    this.keys.clear();
    this.toggle = false;
    this.reset = false;
  }

  read(): DriverInput {
    const has = (...codes: string[]): boolean => codes.some(code => this.keys.has(code));
    const result: DriverInput = {
      throttle: Number(has('KeyW', 'ArrowUp')),
      brake: Number(has('KeyS', 'ArrowDown')),
      steer: Number(has('KeyA', 'ArrowLeft')) - Number(has('KeyD', 'ArrowRight')),
      handbrake: has('Space'),
      boost: has('ShiftLeft', 'ShiftRight'),
    };
    const pad = typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
      ? Array.from(navigator.getGamepads()).find(gamepad => gamepad?.connected) : undefined;
    if (pad) {
      const button = (index: number): number => pad.buttons[index]?.value ?? 0;
      result.throttle = Math.max(result.throttle, button(7));
      result.brake = Math.max(result.brake, button(6));
      const steer = -applyDeadzone(pad.axes[0] ?? 0);
      if (Math.abs(steer) > Math.abs(result.steer)) result.steer = steer;
      result.handbrake ||= button(0) > 0.5;
      result.boost ||= button(5) > 0.5;
      const toggle = button(3) > 0.5;
      if (toggle && !this.previousPadToggle) this.toggle = true;
      this.previousPadToggle = toggle;
    } else {
      this.previousPadToggle = false;
    }
    return result;
  }

  consumeActions(): { toggleVehicle: boolean; reset: boolean } {
    const actions = { toggleVehicle: this.toggle, reset: this.reset };
    this.toggle = false;
    this.reset = false;
    return actions;
  }
}
