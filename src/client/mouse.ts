// The mouse's sensitivity (Erick, 26/11/2026, the desktop program's Settings, src/menu/settingsModal.ts): how far the
// game's cursor goes for each move of the mouse while the game holds it (pointer lock, src/client/input.ts). Kept with
// the rest ("madorbs." keys: the desktop program's save file has it). Free, the system's own cursor goes as it goes.

const KEY = 'madorbs.mouse';
export const SENSITIVITY = { min: 0.25, max: 3, step: 0.05, default: 1 } as const;

const clamp = (v: number) => Math.min(SENSITIVITY.max, Math.max(SENSITIVITY.min, Math.round(v / SENSITIVITY.step) * SENSITIVITY.step));

function load(): number {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { sensitivity?: number } | null;
    return typeof raw?.sensitivity === 'number' && Number.isFinite(raw.sensitivity) ? clamp(raw.sensitivity) : SENSITIVITY.default;
  } catch {
    return SENSITIVITY.default;
  }
}

let current = typeof localStorage === 'undefined' ? SENSITIVITY.default : load();

/** Times each move of the mouse, while the game holds it. */
export function mouseSensitivity(): number {
  return current;
}

export function setMouseSensitivity(v: number): void {
  current = clamp(v);
  try {
    localStorage.setItem(KEY, JSON.stringify({ sensitivity: current }));
  } catch {
    /* storage unavailable: this visit keeps it */
  }
}
