import type { InputState } from './types';

export interface InputCallbacks {
  onSelectVehicle?: (id: 'car' | 'bike') => void;
  onReset?: () => void;
}

export class InputManager {
  private readonly pressed = new Set<string>();
  private readonly callbacks: InputCallbacks;

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    const code = event.code;

    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      event.preventDefault();
    }

    const wasDown = this.pressed.has(code);
    this.pressed.add(code);

    if (!wasDown) {
      if (code === 'Digit1') this.callbacks.onSelectVehicle?.('car');
      if (code === 'Digit2') this.callbacks.onSelectVehicle?.('bike');
      if (code === 'KeyR') this.callbacks.onReset?.();
    }
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    this.pressed.delete(event.code);
  };

  private readonly handleBlur = (): void => {
    this.pressed.clear();
  };

  constructor(callbacks: InputCallbacks = {}) {
    this.callbacks = callbacks;
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  public getState(): InputState {
    return {
      throttle: this.pressed.has('KeyW') || this.pressed.has('ArrowUp'),
      brake: this.pressed.has('KeyS') || this.pressed.has('ArrowDown'),
      steerLeft: this.pressed.has('KeyA') || this.pressed.has('ArrowLeft'),
      steerRight: this.pressed.has('KeyD') || this.pressed.has('ArrowRight'),
      handbrake: this.pressed.has('Space'),
    };
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
  }
}
