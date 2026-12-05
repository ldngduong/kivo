import { Injectable } from '@nestjs/common';
import {
  EmailService,
  type ResendCredentials,
} from '../../../infrastructure/email/email.service.js';
import { AppConfigService } from '../../../config/configuration.js';
import { escapeHtml } from '../../../common/utils/text.js';
import { formatInZone } from '../../../common/utils/time-zone.js';
import type { ReminderNotification } from './notification.types.js';

/** Formats reminder and control messages for email with modern, responsive HTML templates. */
@Injectable()
export class EmailDispatcher {
  constructor(
    private readonly email: EmailService,
    private readonly config: AppConfigService,
  ) {}

  async send(
    credentials: ResendCredentials,
    address: string,
    notification: ReminderNotification,
  ): Promise<void> {
    const locale: 'vi' | 'en' = notification.locale === 'en' ? 'en' : 'vi';
    const isEn = locale === 'en';
    const due = formatInZone(notification.scheduledAt, notification.timezone);
    const baseUrl = this.config.frontendBaseUrl.replace(/\/+$/, '');
    const wsParam = notification.workspaceId
      ? `workspaceId=${encodeURIComponent(notification.workspaceId)}`
      : '';
    let appUrl = wsParam
      ? `${baseUrl}/reminders?${wsParam}`
      : `${baseUrl}/reminders`;
    let targetLabel = isEn ? 'Standalone reminder' : 'Nhắc hẹn riêng';

    if (notification.targetType === 'TASK' && notification.targetId) {
      const query = [
        wsParam,
        `taskId=${encodeURIComponent(notification.targetId)}`,
      ]
        .filter(Boolean)
        .join('&');
      appUrl = `${baseUrl}/tasks?${query}`;
      targetLabel = isEn ? 'Task' : 'Công việc (Task)';
    } else if (
      notification.targetType === 'BOOKMARK' &&
      notification.targetId
    ) {
      const query = [
        wsParam,
        `bookmarkId=${encodeURIComponent(notification.targetId)}`,
      ]
        .filter(Boolean)
        .join('&');
      appUrl = `${baseUrl}/bookmarks?${query}`;
      targetLabel = isEn ? 'Bookmark' : 'Dấu trang (Bookmark)';
    }

    const extraMetaRows: Array<{ label: string; value: string }> = [];
    if (notification.targetMeta?.priority) {
      extraMetaRows.push({
        label: isEn ? 'Priority:' : 'Độ ưu tiên:',
        value: notification.targetMeta.priority,
      });
    }
    if (notification.targetMeta?.checklistProgress) {
      extraMetaRows.push({
        label: isEn ? 'Checklist:' : 'Tiến độ:',
        value: notification.targetMeta.checklistProgress,
      });
    }
    if (notification.targetMeta?.bookmarkUrl) {
      extraMetaRows.push({
        label: 'URL:',
        value: notification.targetMeta.bookmarkUrl,
      });
    }

    const lines = [
      `${isEn ? 'Reminder' : 'Nhắc nhở'}: ${notification.title}`,
      notification.body,
      `${isEn ? 'Scheduled' : 'Thời hạn'}: ${due} (${notification.timezone})`,
      ...extraMetaRows.map((row) => `${row.label} ${row.value}`),
      `${isEn ? 'Open in Kivo' : 'Mở trên Kivo'}: ${appUrl}`,
    ].filter((line) => line.length > 0);

    const html = this.renderReminderTemplate({
      locale,
      title: notification.title,
      body: notification.body,
      due,
      timezone: notification.timezone,
      targetLabel,
      extraMetaRows,
      appUrl,
      recipientAddress: address,
    });

    await this.email.send(
      {
        to: address,
        subject: isEn
          ? `[Kivo] Reminder: ${notification.title}`
          : `[Kivo] Nhắc nhở: ${notification.title}`,
        text: lines.join('\n\n'),
        html,
      },
      credentials,
    );
  }

