// The prepare screen (Erick, 05/12/2026; the canvas "Mad Orbs · Oficina e Tipos", board 1): PLAY opens it, and the run is
// chosen here, like a fighting game's select screen. The Orb type down the left, the Orb in the middle on its pedestal
// wearing the type's gear and holding the weapon, with the Power (it changes with the type and the weapon), and the weapon,
// the wave and PLAY on the right. The skin, the colours and the crown stay in the Collection. Only on the next screens
// (src/menu/nextUi.ts).
import { achieveProgress } from '../client/achievements';
import { ascensionOpen, heatOf, loadAscension } from '../client/ascension';
import { DEMO, DEMO_LAST_WAVE } from '../client/demo';
import { FINAL, bossKind, coreBossWave, loadWavesRecord, WAVES } from '../client/waves';
import { wavesPower } from '../client/wavesPower';
import { uiSound } from '../client/uiSounds';
import { weaponLook } from '../client/wavesPrize';
import { CHECKPOINT, MILESTONES, balance, buyType, checkpoints, lastCheckpoint, loadProgress, saveProgress, startWeapons, typeFullOnly } from '../client/wavesProgress';
import { bigNum, num, t } from '../i18n';
import { ORB_TYPES, ORB_TYPE_PRICE, type OrbType } from '../sim/orbTypes';
import { icon } from './icons';
import { crownSway, frontFor, turning, type OrbStudio } from './orbStudio';
import { AscensionModal } from './ascensionModal';
import { saveSettings, testUnlocked, typeOpen, wornCrown, wornLook, type Settings } from './settings';
import { WavesModal, coreIcon } from './wavesModal';

/** How far the little Orbs of the list are turned (half turns) to show what they wear: the turbines and the magnet are behind. */
const GEAR_TURN: Partial<Record<OrbType, number>> = { soldier: 0.1, runner: -0.78, bomber: -0.3, collector: -0.7 };

export class PrepareModal {
  private readonly root = document.createElement('div');
  private readonly big: HTMLCanvasElement;
  private type: OrbType = 'default';
  private weapon = 0;
  private wave = 1;
  private raf = 0;
  private spin = 0;
  private last = 0;

  private readonly asc = new AscensionModal();

