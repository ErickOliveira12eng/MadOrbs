// The account window: signed out, what an account gives and Google's button; signed in, the
// name, the player ID, sign out and delete the account. The stats have their own window (statsModal.ts). For
// everyone, the crosshair's look (src/client/crosshair.ts, the same choices as the Esc menu).
import { clickAt } from '../client/chest/band';
import { crosshairPicker, pickCrosshair } from '../client/crosshair';
import { DEMO_BUILD, FULL_GAME_TEST_KEY } from '../client/demo';
import { desktop } from '../client/desktop';
import { t } from '../i18n';
import { MAX_NAME_LENGTH, cleanName, isReservedName, limitNameInput } from '../net/protocol';
import type { Account, SaveError } from './account';
import { openTrialChest } from './chest';
import type { OrbStudio } from './orbStudio';
import { wornCrown, wornLook, type Settings } from './settings';

const DEBUG_ZOOM_KEY = 'madorbs.debugZoom';
/** The testers' switch: every Orb style and crown open (settings.setTestUnlock). */
const DEBUG_UNLOCK_KEY = 'madorbs.debugUnlock';
/** The testers' switch: the original movement and recoil in the offline modes (CLASSIC_HANDLING), to compare. */
const DEBUG_CLASSIC_MOVE_KEY = 'madorbs.debugClassicMove';
/** The testers' switch: the movement, walls, guns and explosives of before the rewrite in the offline modes, to compare. */
// (its own key since 03/12/2026: 'madorbs.debugNextSim' was the box "the new simulation" of 27/11/2026, so a browser that had
// ticked that one played the code of before from the next day on, without knowing; Erick found it by Bouncing Bullets)
const DEBUG_NEXT_SIM_KEY = 'madorbs.debugOldSim';
/** The testers' switch: Mad Orbs' own sound effects (28/11/2026) in place of the original ones (src/client/audio). */
const DEBUG_NEW_SOUNDS_KEY = 'madorbs.debugNewSounds';
const DEBUG_NEW_CARDS_KEY = 'madorbs.debugNewCards';

