// The full game's Workshop upgrades (Erick, 06/12/2026): eight more, shown in the Workshop with a lock ("Full game" in the
// demo, "Soon" in the full build) and NOT working yet: no effect, never bought, never saved, out of the Power, of the
// account and of the simulators (they are kept apart from UPGRADES on purpose). Their prices and their values by level
// are settled here; to turn one on (when the full game ships): move it into UPGRADES (src/client/wavesProgress.ts: the
// UpgradeID, NO_LEVELS, UPGRADE_ICON, upgradeValue, the Power in wavesPower.ts, the account's levels), write its effect
// where the comment says, take it out of this list, and measure it in tools/waves-sim.ts like the others.
import type { IconName } from '../menu/icons';
import { num, t } from '../i18n';

export type FullUpgradeID = 'crit' | 'critDamage' | 'execute' | 'regen' | 'dodge' | 'rebirth' | 'overload' | 'startCard';

export interface FullUpgrade {
  id: FullUpgradeID;
  /** Its column in the Workshop (src/menu/shopNext.ts). */
  group: 'attack' | 'defense' | 'survival' | 'abilities' | 'cards';
  icon: IconName;
  /** The price of each level (its length is the top level). */
  costs: number[];
  /** What it gives at each level (index 0: none), as the Workshop shows it. */
  value: (level: number) => string;
}

const pct = (x: number): string => `${num(Math.round(x * 1000) / 10)}%`;

/**
 * Golpe Crítico: +4% chance of a critical hit a level (Player.critChance, beside the cards' and the Glass's: critOdds).
 * Dano Crítico: a critical hit does ×2 today (Player.hitSV, `cdamage *= 2`); +0.15 a level, ×2.75 at the top.
 * Execução: hits on an enemy below 25% of its life do +5% a level more (+25% at the top); bosses too (not the Reaper).
 * Regeneração: 3 s without damage, the life comes back 1% to 3% of the bar a second (not the energy shield: that one is the
 * barrier's own).
 * Esquiva: +2% a level of dodging a hit (Player.dodgeChance, beside the card's; a ceiling for the sum, ~40%).
 * Renascer em Fúria: on a respawn, a blast around (3.5 cells, 2 / 2.5 / 3 lives of an ordinary enemy of the wave, half the
 * damage bonuses, like the Phoenix) and untouchable for 3 / 4 / 5 s (Player.spawnImmune's time).
 * Sobrecarga: an ability on its own key (E, in the rebindable keys, src/client/input.ts REBINDABLE): 5 s of double attack
 * speed, recharging 40 / 35 / 31 / 28 / 25 s; its button beside the dash and the shock (HudLayer.updateAbilities).
 * Carta Inicial: at the start of a run a choice of 3 cards (common or epic, offerCards); level 2 the card starts at level
 * 2; level 3 two choices.
 */
export const OVERLOAD = { seconds: 5, rate: 2, cooldown: [0, 40, 35, 31, 28, 25] };
export const REBIRTH = { radius: 3.5, lives: [0, 2, 2.5, 3], immune: [0, 3, 4, 5] };
export const EXECUTE_BELOW = 0.25;
export const REGEN_AFTER = 3;

export const FULL_UPGRADES: FullUpgrade[] = [
  { id: 'crit', group: 'attack', icon: 'target', costs: [150, 280, 450, 700, 1000], value: (l) => pct(0.04 * l) },
  { id: 'critDamage', group: 'attack', icon: 'star', costs: [120, 240, 400, 620, 900], value: (l) => `×${num(2 + 0.15 * l, 2)}` },
  { id: 'execute', group: 'attack', icon: 'axe', costs: [100, 200, 340, 520, 750], value: (l) => `+${pct(0.05 * l)}` },
  { id: 'regen', group: 'defense', icon: 'heartPlus', costs: [150, 300, 500, 750, 1100], value: (l) => (l ? `${pct(0.005 + 0.005 * l)}/s` : '0%') },
  { id: 'dodge', group: 'defense', icon: 'feather', costs: [120, 240, 400, 620, 900], value: (l) => pct(0.02 * l) },
  { id: 'rebirth', group: 'survival', icon: 'sunrise', costs: [200, 400, 700], value: (l) => (l ? `${REBIRTH.immune[l]} s` : '—') },
  { id: 'overload', group: 'abilities', icon: 'batteryCharging', costs: [250, 400, 600, 850, 1200], value: (l) => (l ? `${OVERLOAD.cooldown[l]} s` : '—') },
  { id: 'startCard', group: 'cards', icon: 'cards', costs: [300, 600, 1000], value: (l) => (l ? t(`up.startCard.v${l}` as 'up.startCard.v1') : '—') },
];

export const isFullUpgrade = (id: string): id is FullUpgradeID => FULL_UPGRADES.some((u) => u.id === id);
