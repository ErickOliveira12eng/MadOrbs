// The waves' cards (Erick, 12/10/2026, in the style of Archero): each time the boss falls (wave 10, 20,
// 30...) the game stops and offers 3 cards, and after waves 5, 15, 25... 3 common ones (offerCards: one of them a card
// already taken, sometimes two levels at once); the player takes one, for the rest of the run. Taking a
// card again raises its level. Commons have 5 levels, the epics 3 (shadow allies, the reflector shield),
// the legendaries 3 too, offered from wave 40 only (missiles falling, the silver bullet, the necromancer).
// What each level does lives here; WavesRun applies it to the player (src/sim/player.ts: extra volleys,
// piercing, criticals, dodging, the reflector) and the HUD shows the cards.
import type { SkinInfo } from '../sim/player';
import { WEAPON_BAZOOKA, WEAPON_PHOTON_RIFLE } from '../sim/constants';

export type CardID = 'double' | 'parallel' | 'fan' | 'pierce' | 'crit' | 'vampire' | 'rage' | 'dodge' | 'grenadier' | 'blast' | 'ricochet' | 'missiles' | 'shadow' | 'reflect' | 'silver' | 'necro' | 'reaper' | 'phoenix' | 'orbital' | 'supernova' | 'chronos' | 'avatar' | 'ascend' | NewCardID | HordeCardID | StatCardID | TestCardID;
/**
 * The cards of 29/11/2026 (Erick: many choices in the demo, to play it again): Burning, On the Move, Stand and Deliver,
 * Boss Slayer, Short Fuse (commons), Bouncing Bullets, Fire Trail and Black Hole (epics).
 */
export type NewCardID = 'burn' | 'moving' | 'still' | 'slayer' | 'fuse' | 'bounce' | 'trail' | 'hole' | 'frost' | 'cluster' | 'boom';
/** The Horde's own cards (src/client/hordeArms.ts): things that fire by themselves, turn around the player, burn around him. */
export type HordeCardID = 'drone' | 'blades' | 'nova' | 'homing' | 'aura';
/**
 * Cards being tried (Erick, 18/12/2026): the Turret, the Mine and the Storm, offered only with the account's test box
 * ticked (setTestCards). Driven by src/client/hordeArms.ts like the drone.
 */
export type TestCardID = 'turret' | 'mine' | 'storm';
/** The stat cards (STAT_CARDS): damage, attack speed, defence, with no top level. */
export type StatCardID = 'xdamage' | 'xfire' | 'xarmor';
export type Rarity = 'common' | 'epic' | 'legendary' | 'mythic';

export interface CardDef {
  id: CardID;
  rarity: Rarity;
  /** Top level. */
  max: number;
  /** The first wave its offer can come on (the legendaries: 40). */
  from?: number;
  /** A stat card (STAT_CARDS): no top level, offered by chance in any offer and always once the others are all taken. */
  stat?: boolean;
  /** Offered only to who has this from the Workshop (the Fire Trail: the dash). */
  needs?: 'dash';
  /** A Horde card (src/client/hordeArms.ts): the Waves offer it only from wave `waves` (never without it). */
  horde?: boolean;
  waves?: number;
  /** A card being tried: offered only with the test box (setTestCards), never in the collection. */
  test?: boolean;
}

let testCards = false;
/** The test cards (TestCardID) in the offers: the account's test box, for the accounts allowed (src/main.ts). */
export function setTestCards(on: boolean): void {
  testCards = on;
}

/**
 * The card can come in this mode on wave n: a Horde card in the Horde, and in the Waves only from its `waves` wave
 * (Erick, 18/11/2026: the Ring of Bullets from the start, the Orbital Blades after wave 100).
 */
const inMode = (c: CardDef, n: number, horde: boolean): boolean => (!c.test || testCards) && (!c.horde || horde || (c.waves !== undefined && n >= c.waves));

