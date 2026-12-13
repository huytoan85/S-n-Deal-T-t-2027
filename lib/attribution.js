const DEFAULT_SITE_HOSTS = new Set([
  'sandealshopee.vercel.app',
  's-n-deal-t-t-2027.vercel.app',
  'localhost',
  '127.0.0.1'
]);

const SENSITIVE_PATTERN = /(credential_token|access_token|refresh_token|id_token|api_key|apikey|secret|password|authorization)/i;

/**
 * Làm sạch chuỗi văn bản ngắn (UTM, tên thiết bị...), loại bỏ ký tự điều khiển
 * và các tham số nhạy cảm nếu vô tình lọt vào.
 */
export function sanitizeText(value, maxLen = 100) {
  if (typeof value !== 'string') return '';
  const cleaned = value.replace(/[\u0000-\u001f\u007f<>`]/g, '').trim();
  if (!cleaned || SENSITIVE_PATTERN.test(cleaned)) return '';
  return cleaned.slice(0, maxLen);
}

/**
 * Chỉ trích xuất hostname từ referrer URL, tuyệt đối không lưu query string hay token.
 */
export function extractSafeHost(referrer) {
  if (typeof referrer !== 'string' || !referrer.trim()) return '';
  const raw = referrer.trim();
  try {
    const parsed = new URL(raw.includes('://') ? raw : `https://${raw}`);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    return /^[a-z0-9.-]+$/.test(host) ? host.slice(0, 120) : '';
  } catch {
    return '';
  }
}

/**
 * Phân loại nguồn truy cập theo chuẩn:
 * Facebook, Zalo, TikTok, YouTube, Google, Direct, Other.
 * Ưu tiên đối chiếu UTM trước, sau đó đến referrer hostname. Không tự suy đoán.
 */
export function classifyTrafficSource({ utmSource, referrerHost, siteHosts } = {}) {
  const utm = sanitizeText(utmSource || '', 80).toLowerCase();
  if (utm) {
    if (/(^|[._-])(fb|facebook|ig|instagram|meta)([._-]|$)|facebook|instagram/.test(utm)) {
      return 'Facebook';
    }
    if (/zalo/.test(utm)) return 'Zalo';
    if (/(^|[._-])tt([._-]|$)|tiktok/.test(utm)) return 'TikTok';
    if (/(^|[._-])yt([._-]|$)|youtube/.test(utm)) return 'YouTube';
    if (/(^|[._-])gg([._-]|$)|google|adwords/.test(utm)) return 'Google';
    if (/^(direct|none|\(direct\))$/.test(utm)) return 'Direct';
    return 'Other';
  }

  const host = extractSafeHost(referrerHost || '');
  if (!host) return 'Direct';

  const selfSet = siteHosts instanceof Set ? siteHosts : DEFAULT_SITE_HOSTS;
  if (selfSet.has(host)) return 'Direct';

  if (/(^|\.)(facebook\.com|fb\.com|fb\.me|l\.facebook\.com|lm\.facebook\.com|m\.facebook\.com|instagram\.com|l\.instagram\.com)$/.test(host)) {
    return 'Facebook';
  }
  if (/(^|\.)(zalo\.me|chat\.zalo\.me|oa\.zalo\.me|zaloapp\.com|zdn\.vn)$/.test(host)) {
    return 'Zalo';
  }
  if (/(^|\.)(tiktok\.com|vt\.tiktok\.com|vm\.tiktok\.com|m\.tiktok\.com)$/.test(host)) {
    return 'TikTok';
  }
  if (/(^|\.)(youtube\.com|youtu\.be|m\.youtube\.com)$/.test(host)) {
    return 'YouTube';
  }
  if (/(^|\.)google\.[a-z.]+$/.test(host) || host === 'g.co' || host === 'goo.gl') {
    return 'Google';
  }

  return 'Other';
}

export function normalizeDeviceType(device) {
  const val = sanitizeText(String(device || ''), 20).toLowerCase();
  if (val === 'mobile') return 'Mobile';
  if (val === 'tablet') return 'Tablet';
  return 'Desktop';
}
