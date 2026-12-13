export const DEFAULT_AFFILIATE_ID = '17304110502';
export const DEFAULT_SUB_ID = 'sandealtet';

const HEADER_ALIASES = new Map([
  ['product_id', 'product_id'],
  ['itemid', 'product_id'],
  ['item_id', 'product_id'],
  ['masanpham', 'product_id'],
  ['shop_id', 'shop_id'],
  ['shopid', 'shop_id'],
  ['mashop', 'shop_id'],
  ['name', 'name'],
  ['title', 'name'],
  ['tensanpham', 'name'],
  ['ten', 'name'],
  ['price', 'price'],
  ['giaban', 'price'],
  ['giakhuyenmai', 'price'],
  ['giamoi', 'price'],
  ['before', 'before_price'],
  ['before_price', 'before_price'],
  ['oldprice', 'before_price'],
  ['giagoc', 'before_price'],
  ['giacu', 'before_price'],
  ['sold', 'sold'],
  ['daban', 'sold'],
  ['dabanthang', 'sold'],
  ['luotban', 'sold'],
  ['star', 'star'],
  ['rating', 'star'],
  ['sao', 'star'],
  ['danhgia', 'star'],
  ['category', 'category'],
  ['cat', 'category'],
  ['danhmuc', 'category'],
  ['grp', 'grp'],
  ['group', 'grp'],
  ['nhom', 'grp'],
  ['is_new', 'is_new'],
  ['new', 'is_new'],
  ['moi', 'is_new'],
  ['sanphammoi', 'is_new'],
  ['link', 'link'],
  ['url', 'link'],
  ['linkshopee', 'link'],
  ['linkaff', 'link'],
  ['linkaffiliate', 'link'],
  ['duongdan', 'link'],
  ['img', 'img'],
  ['image', 'img'],
  ['imageurl', 'img'],
  ['linkanh', 'img'],
  ['anh', 'img'],
  ['hinhanh', 'img'],
  ['is_active', 'is_active'],
  ['active', 'is_active'],
  ['hienthi', 'is_active'],
  ['trangthai', 'is_active'],
  ['sort_order', 'sort_order'],
  ['thutu', 'sort_order'],
  ['order', 'sort_order']
]);

function normalizeHeaderKey(key) {
  return String(key || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

export function buildAffiliateLink(shopId, productId, affiliateId = DEFAULT_AFFILIATE_ID, subId = DEFAULT_SUB_ID) {
  const origin = encodeURIComponent(`https://shopee.vn/san-pham-i.${shopId}.${productId}`);
  return `https://s.shopee.vn/an_redir?origin_link=${origin}&affiliate_id=${encodeURIComponent(affiliateId)}&sub_id=${encodeURIComponent(subId)}`;
}

export function extractShopeeIds(rawLink, fallbackShopId = '', fallbackProductId = '') {
  const s = String(rawLink || '').trim();
  const decoded = (() => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  })();

  const patterns = [
    /-i\.(\d+)\.(\d+)/i,
    /\/product\/(\d+)\/(\d+)/i,
    /product%2F(\d+)%2F(\d+)/i,
    /itemId=(\d+).*?shopId=(\d+)/i
  ];

  for (const target of [s, decoded]) {
    for (let i = 0; i < patterns.length; i += 1) {
      const m = target.match(patterns[i]);
      if (m) {
        if (i === 3) return { shopId: m[2], productId: m[1] };
        return { shopId: m[1], productId: m[2] };
      }
    }
  }

  const shopId = String(fallbackShopId || '').replace(/\D+/g, '');
  const productId = String(fallbackProductId || '').replace(/\D+/g, '');
  return { shopId, productId };
}

export function parseVnNumber(value, fallback = 0) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  const s = String(value ?? '').trim().toLowerCase();
  if (!s) return fallback;

  // Dạng "10k+", "1.5k", "20k"
  const kMatch = s.match(/^(\d+(?:[.,]\d+)?)\s*k\+?$/i);
  if (kMatch) {
    const num = Number(kMatch[1].replace(',', '.'));
    return Number.isFinite(num) ? Math.round(num * 1000) : fallback;
  }

  // Xóa đơn vị tiền tệ và dấu phân cách hàng nghìn (. hoặc , theo chuẩn VN)
  const cleaned = s.replace(/[₫đ\s+]/gi, '').replace(/[.,](?=\d{3}(\D|$))/g, '').replace(',', '.');
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : fallback;
}