export const CARDS: CardDef[] = [
  { id: 'double', rarity: 'common', max: 5 },
  { id: 'parallel', rarity: 'common', max: 5 },
  { id: 'fan', rarity: 'common', max: 5 },
  { id: 'pierce', rarity: 'common', max: 5 },
  { id: 'crit', rarity: 'common', max: 5 },
  // (3 levels since 22/11/2026, Erick: too strong at 5)
  { id: 'vampire', rarity: 'common', max: 3 },
  { id: 'rage', rarity: 'common', max: 5 },
  { id: 'dodge', rarity: 'common', max: 5 },
  { id: 'grenadier', rarity: 'common', max: 5 },
  // (an epic card with 3 levels since 29/11/2026, Erick: a common one with 5 until then)
  { id: 'blast', rarity: 'epic', max: 3 },
  { id: 'ricochet', rarity: 'common', max: 5 },
  { id: 'burn', rarity: 'common', max: 5 },
  { id: 'moving', rarity: 'common', max: 5 },
  { id: 'still', rarity: 'common', max: 5 },
  { id: 'slayer', rarity: 'common', max: 5 },
  { id: 'fuse', rarity: 'common', max: 3 },
  { id: 'bounce', rarity: 'epic', max: 3 },
  { id: 'trail', rarity: 'epic', max: 3, needs: 'dash' },
  { id: 'hole', rarity: 'epic', max: 3 },
  // (13/12/2026, Erick: more epics, the prize of wave 50's Core among them)
  { id: 'frost', rarity: 'epic', max: 3 },
  { id: 'cluster', rarity: 'epic', max: 3 },
  { id: 'boom', rarity: 'epic', max: 3 },
  { id: 'shadow', rarity: 'epic', max: 3 },
  { id: 'reflect', rarity: 'epic', max: 3 },
  { id: 'missiles', rarity: 'legendary', max: 3, from: 40 },
  { id: 'silver', rarity: 'legendary', max: 3, from: 40 },
  { id: 'necro', rarity: 'legendary', max: 3, from: 40 },
  { id: 'reaper', rarity: 'mythic', max: 3, from: 100 },
  { id: 'phoenix', rarity: 'mythic', max: 3, from: 100 },
  { id: 'orbital', rarity: 'mythic', max: 3, from: 100 },
  // (13/12/2026, Erick: at least seven mythic cards)
  { id: 'supernova', rarity: 'mythic', max: 3, from: 100 },
  { id: 'chronos', rarity: 'mythic', max: 3, from: 100 },
  { id: 'avatar', rarity: 'mythic', max: 3, from: 100 },
  { id: 'ascend', rarity: 'mythic', max: 3, from: 100 },
  // The Horde's own (Erick, 15/11/2026: things that fire by themselves, things turning around him)
  { id: 'blades', rarity: 'common', max: 5, horde: true, waves: 51 },
  { id: 'nova', rarity: 'common', max: 5, horde: true, waves: 1 },
  { id: 'aura', rarity: 'common', max: 5, horde: true },
  // (in the Waves too since 29/11/2026, Erick: more epics, the Shadow came too often)
  { id: 'drone', rarity: 'epic', max: 3, horde: true, waves: 1 },
  { id: 'homing', rarity: 'epic', max: 3, horde: true, waves: 1 },
  // Being tried (TestCardID). Out of the offers on 18/12/2026 (Erick): the Turret, now the Workshop's ability (TURRET in
  // wavesProgress), and the Storm, "not yet" (its code stays, HordeArms)
  { id: 'mine', rarity: 'common', max: 5, test: true },
  { id: 'xdamage', rarity: 'common', max: Infinity, stat: true },
  { id: 'xfire', rarity: 'common', max: Infinity, stat: true },
  { id: 'xarmor', rarity: 'common', max: Infinity, stat: true },
];

/**
 * The stat cards (Erick, 01/11/2026: no wave the player can never pass, the damage must grow without end): damage,
 * attack speed and defence, the crates' main ones, each level times `step` of what the player has (damage and attack
 * speed up, the damage taken down), with no top level. Each slot of an offer that would hold a new common card holds one
 * instead at STAT_CHANCE; once every other card is at its top, the offers are these three. Two picks every ten waves
 * (wave 5's commons, then the boss) give x1.25 damage, the boss's own growth a boss (bossGuard).
 */
/** The first wave a card can come on in the Waves (null: never there, a Horde card). */
export function firstWave(c: CardDef): number | null {
  if (c.horde && c.waves === undefined) return null;
  return Math.max(c.from ?? 1, c.waves ?? 1);
}

/** The Waves' cards (not the stat ones, not the Horde's own). */
export const WAVES_CARDS = CARDS.filter((c) => !c.stat && !c.test && firstWave(c) !== null);

export const STAT_CARDS: Record<StatCardID, number> = { xdamage: 1.12, xfire: 1.1, xarmor: 0.94 };
export const STAT_CHANCE = 0.2;

/** A stat card's effect at a level: what it multiplies (damage, attack speed, the damage taken). */
export const statFactor = (id: StatCardID, level: number): number => STAT_CARDS[id] ** level;
export const isStatCard = (id: CardID): id is StatCardID => id in STAT_CARDS;

/**
 * A choice of common cards after every this many waves, not the boss's (10, 20, 30...: its choice has every rarity),
 * so 5, 15, 25... (Erick, 15/10/2026: a choice every 5 waves stays; every 3 was tried, too many).
 */
export const COMMON_CARDS_EVERY = 5;

/** How likely each rarity is in an offer (by weight). */
const RARITY_WEIGHT: Record<Rarity, number> = { common: 70, epic: 25, legendary: 8, mythic: 0 };

/**
 * The mythic cards (Erick, 04/11/2026: three really strong options at wave 100), never by weight: the first boss
 * offer from MYTHIC_FROM on with none of them taken is the three together; every boss offer after it has one of them
 * (a new one, or a level of one taken) in place of its epic or legendary card. Reaper: enemies below its share of
 * their life fall to any hit of the player (the bosses: REAPER_BOSS times the damage there, Player.reaper); Phoenix:
 * once a wave, the blow that would kill him leaves him its share of his life, with a blast of fire around (PHOENIX);
 * Orbital: beams from the sky turn around him now and then, through the walls (ORBITAL).
 */
// (100 until 13/12/2026, when the Waves got their end on wave 100: Erick, what came after 100 comes after 50; the boss of
// wave 50 down is the first offer with them)
export const MYTHIC_FROM = 50;

