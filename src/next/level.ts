// Mad Orbs' own level (28/11/2026, the rewrite's core): what a map is to the game, and a file format of our own for it.
// Nothing here imports src/sim. A level is a grid of cells, each open floor or a wall with a height (in cells), a dirt
// amount at each grid corner (how much the floor's second texture shows), a theme (the floor and wall textures), the
// spawn points and, for capture the flag, the two flag bases.
//
// Our file (".mol", Mad Orbs Level): little endian, laid out to compress well (each kind of data in its own run):
//   "MOL1"                      4 bytes, the mark and the format's version
//   width, height               uint16 each
//   theme                       uint8
//   author                      uint8 length + that many UTF-8 bytes
//   cells                       width * height bytes: 0 = floor, 1..127 = a wall that tall
//   dirt                        width * height bytes: the corner's dirt, 0..255
//   spawns                      uint16 count, then float32 x, y each
//   bases                       uint8 count (0 or 2: blue, red), then float32 x, y each
//
// And the reader of the maps the game ships today (".bvm", the 2006 game's format: what is where in those files was
// measured on them, tools/test-level.ts; we read only what a level needs).

export interface Point {
  x: number;
  y: number;
}

export class Level {
  readonly width: number;
  readonly height: number;
  /** Row by row: 0 = floor, 1..127 = a wall that many cells tall. */
  readonly walls: Uint8Array;
  /** The dirt at each grid corner (x, y), 0..1 (the corner below and left of cell x, y). */
  readonly dirt: Float32Array;
  theme = 0;
  author = '';
  spawns: Point[] = [];
  /** The flag bases [blue, red], or none. */
  bases: [Point, Point] | null = null;

  constructor(width: number, height: number) {
    if (!(width > 0 && height > 0 && width < 65536 && height < 65536)) throw new Error(`level: bad size ${width}x${height}`);
    this.width = width;
    this.height = height;
    this.walls = new Uint8Array(width * height);
    this.dirt = new Float32Array(width * height);
  }

