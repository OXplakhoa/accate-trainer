/* PROTOTYPE (branch proto/animals): throwaway code, in memory only. */
import type { Mark, Marks, Tune } from './protoTypes';

interface MarkEntry {
  readonly posEl: HTMLDivElement;
  readonly animEl: HTMLDivElement;
  kind: Mark | null;
  active: boolean;
  hideTimer: number | null;
  clearTimer: number | null;
}

const MARKS_CSS = `
.proto-marks-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
  z-index: 45;
}
.proto-mark-pos {
  position: absolute;
  left: 0;
  top: 0;
  pointer-events: none;
  will-change: transform;
  transform: translate3d(-9999px, -9999px, 0);
}
.proto-mark-anim {
  width: 34px;
  height: 34px;
  opacity: 0;
  transform: scale(0.9);
  transform-origin: center bottom;
}
.proto-mark-anim[data-state='on'] {
  opacity: 1;
  transform: scale(1);
  transition:
    transform 160ms cubic-bezier(0.23, 1, 0.32, 1),
    opacity 160ms cubic-bezier(0.23, 1, 0.32, 1);
}
.proto-mark-anim[data-state='out'] {
  opacity: 0;
  transform: scale(0.9);
  transition:
    transform 140ms ease,
    opacity 140ms ease;
}
.proto-marks-layer[data-reduced='1'] .proto-mark-anim {
  transform: none;
}
.proto-marks-layer[data-reduced='1'] .proto-mark-anim[data-state='on'] {
  opacity: 1;
  transform: none;
  transition: opacity 160ms cubic-bezier(0.23, 1, 0.32, 1);
}
.proto-marks-layer[data-reduced='1'] .proto-mark-anim[data-state='out'] {
  opacity: 0;
  transform: none;
  transition: opacity 140ms ease;
}
.proto-mark-anim svg {
  display: block;
  width: 34px;
  height: 34px;
  overflow: visible;
}
`;

const SVG_BY_KIND: Record<Mark, string> = {
  anger: [
    '<svg viewBox="0 0 34 34" aria-hidden="true">',
    '<path d="M13 6Q14 13 6 13M21 6Q20 13 28 13M13 28Q14 21 6 21M21 28Q20 21 28 21" fill="none" stroke="#3b120e" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round"/>',
    '<path d="M13 6Q14 13 6 13M21 6Q20 13 28 13M13 28Q14 21 6 21M21 28Q20 21 28 21" fill="none" stroke="#e85d4a" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>',
    '</svg>',
  ].join(''),
  sweat: [
    '<svg viewBox="0 0 34 34" aria-hidden="true">',
    '<path d="M17 5C17 5 25 15.5 25 21.5A8 8 0 0 1 9 21.5C9 15.5 17 5 17 5Z" fill="#6bb8f0" stroke="#183654" stroke-width="2.4" stroke-linejoin="round"/>',
    '<path d="M14 20.5C14 18 15.2 15.8 16.3 14.2" fill="none" stroke="#d8f0ff" stroke-width="2" stroke-linecap="round"/>',
    '</svg>',
  ].join(''),
  laugh: [
    '<svg viewBox="0 0 34 34" aria-hidden="true">',
    '<path d="M7 20Q11 11 15 20M19 20Q23 11 27 20" fill="none" stroke="#3d2808" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round"/>',
    '<path d="M7 20Q11 11 15 20M19 20Q23 11 27 20" fill="none" stroke="#f7c95c" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>',
    '</svg>',
  ].join(''),
  question: [
    '<svg viewBox="0 0 34 34" aria-hidden="true">',
    '<path d="M12.5 11.5C12.5 8.2 15.2 6.5 18 6.5C21 6.5 23 8.4 23 11C23 13.7 20.5 14.8 18.8 16.2C17.5 17.3 17.2 18.5 17.2 20.5" fill="none" stroke="#3b290a" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round"/>',
    '<path d="M12.5 11.5C12.5 8.2 15.2 6.5 18 6.5C21 6.5 23 8.4 23 11C23 13.7 20.5 14.8 18.8 16.2C17.5 17.3 17.2 18.5 17.2 20.5" fill="none" stroke="#f5d37a" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>',
    '<circle cx="17.2" cy="26.5" r="2.1" fill="#f5d37a" stroke="#3b290a" stroke-width="1.6"/>',
    '</svg>',
  ].join(''),
  dots: [
    '<svg viewBox="0 0 34 34" aria-hidden="true">',
    '<circle cx="8" cy="18" r="2.8" fill="#efe3d6" stroke="#2e1f1c" stroke-width="1.8"/>',
    '<circle cx="17" cy="18" r="2.8" fill="#efe3d6" stroke="#2e1f1c" stroke-width="1.8"/>',
    '<circle cx="26" cy="18" r="2.8" fill="#efe3d6" stroke="#2e1f1c" stroke-width="1.8"/>',
    '</svg>',
  ].join(''),
};