  constructor(
    private readonly studio: OrbStudio,
    private readonly settings: Settings,
    /** PLAY: the run from `startWave` (its weapon and the type already saved). */
    private readonly onPlay: (startWave: number) => void,
    /** Customize the Orb (the Collection), then `back` to this screen as it was. */
    private readonly onCustomize: (back: () => void) => void,
  ) {
    this.root.id = 'prepModal';
    this.root.className = 'modal prep';
    this.root.hidden = true;
    this.root.innerHTML =
      `<div class="prep-card" role="dialog" aria-modal="true" aria-labelledby="prepTitle">` +
      `<header class="prep-head"><h2 id="prepTitle">${t('prep.title')}</h2><span class="prep-record"></span><span class="prep-cores"></span>` +
      `<button type="button" class="prep-x" data-close aria-label="${t('prep.back')}">${icon('x', 26)}</button></header>` +
      `<div class="prep-body">` +
      `<section class="prep-col"><h3>${t('prep.type')}</h3><div class="prep-types" role="radiogroup" aria-label="${t('prep.type')}"></div></section>` +
      `<section class="prep-stage"><div class="prep-power"><small>${t('workshop.power')}</small><b></b><span></span></div>` +
      `<canvas width="560" height="560" aria-hidden="true"></canvas><span class="prep-pedestal" aria-hidden="true"></span>` +
      `<h3 class="prep-name"></h3><p class="prep-bonus"></p><button type="button" class="prep-buy"></button>` +
      `<button type="button" class="prep-custom">${icon('palette', 18)}<span>${t('menu.customize')}</span></button></section>` +
      `<section class="prep-col right"><h3>${t('workshop.weapon')}</h3><div class="prep-weapons"></div>` +
      `<h3>${t('workshop.startWave')}</h3><div class="prep-wave"><button type="button" class="prep-arrow" data-step="-1" aria-label="${t('workshop.prevWave')}">${icon('chevron_left', 22)}</button>` +
      `<div><b></b><small></small></div><button type="button" class="prep-arrow" data-step="1" aria-label="${t('workshop.nextWave')}">${icon('chevron_right', 22)}</button></div>` +
      `<div class="prep-ascbox"><button type="button" class="prep-asc" aria-describedby="prepAscTip"></button>` +
      `<div class="prep-asctip" id="prepAscTip" role="tooltip"><b>${icon('flame', 16)}${t('asc.title')}</b><p>${t('asc.tip')}</p></div></div>` +
      `<button type="button" class="prep-play">${icon('play', 30)}<span><b>${t('steam.play')}</b><small></small></span></button>` +
      `<p class="prep-hint">${t('prep.enter')}</p></section>` +
      `</div></div>`;
    document.getElementById('orbModal')!.after(this.root);
    this.big = this.root.querySelector('canvas')!;
    this.root.querySelector('[data-close]')!.addEventListener('click', () => this.close());
    this.root.addEventListener('click', (e) => {
      const el = e.target as HTMLElement;
      if (el === this.root) return this.close();
      // (buttons only: the stage carries a data-type too, for its glow)
      const type = el.closest<HTMLElement>('button[data-type]')?.dataset.type as OrbType | undefined;
      if (type) return this.set({ type });
      const weapon = el.closest<HTMLElement>('[data-weapon]')?.dataset.weapon;
      if (weapon) return this.set({ weapon: Number(weapon) });
      const step = el.closest<HTMLElement>('[data-step]')?.dataset.step;
      if (step) return this.step(Number(step));
      if (el.closest('.prep-buy')) return this.buy();
      if (el.closest('.prep-asc')) {
        if (DEMO || !ascensionOpen(this.record(), testUnlocked())) return uiSound('deny');
        uiSound('select');
        return this.asc.open(() => this.render());
      }
      if (el.closest('.prep-play')) this.play();
      if (el.closest('.prep-custom')) {
        this.close();
        this.onCustomize(() => this.open(true));
      }
    });
    window.addEventListener('keydown', (e) => {
      if (this.root.hidden || e.repeat || this.asc.isOpen) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
      } else if (e.key === 'Enter' && !(document.activeElement as HTMLElement | null)?.closest('button')) {
        e.preventDefault();
        this.play();
      }
    });
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  /** `keep`: back from the Collection, with the choices made before it. */
  open(keep = false): void {
    if (!keep) {
      const choice = WavesModal.startChoice();
      this.type = typeOpen(this.settings.orbType) ? this.settings.orbType : 'default';
      this.weapon = choice.startWeapon;
      // (the highest checkpoint open, like the start screen)
      const open = checkpoints(this.record());
      this.wave = open.includes(choice.startWave) ? choice.startWave : open[open.length - 1];
    }
    this.root.hidden = false;
    this.render();
    void this.drawTypes();
    this.last = performance.now();
    const frame = (now: number) => {
      if (this.root.hidden) return;
      this.spin += Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      void this.drawBig();
      this.raf = requestAnimationFrame(frame);
    };
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(frame);
    // (never scrolling to it: a card too short for it showed without its title)
    this.root.querySelector<HTMLElement>('.prep-play')!.focus({ preventScroll: true });
  }

  close(): void {
    this.root.hidden = true;
    cancelAnimationFrame(this.raf);
  }

  private record(): number {
    return loadWavesRecord()?.wave ?? 0;
  }

  private set(change: { type?: OrbType; weapon?: number }): void {
    if (change.type) this.type = change.type;
    if (change.weapon !== undefined) this.weapon = change.weapon;
    this.remember();
    this.render();
  }

  private step(d: number): void {
    const open = checkpoints(this.record());
    const to = open[Math.max(0, open.indexOf(this.wave)) + d];
    if (to !== undefined) this.wave = to;
    this.remember();
    this.render();
  }

  /**
   * The choices kept as they're made (Erick: the screen has to remember the weapon and the type chosen, on the site and on
   * Steam): until then only PLAY saved them, and closing the screen lost them. The settings and the Waves' progress are the
   * browser's storage, mirrored to the desktop program's save file.
   */
  private remember(): void {
    // (a type not bought yet is only looked at: the one worn stays)
    if (this.settings.orbType !== this.type && typeOpen(this.type)) {
      this.settings.orbType = this.type;
      saveSettings(this.settings);
    }
    const p = loadProgress();
    if (p.startWave !== this.wave || p.startWeapon !== this.weapon) saveProgress({ ...p, startWave: this.wave, startWeapon: this.weapon });
    // (the start screen's Power and PLAY line follow: src/menu/steamMenu.ts)
    window.dispatchEvent(new Event('madorbs:runchoice'));
  }