  inside(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  /** A wall, or outside the level. */
  solid(x: number, y: number): boolean {
    return !this.inside(x, y) || this.walls[y * this.width + x] > 0;
  }

  /** How tall the cell's wall is (0: floor; outside: as tall as can be). */
  wallHeight(x: number, y: number): number {
    return this.inside(x, y) ? this.walls[y * this.width + x] : 127;
  }

  dirtAt(x: number, y: number): number {
    return this.inside(x, y) ? this.dirt[y * this.width + x] : 0;
  }

  setDirt(x: number, y: number, v: number): void {
    if (this.inside(x, y)) this.dirt[y * this.width + x] = Math.min(1, Math.max(0, v));
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Our file
// ---------------------------------------------------------------------------------------------------------------------

const MARK = [0x4d, 0x4f, 0x4c, 0x31]; // "MOL1"

export function encodeLevel(level: Level): Uint8Array {
  const author = new TextEncoder().encode(level.author).subarray(0, 255);
  const n = level.width * level.height;
  const bases = level.bases ?? [];
  const size = 4 + 4 + 1 + 1 + author.length + n * 2 + 2 + level.spawns.length * 8 + 1 + bases.length * 8;
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  let at = 0;
  out.set(MARK, at);
  at += 4;
  view.setUint16(at, level.width, true);
  view.setUint16(at + 2, level.height, true);
  at += 4;
  out[at++] = level.theme & 255;
  out[at++] = author.length;
  out.set(author, at);
  at += author.length;
  out.set(level.walls, at);
  at += n;
  for (let i = 0; i < n; i++) out[at + i] = Math.round(Math.min(1, Math.max(0, level.dirt[i])) * 255);
  at += n;
  const points = (list: readonly Point[]): void => {
    for (const p of list) {
      view.setFloat32(at, p.x, true);
      view.setFloat32(at + 4, p.y, true);
      at += 8;
    }
  };
  view.setUint16(at, level.spawns.length, true);
  at += 2;
  points(level.spawns);
  out[at++] = bases.length;
  points(bases);
  return out;
}

export function decodeLevel(bytes: Uint8Array): Level {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 0;
  const need = (k: number): void => {
    if (at + k > bytes.length) throw new Error('level: the file ends too soon');
  };
  need(10);
  if (MARK.some((m, i) => bytes[i] !== m)) throw new Error('level: not a Mad Orbs level');
  at = 4;
  const level = new Level(view.getUint16(at, true), view.getUint16(at + 2, true));
  at += 4;
  level.theme = bytes[at++];
  const authorLength = bytes[at++];
  need(authorLength);
  level.author = new TextDecoder().decode(bytes.subarray(at, at + authorLength));
  at += authorLength;
  const n = level.width * level.height;
  need(n * 2);
  for (let i = 0; i < n; i++) level.walls[i] = bytes[at + i] & 127;
  at += n;
  for (let i = 0; i < n; i++) level.dirt[i] = bytes[at + i] / 255;
  at += n;
  const points = (count: number): Point[] => {
    need(count * 8);
    const list: Point[] = [];
    for (let i = 0; i < count; i++, at += 8) list.push({ x: view.getFloat32(at, true), y: view.getFloat32(at + 4, true) });
    return list;
  };
  need(2);
  const spawns = view.getUint16(at, true);
  at += 2;
  level.spawns = points(spawns);
  need(1);
  const bases = points(bytes[at++]);
  level.bases = bases.length === 2 ? [bases[0], bases[1]] : null;
  return level;
}

// ---------------------------------------------------------------------------------------------------------------------
// The maps of today (.bvm)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * A .bvm map as a level. The file: a uint32 version (10010, 10011, 20201, 20202), and by version:
 *   20202: a 25-byte author name (ends at a zero byte), int16 theme, int16 weather, the cells, the spawns, then four
 *          sections each opened by an int16 kind (2: the two flag bases; 3: two points and two lists of points);
 *   20201: int16 theme, int16 weather, the cells, two flag bases, two points, then three lists of points (the first: spawns);
 *   10011: the same without the theme and the weather;
 *   10010: the cells only.
 * The cells: int16 width and height, then for each cell row by row two bytes, the first with the top bit set for
 * floor and the low seven bits the height, the second the dirt. A point is three float32s, a list an int16 count first.
 * The author may carry the old colour codes (bytes 1 to 9): left out.
 */
export function levelFromBvm(bytes: Uint8Array): Level {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 0;
  const need = (k: number): void => {
    if (at + k > bytes.length) throw new Error('bvm: the file ends too soon');
  };
  const u32 = (): number => (need(4), (at += 4), view.getUint32(at - 4, true));
  const i16 = (): number => (need(2), (at += 2), view.getInt16(at - 2, true));
  const point = (): Point => {
    need(12);
    const p = { x: view.getFloat32(at, true), y: view.getFloat32(at + 4, true) };
    at += 12;
    return p;
  };
  const list = (): Point[] => {
    const n = i16();
    const out: Point[] = [];
    for (let i = 0; i < n; i++) out.push(point());
    return out;
  };
  let level: Level | null = null;
  const cells = (): Level => {
    const w = i16();
    const h = i16();
    const l = new Level(w, h);
    need(w * h * 2);
    for (let i = 0; i < w * h; i++) {
      const c = bytes[at++];
      l.walls[i] = c & 128 ? 0 : c & 127;
      l.dirt[i] = bytes[at++] / 255;
    }
    return l;
  };
  const bases = (a: Point, b: Point): [Point, Point] | null => ((a.x || a.y) && (b.x || b.y) ? [a, b] : null);

  const version = u32();
  if (version === 20202) {
    need(25);
    let author = '';
    for (let i = 0; i < 24 && bytes[at + i]; i++) if (bytes[at + i] > 9) author += String.fromCharCode(bytes[at + i]);
    at += 25;
    const theme = i16();
    i16(); // weather: the theme decides it
    level = cells();
    level.theme = theme;
    level.author = author;
    level.spawns = list();
    for (let s = 0; s < 4; s++) {
      const kind = i16();
      if (kind === 2) level.bases = bases(point(), point());
      else if (kind === 3) {
        point();
        point();
        list();
        list();
      }
    }
  } else if (version === 20201 || version === 10011) {
    let theme = 0;
    if (version === 20201) {
      theme = i16();
      i16();
    }
    level = cells();
    level.theme = theme;
    level.bases = bases(point(), point());
    point();
    point();
    level.spawns = list();
    list();
    list();
  } else if (version === 10010) level = cells();
  else throw new Error(`bvm: unknown version ${version}`);
  // A tile with a theme we don't have: the first one (grass)
  if (level.theme < 0 || level.theme > 22) level.theme = 0;
  return level;
}

/** Whether a level can hold a match of the mode: spawn points, and for capture the flag both bases. */
export function playable(level: Level, mode: 'dm' | 'tdm' | 'ctf'): boolean {
  if (level.spawns.length < 1) return false;
  return mode !== 'ctf' || level.bases !== null;
}

/** The minimap's picture: walls white, floor black, RGB, its sides the smallest powers of two that hold the map, and
 *  the share of each side the map takes. */
export function minimap(level: Level): { width: number; height: number; share: [number, number]; rgb: Uint8Array } {
  const pow2 = (n: number): number => 2 ** Math.ceil(Math.log2(Math.max(1, n)));
  const width = pow2(level.width);
  const height = pow2(level.height);
  const rgb = new Uint8Array(width * height * 3);
  for (let y = 0; y < level.height; y++)
    for (let x = 0; x < level.width; x++) if (level.solid(x, y)) rgb.fill(255, (y * width + x) * 3, (y * width + x) * 3 + 3);
  return { width, height, share: [level.width / width, level.height / height], rgb };
}
