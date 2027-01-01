// Sounds used by the game logic (GameVar::loadSounds, Client.cpp). Effect sounds (impacts,
// explosions, casings...) are loaded by src/client/fx.
import { audio, type SoundHandle } from './audio/audio';
import { weaponDefs } from '../sim/gameVar';

const S = (name: string) => audio.load(`/assets/sounds/${name}`);

export interface GameSounds {
  weapon: SoundHandle[];
  hit: SoundHandle[];
  baboCreve: SoundHandle[];
  hitConfirm: SoundHandle;
  equip: SoundHandle;
  lifePack: SoundHandle;
  grenadeRebond: SoundHandle;
  cocktailMolotov: SoundHandle;
  overHeat: SoundHandle;
  photonStart: SoundHandle;
  shotgunReload: SoundHandle;
  siren: SoundHandle;
  /** The low-life heartbeat (audio.setDanger): four beats to loop. */
  heartbeat: SoundHandle;
  /** The Waves' tech crate is attacked, or about to break (POD). */
  alert: SoundHandle;
  chat: SoundHandle;
  button: SoundHandle;
  /** CTF (Game.cpp sfx_fcapture / sfx_ecapture / sfx_return): our team / the enemy took a flag, a flag went home. */
  flagTookFriend: SoundHandle;
  flagTookEnemy: SoundHandle;
  flagReturn: SoundHandle;
  /** The cheering of the team that scored (sfx_win = red, sfx_loose = blue). */
  cheer: [blue: SoundHandle, red: SoundHandle];
  menuMusic: string;
  gameMusic: string;
}

/**
 * The menu's music, apart from the rest: the start page plays it without loading the game's sounds (gameSounds loads
 * them all, ~3 MB of WAV that every visitor of the start page downloaded until 20/10/2026, the crawlers too).
 */
export const MENU_MUSIC = '/assets/sounds/Menu.ogg';

/** Two notes falling, each ringing out: [pitch (Hz), from, to (seconds)]. */
const ALERT = [[880, 0, 0.17], [622, 0.17, 0.5]] as const;
const alertWave = (t: number): number => {
  const [pitch, from, to] = t < ALERT[0][2] ? ALERT[0] : ALERT[1];
  const u = t - from;
  const level = 0.5 * Math.min(1, u / 0.006) * Math.min(1, (to - t) / 0.02) * Math.exp(-5 * u);
  return level * [1, 0.32, 0.16].reduce((sum, k, i) => sum + k * Math.sin(2 * Math.PI * pitch * (i + 1) * u), 0);
};

let sounds: GameSounds | null = null;

export function gameSounds(): GameSounds {
  if (sounds) return sounds;
  const weapon: SoundHandle[] = [];
  for (const d of weaponDefs) if (d) weapon[d.id] = audio.load(`/assets/${d.sound.replace(/^main\//, '')}`);
  sounds = {
    weapon,
    hit: [S('hit1.wav'), S('hit2.wav')],
    baboCreve: [S('BaboCreve1.wav'), S('BaboCreve2.wav'), S('BaboCreve3.wav')],
    hitConfirm: S('hit.wav'),
    equip: S('equip.wav'),
    lifePack: S('LifePack.wav'),
    grenadeRebond: S('GrenadeRebond.wav'),
    cocktailMolotov: S('cocktailmolotov.wav'),
    overHeat: S('overHeat.wav'),
    photonStart: S('PhotonStart.wav'),
    shotgunReload: S('shotgunReload.wav'),
    siren: S('Siren.WAV'),
    heartbeat: S('Heartbeat.wav'),
    alert: audio.make('alert', 0.5, alertWave),
    chat: S('Chat.wav'),
    button: S('Button.wav'),
    flagTookFriend: S('ftook.wav'),
    flagTookEnemy: S('etook.wav'),
    flagReturn: S('return.wav'),
    cheer: [S('cheerBlueTeam.wav'), S('cheerRedTeam.wav')],
    menuMusic: MENU_MUSIC,
    gameMusic: '/assets/sounds/Music.ogg',
  };
  return sounds;
}
