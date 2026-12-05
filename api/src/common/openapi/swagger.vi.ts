import type { OpenAPIObject, OperationObject } from '@nestjs/swagger';

/**
 * Vietnamese documentation layer for the generated OpenAPI document.
 *
 * Keeping the localization here (instead of in every controller decorator) makes
 * it possible to review the whole API text in one place, keeps the code free of
 * long prose, and guarantees that every operation is covered: the OpenAPI E2E
 * test asserts that no operation keeps its English fallback summary.
 */

export const API_DESCRIPTION = `**MyWorkspace** — API cho một không gian làm việc cá nhân, tự host, **một người dùng duy nhất**.

## Xác thực (không dùng Google/OAuth)

1. \`GET /api/v1/auth/setup-status\` → nếu \`installed: false\`, giao diện hiển thị **màn hình cài đặt**.
2. \`POST /api/v1/auth/setup\` tạo tài khoản chủ sở hữu duy nhất (email + mật khẩu), đồng thời tạo workspace và bảng mặc định. Endpoint này chỉ chạy được khi chưa có tài khoản; gọi lại sẽ trả \`409 INSTALL_COMPLETED\`.
3. \`POST /api/v1/auth/login\` đăng nhập bằng email + mật khẩu.

Thành công ở bước 2 hoặc 3 sẽ đặt **2 cookie HttpOnly**:
- \`myworkspace.sid\` — phiên đăng nhập ngắn hạn (mặc định 24 giờ tuyệt đối, 2 giờ không hoạt động);
- \`myworkspace.refresh\` — refresh token xoay vòng (mặc định 30 ngày), dùng qua \`POST /auth/refresh\`.

Không có token nào lộ ra JavaScript; trình duyệt tự gửi cookie. Khi dùng **Try it out** ngay trên trang Swagger này, hãy gọi \`POST /auth/login\` trước — cookie sẽ được lưu cho cùng origin của API.

## Quy ước chung

- Base path: \`/api/v1\`.
- Mọi endpoint (trừ các endpoint công khai của tag \`auth\` và \`health\`) đều **yêu cầu cookie phiên**; thiếu hoặc hết hạn → \`401 UNAUTHENTICATED\`.
- Mọi dữ liệu được giới hạn trong workspace của chủ sở hữu; id của workspace khác trả \`404\` (không phân biệt "không tồn tại" và "không có quyền"). Không có role/phân quyền: instance chỉ có **một** chủ sở hữu, nên "authorization" = phiên hợp lệ + đúng workspace.
- Thời gian là chuỗi ISO-8601 UTC (ví dụ \`2026-11-19T04:30:00.000Z\`). Riêng nhắc nhở nhận **giờ địa phương** + **IANA timezone** để server tự xử lý DST.
- Danh sách trả \`{ data: T[], meta: { page, limit, total, totalPages } }\`; \`limit\` tối đa 100.
- Lỗi trả \`{ statusCode, code, message, details?, requestId }\`; \`details\` là mảng \`{ field, message }\` khi validate thất bại. \`requestId\` dùng để tra log.
- Xoá thành công trả \`204 No Content\`.
- Giới hạn tần suất: 180 request/phút/IP cho toàn API; đăng nhập 10/phút; cài đặt 30/phút; refresh 60/phút; các endpoint có thể gọi ra ngoài (tạo bookmark/tải lại preview 30/phút, gửi thử provider 10/phút, gửi lại mã xác minh 5/phút) bị giới hạn chặt hơn.

## Quan hệ dữ liệu

Workspace → Board → Column → Task → (Checklist, Label, Bookmark liên kết).
Bookmark thuộc Workspace, có thể nằm trong Collection và gắn Tag.
Reminder có thể trỏ tới Task, Bookmark hoặc đứng độc lập; được gửi tới các kênh thông báo đã xác minh.`;

export const TAG_DESCRIPTIONS: Record<string, string> = {
  auth: 'Cài đặt lần đầu, đăng nhập cục bộ, phiên, refresh token và cài đặt tài khoản.',
  workspaces: 'Không gian làm việc hiện tại của chủ sở hữu.',
  boards: 'Bảng Kanban, các cột mặc định và thao tác trên bảng.',
  columns: 'Đổi tên, sắp xếp lại và xoá cột.',
  tasks: 'Công việc: tạo, sửa, xoá, kéo-thả và checklist.',
  checklists: 'Cập nhật, hoàn thành, sắp xếp và xoá mục checklist.',
  labels: 'Nhãn công việc dùng chung trong workspace.',
  bookmarks: 'Bookmark, tag và bản xem trước metadata (chống SSRF).',
  'bookmark-collections': 'Bộ sưu tập bookmark.',
  tags: 'Danh sách thẻ (tags) kèm số lượng sử dụng trong workspace.',
  reminders: 'Nhắc nhở theo múi giờ địa phương, lịch sử gửi và huỷ.',
  'notification-channels':
    'Kênh nhận thông báo Telegram/Email và xác minh chat.',
  settings: 'Cấu hình nhà cung cấp gửi (Resend, R2, Firecrawl) theo tài khoản.',
  storage: 'Tải lên, đọc và xoá ảnh bìa công việc trên Cloudflare R2.',
  attachments:
    'Tệp đính kèm đa định dạng (PDF, Markdown, TXT, ZIP, ảnh) cho công việc và ghi chú.',
  agenda:
    'Tổng hợp công việc quá hạn, hôm nay, sắp tới và nhắc nhở xuyên suốt mọi workspace.',
  calendar:
    'Cấp/thu hồi link lịch cá nhân (.ics) chỉ đọc cho Google/Apple Calendar.',
  notes:
    'Ghi chú Markdown thuộc workspace, hỗ trợ ghim, thẻ và liên kết công việc/bookmark.',
  inbox:
    'Hộp thư ghi nhanh (Quick-Capture Inbox) và chuyển đổi sang công việc, bookmark hoặc ghi chú.',
  tokens:
    'Quản lý Personal Access Tokens (PAT) có phạm vi quyền cho tiện ích mở rộng và CLI.',
  capture:
    'Thu thập nhanh bookmark có chống trùng lặp URL cho Browser Clipper và Bookmarklet.',
  events:
    'Luồng sự kiện thời gian thực (Server-Sent Events) đồng bộ đa thiết bị.',
  'data-portability':
    'Xuất dữ liệu JSON/Markdown ZIP, nhập bookmark HTML/CSV và sao lưu mã hoá tự động lên R2.',
  ai: 'Tính năng AI tùy chọn (BYOK): tóm tắt bookmark, gợi ý checklist và tìm kiếm ngữ nghĩa.',
  search: 'Tìm kiếm toàn cục công việc, bookmark, nhắc nhở và ghi chú.',
  health: 'Kiểm tra tiến trình còn sống và các phụ thuộc đã sẵn sàng.',
};