function flagOn(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function setFlag(key: string, on: boolean): void {
  try {
    if (on) localStorage.setItem(key, '1');
    else localStorage.removeItem(key);
  } catch {
    /* storage unavailable */
  }
}

/** The debug zoom was turned on in this browser (the game uses it only for the accounts allowed). */
export const debugZoomOn = (): boolean => flagOn(DEBUG_ZOOM_KEY);

/** The original movement and recoil were asked for in this browser (the game uses it only offline, for the accounts allowed). */
export const debugClassicMoveOn = (): boolean => flagOn(DEBUG_CLASSIC_MOVE_KEY);

/** The simulation of before was asked for in this browser (offline only, for the accounts allowed). */
export const debugNextSimOn = (): boolean => flagOn(DEBUG_NEXT_SIM_KEY);

/** The new sound effects were asked for in this browser (the server hands them to the accounts allowed only). */
export const debugNewSoundsOn = (): boolean => flagOn(DEBUG_NEW_SOUNDS_KEY);

/** The cards being tried (the Turret, the Mine Layer, the Storm) were asked for in this browser (the Waves, for the accounts allowed). */
export const debugNewCardsOn = (): boolean => flagOn(DEBUG_NEW_CARDS_KEY);

/** Every style and crown open: the box ticked, on an account the server allows (the menu redraws on a change). */
export const debugUnlockOn = (allowed: boolean): boolean => allowed && flagOn(DEBUG_UNLOCK_KEY);


const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export class AccountModal {
  private readonly root = $('accountModal');
  private readonly nameInput = $<HTMLInputElement>('accountNameInput');
  private googleShown = false;
  private deleteArmed = 0;

  constructor(
    private readonly account: Account,
    private readonly settings: Settings,
    private readonly studio: OrbStudio,
    /** The name the player typed on the start screen changed with the account's. */
    private readonly onName: (name: string) => void,
    /** The testers' "everything open" box changed. */
    onTestUnlock: () => void,
  ) {
    for (const el of this.root.querySelectorAll('[data-close]')) el.addEventListener('click', () => this.close());
    this.root.addEventListener('pointerdown', (e) => {
      if (e.target === this.root) this.close();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen) this.close();
    });

    // At most MAX_NAME_LENGTH characters (an emoji is one: the maxlength counts UTF-16 units)
    this.nameInput.maxLength = MAX_NAME_LENGTH * 2;
    this.nameInput.addEventListener('input', () => {
      const typed = limitNameInput(this.nameInput.value);
      if (typed !== this.nameInput.value) this.nameInput.value = typed;
    });
    $<HTMLFormElement>('accountNameForm').addEventListener('submit', (e) => {
      e.preventDefault();
      void this.saveName(this.nameInput.value);
    });
    $('accountSignOut').addEventListener('click', () => void this.signOut());
    // The debug zoom (only the accounts the server allows see it): remembered in this browser
    // Testers: the waves' or the campaign's progress back to nothing, here and in the account
    $('accountDebugReset').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-reset]');
      if (!b) return;
      const what = b.dataset.reset === 'campaign' ? 'campaign' : 'waves';
      if (!confirm(t(what === 'waves' ? 'account.resetWavesConfirm' : 'account.resetCampaignConfirm'))) return;
      b.disabled = true;
      void this.account.resetProgress(what).then((err) => {
        b.disabled = false;
        if (err) {
          this.showError(t('account.resetFailed', { reason: err }));
          return;
        }
        try {
          for (const key of what === 'waves' ? ['madorbs.waves', 'madorbs.wavesProgress'] : ['madorbs.campaign']) localStorage.removeItem(key);
        } catch {
          /* storage unavailable */
        }
        location.reload();
      });
    });
    $('debugChest').addEventListener('click', (e) => void openTrialChest(this.settings, clickAt(e)));
    for (const [id, key] of [['debugZoomInput', DEBUG_ZOOM_KEY], ['debugUnlockInput', DEBUG_UNLOCK_KEY], ['debugMoveInput', DEBUG_CLASSIC_MOVE_KEY], ['debugNextInput', DEBUG_NEXT_SIM_KEY], ['debugSoundsInput', DEBUG_NEW_SOUNDS_KEY], ['debugCardsInput', DEBUG_NEW_CARDS_KEY]] as const) {
      const box = $<HTMLInputElement>(id);
      box.checked = flagOn(key);
      box.addEventListener('change', () => {
        setFlag(key, box.checked);
        if (key === DEBUG_UNLOCK_KEY) onTestUnlock();
      });
    }
    // The full game on the site (src/client/demo.ts): the build is read once, so the page reloads
    {
      const box = $<HTMLInputElement>('debugFullInput');
      box.checked = flagOn(FULL_GAME_TEST_KEY);
      box.addEventListener('change', () => {
        setFlag(FULL_GAME_TEST_KEY, box.checked);
        location.reload();
      });
    }
    $('accountDelete').addEventListener('click', () => void this.deleteAccount());
    $('accountXhair').addEventListener('click', (e) => {
      if (pickCrosshair(e.target)) $('accountXhair').innerHTML = crosshairPicker();
    });
    account.onChange(() => this.render());
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(): void {
    this.root.hidden = false;
    this.showError('');
    this.showNameMessage('');
    this.render();
  }

  close(): void {
    this.root.hidden = true;
    this.disarmDelete();
  }

  /** Saves the account's name; `quiet` leaves no message when it works (at sign-in). */
  async saveName(raw: string, quiet = false): Promise<SaveError | null> {
    const name = cleanName(raw);
    if (!name) return 'invalid';
    if (isReservedName(name)) {
      this.showNameMessage(t('name.reserved'), true);
      return 'invalid';
    }
    if (name === this.account.profile?.name) return null;
    const err = await this.account.saveName(name);
    if (err) this.showNameMessage(t(err === 'taken' ? 'account.taken' : err === 'invalid' ? 'account.invalid' : 'account.error'), true);
    else {
      this.onName(name);
      if (!quiet) this.showNameMessage(t('account.saved'));
    }
    return err;
  }

  private render(): void {
    const signedIn = this.account.signedIn;
    $('accountOut').hidden = signedIn;
    $('accountIn').hidden = !signedIn;
    if (!this.isOpen) return;
    $('accountXhair').innerHTML = crosshairPicker();
    if (!signedIn) {
      this.showGoogle();
      return;
    }
    const p = this.account.profile;
    $('accountName').textContent = p?.name ?? t('account.pickName');
    $('accountTag').textContent = p ? `#${p.tag}` : '';
    $('accountEmail').textContent = this.account.email;
    $('accountDebugZoom').hidden = !this.account.debugTools.zoom;
    $('accountDebugUnlock').hidden = !this.account.debugTools.zoom;
    $('accountDebugMove').hidden = !this.account.debugTools.zoom;
    $('accountDebugNext').hidden = !this.account.debugTools.zoom;
    $('accountDebugSounds').hidden = !this.account.debugTools.zoom;
    $('accountDebugCards').hidden = !this.account.debugTools.zoom;
    $('accountDebugFull').hidden = !this.account.debugTools.zoom || !DEMO_BUILD || !!desktop;
    $('accountDebugReset').hidden = !this.account.debugTools.zoom;
    if (document.activeElement !== this.nameInput) this.nameInput.value = p?.name ?? this.settings.name;
    void this.studio.picture(wornLook(this.settings), 144, undefined, true, wornCrown(this.settings)).then((src) => ($<HTMLImageElement>('accountOrb').src = src));
  }

  /** Google's button, drawn once per page (its script loads the first time). */
  private showGoogle(): void {
    if (this.googleShown) return;
    this.googleShown = true;
    const box = $('googleButton');
    box.textContent = t('menu.loading');
    this.account
      .renderGoogleButton(
        box,
        (e) => this.showError(t('account.signInFailed', { reason: (e as Error).message ?? String(e) })),
        () => void this.afterSignIn(),
      )
      .catch(() => {
        this.googleShown = false;
        box.textContent = '';
        this.showError(t('account.googleFailed'));
      });
  }

  /** A new account takes the name typed on the start screen. */
  private async afterSignIn(): Promise<void> {
    this.showError('');
    const p = this.account.profile;
    if (!p) return;
    if (p.name) {
      this.onName(p.name);
      return;
    }
    if (this.settings.name && !(await this.saveName(this.settings.name, true))) return;
    this.showNameMessage(t('account.pickName'));
    this.nameInput.focus();
  }

  /** Signs out; says so when something couldn't be saved first (the progress then stays in this browser: Account.signOut). */
  private async signOut(): Promise<void> {
    const button = $<HTMLButtonElement>('accountSignOut');
    button.disabled = true;
    const saved = await this.account.signOut().finally(() => (button.disabled = false));
    if (saved) this.showError('');
    else this.showNotice(t('account.keptHere'));
  }

  private async deleteAccount(): Promise<void> {
    if (!this.deleteArmed) {
      // A second click within 5 s deletes for good
      $('accountDeleteText').textContent = t('account.deleteConfirm');
      this.deleteArmed = window.setTimeout(() => this.disarmDelete(), 5000);
      return;
    }
    this.disarmDelete();
    try {
      await this.account.deleteAccount();
      this.showError('');
      this.showNameMessage('');
      $('accountDeleteText').textContent = t('account.delete');
      this.showNotice(t('account.deleted'));
    } catch (e) {
      console.warn('[account] delete failed', e);
      this.showError(t('account.error'));
    }
  }

  private disarmDelete(): void {
    clearTimeout(this.deleteArmed);
    this.deleteArmed = 0;
    $('accountDeleteText').textContent = t('account.delete');
  }

  private showError(text: string): void {
    const box = $('accountError');
    box.classList.remove('notice');
    box.textContent = text;
    box.hidden = !text;
  }

  private showNotice(text: string): void {
    this.showError(text);
    $('accountError').classList.add('notice');
  }

  private showNameMessage(text: string, error = false): void {
    const box = $('accountNameMsg');
    box.textContent = text;
    box.hidden = !text;
    box.classList.toggle('error', error);
  }
}

