import { ErrorCode } from '../errors/app-exception.js';
import type { SupportedLocale } from './locale.helper.js';

export const I18N_MESSAGES: Record<SupportedLocale, Record<string, string>> = {
  vi: {
    [ErrorCode.Unauthenticated]: 'Yêu cầu đăng nhập để tiếp tục.',
    [ErrorCode.InvalidCredentials]: 'Email hoặc mật khẩu không chính xác.',
    [ErrorCode.Forbidden]: 'Bạn không có quyền truy cập tài nguyên này.',
    [ErrorCode.NotFound]: 'Không tìm thấy tài nguyên yêu cầu.',
    [ErrorCode.WorkspaceNotFound]: 'Không tìm thấy không gian làm việc.',
    [ErrorCode.BadRequest]: 'Yêu cầu không hợp lệ.',
    [ErrorCode.ValidationFailed]: 'Dữ liệu không hợp lệ.',
    [ErrorCode.Conflict]: 'Tài nguyên đã tồn tại hoặc xảy ra xung đột.',
    [ErrorCode.DuplicateResource]: 'Tài nguyên đã tồn tại.',
    [ErrorCode.RateLimited]: 'Quá nhiều yêu cầu. Vui lòng thử lại sau ít phút.',
    [ErrorCode.Internal]: 'Đã xảy ra lỗi máy chủ nội bộ. Vui lòng thử lại sau.',
    [ErrorCode.ColumnNotEmpty]:
      'Cột này đang có công việc. Vui lòng di chuyển hoặc xóa các việc trước khi xóa cột.',
    [ErrorCode.InstallCompleted]: 'Hệ thống đã có tài khoản chủ sở hữu.',
    [ErrorCode.PayloadTooLarge]:
      'Dung lượng tải lên vượt quá giới hạn cho phép.',
    [ErrorCode.UnsupportedMediaType]: 'Định dạng tệp không được hỗ trợ.',
    [ErrorCode.ChannelNotConfigured]:
      'Kênh thông báo hoặc dịch vụ chưa được cấu hình. Vui lòng thêm trong Cài đặt.',
    [ErrorCode.ChannelNotVerified]: 'Kênh thông báo chưa được xác minh.',
    [ErrorCode.ChannelUnreachable]: 'Không thể gửi thông báo tới kênh này.',
    [ErrorCode.ChannelAlreadyVerified]: 'Kênh thông báo này đã được xác minh.',
    [ErrorCode.TooManyAttempts]: 'Đã vượt quá số lần thử cho phép.',
    [ErrorCode.InvalidTarget]: 'Đối tượng nhắc nhở không hợp lệ.',
    [ErrorCode.ScheduleInPast]: 'Thời gian nhắc nhở phải ở trong tương lai.',
    [ErrorCode.TimezoneInvalid]: 'Múi giờ không hợp lệ.',
    [ErrorCode.PreviewFailed]: 'Không thể tải xem trước liên kết.',
    [ErrorCode.UnsupportedUrl]: 'Đường dẫn URL không được hỗ trợ.',
    [ErrorCode.BlockedUrl]: 'Đường dẫn URL bị chặn vì lý do bảo mật.',

    // Common standard English messages from NestJS / AppException
    'Authentication required': 'Yêu cầu đăng nhập để tiếp tục.',
    'Resource not found': 'Không tìm thấy tài nguyên yêu cầu.',
    'You do not have access to this resource':
      'Bạn không có quyền truy cập tài nguyên này.',
    'Too many requests. Please try again later.':
      'Quá nhiều yêu cầu. Vui lòng thử lại sau ít phút.',
    'Internal server error':
      'Đã xảy ra lỗi máy chủ nội bộ. Vui lòng thử lại sau.',
    'Bad Request Exception': 'Yêu cầu không hợp lệ.',

    // Bookmarks
    'bookmarks.extractFallbackError':
      'Chưa cấu hình Firecrawl API Key trong Cài đặt và không thể tự động trích xuất nội dung từ trang web này. Bạn có thể tự điền tiêu đề và mô tả bên dưới.',

    // Settings & Firecrawl keys
    'firecrawl.notConfigured':
      'Chưa cấu hình Firecrawl API Key. Vui lòng thêm trong Cài đặt.',
    'firecrawl.facebookBlocked':
      'Không thể tự động trích xuất nội dung từ Facebook/Instagram vì nền tảng yêu cầu đăng nhập và chặn bot.',
    'firecrawl.connectFailed': 'Kết nối Firecrawl thất bại',
    'firecrawl.invalidKey':
      'Khóa Firecrawl API Key không hợp lệ hoặc đã hết hạn. Vui lòng kiểm tra lại trong Cài đặt.',
    'firecrawl.rateLimited':
      'Đã vượt quá giới hạn lượt gọi Firecrawl API (Rate limit exceeded).',
    'firecrawl.timeout':
      'Hết thời gian chờ phản hồi từ trang web đích (Scrape timeout).',
    'firecrawl.extractFailed':
      'Trích xuất thông tin qua Firecrawl không thành công.',
    'firecrawl.loginRequired':
      'Trang Facebook này yêu cầu đăng nhập để xem nội dung nên không thể trích xuất tự động.',

    'telegram.notConfigured':
      'Chưa cấu hình Telegram Bot Token. Vui lòng thêm trong Cài đặt.',
    'telegram.testMessage':
      'Kivo thông báo thử nghiệm: Kết nối Telegram hoạt động tốt.',

    'email.notConfigured':
      'Chưa cấu hình Resend API Key. Vui lòng thêm trong Cài đặt.',
  },
  en: {
    [ErrorCode.Unauthenticated]: 'Authentication required.',
    [ErrorCode.InvalidCredentials]: 'Invalid email or password.',
    [ErrorCode.Forbidden]: 'You do not have access to this resource.',
    [ErrorCode.NotFound]: 'Resource not found.',
    [ErrorCode.WorkspaceNotFound]: 'Workspace not found.',
    [ErrorCode.BadRequest]: 'Bad request.',
    [ErrorCode.ValidationFailed]: 'Validation failed.',
    [ErrorCode.Conflict]: 'Resource conflict occurred.',
    [ErrorCode.DuplicateResource]: 'Resource already exists.',
    [ErrorCode.RateLimited]: 'Too many requests. Please try again later.',
    [ErrorCode.Internal]: 'Internal server error.',
    [ErrorCode.ColumnNotEmpty]:
      'This column contains tasks. Please move or delete tasks before deleting the column.',
    [ErrorCode.InstallCompleted]: 'Installation has already been completed.',
    [ErrorCode.PayloadTooLarge]: 'Payload too large.',
    [ErrorCode.UnsupportedMediaType]: 'Unsupported media type.',
    [ErrorCode.ChannelNotConfigured]:
      'Channel or service is not configured. Please configure it in Settings.',
    [ErrorCode.ChannelNotVerified]: 'Notification channel is not verified.',
    [ErrorCode.ChannelUnreachable]:
      'Unable to reach this notification channel.',
    [ErrorCode.ChannelAlreadyVerified]:
      'This notification channel is already verified.',
    [ErrorCode.TooManyAttempts]: 'Too many verification attempts.',
    [ErrorCode.InvalidTarget]: 'Invalid reminder target.',
    [ErrorCode.ScheduleInPast]: 'Scheduled time must be in the future.',
    [ErrorCode.TimezoneInvalid]: 'Invalid timezone.',
    [ErrorCode.PreviewFailed]: 'Unable to fetch link preview.',
    [ErrorCode.UnsupportedUrl]: 'Unsupported URL.',
    [ErrorCode.BlockedUrl]: 'URL is blocked for security reasons.',

    // Common standard English messages from NestJS / AppException
    'Authentication required': 'Authentication required.',
    'Resource not found': 'Resource not found.',
    'You do not have access to this resource':
      'You do not have access to this resource.',
    'Too many requests. Please try again later.':
      'Too many requests. Please try again later.',
    'Internal server error': 'Internal server error.',
    'Bad Request Exception': 'Bad request.',

    // Bookmarks
    'bookmarks.extractFallbackError':
      'No Firecrawl API key configured in Settings and unable to automatically extract content from this page. You can fill in the title and description manually.',

    // Settings & Firecrawl keys
    'firecrawl.notConfigured':
      'No Firecrawl API key is configured. Please add one in Settings.',
    'firecrawl.facebookBlocked':
      'Cannot automatically extract content from Facebook/Instagram because the platform requires login and blocks automated scrapers.',
    'firecrawl.connectFailed': 'Firecrawl connection failed',
    'firecrawl.invalidKey':
      'Firecrawl API Key is invalid or expired. Please check in Settings.',
    'firecrawl.rateLimited': 'Firecrawl API rate limit exceeded.',
    'firecrawl.timeout': 'Target web page request timed out (Scrape timeout).',
    'firecrawl.extractFailed':
      'Extracting information via Firecrawl was unsuccessful.',
    'firecrawl.loginRequired':
      'This Facebook page requires authentication to view content and cannot be scraped automatically.',

    'telegram.notConfigured':
      'No Telegram bot token is configured. Please add one in Settings.',
    'telegram.testMessage': 'Kivo test notification: Telegram delivery works.',

    'email.notConfigured':
      'No Resend API key is configured. Please add one in Settings.',
  },
};

export function translate(
  key: string,
  locale: SupportedLocale,
  fallback?: string,
): string {
  return (
    I18N_MESSAGES[locale]?.[key] ??
    fallback ??
    I18N_MESSAGES['en']?.[key] ??
    key
  );
}