export type OperationAuth = 'session' | 'public';

export interface VietnameseOperationDoc {
  summary: string;
  description: string;
  auth: OperationAuth;
}

export const OPERATION_DOCS: Record<string, VietnameseOperationDoc> = {
  // ------------------------------------------------------------------- auth
  Auth_setupStatus: {
    summary: 'Kiểm tra instance đã được cài đặt chưa',
    description:
      '**Công khai.** Dùng ở bước khởi động của giao diện để quyết định hiển thị màn hình cài đặt hay màn hình đăng nhập.\n\n- `installed: false` — database chưa có tài khoản chủ sở hữu; chỉ `POST /auth/setup` mới tạo được.\n- `installed: true` — đã có tài khoản; dùng `POST /auth/login`.',
    auth: 'public',
  },
  Auth_setup: {
    summary: 'Cài đặt lần đầu: tạo tài khoản chủ sở hữu',
    description:
      '**Công khai, chỉ chạy được khi chưa có tài khoản.** Tạo tài khoản duy nhất (email + mật khẩu), workspace và bảng mặc định với 3 cột, sau đó đặt cookie phiên + refresh và trả về hồ sơ — người dùng đã đăng nhập ngay khi hoàn tất.\n\n- Mật khẩu 12–128 ký tự, được băm bằng scrypt.\n- Email được chuẩn hoá (trim + lowercase) và là duy nhất.\n- Chống cài đặt trùng: kiểm tra + tạo nằm trong một transaction `SERIALIZABLE`, request thua nhận `409 INSTALL_COMPLETED`.\n- Giới hạn 30 request/phút.',
    auth: 'public',
  },
  Auth_login: {
    summary: 'Đăng nhập bằng email và mật khẩu',
    description:
      '**Công khai.** Xác thực email + mật khẩu và đặt cookie phiên + refresh.\n\n- Sai email hoặc sai mật khẩu đều trả `401 INVALID_CREDENTIALS` với cùng thông điệp và thời gian xử lý tương đương (không tiết lộ email nào tồn tại).\n- Mật khẩu dùng scrypt; hash cũ sẽ tự được nâng cấp khi tham số thay đổi.\n- Giới hạn 10 request/phút/IP.',
    auth: 'public',
  },
  Auth_refresh: {
    summary: 'Xoay refresh token và cấp phiên mới',
    description:
      '**Công khai nhưng cần cookie `myworkspace.refresh`.** Token cũ bị thu hồi nguyên tử, phiên cũ bị huỷ, phiên mới + refresh mới được phát hành và ghi lại cookie; trả hồ sơ hiện tại.\n\n- `401 UNAUTHENTICATED` khi thiếu cookie, token hết hạn, hoặc token đã bị xoay trước đó (bị coi là bị đánh cắp → thu hồi toàn bộ "family" refresh token).\n- Frontend chỉ nên gọi **một lần** cho mỗi chuỗi 401 (dùng một promise dùng chung) rồi thử lại request ban đầu.\n- Giới hạn 60 request/phút.',
    auth: 'public',
  },
  Auth_me: {
    summary: 'Hồ sơ chủ sở hữu và workspace hiện tại',
    description:
      'Trả tài khoản đang đăng nhập kèm workspace. Dùng để khôi phục trạng thái đăng nhập khi tải trang; `401` nghĩa là chưa đăng nhập (không phải lỗi hệ thống).',
    auth: 'session',
  },
  Auth_updateMe: {
    summary: 'Cập nhật cài đặt tài khoản',
    description:
      'Đổi `displayName` (1–80 ký tự) và/hoặc `timezone` (IANA, ví dụ `Asia/Bangkok`). Múi giờ ảnh hưởng tới dashboard và giá trị mặc định của nhắc nhở.\n\n- `400 TIMEZONE_INVALID` nếu múi giờ không hợp lệ.',
    auth: 'session',
  },
  Auth_changePassword: {
    summary: 'Đổi mật khẩu tài khoản',
    description:
      'Cần mật khẩu hiện tại. Phiên hiện tại vẫn hợp lệ sau khi đổi; các trình duyệt khác giữ phiên của họ tới khi hết hạn hoặc bị thu hồi.\n\n- `400 INVALID_CREDENTIALS` nếu mật khẩu hiện tại sai.\n- Mật khẩu mới 12–128 ký tự.',
    auth: 'session',
  },
  Auth_logout: {
    summary: 'Thu hồi phiên và refresh token, xoá cookie',
    description:
      '**Công khai** để phiên đã hết hạn vẫn đăng xuất được. Thu hồi phiên hiện tại và toàn bộ family refresh token, sau đó xoá cả hai cookie. Gọi khi chưa đăng nhập cũng an toàn (no-op).',
    auth: 'public',
  },

  // -------------------------------------------------------------- workspaces
  Workspaces_list: {
    summary: 'Danh sách workspace của tài khoản',
    description:
      'Trả toàn bộ workspace thuộc quyền sở hữu của người dùng hiện tại.',
    auth: 'session',
  },
  Workspaces_current: {
    summary: 'Workspace hiện tại',
    description:
      'Trả workspace đang kích hoạt cho phiên hiện tại (`X-Workspace-Id` hoặc workspace mặc định).',
    auth: 'session',
  },
  Workspaces_create: {
    summary: 'Tạo workspace mới',
    description: 'Tạo thêm một workspace độc lập kèm bảng Kanban mặc định.',
    auth: 'session',
  },
  Workspaces_update: {
    summary: 'Đổi tên workspace',
    description: 'Cập nhật tên của một workspace thuộc quyền sở hữu.',
    auth: 'session',
  },
  Workspaces_delete: {
    summary: 'Xoá workspace',
    description:
      'Xoá workspace cùng toàn bộ dữ liệu bên trong. Không thể xoá workspace cuối cùng.',
    auth: 'session',
  },

  // ------------------------------------------------------------------ boards
  Boards_list: {
    summary: 'Danh sách bảng kèm cột',
    description:
      'Trả tất cả bảng của workspace, sắp theo `position`, kèm các cột đã sắp xếp và `taskCount` cho từng cột. Dùng để dựng màn hình Kanban.',
    auth: 'session',
  },
  Boards_create: {
    summary: 'Tạo bảng',
    description:
      'Tạo bảng mới với tên và (tuỳ chọn) danh sách cột ban đầu; mặc định là `To do / In progress / Done`. Bảng mới nằm cuối danh sách.\n\n- `400 VALIDATION_FAILED` khi tên rỗng hoặc quá dài.',
    auth: 'session',
  },
  Boards_update: {
    summary: 'Đổi tên hoặc đổi thứ tự bảng',
    description:
      'Cập nhật `name` và/hoặc `position` (0-based). Khi đổi `position`, toàn bộ thứ tự bảng được đánh lại liền mạch trong một transaction.',
    auth: 'session',
  },
  Boards_remove: {
    summary: 'Xoá bảng, cột và công việc bên trong',
    description:
      'Xoá bảng cùng toàn bộ cột, công việc, checklist và liên kết nhãn/bookmark thuộc bảng (cascade). Thứ tự các bảng còn lại được đánh lại.\n\n- `404 NOT_FOUND` nếu bảng không thuộc workspace.',
    auth: 'session',
  },
  Boards_createColumn: {
    summary: 'Thêm cột vào bảng',
    description:
      'Tạo cột mới trong bảng, chèn tại `position` (mặc định cuối) và đánh lại vị trí các cột.\n\n- `404 NOT_FOUND` nếu bảng không tồn tại trong workspace.',
    auth: 'session',
  },

  // ----------------------------------------------------------------- columns
  Columns_reorder: {
    summary: 'Lưu thứ tự đầy đủ của các cột',
    description:
      'Nhận `boardId` và `columnIds` phải chứa **toàn bộ** cột của bảng, mỗi cột đúng một lần. Vị trí được ghi trong một transaction `SERIALIZABLE`.\n\n- `400 BAD_REQUEST` nếu danh sách thiếu/thừa/trùng id.\n- `404 NOT_FOUND` nếu bảng không thuộc workspace.',
    auth: 'session',
  },
  Columns_update: {
    summary: 'Đổi tên hoặc di chuyển cột',
    description:
      'Cập nhật `name` và/hoặc `position` của cột trong bảng của nó; các cột khác được đánh lại vị trí.',
    auth: 'session',
  },
  Columns_remove: {
    summary: 'Xoá cột rỗng',
    description:
      'Chỉ xoá được cột không còn công việc nào.\n\n- `409 COLUMN_NOT_EMPTY` kèm `details.taskCount` nếu cột còn công việc — hãy chuyển hoặc xoá công việc trước.',
    auth: 'session',
  },

  // ------------------------------------------------------------------- tasks
  Tasks_list: {
    summary: 'Danh sách công việc (có lọc và phân trang)',
    description:
      'Lọc theo `boardId`, `columnId`, `labelId`, `status` (`open | completed | all`), `search` (không phân biệt hoa thường trên tiêu đề + mô tả). Sắp xếp theo vị trí cột rồi vị trí công việc.\n\nTrả `{ data, meta }` với `page`/`limit`; `limit` mặc định 50, tối đa 100.',
    auth: 'session',
  },
  Tasks_create: {
    summary: 'Tạo công việc ở cuối cột',
    description:
      'Tạo công việc mới trong `columnId` (phải thuộc `boardId`), thêm vào cuối cột. Có thể gán `priority`, `dueAt` (ISO-8601), `labelIds` và `bookmarkIds`.\n\n- `400 BAD_REQUEST` nếu cột không thuộc bảng.\n- `404 NOT_FOUND` nếu label/bookmark không tồn tại trong workspace.',
    auth: 'session',
  },
  Tasks_get: {
    summary: 'Chi tiết một công việc',
    description:
      'Trả công việc kèm checklist, nhãn và id các bookmark liên kết.\n\n- `404 NOT_FOUND` nếu không thuộc workspace.',
    auth: 'session',
  },
  Tasks_update: {
    summary: 'Cập nhật công việc, nhãn và bookmark liên kết',
    description:
      'Sửa `title`, `description`, `priority`, `dueAt` (`null` để xoá), `isCompleted` (đặt/xoá `completedAt`), chuyển `columnId` (thêm vào cuối cột mới) và thay thế `labelIds`/`bookmarkIds`.\n\n- `404 NOT_FOUND` nếu công việc hoặc id liên kết không thuộc workspace.',
    auth: 'session',
  },
  Tasks_remove: {
    summary: 'Xoá công việc',
    description:
      'Xoá công việc cùng checklist và liên kết; các nhắc nhở đang chờ trỏ tới công việc này bị **huỷ** trong cùng transaction.\n\n- `404 NOT_FOUND` nếu không thuộc workspace.',
    auth: 'session',
  },
  Tasks_archive: {
    summary: 'Lưu trữ công việc',
    description:
      'Chuyển công việc vào kho lưu trữ (`archivedAt`) và đánh lại vị trí các công việc đang mở trong cột.',
    auth: 'session',
  },
  Tasks_restore: {
    summary: 'Khôi phục công việc đã lưu trữ',
    description:
      'Đưa công việc từ kho lưu trữ trở lại cuối cột ban đầu (hoặc cột đầu tiên của bảng).',
    auth: 'session',
  },
  Tasks_move: {
    summary: 'Kéo-thả: chuyển công việc tới cột/vị trí mới',
    description:
      'Chuyển công việc sang `columnId` tại `index` (0-based, tự kẹp vào độ dài cột). Vị trí của cả cột nguồn và cột đích được đánh lại liền mạch trong transaction `SERIALIZABLE`, nên thứ tự luôn bền vững và không trùng.\n\n- `400 BAD_REQUEST` nếu cột đích không thuộc bảng của công việc.\n- `404 NOT_FOUND` nếu công việc không thuộc workspace.',
    auth: 'session',
  },
  Tasks_addChecklistItem: {
    summary: 'Thêm mục checklist',
    description:
      'Thêm mục vào checklist của công việc, chèn tại `position` (mặc định cuối) và đánh lại thứ tự.\n\n- `404 NOT_FOUND` nếu công việc không thuộc workspace.',
    auth: 'session',
  },

  // --------------------------------------------------------------- checklist
  Checklist_update: {
    summary: 'Sửa, hoàn thành hoặc đổi thứ tự mục checklist',
    description:
      'Cập nhật `text`, `completed` và/hoặc `position`; khi đổi vị trí, các mục còn lại được đánh lại thứ tự.\n\n- `404 NOT_FOUND` nếu mục không thuộc workspace.',
    auth: 'session',
  },
  Checklist_remove: {
    summary: 'Xoá mục checklist',
    description:
      'Xoá mục và đánh lại thứ tự các mục còn lại.\n\n- `404 NOT_FOUND` nếu không thuộc workspace.',
    auth: 'session',
  },

  // ------------------------------------------------------------------ labels
  Labels_list: {
    summary: 'Danh sách nhãn',
    description: 'Trả toàn bộ nhãn của workspace, sắp theo tên.',
    auth: 'session',
  },
  Labels_create: {
    summary: 'Tạo nhãn',
    description:
      'Tạo nhãn `{ name (≤40), color (#RRGGBB) }`. Tên nhãn là duy nhất trong workspace.\n\n- `409 DUPLICATE_RESOURCE` nếu tên đã tồn tại.',
    auth: 'session',
  },
  Labels_update: {
    summary: 'Đổi tên hoặc màu nhãn',
    description:
      'Cập nhật `name` và/hoặc `color`.\n\n- `409 DUPLICATE_RESOURCE` nếu đổi sang tên đã có.',
    auth: 'session',
  },
  Labels_remove: {
    summary: 'Xoá nhãn',
    description:
      'Xoá nhãn và gỡ liên kết khỏi các công việc; công việc vẫn giữ nguyên.\n\n- `404 NOT_FOUND` nếu không thuộc workspace.',
    auth: 'session',
  },

  // --------------------------------------------------------------- bookmarks
  Bookmarks_list: {
    summary: 'Danh sách bookmark (lọc + phân trang)',
    description:
      'Lọc theo `collectionId`, `tag` (tên chính xác), `search` (tiêu đề/mô tả/URL) và `previewStatus` (`PENDING | READY | FAILED | MANUAL`). Trả `{ data, meta }`.',
    auth: 'session',
  },
  Bookmarks_extract: {
    summary: 'Trích xuất metadata URL bằng Firecrawl',
    description:
      'Lấy nhanh tiêu đề, mô tả, ảnh xem trước và favicon từ URL trước khi lưu bookmark.',
    auth: 'session',
  },
  Bookmarks_create: {
    summary: 'Tạo bookmark và xếp hàng lấy bản xem trước',
    description:
      'Lưu URL và trả về ngay. Nếu **không** gửi `title`/`description`, bookmark ở trạng thái `PENDING` và worker sẽ tải metadata (Open Graph/Twitter) trong nền; nếu có metadata do người dùng nhập, trạng thái là `MANUAL` và không tải.\n\n- URL phải là `http(s)` tuyệt đối, không chứa thông tin đăng nhập; nếu không → `400 BAD_REQUEST`.\n- URL nội bộ/loopback vẫn lưu được nhưng bản xem trước sẽ `FAILED` với lý do an toàn (chống SSRF).\n- Tag được trim, khử trùng lặp (không phân biệt hoa thường) và tạo khi cần.',
    auth: 'session',
  },
  Bookmarks_get: {
    summary: 'Chi tiết bookmark',
    description:
      'Trả bookmark kèm tag và id các công việc đang liên kết.\n\n- `404 NOT_FOUND` nếu không thuộc workspace.',
    auth: 'session',
  },
  Bookmarks_update: {
    summary: 'Cập nhật bookmark / metadata thủ công',
    description:
      'Đổi `url` → bản xem trước về `PENDING` và được tải lại. Sửa `title`, `description`, `imageUrl`, `faviconUrl` → chuyển `MANUAL` để worker không ghi đè. `collectionId: null` để gỡ khỏi bộ sưu tập; `tags` thay thế toàn bộ tag.',
    auth: 'session',
  },
  Bookmarks_remove: {
    summary: 'Xoá bookmark',
    description:
      'Xoá bookmark và liên kết; nhắc nhở đang chờ trỏ tới bookmark bị **huỷ** trong cùng transaction.\n\n- `404 NOT_FOUND` nếu không thuộc workspace.',
    auth: 'session',
  },
  Bookmarks_refreshPreview: {
    summary: 'Tải lại bản xem trước',
    description:
      'Đặt lại `previewStatus` về `PENDING` và xếp hàng tải lại metadata; trả `202` kèm bookmark ngay (không chờ tải xong). Nếu URL đang bị chặn/không phải HTML, trạng thái sẽ chuyển `FAILED` kèm `previewError` (đã lược bỏ thông tin nhạy cảm).',
    auth: 'session',
  },
  Bookmarks_reader: {
    summary: 'Đọc bản lưu ngoại tuyến (Reader View) của bookmark',
    description:
      'Trả nội dung Markdown, văn bản thuần, số từ, thời gian đọc ước tính và tóm tắt AI (nếu có) đã chụp của bookmark.',
    auth: 'session',
  },
  Bookmarks_captureSnapshot: {
    summary: 'Chụp hoặc làm mới bản lưu ngoại tuyến của bookmark',
    description:
      'Trích xuất lại nội dung bài viết qua Firecrawl (nếu đã cấu hình) hoặc trình trích xuất HTML cục bộ để lưu làm snapshot đọc ngoại tuyến và phục vụ tìm kiếm toàn văn.',
    auth: 'session',
  },

  // ------------------------------------------------------------- collections
  Collections_list: {
    summary: 'Danh sách bộ sưu tập bookmark',
    description:
      'Trả các bộ sưu tập kèm `bookmarkCount`, sắp theo `position` rồi tên.',
    auth: 'session',
  },
  Collections_create: {
    summary: 'Tạo bộ sưu tập',
    description:
      'Tạo bộ sưu tập `{ name (≤80), position? }`; tên duy nhất trong workspace.\n\n- `409 DUPLICATE_RESOURCE` nếu trùng tên.',
    auth: 'session',
  },
  Collections_update: {
    summary: 'Đổi tên hoặc đổi thứ tự bộ sưu tập',
    description:
      'Cập nhật `name` và/hoặc `position`.\n\n- `409 DUPLICATE_RESOURCE` nếu đổi sang tên đã có.',
    auth: 'session',
  },
  Collections_remove: {
    summary: 'Xoá bộ sưu tập',
    description:
      'Xoá bộ sưu tập; các bookmark bên trong **vẫn tồn tại** và được gỡ khỏi bộ sưu tập (`collectionId = null`).\n\n- `404 NOT_FOUND` nếu không thuộc workspace.',
    auth: 'session',
  },

  // ---------------------------------------------------------------- reminders
  Reminders_list: {
    summary: 'Danh sách nhắc nhở',
    description:
      'Lọc theo `status` (`PENDING | PROCESSING | SENT | FAILED | CANCELLED`), `targetType` (`TASK | BOOKMARK | STANDALONE`), khoảng `from`/`to` (ISO UTC) và phân trang; sắp theo thời gian hẹn.',
    auth: 'session',
  },
  Reminders_create: {
    summary: 'Tạo nhắc nhở',
    description:
      'Nhận **giờ địa phương** `scheduledAtLocal` (`YYYY-MM-DDTHH:mm[:ss]`) + `timezone` IANA; server quy đổi sang UTC và lưu cả hai. Giờ DST không tồn tại sẽ được đẩy tới sau khoảng trống; giờ trùng lặp chọn lần xuất hiện sớm hơn.\n\n- `targetType: STANDALONE` không được có `targetId`; `TASK`/`BOOKMARK` bắt buộc có và phải tồn tại trong workspace (`400 INVALID_REMINDER_TARGET`).\n- `400 SCHEDULE_IN_PAST` nếu thời điểm đã qua; `400 TIMEZONE_INVALID` nếu múi giờ sai.\n- Gửi tới **tất cả** kênh thông báo đang bật và đã xác minh.',
    auth: 'session',
  },
  Reminders_update: {
    summary: 'Sửa hoặc dời lịch nhắc nhở đang chờ',
    description:
      'Chỉ nhắc nhở `PENDING` mới sửa được (`409 CONFLICT` nếu đã gửi/huỷ). Đổi lịch cần gửi **cả** `scheduledAtLocal` và `timezone`; job cũ tự bị thay thế.\n\n- `400 BAD_REQUEST` nếu chỉ gửi một trong hai trường.',
    auth: 'session',
  },
  Reminders_cancel: {
    summary: 'Huỷ nhắc nhở đang chờ',
    description:
      'Huỷ mềm: chuyển `status = CANCELLED`, giữ nguyên bản ghi và lịch sử gửi. Gọi lại khi đã huỷ là no-op (`204`). Nhắc nhở đã gửi/thất bại → `409 CONFLICT`.',
    auth: 'session',
  },
  Reminders_deliveries: {
    summary: 'Lịch sử gửi của nhắc nhở',
    description:
      'Trả từng lần gửi theo kênh: `channelType`, `status` (`PENDING | SENT | FAILED | SKIPPED`), `attemptCount`, `lastError` (đã lược bỏ bí mật), `sentAt`. Một nhắc nhở có thể có nhiều dòng (mỗi kênh một dòng).',
    auth: 'session',
  },
  Reminders_snooze: {
    summary: 'Hoãn (Snooze) nhắc nhở',
    description:
      'Dời lịch nhắc nhở đang chờ (`PENDING`) hoặc tạo bản nhắc mới cho nhắc nhở đã gửi (`SENT`/`FAILED`) theo preset (`15m`, `1h`, `3h`, `tomorrow_morning`) hoặc thời gian tùy chọn (`custom`).',
    auth: 'session',
  },

  // ------------------------------------------------------- notification ch.
  NotificationChannels_list: {
    summary: 'Danh sách kênh thông báo',
    description:
      'Trả các kênh của tài khoản (Telegram/Email) kèm `destination`, `enabled`, `verified`, `verifiedAt`. Chỉ chủ sở hữu thấy được đích đến của mình.',
    auth: 'session',
  },
  NotificationChannels_create: {
    summary: 'Thêm kênh thông báo',
    description:
      '- **EMAIL**: chỉ nhận địa chỉ email của tài khoản; được coi là đã xác minh ngay.\n- **TELEGRAM**: cần `chatId` dạng số, bắt đầu ở trạng thái **chưa xác minh**; bot gửi mã 6 số tới chat đó và bạn xác nhận bằng `POST /notification-channels/{id}/verify`.\n\n- `400 CHANNEL_NOT_CONFIGURED` nếu chưa có bot token/Resend key (Settings hoặc env).\n- `400 CHANNEL_UNREACHABLE` nếu bot không nhắn được vào chat (thường do chưa bấm Start với bot).\n- `409 DUPLICATE_RESOURCE` nếu đích đã được liên kết.',
    auth: 'session',
  },
  NotificationChannels_update: {
    summary: 'Bật/tắt hoặc đổi chat Telegram',
    description:
      'Đổi `enabled` để tạm dừng nhận, hoặc đổi `chatId` (khi đó kênh quay về chưa xác minh và mã mới được gửi).\n\n- `400 CHANNEL_UNREACHABLE` nếu không gửi được mã tới chat mới.',
    auth: 'session',
  },
  NotificationChannels_remove: {
    summary: 'Xoá kênh thông báo',
    description:
      'Xoá kênh cùng lịch sử gửi của kênh đó. Nhắc nhở đang chờ vẫn giữ nguyên và sẽ chỉ gửi tới các kênh còn lại.\n\n- `404 NOT_FOUND` nếu không thuộc tài khoản.',
    auth: 'session',
  },
  NotificationChannels_test: {
    summary: 'Gửi thông báo thử',
    description:
      'Gửi tin nhắn/email thử tới kênh đã xác minh.\n\n- `400 CHANNEL_NOT_VERIFIED` nếu kênh chưa xác minh.\n- `200 { delivered: false, message }` nếu nhà cung cấp từ chối (ví dụ key Resend sai) — không phải lỗi HTTP.',
    auth: 'session',
  },
  NotificationChannels_resendVerification: {
    summary: 'Gửi lại mã xác minh Telegram',
    description:
      'Sinh mã 6 số mới (hiệu lực 10 phút, tối đa 5 lần thử) và gửi tới chat. Chỉ áp dụng cho kênh Telegram chưa xác minh.\n\n- `400 CHANNEL_ALREADY_VERIFIED` nếu kênh đã xác minh.',
    auth: 'session',
  },
  NotificationChannels_verify: {
    summary: 'Xác minh chat Telegram bằng mã bot gửi',
    description:
      'Nhập mã 6 số nhận được trong chat để chứng minh quyền sở hữu chat. Mã lưu dưới dạng băm trong Redis, hết hạn sau 10 phút.\n\n- Sai mã → `400 BAD_REQUEST` kèm `details.attemptsLeft`.\n- Quá 5 lần → `400 TOO_MANY_ATTEMPTS`, phải gửi lại mã.',
    auth: 'session',
  },

  // ------------------------------------------------------------- providers
  ProviderSettings_get: {
    summary: 'Trạng thái nhà cung cấp gửi',
    description:
      'Cho biết Resend và Telegram đã dùng được chưa, đang lấy thông tin từ đâu (`user = cấu hình của tài khoản`, `instance = biến môi trường`, `none = chưa có`) và gợi ý `••••abcd`. **Không bao giờ trả về khóa bí mật.**',
    auth: 'session',
  },
  ProviderSettings_update: {
    summary: 'Lưu khóa Resend / bot token Telegram cho tài khoản',
    description:
      'Ghi đè các trường được gửi (các trường bỏ trống giữ nguyên). Giá trị được mã hoá AES-256-GCM; chỉ dùng cho chủ sở hữu và có hiệu lực ngay ở lần gửi kế tiếp, không cần khởi động lại.\n\n- `apiKey` Resend ≥ 8 ký tự; `from` dạng `Tên <email>` hoặc email; bot token dạng `123456789:AA…`.\n- Dùng `DELETE /settings/providers/{provider}` để xoá và quay về giá trị môi trường (nếu có).',
    auth: 'session',
  },
  ProviderSettings_clear: {
    summary: 'Xoá cấu hình nhà cung cấp của tài khoản',
    description:
      '`provider` là `email` hoặc `telegram`. Sau khi xoá, hệ thống dùng biến môi trường (nếu có) hoặc coi như chưa cấu hình.\n\n- `400 BAD_REQUEST` nếu `provider` khác hai giá trị trên.',
    auth: 'session',
  },
  ProviderSettings_testEmail: {
    summary: 'Gửi email thử bằng Resend',
    description:
      'Gửi email thử tới địa chỉ của tài khoản bằng khóa Resend đang được resolve. Trả `200 { delivered, message? }` — lỗi nhà cung cấp nằm trong `message`, không phải HTTP error.\n\n- `400 CHANNEL_NOT_CONFIGURED` nếu chưa có khóa nào.',
    auth: 'session',
  },
  ProviderSettings_testFirecrawl: {
    summary: 'Kiểm tra kết nối Firecrawl',
    description:
      'Thử scrape một trang web mẫu bằng Firecrawl API key đang cấu hình. Trả `200 { delivered, message? }`.',
    auth: 'session',
  },

  // ----------------------------------------------------------------- storage
  Storage_upload: {
    summary: 'Tải ảnh lên Cloudflare R2',
    description:
      'Nhận file ảnh raster (JPG, PNG, WEBP, GIF; tối đa 10 MB), xác thực magic bytes và lưu vào `uploads/{userId}/...` trên R2.',
    auth: 'session',
  },
  Storage_getFile: {
    summary: 'Đọc ảnh từ Cloudflare R2',
    description:
      'Yêu cầu phiên đăng nhập hợp lệ và chỉ cho phép đọc tệp nằm trong thư mục của chính tài khoản (`uploads/{userId}/...`).',
    auth: 'session',
  },
  Storage_deleteFile: {
    summary: 'Xoá ảnh trên Cloudflare R2',
    description:
      'Yêu cầu phiên đăng nhập hợp lệ và chỉ cho phép xoá tệp thuộc quyền sở hữu (`uploads/{userId}/...`).',
    auth: 'session',
  },

  // ------------------------------------------------------------- attachments
  Attachments_list: {
    summary: 'Danh sách tệp đính kèm theo công việc hoặc ghi chú',
    description:
      'Trả danh sách tệp đính kèm đã tải lên R2 cho `taskId` hoặc `noteId`.',
    auth: 'session',
  },
  Attachments_upload: {
    summary: 'Tải lên tệp đính kèm đa định dạng',
    description:
      'Cho phép tải lên ảnh raster, PDF, Markdown, TXT, CSV, JSON, YAML, ZIP (tối đa 20 MB) gắn với `taskId` hoặc `noteId`.',
    auth: 'session',
  },
  Attachments_download: {
    summary: 'Tải xuống tệp đính kèm',
    description:
      'Đọc luồng tệp đính kèm từ R2 với header an toàn (`nosniff`, `CSP sandbox`, `Content-Disposition`).',
    auth: 'session',
  },
  Attachments_remove: {
    summary: 'Xoá tệp đính kèm',
    description:
      'Xoá bản ghi đính kèm trong database và đối tượng tương ứng trên Cloudflare R2.',
    auth: 'session',
  },

  // ------------------------------------------------------------------ agenda
  Agenda_getAgenda: {
    summary: 'Tổng hợp Lịch trình hôm nay & sắp tới xuyên workspace',
    description:
      'Trả về công việc quá hạn, hôm nay, 7 ngày tới và nhắc nhở đang chờ trên toàn bộ workspace của chủ sở hữu theo múi giờ cá nhân.',
    auth: 'session',
  },

  // ---------------------------------------------------------------- calendar
  Calendar_getFeedSettings: {
    summary: 'Trạng thái link lịch cá nhân (.ics)',
    description:
      'Cho biết tài khoản đã bật token đăng ký lịch `.ics` hay chưa.',
    auth: 'session',
  },
  Calendar_generateFeedToken: {
    summary: 'Tạo mới hoặc xoay vòng link lịch cá nhân (.ics)',
    description:
      'Sinh token ngẫu nhiên 256-bit (chỉ lưu bản băm SHA-256 trong database) và trả URL `.ics` đầy đủ một lần duy nhất.',
    auth: 'session',
  },
  Calendar_revokeFeedToken: {
    summary: 'Thu hồi link lịch cá nhân (.ics)',
    description: 'Vô hiệu hóa ngay lập tức token lịch `.ics` hiện tại.',
    auth: 'session',
  },
  Calendar_getFeed: {
    summary: 'Xuất lịch cá nhân định dạng RFC 5545 (.ics)',
    description:
      '**Công khai qua token bí mật.** Trả tệp `text/calendar` chứa các công việc chưa hoàn thành có hạn chót và nhắc nhở đang chờ.',
    auth: 'public',
  },

  // ------------------------------------------------------------------- notes
  Notes_list: {
    summary: 'Danh sách ghi chú Markdown (lọc + phân trang)',
    description:
      'Lọc theo từ khóa `search`, thẻ `tag`, trạng thái ghim `pinned` và lưu trữ `archived`.',
    auth: 'session',
  },
  Notes_create: {
    summary: 'Tạo ghi chú Markdown mới',
    description:
      'Tạo ghi chú kèm thẻ và liên kết tùy chọn tới công việc hoặc bookmark trong cùng workspace.',
    auth: 'session',
  },
  Notes_get: {
    summary: 'Chi tiết một ghi chú',
    description:
      'Trả nội dung Markdown, thẻ và danh sách công việc/bookmark liên kết.',
    auth: 'session',
  },
  Notes_update: {
    summary: 'Cập nhật ghi chú Markdown',
    description:
      'Cập nhật tiêu đề, nội dung, trạng thái ghim, thẻ và liên kết. Hỗ trợ `expectedUpdatedAt` để phát hiện xung đột ghi đè (`409 CONFLICT`).',
    auth: 'session',
  },
  Notes_remove: {
    summary: 'Xoá vĩnh viễn ghi chú',
    description:
      'Xoá ghi chú và các liên kết thẻ/công việc/bookmark của ghi chú đó.',
    auth: 'session',
  },
  Notes_archive: {
    summary: 'Lưu trữ ghi chú',
    description: 'Chuyển ghi chú vào kho lưu trữ và bỏ ghim.',
    auth: 'session',
  },
  Notes_restore: {
    summary: 'Khôi phục ghi chú đã lưu trữ',
    description: 'Đưa ghi chú trở lại danh sách hoạt động.',
    auth: 'session',
  },

  // ------------------------------------------------------------------- inbox
  Inbox_list: {
    summary: 'Danh sách mục Hộp thư ghi nhanh (Inbox)',
    description:
      'Trả các mục ghi nhanh theo trạng thái `unprocessed | processed | all`.',
    auth: 'session',
  },
  Inbox_create: {
    summary: 'Ghi nhanh vào Hộp thư (Quick Capture)',
    description: 'Lưu nhanh văn bản hoặc URL vào Inbox để phân loại sau.',
    auth: 'session',
  },
  Inbox_remove: {
    summary: 'Xoá mục Hộp thư ghi nhanh',
    description: 'Xoá vĩnh viễn một mục khỏi Inbox.',
    auth: 'session',
  },
  Inbox_convert: {
    summary: 'Chuyển đổi mục Inbox thành Công việc, Bookmark hoặc Ghi chú',
    description:
      'Tạo thực thể đích (`TASK | BOOKMARK | NOTE`) và đánh dấu mục Inbox đã xử lý kèm liên kết tới ID mới tạo.',
    auth: 'session',
  },

  // ---------------------------------------------------------------- sessions
  Auth_listSessions: {
    summary: 'Danh sách phiên đăng nhập đang hoạt động',
    description:
      'Liệt kê toàn bộ phiên đang sống của tài khoản kèm IP, User-Agent, lần hoạt động gần nhất và cờ `isCurrent`.',
    auth: 'session',
  },
  Auth_revokeOtherSessions: {
    summary: 'Đăng xuất tất cả các thiết bị khác',
    description:
      'Thu hồi toàn bộ phiên đăng nhập khác trong Redis, chỉ giữ lại phiên hiện tại đang gọi API.',
    auth: 'session',
  },
  Auth_revokeSession: {
    summary: 'Thu hồi một phiên đăng nhập cụ thể',
    description:
      'Thu hồi phiên theo ID phiên thuộc sở hữu của tài khoản hiện tại.',
    auth: 'session',
  },

  // ------------------------------------------------------------------ tokens
  Tokens_list: {
    summary: 'Danh sách Personal Access Token (PAT)',
    description:
      'Liệt kê các PAT chưa bị thu hồi kèm tiền tố nhận diện, quyền (`scopes`) và thời điểm sử dụng gần nhất.',
    auth: 'session',
  },
  Tokens_create: {
    summary: 'Tạo Personal Access Token (PAT)',
    description:
      'Sinh token dạng `kivo_...` với phạm vi `read | write | capture` và trả về một lần duy nhất; hệ thống chỉ lưu bản băm SHA-256.',
    auth: 'session',
  },
  Tokens_revoke: {
    summary: 'Thu hồi Personal Access Token',
    description: 'Vô hiệu hoá ngay lập tức token theo ID.',
    auth: 'session',
  },

  // ----------------------------------------------------------------- capture
  Capture_captureBookmark: {
    summary: 'Lưu nhanh bookmark chống trùng lặp URL',
    description:
      'Dành cho Browser Clipper/Bookmarklet (hỗ trợ cả cookie phiên và Bearer PAT quyền `capture`). Nếu URL đã tồn tại trong workspace, hệ thống tự hợp nhất thẻ thay vì tạo bản trùng.',
    auth: 'session',
  },

  // ------------------------------------------------------------------ events
  Events_stream: {
    summary: 'Luồng đồng bộ thời gian thực (SSE)',
    description:
      'Kênh `text/event-stream` đẩy tín hiệu làm mới cache qua Redis Pub/Sub kèm ping giữ kết nối mỗi 25 giây.',
    auth: 'session',
  },

  // -------------------------------------------------------- data-portability
  DataPortability_exportData: {
    summary: 'Xuất toàn bộ dữ liệu tài khoản (JSON hoặc Markdown ZIP)',
    description:
      'Tải toàn bộ workspace, bảng, công việc, bookmark, ghi chú, nhắc nhở dưới dạng tệp JSON hoặc kho lưu trữ `.zip` Markdown (loại trừ mật khẩu và khóa bí mật).',
    auth: 'session',
  },
  DataPortability_importBookmarks: {
    summary: 'Nhập bookmark từ Chrome/Firefox HTML hoặc Raindrop/Pocket CSV',
    description:
      'Phân tích thư mục, tiêu đề, thẻ và URL; tự tạo bộ sưu tập còn thiếu và bỏ qua URL đã tồn tại trong workspace.',
    auth: 'session',
  },
  DataPortability_getBackupSettings: {
    summary: 'Trạng thái sao lưu mã hoá tự động lên Cloudflare R2',
    description:
      'Trả cấu hình bật/tắt, số bản lưu giữ và trạng thái lần sao lưu gần nhất.',
    auth: 'session',
  },
  DataPortability_updateBackupSettings: {
    summary: 'Cập nhật lịch sao lưu mã hoá tự động lên R2',
    description:
      'Bật/tắt sao lưu định kỳ 03:00 hằng ngày và số bản sao lưu gần nhất cần giữ lại (`keepLast`).',
    auth: 'session',
  },
  DataPortability_runBackup: {
    summary: 'Chạy sao lưu mã hoá lên Cloudflare R2 ngay lập tức',
    description:
      'Mã hoá toàn bộ dữ liệu bằng AES-256-GCM, tải lên `backups/{userId}/...` trên R2 và tự dọn các bản cũ vượt quá `keepLast`.',
    auth: 'session',
  },

  // ---------------------------------------------------------------------- ai
  Ai_summarizeBookmark: {
    summary: 'Tóm tắt bookmark & gợi ý thẻ bằng AI (BYOK)',
    description:
      'Sử dụng nhà cung cấp AI do người dùng tự cấu hình (OpenAI/Anthropic/Ollama/Custom) để tóm tắt 3 ý chính và gợi ý thẻ theo ngôn ngữ tài khoản.',
    auth: 'session',
  },
  Ai_suggestTaskChecklist: {
    summary: 'Gợi ý danh sách việc con (Checklist) bằng AI (BYOK)',
    description:
      'Trả về 3–6 bước thực thi dự thảo cho công việc hiện tại (không tự động ghi đè checklist gốc).',
    auth: 'session',
  },
  Ai_reindex: {
    summary: 'Lập chỉ mục vector ngữ nghĩa cho workspace (BYOK AI)',
    description:
      'Tính toán và lưu vector embedding (PostgreSQL `Float[]`) cho công việc, bookmark và ghi chú thay đổi nội dung để hỗ trợ tìm kiếm kết hợp.',
    auth: 'session',
  },

  // ----------------------------------------------------------------- search
  Tags_list: {
    summary: 'Danh sách thẻ (tags) của bookmark',
    description:
      'Trả toàn bộ tag đang được dùng trong workspace kèm `bookmarkCount`, sắp xếp theo số lượng giảm dần.',
    auth: 'session',
  },
  Search_search: {
    summary: 'Tìm kiếm toàn cục công việc, bookmark, nhắc nhở và ghi chú',
    description:
      'Tìm không phân biệt hoa thường trên công việc (tiêu đề, mô tả, checklist, nhãn), bookmark (tiêu đề, mô tả, URL, tag, nội dung snapshot), nhắc nhở và ghi chú. `type` = `all | tasks | bookmarks | reminders | notes`; `limit` 1–50.',
    auth: 'session',
  },

  // ------------------------------------------------------------------ health
  Health_live: {
    summary: 'Liveness — tiến trình còn chạy',
    description:
      '**Công khai.** Chỉ kiểm tra tiến trình Node còn phản hồi; dùng cho healthcheck của container. Trả `{ status: "ok", uptimeSeconds }`.',
    auth: 'public',
  },
  Health_ready: {
    summary: 'Readiness — database và Redis sẵn sàng',
    description:
      '**Công khai.** Kiểm tra PostgreSQL (`SELECT 1`) và Redis (`PING`). Trả `200` khi cả hai OK, `503` kèm `info/error/details` khi một phụ thuộc lỗi.',
    auth: 'public',
  },
};

