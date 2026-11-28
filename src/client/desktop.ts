// The desktop program (desktop/main.cjs, for Steam, 25/11/2026): the same page, with window.madorbsDesktop from its
// preload (desktop/preload.cjs). On it the page is marked html.desktop (src/main.ts): no sign-in, footer, profiles nor
// cookie notice; Settings and Quit in the start screen's menu (src/menu/settingsModal.ts).

export interface DesktopWindow {
  fullscreen: boolean;
  size: [number, number];
  sizes: [number, number][];
}

export interface DesktopApi {
  version: string;
  window(): DesktopWindow;
  setFullscreen(on: boolean): void;
  setSize(width: number, height: number): void;
  save(): void;
  quit(): void;
  /** A message to the Steam helper (steam-helper/, through desktop/main.cjs): src/client/steam.ts. */
  steam?(op: string, args?: Record<string, unknown>): Promise<unknown>;
}

/** The program's bridge, or undefined in a browser. */
export const desktopApi: DesktopApi | undefined =
  typeof window === 'undefined' ? undefined : (window as unknown as { madorbsDesktop?: DesktopApi }).madorbsDesktop;

/** Running in the desktop program. */
export const desktop = !!desktopApi;