  async sendTest(
    credentials: ResendCredentials,
    address: string,
  ): Promise<void> {
    const baseUrl = this.config.frontendBaseUrl.replace(/\/+$/, '');
    const appUrl = `${baseUrl}/tasks`;

    const html = this.renderTestTemplate({
      recipientAddress: address,
      appUrl,
    });

    await this.email.send(
      {
        to: address,
        subject: '[Kivo] Kiểm tra kết nối email thành công',
        text: `Email delivery works. Verified for recipient: ${address}\nVisit app: ${appUrl}`,
        html,
      },
      credentials,
    );
  }

  private renderReminderTemplate(data: {
    locale: 'vi' | 'en';
    title: string;
    body: string;
    due: string;
    timezone: string;
    targetLabel: string;
    extraMetaRows: Array<{ label: string; value: string }>;
    appUrl: string;
    recipientAddress: string;
  }): string {
    const isEn = data.locale === 'en';
    const escapedTitle = escapeHtml(data.title);
    const escapedBody = escapeHtml(data.body);
    const escapedDue = escapeHtml(data.due);
    const escapedTz = escapeHtml(data.timezone);
    const escapedTarget = escapeHtml(data.targetLabel);
    const escapedAppUrl = escapeHtml(data.appUrl);
    const extraHtml = data.extraMetaRows
      .map(
        (row) => `
                      <tr>
                        <td style="padding: 5px 0; font-size: 13px; color: #64748b;">
                          <strong>${escapeHtml(row.label)}</strong>
                        </td>
                        <td style="padding: 5px 0; font-size: 13px; font-weight: 600; color: #0f172a; word-break: break-all;">
                          ${escapeHtml(row.value)}
                        </td>
                      </tr>`,
      )
      .join('');

    return `<!DOCTYPE html>
<html lang="${data.locale}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${isEn ? 'Reminder - Kivo' : 'Nhắc nhở công việc - Kivo'}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&display=swap" rel="stylesheet">
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&display=swap');
    body, table, td, p, a, h1, span {
      font-family: 'Roboto', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif !important;
    }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: 'Roboto', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; -webkit-font-smoothing: antialiased; color: #0f172a;">
  <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; padding: 36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 560px; background-color: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 16px rgba(15, 23, 42, 0.04);">

          <!-- Header -->
          <tr>
            <td style="padding: 24px 28px 18px 28px;">
              <span style="font-size: 20px; font-weight: 800; letter-spacing: -0.5px; color: #0f172a;">
                kivo.
              </span>
            </td>
          </tr>

          <!-- Subtle Divider -->
          <tr>
            <td style="padding: 0 28px;">
              <div style="border-top: 1px solid #f1f5f9;"></div>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding: 24px 28px 28px 28px;">
              <h1 style="margin: 0 0 10px 0; font-size: 19px; font-weight: 700; color: #0f172a; line-height: 1.4;">
                ${escapedTitle}
              </h1>
              <p style="margin: 0 0 22px 0; font-size: 14px; color: #64748b; line-height: 1.6;">
                ${escapedBody}
              </p>

              <!-- Metadata Box -->
              <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; margin-bottom: 26px;">
                <tr>
                  <td style="padding: 16px 20px;">
                    <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td style="padding: 5px 0; font-size: 13px; color: #64748b; width: 110px;">
                          <strong>${isEn ? 'Scheduled:' : 'Thời hạn:'}</strong>
                        </td>
                        <td style="padding: 5px 0; font-size: 13px; font-weight: 600; color: #0f172a;">
                          ${escapedDue} <span style="font-weight: 400; color: #64748b;">(${escapedTz})</span>
                        </td>
                      </tr>
                      <tr>
                        <td style="padding: 5px 0; font-size: 13px; color: #64748b;">
                          <strong>${isEn ? 'Target:' : 'Mục tiêu:'}</strong>
                        </td>
                        <td style="padding: 5px 0; font-size: 13px; font-weight: 600; color: #0f172a;">
                          ${escapedTarget}
                        </td>
                      </tr>${extraHtml}
                      <tr>
                        <td style="padding: 5px 0; font-size: 13px; color: #64748b;">
                          <strong>${isEn ? 'Status:' : 'Trạng thái:'}</strong>
                        </td>
                        <td style="padding: 5px 0; font-size: 13px; font-weight: 600; color: #d97706;">
                          ${isEn ? 'Due now' : 'Đến hạn cần xử lý'}
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Primary Action Button -->
              <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="center" style="padding-bottom: 18px;">
                    <a href="${escapedAppUrl}" target="_blank" style="display: inline-block; background-color: #0f172a; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 10px; font-weight: 600; font-size: 14px; box-shadow: 0 2px 6px rgba(15, 23, 42, 0.12);">
                      ${isEn ? 'Open in Kivo' : 'Mở trên Kivo'} &rarr;
                    </a>
                  </td>
                </tr>
                <tr>
                  <td align="center">
                    <p style="margin: 0; font-size: 11px; color: #94a3b8; line-height: 1.5;">
                      ${isEn ? 'Or open directly:' : 'Hoặc truy cập trực tiếp qua liên kết:'} <br>
                      <a href="${escapedAppUrl}" target="_blank" style="color: #3b82f6; text-decoration: underline; word-break: break-all;">
                        ${escapedAppUrl}
                      </a>
                    </p>
                  </td>
                </tr>
              </table>

            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding: 20px 28px; background-color: #f8fafc; border-top: 1px solid #f1f5f9; text-align: center;">
              <p style="margin: 0; font-size: 11px; color: #94a3b8;">
                &copy; 2026 Kivo Workspace. All rights reserved.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
  }

  private renderTestTemplate(data: {
    recipientAddress: string;
    appUrl: string;
  }): string {
    const escapedAppUrl = escapeHtml(data.appUrl);

    return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Kiểm tra kết nối email - Kivo</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&display=swap" rel="stylesheet">
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&display=swap');
    body, table, td, p, a, h1, span {
      font-family: 'Roboto', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif !important;
    }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: 'Roboto', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; -webkit-font-smoothing: antialiased; color: #0f172a;">
  <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; padding: 36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 560px; background-color: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 16px rgba(15, 23, 42, 0.04);">

          <!-- Header -->
          <tr>
            <td style="padding: 24px 28px 18px 28px;">
              <span style="font-size: 20px; font-weight: 800; letter-spacing: -0.5px; color: #0f172a;">
                kivo.
              </span>
            </td>
          </tr>

          <!-- Subtle Divider -->
          <tr>
            <td style="padding: 0 28px;">
              <div style="border-top: 1px solid #f1f5f9;"></div>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding: 24px 28px 28px 28px;">
              <h1 style="margin: 0 0 10px 0; font-size: 19px; font-weight: 700; color: #0f172a; line-height: 1.4;">
                Kết nối Email (Resend) hoạt động tốt!
              </h1>
              <p style="margin: 0 0 22px 0; font-size: 14px; color: #64748b; line-height: 1.6;">
                Chúc mừng! Hệ thống Kivo đã kết nối thành công tới dịch vụ email của bạn. Từ giờ, các thông báo nhắc việc và cảnh báo hạn chót sẽ được tự động gửi tới địa chỉ này.
              </p>

              <!-- Primary Action Button -->
              <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="center">
                    <a href="${escapedAppUrl}" target="_blank" style="display: inline-block; background-color: #0f172a; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 10px; font-weight: 600; font-size: 14px; box-shadow: 0 2px 6px rgba(15, 23, 42, 0.12);">
                      Đến bảng công việc Kivo &rarr;
                    </a>
                  </td>
                </tr>
              </table>

            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding: 20px 28px; background-color: #f8fafc; border-top: 1px solid #f1f5f9; text-align: center;">
              <p style="margin: 0; font-size: 11px; color: #94a3b8;">
                &copy; 2026 Kivo Workspace. All rights reserved.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
  }
}
