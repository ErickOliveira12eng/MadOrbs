// The crosshair's page, the same in its three places: the pause of a run (src/client/hud/weaponPicker.ts), the account
// window and the desktop program's Settings (src/menu/). Two cuts of the game itself, one as it is and one in the
// Darkness, with the crosshair chosen in them as big next to the Orbs as in a run; the mouse over them moves it as far as
// in the game. Beside or under them the shapes, the colours, the sizes and the aim line (Erick, 02/01/2027: the plain boxes
// of before looked poor next to the other screens). Styled in src/menu/menu.css (.xh-*), the pause's card in hud.css.
import { t } from '../i18n';
import { versioned } from '../sim/assetVersion';
import {
  CROSSHAIR_COLORS,
  CROSSHAIR_SHAPES,
  CROSSHAIR_SIZES,
  DEFAULT_CROSSHAIR,
  crosshair,
  crosshairShapes,
  defaultCrosshair,
  setCrosshair,
  type Crosshair,
  type CrosshairColor,
  type CrosshairShape,
  type CrosshairSize,
} from './crosshair';
import { mouseSensitivity } from './mouse';

/** The picture (tools/make-aim-scene.mjs, which prints these), in the HUD's pixels: where our Orb and the enemy are in it. */
const SCENE = { src: '/menu/aim-scene.webp', w: 480, h: 226, me: [92, 158], foe: [368, 74], cell: 96.7 } as const;
/** Where the crosshair rests: on the open floor, just short of the enemy. */
const REST: readonly [number, number] = [298, 95];

/** The aim line's ends in the scene, as in the game (ClientGame.aimLine): past our gun, no farther than the enemy. */
function aimEnds(x: number, y: number): [number, number, number, number] | null {
  const [mx, my] = SCENE.me;
  const far = Math.hypot(x - mx, y - my);
  const start = 0.55 * SCENE.cell;
  if (far < start + 0.2 * SCENE.cell) return null;
  const ux = (x - mx) / far;
  const uy = (y - my) / far;
  const dx = SCENE.foe[0] - mx;
  const dy = SCENE.foe[1] - my;
  const along = dx * ux + dy * uy;
  const off = Math.abs(dx * uy - dy * ux);
  const r = 0.25 * SCENE.cell;
  const end = along > 0 && off < r ? Math.min(far, along - Math.sqrt(r * r - off * off)) : far;
  return [mx + ux * start, my + uy * start, mx + ux * end, my + uy * end];
}

const ENDS = ['x1', 'y1', 'x2', 'y2'];
let shades = 0;

/** One cut of the game; `dark`: in the Darkness, lit round our Orb (the line under it, as in the game). */
function scene(dark: boolean): string {
  const { w, h, me } = SCENE;
  const ends = aimEnds(...REST) ?? [0, 0, 0, 0];
  const line = (cls: string) => `<line class="${cls}" ${ENDS.map((k, i) => `${k}="${ends[i].toFixed(1)}"`).join(' ')}/>`;
  // (each shade with an id of its own: two pages at once, one of them hidden, and the other's would not be drawn)
  const id = `xhShade${++shades}`;
  const shade = dark
    ? `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${me[0]}" cy="${me[1]}" r="330"><stop offset=".2" stop-color="#020308" stop-opacity=".2"/><stop offset="1" stop-color="#020308" stop-opacity=".9"/></radialGradient>` +
      `<rect width="${w}" height="${h}" fill="url(#${id})"/>`
    : '';
  return (
    `<div class="xh-scene"><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">` +
    `<image href="${versioned(SCENE.src)}" width="${w}" height="${h}"/><g class="xh-aim">${line('u')}${line('c')}</g>${shade}` +
    `<g class="xh-at" transform="translate(${REST.join(' ')})"><g class="xh-look"></g></g></svg></div>`
  );
}

const CHECK =
  '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

/**
 * The page's two parts, the scenes (`.xh-prev`, `head` over them) and the choices (`.xh-opts`, `more` under them), for an
 * element with the class `xh-body`. setupCrosshairPicker on that element, or one around it, gives the buttons their work.
 */
export function crosshairPicker(head = '', more = ''): string {
  const button = (cls: string, act: string, v: string, label: string, inner: string, extra = '') =>
    `<button type="button" class="${cls}" data-act="${act}" data-v="${v}" aria-label="${label}"${extra}>${inner}</button>`;
  const shapes = CROSSHAIR_SHAPES.map((shape) => {
    const name = t(`xhair.s.${shape}`);
    return button('xh-shape', 'xshape', shape, name, `<svg viewBox="-20 -20 40 40" aria-hidden="true"></svg><span>${name}</span>`);
  }).join('');
  const colours = (Object.keys(CROSSHAIR_COLORS) as CrosshairColor[])
    .map((color) => button('xh-color', 'xcolor', color, t(`xhair.c.${color}`), CHECK, ` title="${t(`xhair.c.${color}`)}" style="--c:${CROSSHAIR_COLORS[color]}"`))
    .join('');
  const sizes = (Object.keys(CROSSHAIR_SIZES) as CrosshairSize[]).map((size) => button('', 'xsize', size, t(`xhair.z.${size}`), t(`xhair.z.${size}`))).join('');
  const lines = (['on', 'off'] as const).map((v) => button('', 'xline', v, t(`xhair.l.${v}`), t(`xhair.l.${v}`))).join('');
  const set = (label: string, inner: string, side = '') => `<div class="xh-set"><div class="xh-label"><span>${label}</span>${side}</div>${inner}</div>`;
  const page =
    `<div class="xh-prev">${head}${scene(false)}${scene(true)}<p class="xh-hint">${t('settings.tryHere')}</p></div><div class="xh-opts">` +
    set(t('xhair.shape'), `<div class="xh-shapes">${shapes}</div>`, button('xh-reset', 'xreset', 'all', t('settings.reset'), t('settings.reset'))) +
    set(t('xhair.color'), `<div class="xh-colors">${colours}</div>`) +
    `<div class="xh-two">${set(t('xhair.size'), `<div class="xh-seg">${sizes}</div>`)}${set(t('xhair.line'), `<div class="xh-seg">${lines}</div>`)}</div>${more}</div>`;
  // (built with the choice already in it)
  const box = document.createElement('div');
  box.innerHTML = page;
  showChoice(box);
  return box.innerHTML;
}

