const icon = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;

export const XIDACH_SHELL = `
<div id="xd-app">
  <div id="xd-stage" aria-label="Bàn Xì dách 3D"></div>
  <p id="xd-loading" role="status">Đang bày bàn</p>
  <div id="xd-plates"></div>

  <div id="xd-ev-toast" role="status" aria-live="polite" hidden></div>

  <div id="xd-top-right">
    <button id="xd-odds-toggle" type="button" aria-pressed="false" aria-controls="xd-odds">Xác suất</button>
    <button id="xd-snd" type="button" aria-label="Âm thanh phòng" aria-pressed="true">${icon('<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/><path class="off" d="M4 4l16 16"/>')}</button>
  </div>


  <div id="xd-debug" data-open="0">
    <button id="xd-debug-toggle" type="button" aria-expanded="false" aria-controls="xd-debug-box">Chỉnh</button>
    <div id="xd-debug-box" role="region" aria-label="Chỉnh bàn Xì dách">
      <div class="xd-dbg-head">
        <span>Chỉnh</span>
        <button id="xd-debug-close" type="button">Thu gọn</button>
      </div>
      <div id="xd-debug-body"></div>
    </div>
  </div>

  <div id="xd-result" role="status" hidden>
    <div class="xd-result-copy">
      <strong id="xd-result-head"></strong>
      <span id="xd-result-detail"></span>
    </div>
    <button id="xd-next" type="button">Ván mới</button>
  </div>

  <section id="xd-dock" aria-label="Điều khiển Xì dách">
    <p id="xd-rebuy" role="status" hidden></p>
    <section id="xd-odds" aria-label="Xác suất" hidden></section>
    <div id="xd-hero-bar">
      <span id="xd-hero-stack"></span>
      <span id="xd-hero-role" hidden></span>
      <span id="xd-hero-total" hidden></span>
    </div>
    <div id="xd-bet-bar" hidden>
      <div id="xd-bet-chips"></div>
      <button id="xd-deal" type="button" class="xd-btn-primary">Chia bài</button>
    </div>
    <div id="xd-play-bar" hidden>
      <button id="xd-hit" type="button" class="xd-btn-primary">Rút</button>
      <button id="xd-stand" type="button" class="xd-btn-sec">Dằn</button>
      <button id="xd-check-all" type="button" class="xd-btn-sec" hidden>Xét hết</button>
    </div>
  </section>
</div>`;
