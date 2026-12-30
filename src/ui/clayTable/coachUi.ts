// Three ways to show Bảng số: a one-line strip, sliders on a scale, a slip at the side.
// Rule for all of them: in "Tự tính" no answer is written into the page until you have acted.
import { parseCoachAnswer, coachAnswerError } from '../sandbox/coach/parseAnswer';
import { formatCardShort } from '../sandbox/format';
import type { Card, CoachReport, CoachField, CoachAnswers, HandState } from '../../engine';
import type { Turn } from './coach';

export type Kind = 'dai' | 'thuoc' | 'phieu';
export type Level = 'tat' | 'tu' | 'hien';
const LABEL: Record<CoachField, string> = {
  outs: 'Outs',
  nextCardPercent: 'Trúng 1 lá',
  toRiverPercent: 'Tới river',
  potOddsPercent: 'Pot odds',
};
type Term = CoachField | 'equity' | 'ev' | 'price' | 'range' | 'dirty' | 'chop' | 'duel';
/** a poker word you can point at; what it means is written once, in `meaning` below */
const term = (k: Term, label: string) =>
  `<button type="button" class="term" data-term="${k}" aria-describedby="coach-tip">${label}</button>`;
const n1 = (n: number) => Number(n.toFixed(1)).toLocaleString('vi-VN');
const pc = (n: number | null | undefined) => (n == null ? '—' : `${n1(n)}%`);
const unit = (f: CoachField) => (f === 'outs' ? '' : '%');
const esc = (t: string) =>
  t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const uniq = (l: readonly string[]) => l.filter((x, i) => l.indexOf(x) === i);
const ACT: Record<string, string> = { fold: 'Fold', call: 'Call', check: 'Check' };
const card = (c: Card) => {
  const t = formatCardShort(c);
  return `<i${/[♥♦]/.test(t) ? ' class="red"' : ''}>${t}</i>`;
};
/** a wall of thirty cards says nothing: past ten, the count is enough */
const few = (l: readonly Card[]) => (l.length > 10 ? '' : l.map(card).join(''));
const chevron = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>';

