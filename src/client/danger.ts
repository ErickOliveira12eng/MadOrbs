// Low life (Erick, 02/12/2026: players had to keep looking at the bar under the screen to know they were dying): from
// DANGER_BELOW of the life bar the screen's red edges stay on and beat, a heartbeat plays and every other sound is muffled
// (audio.setDanger), and our own Orb's bar turns red. 0 at DANGER_BELOW, 1 at DANGER_FULL.
export const DANGER_BELOW = 0.35;
export const DANGER_FULL = 0.08;

/** How close to death a life (the share of the bar) is: 0 (fine) to 1 (about to die). */
export function dangerOf(life: number): number {
  return Math.max(0, Math.min(1, (DANGER_BELOW - life) / (DANGER_BELOW - DANGER_FULL)));
}
