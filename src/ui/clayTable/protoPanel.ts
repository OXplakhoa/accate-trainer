/* PROTOTYPE (branch proto/animals): throwaway code, in memory only. */
import type { Panel, PanelActions, RivalMood, Tune } from './protoTypes';

interface SliderSpec {
  readonly key: 'heat' | 'cool' | 'stareMs' | 'lean' | 'power' | 'assist' | 'juice' | 'gravity' | 'fps';
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  format(value: number): string;
}

interface CheckboxSpec {
  readonly key: 'marks' | 'throwBack';
  readonly label: string;
}

interface SliderBinding {
  readonly spec: SliderSpec;
  readonly input: HTMLInputElement;
  readonly valueEl: HTMLSpanElement;
}

interface CheckboxBinding {
  readonly spec: CheckboxSpec;
  readonly input: HTMLInputElement;
}

interface RivalRow {
  readonly id: string;
  readonly root: HTMLDivElement;
  readonly nameEl: HTMLSpanElement;
  readonly heatFillEl: HTMLDivElement;
  readonly doingEl: HTMLDivElement;
}

const SLIDERS: readonly SliderSpec[] = [
  { key: 'heat', label: 'Độ cay', min: 0.2, max: 3, step: 0.05, format: (v) => v.toFixed(2) },
  { key: 'cool', label: 'Nguôi nhanh', min: 0, max: 0.2, step: 0.005, format: (v) => v.toFixed(3) },
  {
    key: 'stareMs',
    label: 'Thời gian nhìn',
    min: 800,
    max: 6000,
    step: 100,
    format: (v) => `${(v / 1000).toFixed(1)}s`,
  },
  { key: 'lean', label: 'Chồm tới', min: 0, max: 1, step: 0.05, format: (v) => v.toFixed(2) },
  { key: 'power', label: 'Lực ném', min: 0.4, max: 2, step: 0.05, format: (v) => v.toFixed(2) },
  { key: 'assist', label: 'Hỗ trợ ngắm', min: 0, max: 1, step: 0.05, format: (v) => v.toFixed(2) },
  { key: 'juice', label: 'Độ dẻo cú ném', min: 0, max: 1.5, step: 0.1, format: (v) => v.toFixed(1) },
  { key: 'gravity', label: 'Độ rơi', min: 2, max: 14, step: 0.5, format: (v) => v.toFixed(1) },
  { key: 'fps', label: 'Khung hình/giây', min: 30, max: 240, step: 30, format: (v) => v.toFixed(0) },
];

const CHECKBOXES: readonly CheckboxSpec[] = [
  { key: 'marks', label: 'Ký hiệu trên đầu' },
  { key: 'throwBack', label: 'Ném trả lại' },
];