/**
 * What a card does at a level (1..max): Double shot, chance of a second volley right after (more on one
 * target); Parallel, the share of the damage of its two volleys, one on each side opening a little (the
 * enemies beside the target); Fan, the two diagonal volleys' share; Pierce, enemies a bullet
 * goes through; Critical, chance of double damage; Vampire, life back per kill; Berserker ('rage'), extra
 * damage below BERSERK_BELOW of the life; Dodge, chance a hit misses; Grenadier, seconds for a
 * grenade to come back by itself; Blast, the power of the blast a kill makes (a bot's life, before its
 * toughness; BLAST_RADIUS); Ricochet, enemies a hit jumps on to; Missiles, rockets falling every
 * MISSILE_EVERY seconds; Shadow, allies at the player's side; Reflector, seconds the shield stays up
 * (every REFLECT_EVERY seconds); Silver, seconds of firing that load a silver bullet; Necromancer, the
 * chance an enemy killed rises on the player's side (NECRO_TIME seconds, NECRO_MAX at once).
 */
export const CARD_LEVELS: Record<CardID, number[]> = {
  // (up to 100% until 29/11/2026, Erick: a second volley always was too much for a common card)
  double: [0, 0.16, 0.32, 0.48, 0.64, 0.8],
  parallel: [0, 0.35, 0.45, 0.55, 0.65, 0.75],
  fan: [0, 0.3, 0.4, 0.5, 0.6, 0.7],
  pierce: [0, 1, 2, 3, 4, 5],
  // (18/10/2026, Erick: 6% a level was too little to feel)
  crit: [0, 0.15, 0.22, 0.29, 0.37, 0.45],
  // (points of life a kill; half since 05/11/2026, Erick: 2 to 10 until then)
  vampire: [0, 0.01, 0.02, 0.03],
  rage: [0, 0.2, 0.4, 0.6, 0.8, 1],
  // (5% to 25% until 19/10/2026: Erick, too weak)
  dodge: [0, 0.08, 0.14, 0.2, 0.26, 0.32],
  grenadier: [0, 20, 16, 12, 9, 6],
  // (0.5 to 1 until 22/11/2026, Erick: too strong; 20% less; 0.4 to 0.8 in 5 levels until 29/11/2026, when it became epic
  // with 3 levels and a little weaker)
  blast: [0, 0.35, 0.5, 0.65],
  ricochet: [0, 1, 2, 3, 4, 5],
  missiles: [0, 3, 5, 7],
  // The share of the player's bonuses the one ally takes (01/11/2026, Erick: one ally, the level raises its share;
  // until then 1, 2 and 3 allies with half of them each)
  // (50%, 75% and 100% until 20/11/2026, Erick: too strong)
  // (40%, 60% and 80% until 22/11/2026, Erick: still too strong; half at the top, and the card no longer shows the share)
  shadow: [0, 0.3, 0.4, 0.5],
  // (2, 3 and 4 s until 19/10/2026: Erick, too weak, a crowd's worth of shots got through the rest of the time)
  // (the share of the enemies' damage its shield stops; it stands REFLECT_TIME)
  reflect: [0, 0.5, 0.75, 1],
  silver: [0, 5, 4, 3],
  necro: [0, 0.2, 0.3, 0.4],
  // (the share of their life under which they fall to a hit; 5% at the top since 05/11/2026, Erick: too strong at 15,
  // 20 and 25%)
  reaper: [0, 0.03, 0.04, 0.05],
  // (the share of his life he's back with)
  phoenix: [0, 0.5, 0.75, 1],
  // (how many beams)
  orbital: [0, 1, 2, 3],
  // The mythic cards of 13/12/2026 (SUPERNOVA, CHRONOS, AVATAR): the kills that charge the Supernova; the seconds the
  // time stands still; the seconds the Avatar lasts; the levels Ascension adds to every other card (ascendLevels)
  supernova: [0, 100, 80, 60],
  chronos: [0, 2, 3, 4],
  avatar: [0, 5, 6, 8],
  ascend: [0, 1, 2, 3],
  // The Horde's (HORDE_ARMS): blades turning around him, bullets in a ring now and then, the field's reach (cells),
  // drones shooting by themselves, homing rockets a volley
  blades: [0, 1, 2, 3, 4, 5],
  nova: [0, 8, 10, 12, 14, 16],
  aura: [0, 1.2, 1.4, 1.6, 1.8, 2],
  drone: [0, 1, 2, 3],
  homing: [0, 1, 2, 3],
  // The cards of 29/11/2026 (NEW_CARDS): Burning, the chance a bullet sets alight; On the Move, attack speed while
  // moving; Stand and Deliver, damage standing still; Boss Slayer, damage on bosses, mini-bosses and elites; Short Fuse,
  // the grenades' and molotovs' reach; Bouncing Bullets, bounces off the walls; Fire Trail, the seconds the dash's fire
  // lasts; Black Hole, its reach (cells)
  burn: [0, 0.15, 0.22, 0.29, 0.37, 0.45],
  moving: [0, 0.06, 0.12, 0.18, 0.24, 0.3],
  still: [0, 0.1, 0.2, 0.3, 0.4, 0.5],
  slayer: [0, 0.1, 0.2, 0.3, 0.4, 0.5],
  fuse: [0, 0.2, 0.4, 0.6],
  // (one bounce off the wall at 50%, 75% and 100% of the bullet's damage since 29/11/2026, Erick; it was 1 to 3 bounces at 80% each)
  bounce: [0, 0.5, 0.75, 1],
  trail: [0, 2, 3, 4],
  hole: [0, 3, 4, 5],
  // The epics of 13/12/2026 (NEW_CARDS): Frost Nova, the seconds the enemies stay frozen; Grenade Cluster, the small
  // grenades each of his throws out; Explosive Shot, the seconds before his next hit blows up again
  frost: [0, 1.5, 2, 2.5],
  cluster: [0, 3, 4, 5],
  boom: [0, 3, 2.5, 2],
  // The test cards (HORDE_ARMS): the seconds between two mines dropped on the move; how long a turret stands; the
  // seconds between two bolts
  // (the mines a lot less often on 18/12/2026, Erick: they fell too often; twice)
  mine: [0, 6, 5.4, 4.8, 4.2, 3.6],
  turret: [0, 8, 10, 12],
  storm: [0, 1.6, 1.2, 0.9],
  // (the stat cards have no top level: statFactor)
  xdamage: [],
  xfire: [],
  xarmor: [],
};

