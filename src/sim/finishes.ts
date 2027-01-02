// The finishes (Erick, 31/12/2026: the skin's drawing stays, the Orb's material changes): gold, chrome and neon. Won for one
// Orb at a time, out of the skins' chest (src/client/chest/rules.ts) and only there: for three days the waves gave them too,
// to every Orb (02/01/2027, Erick: "Agora não ia vir somente pelo baú?"). A look only (src/client/render/finish.ts draws
// them, src/client/skins.ts says how each skin takes them).

export type Finish = 'gold' | 'chrome' | 'neon';
/** Every finish, the commonest first. */
export const FINISHES: Finish[] = ['gold', 'chrome', 'neon'];

export const isFinish = (v: unknown): v is Finish => FINISHES.includes(v as Finish);