const PANEL_CSS = `
.proto-panel-wrap {
  position: fixed;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  z-index: 55;
  font-family: var(--font, 'Alegreya Sans'), system-ui, sans-serif;
  font-size: 13px;
  line-height: 1.35;
  color: var(--ink, #f3e8dc);
  pointer-events: auto;
}
.proto-panel-wrap *,
.proto-panel-wrap *::before,
.proto-panel-wrap *::after {
  box-sizing: border-box;
}
.proto-panel-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  border-radius: var(--r, 12px);
  border: 1px solid var(--line, #5a3a3b);
  background: color-mix(in srgb, var(--surf, #2b191c) 86%, transparent);
  -webkit-backdrop-filter: blur(16px);
  backdrop-filter: blur(16px);
  box-shadow: 0 10px 26px #0000006b;
  color: var(--ink, #f3e8dc);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.proto-panel-toggle:hover {
  background: color-mix(in srgb, var(--up, #40272a) 90%, transparent);
}
.proto-panel-box {
  color-scheme: dark;
  scrollbar-width: thin;
  scrollbar-color: var(--line, #5a3a3b) transparent;
  width: 248px;
  max-height: 70vh;
  overflow-y: auto;
  padding: 12px;
  border-radius: var(--r, 12px);
  border: 1px solid var(--line, #5a3a3b);
  background: color-mix(in srgb, var(--surf, #2b191c) 88%, transparent);
  -webkit-backdrop-filter: blur(18px);
  backdrop-filter: blur(18px);
  box-shadow: 0 14px 32px #00000080;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.proto-panel-wrap[data-unfold='0'] .proto-panel-box {
  display: none;
}
.proto-panel-wrap[data-unfold='1'] .proto-panel-toggle {
  display: none;
}
.proto-panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--line, #5a3a3b);
}
.proto-panel-badge {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--mute, #c9b0a4);
}
.proto-panel-btn {
  padding: 5px 10px;
  border-radius: 8px;
  border: 1px solid var(--line, #5a3a3b);
  background: var(--up, #40272a);
  color: var(--ink, #f3e8dc);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.proto-panel-btn:hover {
  background: color-mix(in srgb, var(--up, #40272a) 75%, var(--accent, #c4492f) 25%);
}
.proto-panel-btn-full {
  width: 100%;
  text-align: center;
}
.proto-panel-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.proto-panel-slider {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.proto-panel-slider-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  font-size: 12px;
}
.proto-panel-slider-row label {
  color: var(--ink, #f3e8dc);
}
.proto-panel-val {
  font-variant-numeric: tabular-nums;
  color: var(--mute, #c9b0a4);
  font-size: 12px;
}
.proto-panel-slider input[type='range'] {
  width: 100%;
  margin: 0;
  accent-color: var(--accent, #c4492f);
  cursor: pointer;
}
.proto-panel-check {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  cursor: pointer;
}
.proto-panel-check input[type='checkbox'] {
  width: 15px;
  height: 15px;
  margin: 0;
  accent-color: var(--accent, #c4492f);
  cursor: pointer;
}
.proto-panel-divider {
  height: 1px;
  background: var(--line, #5a3a3b);
}
.proto-panel-rivals {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.proto-panel-rival {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 7px 8px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--up, #40272a) 55%, transparent);
  border: 1px solid color-mix(in srgb, var(--line, #5a3a3b) 65%, transparent);
}
.proto-panel-rival-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.proto-panel-rival-name {
  font-size: 13px;
  font-weight: 700;
  color: var(--ink, #f3e8dc);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.proto-panel-rival-actions {
  display: flex;
  gap: 4px;
  flex: none;
}
.proto-panel-rival-actions .proto-panel-btn {
  padding: 3px 7px;
  font-size: 12px;
}
.proto-panel-heat-track {
  width: 100%;
  height: 4px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--line, #5a3a3b) 50%, transparent);
  overflow: hidden;
}
.proto-panel-heat-fill {
  width: 100%;
  height: 100%;
  border-radius: 999px;
  background: var(--accent, #c4492f);
  transform-origin: left center;
  transform: scaleX(0);
}
.proto-panel-doing {
  font-size: 12px;
  color: var(--mute, #c9b0a4);
  min-height: 16px;
}
.proto-panel-wrap button:focus-visible,
.proto-panel-wrap input:focus-visible {
  outline: 2px solid var(--focus, #f3e8dc);
  outline-offset: 2px;
}
`;

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target.isContentEditable) {
    return true;
  }
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
    return true;
  }
  if (target instanceof HTMLInputElement) {
    return (
      target.type !== 'range' &&
      target.type !== 'checkbox' &&
      target.type !== 'radio' &&
      target.type !== 'button' &&
      target.type !== 'submit' &&
      target.type !== 'reset'
    );
  }
  return false;
}

