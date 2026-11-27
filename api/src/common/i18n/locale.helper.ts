export type SupportedLocale = 'vi' | 'en';

/**
 * Resolves user locale from the `Accept-Language` header.
 * Defaults to 'vi'. If the header starts with or contains 'en', returns 'en'.
 */
export function resolveLocale(
  acceptLanguageHeader?: string | string[] | null,
): SupportedLocale {
  if (!acceptLanguageHeader) return 'vi';
  const val = Array.isArray(acceptLanguageHeader)
    ? acceptLanguageHeader.join(',')
    : acceptLanguageHeader;
  const lower = val.toLowerCase().trim();
  if (lower.startsWith('en')) {
    return 'en';
  }
  return 'vi';
}