  /** Buys the type looked at (06/12/2026: the types are bought with Cores) and wears it. */
  private buy(): void {
    // (the menu's sounds: a type it can't buy yet thuds, a bought one is an unlock)
    if (!buyType(this.type)) return uiSound('deny');
    achieveProgress();
    uiSound('unlock');
    this.remember();
    this.render();
    // (the start screen's Cores follow, and the account keeps it)
    window.dispatchEvent(new Event('madorbs:runchoice'));
    window.dispatchEvent(new Event('madorbs:typebought'));
  }

  private play(): void {
    // (a type not the player's yet: no run with it, nor with another one behind its back; Erick)
    if (!typeOpen(this.type)) return;
    this.remember();
    this.close();
    this.onPlay(this.wave);
  }

  private render(): void {
    const q = <T extends HTMLElement>(s: string) => this.root.querySelector<T>(s)!;
    const record = this.record();
    q('.prep-record').innerHTML = record ? `${t('prep.record')} <b>${num(record)}</b>` : '';
    // (the Núcleos, to see what a type costs against what one has; Erick)
    q('.prep-cores').innerHTML = `${coreIcon(22)}<b>${bigNum(balance(loadProgress()))}</b>`;
    q('.prep-cores').title = t('workshop.cores');
    // The types
    // (each with its bonus; one not bought yet with its price, or "Full game" in the demo)
    q('.prep-types').innerHTML = ORB_TYPES.map((type) => {
      const on = type === this.type;
      const open = typeOpen(type);
      const tag = open ? '' : typeFullOnly(type) ? `<em class="prep-tag full">${icon('lock', 12)}${t('demo.fullGame')}</em>` : `<em class="prep-tag">${coreIcon(14)}${bigNum(ORB_TYPE_PRICE[type])}</em>`;
      return (
        `<button type="button" role="radio" aria-checked="${on}" class="prep-type${on ? ' on' : ''}${open ? '' : ' locked'}" data-type="${type}">` +
        `<canvas width="216" height="216" data-pic="${type}" aria-hidden="true"></canvas>` +
        `<span><b>${t(`orb.type.${type}`)}</b><small class="${type !== 'default' ? 'good' : ''}">${t(`orb.type.${type}.hint` as 'orb.type.soldier.hint')}</small>${tag}</span></button>`
      );
    }).join('');
    void this.drawTypes();
    // The stage: the type looked at, its bonus, and to buy it when it isn't the player's yet
    const type = this.type;
    q('.prep-name').textContent = t(`orb.type.${type}`);
    const bonus = q('.prep-bonus');
    bonus.textContent = t(`orb.type.${type}.hint` as 'orb.type.soldier.hint');
    bonus.classList.toggle('good', type !== 'default');
    q('.prep-stage').dataset.type = type;
    const buy = q<HTMLButtonElement>('.prep-buy');
    const cores = balance(loadProgress());
    const price = ORB_TYPE_PRICE[type];
    buy.hidden = typeOpen(type);
    // (aria-disabled, not disabled: the click still comes, to thud)
    buy.setAttribute('aria-disabled', String(typeFullOnly(type) || cores < price));
    buy.classList.toggle('full', typeFullOnly(type));
    buy.innerHTML = typeFullOnly(type)
      ? `${icon('lock', 18)}<span>${t('demo.fullGame')}</span>`
      : `${icon('lockOpen', 18)}<span>${t('prep.unlock')}</span>${coreIcon(18)}<b>${bigNum(price)}</b>` +
        (cores < price ? `<small>${t('prep.need', { n: bigNum(price - cores) })}</small>` : '');
    // The Power: what the Workshop gives, then the weapon's and the type's share
    const lv = loadProgress().levels;
    const base = wavesPower(lv, startWeapons(0)[0]).power;
    const withWeapon = wavesPower(lv, this.weapon).power;
    const power = wavesPower(lv, this.weapon, type).power;
    q('.prep-power b').textContent = bigNum(power);
    const parts = [withWeapon > base ? t('prep.fromWeapon', { n: bigNum(withWeapon - base) }) : '', power > withWeapon ? t('prep.fromType', { n: bigNum(power - withWeapon) }) : ''].filter(Boolean);
    q('.prep-power span').textContent = parts.join(' · ');
    // The weapons: the ones the record opened, the others locked with the wave that opens them
    const all = [{ id: startWeapons(0)[0], at: 0 }, ...MILESTONES.flatMap((m) => ('weapon' in m ? [{ id: m.weapon, at: m.wave }] : []))];
    q('.prep-weapons').innerHTML = all
      .map((w) => {
        const look = weaponLook(w.id);
        const full = DEMO && w.at >= DEMO_LAST_WAVE;
        const locked = full || record < w.at;
        const on = !locked && w.id === this.weapon;
        return locked
          ? `<span class="prep-gun locked"><img src="${look.picture}" alt="" /><b>${icon('lock', 12)}${full ? t('demo.fullGame') : t('workshop.atWave', { n: w.at })}</b></span>`
          : `<button type="button" class="prep-gun${on ? ' on' : ''}" data-weapon="${w.id}" aria-pressed="${on}"><img src="${look.picture}" alt="" /><b>${look.name}</b></button>`;
      })
      .join('');
    // The wave
    const open = checkpoints(record);
    const at = Math.max(0, open.indexOf(this.wave));
    const [prev, next] = this.root.querySelectorAll<HTMLButtonElement>('[data-step]');
    prev.disabled = at === 0;
    next.disabled = at === open.length - 1;
    next.title = next.disabled && !lastCheckpoint(open) ? t('workshop.nextGoal', { n: open.length * CHECKPOINT }) : '';
    q('.prep-wave b').textContent = `${t('workshop.waveLabel')} ${num(this.wave)}`;
    const bossWave = Math.max(WAVES.bossEvery, Math.ceil(this.wave / WAVES.bossEvery) * WAVES.bossEvery);
    q('.prep-wave small').textContent = t('lobby.nextBoss', { name: !DEMO && (bossWave >= FINAL.wave || coreBossWave(bossWave)) ? t('final.coreName') : t(`boss.${bossKind(bossWave)}`), n: num(Math.min(bossWave, DEMO ? bossWave : FINAL.wave)) });
    // PLAY only with a type the player has (Erick: a locked one looked at mustn't seem playable)
    const mine = typeOpen(type);
    q<HTMLButtonElement>('.prep-play').disabled = !mine;
    // The Ascension (src/client/ascension.ts): open past wave 100, its level on the button and on PLAY
    const ascOpen = ascensionOpen(record, testUnlocked());
    const heat = ascOpen ? heatOf(loadAscension().pacts) : 0;
    const asc = this.root.querySelector<HTMLButtonElement>('.prep-asc');
    if (asc) {
      asc.classList.toggle('locked', !ascOpen);
      asc.classList.toggle('on', heat > 0);
      asc.innerHTML = ascOpen
        ? `${icon('flame', 22)}<span><b>${heat ? t('asc.level', { n: num(heat) }) : t('asc.title')}</b><small>${heat ? t('asc.cores', { n: num(heat * 10) }) : t('asc.none')}</small></span>${icon('chevron_right', 20)}`
        : `${icon('lock', 20)}<span><b>${t('asc.title')}</b><small>${t(DEMO ? 'asc.lockedDemo' : 'asc.locked')}</small></span>`;
    }
    q('.prep-play small').textContent = [`${t('workshop.waveLabel')} ${num(this.wave)}`, weaponLook(this.weapon).name, ...(type !== 'default' ? [t(`orb.type.${type}`)] : []), ...(heat ? [t('asc.level', { n: num(heat) })] : [])].join(' · ');
    const hint = q('.prep-hint');
    hint.textContent = mine ? t('prep.enter') : t('prep.typeLocked');
    hint.classList.toggle('warn', !mine);
  }

  /** Each type's little Orb: the player's skin and colours wearing its gear (the wider view, its canvas shown bigger: menu.css). */
  private async drawTypes(): Promise<void> {
    const info = wornLook(this.settings);
    const tex = await this.studio.texture(info);
    for (const c of this.root.querySelectorAll<HTMLCanvasElement>('canvas[data-pic]')) {
      const type = c.dataset.pic as OrbType;
      this.studio.drawStill(c, tex, frontFor(info.skin), null, crownSway(0) + (GEAR_TURN[type] ?? 0) * Math.PI, type, null, true);
    }
  }

  private async drawBig(): Promise<void> {
    const info = wornLook(this.settings);
    const tex = await this.studio.texture(info, true);
    // As many pixels as the screen shows (a scaled Windows desktop blurred and jagged a fixed canvas)
    const px = Math.round(this.big.clientWidth * Math.min(2, window.devicePixelRatio || 1));
    if (px > 0 && this.big.width !== px) this.big.width = this.big.height = px;
    this.studio.draw(this.big, tex, turning(info.skin, this.spin, 1.1), wornCrown(this.settings), crownSway(this.spin), this.type, this.weapon);
  }
}