/** Berserker (the card 'rage'): its extra damage counts below this share of the life (15/10/2026, Erick). */
export const BERSERK_BELOW = 0.5;

/** Blast: how far a kill's blast reaches (cells), by level. */
export const BLAST_RADIUS = [0, 1.5, 2, 2.5];
/** Ricochet: how far a hit jumps (cells) and the share of the damage it keeps at each jump. */
export const RICOCHET_RANGE = 5;
export const RICOCHET_KEEP = 0.55;
/** Missiles: seconds between two volleys, how far from the player they look for targets. */
export const MISSILE_EVERY = 15;
export const MISSILE_RANGE = 14;
/** Missiles: the least room between two of a volley's landing spots (cells). */
export const MISSILE_GAP = 1.3;
/** Reflector: seconds between the end of a shield and the next one. */
export const REFLECT_EVERY = 10;
/**
 * How long the Reflector's shield stands, at every level (Erick, 04/11/2026: the same time, its level raising how much
 * of the enemies' damage it stops, CARD_LEVELS.reflect, up to all of it; it stood 4, 6 and 8 s and stopped all until then).
 * 4.2 s since 29/11/2026 (Erick: it lasted too long; 30% less than the 6 s).
 */
export const REFLECT_TIME = 4.2;
/**
 * Silver bullet: its damage, in the lives of an ordinary enemy of the wave (more than one: it drops them;
 * the tanks and the boss, tougher, only lose a share).
 */
export const SILVER_LIFE = 1.05;
/**
 * Shadow: the allies, as strong as the player but a little less, never more (13/10/2026, Erick: too weak,
 * then "a bit stronger, never more than me"): the damage they take against what he takes (his armour and
 * the Workshop's included), the damage they deal against his, their aim (a bot's skill: at least this, more
 * when the wave's bots have more), the seconds a fallen one takes to come back, how far from the player they
 * go to fight, and the room they keep beside him. They take none of his other upgrades.
 */
/**
 * The Shadow ally: one, with CARD_LEVELS.shadow of each of the player's bonuses (18/10/2026, Erick: a share of his
 * attributes; it was 1.15x the damage he takes and 0.9x his damage): with none it's an ordinary orb, with his it
 * follows, never past him (100% at the top level). 80% on 18/10, half from 19/10/2026 (Erick: too strong, with up to 3).
 */
export const SHADOW_ALLY = { skill: 0.8, respawn: 8, slack: 4.5, gap: 0.8 };
/**
 * The allies' colours in place of the blue team's (Player.teamTint; 13/10/2026: the same blue as the player,
 * he lost himself among them): the Shadow's a light cyan blue, the Necromancer's risen a ghostly green.
 */
export const SHADOW_TINT: Omit<SkinInfo, 'skin'> = { redDecal: [0.7, 1, 1], greenDecal: [0, 0.8, 0.95], blueDecal: [0, 0.32, 0.45] };
export const UNDEAD_TINT: Omit<SkinInfo, 'skin'> = { redDecal: [0.75, 1, 0.75], greenDecal: [0.2, 0.8, 0.35], blueDecal: [0.05, 0.3, 0.12] };
/**
 * Necromancer: seconds a risen enemy fights for the player, the fewest seconds between two risen (01/11/2026, Erick:
 * they came up too often: measured headless at ~60 kills a minute, 12 to 20 a minute by level; with the gap 5 to 6,
 * never past 15 however many fall; 3 s gave 7 to 9, 6 s 3 to 5), and how many at once, by level.
 */
export const NECRO_TIME = 10;
export const NECRO_GAP = 4;
export const NECRO_MAX = [0, 3, 4, 5];
/** Phoenix: its blast's reach (cells, in sight), its damage (lives of an ordinary enemy of the wave), the seconds untouchable. */
export const PHOENIX = { radius: 5, lives: 3, immune: 3 };
/**
 * Orbital: every `every` seconds, for `time`, the beams turn `turn` degrees a second around the player, from `from`
 * out to `length` cells, `width` wide, through the walls; an enemy in one loses `lives` of an ordinary enemy of the
 * wave, again every `gap` seconds while it stays.
 */
