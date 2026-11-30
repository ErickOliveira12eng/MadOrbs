// The Waves' tips (Erick, 29/11/2026): one at a time, on the death screen, on the pause and on the start screen; never
// the same twice in a row. The texts are tip.1 ... tip.N in the dictionaries (src/i18n/).
import { t } from '../i18n';

export const TIP_COUNT = 13;
let last = -1;

/** A tip, not the one shown last. */
export function pickTip(): string {
  let i = Math.floor(Math.random() * TIP_COUNT);
  if (i === last) i = (i + 1) % TIP_COUNT;
  last = i;
  return t(`tip.${i + 1}` as Parameters<typeof t>[0]);
}

/** A tip as a line: the light bulb, "Tip" and the text (the classes are each screen's). */
export function tipLine(text: string, cls: string): string {
  return `<p class="${cls}"><b>${t('tip.label')}</b>${text}</p>`;
}
