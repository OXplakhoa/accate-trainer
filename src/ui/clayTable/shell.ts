/** The page around the 3D table. Every id is looked up inside the table's own root, never in the document. */
const icon = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;

const CHEVRON = icon('<path d="M9 5.5l6.5 6.5L9 18.5"/>').replace('<svg', '<svg class="chevron"');
export const SHELL = `
<div id="app">
  <div id="stage" aria-label="Bàn poker 3D"></div>
  <p id="loading" role="status">Đang bày bàn</p>
  <div id="plates" aria-hidden="true"></div>
  <div id="bets" aria-hidden="true"></div>
  <div id="pot"><span>Pot</span> <b id="pot-n">0</b></div>
  <div id="result" role="status" hidden><div><div id="result-t"></div><span id="why" hidden></span></div><button id="review" type="button" hidden>Xem lại</button><button id="new" type="button" hidden>Bàn mới</button><button id="next" type="button">Ván mới</button></div>
  <section id="dock" aria-label="Lượt của bạn">
    <div id="own"><p id="mine"><span>Chip của bạn </span><b id="mine-n"></b></p><button id="peek" type="button" hidden>${icon('<rect x="4" y="5" width="10" height="14" rx="2"/><path d="M14 7l4.4 1.2a2 2 0 011.4 2.4l-1.9 7a2 2 0 01-2.4 1.4L12 18.4"/>')}<span>Giữ để hé bài</span></button></div>
    <section id="coach" aria-label="Bảng số" hidden></section>
    <p id="swap" role="status" hidden></p>
    <div id="actions">
      <div id="chips"></div>
      <button id="undo" type="button" aria-label="Lấy lại một chip, giữ để lấy lại hết">${icon('<path d="M9 7L4.5 11.5 9 16"/><path d="M5 11.5h9a5 5 0 010 10h-2"/>')}<b id="undo-n">0</b></button>
      <div id="moves">
        <button id="fold" type="button">${icon('<rect x="7" y="3.5" width="10" height="13" rx="2"/><path d="M8 20.5h8"/>')}<span id="fold-t">Fold</span></button>
        <button id="main" type="button">${icon('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.4"/>')}<span id="main-t">Check</span> <b id="main-n"></b></button>
        <button id="raise" type="button">${icon('<path d="M12 19V5M6 11l6-6 6 6"/>')}<span id="raise-t">Raise</span> <b id="raise-n"></b></button>
        <button id="allin" type="button">${icon('<ellipse cx="12" cy="7" rx="7" ry="3"/><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/>')}<span id="allin-t">All-in</span> <b id="allin-n"></b></button>
      </div>
    </div>
  </section>
  <button id="room-snd" type="button" aria-label="Âm thanh phòng" aria-pressed="true">${icon('<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/><path class="off" d="M4 4l16 16"/>')}</button>
  <button id="toggle" type="button" aria-expanded="false" aria-controls="panel">${icon('<path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="2.6"/><circle cx="8" cy="16" r="2.6"/>')}<span>Tùy chọn</span></button>
  <aside id="panel" tabindex="-1" aria-label="Tùy chọn">
    <header><h1>Tùy chọn</h1><button id="close" type="button" aria-label="Đóng">${icon('<path d="M6 6l12 12M18 6L6 18"/>')}</button></header>
    <div id="rows">
      <section><h2>Theme <b id="theme-t"></b></h2><div data-group="phong" class="rooms"></div></section>
      <section class="group">
        <div class="line"><h2>Bảng số</h2><div data-group="so" class="seg"></div></div>
        <div class="line"><h2>Kiểu bảng</h2><div data-group="bang" class="seg"></div></div>
        <div class="line" data-row="cap"><h2>Cap mỗi vòng<small>Đổi từ ván sau</small></h2><div data-group="cap" class="seg"></div></div>
        <div class="line"><h2>Xem bài mọi người<small>Khi bạn đã fold</small></h2><div data-group="xem" class="seg"></div></div>
      </section>
      <section id="tools" class="group">
        <button type="button" data-open="exchange">${icon('<path d="M4 9h15l-4-4M20 15H5l4 4"/>')}<span>Đổi chip</span>${CHEVRON}</button>
        <button type="button" data-open="seats">${icon('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 5a3.5 3.5 0 010 6.6M18 14.6c2.1.8 3.5 2.8 3.5 5.4"/>')}<span>Quản lý ghế</span>${CHEVRON}</button>
        <button type="button" data-open="ledger">${icon('<path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2zM9.5 8.5h5M9.5 12.5h5"/>')}<span>Sổ phiên</span>${CHEVRON}</button>
        <button type="button" data-open="practice">${icon('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><path d="M12 11.9v.2"/>')}<span>Luyện spot này</span>${CHEVRON}</button>
        <button type="button" data-open="settings">${icon('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>')}<span>Cài đặt</span>${CHEVRON}</button>
      </section>
    </div>
  </aside>
</div>`;