export const ORBITAL = { every: 20, time: 4, turn: 110, from: 0.45, length: 6, width: 0.55, lives: 1, gap: 0.4 };
/**
 * Supernova (13/12/2026): the player's kills charge it (CARD_LEVELS.supernova); full, he blows up: every enemy on the
 * screen falls, a boss loses `boss` of its bar, a mini-boss `mini` (Player.blastSV, whatever the defence).
 */
export const SUPERNOVA = { boss: 0.1, mini: 0.4 };
/**
 * Chronos (13/12/2026): every `every` seconds of fighting the time stands still for the enemies (CARD_LEVELS.chronos
 * seconds): every one frozen in place, their shots hanging in the air (Game.heldTeam); a boss only slowed by `boss`.
 */
export const CHRONOS = { every: 30, boss: 0.7 };
/**
 * Avatar (13/12/2026; Erick: not twice the size, it would bump into everything; a little bigger than an elite, its own
 * colours darker): every `every` seconds of fighting, for CARD_LEVELS.avatar seconds, the player is `radius` (an elite
 * 0.28, a brute 0.33; against the walls he stays his size), his colours times `shade`, untouchable, and an enemy that
 * touches him is crushed: `lives` of an ordinary enemy of the wave (half the bonuses) and pushed away at `push`, again
 * every `gap` seconds.
 */
/**
 * (Erick, 20/12/2026: each crush explodes: `blast` blocks round where it touched, `splash` of an enemy's life to the
 * others in it, a fire ring and a blast every `boomGap` s at most.)
 */
export const AVATAR = { every: 40, radius: 0.36, shade: 0.55, lives: 1, gap: 0.4, push: 5, blast: 1.4, splash: 0.6, boomGap: 0.15 };

export type CardLevels = Partial<Record<CardID, number>>;

/**
 * The cards of 29/11/2026 (CARD_LEVELS for what each level gives):
 * - burn: a burning hit takes `share` of its damage a second for `seconds` more (the poison's apart: they add up);
 * - moving / still: faster than `moving` cells a second is moving; under `still` for `standFor` s is standing;
 * - bounce: a bullet keeps `keep` of its damage at each bounce; at most `budget` bounces a second (the PC: Erick left
 *   "bounces off the walls" out on 12/10/2026 for its cost), the wall's point nudged out by `nudge`;
 * - trail: a fire every `gap` cells of a dash and its `slide` seconds after, `radius` wide, `damage` every `every` s,
 *   the player spared;
 * - hole: every `every` s, for `time` s, it pulls (`pull` cells a second each second) the enemies in its reach toward
 *   the thickest crowd in sight within `range` of the player; the bosses `boss` of it.
 */
export const NEW_CARDS = {
  burn: { share: 0.2, seconds: 3 },
  moving: 0.6,
  still: 0.25,
  standFor: 1,
  bounce: { keep: 0.8, budget: 40, nudge: 0.02 },
  trail: { gap: 0.35, radius: 0.45, damage: 0.12, every: 0.4, slide: 0.3 },
  hole: { every: 18, time: 3, pull: 16, range: 9, boss: 0.3 },
  /**
   * The epics of 13/12/2026 (Erick): Frost Nova, every `every` s of fighting the enemies within `radius` (in sight) frozen
   * for the card's seconds, no moving nor shooting (the bosses only slowed by `boss`, the ice-immune none); Explosive Shot,
   * the gun's next hit blows up there (a smaller Blast: `power` of a bot's life at its middle, `radius` cells).
   */
  frost: { every: 15, radius: 4.5, boss: 0.5 },
  boom: { power: 0.3, radius: 1.3 },
};

/**
 * The Horde's cards (src/client/hordeArms.ts), their damage in lives of an ordinary enemy of the wave with half the damage
 * bonuses and no critical hit (as the Orbital and the grenades: they grow with the wave):
 * - blades: turning `turn` degrees a second at `radius` cells (by level), each enemy cut again every `gap` s;
 * - nova: a ring of bullets every `every` s, out to `range` cells (the first enemy each, walls stop them);
 * - aura: every `gap` s, the enemies within its reach;
 * - drone: each one, every `gap` s, a shot at the nearest enemy in sight within `range`, turning at `orbit` cells;
 * - homing: every `every` s, small rockets at the nearest enemies in sight within `range`, turning toward them
 *   (`steer` of the way a tick), `share` of a bazooka rocket's blast.
 */
