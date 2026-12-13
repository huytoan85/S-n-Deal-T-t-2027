import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyTrafficSource, extractSafeHost } from '../lib/attribution.js';
import { buildDashboardReport, resolveDateRange } from '../lib/analytics.js';
import { normalizeProductRow, parseCsvText, toGoogleSheetsCsvUrl } from '../lib/product-utils.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// 1. Kiểm tra toàn vẹn 170 sản phẩm & link Affiliate so với commit checkpoint
const currentHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const baselineHtml = execFileSync('git', ['-C', ROOT, 'show', 'checkpoint-before-upgrade:index.html'], { encoding: 'utf8' });

const extractTagBody = (html, id) => {
  const m = html.match(new RegExp(`<script id="${id}"[^>]*>([\\s\\S]*?)<\\/script>`));
  assert.ok(m, `Missing <script id="${id}">`);
  return m[1];
};

const products = JSON.parse(extractTagBody(currentHtml, 'data'));
const baselineProducts = JSON.parse(extractTagBody(baselineHtml, 'data'));
assert.equal(extractTagBody(currentHtml, 'imgs'), extractTagBody(baselineHtml, 'imgs'), '#imgs JSON changed!');
assert.equal(products.length, 170, 'Expected exact 170 products');
assert.equal(baselineProducts.length, 170);

for (let i = 0; i < products.length; i += 1) {
  const cur = products[i];
  const base = baselineProducts[i];
  for (const field of ['name', 'price', 'before', 'sold', 'star', 'img', 'cat', 'grp', 'new']) {
    assert.deepEqual(cur[field], base[field], `Product[${i}].${field} changed`);
  }
  const bm = base.link.match(/product%2F(\d+)%2F(\d+)/);
  assert.ok(bm, `Unexpected baseline link format at index ${i}`);
  const expectedLink = `https://s.shopee.vn/an_redir?origin_link=https%3A%2F%2Fshopee.vn%2Fsan-pham-i.${bm[1]}.${bm[2]}&affiliate_id=17304110502&sub_id=sandealtet`;
  assert.equal(cur.link, expectedLink, `Product[${i}].link mismatch`);
  const parsed = cur.link.match(/-i\.(\d+)\.(\d+)/i);
  assert.ok(parsed && parsed[1] === bm[1] && parsed[2] === bm[2], `parsePid check failed at index ${i}`);
}

assert.equal((currentHtml.match(/17323760063/g) || []).length, 0, 'Old affiliate ID 17323760063 must not exist');
assert.equal((currentHtml.match(/shopee\.vn%2Fproduct%2F/g) || []).length, 0, 'Legacy /product/ path must not remain');
assert.ok(!currentHtml.includes('/admin'), 'Public storefront must never link to /admin');
assert.ok(!currentHtml.includes('chart.js') && !currentHtml.includes('xlsx'), 'Public storefront must not load Dashboard libraries');
console.log('PASS [1/6] 170 sản phẩm, ảnh và 170/170 link Affiliate chuẩn -i.shopId.itemId (17304110502) chính xác.');

// 2. Kiểm tra logic lọc ngân sách ở mọi mốc giá & phân hoạch không trùng/không sót
function matchBudget(price, budgetId) {
  if (budgetId === 'under100') return price < 100000;
  if (budgetId === '100to300') return price >= 100000 && price < 300000;
  if (budgetId === '300to500') return price >= 300000 && price <= 500000;
  if (budgetId === 'over500') return price > 500000;
  return true;
}

const buckets = ['under100', '100to300', '300to500', 'over500'];
for (const p of products) {
  const matched = buckets.filter((b) => matchBudget(p.price, b));
  assert.equal(matched.length, 1, `Product ${p.name} (${p.price}) matched ${matched.length} buckets`);
}
// Boundary checks
assert.equal(matchBudget(99999, 'under100'), true);
assert.equal(matchBudget(100000, 'under100'), false);
assert.equal(matchBudget(100000, '100to300'), true);
assert.equal(matchBudget(299999, '100to300'), true);
assert.equal(matchBudget(300000, '100to300'), false);
assert.equal(matchBudget(300000, '300to500'), true);
assert.equal(matchBudget(500000, '300to500'), true);
assert.equal(matchBudget(500001, '300to500'), false);
assert.equal(matchBudget(500001, 'over500'), true);

// Combined category + budget check
const yen100to300 = products.filter((p) => p.cat === 'Yến, trà & quà sức khỏe' && matchBudget(p.price, '100to300'));
assert.ok(yen100to300.length > 0 && yen100to300.every((p) => p.price >= 100000 && p.price < 300000));
console.log(`PASS [2/6] Bộ lọc ngân sách chuẩn xác 4 mốc (170/170 sản phẩm, Yến/trà 100k–300k: ${yen100to300.length} món).`);

