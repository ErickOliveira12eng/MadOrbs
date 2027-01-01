// What the player chose on the start screen, remembered in this browser.
import { audio } from '../client/audio/audio';
import { ROOM_MODES, cleanName, isReservedName, type RoomMode } from '../net/protocol';
import type { SkinInfo } from '../sim/player';
import { loadWavesRecord } from '../client/waves';
import { chestWon } from '../client/chest/rules';
import { hexToRgb, ownColors, PRESETS, sameColors, type SkinColors } from '../client/skins';
import { VETERAN_KEY, WAVES_SKINS, isVeteran, loadProgress, ownsType, skinUnlocked, skinWave, typeFullOnly } from '../client/wavesProgress';
import { SKIN_COUNT } from '../net/protocol';
import { CROWN_TIERS, CROWN_WAVES, isCrownTier, type CrownTier } from '../sim/crowns';
import { FINISHES, FINISH_WAVES, isFinish, type Finish } from '../sim/finishes';
import { isOrbType, type OrbType } from '../sim/orbTypes';
import { RETIRED_SKINS } from '../sim/constants';

export { hexToRgb };

const KEY = 'madorbs.settings';

/** Every Orb style: the original game's 23, then Mad Orbs' own. */
export const SKINS = Array.from({ length: SKIN_COUNT }, (_, i) => `skin${String(i + 1).padStart(2, '0')}`);
/** The styles anyone can pick, and the bots wear (the waves' milestones give the others). */
export const FREE_SKINS = SKINS.filter((s) => !WAVES_SKINS.includes(s) && !(s in RETIRED_SKINS));
/** A saved style as it is worn now: a retired one (src/sim/constants.ts) becomes its stand-in. */
export const liveSkin = (skin: string): string => RETIRED_SKINS[skin] ?? skin;
/**
 * The order the Orb picker and the pedestal's arrows go through them (Erick, 30/10/2026): the free ones, then the waves'
 * in the order they are won, so the open ones come first and the locked ones after, the next to win at their head.
 */
export const SKIN_ORDER = [...FREE_SKINS, ...[...WAVES_SKINS].sort((a, b) => skinWave(a)! - skinWave(b)!)];

/** The testers' switch (the account window, DEBUG_USER_IDS accounts): every style and crown open, to try them. */
let testUnlock = false;
export function setTestUnlock(on: boolean): void {
  testUnlock = on;
}
export const testUnlocked = (): boolean => testUnlock;

/** A testers' account (DEBUG_USER_IDS): it sees what is still being tried, like the Orb types. */
let tester = false;
export function setTester(on: boolean): void {
  tester = on;
}
export const isTester = (): boolean => tester;

/** The player may wear this type: bought (the testers' switch opens them all), and sold here (the demo, two). */
export const typeOpen = (type: OrbType): boolean => !typeFullOnly(type) && (testUnlock || ownsType(loadProgress(), type));

/** The Orb type worn: the one chosen when it is open, else none. */
export const wornType = (s: Settings): OrbType | null => (s.orbType !== 'default' && typeOpen(s.orbType) ? s.orbType : null);

/** The accounts made before the prizes changed (src/client/wavesProgress.ts KEPT_SKINS) keep the styles that stopped being free. */
const VETERANS_BEFORE = Date.parse('2027-01-01T00:00:00Z');
/** An account signed in, made `createdAt`. */
export function keepVeteran(createdAt: string | undefined): void {
  if (!createdAt || !(Date.parse(createdAt) < VETERANS_BEFORE)) return;
  try {
    localStorage.setItem(VETERAN_KEY, '1');
  } catch {
    /* storage unavailable */
  }
}

/** The styles this player can pick: the free ones and the ones won in the waves (`test`: all of them, the testers' switch). */
export function availableSkins(test = testUnlock): string[] {
  const record = loadWavesRecord()?.wave ?? 0;
  const veteran = isVeteran();
  return SKIN_ORDER.filter((s) => test || skinUnlocked(s, record, veteran));
}

/** The finishes every Orb of this player can wear (src/sim/finishes.ts): the waves', by this browser's record. */
export function availableFinishes(): Finish[] {
  const record = loadWavesRecord()?.wave ?? 0;
  return FINISHES.filter((f) => testUnlock || record >= FINISH_WAVES[f]);
}

/** Whether this skin can wear it: won in the waves for all of them, or out of a chest for this one (src/client/chest/rules.ts). */
export const finishOpen = (finish: Finish, skin: string): boolean => chestWon(finish, skin) || availableFinishes().includes(finish);

/** The finish a skin comes on in: the one chosen for it, if this player has it. */
export function finishOf(s: Settings, skin: string): Finish | undefined {
  const f = s.finishes[skin];
  return f && finishOpen(f, skin) ? f : undefined;
}

/** The finish worn. */
export const wornFinish = (s: Settings): Finish | undefined => finishOf(s, s.skin);