// Their damage (16/11/2026, Erick: a friend reached wave 136 standing still, the cards killing everything): a weapon's
// (bars of a plain Orb, the SMG's bullet is 0.1, ten a second), with all of the player's damage bonuses like his gun's,
// and none of the wave's: the enemies get tougher every wave and the cards fall behind unless he builds his damage. It
// was in lives of an ordinary enemy of the wave (always two blades to kill one, on any wave), and the swarm's enemies,
// with less life, made that worse. The homing rockets are the bazooka's, `share` of its blast.
export const HORDE_ARMS = {
  blades: { damage: 0.08, gap: 0.45, turn: 230, radius: [0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8], size: 0.28 },
  nova: { damage: 0.15, every: 3, range: 6 },
  aura: { damage: 0.05, gap: 0.5 },
  // (29/11/2026, Erick: in the Horde a player could stand still and they killed everything; with them in the Waves too,
  // much less often: a drone every 0.7 s and three rockets of 40% every 2.2 s until then)
  drone: { damage: 0.12, gap: 1.6, range: 7, orbit: 0.9 },
  // (a little stronger on 10/12/2026, Erick, from a player's feedback: every 6 s at 20% since 29/11 was too far down)
  homing: { every: 5, range: 9, share: 0.25, steer: 0.18 },
  // The test cards (18/12/2026): a mine dropped every so often while the player moves (`most` on the floor, armed after
  // `arm` s, going off when an enemy comes within `trigger`, hurting all in `radius`, gone after `life` s); a turret
  // planted every `every` s where he stands, shooting the nearest enemy in sight every `gap` s; a bolt on an enemy on
  // the screen, hurting those within `radius` of it
  mine: { most: 4, arm: 0.6, trigger: 0.75, radius: 1.4, damage: 0.6, life: 30, moving: 0.6 },
  // (a little less on 18/12/2026, Erick: was 0.12)
  turret: { gap: 0.3, damage: 0.1, range: 7 },
  storm: { damage: 0.5, radius: 0.9 },
};

/**
 * Ascension (a mythic card, 13/12/2026): every other card the player holds counts up to 3 levels higher, past its top.
 * Each card's levels go on ASCEND_ROOM levels past its top: a rising number by its last step, a falling one (seconds
 * between two of something) by its last ratio; a chance or a share of a whole never past ASCEND_CAP.
 */
const ASCEND_ROOM = 3;
const ASCEND_CAP: Partial<Record<CardID, number>> = { double: 1, crit: 1, burn: 1, necro: 1, reflect: 1, dodge: 0.5 };
for (const c of CARDS) {
  const a = CARD_LEVELS[c.id];
  if (c.stat || c.rarity === 'mythic' || a.length < 3) continue;
  const last = a[a.length - 1];
  const prev = a[a.length - 2];
  for (let i = 1; i <= ASCEND_ROOM; i++) {
    const v = last >= prev ? last + (last - prev) * i : last * (last / prev) ** i;
    a.push(Math.min(ASCEND_CAP[c.id] ?? Infinity, Math.round(v * 1000) / 1000));
  }
}
// The cards' other tables by level go on as far (until 25/12/2026 they stopped at the top: with Ascension the Kill Blast
// had no reach, its damage was NaN, and every enemy in sight of a kill was left with a life nothing could take)
for (const a of [BLAST_RADIUS, NECRO_MAX]) {
  const last = a[a.length - 1];
  const step = last - a[a.length - 2];
  for (let i = 1; i <= ASCEND_ROOM; i++) a.push(last + step * i);
}

/** The shot cards: more bullets, through and from one enemy to the next (CARD_GAP counts their levels). */
export const SHOT_CARDS: readonly CardID[] = ['double', 'parallel', 'fan', 'pierce', 'ricochet'];
/**
 * The weapons the shot cards do little for (Erick, 01/11/2026: Parallel, Ricochet and the rest "had no effect" on the
 * bazooka and the flame thrower; the photon too): each level of a shot card the player holds adds this share to the
 * damage of that weapon's own hits (Player.weaponBoost). Measured headless on wave 20 (the median of 8 runs, the damage
 * a second in the wave's bars), with the five at 5: chain gun 2.39, dual machine gun 2.44, flame thrower 2.64 (its extra
 * flames make up for the Pierce and Ricochet, bullets' only: none for it), bazooka 1.53, photon 1.05. With these (+75%
 * and +175% at 25 levels), the same runs: bazooka 2.05, photon 2.16 (the gain falls short of the bonus: the crowd dies
 * before it comes close, a rocket finds fewer around its target).
 */
export const CARD_GAP: Partial<Record<number, number>> = { [WEAPON_BAZOOKA]: 0.03, [WEAPON_PHOTON_RIFLE]: 0.07 };

/** A card's number at a level, as its text shows it (a share as a percent, life as points, seconds). */
export function cardValue(id: CardID, level: number): string {
  if (isStatCard(id)) {
    const f = statFactor(id, level);
    return id === 'xarmor' ? `-${Math.round((1 - f) * 100)}%` : `+${Math.round((f - 1) * 100)}%`;
  }
  const v = CARD_LEVELS[id][level] ?? 0;
  switch (id) {
    case 'pierce':
    case 'ricochet':
    case 'missiles':
    case 'orbital':
    case 'supernova':
    case 'blades':
    case 'nova':
    case 'drone':
    case 'homing':
      return String(v);
    case 'turret':
    case 'mine':
    case 'storm':
      return `${v.toLocaleString(typeof document !== 'undefined' ? document.documentElement.lang || 'en' : 'en', { maximumFractionDigits: 1 })} s`;
    case 'trail':
    case 'boom':
    case 'chronos':
    case 'avatar':
      return `${v} s`;
    case 'ascend':
      return `+${v}`;
    case 'frost':
      return `${v.toLocaleString(typeof document !== 'undefined' ? document.documentElement.lang || 'en' : 'en', { maximumFractionDigits: 1 })} s`;
    case 'cluster':
      return String(v);
    case 'hole':
      return String(v);
    case 'aura':
      // (in the page's language: a comma in pt and es)
      return v.toLocaleString(typeof document !== 'undefined' ? document.documentElement.lang || 'en' : 'en', { maximumFractionDigits: 1 });
    case 'vampire':
      return String(Math.round(v * 100));
    case 'grenadier':
    case 'silver':
      return `${v} s`;
    default:
      return `${Math.round(v * 100)}%`;
  }
}