/** The choice shown on a page already there, nothing built again: the scenes would blink, and a pad's focus be lost. */
function showChoice(root: ParentNode): void {
  const c = crosshair();
  const colour = CROSSHAIR_COLORS[c.color];
  const now: Record<string, string> = { xshape: c.shape, xcolor: c.color, xsize: c.size, xline: c.line ? 'on' : 'off' };
  for (const b of root.querySelectorAll<HTMLElement>('[data-act^="x"][data-v]')) {
    if (b.dataset.act === 'xreset') {
      b.hidden = defaultCrosshair();
      continue;
    }
    const on = now[b.dataset.act!] === b.dataset.v;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    // (every shape in the colour chosen)
    if (b.dataset.act === 'xshape') b.querySelector('svg')!.innerHTML = crosshairShapes({ ...c, shape: b.dataset.v as CrosshairShape });
  }
  for (const look of root.querySelectorAll('.xh-look')) {
    look.setAttribute('transform', `scale(${CROSSHAIR_SIZES[c.size]})`);
    look.innerHTML = crosshairShapes(c);
  }
  for (const aim of root.querySelectorAll<SVGGElement>('.xh-aim')) {
    aim.toggleAttribute('data-off', !c.line);
    aim.style.setProperty('--c', colour);
  }
}

/** A click on one of the page's buttons: the choice kept (true), else nothing (false). */
function pick(b: HTMLElement): boolean {
  const v = b.dataset.v ?? '';
  const change: Partial<Crosshair> | null =
    b.dataset.act === 'xshape' && CROSSHAIR_SHAPES.includes(v as CrosshairShape)
      ? { shape: v as CrosshairShape }
      : b.dataset.act === 'xcolor' && v in CROSSHAIR_COLORS
        ? { color: v as CrosshairColor }
        : b.dataset.act === 'xsize' && v in CROSSHAIR_SIZES
          ? { size: v as CrosshairSize }
          : b.dataset.act === 'xline'
            ? { line: v === 'on' }
            : b.dataset.act === 'xreset'
              ? DEFAULT_CROSSHAIR
              : null;
  if (change) setCrosshair(change);
  return change !== null;
}

/** Once for an element where crosshairPicker's page comes and goes: its buttons, and the mouse over its scenes. */
export function setupCrosshairPicker(root: HTMLElement): void {
  root.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-act^="x"][data-v]');
    if (b && pick(b)) showChoice(root);
  });
  // The crosshair of the scene under the mouse goes as far as in the game for each move of it, the aim line with it
  let live: Element | null = null;
  let x = 0;
  let y = 0;
  const put = (box: Element, px: number, py: number) => {
    box.querySelector('.xh-at')?.setAttribute('transform', `translate(${px.toFixed(1)} ${py.toFixed(1)})`);
    const ends = aimEnds(px, py);
    const aim = box.querySelector<SVGGElement>('.xh-aim');
    if (!aim) return;
    aim.style.visibility = ends ? '' : 'hidden';
    if (ends) for (const line of aim.children) ENDS.forEach((k, i) => line.setAttribute(k, ends[i].toFixed(1)));
  };
  const leave = () => {
    if (live) put(live, ...REST);
    live = null;
  };
  root.addEventListener('pointermove', (e) => {
    const box = (e.target as Element).closest('.xh-scene');
    if (!box) return leave();
    const r = box.getBoundingClientRect();
    // (the picture covers the box: its scale, and what is cut off it)
    const k = Math.max(r.width / SCENE.w, r.height / SCENE.h);
    const cx = (SCENE.w - r.width / k) / 2;
    const cy = (SCENE.h - r.height / k) / 2;
    if (box !== live) {
      leave();
      live = box;
      x = (e.clientX - r.left) / k + cx;
      y = (e.clientY - r.top) / k + cy;
    } else {
      const s = mouseSensitivity() / k;
      x = Math.max(cx, Math.min(SCENE.w - cx, x + e.movementX * s));
      y = Math.max(cy, Math.min(SCENE.h - cy, y + e.movementY * s));
    }
    put(box, x, y);
  });
  root.addEventListener('pointerleave', leave);
}
