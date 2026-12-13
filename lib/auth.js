import crypto from 'node:crypto';

const COOKIE_NAME = 'admin_session';
const SESSION_TTL_SEC = 12 * 60 * 60; // 12 giờ
const MAX_LOGIN_ATTEMPTS = 10;
const LOCK_WINDOW_MS = 15 * 60 * 1000;

const failedAttempts = globalThis.__ADMIN_LOGIN_ATTEMPTS || (globalThis.__ADMIN_LOGIN_ATTEMPTS = new Map());

function sha256Buf(str) {
  return crypto.createHash('sha256').update(String(str), 'utf8').digest();
}

function timingSafeEqualStr(a, b) {
  return crypto.timingSafeEqual(sha256Buf(a), sha256Buf(b));
}

function getSecret() {
  return process.env.ADMIN_SESSION_SECRET || '';
}

export function isAuthConfigured() {
  const hasUser = Boolean(process.env.ADMIN_USERNAME);
  const hasPass = Boolean(process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD_HASH);
  const hasSecret = getSecret().length >= 16;
  return hasUser && hasPass && hasSecret;
}

export function hashClientIp(ip) {
  const salt = getSecret() || 'san-deal-tet-2027-salt';
  return crypto.createHash('sha256').update(`${salt}:${ip || 'unknown'}`).digest('hex').slice(0, 16);
}

export function getClientIp(request) {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  const realIp = request.headers.get('x-real-ip');
  if (realIp) return realIp.trim();
  return '127.0.0.1';
}

export function checkLoginRateLimit(ipHash) {
  const now = Date.now();
  const entry = failedAttempts.get(ipHash);
  if (!entry) return { allowed: true };
  if (now - entry.firstAt > LOCK_WINDOW_MS) {
    failedAttempts.delete(ipHash);
    return { allowed: true };
  }
  if (entry.count >= MAX_LOGIN_ATTEMPTS) {
    const retryAfterSec = Math.ceil((LOCK_WINDOW_MS - (now - entry.firstAt)) / 1000);
    return { allowed: false, retryAfterSec };
  }
  return { allowed: true };
}

export function recordFailedLogin(ipHash) {
  const now = Date.now();
  const entry = failedAttempts.get(ipHash);
  if (!entry || now - entry.firstAt > LOCK_WINDOW_MS) {
    failedAttempts.set(ipHash, { count: 1, firstAt: now });
  } else {
    entry.count += 1;
  }
}

export function clearFailedLogin(ipHash) {
  failedAttempts.delete(ipHash);
}

export function verifyCredentials(username, password) {
  if (!isAuthConfigured()) return false;
  if (typeof username !== 'string' || typeof password !== 'string') return false;

  const expectedUser = process.env.ADMIN_USERNAME;
  if (!timingSafeEqualStr(username.trim(), expectedUser)) return false;

  if (process.env.ADMIN_PASSWORD_HASH) {
    const incomingHash = crypto.createHash('sha256').update(password, 'utf8').digest('hex');
    return timingSafeEqualStr(incomingHash, process.env.ADMIN_PASSWORD_HASH.trim().toLowerCase());
  }

  return timingSafeEqualStr(password, process.env.ADMIN_PASSWORD);
}

function signPayload(payloadB64) {
  return crypto.createHmac('sha256', getSecret()).update(payloadB64).digest('base64url');
}

export function isRequestHttps(request) {
  if (process.env.VERCEL === '1') return true;
  const proto = request.headers.get('x-forwarded-proto') || '';
  if (proto.toLowerCase().includes('https')) return true;
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function createSessionCookie(username, isHttps = false) {
  const payload = {
    u: username,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SEC
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signPayload(payloadB64);
  const secure = isHttps ? '; Secure' : '';
  return `${COOKIE_NAME}=${payloadB64}.${sig}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SEC}${secure}`;
}

export function clearSessionCookie(isHttps = false) {
  const secure = isHttps ? '; Secure' : '';
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

function parseCookies(cookieHeader) {
  const map = new Map();
  if (!cookieHeader) return map;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) map.set(k, v);
  }
  return map;
}

export function verifyAdminRequest(request) {
  if (!isAuthConfigured()) {
    return { authenticated: false, reason: 'auth_not_configured' };
  }
  const cookies = parseCookies(request.headers.get('cookie'));
  const token = cookies.get(COOKIE_NAME);
  if (!token || !token.includes('.')) {
    return { authenticated: false, reason: 'missing_session' };
  }

  const [payloadB64, sig] = token.split('.');
  if (!payloadB64 || !sig) {
    return { authenticated: false, reason: 'malformed_session' };
  }

  const expectedSig = signPayload(payloadB64);
  if (!timingSafeEqualStr(sig, expectedSig)) {
    return { authenticated: false, reason: 'invalid_signature' };
  }

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!payload.u || !payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
      return { authenticated: false, reason: 'expired_session' };
    }
    return { authenticated: true, username: payload.u };
  } catch {
    return { authenticated: false, reason: 'corrupt_payload' };
  }
}
