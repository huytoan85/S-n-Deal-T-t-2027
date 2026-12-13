function getSupabaseEnv() {
  const url = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return { url, key };
}

export function isSupabaseConfigured() {
  const { url, key } = getSupabaseEnv();
  return Boolean(url && key && !url.includes('your-project-id') && !key.includes('your-supabase'));
}

export function isLocalDevStoreEnabled() {
  return process.env.ALLOW_LOCAL_DEV_STORE === '1' && process.env.VERCEL !== '1' && !isSupabaseConfigured();
}

function getLocalStore() {
  if (!Array.isArray(globalThis.__LOCAL_CLICKS_STORE)) {
    globalThis.__LOCAL_CLICKS_STORE = [];
  }
  return globalThis.__LOCAL_CLICKS_STORE;
}

function supabaseHeaders(key, extra = {}) {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
    ...extra
  };
}

/**
 * Lưu 1 bản ghi click vào Supabase (hoặc bộ nhớ cục bộ khi chạy dev preview chưa gắn DB).
 */
export async function insertClick(row) {
  if (isLocalDevStoreEnabled()) {
    const store = getLocalStore();
    if (store.some((item) => item.event_id === row.event_id)) {
      return { stored: true, duplicate: true, mode: 'local_memory' };
    }
    store.push({
      id: store.length + 1,
      ...row,
      clicked_at: row.clicked_at || new Date().toISOString()
    });
    return { stored: true, duplicate: false, mode: 'local_memory' };
  }

  if (!isSupabaseConfigured()) {
    return { stored: false, reason: 'not_configured' };
  }

  const { url, key } = getSupabaseEnv();
  const res = await fetch(`${url}/rest/v1/product_clicks?on_conflict=event_id`, {
    method: 'POST',
    headers: supabaseHeaders(key, {
      Prefer: 'resolution=ignore-duplicates,return=minimal'
    }),
    body: JSON.stringify(row)
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Supabase insertClick failed (${res.status}): ${text.slice(0, 200)}`);
  }

  return { stored: true, mode: 'supabase' };
}

/**
 * Đọc toàn bộ bản ghi click từ Supabase theo phân trang Range để tổng hợp báo cáo chính xác.
 */
export async function fetchAllClicks({ sinceIso } = {}) {
  if (isLocalDevStoreEnabled()) {
    const store = getLocalStore();
    if (!sinceIso) return [...store];
    const sinceMs = Date.parse(sinceIso);
    return store.filter((r) => Date.parse(r.clicked_at) >= sinceMs);
  }

  if (!isSupabaseConfigured()) {
    return [];
  }

  const { url, key } = getSupabaseEnv();
  const pageSize = 1000;
  let offset = 0;
  const rows = [];
  const selectCols = 'event_id,product_id,shop_id,product_name,category,price,clicked_at,traffic_source,utm_source,utm_medium,utm_campaign,device_type';
  const sinceFilter = sinceIso ? `&clicked_at=gte.${encodeURIComponent(sinceIso)}` : '';

  while (true) {
    const endpoint = `${url}/rest/v1/product_clicks?select=${selectCols}${sinceFilter}&order=clicked_at.asc`;
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: supabaseHeaders(key, {
        Range: `${offset}-${offset + pageSize - 1}`,
        'Range-Unit': 'items'
      })
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Supabase fetchAllClicks failed (${res.status}): ${text.slice(0, 200)}`);
    }

    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    rows.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }

  return rows;
}
