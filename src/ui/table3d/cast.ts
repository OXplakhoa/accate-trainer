/** rooms and seat names, the same at the poker table and the xì dách one */
export const ROOMS: [string, string][] = [
  ['lounge', 'Nhung đỏ'],
  ['cellar', 'Hầm rượu'],
  ['train', 'Tàu đêm'],
  ['cafe', 'Cà phê'],
  ['mua', 'Mái hiên mưa'],
  ['living', 'Phòng khách'],
  ['rooftop', 'Hoàng hôn'],
  ['viahe', 'Vỉa hè'],
];

export const SEAT_NAMES_VI: Readonly<Record<string, string>> = Object.freeze({
  hero: 'Bạn',
  da: 'Đá',
  ca: 'Cá',
  cao: 'Cáo',
  soi: 'Sói',
  dien: 'Điên',
  'dai-gia': 'Đại gia',
  tho: 'Thỏ',
  bay: 'Bẫy',
  nong: 'Nóng',
});
