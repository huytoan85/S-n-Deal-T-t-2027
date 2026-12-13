function getSupabaseEnv() {
  const url = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const publishableKey = (process.env.SUPABASE_PUBLISHABLE_KEY || '').trim();
  const analyticsSecret = (process.env.SUPABASE_ANALYTICS_SECRET || '').trim();
  return { url, serviceKey, publishableKey, analyticsSecret };
}

function isPlaceholder(val) {
  return !val || val.includes('your-project-id') || val.includes('your-supabase') || val.includes('replace-with');
}

export function isSupabaseConfigured() {
  const { url, serviceKey, publishableKey, analyticsSecret } = getSupabaseEnv();
  if (isPlaceholder(url)) return false;
  const hasServiceRole = !isPlaceholder(serviceKey);
  const hasRpcGateway = !isPlaceholder(publishableKey) && !isPlaceholder(analyticsSecret);
  return hasServiceRole || hasRpcGateway;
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

function serviceHeaders(key, extra = {}) {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
    ...extra
  };
}

function rpcHeaders(publishableKey) {
  const headers = {
    apikey: publishableKey,
    'Content-Type': 'application/json'
  };
  // Legacy JWT anon keys (eyJ...) also work as Bearer, whereas sb_publishable_... keys use apikey only
  if (publishableKey.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${publishableKey}`;
  }
  return headers;
}

/**
 * Lưu 1 bản ghi click vào Supabase (hỗ trợ trực tiếp service_role hoặc RPC gateway bảo mật bằng SHA-256).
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

  const { url, serviceKey, publishableKey, analyticsSecret } = getSupabaseEnv();

  if (!isPlaceholder(serviceKey)) {
    const res = await fetch(`${url}/rest/v1/product_clicks?on_conflict=event_id`, {
      method: 'POST',
      headers: serviceHeaders(serviceKey, {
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

  const res = await fetch(`${url}/rest/v1/rpc/record_product_click`, {
    method: 'POST',
    headers: rpcHeaders(publishableKey),
    body: JSON.stringify({
      p_secret: analyticsSecret,
      p_event_id: row.event_id,
      p_product_id: row.product_id,
      p_shop_id: row.shop_id,
      p_product_name: row.product_name,
      p_category: row.category,
      p_price: row.price,
      p_clicked_at: row.clicked_at || new Date().toISOString(),
      p_traffic_source: row.traffic_source,
      p_utm_source: row.utm_source || null,
      p_utm_medium: row.utm_medium || null,
      p_utm_campaign: row.utm_campaign || null,
      p_referrer_host: row.referrer_host || null,
      p_device_type: row.device_type,
      p_ip_hash: row.ip_hash || null
    })
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Supabase RPC insertClick failed (${res.status}): ${text.slice(0, 200)}`);
  }

  const data = await res.json().catch(() => ({}));
  return { stored: true, duplicate: Boolean(data?.duplicate), mode: 'supabase' };
}

/**
 * Đọc toàn bộ bản ghi click từ Supabase theo phân trang để tổng hợp báo cáo chính xác.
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

  const { url, serviceKey, publishableKey, analyticsSecret } = getSupabaseEnv();
  const pageSize = 1000;
  let offset = 0;
  const rows = [];

  if (!isPlaceholder(serviceKey)) {
    const selectCols = 'event_id,product_id,shop_id,product_name,category,price,clicked_at,traffic_source,utm_source,utm_medium,utm_campaign,device_type';
    const sinceFilter = sinceIso ? `&clicked_at=gte.${encodeURIComponent(sinceIso)}` : '';

    while (true) {
      const endpoint = `${url}/rest/v1/product_clicks?select=${selectCols}${sinceFilter}&order=clicked_at.asc`;
      const res = await fetch(endpoint, {
        method: 'GET',
        headers: serviceHeaders(serviceKey, {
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

  while (true) {
    const res = await fetch(`${url}/rest/v1/rpc/list_product_clicks`, {
      method: 'POST',
      headers: rpcHeaders(publishableKey),
      body: JSON.stringify({
        p_secret: analyticsSecret,
        p_since: sinceIso || null,
        p_offset: offset,
        p_limit: pageSize
      })
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Supabase RPC fetchAllClicks failed (${res.status}): ${text.slice(0, 200)}`);
    }

    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    rows.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }

  return rows;
}
