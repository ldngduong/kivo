// Local-only smoke check of the install/login flow (not part of the application).
const base = process.env.SMOKE_BASE ?? 'http://127.0.0.1:3007/api/v1';
let cookies = '';

const call = async (path, init = {}) => {
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...(cookies ? { cookie: cookies } : {}),
      ...(init.headers ?? {}),
    },
  });
  const setCookie = response.headers.getSetCookie?.() ?? [];
  if (setCookie.length > 0) {
    cookies = setCookie.map((entry) => entry.split(';')[0]).join('; ');
  }
  const text = await response.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: response.status, body };
};

const statusBefore = await call('/auth/setup-status');
console.log('setup-status before', statusBefore.status, JSON.stringify(statusBefore.body));

const setup = await call('/auth/setup', {
  method: 'POST',
  body: JSON.stringify({
    email: 'smoke@example.com',
    password: 'smoke-install-password-123',
    displayName: 'Smoke Owner',
    timezone: 'Asia/Bangkok',
  }),
});
console.log('setup', setup.status, setup.body?.email, 'cookies:', Boolean(cookies));

const me = await call('/auth/me');
console.log('me after setup', me.status, me.body?.email, me.body?.workspace?.name);

const duplicate = await call('/auth/setup', {
  method: 'POST',
  body: JSON.stringify({
    email: 'other@example.com',
    password: 'smoke-install-password-123',
    displayName: 'Other',
  }),
});
console.log('second setup', duplicate.status, duplicate.body?.code);

cookies = '';
const wrong = await call('/auth/login', {
  method: 'POST',
  body: JSON.stringify({ email: 'smoke@example.com', password: 'wrong-password-123' }),
});
console.log('wrong password', wrong.status, wrong.body?.code);

const login = await call('/auth/login', {
  method: 'POST',
  body: JSON.stringify({
    email: 'SMOKE@example.com',
    password: 'smoke-install-password-123',
  }),
});
console.log('login (email normalised)', login.status, login.body?.email);

const refreshed = await call('/auth/refresh', { method: 'POST' });
console.log('refresh', refreshed.status, refreshed.body?.email);

const changed = await call('/auth/password', {
  method: 'POST',
  body: JSON.stringify({
    currentPassword: 'smoke-install-password-123',
    newPassword: 'smoke-install-password-456',
  }),
});
console.log('change password', changed.status);

const logout = await call('/auth/logout', { method: 'POST' });
console.log('logout', logout.status);

const afterLogout = await call('/auth/me');
console.log('me after logout', afterLogout.status);
