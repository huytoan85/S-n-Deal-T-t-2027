import {
  checkLoginRateLimit,
  clearFailedLogin,
  createSessionCookie,
  getClientIp,
  hashClientIp,
  isAuthConfigured,
  isRequestHttps,
  recordFailedLogin,
  verifyCredentials
} from '../../lib/auth.js';

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders
    }
  });
}

export async function POST(request) {
  try {
    if (!isAuthConfigured()) {
      return jsonResponse(
        {
          ok: false,
          error: 'Chưa cấu hình ADMIN_USERNAME, ADMIN_PASSWORD và ADMIN_SESSION_SECRET trên server.'
        },
        503
      );
    }

    const ipHash = hashClientIp(getClientIp(request));
    const rate = checkLoginRateLimit(ipHash);
    if (!rate.allowed) {
      return jsonResponse(
        {
          ok: false,
          error: `Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau ${rate.retryAfterSec} giây.`
        },
        429
      );
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ ok: false, error: 'Dữ liệu đăng nhập không hợp lệ.' }, 400);
    }

    const username = typeof body?.username === 'string' ? body.username : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!verifyCredentials(username, password)) {
      recordFailedLogin(ipHash);
      return jsonResponse({ ok: false, error: 'Tên đăng nhập hoặc mật khẩu không đúng.' }, 401);
    }

    clearFailedLogin(ipHash);
    const cookie = createSessionCookie(username.trim(), isRequestHttps(request));
    return jsonResponse(
      { ok: true, username: username.trim() },
      200,
      { 'Set-Cookie': cookie }
    );
  } catch (err) {
    console.error('admin login error:', err);
    return jsonResponse({ ok: false, error: 'Lỗi đăng nhập hệ thống.' }, 500);
  }
}
