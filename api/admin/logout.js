import { clearSessionCookie, isRequestHttps } from '../../lib/auth.js';

export async function POST(request) {
  try {
    const cookie = clearSessionCookie(isRequestHttps(request));
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Set-Cookie': cookie
      }
    });
  } catch (err) {
    console.error('admin logout error:', err);
    return new Response(JSON.stringify({ ok: false }), {
      status: 500,
      headers: { 'Content-Type': 'application/json; charset=utf-8' }
    });
  }
}