/** Puts a finish on the skin worn, or takes it off. */
export function chooseFinish(s: Settings, finish: 'none' | Finish): void {
  if (finish === 'none') delete s.finishes[s.skin];
  else s.finishes[s.skin] = finish;
}

/** The crowns this player has won (src/sim/crowns.ts), by this browser's record. */
export function availableCrowns(): CrownTier[] {
  const record = loadWavesRecord()?.wave ?? 0;
  return CROWN_TIERS.filter((c) => testUnlock || record >= CROWN_WAVES[c]);
}

/** The crown worn: the one chosen if won, the best won on 'auto' (a new one is worn at once), none on 'none'. */
export function wornCrown(s: Settings): CrownTier | null {
  const open = availableCrowns();
  if (s.crown === 'none') return null;
  if (s.crown !== 'auto' && open.includes(s.crown)) return s.crown;
  return open[open.length - 1] ?? null;
}

export interface Settings {
  name: string;
  /** skin01..skin39 */
  skin: string;
  /** What each Orb is made of (until 01/01/2027, the same finish for all of them). */
  finishes: Record<string, Finish>;
  /** The Survival crown: the best won ('auto'), one of them, or none. */
  crown: 'auto' | 'none' | CrownTier;
  /** The Orb type (testers only for now, src/sim/orbTypes.ts). */
  orbType: OrbType;
  /** The skin's three decal colours (#rrggbb), as it is worn: its own, or painted over. */
  red: string;
  green: string;
  blue: string;
  /** The skins this player painted, each with its colours (any other has its own: src/client/skins.ts). */
  paint: Record<string, SkinColors>;
  /** The last colours made by hand, to paint the other skins with; null: none so far. */
  mine: SkinColors | null;
  /** Game mode, online and in the training. */
  mode: RoomMode;
  // Offline training: the map of Deathmatch / Team Deathmatch, and the one of Capture the Flag
  map: string;
  ctfMap: string;
  bots: number;
  skill: number;
  /** Every sound off (the panel's main switch); the channels keep their own volume and mute. */
  muted: boolean;
  // Sound, 0..100
  music: number;
  sfx: number;
  /** The map's sounds: rain, wind, lava. */
  ambient: number;
  musicMuted: boolean;
  sfxMuted: boolean;
  ambientMuted: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  name: '',
  skin: 'skin10',
  finishes: {},
  crown: 'auto',
  orbType: 'default',
  red: ownColors('skin10')[0],
  green: ownColors('skin10')[1],
  blue: ownColors('skin10')[2],
  paint: {},
  mine: null,
  mode: 'dm',
  map: 'DM-Arena',
  ctfMap: 'CTF-Fort',
  bots: 5,
  skill: 0.5,
  muted: false,
  music: 70,
  sfx: 90,
  // The rain of the original was loud against everything else
  ambient: 50,
  musicMuted: false,
  sfxMuted: false,
  ambientMuted: false,
};

const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
export const isColors = (v: unknown): v is SkinColors => Array.isArray(v) && v.length === 3 && v.every(isHex);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/**
 * The Orbs' finishes as they came (this browser's settings, or the account's look): what is right in them. Saved before each
 * Orb had its own: the one finish there was, on the skin worn.
 */
export function cleanFinishes(from: Record<string, unknown>, skin: string): Settings['finishes'] {
  const all = from.finishes && typeof from.finishes === 'object' ? from.finishes : { [skin]: from.finish };
  return Object.fromEntries(Object.entries(all).filter((e): e is [string, Finish] => SKINS.includes(e[0]) && isFinish(e[1])));
}

/** The skin's colours as this player has it: painted, or its own. */
export const colorsOf = (s: Settings, skin: string): SkinColors => s.paint[skin] ?? ownColors(skin);

/** Puts a skin on, in the colours this player has it in. */
export function chooseSkin(s: Settings, skin: string): void {
  s.skin = skin;
  [s.red, s.green, s.blue] = colorsOf(s, skin);
}

/** Paints the skin worn; its own colours take the paint off. `byHand`: the colours are kept, to paint the others with (Settings.mine). */
export function paintSkin(s: Settings, colors: SkinColors, byHand = false): void {
  [s.red, s.green, s.blue] = colors;
  if (sameColors(colors, ownColors(s.skin))) delete s.paint[s.skin];
  else s.paint[s.skin] = colors;
  if (byHand) s.mine = colors;
}

/** An Orb from outside these settings (an account's, or this browser's from before the skins had their own colours): any other colours are its player's. */
export function adoptOrb(s: Settings, orb: Pick<Settings, 'skin' | 'red' | 'green' | 'blue'>): void {
  s.skin = liveSkin(orb.skin);
  const colors: SkinColors = [orb.red, orb.green, orb.blue];
  paintSkin(s, colors, !s.mine && !sameColors(colors, ownColors(s.skin)) && !PRESETS.some((p) => sameColors(p, colors)));
}

