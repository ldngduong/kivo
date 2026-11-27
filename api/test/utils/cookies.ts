/** Minimal cookie jar for supertest flows (a browser stands in for it). */
export type CookieJar = Map<string, string>;

export function storeCookies(
  jar: CookieJar,
  setCookie: string | string[] | undefined,
): void {
  if (!setCookie) {
    return;
  }
  const headers = Array.isArray(setCookie) ? setCookie : [setCookie];
  for (const header of headers) {
    const [pair] = header.split(';');
    const separator = pair.indexOf('=');
    if (separator <= 0) {
      continue;
    }
    const name = pair.slice(0, separator).trim();
    const value = pair.slice(separator + 1).trim();
    if (value === '') {
      jar.delete(name);
    } else {
      jar.set(name, value);
    }
  }
}

export function cookieHeader(jar: CookieJar): string {
  return [...jar.entries()]
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
}

export function readCookieValue(
  jar: CookieJar,
  name: string,
): string | undefined {
  return jar.get(name);
}