function clamp01(value: number): number {
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

export function makePanel(root: HTMLElement, tune: Tune, actions: PanelActions): Panel {
  const defaults: Tune = { ...tune };
  let open = false;
  let disposed = false;

  const styleEl = document.createElement('style');
  styleEl.textContent = PANEL_CSS;
  root.appendChild(styleEl);

  const wrap = document.createElement('div');
  wrap.className = 'proto-panel-wrap';
  wrap.dataset.unfold = '0';

  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'proto-panel-toggle';
  toggleBtn.textContent = 'Chỉnh';
  toggleBtn.setAttribute('aria-expanded', 'false');

  const box = document.createElement('div');
  box.className = 'proto-panel-box';
  box.setAttribute('role', 'region');
  box.setAttribute('aria-label', 'Prototype');

  const head = document.createElement('div');
  head.className = 'proto-panel-head';

  const badge = document.createElement('span');
  badge.className = 'proto-panel-badge';
  badge.textContent = 'Prototype';

  const collapseBtn = document.createElement('button');
  collapseBtn.type = 'button';
  collapseBtn.className = 'proto-panel-btn';
  collapseBtn.textContent = 'Thu gọn';

  head.append(badge, collapseBtn);
  box.appendChild(head);

  const slidersSection = document.createElement('div');
  slidersSection.className = 'proto-panel-section';

  const sliderBindings: SliderBinding[] = [];
  for (const spec of SLIDERS) {
    const field = document.createElement('div');
    field.className = 'proto-panel-slider';

    const row = document.createElement('div');
    row.className = 'proto-panel-slider-row';

    const inputId = `proto-tune-${spec.key}`;
    const labelEl = document.createElement('label');
    labelEl.htmlFor = inputId;
    labelEl.textContent = spec.label;

    const valueEl = document.createElement('span');
    valueEl.className = 'proto-panel-val';
    valueEl.textContent = spec.format(tune[spec.key]);

    const input = document.createElement('input');
    input.id = inputId;
    input.type = 'range';
    input.min = String(spec.min);
    input.max = String(spec.max);
    input.step = String(spec.step);
    input.value = String(tune[spec.key]);

    input.addEventListener('input', () => {
      const next = Number(input.value);
      tune[spec.key] = next;
      valueEl.textContent = spec.format(next);
    });

    row.append(labelEl, valueEl);
    field.append(row, input);
    slidersSection.appendChild(field);
    sliderBindings.push({ spec, input, valueEl });
  }

  const checkboxBindings: CheckboxBinding[] = [];
  for (const spec of CHECKBOXES) {
    const labelEl = document.createElement('label');
    labelEl.className = 'proto-panel-check';

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = tune[spec.key];
    input.addEventListener('change', () => {
      tune[spec.key] = input.checked;
    });

    const textEl = document.createElement('span');
    textEl.textContent = spec.label;

    labelEl.append(input, textEl);
    slidersSection.appendChild(labelEl);
    checkboxBindings.push({ spec, input });
  }

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'proto-panel-btn proto-panel-btn-full';
  resetBtn.textContent = 'Về mặc định';
  resetBtn.addEventListener('click', () => {
    Object.assign(tune, defaults);
    for (const binding of sliderBindings) {
      const val = tune[binding.spec.key];
      binding.input.value = String(val);
      binding.valueEl.textContent = binding.spec.format(val);
    }
    for (const binding of checkboxBindings) {
      binding.input.checked = tune[binding.spec.key];
    }
  });

  box.appendChild(slidersSection);
  box.appendChild(resetBtn);

  const divider = document.createElement('div');
  divider.className = 'proto-panel-divider';
  box.appendChild(divider);

  const rivalsList = document.createElement('div');
  rivalsList.className = 'proto-panel-rivals';
  box.appendChild(rivalsList);

  const calmBtn = document.createElement('button');
  calmBtn.type = 'button';
  calmBtn.className = 'proto-panel-btn proto-panel-btn-full';
  calmBtn.textContent = 'Cho nguôi hết';
  calmBtn.addEventListener('click', () => {
    actions.calm();
  });
  box.appendChild(calmBtn);

  const bluffBtn = document.createElement('button');
  bluffBtn.type = 'button';
  bluffBtn.className = 'proto-panel-btn proto-panel-btn-full';
  bluffBtn.textContent = 'Thử khoe bài bluff';
  bluffBtn.addEventListener('click', () => actions.bluff());
  box.appendChild(bluffBtn);
  const more = (label: string, run: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'proto-panel-btn proto-panel-btn-full';
    b.textContent = label;
    b.addEventListener('click', run);
    box.appendChild(b);
  };
  more('Cả bàn nổi điên lần lượt', () => actions.rageAll());
  more('Đại chiến đậu phộng', () => actions.war());
  more('Hai con chọc nhau', () => actions.rivalThrow());
  more('Một con ăn vụng', () => actions.snack());
  more('Một con lắc chip', () => actions.riffle());
  more('Cả bàn thù dai', () => actions.grudge());
  for (const [kind, label] of actions.nights) more(`Đêm lạ: ${label}`, () => actions.night(kind));
  more('Đêm bình thường', () => actions.night(''));

  wrap.append(toggleBtn, box);
  root.appendChild(wrap);

  function setOpen(next: boolean): void {
    open = next;
    wrap.dataset.unfold = open ? '1' : '0';
    toggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  toggleBtn.addEventListener('click', () => {
    setOpen(true);
    collapseBtn.focus();
  });

  collapseBtn.addEventListener('click', () => {
    setOpen(false);
    toggleBtn.focus();
  });

  const stopEvent = (e: Event): void => {
    e.stopPropagation();
  };
  wrap.addEventListener('pointerdown', stopEvent);
  wrap.addEventListener('wheel', stopEvent);
  wrap.addEventListener('contextmenu', stopEvent);
  wrap.addEventListener('keydown', stopEvent);

  const onWindowKeyDown = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey) {
      return;
    }
    if (e.key !== '`' && e.code !== 'Backquote') {
      return;
    }
    if (isTypingTarget(e.target)) {
      return;
    }
    e.preventDefault();
    setOpen(!open);
  };
  window.addEventListener('keydown', onWindowKeyDown, { capture: true });

  let rows: RivalRow[] = [];

  function idsMatch(l: readonly RivalMood[]): boolean {
    if (l.length !== rows.length) {
      return false;
    }
    for (let i = 0; i < l.length; i += 1) {
      const rival = l[i];
      const row = rows[i];
      if (!rival || !row || rival.id !== row.id) {
        return false;
      }
    }
    return true;
  }

  function createRow(rival: RivalMood): RivalRow {
    const rowEl = document.createElement('div');
    rowEl.className = 'proto-panel-rival';

    const topEl = document.createElement('div');
    topEl.className = 'proto-panel-rival-top';

    const nameEl = document.createElement('span');
    nameEl.className = 'proto-panel-rival-name';
    nameEl.textContent = rival.name;

    const actionsEl = document.createElement('div');
    actionsEl.className = 'proto-panel-rival-actions';

    const throwBtn = document.createElement('button');
    throwBtn.type = 'button';
    throwBtn.className = 'proto-panel-btn';
    throwBtn.textContent = 'Ném';
    throwBtn.addEventListener('click', () => {
      actions.throwAt(rival.id);
    });

    const stareBtn = document.createElement('button');
    stareBtn.type = 'button';
    stareBtn.className = 'proto-panel-btn';
    stareBtn.textContent = 'Nhìn';
    stareBtn.addEventListener('click', () => {
      actions.stareAt(rival.id);
    });

    actionsEl.append(throwBtn, stareBtn);
    topEl.append(nameEl, actionsEl);

    const trackEl = document.createElement('div');
    trackEl.className = 'proto-panel-heat-track';

    const heatFillEl = document.createElement('div');
    heatFillEl.className = 'proto-panel-heat-fill';
    heatFillEl.style.transform = `scaleX(${clamp01(rival.heat).toFixed(3)})`;
    trackEl.appendChild(heatFillEl);

    const doingEl = document.createElement('div');
    doingEl.className = 'proto-panel-doing';
    doingEl.textContent = rival.doing;

    rowEl.append(topEl, trackEl, doingEl);
    return { id: rival.id, root: rowEl, nameEl, heatFillEl, doingEl };
  }

  return {
    draw(l: readonly RivalMood[]): void {
      if (disposed) {
        return;
      }
      if (!idsMatch(l)) {
        rivalsList.replaceChildren();
        rows = [];
        for (const rival of l) {
          const row = createRow(rival);
          rows.push(row);
          rivalsList.appendChild(row.root);
        }
        return;
      }

      for (let i = 0; i < l.length; i += 1) {
        const rival = l[i];
        const row = rows[i];
        if (!rival || !row) {
          continue;
        }
        if (row.nameEl.textContent !== rival.name) {
          row.nameEl.textContent = rival.name;
        }
        const nextScale = `scaleX(${clamp01(rival.heat).toFixed(3)})`;
        if (row.heatFillEl.style.transform !== nextScale) {
          row.heatFillEl.style.transform = nextScale;
        }
        if (row.doingEl.textContent !== rival.doing) {
          row.doingEl.textContent = rival.doing;
        }
      }
    },
    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      window.removeEventListener('keydown', onWindowKeyDown, { capture: true });
      wrap.remove();
      styleEl.remove();
      rows = [];
    },
  };
}
