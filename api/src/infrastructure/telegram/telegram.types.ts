export interface TelegramChat {
  id: string;
  type?: string;
  title?: string;
  username?: string;
}

export interface TelegramApiResponse<TResult> {
  ok: boolean;
  result?: TResult;
  error_code?: number;
  description?: string;
  parameters?: { retry_after?: number };
}
