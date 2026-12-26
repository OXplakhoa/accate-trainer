/** The page around the 3D table. Every id is looked up inside the table's own root, never in the document. */
const icon = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;

export const SHELL = `
<div id="app">
  <div id="stage" aria-label="Bàn poker 3D"></div>
  <p id="loading" role="status">Đang bày bàn</p>
  <div id="plates" aria-hidden="true"></div>
  <div id="bets" aria-hidden="true"></div>
  <div id="pot"><span>Pot</span> <b id="pot-n">0</b></div>
  <div id="result" role="status" hidden><div><b id="result-t"></b><span id="why" hidden></span></div><button id="review" type="button" hidden>Xem lại</button><button id="new" type="button" hidden>Bàn mới</button><button id="next" type="button">Ván mới</button></div>
  <section id="dock" aria-label="Lượt của bạn">
    <button id="peek" type="button" hidden>${icon('<rect x="4" y="5" width="10" height="14" rx="2"/><path d="M14 7l4.4 1.2a2 2 0 011.4 2.4l-1.9 7a2 2 0 01-2.4 1.4L12 18.4"/>')}<span>Giữ để hé bài</span></button>
    <section id="coach" aria-label="Bảng số" hidden></section>
    <p id="swap" role="status" hidden></p>
    <div id="actions">
      <div id="chips"></div>
      <button id="undo" type="button" aria-label="Lấy lại một chip, giữ để lấy lại hết">${icon('<path d="M9 7L4.5 11.5 9 16"/><path d="M5 11.5h9a5 5 0 010 10h-2"/>')}<b id="undo-n">0</b></button>
      <div id="moves">
        <button id="fold" type="button">${icon('<rect x="7" y="3.5" width="10" height="13" rx="2"/><path d="M8 20.5h8"/>')}<span id="fold-t">Fold</span></button>
        <button id="main" type="button">${icon('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.4"/>')}<span id="main-t">Check</span> <b id="main-n"></b></button>
        <button id="raise" type="button">${icon('<path d="M12 19V5M6 11l6-6 6 6"/>')}<span id="raise-t">Raise</span> <b id="raise-n"></b></button>
      </div>
    </div>
  </section>
  <button id="room-snd" type="button" aria-label="Âm thanh phòng" aria-pressed="true">${icon('<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/><path class="off" d="M4 4l16 16"/>')}</button>
  <button id="toggle" type="button" aria-expanded="false" aria-controls="panel">${icon('<path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="2.6"/><circle cx="8" cy="16" r="2.6"/>')}<span>Tùy chọn</span></button>
  <aside id="panel" aria-label="Tùy chọn">
    <header><h1>Tùy chọn</h1><button id="close" type="button" aria-label="Đóng">${icon('<path d="M6 6l12 12M18 6L6 18"/>')}</button></header>
    <div id="rows">
      <section><h2>Theme <b id="theme-t"></b></h2><div data-group="phong" class="rooms"></div></section>
      <section class="line"><h2>Bảng số</h2><div data-group="so" class="seg"></div></section>
      <section class="line"><h2>Kiểu bảng</h2><div data-group="bang" class="seg"></div></section>
      <section id="tools"><button type="button" data-open="exchange">Đổi chip</button><button type="button" data-open="ledger">Sổ phiên</button><button type="button" data-open="seats">Quản lý ghế</button><button type="button" data-open="practice">Luyện spot này</button><button type="button" data-open="settings">Cài đặt</button></section>
    </div>
  </aside>
</div>`;