/**
 * Applies the Vietnamese documentation to a generated OpenAPI document:
 * overview + tag descriptions + every operation's summary/description and
 * whether it needs the session cookie.
 */
export function applyVietnameseDocumentation(document: OpenAPIObject): void {
  document.info.description = API_DESCRIPTION;

  for (const tag of document.tags ?? []) {
    const description = TAG_DESCRIPTIONS[tag.name];
    if (description) {
      tag.description = description;
    }
  }

  const operations = collectOperations(document);
  for (const operation of operations) {
    const id = operation.operationId;
    if (!id) {
      continue;
    }
    const doc = OPERATION_DOCS[id];
    if (!doc) {
      continue;
    }
    operation.summary = doc.summary;
    operation.description = doc.description;
    operation.security = doc.auth === 'session' ? [{ session: [] }] : [];
  }
}

function collectOperations(document: OpenAPIObject): OperationObject[] {
  const operations: OperationObject[] = [];
  for (const pathItem of Object.values(document.paths)) {
    if (!pathItem) {
      continue;
    }
    for (const value of Object.values(pathItem)) {
      if (
        value &&
        typeof value === 'object' &&
        'operationId' in value &&
        typeof (value as OperationObject).operationId === 'string'
      ) {
        operations.push(value as OperationObject);
      }
    }
  }
  return operations;
}
