import { PRODUCTS_BY_ID } from '../lib/products-meta.js';
import { classifyTrafficSource, extractSafeHost, normalizeDeviceType, sanitizeText } from '../lib/attribution.js';
import { getClientIp, hashClientIp } from '../lib/auth.js';
import { fetchProducts, insertClick, isLocalDevStoreEnabled, isSupabaseConfigured } from '../lib/supabase.js';

const RATE_WINDOW_MS = 60 * 1000;
const MAX_CLICKS_PER_MIN = 30;
const DEDUPE_MS = 2000;

const clickRateMap = globalThis.__TRACK_RATE_MAP || (globalThis.__TRACK_RATE_MAP = new Map());
const clickDedupeMap = globalThis.__TRACK_DEDUPE_MAP || (globalThis.__TRACK_DEDUPE_MAP = new Map());

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

function checkClickLimits(ipHash, productId) {
  const now = Date.now();
  const bucket = clickRateMap.get(ipHash);
  if (!bucket || now - bucket.start > RATE_WINDOW_MS) {
    clickRateMap.set(ipHash, { start: now, count: 1 });
  } else {
    bucket.count += 1;
    if (bucket.count > MAX_CLICKS_PER_MIN) {
      return { allowed: false, reason: 'rate_limited' };
    }
  }

  const dedupeKey = `${ipHash}:${productId}`;
  const lastAt = clickDedupeMap.get(dedupeKey);
  if (lastAt && now - lastAt < DEDUPE_MS) {
    return { allowed: false, reason: 'debounced' };
  }
  clickDedupeMap.set(dedupeKey, now);

  if (clickDedupeMap.size > 5000) {
    for (const [k, ts] of clickDedupeMap.entries()) {
      if (now - ts > 60_000) clickDedupeMap.delete(k);
    }
  }
  return { allowed: true };
}

export async function POST(request) {
  try {
    const rawText = await request.text();
    if (!rawText || rawText.length > 4096) {
      return jsonResponse({ ok: false, error: 'Payload không hợp lệ' }, 400);
    }

    let body;
    try {
      body = JSON.parse(rawText);
    } catch {
      return jsonResponse({ ok: false, error: 'JSON không hợp lệ' }, 400);
    }

    const eventId = sanitizeText(body.event_id, 64);
    const productId = sanitizeText(String(body.product_id || ''), 32);
    if (!eventId || !/^[a-zA-Z0-9_-]{8,64}$/.test(eventId)) {
      return jsonResponse({ ok: false, error: 'event_id không hợp lệ' }, 400);
    }

    let product = PRODUCTS_BY_ID.get(productId);
    if (!product && (isSupabaseConfigured() || isLocalDevStoreEnabled())) {
      const liveList = await fetchProducts({ includeInactive: true }).catch(() => []);
      product = liveList.find((item) => String(item.product_id) === productId) || null;
    }
    if (!product) {
      return jsonResponse({ ok: false, error: 'Sản phẩm không tồn tại' }, 400);
    }

    const ipHash = hashClientIp(getClientIp(request));
    const limit = checkClickLimits(ipHash, productId);
    if (!limit.allowed) {
      const status = limit.reason === 'rate_limited' ? 429 : 202;
      return jsonResponse({ ok: false, stored: false, reason: limit.reason }, status);
    }

    const utmSource = sanitizeText(body.utm_source || '', 80);
    const utmMedium = sanitizeText(body.utm_medium || '', 80);
    const utmCampaign = sanitizeText(body.utm_campaign || '', 100);
    const referrerHost = extractSafeHost(body.referrer_host || body.referrer || '');
    const deviceType = normalizeDeviceType(body.device_type);

    const requestHost = extractSafeHost(request.headers.get('host') || '');
    const siteHosts = new Set([
      'sandealshopee.vercel.app',
      's-n-deal-t-t-2027.vercel.app',
      'localhost',
      '127.0.0.1',
      ...(requestHost ? [requestHost] : [])
    ]);

    const trafficSource = classifyTrafficSource({
      utmSource,
      referrerHost,
      siteHosts
    });

    const parsedPrice = Number(body.price);
    const safePrice = Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : product.price;

    // Cho phép kiểm thử sử dụng mốc thời gian test riêng khi có flag test nội bộ ở local preview
    const customTimestamp =
      process.env.ALLOW_LOCAL_DEV_STORE === '1' &&
      process.env.VERCEL !== '1' &&
      typeof body.clicked_at === 'string' &&
      !Number.isNaN(Date.parse(body.clicked_at))
        ? new Date(body.clicked_at).toISOString()
        : new Date().toISOString();

    const row = {
      event_id: eventId,
      product_id: product.product_id,
      shop_id: sanitizeText(String(body.shop_id || product.shop_id), 32) || product.shop_id,
      product_name: product.name,
      category: product.category,
      price: safePrice,
      clicked_at: customTimestamp,
      traffic_source: trafficSource,
      utm_source: utmSource || null,
      utm_medium: utmMedium || null,
      utm_campaign: utmCampaign || null,
      referrer_host: referrerHost || null,
      device_type: deviceType,
      ip_hash: ipHash
    };

    const result = await insertClick(row);
    if (!result.stored) {
      return jsonResponse({ ok: false, stored: false, reason: result.reason || 'not_configured' }, 202);
    }

    return jsonResponse({
      ok: true,
      stored: true,
      duplicate: Boolean(result.duplicate),
      traffic_source: trafficSource
    });
  } catch (err) {
    console.error('track-click error:', err);
    return jsonResponse({ ok: false, stored: false, error: 'Lỗi ghi nhận sự kiện' }, 500);
  }
}
