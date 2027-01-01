// Who opens a chest (src/client/chest/): the player's own, from the band over PLAY or at a run's end, what comes out of it
// kept here and in the account; and a trial one for the testers, every outcome in turn and nothing kept.
import { track } from '../client/analytics';
import { openChest, type At } from '../client/chest/band';
import { CHEST_CORES, CHEST_SHOWS, chestState, loadChest, nextDraw, takeCores, takePrize, type ChestDraw } from '../client/chest/rules';
import { loadWavesRecord } from '../client/waves';
import { addCores } from '../client/wavesProgress';
import type { Account } from './account';
import { availableSkins, chooseFinish, chooseSkin, wornLook, type Settings } from './settings';

/** The player's next chest. `worn`: the Orb won was put on. Resolves when its window closes. */
export function openOwnChest(settings: Settings, account: Account, worn: () => void, at?: At): Promise<void> {
  const next = () => {
    const { number, ready } = chestState(loadChest());
    return { number, ready: ready > 0 };
  };
  return openChest({
    me: wornLook(settings),
    at,
    next,
    draw: () => nextDraw(availableSkins(false), loadWavesRecord()?.wave ?? 0),
    take(skin) {
      const { number } = next();
      const finish = loadChest().draw?.finish;
      if (!(skin ? takePrize(skin) : takeCores())) return false;
      track('chest_open', { number, finish: skin ? finish! : 'cores' });
      if (!skin) {
        addCores(CHEST_CORES);
        void account.saveWavesProgress();
      }
      void account.saveChest();
      return true;
    },
    wear(skin, finish) {
      chooseSkin(settings, skin);
      chooseFinish(settings, finish);
      worn();
    },
  });
}

/** The testers' trial chest: neon, gold, chrome and the Cores, again and again; nothing is kept and nothing is worn. */
export function openTrialChest(settings: Settings, at?: At): Promise<void> {
  const outcomes = ['neon', 'gold', 'chrome', null] as const;
  let opened = 0;
  return openChest({
    me: wornLook(settings),
    at,
    next: () => ({ number: opened + 1, ready: true }),
    draw(): ChestDraw | null {
      const finish = outcomes[opened % outcomes.length];
      return finish && { finish, skins: availableSkins(true).sort(() => Math.random() - 0.5).slice(0, CHEST_SHOWS) };
    },
    take: () => !!++opened,
    wear: () => undefined,
  });
}
