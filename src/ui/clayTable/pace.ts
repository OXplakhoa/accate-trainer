/** How many pictures a second the table really needs. The graphics card's load is (cost of a picture × pictures a second), and a 240 Hz
    screen asks for four times what a 60 Hz one does, so the table decides for itself instead of drawing on every refresh. */
export const PACE = { moving: 120, still: 60, away: 30 };

/** A gate in front of the drawing: true when this refresh should be drawn. It measures the screen's own refresh and only ever skips whole
    refreshes, so the gap between two pictures stays even (on 240 Hz: every 2nd at 120, every 4th at 60). */
export function createPace() {
  let refresh = 1000 / 60,
    tick = -1,
    drawn = -Infinity;
  return (now: number, fps: number): boolean => {
    if (tick >= 0) {
      const d = now - tick;
      // a shorter gap is the truth, a longer one is usually a dropped refresh: trust the first quickly and the second slowly
      if (d > 1) refresh += (Math.min(d, 34) - refresh) * (d < refresh ? 0.25 : 0.01);
    }
    tick = now;
    if (now - drawn < 1000 / fps - refresh / 2) return false;
    drawn = now;
    return true;
  };
}