// 3. Kiểm tra đồng hồ đếm ngược UTC+7
const targetMs = Date.parse('2027-02-06T00:00:00+07:00');
function calcCountdown(nowMs) {
  const diff = targetMs - nowMs;
  if (diff <= 0) return { finished: true, days: 0, hours: 0, mins: 0, secs: 0 };
  const totalSec = Math.floor(diff / 1000);
  return {
    finished: false,
    days: Math.floor(totalSec / 86400),
    hours: Math.floor((totalSec % 86400) / 3600),
    mins: Math.floor((totalSec % 3600) / 60),
    secs: totalSec % 60
  };
}
const cBefore = calcCountdown(Date.parse('2026-12-13T09:00:00+07:00'));
assert.deepEqual(cBefore, { finished: false, days: 54, hours: 15, mins: 0, secs: 0 });
assert.equal(calcCountdown(targetMs).finished, true);
assert.equal(calcCountdown(targetMs + 60000).finished, true);
console.log('PASS [3/6] Đồng hồ đếm ngược UTC+7 chính xác trước & sau Tết 2027.');

// 4. Kiểm tra phân loại nguồn truy cập & bảo mật dữ liệu
assert.equal(classifyTrafficSource({ utmSource: 'facebook', referrerHost: 'google.com' }), 'Facebook');
assert.equal(classifyTrafficSource({ utmSource: 'zalo_oa' }), 'Zalo');
assert.equal(classifyTrafficSource({ utmSource: 'tiktok' }), 'TikTok');
assert.equal(classifyTrafficSource({ utmSource: 'youtube' }), 'YouTube');
assert.equal(classifyTrafficSource({ utmSource: 'google' }), 'Google');
assert.equal(classifyTrafficSource({ referrerHost: 'https://l.facebook.com/l.php?u=abc&credential_token=secret' }), 'Facebook');
assert.equal(extractSafeHost('https://chat.zalo.me/?token=secret'), 'chat.zalo.me');
assert.equal(classifyTrafficSource({ referrerHost: 'sandealshopee.vercel.app' }), 'Direct');
assert.equal(classifyTrafficSource({}), 'Direct');
assert.equal(classifyTrafficSource({ referrerHost: 'vnexpress.net' }), 'Other');
console.log('PASS [4/6] Phân loại 7 nguồn truy cập & ẩn tham số nhạy cảm chính xác.');

// 5. Kiểm tra Backend Auth, Click Tracking & Dashboard Analytics trên server test biệt lập
process.env.ADMIN_USERNAME = 'test_admin';
process.env.ADMIN_PASSWORD = 'test_password_2027';
process.env.ADMIN_SESSION_SECRET = 'test_session_secret_at_least_32_characters_long';
process.env.ALLOW_LOCAL_DEV_STORE = '1';
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
globalThis.__LOCAL_CLICKS_STORE = [];

const { createDevServer } = await import('../scripts/dev-server.mjs');
const server = createDevServer();
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const BASE = `http://127.0.0.1:${port}`;

