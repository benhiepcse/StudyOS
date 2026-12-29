/** Nơi có sẵn tên cho trình đọc màn hình thì tìm bằng tên đó; các nút khác mang `data-guide-id`. */
const NAMED: Record<string, string> = {
  menu: 'nav[aria-label="Menu chính"]',
  screens: "nav.sub-nav ul",
  search: 'button[aria-label="Tìm nhanh"]',
  add: 'button[aria-label="Thêm nhanh"]',
  bell: 'button[aria-label^="Thông báo"]',
  account: 'button[aria-label^="Tài khoản của"]',
  "calendar-view": '[role=radiogroup][aria-label="Cách xem"]',
  "task-view": '[role=radiogroup][aria-label="Cách xem"]',
  "task-list": '[role=region][aria-label="Danh sách task"]',
  "week-days": '[role=region][aria-label="Phiên làm việc trong tuần"]',
  "subject-list": '[role=region][aria-label="Danh sách môn học"]',
  "timer-mode": '[role=radiogroup][aria-label="Kiểu đồng hồ"]',
  "insights-period": '[role=radiogroup][aria-label="Xem theo"]',
  "ho-so": "#ho-so",
  "giao-dien": "#giao-dien",
  "mat-khau": "#mat-khau",
  "muc-diem": "#muc-diem",
  "nhac-han": "#nhac-han",
  "gio-hoc": "#gio-hoc",
};
/** Tên không có trong bảng trên là `data-guide-id`; thứ không phải một tên là bộ chọn CSS. */
export const selectorOf = (target: string) => NAMED[target] ?? (/^[a-z-]+$/.test(target) ? `[data-guide-id="${target}"]` : target);

/** Cái đang thấy được trên màn hình: menu của máy tính và của điện thoại có cùng tên. */
export const findTarget = (target: string) =>
  [...document.querySelectorAll<HTMLElement>(selectorOf(target))].find((el) => el.checkVisibility({ visibilityProperty: true }) && el.getBoundingClientRect().width > 0);