export function makeCoachUi(o: {
  root: HTMLElement;
  name: (id: string) => string;
  turn: () => Turn | null;
  answer: (a: CoachAnswers) => void;
  layout: () => void;
  tick: () => void;
  playing: () => boolean;
}) {
  let kind: Kind = 'phieu',
    level: Level = 'tu',
    open = false,
    fields: CoachField[] = [],
    text: Partial<Record<CoachField, string>> = {},
    drawn = '',
    seen = false,
    pay = 0,
    pot = 0;
  const R = o.root;
  const names = (line: string, r: CoachReport) =>
    r.equity.perRival.reduce(
      (v, x) =>
        v.replace(
          new RegExp(`(?<![\\p{L}\\p{N}_-])${x.playerId}(?![\\p{L}\\p{N}_-])`, 'gu'),
          o.name(x.playerId),
        ),
      line,
    );
  /** what a word means, with this hand's own numbers once they may be shown */
  const meaning = (k: Term): string => {
    const t = o.turn(),
      r = t?.report && (t.action || level === 'hien') ? t.report : null,
      p = r?.potOdds,
      ev = r?.ev.call ?? r?.ev.check;
    switch (k) {
      case 'outs':
        return 'Những lá chưa mở mà nếu ra thì bạn từ thua thành thắng.';
      case 'nextCardPercent':
        return 'Khả năng lá mở kế tiếp là một trong các outs của bạn.';
      case 'toRiverPercent':
        return 'Khả năng trúng ít nhất một out khi mở hết các lá còn lại, tới river.';
      case 'potOddsPercent':
        return `Mức thắng tối thiểu để call không bị lỗ.${p ? ` Bạn trả ${p.callAmount} để giành pot ${p.potBeforeCall}, nên cần thắng từ ${pc(p.requiredEquityPercent)} trở lên.` : ''}`;
      case 'equity':
        return `Cơ hội thắng của bạn nếu đi tới lúc lật bài.${r ? ` ${pc(r.equity.effectiveEquity * 100)} nghĩa là chơi lại 100 lần, bạn ăn được khoảng ${Math.round(r.equity.effectiveEquity * 100)} lần.` : ''}`;
      case 'ev':
        return `Số chip lời hoặc lỗ trung bình nếu gặp lại đúng tình huống này nhiều lần.${ev ? ` Ở đây là ${ev.ev < 0 ? 'lỗ' : 'lời'} khoảng ${n1(Math.abs(ev.ev))} chip mỗi lần.` : ''}`;
      case 'price':
        return 'Pot đang lớn gấp mấy lần số chip bạn phải trả. Càng lớn thì call càng rẻ.';
      case 'range':
        return 'Tất cả những bài đối thủ có thể đang cầm, đoán từ cách họ vừa đánh.';
      case 'dirty':
        return 'Lá này giúp bạn thắng vài bài của đối thủ nhưng vẫn thua nhiều bài khác, nên không tính vào outs.';
      case 'chop':
        return 'Lá này làm hai bên bằng bài, pot chia đều.';
      case 'duel':
        return 'Cơ hội thắng của bạn nếu chỉ đấu với một mình người đó.';
    }
  };

  const verdict = (t: Turn) => {
    const c = t.report!.clearSpot,
      st = t.grade?.action.status;
    if (!c)
      return t.action && (fields.length || level === 'hien')
        ? '<span class="unclear">Không phải spot rõ</span>'
        : '';
    if (st === 'good') return '<strong class="ok">Tốt</strong>';
    if (st === 'mistake')
      return `<strong class="bad">Sai, nên ${ACT[c.recommendedAction ?? ''] ?? c.recommendedAction}</strong>`;
    if (!c.isClearSpot) return '<strong>Sát nút</strong>';
    return `<strong>Nên ${ACT[c.recommendedAction ?? ''] ?? c.recommendedAction}</strong>`;
  };
  const row = (k: string, v: string, note = '') =>
    `<div><dt>${k}</dt><dd>${v}${note ? `<small>${note}</small>` : ''}</dd></div>`;
  const evRow = (r: CoachReport) => {
    const x = r.ev.call ?? r.ev.check;
    return row(
      term('ev', r.ev.check && !r.ev.call ? 'EV check' : 'EV call'),
      x ? `${x.ev > 0 ? '+' : ''}${n1(x.ev)} chip` : '—',
    );
  };
  /** every number of the old panel, grouped by the question it answers */
  const board = (t: Turn) => {
    const r = t.report!,
      h = r.hitPercent,
      p = r.potOdds,
      e = r.equity,
      u = r.outs;
    const out: string[] = [],
      seen = level === 'tu' ? fields : []; // already marked in the strip above: do not say it twice

    if (!seen.includes('potOddsPercent'))
      out.push(
        row(
          term('potOddsPercent', 'Pot odds'),
          p ? pc(p.requiredEquityPercent) : '—',
          p ? p.potToCallLabel.replace('.', ',') : 'Không phải trả gì',
        ),
      );
    out.push(
      row(
        term('equity', 'Equity'),
        pc(e.effectiveEquity * 100),
        e.pots.length > 1 ? `pot chính ${pc(e.overall.equity * 100)}` : '',
      ),
    );
    out.push(evRow(r));
    if (h && !seen.length) {
      out.push(
        row(
          term('nextCardPercent', 'Trúng 1 lá'),
          pc(h.nextCardPercent),
          h.ruleOf2Percent == null ? '' : `nhẩm ×2: ${pc(h.ruleOf2Percent)}`,
        ),
      );
      if (h.toRiverPercent != null)
        out.push(
          row(
            term('toRiverPercent', 'Tới river'),
            pc(h.toRiverPercent),
            h.ruleOf4Percent == null
              ? ''
              : `nhẩm ×4: ${pc(h.ruleOf4Percent)}${h.ruleOf4AdjustedPercent != null && h.ruleOf4AdjustedPercent !== h.ruleOf4Percent ? `, chỉnh ${pc(h.ruleOf4AdjustedPercent)}` : ''}`,
          ),
        );
    }
    const quick = seen.length
      ? [
          h?.ruleOf2Percent != null ? `×2: ${pc(h.ruleOf2Percent)}` : '',
          h?.toRiverPercent != null && h.ruleOf4Percent != null
            ? `×4: ${pc(h.ruleOf4Percent)}${h.ruleOf4AdjustedPercent != null && h.ruleOf4AdjustedPercent !== h.ruleOf4Percent ? `, chỉnh ${pc(h.ruleOf4AdjustedPercent)}` : ''}`
            : '',
        ]
          .filter(Boolean)
          .join(' · ')
      : '';
    if (quick) out.push(row('Nhẩm nhanh', `<span class="quick">${quick}</span>`));
    if (p && seen.includes('potOddsPercent'))
      out.push(row(term('price', 'Pot : trả'), p.potToCallLabel.replace('.', ',')));
    const q = parts(t),
      outs = u
        ? `<section class="outs"><h3>${term('outs', 'Outs')} <b>${u.count}</b></h3>${u.cards.length ? `<p class="cards">${u.cards.map(card).join('')}</p>` : ''}${q.weak}</section>`
        : '';
    return `<dl>${out.join('')}</dl>${outs}${q.duel}<details><summary>Cách tính</summary>${q.notes}</details>`;
  };
  const parts = (t: Turn) => {
    const r = t.report!,
      e = r.equity,
      u = r.outs;
    const weak = u
      ? `${u.dirty.length ? `<p class="cards dim"><span>${term('dirty', 'Outs bẩn')} ${u.dirty.length}</span>${few(u.dirty)}</p>` : ''}${u.chop.length ? `<p class="cards dim"><span>${term('chop', 'Chia pot')} ${u.chop.length}</span>${few(u.chop)}</p>` : ''}`
      : '';
    const duel = e.perRival.length
      ? `<section class="duel"><h3>${term('duel', 'Đấu riêng từng người')}</h3>${e.perRival.map((x) => `<p><span>${o.name(x.playerId)}</span><u><s style="transform:scaleX(${x.equity.toFixed(3)})"></s></u><b>${pc(x.equity * 100)}</b></p>`).join('')}</section>`
      : '';
    // the report also carries sample counts, seeds and method names for tests; none of that helps at the table
    const all = [
        ...e.overall.notesVi,
        ...e.perRival.flatMap((x) => x.notesVi),
        ...e.pots.flatMap((x) => x.estimate?.notesVi ?? []),
      ],
      shaky = all.some((x) => /^(Không đạt|Không lấy|Các range xung đột)/.test(x));
    const notes = uniq([
      ...(e.pots.length > 1
        ? [
            `Equity là trung bình theo từng pot: ${e.pots
              .filter((x) => x.estimate)
              .map((x) => `${x.labelVi} ${pc(x.estimate!.equity * 100)}`)
              .join(', ')}.`,
          ]
        : []),
      ...r.assumptionsVi.filter((x) => x.startsWith('Người chưa hành động')),
      ...(shaky ? ['Lượt này khó đoán bài đối thủ, nên các số trên chỉ gần đúng.'] : []),
    ]);
    return {
      weak,
      duel,
      notes:
        `<p>Máy đoán ${term('range', 'range')} của từng người rồi chia thử bài ${e.overall.samples} lần, nên các số là ước tính.</p>` +
        notes.map((x) => `<p>${esc(names(x, r))}</p>`).join(''),
    };
  };

  /** the worked answer, in the order the lessons teach it: outs, chance to hit, price, share, compare */
  const solve = (t: Turn) => {
    const r = t.report!,
      h = r.hitPercent,
      p = r.potOdds,
      u = r.outs,
      have = r.equity.effectiveEquity * 100,
      need = p?.requiredEquityPercent ?? null;
    const yours = (f: CoachField) => {
      const g = level === 'tu' ? t.grade?.fields[f] : null;
      if (!g || g.given === null || g.expected === null) return '';
      const ok = g.status === 'correct' || g.status === 'close';
      return `<small class="${ok ? 'ok' : 'bad'}">bạn ${n1(g.given)}${unit(f)} ${ok ? '✓' : '✗'}</small>`;
    };
    const step = (k: string, v: string, how = '', f?: CoachField) =>
      `<li><p class="top"><span>${k}</span>${f ? yours(f) : ''}<b>${v}</b></p>${how}</li>`;
    const how = (x: string) => `<p class="how">${x}</p>`,
      bar = (n: number, c: string) =>
        `<div class="bar ${c}"><i style="width:${n.toFixed(2)}%"></i></div>`,
      out: string[] = [];
    if (u)
      out.push(
        step(
          term('outs', 'Outs'),
          String(u.count),
          u.cards.length && u.cards.length <= 15
            ? `<p class="cards">${u.cards.map(card).join('')}</p>`
            : '',
          'outs',
        ),
      );
    if (u && h) {
      const adj = h.ruleOf4AdjustedPercent,
        four = h.ruleOf4Percent;
      out.push(
        step(
          term('nextCardPercent', 'Trúng 1 lá'),
          pc(h.nextCardPercent),
          h.ruleOf2Percent == null || !u.count
            ? ''
            : how(`nhẩm ${u.count} × 2 = ${pc(h.ruleOf2Percent)}`),
          'nextCardPercent',
        ),
      );
      if (h.toRiverPercent != null)
        out.push(
          step(
            term('toRiverPercent', 'Tới river'),
            pc(h.toRiverPercent),
            four == null || !u.count
              ? ''
              : how(
                  `nhẩm ${u.count} × 4${adj != null && adj !== four ? ` − ${n1(four - adj)}` : ''} = ${pc(adj ?? four)}`,
                ),
            'toRiverPercent',
          ),
        );
    }
    if (p && need !== null)
      out.push(
        step(
          term('potOddsPercent', 'Pot odds'),
          pc(need),
          how(`cần thắng ít nhất: ${p.callAmount} / (${p.potBeforeCall} + ${p.callAmount})`) +
            bar(need, 'need'),
          'potOddsPercent',
        ),
      );
    out.push(
      step(term('equity', 'Equity'), pc(have), how('cơ hội thắng của bạn') + bar(have, 'have')),
    );
    const c = r.clearSpot,
      win = need !== null && have > need;
    const end =
      need === null
        ? 'Không phải trả gì, cứ Check được'
        : `${pc(have)} ${have === need ? '=' : win ? '&gt;' : '&lt;'} ${pc(need)}, ${c && !c.isClearSpot ? 'sát nút' : win ? 'Call có lời' : 'Call là lỗ'}`;
    return `<ol class="steps">${out.join('')}</ol><p class="end">${end}</p>`;
  };
  const more = (t: Turn) => {
    const r = t.report!,
      u = r.outs,
      e = r.equity;
    const p = parts(t);
    return `<details><summary>Chi tiết</summary><dl>${evRow(r)}${r.potOdds ? row(term('price', 'Pot : trả'), r.potOdds.potToCallLabel.replace('.', ',')) : ''}${e.pots.length > 1 ? row('Pot chính', pc(e.overall.equity * 100)) : ''}</dl>${u && (u.dirty.length || u.chop.length) ? `<section class="outs">${p.weak}</section>` : ''}${p.duel}${p.notes}</details>`;
  };

  const mark = (t: Turn, f: CoachField) => {
    const g = t.grade!.fields[f];
    if (g.expected === null) return '';
    const good = g.status === 'correct' || g.status === 'close',
      skip = g.status === 'skipped';
    return `<div class="got ${skip ? 'skip' : good ? 'ok' : 'bad'}"><span>${LABEL[f]}</span><b>${skip ? '' : `<em>${good ? '✓' : '✗'}</em> `}${n1(g.expected)}${unit(f)}</b>${skip || g.delta === 0 ? '' : `<small>lệch ${n1(Math.abs(g.delta!))}${f === 'outs' ? '' : ' điểm'}</small>`}</div>`;
  };
  const box = (f: CoachField) =>
    `<label class="ask"><span class="term" data-term="${f}">${LABEL[f]}</span><span class="in"><input id="c-${f}" data-f="${f}" type="text" inputmode="${f === 'outs' ? 'numeric' : 'decimal'}" autocomplete="off" maxlength="5" value="${esc(text[f] ?? '')}">${unit(f)}</span></label>`;
  const TOP: Record<CoachField, number> = {
    outs: 20,
    nextCardPercent: 60,
    toRiverPercent: 100,
    potOddsPercent: 60,
  };
  const slider = (f: CoachField) =>
    `<label class="slide"><span class="term" data-term="${f}">${LABEL[f]}</span><b id="v-${f}">${text[f] ? text[f] + unit(f) : '?'}</b><input id="c-${f}" data-f="${f}" type="range" min="0" max="${TOP[f]}" step="1" value="${text[f] ?? 0}"${text[f] ? '' : ' data-blank'} aria-valuetext="${text[f] ? text[f] + unit(f) : 'chưa đoán'}"></label>`;
  /** the same scale after you act: your guess is the hollow ring, the answer is the solid mark, the gap is the miss */
  const scale = (t: Turn, f: CoachField) => {
    const g = t.grade!.fields[f];
    if (g.expected === null) return '';
    const at = (v: number) => Math.min(100, (v / TOP[f]) * 100),
      good = g.status === 'correct' || g.status === 'close',
      skip = g.given === null;
    return `<div class="slide done ${skip ? 'skip' : good ? 'ok' : 'bad'}"><span>${LABEL[f]}</span><b>${skip ? '' : `<em>${good ? '✓' : '✗'}</em> `}${n1(g.expected)}${unit(f)}</b><div class="rail">${skip ? '' : `<i class="gap" style="left:${Math.min(at(g.given!), at(g.expected))}%;width:${Math.abs(at(g.given!) - at(g.expected))}%"></i><i class="you" style="left:${at(g.given!)}%"></i>`}<i class="ans" style="left:${at(g.expected)}%"></i></div></div>`;
  };
  /** need against have, on one scale */
  const gauge = (r: CoachReport) => {
    const have = r.equity.effectiveEquity * 100,
      need = r.potOdds?.requiredEquityPercent ?? null;
    return `<div class="gauge"><p><span>Có <b>${pc(have)}</b></span><span>${r.outs ? `Outs <b>${r.outs.count}</b>` : ''}</span><span>${need === null ? 'Check miễn phí' : `Cần <b>${pc(need)}</b>`}</span></p><div class="rail"><i class="fill" style="transform:scaleX(${(have / 100).toFixed(4)})"></i>${need === null ? '' : `<i class="need" style="left:${need}%"></i>`}</div></div>`;
  };
  const line = (r: CoachReport) =>
    `<p class="line1">${r.potOdds ? `<span>Cần <b>${pc(r.potOdds.requiredEquityPercent)}</b></span>` : '<span>Check miễn phí</span>'}<span>Có <b>${pc(r.equity.effectiveEquity * 100)}</b></span>${r.outs ? `<span><b>${r.outs.count}</b> outs</span>` : ''}</p>`;

  function html(t: Turn): string {
    const done = !!t.action,
      blank = level === 'tu' && !done;
    let head = '',
      body = '',
      can = false;
    if (t.failed) return '<div class="head"><p class="line1">Không tính được lượt này</p></div>';
    if (kind === 'thuoc' && !seen) {
      // closed, the ruler says only what everyone at the table can see: the price, never the answer
      if (level === 'tu' && !fields.length && !(done && t.report?.clearSpot)) return '';
      return `<div class="head shut">${done ? '' : `<p class="pub"><span>Pot <b>${pot}</b></span><span>${pay ? `Trả <b>${pay}</b>` : 'Check miễn phí'}</span></p>`}<button id="c-see" type="button">${done ? 'Xem lời giải' : level === 'hien' ? 'Xem %' : 'Đoán thử'}</button></div>`;
    }
    if (blank) {
      if (!fields.length) return '';
      head = `<div class="${kind === 'thuoc' ? 'slides' : 'asks'}">${fields.map(kind === 'thuoc' ? slider : box).join('')}</div>`;
    } else if (!t.report) head = '<p class="line1 wait" role="status">Đang tính…</p>';
    else {
      can = true;
      const v = done ? verdict(t) : '';
      if (level === 'tu') {
        if (!fields.length && !v) return '';
        head = `<div class="${kind === 'thuoc' ? 'slides' : 'gots'}">${fields.map((f) => (kind === 'thuoc' ? scale : mark)(t, f)).join('')}</div>${v}`;
      } else head = (kind === 'thuoc' ? gauge(t.report) : line(t.report)) + v;
      if (open) body = `<div class="board" id="c-board" tabindex="-1">${board(t)}</div>`;
    }
    if (kind === 'phieu') {
      // closed it is only a name: nothing on it says whether you were right until you open it
      const told = !blank && !!t.report,
        title = blank ? 'Tự tính' : level === 'tu' ? 'Lời giải' : 'Bảng số';
      if (level === 'tu' && done && !fields.length && !t.report?.clearSpot) return '';
      body =
        open && told
          ? `<div class="board" id="c-board" tabindex="-1">${solve(t)}${more(t)}</div>${done && o.playing() ? '<button id="c-go" type="button">Chơi tiếp</button>' : ''}`
          : '';
      return `<div class="head"><h2>${title}</h2>${!open ? '' : told ? (done ? verdict(t) : '') : head}<button id="c-more" type="button" aria-expanded="${open}" aria-label="${open ? 'Đóng' : 'Mở'} ${title}">${chevron}</button></div>${body}`;
    }
    const btn = can
      ? `<button id="c-more" type="button" aria-expanded="${open}" aria-label="${open ? 'Thu gọn Bảng số' : 'Mở hết Bảng số'}">${chevron}</button>`
      : '';
    return `${body}<div class="head">${head}${btn}</div>`;
  }
  /* One card for every word, kept outside R because each draw replaces what is inside R.
     The first one waits, so crossing the slip shows nothing; the next word answers at once. */
  const tip = document.createElement('div');
  tip.id = 'coach-tip';
  tip.setAttribute('role', 'tooltip');
  R.after(tip);
  let at: HTMLElement | null = null,
    wait = 0,
    left = -Infinity;
  const showTip = (el: HTMLElement, now: boolean) => {
    window.clearTimeout(wait);
    if (el === at) return;
    const next = !!at || performance.now() - left < 300;
    const go = () => {
      if (!el.isConnected) return;
      at = el;
      tip.textContent = meaning(el.dataset.term as Term);
      tip.toggleAttribute('data-instant', next || now);
      const a = el.getBoundingClientRect(),
        b = R.getBoundingClientRect(),
        w = tip.offsetWidth,
        h = tip.offsetHeight,
        gap = 10,
        right = b.right + gap + w <= innerWidth - 8,
        side = right || b.left - gap - w >= 8;
      // beside the slip when there is room, so the numbers being explained stay readable
      const x = side
          ? right
            ? b.right + gap
            : b.left - gap - w
          : Math.min(Math.max(8, a.left), innerWidth - w - 8),
        below = a.bottom + gap + h <= innerHeight - 8,
        y = side
          ? Math.min(Math.max(8, a.top - 12), innerHeight - h - 8)
          : below
            ? a.bottom + gap
            : a.top - gap - h;
      tip.style.left = `${x}px`;
      tip.style.top = `${y}px`;
      tip.style.transformOrigin = side
        ? `${right ? 'left' : 'right'} 22px`
        : below
          ? 'top left'
          : 'bottom left';
      tip.dataset.on = '';
    };
    if (now || next) go();
    else wait = window.setTimeout(go, 300);
  };
  function hideTip() {
    window.clearTimeout(wait);
    if (!at) return;
    at = null;
    left = performance.now();
    delete tip.dataset.on;
  }
  const termAt = (e: Event) => (e.target as HTMLElement).closest<HTMLElement>('[data-term]');
  R.addEventListener('pointerover', (e) => {
    const el = termAt(e);
    if (el && e.pointerType !== 'touch') showTip(el, false);
  });
  R.addEventListener('pointerout', (e) => {
    const el = termAt(e);
    if (el && !el.contains(e.relatedTarget as Node | null)) hideTip();
  });
  R.addEventListener('focusin', (e) => {
    const el = termAt(e);
    if (el?.matches(':focus-visible')) showTip(el, true);
  });
  R.addEventListener('focusout', hideTip);
  R.addEventListener('scroll', hideTip, true);
  /* a click on a word must not take the keyboard away from the table */
  R.addEventListener('mousedown', (e) => {
    if (termAt(e)) e.preventDefault();
  });
  function draw() {
    const t = o.turn(),
      out = t && level !== 'tat' ? html(t) : '';
    R.hidden = !out;
    R.dataset.kind = kind;
    R.dataset.open = String(open);
    R.dataset.done = String(!!t?.action);
    if (out === drawn) return;
    const had = R.contains(document.activeElement) ? document.activeElement!.id : '',
      top = R.querySelector('.board')?.scrollTop ?? 0,
      notes = R.querySelector('details')?.open;
    drawn = out;
    hideTip();
    R.innerHTML = out;
    if (notes) R.querySelector('details')?.setAttribute('open', '');
    const b = R.querySelector('.board');
    if (b) b.scrollTop = top;
    if (had) R.querySelector<HTMLElement>(`#${had}`)?.focus({ preventScroll: true });
    o.layout();
  }
  R.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement,
      f = el.dataset.f as CoachField;
    if (!f) return;
    const raw = el.value.trim().replace(',', '.');
    text[f] = raw;
    const a: { -readonly [K in keyof CoachAnswers]: CoachAnswers[K] } = {};
    for (const k of fields) {
      const v = parseCoachAnswer(k, text[k] ?? '');
      if (v !== undefined) a[k] = v;
    }
    o.answer(a);
    if (el.type === 'range') {
      el.removeAttribute('data-blank');
      el.setAttribute('aria-valuetext', raw + unit(f));
      R.querySelector(`#v-${f}`)!.textContent = raw + unit(f);
    } else {
      const bad = coachAnswerError(f, raw);
      el.toggleAttribute('aria-invalid', !!bad);
      if (bad) el.setAttribute('aria-invalid', 'true');
      el.title = bad ?? '';
    }
    /* the page already shows what you typed: note it as drawn, or the next draw would build a new field and drop the caret at its start */
    const now = o.turn();
    if (now && level !== 'tat') drawn = html(now);
  });
  /* a tap on an untouched slider at its resting place still counts as a guess of 0 */
  R.addEventListener('change', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.type === 'range' && el.hasAttribute('data-blank'))
      el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  R.addEventListener('keydown', (e) => {
    const el = e.target as HTMLInputElement;
    if (e.key === 'Enter' && el.dataset.f) {
      const l = [...R.querySelectorAll<HTMLInputElement>('input')],
        i = l.indexOf(el);
      if (l[i + 1]) l[i + 1]!.focus();
      else el.blur();
    }
    if (e.key === 'Escape' && at) {
      e.stopPropagation();
      hideTip();
    } else if (e.key === 'Escape' && open) toggle();
  });
  const toggle = () => {
    open = !open;
    o.tick();
    draw();
  };
  R.addEventListener('click', (e) => {
    const el = e.target as HTMLElement,
      word = termAt(e);
    if (word) showTip(word, true);
    else if (el.closest('#c-see')) {
      seen = true;
      o.tick();
      draw();
      if (!e.detail) R.querySelector<HTMLElement>('input, #c-more')?.focus();
    } else if (el.closest('#c-more, #c-go')) toggle();
  });
  return {
    draw,
    setKind(k: Kind, l: Level) {
      if (k !== kind || l !== level) open = seen = false;
      kind = k;
      level = l;
      draw();
    },
    /** what can be asked is public: the street and whether there is something to call */
    begin(h: HandState, call: number, inPot: number) {
      text = {};
      open = seen = false;
      pay = call;
      pot = inPot;
      const st = h.street;
      fields = [
        ...(st === 'flop' || st === 'turn' ? ['outs', 'nextCardPercent'] : []),
        ...(st === 'flop' ? ['toRiverPercent'] : []),
        ...(call > 0 ? ['potOddsPercent'] : []),
      ] as CoachField[];
    },
    get open() {
      return open;
    },
    get reading() {
      const t = o.turn();
      return kind === 'phieu' && level !== 'tat' && open && !!t?.action && !!t.report && !R.hidden;
    },
  };
}