/**
 * Three different cards for wave n: by the rarities' weights, none at its top level, no legendary
 * before its wave; `commonOnly`: the commons only (after waves 5, 15, 25...: the boss's offer has them all).
 * Fewer when fewer are left.
 */
export function rollCards(n: number, owned: CardLevels, count = 3, commonOnly = false, horde = false, dash = false): CardID[] {
  const pool = CARDS.filter((c) => !c.stat && c.rarity !== 'mythic' && inMode(c, n, horde) && (!c.needs || dash) && (owned[c.id] ?? 0) < c.max && n >= (c.from ?? 0) && (!commonOnly || c.rarity === 'common'));
  const out: CardID[] = [];
  while (out.length < count && pool.length) {
    let r = Math.random() * pool.reduce((s, c) => s + RARITY_WEIGHT[c.rarity], 0);
    let i = 0;
    for (; i < pool.length - 1; i++) {
      r -= RARITY_WEIGHT[pool[i].rarity];
      if (r <= 0) break;
    }
    out.push(pool[i].id);
    pool.splice(i, 1);
  }
  return out;
}

export const cardDef = (id: CardID): CardDef => CARDS.find((c) => c.id === id)!;

/** A card offered, and the levels it gives (2: a card already taken climbing two at once, shown apart). */
export interface CardOffer {
  id: CardID;
  up: number;
}

/** The chance a card already taken is offered two levels at once (beside a new epic or legendary: always). */
export const DOUBLE_CHANCE = 0.2;

/**
 * What a choice offers (Erick, 15/10/2026, after Vampire Survivors: build on what you have): three cards
 * (rollCards), one of them always a card already taken that isn't at its top, in place of a new common one
 * (never of a rarer card); that one sometimes climbs two levels at once (DOUBLE_CHANCE), and always when a new
 * epic or legendary is offered beside it: a level 1 of the rare card, or two levels of yours. The boss's offer
 * (`commonOnly` false; Erick, 15/10/2026) always has a card of yours two levels up (an epic one too) and an epic
 * or legendary card besides it (the legendaries from their wave). A level up (`levelUp`: the Horde's, src/client/horde.ts,
 * and the Waves', waves.ts LEVELS) is every rarity by the weights, a card of yours two levels up only by chance, no rare card
 * sure to come and no mythic one (those stay the boss's).
 */
/** The levels a new epic or legendary card of a boss's offer comes in at (offerCards). */
export const BOSS_NEW_LEVELS = 2;

