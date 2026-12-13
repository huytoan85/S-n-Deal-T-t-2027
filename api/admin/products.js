import { verifyAdminRequest } from '../../lib/auth.js';
import { normalizeProductRow, parseCsvText, toGoogleSheetsCsvUrl } from '../../lib/product-utils.js';
import { deleteProduct, fetchProducts, isLocalDevStoreEnabled, isSupabaseConfigured, setProductActive, upsertProducts } from '../../lib/supabase.js';

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

function normalizeBatch(rawRows) {
  const validMap = new Map();
  const errors = [];
  for (let i = 0; i < rawRows.length; i += 1) {
    const res = normalizeProductRow(rawRows[i], i);
    if (!res.ok) {
      errors.push(res.error);
    } else {
      validMap.set(res.item.product_id, res.item);
    }
  }
  return { items: [...validMap.values()], errors };
}

export async function GET(request) {
  try {
    const auth = verifyAdminRequest(request);
    if (!auth.authenticated) {
      return jsonResponse({ ok: false, error: 'Yêu cầu đăng nhập quản trị.' }, 401);
    }

    const products = await fetchProducts({ includeInactive: true });
    return jsonResponse({
      ok: true,
      storageMode: isSupabaseConfigured() ? 'supabase' : isLocalDevStoreEnabled() ? 'local_memory' : 'unconfigured',
      products
    });
  } catch (err) {
    console.error('admin products GET error:', err);
    return jsonResponse({ ok: false, error: 'Không thể tải danh sách sản phẩm.' }, 500);
  }
}

export async function POST(request) {
  try {
    const auth = verifyAdminRequest(request);
    if (!auth.authenticated) {
      return jsonResponse({ ok: false, error: 'Yêu cầu đăng nhập quản trị.' }, 401);
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return jsonResponse({ ok: false, error: 'Dữ liệu không hợp lệ.' }, 400);
    }

    if (body.action === 'import_sheet') {
      const csvUrl = toGoogleSheetsCsvUrl(body.sheetUrl);
      if (!csvUrl) {
        return jsonResponse(
          { ok: false, error: 'Link Google Sheets không hợp lệ (cần dạng https://docs.google.com/spreadsheets/d/...).' },
          400
        );
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      let csvText = '';
      try {
        const sheetRes = await fetch(csvUrl, { signal: controller.signal });
        if (!sheetRes.ok) {
          return jsonResponse(
            {
              ok: false,
              error: `Không đọc được Google Sheets (HTTP ${sheetRes.status}). Hãy bật Chia sẻ: Bất kỳ ai có đường liên kết đều xem được.`
            },
            400
          );
        }
        csvText = await sheetRes.text();
      } finally {
        clearTimeout(timer);
      }

      if (csvText.length > 2 * 1024 * 1024) {
        return jsonResponse({ ok: false, error: 'File Google Sheets quá lớn (tối đa 2MB).' }, 400);
      }
      if (csvText.trim().startsWith('<!DOCTYPE') || csvText.trim().startsWith('<html')) {
        return jsonResponse(
          { ok: false, error: 'Google Sheets chưa mở quyền xem công khai ("Anyone with the link can view").' },
          400
        );
      }

      const rawRows = parseCsvText(csvText);
      if (rawRows.length === 0) {
        return jsonResponse({ ok: false, error: 'Google Sheets không có dòng dữ liệu nào.' }, 400);
      }

      const { items, errors } = normalizeBatch(rawRows.slice(0, 500));
      if (items.length === 0) {
        return jsonResponse({ ok: false, error: errors[0] || 'Không có dòng hợp lệ nào để import.', errors }, 400);
      }

      const result = await upsertProducts(items);
      return jsonResponse({
        ok: true,
        upserted: result.upserted,
        skipped: errors.length,
        errors: errors.slice(0, 20)
      });
    }

    // Mặc định: bulk_upsert từ Excel/CSV hoặc form thêm/sửa 1 sản phẩm
    const rawItems = Array.isArray(body.items) ? body.items : body.item ? [body.item] : [];
    if (rawItems.length === 0) {
      return jsonResponse({ ok: false, error: 'Không có sản phẩm nào để lưu.' }, 400);
    }
    if (rawItems.length > 500) {
      return jsonResponse({ ok: false, error: 'Mỗi lần import tối đa 500 sản phẩm.' }, 400);
    }

    const { items, errors } = normalizeBatch(rawItems);
    if (items.length === 0) {
      return jsonResponse({ ok: false, error: errors[0] || 'Dữ liệu sản phẩm chưa hợp lệ.', errors }, 400);
    }

    const result = await upsertProducts(items);
    return jsonResponse({
      ok: true,
      upserted: result.upserted,
      skipped: errors.length,
      errors: errors.slice(0, 20)
    });
  } catch (err) {
    console.error('admin products POST error:', err);
    return jsonResponse({ ok: false, error: err.message || 'Lỗi lưu sản phẩm.' }, 500);
  }
}

export async function PATCH(request) {
  try {
    const auth = verifyAdminRequest(request);
    if (!auth.authenticated) {
      return jsonResponse({ ok: false, error: 'Yêu cầu đăng nhập quản trị.' }, 401);
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return jsonResponse({ ok: false, error: 'Dữ liệu không hợp lệ.' }, 400);
    }

    if (body.product_id && typeof body.is_active === 'boolean' && !body.name) {
      const res = await setProductActive(String(body.product_id), body.is_active);
      return jsonResponse({ ok: true, updated: Number(res?.updated ?? 1) });
    }

    const norm = normalizeProductRow(body, Number(body.sort_order ?? 0));
    if (!norm.ok) {
      return jsonResponse({ ok: false, error: norm.error }, 400);
    }
    const res = await upsertProducts([norm.item]);
    return jsonResponse({ ok: true, upserted: res.upserted, item: norm.item });
  } catch (err) {
    console.error('admin products PATCH error:', err);
    return jsonResponse({ ok: false, error: err.message || 'Lỗi cập nhật sản phẩm.' }, 500);
  }
}

export async function DELETE(request) {
  try {
    const auth = verifyAdminRequest(request);
    if (!auth.authenticated) {
      return jsonResponse({ ok: false, error: 'Yêu cầu đăng nhập quản trị.' }, 401);
    }

    const url = new URL(request.url);
    let productId = url.searchParams.get('product_id') || '';
    if (!productId) {
      const body = await request.json().catch(() => null);
      productId = String(body?.product_id || '');
    }
    productId = productId.trim();
    if (!productId) {
      return jsonResponse({ ok: false, error: 'Thiếu product_id cần xóa.' }, 400);
    }

    const res = await deleteProduct(productId);
    return jsonResponse({ ok: true, deleted: Number(res?.deleted ?? 1) });
  } catch (err) {
    console.error('admin products DELETE error:', err);
    return jsonResponse({ ok: false, error: err.message || 'Lỗi xóa sản phẩm.' }, 500);
  }
}
