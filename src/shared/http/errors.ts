/** Lỗi của hợp đồng API, dùng chung cho server và trình duyệt. */
const MESSAGES = {
  VALIDATION: "Dữ liệu chưa hợp lệ. Kiểm tra lại các trường được đánh dấu.",
  UNAUTHENTICATED: "Phiên đăng nhập đã hết. Hãy đăng nhập lại.",
  INVALID_CREDENTIALS: "Tên tài khoản hoặc mật khẩu không đúng",
  EMAIL_NOT_CONFIRMED: "Tài khoản chưa được kích hoạt. Hãy liên hệ người cấp tài khoản.",
  RECOVERY_REQUIRED: "Liên kết đặt lại mật khẩu không còn hiệu lực. Hãy yêu cầu liên kết mới.",
  OTHER_PERSON: "Trình duyệt này đã chuyển sang tài khoản khác nên chưa có gì được lưu. Trang sẽ tải lại.",
  FORBIDDEN: "Yêu cầu bị từ chối.",
  NOT_FOUND: "Không tìm thấy nội dung này.",
  VERSION_CONFLICT: "Nội dung đã được sửa ở nơi khác. Tải lại rồi thử lại.",
  IDEMPOTENCY_MISMATCH: "Yêu cầu này đã được gửi với nội dung khác.",
  SEMESTER_NOT_EMPTY: "Học kỳ này còn môn học, tính cả môn đã lưu trữ. Hãy chuyển hoặc xóa các môn đó trước.",
  INVALID_TRANSITION: "Không thể chuyển sang trạng thái này.",
  TASK_COMPLETED: "Task này đã xong. Mở lại task trước khi xếp giờ.",
  TIME_BLOCK_OVERLAP: "Giờ này đã có phiên khác. Hãy chọn giờ khác.",
  TIME_BLOCK_LOCKED: "Phiên đang khóa. Mở khóa trước khi đổi giờ.",
  EVENT_LOCKED: "Sự kiện đang khóa. Mở khóa trước khi đổi giờ.",
  EXAM_LOCKED: "Giờ thi luôn khóa trên lịch. Đổi ngày giờ ở trang Lịch thi.",
  GRADES_REPLACED: "Đổi cách nhập sẽ bỏ điểm đang có của môn này. Hãy xác nhận trước khi lưu.",
  FOCUS_RUNNING: "Bạn đang có một phiên học chưa kết thúc. Mở phiên đó, hoặc kết thúc nó rồi bắt đầu phiên mới.",
  FOCUS_OVERLAP: "Khoảng giờ này đã có giờ học khác. Hãy chọn giờ khác.",
  STALE_PLAN: "Lịch đã đổi từ lúc tạo đề xuất, hoặc đề xuất đã hết hạn. Hãy tạo lại đề xuất.",
  STUDY_PLAN_CHANGED: "Lịch, giờ rảnh hoặc nội dung môn đã đổi từ lúc xem trước. Hãy xem lại bản mới rồi lưu.",
  PLAN_NOT_LATEST: "Chỉ hoàn tác được lần xếp lịch gần nhất, và chỉ một lần.",
  INVITE_INVALID: "Mã mời này không dùng được. Hãy xin nhóm một mã mới.",
  HUB_REMOVED: "Bạn đã bị đưa ra khỏi nhóm này. Nhóm phải biểu quyết nhận lại thì bạn mới vào được.",
  HUB_FULL: "Nhóm đã đủ 50 người.",
  HUB_LIMIT: "Bạn đã ở trong 50 nhóm, mức tối đa. Hãy rời bớt một nhóm.",
  INVITE_LIMIT: "Nhóm đang có 20 lời mời còn hạn. Hãy thu hồi bớt rồi tạo mới.",
  VOTE_CLOSED: "Biểu quyết này đã kết thúc.",
  VOTE_NOT_ALLOWED: "Bạn không làm được việc này trong biểu quyết, hoặc nhóm chưa đủ người.",
  VOTE_WAIT: "Việc này đang được biểu quyết, hoặc chưa qua 24 giờ kể từ lần trước.",
  NOT_ASSIGNEE: "Chỉ người đang làm task này mới đổi được tiến độ của nó.",
  PARTS_OPEN: "Task chỉ ở cột Xong khi mọi người làm đều đã xong phần của mình.",
  SPRINT_ACTIVE: "Nhóm đang chạy một Sprint khác. Hãy kết thúc Sprint đó trước.",
  SPRINT_CLOSED: "Sprint này đã kết thúc nên không nhận thêm task.",
  HUB_TASK_LIMIT: "Nhóm đã đủ 1000 task hoặc 100 Sprint chưa xong, mức tối đa. Hãy xóa bớt rồi thử lại.",
  LIST_LIMIT: "Danh sách này đã đủ số lượng tối đa nên không thêm được nữa.",
  DEPENDENCY_LOOP: "Hai task sẽ chờ lẫn nhau, có thể qua các task khác, kể cả task trong thùng rác. Hãy bỏ bớt một phụ thuộc trước.",
  NOT_AUTHOR: "Chỉ người viết mới sửa hoặc xóa được bình luận này.",
  LESSON_HAS_TASK: "Bài này đang có task. Thêm bài con thì task sẽ chuyển sang bài con đầu tiên.",
  IMAGE_TOO_LARGE: "Ảnh lớn quá 5 MB. Hãy chọn ảnh nhỏ hơn.",
  IMAGE_INVALID: "Không đọc được ảnh này. Hãy chọn ảnh PNG, JPEG hoặc WebP, tối đa 40 triệu điểm ảnh.",
  FILE_TOO_LARGE: "File lớn quá 25 MB. Hãy để file ở Google Drive rồi gắn link.",
  FILE_TYPE: "Chưa nhận loại file này. Hãy chọn PDF, Word, PowerPoint, Excel, ảnh PNG, JPEG, WebP hoặc file zip.",
  FILE_INVALID: "File này rỗng, hỏng, hoặc nội dung không khớp với đuôi file.",
  HUB_STORAGE_FULL: "Nhóm đã dùng gần hết 500 MB nên không đủ chỗ cho file này. Hãy xóa bớt file, hoặc để ở Google Drive rồi gắn link.",
  APP_STORAGE_FULL: "Kho file của app đã gần đầy. Hãy xóa bớt file, hoặc để ở Google Drive rồi gắn link.",
  RATE_LIMITED: "Bạn thao tác quá nhanh. Thử lại sau ít phút.",
  BUSY: "Máy chủ đang quá đông. Đợi vài giây rồi thử lại.",
  INTERNAL: "Có lỗi xảy ra. Thử lại sau ít phút.",
} as const;

/** Mã người dùng mà trang được dựng cho. Chỉ để phát hiện trang cũ, không phải để xác thực. */
export const PERSON_HEADER = "X-Person";

export type ErrorCode = keyof typeof MESSAGES;

/** `details` được gửi về trình duyệt: không đưa SQL, token hay dữ liệu của người khác vào đây. */
export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: ErrorCode, status: number, details?: unknown) {
    super(MESSAGES[code]);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

/** Lỗi 422. Khóa của `fields` là đường dẫn trường (`items.1.title`), tên header, hoặc `_` cho cả thân yêu cầu. */
export function invalid(fields: Record<string, string[]>): ApiError {
  return new ApiError("VALIDATION", 422, { fields });
}
