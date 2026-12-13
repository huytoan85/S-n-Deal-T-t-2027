import { buildDashboardReport } from '../../lib/analytics.js';
import { verifyAdminRequest } from '../../lib/auth.js';
import { fetchAllClicks, isLocalDevStoreEnabled, isSupabaseConfigured } from '../../lib/supabase.js';

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

export async function GET(request) {
  try {
    const auth = verifyAdminRequest(request);
    if (!auth.authenticated) {
      return jsonResponse({ ok: false, error: 'Yêu cầu đăng nhập quản trị.' }, 401);
    }

    const url = new URL(request.url);
    const range = url.searchParams.get('range') || '7d';
    const from = url.searchParams.get('from') || '';
    const to = url.searchParams.get('to') || '';

    const supabaseReady = isSupabaseConfigured();
    const localStoreReady = isLocalDevStoreEnabled();

    const clicks = supabaseReady || localStoreReady ? await fetchAllClicks() : [];
    const report = buildDashboardReport(clicks, { range, from, to });

    return jsonResponse({
      ok: true,
      storageMode: supabaseReady ? 'supabase' : localStoreReady ? 'local_memory' : 'unconfigured',
      ...report
    });
  } catch (err) {
    console.error('admin analytics error:', err);
    return jsonResponse({ ok: false, error: 'Không thể tải dữ liệu thống kê.' }, 500);
  }
}
