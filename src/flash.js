// Looks for flashing blue lights in a stream of small video frames.
// California reserves blue warning lights for police, so repeated blue flashes in one
// spot are a decent hint. Tuned on real Caltrans clips, where the traps are blue logos
// that shimmer with compression and bluish headlights that pass once.
const COLS = 16;
const ROWS = 9;
const CELLS = COLS * ROWS;

export const TUNING = {
  bright: 130, // least blue channel value
  excess: 45, // blue above the stronger of red and green
  rise: 40, // blue excess above what that pixel usually shows
  on: 4, // pixels for a cell to count as lit
  off: 1,
  window: 4000, // ms
  flashes: 5, // lit-and-dark cycles in the window
  longest: 900, // ms a flash or gap may last; passing cars are slower
  hold: 2500, // ms the pattern must last
  warmup: 3000, // ms spent learning the scene first
};

// push(frame, time) returns 0..1, or null while it cannot judge the picture.
export function createFlashDetector(tuning = {}) {
  const T = { ...TUNING, ...tuning };
  const cells = Array.from({ length: CELLS }, () => ({ on: false, changes: [] }));
  let usual = null;
  let start = 0;
  let since = null;

  return function push({ data, width, height }, time) {
    const pixels = width * height;
    const first = !usual;
    if (first) { usual = new Float32Array(pixels); start = time; }
    const learn = time - start < T.warmup ? 0.2 : 0.02;
    const counts = new Uint16Array(CELLS);
    for (let y = 0, i = 0; y < height; y++) {
      const row = Math.floor(y * ROWS / height) * COLS;
      for (let x = 0; x < width; x++, i++) {
        const p = i * 4;
        const b = data[p + 2];
        const excess = Math.max(0, b - Math.max(data[p], data[p + 1]));
        if (first) { usual[i] = excess; continue; }
        if (b > T.bright && excess > T.excess && excess - usual[i] > T.rise) counts[row + Math.floor(x * COLS / width)]++;
        usual[i] += (excess - usual[i]) * learn;
      }
    }
    if (time - start < T.warmup) return null; // still learning

    // A scene cut or signal glitch changes much of the picture at once; skip those frames.
    let lit = 0;
    for (const n of counts) if (n >= T.on) lit++;
    if (lit > CELLS / 6) { since = null; return null; }

    let best = 0;
    cells.forEach((cell, i) => {
      const flip = cell.on ? counts[i] <= T.off : counts[i] >= T.on;
      const gap = time - (cell.changes.at(-1) ?? time);
      if (gap > T.longest) cell.changes.length = 0; // rhythm broken, start over
      if (flip) { cell.on = !cell.on; cell.changes.push(time); }
      while (cell.changes.length && time - cell.changes[0] > T.window) cell.changes.shift();
      best = Math.max(best, cell.changes.length / (T.flashes * 2));
    });
    if (best < 1) { since = null; return Math.min(best, 0.9); }
    since ??= time;
    return time - since >= T.hold ? 1 : 0.9;
  };
}