function parseBool(value, defaultVal = true) {
  if (typeof value === 'boolean') return value;
  const s = String(value ?? '').trim().toLowerCase();
  if (!s) return defaultVal;
  if (['0', 'false', 'no', 'off', 'an', 'ẩn', 'hide', 'inactive'].includes(s)) return false;
  if (['1', 'true', 'yes', 'on', 'hien', 'hiện', 'show', 'active', 'moi', 'mới'].includes(s)) return true;
  return defaultVal;
}

function mapCanonicalFields(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw)) {
    const cleanKey = normalizeHeaderKey(k);
    const mapped = HEADER_ALIASES.get(cleanKey) || (HEADER_ALIASES.has(k) ? HEADER_ALIASES.get(k) : null);
    if (mapped && out[mapped] === undefined) {
      out[mapped] = v;
    } else if (!mapped && out[k] === undefined) {
      out[k] = v;
    }
  }
  return out;
}

export function normalizeProductRow(raw, index = 0) {
  const d = mapCanonicalFields(raw);
  const name = String(d.name ?? '').trim();
  const category = String(d.category ?? '').trim();
  const rawLink = String(d.link ?? '').trim();
  const { shopId, productId } = extractShopeeIds(rawLink, d.shop_id, d.product_id);

  if (!name) return { ok: false, error: `Dòng ${index + 1}: Thiếu tên sản phẩm.` };
  if (!category) return { ok: false, error: `Dòng ${index + 1} (${name.slice(0, 30)}): Thiếu danh mục.` };
  if (!shopId || !productId) {
    return { ok: false, error: `Dòng ${index + 1} (${name.slice(0, 30)}): Thiếu hoặc sai định dạng Link Shopee / Shop ID / Product ID.` };
  }

  const price = Math.max(0, Math.round(parseVnNumber(d.price, -1)));
  if (price < 0 || !Number.isFinite(price)) {
    return { ok: false, error: `Dòng ${index + 1} (${name.slice(0, 30)}): Giá bán không hợp lệ.` };
  }

  let beforePrice = Math.max(0, Math.round(parseVnNumber(d.before_price, price)));
  if (beforePrice < price) beforePrice = price;

  const sold = Math.max(0, Math.round(parseVnNumber(d.sold, 0)));
  const rawStar = parseVnNumber(d.star, 0);
  const star = Math.min(5, Math.max(0, Math.round(rawStar * 10) / 10));
  const grp = String(d.grp ?? '').trim();
  const isNew = parseBool(d.is_new, grp === 'Mới thêm');
  const isActive = parseBool(d.is_active, true);
  const sortOrder = Math.round(parseVnNumber(d.sort_order, index));

  let img = String(d.img ?? '').trim();
  if (img && !img.startsWith('http://') && !img.startsWith('https://') && !img.startsWith('img/') && !img.startsWith('data:')) {
    img = `https://down-vn.img.susercontent.com/file/${img}_tn`;
  }

  // Luôn chuẩn hóa link thành -i.{shopId}.{productId} giữ affiliate_id=17304110502&sub_id=sandealtet
  const link = buildAffiliateLink(shopId, productId);

  return {
    ok: true,
    item: {
      product_id: productId,
      shop_id: shopId,
      name: name.slice(0, 260),
      price,
      before_price: beforePrice,
      sold,
      star,
      img: img.slice(0, 500),
      category: category.slice(0, 100),
      grp: grp.slice(0, 60),
      is_new: isNew,
      link,
      is_active: isActive,
      sort_order: Number.isFinite(sortOrder) ? sortOrder : index
    }
  };
}

/**
 * Parser CSV chuẩn RFC-4180 hỗ trợ dấu phẩy, xuống dòng trong ngoặc kép và UTF-8 BOM.
 */
export function parseCsvText(csvText) {
  const text = String(csvText || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  const nonEmpty = rows.filter((r) => r.some((cell) => String(cell).trim() !== ''));
  if (nonEmpty.length < 2) return [];

  const headers = nonEmpty[0].map((h) => String(h).trim());
  const objects = [];
  for (let i = 1; i < nonEmpty.length; i += 1) {
    const obj = {};
    for (let j = 0; j < headers.length; j += 1) {
      if (headers[j]) obj[headers[j]] = nonEmpty[i][j] ?? '';
    }
    objects.push(obj);
  }
  return objects;
}

export function toGoogleSheetsCsvUrl(inputUrl) {
  const raw = String(inputUrl || '').trim();
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'docs.google.com') {
    return null;
  }
  const idMatch = parsed.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (!idMatch) return null;
  const sheetId = idMatch[1];
  const gid = parsed.searchParams.get('gid') || (parsed.hash.match(/gid=(\d+)/) || [])[1] || '';
  return `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv${gid ? `&gid=${gid}` : ''}`;
}
