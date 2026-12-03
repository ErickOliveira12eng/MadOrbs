// Low life (Erick, 02/12/2026: players had to keep looking at the bar under the screen to know they were dying): from
// DANGER_BELOW of the whole bar (the life and the Workshop's energy shield together: with the shield coming back the
// danger goes away) the screen's red edges get stronger, a heartbeat plays and every other sound is muffled
// (audio.setDanger), and our own Orb's bar turns red. 0 at DANGER_BELOW, 1 at DANGER_FULL.
export const DANGER_BELOW = 0.35;
export const DANGER_FULL = 0.08;

/** How close to death a life (the share of the bar) is: 0 (fine) to 1 (about to die). */
export function dangerOf(life: number): number {
  return Math.max(0, Math.min(1, (DANGER_BELOW - life) / (DANGER_BELOW - DANGER_FULL)));
}

/**
 * How much of the whole bar is left, 0..1: the life (a share of `lifeMax`) and the shield (`barrier`, in the same points as
 * `lifeMax`: 1 is 100) over what they hold at most. The bar over our Orb is this long (Erick, 02/12/2026: the effects began
 * with little life and went on as the shield filled back; they follow the two together).
 */
export function barShare(p: { life: number; lifeMax: number; barrier: number; barrierMax: number }): number {
  const total = p.lifeMax + Math.max(0, p.barrierMax);
  if (total <= 0) return 0;
  const shield = p.barrierMax > 0 ? Math.max(0, Math.min(p.barrierMax, p.barrier)) : 0;
  return Math.max(0, Math.min(1, (Math.max(0, Math.min(1, p.life)) * p.lifeMax + shield) / total));
}
