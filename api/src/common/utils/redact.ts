const PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  // Authorization headers and bearer tokens.
  [/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]'],
  // Standalone provider & Kivo API key prefixes (OpenAI, Anthropic, Resend, Firecrawl, Kivo PAT).
  [/\b(?:sk-ant-|sk-|re_|fc-|kivo_)[A-Za-z0-9._~+/-]{10,}/g, '[redacted-key]'],
  // Telegram bot tokens.
  [/\bbot\d{5,}:[A-Za-z0-9_-]{20,}/g, 'bot[redacted]'],
  // Provider API keys (Resend, Telegram) and generic secret-ish assignments.
  [
    /\b(client[_-]?secret|password|passwd|secret|token|api[_-]?key)("?\s*[:=]\s*"?)[^\s"',&;}]+/gi,
    '$1$2[redacted]',
  ],
  // Connection-string credentials (postgres://user:pass@host or redis://:pass@host).
  [/(\b[a-z][a-z0-9+.-]*:\/\/)[^\s:@/]*:[^\s@/]+@/gi, '$1[redacted]@'],
];

const MAX_ERROR_LENGTH = 500;

/** Removes credentials from text without length truncation (for stack traces). */
export function redactSecretsUnlimited(input: string): string {
  let output = input;
  for (const [pattern, replacement] of PATTERNS) {
    output = output.replace(pattern, replacement);
  }
  return output;
}

/**
 * Removes credentials from text that may reach logs, the database or an API
 * response (delivery errors, queue failures, provider responses).
 */
export function redactSecrets(input: string): string {
  const output = redactSecretsUnlimited(input);
  return output.length > MAX_ERROR_LENGTH
    ? `${output.slice(0, MAX_ERROR_LENGTH)}…`
    : output;
}

/** Message of an unknown thrown value, with secrets removed. */
export function describeError(error: unknown): string {
  if (error instanceof Error) {
    return redactSecrets(error.message);
  }
  return redactSecrets(String(error));
}
