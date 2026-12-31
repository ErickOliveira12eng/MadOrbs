// The finishes (Erick, 31/12/2026: the skin's drawing stays, the Orb's material changes): gold, chrome and neon, each
// worn over any skin once the waves' record gives it. A look only, seen by the one who wears it (src/client/render/finish.ts
// draws them, src/client/skins.ts says how each skin takes them).

export type Finish = 'gold' | 'chrome' | 'neon';
/** Every finish, the first won first. */
export const FINISHES: Finish[] = ['gold', 'chrome', 'neon'];
/** The record (highest wave) that gives each finish. */
export const FINISH_WAVES: Record<Finish, number> = { gold: 100, chrome: 150, neon: 200 };

export const isFinish = (v: unknown): v is Finish => FINISHES.includes(v as Finish);