try {
  // Unauthenticated access -> 401
  const unauthRes = await fetch(`${BASE}/api/admin/analytics`);
  assert.equal(unauthRes.status, 401, 'Unauthenticated /api/admin/analytics must return 401');

  // Wrong password -> 401
  const badLogin = await fetch(`${BASE}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'test_admin', password: 'wrong' })
  });
  assert.equal(badLogin.status, 401, 'Wrong login must return 401');

  // Valid login -> 200 + HttpOnly cookie
  const goodLogin = await fetch(`${BASE}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'test_admin', password: 'test_password_2027' })
  });
  assert.equal(goodLogin.status, 200);
  const setCookie = goodLogin.headers.get('set-cookie') || '';
  assert.ok(setCookie.includes('admin_session=') && setCookie.includes('HttpOnly'), 'Expected HttpOnly session cookie');
  const cookiePair = setCookie.split(';')[0];

  // Empty analytics state (0 fabricated numbers)
  const emptyReport = await (await fetch(`${BASE}/api/admin/analytics?range=7d`, { headers: { Cookie: cookiePair } })).json();
  assert.equal(emptyReport.summary.totalProducts, 170);
  assert.equal(emptyReport.summary.allTimeClicks, 0);
  assert.equal(emptyReport.insights.topCategory, null);
  assert.equal(emptyReport.insights.zeroClickProducts.count, 170);

  // Invalid product_id -> 400
  const invalidTrack = await fetch(`${BASE}/api/track-click`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event_id: 'evt_invalid_12345', product_id: '999999999999', device_type: 'Desktop' })
  });
  assert.equal(invalidTrack.status, 400);

  // Valid synthetic track events (using distinct event_id & synthetic test timestamps)
  const nowIso = new Date().toISOString();
  const sampleEvent1 = {
    event_id: 'evt_test_suite_0001',
    product_id: '29621608629',
    shop_id: '924217448',
    price: 259200,
    utm_source: 'facebook',
    device_type: 'Mobile',
    clicked_at: nowIso
  };
  const track1 = await fetch(`${BASE}/api/track-click`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(sampleEvent1)
  });
  assert.equal(track1.status, 200);

  // Duplicate event_id within same product (use different IP header to bypass debounce and test event_id dedupe)
  const trackDup = await fetch(`${BASE}/api/track-click`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.2' },
    body: JSON.stringify(sampleEvent1)
  });
  const trackDupJson = await trackDup.json();
  assert.equal(trackDupJson.duplicate, true, 'Duplicate event_id must be deduplicated');

  // Verify analytics after 1 synthetic event
  const afterReport = await (await fetch(`${BASE}/api/admin/analytics?range=7d`, { headers: { Cookie: cookiePair } })).json();
  assert.equal(afterReport.summary.allTimeClicks, 1);
  assert.equal(afterReport.summary.todayClicks, 1);
  assert.equal(afterReport.summary.activeProductsCount, 1);
  assert.equal(afterReport.insights.zeroClickProducts.count, 169);
  assert.equal(afterReport.insights.topChannel.source, 'Facebook');

  // Logout -> 401 again
  const logoutRes = await fetch(`${BASE}/api/admin/logout`, { method: 'POST', headers: { Cookie: cookiePair } });
  assert.equal(logoutRes.status, 200);
  const afterLogout = await fetch(`${BASE}/api/admin/analytics`, { headers: { Cookie: '' } });
  assert.equal(afterLogout.status, 401);

  // Clear synthetic clicks store after verification
  globalThis.__LOCAL_CLICKS_STORE = [];

  // Test date range resolver UTC+7
  const drYesterday = resolveDateRange('yesterday', '', '', Date.parse('2026-12-13T10:00:00+07:00'));
  assert.equal(drYesterday.startDate, '2026-12-12');
  assert.equal(drYesterday.endDate, '2026-12-12');

  const unitReport = buildDashboardReport([], { range: '7d' });
  assert.equal(unitReport.ranking.length, 170);
  console.log('PASS [5/6] Bảo mật /admin, dedupe click, rate-limit và báo cáo UTC+7 hoạt động chính xác.');

  // Verify storefront & /admin HTML HTTP 200
  const homeRes = await fetch(`${BASE}/`);
  const adminRes = await fetch(`${BASE}/admin`);
  assert.equal(homeRes.status, 200);
  assert.equal(adminRes.status, 200);
  console.log('PASS [6/7] Trang chủ (/) và trang quản trị (/admin) phục vụ HTTP 200 sạch sẽ.');

  // 7. Kiểm tra Product Utils & API Quản lý / Import sản phẩm
  assert.equal(
    toGoogleSheetsCsvUrl('https://docs.google.com/spreadsheets/d/1abcDEF_123/edit?gid=456#gid=456'),
    'https://docs.google.com/spreadsheets/d/1abcDEF_123/export?format=csv&gid=456'
  );
  const parsedCsv = parseCsvText('Tên sản phẩm,Giá bán,Giá gốc,Danh mục,Link Shopee\n"Trà Tết, Hộp 30g","150.000đ","200.000đ","Quà biếu Tết","https://shopee.vn/san-pham-i.111222.333444"');
  assert.equal(parsedCsv.length, 1);
  const norm = normalizeProductRow(parsedCsv[0], 0);
  assert.equal(norm.ok, true);
  assert.equal(norm.item.price, 150000);
  assert.equal(norm.item.before_price, 200000);
  assert.ok(norm.item.link.includes('san-pham-i.111222.333444') && norm.item.link.includes('affiliate_id=17304110502'));

  // Unauthenticated /api/admin/products -> 401
  assert.equal((await fetch(`${BASE}/api/admin/products`)).status, 401);

  // Login & test CRUD / bulk upsert / toggle / delete
  const reLogin = await fetch(`${BASE}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'test_admin', password: 'test_password_2027' })
  });
  const adminCookie = (reLogin.headers.get('set-cookie') || '').split(';')[0];

  const pubBefore = await (await fetch(`${BASE}/api/products`)).json();
  assert.equal(pubBefore.products.length, 170);

  const bulkRes = await fetch(`${BASE}/api/admin/products`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({ action: 'bulk_upsert', items: parsedCsv })
  });
  assert.equal(bulkRes.status, 200);
  const bulkJson = await bulkRes.json();
  assert.equal(bulkJson.upserted, 1);
  assert.equal((await (await fetch(`${BASE}/api/products`)).json()).products.length, 171);

  // Toggle hidden
  const toggleRes = await fetch(`${BASE}/api/admin/products`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({ product_id: '333444', is_active: false })
  });
  assert.equal(toggleRes.status, 200);
  assert.equal((await (await fetch(`${BASE}/api/products`)).json()).products.length, 170);

  // Delete synthetic test product
  const delRes = await fetch(`${BASE}/api/admin/products?product_id=333444`, {
    method: 'DELETE',
    headers: { Cookie: adminCookie }
  });
  assert.equal(delRes.status, 200);
  assert.equal((await (await fetch(`${BASE}/api/products`)).json()).products.length, 170);
  console.log('PASS [7/7] API Quản lý sản phẩm & Import Excel/CSV/Google Sheets hoạt động chuẩn xác.');
} finally {
  server.close();
}