function roundHalf(value: number): number {
  return Math.round(value * 2) / 2;
}

export function makeMarks(root: HTMLElement, tune: Tune, reduced: boolean): Marks {
  let disposed = false;

  const styleEl = document.createElement('style');
  styleEl.textContent = MARKS_CSS;
  root.appendChild(styleEl);

  const layer = document.createElement('div');
  layer.className = 'proto-marks-layer';
  layer.setAttribute('aria-hidden', 'true');
  if (reduced) {
    layer.dataset.reduced = '1';
  }
  root.appendChild(layer);

  const entries = new Map<string, MarkEntry>();

  function clearTimers(entry: MarkEntry): void {
    if (entry.hideTimer !== null) {
      window.clearTimeout(entry.hideTimer);
      entry.hideTimer = null;
    }
    if (entry.clearTimer !== null) {
      window.clearTimeout(entry.clearTimer);
      entry.clearTimer = null;
    }
  }

  function ensureEntry(id: string): MarkEntry {
    const existing = entries.get(id);
    if (existing) {
      return existing;
    }
    const posEl = document.createElement('div');
    posEl.className = 'proto-mark-pos';

    const animEl = document.createElement('div');
    animEl.className = 'proto-mark-anim';
    animEl.dataset.state = 'idle';

    posEl.appendChild(animEl);
    layer.appendChild(posEl);

    const created: MarkEntry = {
      posEl,
      animEl,
      kind: null,
      active: false,
      hideTimer: null,
      clearTimer: null,
    };
    entries.set(id, created);
    return created;
  }

  function hideImmediate(entry: MarkEntry): void {
    clearTimers(entry);
    entry.active = false;
    entry.animEl.dataset.state = 'idle';
  }

  return {
    show(id: string, kind: Mark, ms: number): void {
      if (disposed) {
        return;
      }
      if (!tune.marks) {
        const existing = entries.get(id);
        if (existing) {
          hideImmediate(existing);
        }
        return;
      }

      const entry = ensureEntry(id);
      const wasActive = entry.active;
      clearTimers(entry);

      if (entry.kind !== kind) {
        entry.animEl.innerHTML = SVG_BY_KIND[kind];
        entry.kind = kind;
      }

      entry.active = true;
      if (wasActive) {
        entry.animEl.dataset.state = 'on';
      } else {
        entry.animEl.dataset.state = 'idle';
        void entry.animEl.offsetWidth;
        entry.animEl.dataset.state = 'on';
      }

      const holdMs = ms > 0 ? ms : 0;
      entry.hideTimer = window.setTimeout(() => {
        entry.hideTimer = null;
        if (disposed) {
          return;
        }
        entry.animEl.dataset.state = 'out';
        entry.clearTimer = window.setTimeout(() => {
          entry.clearTimer = null;
          if (disposed) {
            return;
          }
          entry.active = false;
          entry.animEl.dataset.state = 'idle';
        }, 140);
      }, holdMs);
    },

    place(id: string, x: number, y: number, visible: boolean): void {
      if (disposed) {
        return;
      }
      const entry = ensureEntry(id);
      if (!visible || !tune.marks) {
        entry.posEl.style.transform = 'translate3d(-9999px, -9999px, 0)';
        return;
      }
      const rx = roundHalf(x);
      const ry = roundHalf(y);
      entry.posEl.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -100%)`;
    },

    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      for (const entry of entries.values()) {
        clearTimers(entry);
      }
      entries.clear();
      layer.remove();
      styleEl.remove();
    },
  };
}