export function offerCards(n: number, owned: CardLevels, commonOnly: boolean, levelUp = false, opts: { horde?: boolean; crate?: boolean; dash?: boolean } = {}): CardOffer[] {
  const horde = !!opts.horde;
  // (the cards that need something of the Workshop: the Fire Trail, the dash)
  const dash = !!opts.dash;
  // The epic crate (src/client/wavesRun.ts, the Horde's and the Waves'): three epic cards at once, new ones or a level of one of yours; the
  // stat cards fill in when fewer are left
  if (opts.crate) {
    const epics = CARDS.filter((c) => c.rarity === 'epic' && inMode(c, n, horde) && (!c.needs || dash) && (owned[c.id] ?? 0) < c.max)
      .sort(() => Math.random() - 0.5)
      .slice(0, 3)
      .map((c): CardOffer => ({ id: c.id, up: 1 }));
    for (const id of (Object.keys(STAT_CARDS) as StatCardID[]).sort(() => Math.random() - 0.5)) if (epics.length < 3) epics.push({ id, up: 1 });
    return epics;
  }
  // The mythic cards (MYTHIC_FROM): the first boss offer with none of them taken is the three together
  const mythics = !commonOnly && !levelUp && n >= MYTHIC_FROM ? CARDS.filter((c) => c.rarity === 'mythic' && (owned[c.id] ?? 0) < c.max) : [];
  if (mythics.length && !CARDS.some((c) => c.rarity === 'mythic' && (owned[c.id] ?? 0) > 0)) return [...mythics].sort(() => Math.random() - 0.5).slice(0, 3).map((c) => ({ id: c.id, up: 1 }));
  const mythic = (): CardID | null => (mythics.length ? mythics[Math.floor(Math.random() * mythics.length)].id : null);
  const ids = rollCards(n, owned, 3, commonOnly, horde, dash);
  // Every other card at its top: the three stat cards (without end), one of them a mythic card if one is left
  if (!ids.length) {
    const stats: CardOffer[] = (Object.keys(STAT_CARDS) as StatCardID[]).map((id) => ({ id, up: 1 }));
    const m = mythic();
    if (m) stats[stats.length - 1] = { id: m, up: 1 };
    return stats;
  }
  const level = (id: CardID) => owned[id] ?? 0;
  const left = (id: CardID) => cardDef(id).max - level(id);
  const open = (c: CardDef) => left(c.id) > 0 && n >= (c.from ?? 0) && inMode(c, n, horde) && (!c.needs || dash);
  const offer: CardOffer[] = ids.map((id) => ({ id, up: 1 }));
  const has = (id: CardID) => offer.some((o) => o.id === id);
  // Where a card goes in: a new common one's place (the last), else the last card; never `keep`'s
  const placeFor = (keep: number): number => {
    for (let i = offer.length - 1; i >= 0; i--) if (i !== keep && cardDef(offer[i].id).rarity === 'common' && level(offer[i].id) === 0) return i;
    for (let i = offer.length - 1; i >= 0; i--) if (i !== keep) return i;
    return -1;
  };
  // (never a mythic card: those climb one level at a time, in their own place)
  const mine = CARDS.filter((c) => !c.stat && c.rarity !== 'mythic' && level(c.id) > 0 && open(c) && (!commonOnly || c.rarity === 'common')).map((c) => c.id);
  const rareNew = offer.some((o) => cardDef(o.id).rarity !== 'common' && level(o.id) === 0);
  const double = (!commonOnly && !levelUp) || rareNew || Math.random() < DOUBLE_CHANCE;
  const fits = (id: CardID) => !double || left(id) >= 2;
  // The one of yours: already offered, else in place of a new common card
  let slot = offer.findIndex((o) => mine.includes(o.id) && fits(o.id));
  if (slot < 0 && mine.length) {
    const free = mine.filter((id) => !has(id));
    const pool = free.some(fits) ? free.filter(fits) : free;
    if (pool.length) {
      slot = placeFor(-1);
      if (slot >= 0) offer[slot] = { id: pool[Math.floor(Math.random() * pool.length)], up: 1 };
    } else slot = offer.findIndex((o) => mine.includes(o.id));
  }
  if (slot >= 0 && double && left(offer[slot].id) >= 2) offer[slot].up = 2;
  // The boss: epic or legendary cards besides that one, in every other place, a new one coming in at level 2 (Erick,
  // 17/12/2026: killing a boss gave too little; until then one epic or legendary card at level 1, the third one drawn)
  const boss = !commonOnly && !levelUp;
  if (boss) {
    for (let at = 0; at < offer.length; at++) {
      if (at === slot || cardDef(offer[at].id).rarity !== 'common') continue;
      const rares = CARDS.filter((c) => c.rarity !== 'common' && c.rarity !== 'mythic' && open(c) && !has(c.id));
      if (!rares.length) break;
      let r = Math.random() * rares.reduce((sum, c) => sum + RARITY_WEIGHT[c.rarity], 0);
      let pick = rares[rares.length - 1];
      for (const c of rares) {
        r -= RARITY_WEIGHT[c.rarity];
        if (r <= 0) {
          pick = c;
          break;
        }
      }
      offer[at] = { id: pick.id, up: 1 };
    }
    offer.forEach((o, i) => {
      if (i !== slot && cardDef(o.id).rarity !== 'common' && level(o.id) === 0 && left(o.id) >= BOSS_NEW_LEVELS) o.up = BOSS_NEW_LEVELS;
    });
  }
  // The boss from MYTHIC_FROM on: a mythic card in its epic or legendary card's place
  const m = levelUp ? null : mythic();
  if (m) {
    let at = offer.findIndex((o, i) => i !== slot && cardDef(o.id).rarity !== 'common');
    if (at < 0) at = placeFor(slot);
    if (at >= 0) offer[at] = { id: m, up: 1 };
  }
  // The stat cards (STAT_CARDS): a new common card's place at STAT_CHANCE; the offer filled up to three with them
  const stats = (Object.keys(STAT_CARDS) as StatCardID[]).sort(() => Math.random() - 0.5);
  const nextStat = () => stats.find((id) => !offer.some((o) => o.id === id));
  offer.forEach((o, i) => {
    if (i === slot || cardDef(o.id).rarity !== 'common' || level(o.id) > 0 || Math.random() >= STAT_CHANCE) return;
    const id = nextStat();
    if (id) offer[i] = { id, up: 1 };
  });
  while (offer.length < 3) {
    const id = nextStat();
    if (!id) break;
    offer.push({ id, up: 1 });
  }
  // The first choices bring a card that shows (Erick, 06/12/2026: the power felt at once, not a +%): until one of them is
  // taken, one of the three is a new one of these, in a stat card's or a new common card's place
  if (!boss && !horde && !VISIBLE_CARDS.some((id) => level(id) > 0) && !offer.some((o) => VISIBLE_CARDS.includes(o.id))) {
    const pool = VISIBLE_CARDS.filter((id) => open(cardDef(id)));
    let at = offer.findIndex((o, i) => i !== slot && cardDef(o.id).stat);
    if (at < 0) at = placeFor(slot);
    if (pool.length && at >= 0) offer[at] = { id: pool[Math.floor(Math.random() * pool.length)], up: 1 };
  }
  return offer;
}

/** The cards that show on the screen at once (more shots, rings of bullets): the first choices bring one (offerCards). */
export const VISIBLE_CARDS: CardID[] = ['double', 'parallel', 'fan', 'ricochet', 'nova'];