export function loadSettings(): Settings {
  const s: Settings = { ...DEFAULT_SETTINGS, paint: {}, finishes: {} };
  try {
    const saved = localStorage.getItem(KEY);
    if (localStorage.getItem(VETERAN_KEY) === null) localStorage.setItem(VETERAN_KEY, saved === null ? '0' : '1');
    // First visit: a random Orb (otherwise every new player is the same one), kept from now on
    if (saved === null) {
      chooseSkin(s, FREE_SKINS[Math.floor(Math.random() * FREE_SKINS.length)]);
      saveSettings(s);
      return s;
    }
    const raw = JSON.parse(saved) as Record<string, unknown>;
    // The name's rules (src/net/protocol.ts): saved before them, it may need cleaning
    if (typeof raw.name === 'string') {
      const name = cleanName(raw.name);
      s.name = isReservedName(name) ? '' : name;
    }
    if (typeof raw.skin === 'string' && SKINS.includes(raw.skin)) s.skin = liveSkin(raw.skin);
    s.finishes = cleanFinishes(raw, s.skin);
    if (isColors(raw.mine)) s.mine = raw.mine;
    if (raw.paint && typeof raw.paint === 'object') {
      for (const [skin, colors] of Object.entries(raw.paint)) if (SKINS.includes(skin) && isColors(colors)) s.paint[skin] = colors;
      chooseSkin(s, s.skin);
    } else adoptOrb(s, { skin: s.skin, red: isHex(raw.red) ? raw.red : s.red, green: isHex(raw.green) ? raw.green : s.green, blue: isHex(raw.blue) ? raw.blue : s.blue });
    if (raw.crown === 'auto' || raw.crown === 'none' || isCrownTier(raw.crown)) s.crown = raw.crown;
    if (isOrbType(raw.orbType)) s.orbType = raw.orbType;
    if (typeof raw.mode === 'string' && (ROOM_MODES as readonly string[]).includes(raw.mode)) s.mode = raw.mode as RoomMode;
    if (typeof raw.map === 'string') s.map = raw.map;
    if (typeof raw.ctfMap === 'string') s.ctfMap = raw.ctfMap;
    if (isNum(raw.bots)) s.bots = Math.max(0, Math.min(15, Math.round(raw.bots)));
    if (isNum(raw.skill)) s.skill = raw.skill;
    if (isNum(raw.music)) s.music = Math.max(0, Math.min(100, raw.music));
    if (isNum(raw.sfx)) s.sfx = Math.max(0, Math.min(100, raw.sfx));
    if (isNum(raw.ambient)) s.ambient = Math.max(0, Math.min(100, raw.ambient));
    if (typeof raw.musicMuted === 'boolean') s.musicMuted = raw.musicMuted;
    if (typeof raw.sfxMuted === 'boolean') s.sfxMuted = raw.sfxMuted;
    if (typeof raw.ambientMuted === 'boolean') s.ambientMuted = raw.ambientMuted;
    if (typeof raw.muted === 'boolean') s.muted = raw.muted;
    else if (s.musicMuted && s.sfxMuted && s.ambientMuted) {
      // Saved before the main switch existed, when "all off" muted the three channels
      s.muted = true;
      s.musicMuted = s.sfxMuted = s.ambientMuted = false;
    }
    if (s.name === 'Unnamed Babo') s.name = '';
  } catch {
    /* storage unavailable or corrupt: defaults */
  }
  return s;
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
}

export function skinInfo(s: Pick<Settings, 'skin' | 'red' | 'green' | 'blue'>, finish?: Finish): SkinInfo {
  return { skin: s.skin, redDecal: hexToRgb(s.red), greenDecal: hexToRgb(s.green), blueDecal: hexToRgb(s.blue), ...(finish && { finish }) };
}

/** This player's Orb as it is worn: the skin, its colours and the finish. */
export const wornLook = (s: Settings): SkinInfo => skinInfo(s, wornFinish(s));

/**
 * Every channel a little lower whatever its slider (Erick, 29/11/2026: the game too loud, the music more so): the effects
 * and the ambience about 2.5 dB down, the music about 5 dB; the sliders stay where they were.
 */
// (lower again on 30/11/2026, Erick: still a little blown out in the desktop program; it was music 0.56, the rest 0.75)
const OUTPUT_TRIM = { music: 0.5, sfx: 0.62, ambient: 0.65 };

/** Slider positions feel linear when the gain follows their square. */
export function applyAudioSettings(s: Settings): void {
  audio.setVolumes({
    muted: s.muted,
    music: (s.music / 100) ** 2 * OUTPUT_TRIM.music,
    sfx: (s.sfx / 100) ** 2 * OUTPUT_TRIM.sfx,
    ambient: (s.ambient / 100) ** 2 * OUTPUT_TRIM.ambient,
    musicMuted: s.musicMuted,
    sfxMuted: s.sfxMuted,
    ambientMuted: s.ambientMuted,
  });
}
